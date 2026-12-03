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

import { adminAlert } from '@/services/admin-dialog.service';
import { normalizeId } from "@/utils/id.util";
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import inventorySummaryService from "@/services/inventory-summary.service";
import inventoryItemService from "@/services/inventory-item.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import AdminExportButton from "@/components/admin/common/AdminExportButton.vue";
import InventoryProductIdentity from '@/components/admin/inventory/InventoryProductIdentity.vue';
import InventorySearchFilter from '@/components/admin/inventory/InventorySearchFilter.vue';
import { inventoryProductIdentity, inventoryProductLabel } from '@/utils/inventory-display.util';

const route = useRoute();
const router = useRouter();
const summaries = ref([]);
const inventoryItems = ref([]);
const loading = ref(false);
const itemLoading = ref(false);
const currentPage = ref(1);
const pageSize = ref(12);

const filters = reactive({
  keyword: "",
  stockState: "",
  inventoryItemId: "",
});

const filteredSummaries = computed(() => {
  const q = filters.keyword.trim().toLowerCase();

  return summaries.value.filter((item) => {
    const available = getAvailableQuantity(item);
    const locked = Number(item.lockedQuantity || 0);
    const matchKeyword =
      !q ||
      [inventoryProductIdentity(item, inventoryItems.value).code, inventoryProductIdentity(item, inventoryItems.value).name, item.unit]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));

    const matchState =
      !filters.stockState ||
      (filters.stockState === "available" && available > 0) ||
      (filters.stockState === "empty" && available <= 0) ||
      (filters.stockState === "locked" && locked > 0);
    const matchItem =
      !filters.inventoryItemId ||
      normalizeId(item.inventoryItemId) === filters.inventoryItemId;

    return matchKeyword && matchState && matchItem;
  });
});

const paginatedSummaries = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredSummaries.value.slice(start, start + pageSize.value);
});

const totalQuantity = computed(() =>
  filteredSummaries.value.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
);

const totalAvailable = computed(() =>
  filteredSummaries.value.reduce(
    (sum, item) => sum + Number(getAvailableQuantity(item) || 0),
    0,
  ),
);

const totalLocked = computed(() =>
  filteredSummaries.value.reduce(
    (sum, item) => sum + Number(item.lockedQuantity || 0),
    0,
  ),
);

function normalizeList(res) {
  return Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
}

function getId(item) {
  return item?._id || item?.id || "";
}

function formatDate(value) {
  if (!value) return "---";
  return new Date(value).toLocaleString("vi-VN");
}

function getAvailableQuantity(item) {
  return Number(item.availableQuantity ?? item.quantity ?? 0);
}

function stockClass(item) {
  if (getAvailableQuantity(item) <= 0) return "admin-badge--danger";
  if (Number(item.lockedQuantity || 0) > 0) return "admin-badge--warning";
  return "admin-badge--success";
}

function stockText(item) {
  if (getAvailableQuantity(item) <= 0) return "Hết hàng";
  if (Number(item.lockedQuantity || 0) > 0) return "Có khóa";
  return "Còn hàng";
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

function goToBatches(item) {
  router.push({
    name: "admin-inventory-batches",
    query: { inventoryItemId: normalizeId(item.inventoryItemId) },
  });
}

function goToTransactions(item) {
  router.push({
    name: "admin-inventory-transactions",
    query: { inventoryItemId: normalizeId(item.inventoryItemId) },
  });
}

async function fetchSummaries() {
  loading.value = true;
  try {
    const res = await inventorySummaryService.getAll();
    summaries.value = normalizeList(res);
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể tải tồn kho tổng"));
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

function syncQueryFilter() {
  const itemId = route.query.inventoryItemId;
  filters.inventoryItemId = typeof itemId === "string" ? itemId : "";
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
  () => [filters.keyword, filters.stockState, filters.inventoryItemId],
  () => {
    currentPage.value = 1;
  },
);

watch(filteredSummaries, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) currentPage.value = maxPage;
});

onMounted(() => {
  fetchSummaries();
  fetchInventoryItems();
});
</script>

<template>
  <div class="admin-page">
    <AdminPageHeading stacked title="Tồn kho tổng" description="Tổng hợp tồn theo inventory item, dùng để đối chiếu batch và giao dịch kho." />

    <AdminStatRow class="admin-stat-row--orders" :items="[
        { label: 'Tổng item', value: filteredSummaries.length },
        { label: 'Tổng tồn', value: totalQuantity },
        { label: 'Có sẵn', value: totalAvailable },
        { label: 'Đang khóa', value: totalLocked },
      ]" />

    <AdminPanel>
      <AdminPanelHeader flex title="Danh sách tồn kho">
        <template #actions>
          <div class="admin-action-stack admin-action-stack--row">
          <AdminExportButton mode="summaries" :rows="filteredSummaries" :disabled="loading || itemLoading" />
          <button class="admin-btn admin-btn--secondary" @click="fetchSummaries">Làm mới</button>
        </div>
        </template>
      </AdminPanelHeader>

      <AdminPanelBody>
        <AdminToolbar class="inventory-filter-toolbar">
          <InventorySearchFilter v-model:keyword="filters.keyword" v-model:inventory-item-id="filters.inventoryItemId" :items="inventoryItems" :loading="itemLoading" placeholder="Tìm tên/mã sản phẩm, đơn vị hoặc chọn sản phẩm" />
          <div>
            <select v-model="filters.stockState" class="admin-toolbar__select" aria-label="Tình trạng tồn kho">
              <option value="">Tất cả tình trạng</option>
              <option value="available">Còn hàng</option>
              <option value="empty">Hết hàng</option>
              <option value="locked">Có tồn đang khóa</option>
            </select>
          </div>
        </AdminToolbar>

        <div v-if="filters.inventoryItemId" class="inventory-filter-chip">
          <span>Đang lọc sản phẩm: <strong>{{ selectedInventoryItemLabel() }}</strong></span>
          <button type="button" class="inventory-filter-chip__clear" aria-label="Bỏ lọc sản phẩm" @click="filters.inventoryItemId = ''">×</button>
        </div>

        <AdminEmptyState v-if="loading">Đang tải tồn kho...</AdminEmptyState>
        <AdminEmptyState v-else-if="!filteredSummaries.length">
          Chưa có tồn kho phù hợp
        </AdminEmptyState>

        <AdminTableRegion v-else>
          <AdminTable class="admin-table--orders">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Tổng tồn</th>
                <th>Có sẵn</th>
                <th>Đang khóa</th>
                <th>Hết hạn</th>
                <th>Tình trạng</th>
                <th>Cập nhật</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in paginatedSummaries" :key="getId(item)">
                <td>
                  <InventoryProductIdentity :record="item" :inventory-items="inventoryItems" />
                </td>
                <td>{{ item.quantity || 0 }} {{ item.unit || "" }}</td>
                <td>{{ getAvailableQuantity(item) }} {{ item.unit || "" }}</td>
                <td>{{ item.lockedQuantity || 0 }} {{ item.unit || "" }}</td>
                <td>{{ item.expiredQuantity || 0 }} {{ item.unit || "" }}</td>
                <td>
                  <span class="admin-badge" :class="stockClass(item)">
                    {{ stockText(item) }}
                  </span>
                </td>
                <td>{{ formatDate(item.updatedAt) }}</td>
                <td>
                  <div class="admin-action-stack admin-action-stack--row">
                    <button class="admin-btn admin-btn--primary" @click="goToBatches(item)">
                      Xem lô
                    </button>
                    <button class="admin-btn admin-btn--secondary" @click="goToTransactions(item)">
                      Giao dịch
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </AdminTable>

          <AdminPagination
            v-model="currentPage"
            :total-items="filteredSummaries.length"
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
  background: #eef6ff;
  border: 1px solid #cfe5ff;
  border-radius: 6px;
  color: #255d91;
  font-size: 13px;
  margin: 0 0 14px;
  padding: 8px 10px;
}
</style>
