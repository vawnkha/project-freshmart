<script setup>
import AdminEmptyState from '@/components/admin/common/AdminEmptyState.vue';
import AdminPageHeading from '@/components/admin/common/AdminPageHeading.vue';
import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminPanelBody from '@/components/admin/common/AdminPanelBody.vue';
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';
import AdminStatRow from '@/components/admin/common/AdminStatRow.vue';
import AdminTable from '@/components/admin/common/AdminTable.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';
import AdminToolbar from '@/components/admin/common/AdminToolbar.vue';

import { adminAlert, adminConfirm } from '@/services/admin-dialog.service';
import { normalizeId } from "@/utils/id.util";
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import inventoryBatchService from "@/services/inventory-batch.service";
import inventoryItemService from "@/services/inventory-item.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import AdminExportButton from "@/components/admin/common/AdminExportButton.vue";
import { effectiveBatchStatus } from "@/utils/batch-availability.util";
import InventoryProductIdentity from '@/components/admin/inventory/InventoryProductIdentity.vue';
import InventorySearchFilter from '@/components/admin/inventory/InventorySearchFilter.vue';
import { inventoryProductIdentity, inventoryProductLabel, inventoryBatchNumber } from '@/utils/inventory-display.util';

const route = useRoute();
const batches = ref([]);
const inventoryItems = ref([]);
const loading = ref(false);
const itemLoading = ref(false);
const actionLoadingId = ref("");
const currentPage = ref(1);
const pageSize = ref(12);
let expiryTimer;

const filters = reactive({
  keyword: "",
  status: "",
  inventoryItemId: "",
});
function batchStatus(batch) {
  return effectiveBatchStatus(batch, inventoryItems.value.find((item) => normalizeId(item) === normalizeId(batch.inventoryItemId)));
}

const filteredBatches = computed(() => {
  const q = filters.keyword.trim().toLowerCase();

  return batches.value.filter((item) => {
    const matchKeyword =
      !q ||
      [
        item.batchNumber,
        inventoryProductIdentity(item, inventoryItems.value).code,
        inventoryProductIdentity(item, inventoryItems.value).name,
        item.warehouseLocation,
        item.note,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));

    const matchStatus = !filters.status || batchStatus(item) === filters.status;
    const matchItem =
      !filters.inventoryItemId ||
      normalizeId(item.inventoryItemId) === filters.inventoryItemId;

    return matchKeyword && matchStatus && matchItem;
  });
});

const paginatedBatches = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredBatches.value.slice(start, start + pageSize.value);
});

const totalQuantity = computed(() =>
  filteredBatches.value.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
);

const availableCount = computed(
  () => filteredBatches.value.filter((item) => batchStatus(item) === "available").length,
);

const lockedCount = computed(
  () => filteredBatches.value.filter((item) => item.status === "locked").length,
);


function normalizeList(res) {
  return Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
}

function getId(item) {
  return item?._id || item?.id || "";
}

function formatDate(value) {
  if (!value) return "---";
  return new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function formatPrice(value) {
  return Number(value || 0).toLocaleString("vi-VN") + " VND";
}

function statusText(status) {
  if (status === "expired") return "Hết hạn";
  if (status === "unavailable") return "Không khả dụng";
  if (status === "available") return "Có sẵn";
  if (status === "locked") return "Đang khóa";
  if (status === "sold_out") return "Hết hàng";
  return status || "---";
}

function itemOptionLabel(item) {
  return inventoryProductLabel(item);
}

function selectedInventoryItemLabel() {
  const item = inventoryItems.value.find(
    (entry) => getId(entry) === filters.inventoryItemId,
  );
  return item ? itemOptionLabel(item) : 'Sản phẩm đã chọn';
}

function statusClass(status) {
  if (["expired", "unavailable"].includes(status)) return "admin-badge--danger";
  if (status === "available") return "admin-badge--success";
  if (status === "locked") return "admin-badge--warning";
  if (status === "sold_out") return "admin-badge--danger";
  return "admin-badge--info";
}

function syncQueryFilter() {
  const itemId = route.query.inventoryItemId;
  filters.inventoryItemId = typeof itemId === "string" ? itemId : "";
}

async function fetchBatches() {
  loading.value = true;
  try {
    const res = await inventoryBatchService.getAll();
    batches.value = normalizeList(res);
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể tải lô hàng"));
  } finally {
    loading.value = false;
  }
}

async function fetchInventoryItems() {
  itemLoading.value = true;
  try {
    const res = await inventoryItemService.getAll();
    inventoryItems.value = normalizeList(res);
  } catch (error) {
    console.error(error);
    inventoryItems.value = [];
  } finally {
    itemLoading.value = false;
  }
}

async function lockBatch(item) {
  if (!(await adminConfirm("Khóa lô hàng này?"))) return;

  actionLoadingId.value = getId(item);
  try {
    await inventoryBatchService.lock(getId(item));
    await fetchBatches();
    (await adminAlert("Khóa lô hàng thành công"));
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể khóa lô hàng"));
  } finally {
    actionLoadingId.value = "";
  }
}

async function unlockBatch(item) {
  if (!(await adminConfirm("Mở khóa lô hàng này?"))) return;

  actionLoadingId.value = getId(item);
  try {
    await inventoryBatchService.unlock(getId(item));
    await fetchBatches();
    (await adminAlert("Mở khóa lô hàng thành công"));
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể mở khóa lô hàng"));
  } finally {
    actionLoadingId.value = "";
  }
}

watch(
  () => route.query.inventoryItemId,
  () => {
    syncQueryFilter();
    currentPage.value = 1;
  },
  { immediate: true },
);

watch(
  () => [filters.keyword, filters.status, filters.inventoryItemId],
  () => {
    currentPage.value = 1;
  },
);

watch(filteredBatches, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) currentPage.value = maxPage;
});

onMounted(() => {
  expiryTimer = setInterval(fetchBatches, 60000);
  fetchBatches();
  fetchInventoryItems();
});
onUnmounted(() => clearInterval(expiryTimer));
</script>

<template>
  <div class="admin-page">
    <AdminPageHeading stacked title="Lô hàng" description="Theo dõi batch theo FEFO, hạn dùng và trạng thái khóa/mở khóa." />

    <AdminStatRow class="admin-stat-row--orders" :items="[
        { label: 'Tổng lô', value: filteredBatches.length },
        { label: 'Có sẵn', value: availableCount },
        { label: 'Đang khóa', value: lockedCount },
        { label: 'Tổng SL', value: totalQuantity },
      ]" />

    <AdminPanel>
      <AdminPanelHeader flex title="Danh sách lô hàng">
        <template #actions>
          <div class="admin-action-stack admin-action-stack--row">
          <AdminExportButton mode="batches" :rows="filteredBatches" :disabled="loading || itemLoading || !!actionLoadingId" />
          <button class="admin-btn admin-btn--secondary" @click="fetchBatches">Làm mới</button>
        </div>
        </template>
      </AdminPanelHeader>

      <AdminPanelBody>
        <AdminToolbar class="inventory-filter-toolbar">
          <InventorySearchFilter v-model:keyword="filters.keyword" v-model:inventory-item-id="filters.inventoryItemId" :items="inventoryItems" :loading="itemLoading" placeholder="Tìm mã lô, tên/mã sản phẩm, vị trí hoặc chọn sản phẩm" />
          <div>
            <select v-model="filters.status" class="admin-toolbar__select" aria-label="Trạng thái lô hàng">
              <option value="">Tất cả trạng thái</option>
              <option value="available">Có sẵn</option>
              <option value="locked">Đang khóa</option>
              <option value="sold_out">Hết hàng</option>
              <option value="expired">Hết hạn</option>
              <option value="unavailable">Không khả dụng</option>
            </select>
          </div>
        </AdminToolbar>

        <div v-if="filters.inventoryItemId" class="inventory-filter-chip">
          <span>Đang lọc sản phẩm: <strong>{{ selectedInventoryItemLabel() }}</strong></span>
          <button type="button" class="inventory-filter-chip__clear" aria-label="Bỏ lọc sản phẩm" @click="filters.inventoryItemId = ''">×</button>
        </div>

        <AdminEmptyState v-if="loading">Đang tải lô hàng...</AdminEmptyState>
        <AdminEmptyState v-else-if="!filteredBatches.length">
          Chưa có lô hàng phù hợp
        </AdminEmptyState>

        <AdminTableRegion v-else>
          <AdminTable class="admin-table--orders">
            <thead>
              <tr>
                <th>Số lô</th>
                <th>Sản phẩm</th>
                <th>Số lượng</th>
                <th>Giá nhập</th>
                <th>Hạn dùng</th>
                <th>Vị trí</th>
                <th>Trạng thái</th>
                <th>Ngày tạo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in paginatedBatches" :key="getId(item)">
                <td>
                  <strong>{{ inventoryBatchNumber(item) }}</strong>
                </td>
                <td>
                  <InventoryProductIdentity :record="item" :inventory-items="inventoryItems" />
                </td>
                <td>{{ item.quantity || 0 }} {{ item.unit || "" }}</td>
                <td>{{ formatPrice(item.importPrice) }}</td>
                <td>{{ formatDate(item.expiryDate) }}</td>
                <td>{{ item.warehouseLocation || "---" }}</td>
                <td>
                  <span class="admin-badge" :class="statusClass(batchStatus(item))">
                    {{ statusText(batchStatus(item)) }}
                  </span>
                </td>
                <td>{{ formatDate(item.createdAt) }}</td>
                <td>
                  <div class="admin-action-stack admin-action-stack--row">
                    <button
                      v-if="item.status === 'locked'"
                      class="admin-btn admin-btn--success"
                      :disabled="actionLoadingId === getId(item)"
                      @click="unlockBatch(item)"
                    >
                      Mở khóa
                    </button>
                    <button
                      v-else-if="item.status !== 'sold_out'"
                      class="admin-btn admin-btn--warning"
                      :disabled="actionLoadingId === getId(item)"
                      @click="lockBatch(item)"
                    >
                      Khóa
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </AdminTable>

          <AdminPagination
            v-model="currentPage"
            :total-items="filteredBatches.length"
            :page-size="pageSize"
          />
        </AdminTableRegion>
      </AdminPanelBody>
    </AdminPanel>
  </div>
</template>

<style scoped>
.inventory-sub {
  color: #7b8794;
  font-size: 12px;
  margin-top: 4px;
  max-width: 260px;
}

.inventory-filter-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  overflow-wrap: anywhere;
  background: #eef6ff;
  border: 1px solid #cfe5ff;
  border-radius: 6px;
  color: #255d91;
  font-size: 13px;
  margin: 0 0 14px;
  padding: 8px 10px;
}
</style>
