const { read } = require("../config/environment");
const crypto = require("crypto");
const ApiError = require("../api-error");
const OrdersService = require("./orders.service");
const PaymentIntentService = require("./payment-intent.service");
const { checkoutFingerprint } = require("../utils/checkout-fingerprint.util");
const {
  convertVndToPaypalAmount,
  extractCapturedPaypalAmount,
  extractPaypalOrderAmount,
  paypalCreateOrder,
  paypalCaptureOrder,
  paypalGetOrder,
} = require("../utils/paypal.util");

function amountsMatch(expected, actual) {
  if (!expected || !actual || actual.amount === null) return false;
  if (String(expected.currency) !== String(actual.currency)) return false;
  return Number(expected.amountValue) === Number(actual.value);
}

function isDefinitivelyDeclined(provider) {
  const captures = (provider?.purchase_units || []).flatMap(unit => unit.payments?.captures || []);
  return (provider?.status === "VOIDED" && captures.length === 0)
    || (captures.length > 0 && captures.every(capture => ["DECLINED", "DENIED"].includes(capture.status)));
}

class PaypalCheckoutService {
  constructor(client) {
    this.orders = new OrdersService(client);
    this.intents = new PaymentIntentService(client);
  }

  // A replacement is allowed only before any local reservation/capture and
  // after the provider confirms that the old order has no capture records.
  async verifyUncapturedIntent(intent, paypalOrderId = intent.paypalOrderId) {
    let provider;
    try { provider = await paypalGetOrder(paypalOrderId); }
    catch (_) { throw new ApiError(502, "Chưa xác minh được giao dịch cũ. Vui lòng kiểm tra lại giao dịch này.", "PAYPAL_RECONCILIATION_REQUIRED"); }
    const captures = (provider?.purchase_units || []).flatMap(unit => unit.payments?.captures || []);
    const expected = { amountValue: intent.expectedAmount, currency: intent.expectedCurrency };
    if (String(provider?.id) !== String(paypalOrderId)
      || !amountsMatch(expected, extractPaypalOrderAmount(provider))
      || captures.length
      || !["CREATED", "SAVED", "APPROVED", "PAYER_ACTION_REQUIRED", "VOIDED"].includes(provider?.status)) {
      throw new ApiError(409, "Giao dịch cũ cần được xác minh trước khi mở thanh toán mới.", "PAYPAL_RECONCILIATION_REQUIRED");
    }
    return provider;
  }

  async rejectReplaceableIntent(intent, paypalOrderId, code, message) {
    const provider = await this.verifyUncapturedIntent(intent, paypalOrderId);
    const session = this.orders.client.startSession();
    try {
      await session.withTransaction(async () => {
        const payment = await this.orders.Payment.findOne({ idempotency_key: String(paypalOrderId) }, { session });
        if (payment) throw new ApiError(409, "Giao dịch đã bắt đầu xử lý. Vui lòng kiểm tra lại giao dịch này.", "PAYPAL_RECONCILIATION_REQUIRED");
        const invalidated = await this.intents.PaymentIntent.findOneAndUpdate(
          { _id: intent._id, status: "created" },
          { $set: { status: "replaced", replacementCode: code, replacementMessage: message,
            replacementVerifiedAt: new Date(), replacementProviderStatus: provider.status, updatedAt: new Date() } },
          { session, returnDocument: "after" },
        );
        if (!invalidated) {
          const current = await this.intents.PaymentIntent.findOne({ _id: intent._id }, { session });
          if (current?.status !== "replaced") throw new ApiError(409, "Trạng thái giao dịch đã thay đổi. Vui lòng kiểm tra lại.", "PAYPAL_RECONCILIATION_REQUIRED");
        }
      }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } finally { await session.endSession(); }
    throw new ApiError(409, message, code);
  }

  async waitForSubscriptionStock(userId, runId) {
    const service = new (require('./subscriptions.service'))(this.orders.client);
    const { run } = await service.ownedRun(runId, userId);
    if (run.status !== 'pending_payment' || run.orderId) return;
    if (!(await service.stockShortages(run.inputSnapshot.items)).length) return;
    const message = 'Kỳ giao đang chờ bổ sung hàng. Chưa thực hiện thanh toán; cửa hàng sẽ thông báo khi có thể thanh toán lại.';
    const code = 'SUBSCRIPTION_WAITING_STOCK';
    const reconcile = () => new ApiError(409, 'Giao dịch cần được đối soát trước khi chuyển kỳ về chờ hàng.', 'PAYPAL_RECONCILIATION_REQUIRED');
    const intents = await this.intents.PaymentIntent.find({ subscriptionRunId: run._id }).sort({ _id: 1 }).toArray();
    const verified = new Map();
    for (const intent of intents) {
      if (!['created', 'replaced'].includes(intent.status)) throw reconcile();
      verified.set(String(intent._id), await this.verifyUncapturedIntent(intent));
    }
    const waiting = await service.repo.transaction(async session => {
      const { run: current, sub } = await service.lockPaypalRun(runId, userId, session);
      if (await this.orders.Order.findOne({ subscriptionRunId: run._id }, { session })) throw reconcile();
      const fresh = await this.intents.PaymentIntent.find({ subscriptionRunId: run._id }, { session }).sort({ _id: 1 }).toArray();
      if (fresh.length !== intents.length) throw reconcile();
      for (const intent of fresh) {
        const original = intents.find(row => String(row._id) === String(intent._id));
        if (!original || intent.status !== original.status || +intent.updatedAt !== +original.updatedAt
          || await this.orders.Payment.findOne({ idempotency_key: intent.paypalOrderId }, { session })) throw reconcile();
      }
      const shortages = await service.stockShortages(current.inputSnapshot.items, session);
      if (!shortages.length) return false;
      for (const intent of fresh.filter(row => row.status === 'created')) {
        const retired = await this.intents.PaymentIntent.updateOne({ _id: intent._id, status: 'created' }, {
          $set: { status: 'replaced', replacementCode: code, replacementMessage: message,
            replacementVerifiedAt: new Date(), replacementProviderStatus: verified.get(String(intent._id)).status, updatedAt: new Date() },
        }, { session });
        if (retired.modifiedCount !== 1) throw reconcile();
      }
      await service.waitForStock(sub, current, shortages, session);
      return true;
    });
    if (waiting) throw new ApiError(409, message, code);
  }

  // Recovery only reads the provider; verified outcomes finalize or release the existing local order.
  async reconcileOrder({ userId, paypalOrderId }) {
    const intent = await this.intents.findOwned(paypalOrderId, userId);
    const payment = await this.orders.findPaymentByIdempotencyKey(paypalOrderId);
    if (!intent || !payment || payment.method !== "paypal") return { status: "missing" };
    if (String(payment.user_id) !== String(intent.userId)) throw new ApiError(409, "Payment ownership mismatch");
    if (payment.status === "completed") {
      if (intent.status !== "captured") await this.intents.markStatus(paypalOrderId, "captured", {
        captureId: payment.paypal?.capture_id, capturedAt: payment.paid_at,
      });
      return { status: "completed" };
    }
    if (!["awaiting_capture", "capture_unknown"].includes(payment.status)) return { status: "terminal" };
    if (intent.status === "manual_review") return { status: "manual_review" };
    let provider;
    try { provider = await paypalGetOrder(paypalOrderId); }
    catch (_) { throw new ApiError(502, "PayPal reconciliation provider query failed"); }
    const expected = { amountValue: intent.expectedAmount, currency: intent.expectedCurrency };
    const captured = extractCapturedPaypalAmount(provider);
    const providerStatus = String(provider?.status || "").toUpperCase();
    if (String(provider?.id) !== String(paypalOrderId) || !amountsMatch(expected, extractPaypalOrderAmount(provider))) {
      await this.intents.markStatus(paypalOrderId, "manual_review", { reconciliationOutcome: "amount_or_id_mismatch" });
      return { status: "manual_review", providerStatus };
    }
    if (isDefinitivelyDeclined(provider)) {
      await this.orders.finalizeDeclinedPaypal(paypalOrderId);
      await this.intents.markStatus(paypalOrderId, "failed");
      return { status: "failed", providerStatus };
    }
    if (providerStatus !== "COMPLETED" || captured?.status !== "COMPLETED" || !captured?.captureId)
      return { status: "pending", providerStatus };
    if (!amountsMatch(expected, captured)) {
      await this.intents.markStatus(paypalOrderId, "manual_review", { reconciliationOutcome: "capture_amount_mismatch" });
      return { status: "manual_review", providerStatus };
    }
    const snapshot = {
      expected_amount: intent.expectedAmount,
      captured_amount: captured.value, captured_currency: intent.expectedCurrency,
      capture_id: captured.captureId, capture_status: captured.status,
      exchange_rate: intent.exchangeRate, exchange_rate_source: intent.exchangeRateSource,
      exchange_rate_fetched_at: intent.exchangeRateFetchedAt, amount_vnd: intent.amountVnd,
    };
    await this.orders.finalizePaypalPayment(paypalOrderId, snapshot);
    await this.intents.markStatus(paypalOrderId, "captured", { captureId: captured.captureId, capturedAt: new Date(), reconciledAt: new Date() });
    return { status: "completed", providerStatus };
  }

  async createSubscriptionOrder({ userId, runId }) {
    await this.waitForSubscriptionStock(userId, runId);
    const SubscriptionsService = require("./subscriptions.service");
    const context = await new SubscriptionsService(this.orders.client).paypalContext(runId, userId);
    return this.createOrder({ userId, addressId: context.input.addressId,
      shippingMethodId: context.input.shippingMethodId, discountCode: context.input.discountCode,
      sourceItems: context.input.items, subscriptionRunId: context.run._id });
  }

  async createOrder({ userId, addressId, shippingMethodId, discountCode, sourceItems, subscriptionRunId }) {
    const preview = await this.orders.getCheckoutPreview({
      sourceItems,
      recurring: !!subscriptionRunId,
      userId,
      addressId,
      shippingMethodId,
      discountCode,
    });
    if (preview?.error) throw new ApiError(400, preview.error);

    const amount = await convertVndToPaypalAmount(preview.total_price);
    const requestId = crypto.randomUUID();
    let paypalOrder;
    try {
      paypalOrder = await paypalCreateOrder({
        total: amount.amountValue,
        currency: amount.currency,
        referenceId: requestId,
        requestId,
      });
    } catch (_) {
      throw new ApiError(502, "Không thể khởi tạo thanh toán PayPal");
    }
    if (!paypalOrder?.id)
      throw new ApiError(502, "Không tạo được PayPal order");

    await this.intents.create({
      subscriptionRunId,
      paypalOrderId: paypalOrder.id,
      userId,
      addressId,
      shippingMethodId,
      discountCode,
      expectedAmount: amount.amountValue,
      expectedCurrency: amount.currency,
      amountVnd: preview.total_price,
      checkoutFingerprint: checkoutFingerprint(preview),
      exchangeRate: amount.exchangeRate,
      exchangeRateSource: amount.exchangeRateSource,
      exchangeRateFetchedAt: amount.exchangeRateFetchedAt,
    }, { beforeCreate: subscriptionRunId ? session => new (require('./subscriptions.service'))(this.orders.client).lockPaypalRun(subscriptionRunId, userId, session) : undefined });
    return { id: paypalOrder.id };
  }

  async captureOrder({ userId, paypalOrderId }) {
    const intent = await this.intents.findOwned(paypalOrderId, userId);
    if (!intent) throw new ApiError(404, "Giao dịch PayPal không tồn tại");

    // Existing reservations/capture recovery must keep their original order.
    if (intent.subscriptionRunId) await this.waitForSubscriptionStock(userId, intent.subscriptionRunId);

    const subscriptionHooks = intent.subscriptionRunId
      ? await new (require("./subscriptions.service"))(this.orders.client).paypalOrderHooks(intent.subscriptionRunId, userId)
      : {};
    const existingPayment =
      await this.orders.findPaymentByIdempotencyKey(paypalOrderId);
    if (existingPayment && ["refunded", "refund_pending", "failed", "canceled"].includes(existingPayment.status)) {
      throw new ApiError(409, "Giao dịch đã hủy hoặc đang hoàn tiền, không thể capture lại", "PAYPAL_PAYMENT_TERMINAL");
    }
    if (!existingPayment) {
      if (intent.status === "replaced") {
        throw new ApiError(409, intent.replacementMessage, intent.replacementCode);
      }
      if (new Date(intent.expiresAt) <= new Date()) {
        return this.rejectReplaceableIntent(intent, paypalOrderId, "PAYPAL_INTENT_EXPIRED", "Giao dịch PayPal đã hết hạn. Vui lòng tạo thanh toán mới.");
      }
      const preview = await this.orders.getCheckoutPreview({
        sourceItems: subscriptionHooks.sourceItems,
        recurring: !!intent.subscriptionRunId,
        userId: intent.userId,
        addressId: intent.addressId,
        shippingMethodId: intent.shippingMethodId,
        discountCode: intent.discountCode,
      });
      if (preview?.error) {
        if (intent.subscriptionRunId) await this.waitForSubscriptionStock(userId, intent.subscriptionRunId);
        throw new ApiError(409, preview.error);
      }
      if (Number(preview.total_price) !== Number(intent.amountVnd)
        || (intent.checkoutFingerprint && checkoutFingerprint(preview) !== intent.checkoutFingerprint)) {
        return this.rejectReplaceableIntent(intent, paypalOrderId, "PAYPAL_CHECKOUT_CHANGED", "Giỏ hàng đã thay đổi, vui lòng tạo lại thanh toán");
      }
    }

    const expectedAmount = {
      amountValue: intent.expectedAmount,
      currency: intent.expectedCurrency,
    };
    let paypalOrder;
    try {
      paypalOrder = await paypalGetOrder(paypalOrderId);
    } catch (_) {
      throw new ApiError(502, "Không thể kiểm tra trạng thái PayPal");
    }
    if (!amountsMatch(expectedAmount, extractPaypalOrderAmount(paypalOrder))) {
      throw new ApiError(400, "Số tiền PayPal không khớp đơn hàng");
    }
    // Approval must be verified before reserving stock or clearing the cart.
    if (!["APPROVED", "COMPLETED"].includes(paypalOrder.status)) {
      const error = new ApiError(409, "PayPal order chưa được phê duyệt");
      error.code = "PAYPAL_NOT_APPROVED";
      throw error;
    }
    if (existingPayment?.status === "completed") {
      await this.intents.markStatus(paypalOrderId, "captured", {
        capturedAt: existingPayment.paid_at,
        captureId: existingPayment.paypal?.capture_id,
      });
      return { capture: paypalOrder, order: await this.orders.getOrderDetail(String(existingPayment.order_id)) };
    }

    let localOrder;
    try { localOrder = await this.orders.createFromCart({
      ...subscriptionHooks,
      beforeCreate: async session => {
        // Serialize reservation against invalidation of this exact old intent.
        const current = await this.intents.PaymentIntent.findOneAndUpdate(
          { _id: intent._id, status: { $ne: "replaced" } },
          { $set: { updatedAt: new Date() } }, { session, returnDocument: "after" },
        );
        if (!current) throw new ApiError(409, "Giao dịch cũ không còn được xử lý. Vui lòng kiểm tra lại.", "PAYPAL_RECONCILIATION_REQUIRED");
        if (subscriptionHooks.beforeCreate) await subscriptionHooks.beforeCreate(session);
      },
      userId: intent.userId,
      addressId: intent.addressId,
      payment_method: "paypal",
      expectedCheckoutFingerprint: intent.checkoutFingerprint,
      expectedTotalVnd: intent.amountVnd,
      shippingMethodId: intent.shippingMethodId,
      discountCode: intent.discountCode,
      orderStatus: "awaiting_payment",
      paymentStatus: "awaiting_capture",
      transactionId: paypalOrderId,
      idempotencyKey: paypalOrderId,
      paymentMetadata: {
        capture_gate_version: 1,
        stock_hold_expires_at: new Date(Date.now() + read("PAYPAL_STOCK_HOLD_MINUTES") * 60000),
        currency: "VND",
        paypal: {
          expected_amount: intent.expectedAmount,
          expected_currency: intent.expectedCurrency,
          amount_vnd: intent.amountVnd,
          exchange_rate: intent.exchangeRate,
          exchange_rate_source: intent.exchangeRateSource,
          exchange_rate_fetched_at: intent.exchangeRateFetchedAt,
        },
      },
    }); } catch (error) {
      if (intent.subscriptionRunId) await this.waitForSubscriptionStock(userId, intent.subscriptionRunId);
      if (error.code === "CHECKOUT_CHANGED") {
        return this.rejectReplaceableIntent(intent, paypalOrderId, "PAYPAL_CHECKOUT_CHANGED", "Giỏ hàng đã thay đổi, vui lòng tạo lại thanh toán");
      }
      throw error;
    }
    if (localOrder?.error || !localOrder?.ok) {
      throw new ApiError(409, localOrder?.error || "Không thể tạo đơn hàng");
    }

    if (paypalOrder.status !== "COMPLETED") {
      const gate = await this.orders.beginPaypalCapture(paypalOrderId);
      if (gate.error) {
        const terminal = gate.released;
        throw new ApiError(
          409,
          terminal && gate.code
            ? "Một số sản phẩm trong đơn hàng hiện không còn đủ điều kiện cung cấp. Thanh toán chưa được thực hiện. Vui lòng kiểm tra lại đơn hàng hoặc liên hệ bộ phận hỗ trợ."
            : gate.error,
          terminal ? "PAYPAL_PAYMENT_TERMINAL" : "PAYPAL_RECONCILIATION_REQUIRED",
        );
      }
    }
    await this.intents
      .markStatus(paypalOrderId, "capturing", {
        orderId: localOrder.order._id,
      });
    try {
      if (paypalOrder.status !== "COMPLETED") {
        if (paypalOrder.status !== "APPROVED") {
          throw new ApiError(409, "PayPal order chưa được phê duyệt");
        }
        paypalOrder = await paypalCaptureOrder(paypalOrderId, {
          requestId: `capture-${paypalOrderId}`,
        });
      }
    } catch (error) {
      if (error?.statusCode) throw error;
      await this.orders.markPaypalCaptureUnknown(paypalOrderId, error.message);
      await this.intents.markStatus(paypalOrderId, "capture_unknown");
      throw new ApiError(
        502,
        "Chưa xác định kết quả thanh toán. Trạng thái thanh toán đang được xác minh. Vui lòng không thực hiện thanh toán lại cho đến khi có kết quả.",
        "PAYPAL_RECONCILIATION_REQUIRED",
      );
    }

    const capturedAmount = extractCapturedPaypalAmount(paypalOrder);
    if (isDefinitivelyDeclined(paypalOrder)) {
      await this.orders.finalizeDeclinedPaypal(paypalOrderId);
      await this.intents.markStatus(paypalOrderId, "failed");
      throw new ApiError(409, "PayPal đã từ chối thanh toán; tồn kho đã được hoàn về đúng lô", "PAYPAL_PAYMENT_TERMINAL");
    }
    if (capturedAmount.status !== "COMPLETED" || !capturedAmount.captureId) {
      await this.orders.markPaypalCaptureUnknown(paypalOrderId, "Capture is not completed");
      await this.intents.markStatus(paypalOrderId, "capture_unknown");
      throw new ApiError(502, "PayPal chưa xác nhận thanh toán hoàn tất; vui lòng kiểm tra lại giao dịch này");
    }
    if (!amountsMatch(expectedAmount, capturedAmount)) {
      await this.orders.markPaypalCaptureUnknown(
        paypalOrderId,
        "Captured amount does not match the approved amount",
      );
      await this.intents.markStatus(paypalOrderId, "manual_review");
      throw new ApiError(409, "Số tiền capture PayPal không khớp");
    }

    const paypalSnapshot = {
      expected_amount: intent.expectedAmount,
      captured_amount: capturedAmount.value,
      captured_currency: capturedAmount.currency,
      capture_id: capturedAmount.captureId,
      capture_status: capturedAmount.status,
      exchange_rate: intent.exchangeRate,
      exchange_rate_source: intent.exchangeRateSource,
      exchange_rate_fetched_at: intent.exchangeRateFetchedAt,
      amount_vnd: intent.amountVnd,
    };

    let order;
    try {
      order = await this.orders.finalizePaypalPayment(
        paypalOrderId,
        paypalSnapshot,
      );
    } catch (_) {
      await this.orders.markPaypalCaptureUnknown(
        paypalOrderId,
        "PayPal captured but local finalization must be retried",
      );
      await this.intents.markStatus(paypalOrderId, "capture_unknown");
      throw new ApiError(
        502,
        "Thanh toán đã được PayPal xử lý; vui lòng thử lại để hoàn tất đơn hàng",
      );
    }
    await this.intents
      .markStatus(paypalOrderId, "captured", {
        capturedAt: new Date(),
        captureId: capturedAmount.captureId,
      });

    return { capture: paypalOrder, order };
  }
}

module.exports = PaypalCheckoutService;
