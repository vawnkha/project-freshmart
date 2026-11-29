<script setup>
import { adminAlert } from '@/services/admin-dialog.service';
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import ordersService from "@/services/orders.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import OrderExpiryNote from "@/components/admin/orders/OrderExpiryNote.vue";
import { useAuthStore } from "@/stores/user/auth";
import { hasPermission } from "@/utils/permission.util";
import { useDialogFocus } from "@/composables/useDialogFocus";

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const orders = ref([]);
const activeShipping = ref(null);
const activeItems = ref(null);
const loading = ref(false);
const loadError = ref("");
const orderActionError = ref(null);
const orderActionNotice = ref("");
const actionBusy = ref("");
const cancelTarget = ref(null), cancelDialog = ref(null), cancelError = ref("");
const cancelOpen = computed(() => !!cancelTarget.value);
let disposed = false, readVersion = 0;
const ownerContext = () => ({ id: authStore.userId, token: authStore.accessToken });
const currentOwner = context => !disposed && context.id === authStore.userId && context.token === authStore.accessToken;
function closeCancelModal() { if (!actionBusy.value) cancelTarget.value = null; }
useDialogFocus(cancelOpen, cancelDialog, closeCancelModal);
const keyword = ref("");
const selectedStatus = ref("");
const selectedPayment = ref("");
watch(() => route.query.status, value => {
  selectedStatus.value = ['awaiting_payment', 'pending', 'processing', 'shipping', 'completed', 'canceled', 'cancel_pending'].includes(value) ? value : '';
}, { immediate: true });
watch(() => route.query.payment, value => {
  selectedPayment.value = ['pending', 'completed', 'failed', 'capture_unknown', 'refund_pending', 'refunded'].includes(value) ? value : '';
}, { immediate: true });
const canUpdateOrders = computed(() => hasPermission(authStore, "order:update"));

const currentPage = ref(1);
const pageSize = ref(12);

async function fetchOrders() {
  const context = ownerContext(), request = ++readVersion;
  loading.value = true;
  loadError.value = "";
  try {
    const res = await ordersService.getAll();
    if (currentOwner(context) && request === readVersion) orders.value = res?.data || res || [];
  } catch (error) {
    if (currentOwner(context) && request === readVersion) loadError.value = "Chưa tải được trạng thái đơn hàng mới nhất. Hãy bấm Làm mới trước khi thao tác tiếp.";
  } finally {
    if (currentOwner(context) && request === readVersion) loading.value = false;
  }
}

function paymentBadgeClass(item) {
  if (item.payment_status === "completed") return "admin-badge--success";
  if (item.payment_status === "failed") return "admin-badge--danger";
  if (item.payment_status === "refunded") return "admin-badge--info";
  return "admin-badge--warning";
}

function orderBadgeClass(item) {
  if (item.status === "completed") return "admin-badge--success";
  if (item.status === "shipping") return "admin-badge--primary";
  if (item.status === "pending") return "admin-badge--warning";
  if (item.status === "canceled") return "admin-badge--danger";
  return "admin-badge--info";
}

function paymentText(item) {
  if (item.payment_status === "completed") return "Đã thanh toán";
  if (item.payment_status === "failed") return "Thanh toán lỗi";
  if (item.payment_status === "refund_pending") return "Chờ hoàn tiền";
  if (item.payment_status === "refunded") return "Đã hoàn tiền";
  if (item.payment_status === "capture_unknown") return "Cần đối soát";
  return "Chưa thanh toán";
}

function formatPrice(value) {
  return Number(value || 0).toLocaleString("vi-VN") + " VND";
}

function formatDate(value) {
  if (!value) return "---";
  return new Date(value).toLocaleString("vi-VN");
}

async function confirmOrder(item) {
  if (disposed || actionBusy.value || loading.value || loadError.value || !orders.value.includes(item)) return;
  if (!canUpdateOrders.value) {
    (await adminAlert("Ban khong co quyen cap nhat don hang"));
    return;
  }

  if (item.deliveryAlert?.blocked) {
    orderActionError.value = { orderId: item._id, ...item.deliveryAlert };
    return;
  }

  const context = ownerContext();
  actionBusy.value = item._id;
  orderActionError.value = null;
  orderActionNotice.value = "";
  try {
    let nextStatus = "";

    if (item.status === "pending") {
      nextStatus = "processing";
    } else if (item.status === "processing") {
      nextStatus = "shipping";
    } else {
      return;
    }

    await ordersService.updateStatus(item._id, {
      status: nextStatus,
    });

    if (currentOwner(context)) await fetchOrders();
  } catch (error) {
    if (!currentOwner(context)) return;
    const payload = error?.response?.data || {};
    orderActionError.value = {
      orderId: String(item._id),
      message: payload.message || "Không thể cập nhật trạng thái đơn hàng",
      code: payload.code || "",
      affectedItems: Array.isArray(payload.details?.affectedItems) ? payload.details.affectedItems : [],
    };
    await fetchOrders();
  } finally {
    if (currentOwner(context)) actionBusy.value = "";
  }
}

function canCancel(item) {
  if (loadError.value) return false;
  if (item.payment_status === 'capture_unknown') return false;
  return (item.deliveryAlert?.blocked && ['pending', 'processing'].includes(item.status)) ||
    (item.status === 'cancel_pending' && item.payment_method === 'paypal' && item.payment_status === 'refund_pending');
}
function openCancelModal(item) {
  if (disposed || !canUpdateOrders.value || actionBusy.value || loading.value || !orders.value.includes(item) || !canCancel(item)) return;
  cancelError.value = '';
  cancelTarget.value = item;
}
async function cancelBlockedOrder() {
  const item = orders.value.find(row => row._id === cancelTarget.value?._id);
  if (disposed || !item || !canUpdateOrders.value || actionBusy.value || loading.value || !canCancel(item)) return;
  const context = ownerContext();
  actionBusy.value = item._id; cancelError.value = ''; orderActionNotice.value = ''; orderActionError.value = null;
  const reason = item.status === 'cancel_pending' ? 'Tiếp tục hoàn tiền cho đơn không đủ điều kiện giao.'
    : item.deliveryAlert?.code === 'ORDER_BATCH_EXPIRED' ? 'Hủy đơn vì lô hàng đã hết hạn sử dụng.' : 'Hủy đơn vì lô hàng không đủ điều kiện giao.';
  try {
    const result = await ordersService.cancel(item._id, reason);
    if (!currentOwner(context)) return;
    cancelTarget.value = null;
    orderActionNotice.value = result?.status === 'cancel_pending'
      ? 'Đơn đang chờ hoàn tiền PayPal. Chưa hoàn kho cho đến khi hoàn tiền thành công.'
      : result?.status === 'canceled' ? 'Đã hủy đơn hàng. Hàng được hoàn về đúng lô; lô hết hạn hoặc bị khóa không được mở bán.'
        : 'Đã tiếp nhận yêu cầu hủy. Kiểm tra trạng thái đơn hàng mới nhất.';
    await fetchOrders();
  } catch (error) {
    if (!currentOwner(context)) return;
    cancelError.value = error?.response?.data?.message || 'Chưa xác định được kết quả hủy. Hãy kiểm tra lại trạng thái đơn hàng.';
    await fetchOrders();
    if (currentOwner(context)) cancelTarget.value = orders.value.find(row => row._id === item._id) || item;
  } finally { if (currentOwner(context)) actionBusy.value = ''; }
}

watch(() => [authStore.userId, authStore.accessToken], () => {
  ++readVersion; orders.value = []; cancelTarget.value = null; actionBusy.value = ''; orderActionError.value = null; orderActionNotice.value = '';
  loadError.value = ''; activeShipping.value = null; activeItems.value = null;
  if (authStore.userId) fetchOrders();
});
watch(canUpdateOrders, allowed => { if (!allowed) cancelTarget.value = null; });
onBeforeUnmount(() => { disposed = true; ++readVersion; });

function closeShippingModal() {
  activeShipping.value = null;
}

function closeItemsModal() {
  activeItems.value = null;
}

const filteredOrders = computed(() => {
  const q = keyword.value.trim().toLowerCase();

  return orders.value.filter((item) => {
    const matchKeyword =
      !q ||
      String(item._id || "")
        .toLowerCase()
        .includes(q) ||
      String(item.user?.name || "")
        .toLowerCase()
        .includes(q) ||
      String(item.user?.email || "")
        .toLowerCase()
        .includes(q) ||
      String(item.shipping_address?.fullName || "")
        .toLowerCase()
        .includes(q) ||
      String(item.shipping_address?.phone || "")
        .toLowerCase()
        .includes(q);

    const matchStatus =
      !selectedStatus.value || ({ delivered: 'completed', confirmed: 'processing', cancelled: 'canceled' }[item.status] || item.status) === selectedStatus.value;

    const matchPayment =
      !selectedPayment.value || item.payment_status === selectedPayment.value;

    return matchKeyword && matchStatus && matchPayment;
  });
});

const paginatedOrders = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  const end = start + pageSize.value;
  return filteredOrders.value.slice(start, end);
});

const totalOrders = computed(() => filteredOrders.value.length);
const pendingOrders = computed(
  () => filteredOrders.value.filter((item) => item.status === "pending").length,
);
const shippingOrders = computed(
  () =>
    filteredOrders.value.filter((item) => item.status === "shipping").length,
);
const completedOrders = computed(
  () =>
    filteredOrders.value.filter((item) => item.status === "completed").length,
);

watch([keyword, selectedStatus, selectedPayment], () => {
  currentPage.value = 1;
});

watch(filteredOrders, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) {
    currentPage.value = maxPage;
  }
});

onMounted(fetchOrders);
</script>

<template>
  <div class="admin-page admin-orders-page">
    <div class="admin-page-title admin-page-title--stack">
      <h1>Quản lý đơn hàng</h1>
      <p>Danh sách tất cả đơn hàng</p>
    </div>

    <div class="admin-stat-row admin-stat-row--orders">
      <div class="admin-stat-card">
        <div class="admin-stat-card__label">Tổng đơn hàng</div>
        <div class="admin-stat-card__value">{{ totalOrders }}</div>
      </div>

      <div class="admin-stat-card">
        <div class="admin-stat-card__label">Chờ xác nhận</div>
        <div class="admin-stat-card__value">{{ pendingOrders }}</div>
      </div>

      <div class="admin-stat-card">
        <div class="admin-stat-card__label">Đang giao</div>
        <div class="admin-stat-card__value">{{ shippingOrders }}</div>
      </div>

      <div class="admin-stat-card">
        <div class="admin-stat-card__label">Hoàn thành</div>
        <div class="admin-stat-card__value">{{ completedOrders }}</div>
      </div>
    </div>

    <section class="admin-panel admin-panel--orders">
      <div class="admin-panel__header admin-panel__header--flex">
        <div>
          <div class="admin-panel__header-title">Danh sách đơn hàng</div>
          <div class="admin-panel__header-subtitle">
            Trang quản lý đơn hàng cho phép admin xác nhận, xem và theo dõi đơn
            hàng.
          </div>
        </div>

        <button class="admin-btn admin-btn--secondary" :disabled="loading || !!actionBusy" @click="fetchOrders">
          Làm mới
        </button>
      </div>

      <p v-if="orderActionNotice" class="admin-order-action-notice" role="status">{{ orderActionNotice }}</p>
      <p v-if="loadError" class="admin-alert admin-alert--danger" role="alert">{{ loadError }}</p>

      <div v-if="orderActionError" class="admin-alert admin-alert--danger" role="alert">
        <strong>{{ orderActionError.message }}</strong>
        <p>Đơn hàng: {{ orderActionError.orderId }}</p>
        <ul v-if="orderActionError.affectedItems?.length">
          <li v-for="issue in orderActionError.affectedItems" :key="issue.batchId">
            {{ issue.productName }} — lô {{ issue.batchNumber }} — {{ issue.quantity }} sản phẩm —
            {{ issue.reason === 'expired' ? 'đã hết hạn' : 'đang bị khóa' }}
          </li>
        </ul>
      </div>

      <div class="admin-panel__body">
        <div class="row admin-toolbar">
          <div class="col-md-6 col-lg-6">
            <input
              v-model="keyword"
              type="text"
              class="admin-toolbar__input"
              placeholder="Tìm kiếm"
            />
          </div>

          <div class="col-md-3 col-lg-3">
            <select v-model="selectedStatus" class="admin-toolbar__select">
              <option value="">Tất cả trạng thái</option>
              <option value="awaiting_payment">Chờ thanh toán</option>
              <option value="pending">Chờ xác nhận</option>
              <option value="processing">Đang xử lý</option>
              <option value="shipping">Đang giao</option>
              <option value="completed">Hoàn thành</option>
              <option value="canceled">Đã hủy</option>
              <option value="cancel_pending">Chờ hoàn tiền</option>
            </select>
          </div>

          <div class="col-md-3 col-lg-3">
            <select v-model="selectedPayment" class="admin-toolbar__select">
              <option value="">Tất cả thanh toán</option>
              <option value="pending">Chưa thanh toán</option>
              <option value="completed">Đã thanh toán</option>
              <option value="failed">Thất bại</option>
              <option value="capture_unknown">Cần đối soát PayPal</option>
              <option value="refund_pending">Chờ hoàn tiền</option>
              <option value="refunded">Đã hoàn tiền</option>
            </select>
          </div>
        </div>

        <div v-if="loading" class="admin-empty-state">
          Đang tải dữ liệu đơn hàng...
        </div>

        <div v-else-if="!filteredOrders.length" class="admin-empty-state">
          Không có đơn hàng phù hợp
        </div>

        <div v-else class="table-responsive">
          <table class="admin-table admin-table--orders">
            <thead>
              <tr>
                <th>ID</th>
                <th>Thông tin người đặt</th>
                <th>Tổng tiền</th>
                <th>Trạng thái đơn hàng</th>
                <th>Trạng thái thanh toán</th>
                <th>Chi tiết đơn hàng</th>
                <th>Thông tin địa chỉ</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              <template v-for="item in paginatedOrders" :key="item._id">
              <tr>
                <td>
                  <div class="admin-order-id">
                    <strong>{{ item._id }}</strong>
                    <small>{{ formatDate(item.created_at) }}</small>
                  </div>
                </td>

                <td class="text-center">
                  <div class="admin-customer-info">
                    <strong>
                      {{
                        item.user?.name ||
                        item.shipping_address?.fullName ||
                        item.customer_name ||
                        "-"
                      }}
                    </strong>
                  </div>
                </td>

                <td class="admin-price-cell">
                  {{ formatPrice(item.total_price) }}
                </td>

                <td class="text-center">
                  <div class="admin-order-status">
                    <span class="admin-badge" :class="orderBadgeClass(item)">
                      {{ item.status_text }}
                    </span>
                    <span v-if="item.deliveryAlert?.blocked" class="admin-badge admin-badge--danger">
                      {{ item.deliveryAlert.code === 'ORDER_BATCH_EXPIRED' ? 'Lô hết hạn' : 'Lô bị khóa' }}
                    </span>
                  </div>
                </td>

                <td class="text-center">
                  <div class="admin-payment-info">
                    <span class="admin-badge" :class="paymentBadgeClass(item)">
                      {{ paymentText(item) }}
                    </span>
                    <small>{{
                      (item.payment_method || "cod").toUpperCase()
                    }}</small>
                  </div>
                </td>

                <td class="text-center">
                  <button
                    class="admin-btn admin-btn--info"
                    @click="activeItems = item"
                  >
                    Xem
                  </button>
                </td>

                <td class="text-center">
                  <button
                    class="admin-btn admin-btn--primary"
                    @click="activeShipping = item"
                  >
                    Xem
                  </button>
                </td>

                <td>
                  <div class="admin-action-stack">
                    <button
                      v-if="
                        item.status === 'pending' ||
                        item.status === 'processing'
                      "
                      class="admin-btn admin-btn--success"
                      :disabled="!canUpdateOrders || !!actionBusy || loading || !!loadError || !!item.deliveryAlert?.blocked"
                      :title="
                        !canUpdateOrders
                          ? 'Ban khong co quyen cap nhat don hang'
                          : item.deliveryAlert?.blocked ? item.deliveryAlert.message : ''
                      "
                      @click="confirmOrder(item)"
                    >
                      {{
                        item.status === "pending" ? "Xác nhận đơn" : "Giao hàng"
                      }}
                    </button>

                    <button v-if="canCancel(item)" type="button" class="admin-btn admin-btn--danger"
                      :disabled="!canUpdateOrders || !!actionBusy || loading" @click="openCancelModal(item)">
                      {{ item.status === 'cancel_pending' ? 'Tiếp tục hoàn tiền' : 'Hủy đơn' }}
                    </button>

                    <button
                      class="admin-btn admin-btn--primary"
                      @click="
                        router.push({
                          name: 'admin-order-detail',
                          params: { id: item._id },
                        })
                      "
                    >
                      Xem chi tiết
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="item.deliveryAlert?.blocked && item.deliveryAlert.code === 'ORDER_BATCH_EXPIRED'" class="admin-order-expiry-note-row">
                <td colspan="8"><OrderExpiryNote :order="item" /></td>
              </tr>
              </template>
            </tbody>
          </table>

          <AdminPagination
            v-model="currentPage"
            :total-items="filteredOrders.length"
            :page-size="pageSize"
          />
        </div>
      </div>
    </section>

    <div v-if="cancelTarget" class="admin-modal-mask" @click.self="closeCancelModal">
      <div ref="cancelDialog" class="admin-modal admin-modal--order admin-order-cancel-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-order-title" aria-describedby="cancel-order-description" tabindex="-1">
        <div class="admin-modal__header">
          <h2 id="cancel-order-title" class="admin-modal__title">{{ cancelTarget.status === 'cancel_pending' ? 'Tiếp tục hoàn tiền' : 'Hủy đơn không thể giao' }}</h2>
          <button type="button" class="admin-btn admin-btn--secondary" :disabled="!!actionBusy" aria-label="Đóng" @click="closeCancelModal">×</button>
        </div>
        <div class="admin-modal__body">
          <p><strong>Mã đơn hàng:</strong> {{ cancelTarget._id }}</p>
          <p id="cancel-order-description">{{ cancelTarget.deliveryAlert?.message || 'Đơn đang chờ hoàn tiền PayPal.' }}</p>
          <p v-if="cancelTarget.payment_method === 'paypal' && ['completed', 'refund_pending'].includes(cancelTarget.payment_status)">Hệ thống sẽ yêu cầu hoàn tiền PayPal. Chỉ sau khi hoàn tiền thành công, đơn mới chuyển sang đã hủy và hoàn kho.</p>
          <p v-else>Đơn sẽ được hủy và hoàn hàng về đúng lô. Lô hết hạn hoặc bị khóa không được mở bán trở lại.</p>
          <p>Nếu khách vẫn muốn mua, hãy tạo đơn mới với lô còn hạn; hệ thống không tự đổi lô trong đơn này.</p>
          <p v-if="cancelError" class="admin-form__error" role="alert">{{ cancelError }}</p>
        </div>
        <div class="admin-modal__footer">
          <button type="button" class="admin-btn admin-btn--secondary" :disabled="!!actionBusy" @click="closeCancelModal">Đóng</button>
          <button type="button" class="admin-btn admin-btn--danger" :disabled="!canUpdateOrders || !!actionBusy || loading || !canCancel(cancelTarget)" @click="cancelBlockedOrder">{{ actionBusy ? 'Đang xử lý…' : cancelTarget.status === 'cancel_pending' ? 'Tiếp tục hoàn tiền' : 'Xác nhận hủy đơn' }}</button>
        </div>
      </div>
    </div>

    <div
      v-if="activeShipping"
      class="admin-modal-mask"
      @click.self="closeShippingModal"
    >
      <div class="admin-modal admin-modal--order">
        <div class="admin-modal__header">
          <div class="admin-modal__title">Thông tin giao hàng</div>
          <button
            class="admin-btn admin-btn--secondary"
            @click="closeShippingModal"
          >
            ×
          </button>
        </div>

        <div class="admin-modal__body">
          <div class="admin-detail-grid">
            <div class="admin-detail-card">
              <span>Người nhận</span>
              <strong>{{
                activeShipping.shipping_address?.fullName || "---"
              }}</strong>
            </div>

            <div class="admin-detail-card">
              <span>Số điện thoại</span>
              <strong>{{
                activeShipping.shipping_address?.phone || "---"
              }}</strong>
            </div>

            <div class="admin-detail-card admin-detail-card--full">
              <span>Địa chỉ</span>
              <strong>{{
                activeShipping.shipping_address?.address || "---"
              }}</strong>
            </div>

            <div class="admin-detail-card">
              <span>Thành phố</span>
              <strong>{{
                activeShipping.shipping_address?.city || "---"
              }}</strong>
            </div>

            <div class="admin-detail-card">
              <span>Trạng thái</span>
              <strong>{{ activeShipping.status_text || "---" }}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="activeItems"
      class="admin-modal-mask"
      @click.self="closeItemsModal"
    >
      <div class="admin-modal admin-modal--order admin-modal--wide">
        <div class="admin-modal__header">
          <div class="admin-modal__title">Chi tiết hóa đơn</div>
          <button
            class="admin-btn admin-btn--secondary"
            @click="closeItemsModal"
          >
            ×
          </button>
        </div>

        <div class="admin-modal__body">
          <div class="admin-order-summary">
            <div class="admin-order-summary__item">
              <span>Tổng sản phẩm</span>
              <strong>{{ activeItems.items?.length || 0 }}</strong>
            </div>
            <div class="admin-order-summary__item">
              <span>Tổng tiền</span>
              <strong>{{ formatPrice(activeItems.total_price) }}</strong>
            </div>
          </div>

          <div class="table-responsive">
            <table class="admin-table admin-table--orders">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tên sản phẩm</th>
                  <th>Số lượng</th>
                  <th>Đơn giá</th>
                  <th>Thành tiền</th>
                </tr>
              </thead>

              <tbody>
                <tr
                  v-for="(sub, index) in activeItems.items || []"
                  :key="index"
                >
                  <td>{{ index + 1 }}</td>
                  <td>{{ sub.name }}</td>
                  <td>{{ sub.quantity }}</td>
                  <td>{{ formatPrice(sub.price) }}</td>
                  <td>{{ formatPrice(sub.subtotal) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-orders-page .admin-panel--orders > .admin-panel__body > .table-responsive > .admin-table--orders { min-width: 1100px; }
.admin-orders-page .admin-order-status { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.admin-orders-page .admin-order-status .admin-badge { display: inline-flex; align-items: center; justify-content: center; min-height: 30px; line-height: 1.4; white-space: nowrap; }
.admin-orders-page .admin-table--orders .admin-order-expiry-note-row > td { padding: 0; white-space: normal; }
.admin-orders-page .admin-order-action-notice { margin: 16px 24px 0; padding: 12px 16px; border: 1px solid var(--admin-border); border-radius: 6px; color: var(--admin-sidebar); background: var(--admin-bg); }
.admin-orders-page .admin-order-cancel-modal .admin-modal__title { margin: 0; font-size: 20px; }
.admin-orders-page .admin-order-cancel-modal .admin-modal__body { overflow-wrap: anywhere; }
.admin-orders-page .admin-order-cancel-modal .admin-modal__footer { flex-wrap: wrap; }
</style>
