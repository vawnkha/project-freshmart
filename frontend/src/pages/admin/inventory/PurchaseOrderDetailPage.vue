<script setup>
import AdminEmptyState from '@/components/admin/common/AdminEmptyState.vue';
import AdminPageHeading from '@/components/admin/common/AdminPageHeading.vue';
import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminPanelBody from '@/components/admin/common/AdminPanelBody.vue';
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';
import AdminTable from '@/components/admin/common/AdminTable.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';
import PurchaseOrderPrint from '@/components/admin/inventory/PurchaseOrderPrint.vue';

import { adminAlert, adminConfirm } from '@/services/admin-dialog.service';
import { normalizeId } from "@/utils/id.util";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import purchaseOrderService from "@/services/purchase-order.service";

const route = useRoute();
const router = useRouter();
const purchaseOrder = ref(null);
const supplier = ref(null);
const loading = ref(false);
const actionLoading = ref(false);

const purchaseItems = computed(() => {
  const items = purchaseOrder.value?.items || [];
  return Array.isArray(items) ? items : [];
});

const firstInventoryItemId = computed(() => {
  return purchaseItems.value
    .map((item) => normalizeId(item.inventoryItemId))
    .find(Boolean) || "";
});

const canShowInventoryShortcuts = computed(
  () => purchaseOrder.value?.status === "imported",
);

function formatPrice(value) {
  return Number(value || 0).toLocaleString("vi-VN") + " VND";
}

function formatDate(value) {
  if (!value) return "---";
  return new Date(value).toLocaleString("vi-VN");
}

function statusText(status) {
  if (status === "draft") return "Nháp";
  if (status === "imported") return "Đã nhập kho";
  if (status === "cancelled") return "Đã hủy";
  return status || "---";
}

function goToInventoryRoute(name) {
  const query = firstInventoryItemId.value
    ? { inventoryItemId: firstInventoryItemId.value }
    : {};
  router.push({ name, query });
}

function statusClass(status) {
  if (status === "imported") return "admin-badge--success";
  if (status === "cancelled") return "admin-badge--danger";
  if (status === "draft") return "admin-badge--warning";
  return "admin-badge--info";
}

async function fetchData() {
  loading.value = true;
  try {
    const orderRes = await purchaseOrderService.getById(route.params.id);
    purchaseOrder.value = orderRes;
    supplier.value = orderRes.supplier || null;
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể tải chi tiết phiếu nhập"));
  } finally {
    loading.value = false;
  }
}

function printPurchaseOrder() {
  if (purchaseOrder.value && !loading.value && !actionLoading.value) window.print();
}

async function confirmImport() {
  if (!(await adminConfirm("Xác nhận nhập kho phiếu này?"))) return;

  actionLoading.value = true;
  try {
    const res = await purchaseOrderService.confirmImport(route.params.id);
    purchaseOrder.value = res?.data?.purchaseOrder || purchaseOrder.value;
    (await adminAlert("Nhập kho thành công"));
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể nhập kho"));
  } finally {
    actionLoading.value = false;
  }
}

async function cancelOrder() {
  if (!(await adminConfirm("Hủy phiếu nhập này?"))) return;

  actionLoading.value = true;
  try {
    const res = await purchaseOrderService.cancel(route.params.id);
    purchaseOrder.value = res?.data || purchaseOrder.value;
    (await adminAlert(res?.message || "Hủy phiếu nhập thành công"));
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể hủy phiếu nhập"));
  } finally {
    actionLoading.value = false;
  }
}

onMounted(fetchData);
</script>

<template>
  <div class="admin-page">
    <AdminPageHeading stacked title="Chi tiết phiếu nhập" />

    <AdminEmptyState v-if="loading">Đang tải phiếu nhập...</AdminEmptyState>

    <template v-else-if="purchaseOrder">
      <AdminPanel>
        <AdminPanelHeader flex :title="(purchaseOrder.purchaseCode || purchaseOrder._id)" :subtitle="' Tạo ngày ' + (formatDate(purchaseOrder.createdAt))">
        <template #actions>
          <div class="purchase-order-detail-actions">
            <button type="button" class="admin-btn admin-btn--secondary" :disabled="actionLoading" @click="printPurchaseOrder">In phiếu nhập</button>
            <button v-if="purchaseOrder.status === 'draft'" class="admin-btn admin-btn--primary" :disabled="actionLoading"
              @click="router.push({ name: 'admin-purchase-order-edit', params: { id: route.params.id } })">Sửa bản nháp</button>
            <button
              class="admin-btn admin-btn--secondary"
              @click="router.push({ name: 'admin-purchase-orders' })"
            >
              Quay lại
            </button>
            <button
              v-if="purchaseOrder.status === 'draft'"
              class="admin-btn admin-btn--success"
              :disabled="actionLoading"
              @click="confirmImport"
            >
              {{ actionLoading ? "Đang nhập..." : "Xác nhận nhập kho" }}
            </button>
            <button
              v-if="purchaseOrder.status === 'draft'"
              class="admin-btn admin-btn--danger"
              :disabled="actionLoading"
              @click="cancelOrder"
            >
              Hủy phiếu
            </button>
            <button
              v-if="canShowInventoryShortcuts"
              class="admin-btn admin-btn--primary"
              @click="goToInventoryRoute('admin-inventory-batches')"
            >
              Xem lô hàng
            </button>
            <button
              v-if="canShowInventoryShortcuts"
              class="admin-btn admin-btn--secondary"
              @click="goToInventoryRoute('admin-inventory-summaries')"
            >
              Xem tồn kho
            </button>
            <button
              v-if="canShowInventoryShortcuts"
              class="admin-btn admin-btn--secondary"
              @click="goToInventoryRoute('admin-inventory-transactions')"
            >
              Xem giao dịch kho
            </button>
          </div>
        </template>
      </AdminPanelHeader>

        <AdminPanelBody>
          <div class="purchase-order-detail-grid">
            <div class="purchase-order-detail-card">
              <span>Người lập phiếu</span>
              <strong>{{ purchaseOrder.createdByName || "Không xác định" }}</strong>
            </div>
            <div class="purchase-order-detail-card">
              <span>Trạng thái</span>
              <strong>
                <span
                  class="admin-badge"
                  :class="statusClass(purchaseOrder.status)"
                >
                  {{ statusText(purchaseOrder.status) }}
                </span>
              </strong>
            </div>
            <div class="purchase-order-detail-card">
              <span>Nhà cung cấp</span>
              <strong>{{ supplier?.name || normalizeId(purchaseOrder.supplierId) || "---" }}</strong>
            </div>
            <div class="purchase-order-detail-card">
              <span>Tổng dòng</span>
              <strong>{{ purchaseItems.length }}</strong>
            </div>
            <div class="purchase-order-detail-card">
              <span>Tổng tiền</span>
              <strong>{{ formatPrice(purchaseOrder.totalAmount) }}</strong>
            </div>
            <div class="purchase-order-detail-card">
              <span>Ngày nhập</span>
              <strong>{{ formatDate(purchaseOrder.importedAt) }}</strong>
            </div>
            <div class="purchase-order-detail-card purchase-order-detail-card--full">
              <span>Ghi chú</span>
              <strong>{{ purchaseOrder.note || "---" }}</strong>
            </div>
          </div>

          <AdminTableRegion class="mt-3">
            <AdminTable class="admin-table--orders">
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Hàng kho</th>
                  <th>Đơn vị</th>
                  <th>Quy cách</th>
                  <th>Số lượng</th>
                  <th>Giá nhập</th>
                  <th>Thành tiền</th>
                  <th>Số lô</th>
                  <th>Hạn dùng</th>
                  <th>Vị trí</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(item, index) in purchaseItems" :key="item._id || index">
                  <td>{{ index + 1 }}</td>
                  <td>
                    <strong>{{ item.itemCode }}</strong>
                    <div class="purchase-order-sub">{{ item.itemName }}</div>
                  </td>
                  <td>{{ item.unit || "---" }}</td>
                  <td>{{ item.packageSize || "---" }}</td>
                  <td>{{ item.quantity }}</td>
                  <td>{{ formatPrice(item.importPrice) }}</td>
                  <td>{{ formatPrice(item.totalPrice) }}</td>
                  <td>{{ item.batchNumber || "---" }}</td>
                  <td>{{ formatDate(item.expiryDate) }}</td>
                  <td>{{ item.warehouseLocation || "---" }}</td>
                </tr>
              </tbody>
            </AdminTable>
          </AdminTableRegion>
        </AdminPanelBody>
      </AdminPanel>

    </template>
  </div>
  <Teleport to="body">
    <PurchaseOrderPrint v-if="purchaseOrder && !loading" :order="purchaseOrder" :supplier="supplier" />
  </Teleport>
</template>

<style scoped>
.purchase-order-detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.purchase-order-detail-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.purchase-order-detail-card {
  background: #f8fafc;
  border: 1px solid #e8edf3;
  border-radius: 6px;
  display: grid;
  gap: 6px;
  padding: 12px;
}

.purchase-order-detail-card--full {
  grid-column: 1 / -1;
}

.purchase-order-detail-card span {
  color: #7b8794;
  font-size: 12px;
  font-weight: 700;
}

.purchase-order-detail-card strong {
  color: #23364d;
}

.purchase-order-sub {
  color: #7b8794;
  font-size: 12px;
  margin-top: 4px;
}

@media (max-width: 900px) {
  .purchase-order-detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
