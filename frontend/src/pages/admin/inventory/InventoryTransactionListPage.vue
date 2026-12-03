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
import { useRoute } from "vue-router";
import inventoryTransactionService from "@/services/inventory-transaction.service";
import inventoryItemService from "@/services/inventory-item.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import InventoryProductIdentity from '@/components/admin/inventory/InventoryProductIdentity.vue';
import InventorySearchFilter from '@/components/admin/inventory/InventorySearchFilter.vue';
import { inventoryProductIdentity, inventoryProductLabel } from '@/utils/inventory-display.util';

const route = useRoute();
const transactions = ref([]);
const inventoryItems = ref([]);
const loading = ref(false);
const itemLoading = ref(false);
const currentPage = ref(1);
const pageSize = ref(12);

const filters = reactive({
  keyword: "",
  type: "",
  inventoryItemId: "",
});

const filteredTransactions = computed(() => {
  const q = filters.keyword.trim().toLowerCase();

  return transactions.value.filter((item) => {
    const referenceText = formatReference(item.reference);
    const matchKeyword =
      !q ||
      [
        inventoryProductIdentity(item, inventoryItems.value).code,
        inventoryProductIdentity(item, inventoryItems.value).name,
        item.createdByName,
        item.note,
        referenceText,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));

    const matchType = !filters.type || item.type === filters.type;
    const matchItem =
      !filters.inventoryItemId ||
      normalizeId(item.inventoryItemId) === filters.inventoryItemId;

    return matchKeyword && matchType && matchItem;
  });
});

const paginatedTransactions = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredTransactions.value.slice(start, start + pageSize.value);
});

const importQuantity = computed(() =>
  filteredTransactions.value
    .filter((item) => item.type === "import")
    .reduce((sum, item) => sum + Number(item.quantity || 0), 0),
);

const exportQuantity = computed(() =>
  filteredTransactions.value
    .filter((item) => item.type === "export")
    .reduce((sum, item) => sum + Number(item.quantity || 0), 0),
);

const cancelQuantity = computed(() =>
  filteredTransactions.value
    .filter((item) => item.type === "cancel")
    .reduce((sum, item) => sum + Number(item.quantity || 0), 0),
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

function typeText(type) {
  if (type === "import") return "Nhập kho";
  if (type === "export") return "Xuất kho";
  if (type === "cancel") return "Hoàn kho";
  return type || "---";
}

function typeClass(type) {
  if (type === "import") return "admin-badge--success";
  if (type === "export") return "admin-badge--primary";
  if (type === "cancel") return "admin-badge--warning";
  return "admin-badge--info";
}

function formatReference(reference) {
  if (!reference) return "---";
  if (typeof reference === "string") return reference;

  const type = reference.type || "reference";
  const code = reference.code || reference.orderCode || reference.purchaseCode;
  const id = normalizeId(reference.id || reference.orderId || reference.purchaseOrderId);
  return [type, code, id].filter(Boolean).join(" / ");
}

function itemOptionLabel(item) {
  return inventoryProductLabel(item);
}

function selectedInventoryItemLabel() {
  const item = inventoryItems.value.find(
    (entry) => getId(entry) === filters.inventoryItemId,
  );
  return item ? itemOptionLabel(item) : "Hàng kho đã chọn";
}

function syncQueryFilter() {
  const itemId = route.query.inventoryItemId;
  filters.inventoryItemId = typeof itemId === "string" ? itemId : "";
}

async function fetchTransactions() {
  loading.value = true;
  try {
    const res = await inventoryTransactionService.getAll();
    transactions.value = normalizeList(res);
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể tải giao dịch kho"));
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

watch(
  () => route.query.inventoryItemId,
  () => {
    syncQueryFilter();
    currentPage.value = 1;
  },
  { immediate: true },
);

watch(
  () => [filters.keyword, filters.type, filters.inventoryItemId],
  () => {
    currentPage.value = 1;
  },
);

watch(filteredTransactions, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) currentPage.value = maxPage;
});

onMounted(() => {
  fetchTransactions();
  fetchInventoryItems();
});
</script>

<template>
  <div class="admin-page">
    <AdminPageHeading stacked title="Giao dịch kho" description="Theo dõi nhập kho, xuất kho và hoàn kho của inventory." />

    <AdminStatRow class="admin-stat-row--orders" :items="[
        { label: 'Tổng giao dịch', value: filteredTransactions.length },
        { label: 'Nhập kho', value: importQuantity },
        { label: 'Xuất kho', value: exportQuantity },
        { label: 'Hoàn kho', value: cancelQuantity },
      ]" />

    <AdminPanel>
      <AdminPanelHeader flex title="Lịch sử giao dịch">
        <template #actions>
          <button class="admin-btn admin-btn--secondary" @click="fetchTransactions">
          Làm mới
        </button>
        </template>
      </AdminPanelHeader>

      <AdminPanelBody>
        <AdminToolbar class="inventory-filter-toolbar">
          <InventorySearchFilter v-model:keyword="filters.keyword" v-model:inventory-item-id="filters.inventoryItemId" :items="inventoryItems" :loading="itemLoading" placeholder="Tìm tên/mã sản phẩm, người thực hiện, ghi chú hoặc chọn sản phẩm" />
          <div>
            <select v-model="filters.type" class="admin-toolbar__select" aria-label="Loại giao dịch kho">
              <option value="">Tất cả loại</option>
              <option value="import">Nhập kho</option>
              <option value="export">Xuất kho</option>
              <option value="cancel">Hoàn kho</option>
            </select>
          </div>
        </AdminToolbar>

        <div v-if="filters.inventoryItemId" class="inventory-filter-chip">
          <span>Đang lọc sản phẩm: <strong>{{ selectedInventoryItemLabel() }}</strong></span>
          <button type="button" class="inventory-filter-chip__clear" aria-label="Bỏ lọc sản phẩm" @click="filters.inventoryItemId = ''">×</button>
        </div>

        <AdminEmptyState v-if="loading">Đang tải giao dịch kho...</AdminEmptyState>
        <AdminEmptyState v-else-if="!filteredTransactions.length">
          Chưa có giao dịch phù hợp
        </AdminEmptyState>

        <AdminTableRegion v-else>
          <AdminTable class="admin-table--orders">
            <thead>
              <tr>
                <th>Loại</th>
                <th>Sản phẩm</th>
                <th>Số lượng</th>
                <th>Tồn trước/sau</th>
                <th>Người thực hiện</th>
                
                <th>Ghi chú</th>
                <th>Ngày tạo</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in paginatedTransactions" :key="getId(item)">
                <td>
                  <span class="admin-badge" :class="typeClass(item.type)">
                    {{ typeText(item.type) }}
                  </span>
                </td>
                <td>
                  <InventoryProductIdentity :record="item" :inventory-items="inventoryItems" />
                </td>
                <td>{{ item.quantity || 0 }}</td>
                <td>{{ item.beforeQuantity || 0 }} -> {{ item.afterQuantity || 0 }}</td>
                <td>
                  {{ item.createdByName || "Không ghi nhận" }}
                </td>
                
                <td>{{ item.note || "---" }}</td>
                <td>{{ formatDate(item.createdAt) }}</td>
              </tr>
            </tbody>
          </AdminTable>

          <AdminPagination
            v-model="currentPage"
            :total-items="filteredTransactions.length"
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
