const {
  sendActivationEmail,
  sendContactReplyEmail,
  sendInvoiceEmail,
  sendResetPasswordEmail,
} = require("../utils/mailer.util");
const { notifyAdmin } = require("../utils/notify-admin.util");
const { decryptOutboxPayload } = require("../utils/outbox-crypto.util");
const { ObjectId } = require("mongodb");
const crypto = require('crypto');
const { authenticationUserId } = require('../utils/activation.util');
const AUTH_MAIL_TYPES = new Set(['mail.activation','mail.reset-password']);

function messageId(event) {
  return `<outbox-${event._id}@fresh-mart.local>`;
}

async function handleEvent(client, event) {
  const options = { messageId: messageId(event) };
  if (AUTH_MAIL_TYPES.has(event.type)) {
    const id = authenticationUserId(event), activation = event.type === 'mail.activation';
    if (!id || event.subjectDeletedAt) return { skipReason: 'authentication_subject_unavailable' };
    const current = await client.db().collection('outbox_events').findOne({ _id: event._id, status: 'processing', subjectDeletedAt: { $exists: false } });
    if (!current) return { skipReason: 'authentication_not_claimed' };
    const payload = decryptOutboxPayload(current.payload), link = new URL(activation ? payload.activationLink : payload.resetLink);
    const token = activation ? link.searchParams.get('token') || '' : link.pathname.split('/').at(-1);
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await client.db().collection('users').findOne({ _id: new ObjectId(id), status: activation ? 'pending' : 'active',
      [activation ? 'activation_token' : 'resetToken']: hash, [activation ? 'activation_token_expires' : 'resetTokenExpiresAt']: { $gt: new Date() } });
    const validPath = activation ? link.pathname.endsWith('/activate/' + id) : link.pathname.endsWith(`/reset-password/${id}/${token}`);
    if (!user || payload.to !== user.email || !validPath)
      return { skipReason: 'authentication_expired_or_superseded' };
    // Resend/delete cannot rotate this token while its event is processing.
    return activation ? sendActivationEmail({ ...payload, ...options }) : sendResetPasswordEmail({ ...payload, ...options });
  }
  const payload = decryptOutboxPayload(event.payload);
  switch (event.type) {
    case "mail.contact-reply":
      return sendContactReplyEmail({ ...payload, ...options });
    case "mail.invoice": {
      await sendInvoiceEmail({ ...payload, ...options });
      const orderId = ObjectId.isValid(payload.order?._id)
        ? new ObjectId(payload.order._id)
        : payload.order?._id;
      return client
        .db()
        .collection("orders")
        .updateOne(
          { _id: orderId, invoice_outbox_id: event._id },
          {
            $set: {
              invoice_sent: true,
              invoice_sent_at: new Date(),
              updated_at: new Date(),
            },
            $unset: { invoice_queued_at: "" },
          },
        );
    }
    case "chat.event":
      return new (require("../services/chat.service").ChatService)(client).publishMessage(payload.messageId);
    case "notification.admin":
      return notifyAdmin(payload, { eventId: event._id });
    case "notification.subscription": {
      const notification = await client.db().collection("notifications").findOne({ _id: new ObjectId(payload.notificationId) });
      if (notification) require("../utils/socket.util").emitAdminNotification({ ...notification, _id: String(notification._id), id: String(notification._id) });
      return;
    }
    default:
      throw new Error(`Unsupported outbox event type: ${event.type}`);
  }
}

function startOutboxWorker(client, options = {}) {
  const collection = client.db().collection("outbox_events");
  const intervalMs = Number(options.intervalMs || 5000);
  let running = false;

  async function processNext() {
    if (running) return;
    running = true;
    let event;
    try {
      const now = new Date();
      event = await collection.findOneAndUpdate(
        {
          status: { $in: ["pending", "processing"] },
          nextAttemptAt: { $lte: now },
          $or: [
            { lockedAt: { $exists: false } },
            { lockedAt: { $lt: new Date(Date.now() - 5 * 60 * 1000) } },
          ],
        },
        {
          $set: { status: "processing", lockedAt: now, updatedAt: now },
          $inc: { attempts: 1 },
        },
        { sort: { createdAt: 1 }, returnDocument: "after" },
      );
      if (!event) return;

      const outcome = await handleEvent(client, event);
      await collection.updateOne(
        { _id: event._id, status: "processing", ...(AUTH_MAIL_TYPES.has(event.type) ? { lockedAt: event.lockedAt } : {}) },
        {
          $set: {
            status: "processed",
            processedAt: new Date(),
            updatedAt: new Date(),
            ...(AUTH_MAIL_TYPES.has(event.type) && outcome?.skipReason ? { skipReason: outcome.skipReason } : {}),
          },
          $unset: { lockedAt: "", lastError: "" },
        },
      );
    } catch (error) {
      if (event?._id) {
        const delay = Math.min(
          60 * 60 * 1000,
          5000 * 2 ** Math.min(event.attempts, 8),
        );
        await collection.updateOne(
          { _id: event._id, ...(AUTH_MAIL_TYPES.has(event.type) ? { status: 'processing', lockedAt: event.lockedAt } : {}) },
          {
            $set: {
              status: "pending",
              lastError: String(AUTH_MAIL_TYPES.has(event.type) ? 'Authentication email delivery failed; retry scheduled' : error.message || "Outbox handler failed").slice(
                0,
                500,
              ),
              nextAttemptAt: new Date(Date.now() + delay),
              updatedAt: new Date(),
            },
            $unset: { lockedAt: "" },
          },
        );
      }
    } finally {
      running = false;
    }
  }

  const timer = setInterval(processNext, intervalMs);
  timer.unref();
  processNext();
  return () => clearInterval(timer);
}

module.exports = { handleEvent, startOutboxWorker };
