<script setup>
import AdminPageHeading from '@/components/admin/common/AdminPageHeading.vue';
import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminPanelBody from '@/components/admin/common/AdminPanelBody.vue';
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';
import AdminTable from '@/components/admin/common/AdminTable.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';

import { adminAlert } from '@/services/admin-dialog.service';
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import ordersService from "@/services/orders.service";
import { useAuthStore } from "@/stores/user/auth";
import { hasPermission } from "@/utils/permission.util";
import OrderExpiryNote from "@/components/admin/orders/OrderExpiryNote.vue";

const route = useRoute();
const authStore = useAuthStore();
const order = ref(null);
const sendingInvoice = ref(false);
const invoiceRef = ref(null);
const canUpdateOrders = computed(() => hasPermission(authStore, "order:update"));
const failedImages = ref(new Set());
const returnReason = ref(""), returning = ref(false), returnError = ref("");
async function returnReceived() {
  if (returning.value || !returnReason.value.trim()) return;
  returning.value = true; returnError.value = "";
  try { await ordersService.returnReceived(order.value._id, returnReason.value); await fetchOrder(); }
  catch (cause) { returnError.value = cause.response?.data?.message || "Không thể ghi nhận hàng hoàn."; }
  finally { returning.value = false; }
}

function amount(value) {
  if ((typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const invoiceAmounts = computed(() => {
  const saved = order.value || {};
  const pricing = saved.pricing || {};
  const total = amount(saved.total_price);
  const shipping = amount(pricing.shipping_fee ?? saved.shipping_fee);
  const discount = amount(saved.discount_amount ?? pricing.discount_amount);
  let subtotal = amount(pricing.subtotal ?? saved.subtotal_price);
  // Legacy API normalization can alias subtotal to total. Do not print that
  // alias as merchandise value when the saved breakdown contradicts it.
  if (subtotal !== null && shipping !== null && discount !== null && total !== null &&
      subtotal - discount + shipping !== total) subtotal = null;
  return { subtotal, shipping, discount, total };
});

function imageFailed(url) {
  failedImages.value = new Set([...failedImages.value, url]);
}

async function fetchOrder() {
  order.value = await ordersService.getById(route.params.id);
}

function formatPrice(value) {
  const parsed = amount(value);
  return parsed === null ? "Chưa có dữ liệu" : parsed.toLocaleString("vi-VN") + " VND";
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function alertReason(reason) {
  return reason === "expired" ? "Lô đã hết hạn sử dụng" : "Lô đang bị khóa";
}

async function handleSendInvoice() {
  if (sendingInvoice.value) return;
  if (!canUpdateOrders.value) {
    (await adminAlert("Ban khong co quyen cap nhat don hang"));
    return;
  }

  try {
    sendingInvoice.value = true;

    const res = await ordersService.sendInvoice(order.value._id);

    (await adminAlert(res.queued ? "Đã đưa hóa đơn vào hàng đợi gửi" : res.message || "Yêu cầu gửi hóa đơn đã được tiếp nhận"));
    await fetchOrder();
  } catch (err) {
    (await adminAlert(err?.response?.data?.message || "Lỗi gửi hóa đơn"));
  } finally {
    sendingInvoice.value = false;
  }
}

function handlePrintInvoice() {
  window.print();
}

onMounted(fetchOrder);
</script>

<template>
  <div v-if="order" class="admin-page">
    <AdminPageHeading>Hóa đơn</AdminPageHeading>
    <section v-if="order.deliveryAlert?.blocked" class="admin-alert admin-alert--danger order-batch-warning" role="alert">
      <h2>{{ order.deliveryAlert.title }}</h2>
      <p>{{ order.deliveryAlert.message }}</p>
      <p><strong>Mã đơn hàng:</strong> {{ order._id }}</p>
      <AdminTableRegion>
        <AdminTable>
          <thead><tr><th>Sản phẩm</th><th>Mã lô</th><th>Số lượng</th><th>Hạn sử dụng</th><th>Trạng thái lô</th><th>Nguyên nhân</th></tr></thead>
          <tbody>
            <tr v-for="issue in order.deliveryAlert.affectedItems" :key="`${issue.batchId}-${issue.productName}`">
              <td>{{ issue.productName }}</td>
              <td>{{ issue.batchNumber }}</td>
              <td>{{ issue.quantity }}</td>
              <td>{{ issue.expiryDate ? formatDate(issue.expiryDate) : 'Chưa xác định' }}</td>
              <td>{{ issue.status }}</td>
              <td>{{ alertReason(issue.reason) }}</td>
            </tr>
          </tbody>
        </AdminTable>
      </AdminTableRegion>
      <p>{{ order.deliveryAlert.guidance }}</p>
      <OrderExpiryNote :order="order" />
    </section>
    <AdminPanel v-if="canUpdateOrders && ['shipping', 'completed', 'cancel_pending'].includes(order.status)" class="admin-disclosure" as="details">
      <AdminPanelHeader as="summary">Xác nhận đã nhận hàng hoàn</AdminPanelHeader>
      <AdminPanelBody class="admin-form--stacked" :aria-busy="returning" @submit.prevent="returnReceived" as="form">
        <p>Chỉ xác nhận sau khi đã nhận lại toàn bộ hàng. Hệ thống hoàn về đúng lô; lô khóa hoặc hết hạn không được mở bán. Thanh toán PayPal hoàn tất sẽ được hoàn tiền trước khi hoàn kho.</p>
        <label class="admin-form__field">
          Lý do / biên bản nhận hàng
          <textarea v-model="returnReason" class="admin-form__textarea" maxlength="2000" rows="3" required />
        </label>
        <p v-if="returnError" class="admin-form__error" role="alert">{{ returnError }}</p>
        <div class="admin-action-row">
          <button type="submit" class="admin-btn admin-btn--primary" :disabled="returning || !returnReason.trim()">
            {{ returning ? 'Đang xử lý…' : 'Xác nhận nhận đủ hàng' }}
          </button>
        </div>
      </AdminPanelBody>
    </AdminPanel>

    <AdminPanel ref="invoiceRef" class="admin-invoice-panel">
      <AdminPanelHeader>Hóa đơn</AdminPanelHeader>

      <AdminPanelBody>
        <div class="invoice-hero">
          <div class="invoice-hero__left">
            <div class="invoice-hero__icon">
              <i class="fa-solid fa-globe"></i>
            </div>
            <div>
              <div class="invoice-hero__title">Hóa đơn</div>
              <div class="invoice-hero__date">
                Ngày tạo: {{ formatDate(order.created_at) }}
              </div>
            </div>
          </div>

          <div class="invoice-hero__status">
            <span class="admin-badge admin-badge--info">
              {{ order.status_text || order.status }}
            </span>
          </div>
        </div>

        <div class="invoice-info-grid">
          <div class="invoice-card">
            <div class="invoice-card__title">Thông tin nhận hàng</div>
            <div class="invoice-card__line">
              <span>Người nhận</span>
              <strong>{{ order.shipping_address?.fullName || "---" }}</strong>
            </div>
            <div class="invoice-card__line">
              <span>Địa chỉ</span>
              <strong>{{ order.shipping_address?.address || "---" }}</strong>
            </div>
            <div class="invoice-card__line">
              <span>Thành phố</span>
              <strong>{{ order.shipping_address?.city || "---" }}</strong>
            </div>
            <div class="invoice-card__line">
              <span>Số điện thoại</span>
              <strong>{{ order.shipping_address?.phone || "---" }}</strong>
            </div>
          </div>

          <div class="invoice-card">
            <div class="invoice-card__title">Thông tin đơn hàng</div>
            <div class="invoice-card__line">
              <span>Order ID</span>
              <strong>{{ order._id }}</strong>
            </div>
            <div class="invoice-card__line">
              <span>Email</span>
              <strong>{{ order.user?.email || "---" }}</strong>
            </div>
            <div class="invoice-card__line">
              <span>Tài khoản</span>
              <strong>{{ order.user?.name || "---" }}</strong>
            </div>
            <div class="invoice-card__line">
              <span>Thanh toán</span>
              <strong>{{
                (order.payment_method || "cod").toUpperCase()
              }}</strong>
            </div>
          </div>
        </div>

        <AdminTableRegion>
          <AdminTable class="admin-table--invoice">
            <thead>
              <tr>
                <th>Ảnh</th>
                <th>Sản phẩm</th>
                <th>Giá</th>
                <th>Số lượng</th>
                <th>Thành tiền</th>
              </tr>
            </thead>

            <tbody>
              <tr v-for="item in order.items || []" :key="item.lineKey || item.product_id">
                <td class="invoice-thumb-cell">
                  <img
                    v-if="item.thumbnail && !failedImages.has(item.thumbnail)"
                    :src="item.thumbnail"
                    class="admin-thumb invoice-thumb"
                    :alt="item.name || 'Ảnh sản phẩm'"
                    @error="imageFailed(item.thumbnail)"
                  />
                  <div v-else class="admin-thumb-placeholder" role="img"
                    :aria-label="`Không có ảnh: ${item.name || 'Sản phẩm'}`">Không ảnh</div>
                </td>
                <td>
                  <div class="invoice-product-name">{{ item.name }}</div>
                  <div v-if="item.expiryChoice">{{ item.expiryChoice.group==='long' ? 'Hàng có hạn sử dụng dài' : item.expiryChoice.group==='promotion' ? 'Hàng giảm giá cận hạn' : 'Hàng hạn dùng khác' }}</div>
                  <div v-for="allocation in item.batchAllocations || []" :key="allocation.batchId">Lô {{ allocation.batchNumber }} · HSD {{ formatDate(allocation.expiryDate) }} · {{ allocation.quantity }} {{ item.unit }}<span v-if="allocation.discountAmount"> · Giảm {{ formatPrice(allocation.discountAmount) }} cho {{ allocation.discountQuantity }} sản phẩm</span></div>
                </td>
                <td>{{ formatPrice(item.price) }}</td>
                <td>{{ item.quantity }}</td>
                <td>
                  <strong>{{ formatPrice(item.subtotal) }}</strong>
                </td>
              </tr>
            </tbody>
          </AdminTable>
        </AdminTableRegion>

        <div class="invoice-bottom">
          <div class="invoice-payment-box">
            <div class="invoice-section-title">Phương thức thanh toán</div>

            <div
              class="invoice-payment-tag"
              :class="
                order.payment_method === 'paypal'
                  ? 'invoice-payment-tag--paypal'
                  : 'invoice-payment-tag--cod'
              "
            >
              {{ order.payment_method === "paypal" ? "PayPal" : "COD" }}
            </div>

            <div class="invoice-note">
              Nếu là PayPal, thanh toán đã được xử lý trực tuyến. Nếu là COD,
              khách hàng sẽ thanh toán khi nhận hàng.
            </div>

            <div class="invoice-actions">
              <button class="invoice-link-btn" @click="handlePrintInvoice">
                <i class="fa-solid fa-print"></i>
                <span>In hóa đơn</span>
              </button>

              <button
                v-if="!order?.invoice_sent"
                class="admin-btn admin-btn--success"
                :disabled="sendingInvoice || !canUpdateOrders || ['queued', 'processing', 'failed'].includes(order.invoice_status)"
                :title="
                  !canUpdateOrders
                    ? 'Ban khong co quyen cap nhat don hang'
                    : ''
                "
                @click="handleSendInvoice"
              >
                <i class="fa-solid fa-paper-plane"></i>
                <span>{{
                  sendingInvoice ? "Đang tiếp nhận..." : "Gửi hóa đơn"
                }}</span>
              </button>
              <div
                v-if="order?.invoice_sent"
                style="color: #28a745; font-weight: 600"
              >
                ✔ Hóa đơn đã được gửi
              </div>
              <div v-else-if="order.invoice_status" role="status">
                {{ order.invoice_status === 'failed' ? 'Lần gửi gần nhất thất bại; hệ thống sẽ thử lại.'
                  : order.invoice_status === 'processing' ? 'Đang xử lý gửi hóa đơn' : 'Hóa đơn đã được đưa vào hàng đợi' }}
                <button class="invoice-link-btn" @click="fetchOrder">Làm mới trạng thái</button>
              </div>
            </div>
          </div>

          <div class="invoice-total-box">
            <AdminTable class="admin-table--total">
              <tbody>
                <tr>
                  <th>Tiền hàng</th>
                  <td>
                    {{ formatPrice(invoiceAmounts.subtotal) }}
                  </td>
                </tr>
                <tr v-if="invoiceAmounts.discount !== 0">
                  <th>Giảm giá</th>
                  <td>{{ invoiceAmounts.discount === null ? 'Chưa có dữ liệu' : '−' + formatPrice(invoiceAmounts.discount) }}</td>
                </tr>
                <tr>
                  <th>Phí vận chuyển</th>
                  <td>{{ formatPrice(invoiceAmounts.shipping) }}</td>
                </tr>
                <tr>
                  <th>Tổng tiền</th>
                  <td class="invoice-total-final">
                    {{ formatPrice(invoiceAmounts.total) }}
                  </td>
                </tr>
              </tbody>
            </AdminTable>
          </div>
        </div>
      </AdminPanelBody>
    </AdminPanel>
  </div>
</template>
<style>
@media print {
  @page { size: A4 portrait; margin: 12mm; }

  /* Keep the desktop invoice layout on paper; A4 also matches the mobile
     breakpoints. Reset the shell so invisible navigation leaves no extra pages. */
  body:has(.admin-invoice-panel) {
    margin: 0 !important;
    background: var(--admin-card) !important;
  }

  body:has(.admin-invoice-panel) * {
    visibility: hidden;
  }

  body:has(.admin-invoice-panel) .admin-invoice-panel,
  body:has(.admin-invoice-panel) .admin-invoice-panel * {
    visibility: visible;
    /* Bootstrap's print reset otherwise forces every label to black. */
    color: var(--invoice-print-ink) !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  body:has(.admin-invoice-panel) .admin-layout,
  body:has(.admin-invoice-panel) .admin-shell,
  body:has(.admin-invoice-panel) .admin-content,
  body:has(.admin-invoice-panel) .admin-page {
    display: block;
    position: static;
    width: auto;
    min-width: 0;
    height: auto;
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow: visible;
  }

  body:has(.admin-invoice-panel) #app > :not(.admin-layout),
  body:has(.admin-invoice-panel) .admin-page > :not(.admin-page):not(.admin-invoice-panel),
  body:has(.admin-invoice-panel) .admin-topbar,
  body:has(.admin-invoice-panel) .admin-sidebar,
  body:has(.admin-invoice-panel) .admin-toast-container,
  body:has(.admin-invoice-panel) .expiry-navigation-toggle,
  body:has(.admin-invoice-panel) .expiry-navigation-backdrop,
  .admin-invoice-panel .invoice-actions {
    display: none !important;
  }

  .admin-invoice-panel {
    --invoice-print-ink: #455d78;
    --invoice-print-surface: #fafbfd;
    position: static;
    width: 100%;
    margin: 0;
    overflow: visible;
    border-radius: 0;
    background: var(--admin-card) !important;
    font-size: 10pt;
    line-height: 1.45;
    box-shadow: none !important;
    border: 0 !important;
  }

  .admin-invoice-panel .admin-panel__header {
    padding: 0 0 8px;
    margin-bottom: 12px;
    border-color: var(--admin-border);
    font-size: 11pt;
  }

  .admin-invoice-panel .admin-panel__body { padding: 0; }
  .admin-invoice-panel .invoice-hero { flex-direction: row; align-items: flex-start; margin-bottom: 12px; padding-bottom: 12px; break-inside: avoid; }
  .admin-invoice-panel .invoice-hero__left { gap: 10px; }
  .admin-invoice-panel .invoice-hero__icon { width: 40px; height: 40px; font-size: 22px; background: var(--invoice-print-surface) !important; }
  .admin-invoice-panel .invoice-hero__title { font-size: 20pt; }
  .admin-invoice-panel .invoice-hero__date { font-size: 9pt; }
  .admin-invoice-panel .invoice-hero__status { flex-shrink: 0; }
  body:has(.admin-invoice-panel) .invoice-hero__status .admin-badge {
    color: var(--admin-card) !important;
    background: var(--admin-info) !important;
  }

  .admin-invoice-panel .invoice-info-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; break-inside: avoid; }
  .admin-invoice-panel .invoice-card { min-width: 0; padding: 12px; background: var(--invoice-print-surface) !important; }
  .admin-invoice-panel .invoice-card__title { margin-bottom: 10px; font-size: 11pt; }
  .admin-invoice-panel .invoice-card__line { grid-template-columns: 76px minmax(0, 1fr); gap: 8px; margin-bottom: 6px; font-size: 9pt; }
  body:has(.admin-invoice-panel) .invoice-card__line span { color: var(--admin-text) !important; }
  .admin-invoice-panel .invoice-card__line strong { overflow-wrap: anywhere; }

  .admin-invoice-panel .table-responsive { overflow: visible; border: 0; }
  .admin-invoice-panel .admin-table--invoice { table-layout: fixed; }
  .admin-invoice-panel .admin-table--invoice th:nth-child(1) { width: 9%; }
  .admin-invoice-panel .admin-table--invoice th:nth-child(2) { width: 43%; }
  .admin-invoice-panel .admin-table--invoice th:nth-child(3) { width: 17%; }
  .admin-invoice-panel .admin-table--invoice th:nth-child(4) { width: 11%; }
  .admin-invoice-panel .admin-table--invoice th:nth-child(5) { width: 20%; }
  .admin-invoice-panel .admin-table th,
  .admin-invoice-panel .admin-table td { padding: 8px; border-color: var(--admin-border); font-size: 9pt; overflow-wrap: anywhere; }
  .admin-invoice-panel .admin-table th { background: var(--invoice-print-surface) !important; }
  .admin-invoice-panel .admin-table thead { display: table-header-group; }
  .admin-invoice-panel .admin-table tr { break-inside: avoid; }
  .admin-invoice-panel .invoice-thumb,
  .admin-invoice-panel .admin-thumb-placeholder { width: 42px; height: 42px; }
  .admin-invoice-panel .invoice-thumb { object-fit: contain; }

  /* A table keeps the payment note and complete totals together in Chromium's
     paged layout, where a grid can still split the final total onto a new page. */
  .admin-invoice-panel .invoice-bottom { display: table; table-layout: fixed; width: 100%; margin-top: 14px; break-inside: avoid; page-break-inside: avoid; }
  .admin-invoice-panel .invoice-payment-box { display: table-cell; padding-right: 16px; vertical-align: top; }
  .admin-invoice-panel .invoice-total-box { display: table-cell; width: 270px; vertical-align: top; }
  .admin-invoice-panel .admin-table--total { break-inside: avoid; }
  .admin-invoice-panel .admin-table--total th { width: 40%; }
  .admin-invoice-panel .invoice-section-title { margin-bottom: 8px; font-size: 12pt; }
  .admin-invoice-panel .invoice-payment-tag { min-height: 28px; margin-bottom: 8px; }
  .admin-invoice-panel .invoice-note { padding: 10px; font-size: 9pt; background: var(--invoice-print-surface) !important; }
  .admin-invoice-panel .admin-table .invoice-total-final { font-size: 13pt; }
  .admin-invoice-panel i::before { color: inherit !important; }

  .admin-invoice-panel a[href]::after {
    content: none !important;
  }
}
</style>
