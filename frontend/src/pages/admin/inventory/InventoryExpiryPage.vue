<script setup>
import AdminToolbar from '@/components/admin/common/AdminToolbar.vue';

import AdminEmptyState from '@/components/admin/common/AdminEmptyState.vue';
import AdminPageHeading from '@/components/admin/common/AdminPageHeading.vue';
import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminPanelBody from '@/components/admin/common/AdminPanelBody.vue';
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';
import AdminStatRow from '@/components/admin/common/AdminStatRow.vue';
import AdminTable from '@/components/admin/common/AdminTable.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';

import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useRoute } from "vue-router";
import expiryService from "@/services/expiry.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import PromotionProposalModal from "@/components/admin/inventory/PromotionProposalModal.vue";
import { expiryLabels, expiryClass, expiryDate } from "@/utils/expiry.util";
import InventoryProductIdentity from '@/components/admin/inventory/InventoryProductIdentity.vue';
import { inventoryBatchNumber } from '@/utils/inventory-display.util';
const route = useRoute();
const summary = ref(null), rows = ref([]), total = ref(0), loading = ref(true), error = ref(""), message = ref(""), selected = ref(null), page = ref(1);
const expiryFilterKeys = ['normal', 'warning', 'urgent', 'expired'];
const filterLabels = computed(() => {
  const labels = Object.fromEntries(expiryFilterKeys.map(key => [key, expiryLabels[key]]));
  const config = summary.value?.config;
  return config ? {
    ...labels,
    warning: `${expiryLabels.warning} (${config.urgentDays + 1}–${config.warningDays} ngày)`,
    urgent: `${expiryLabels.urgent} (1–${config.urgentDays} ngày)`,
  } : labels;
});
const filters = reactive({ keyword: "", status: "", sort_by: "expiryDate", sort_order: "asc", product_id: "", inventoryItemId: "" });
const scopedToProduct = computed(() => Boolean(filters.inventoryItemId || filters.product_id));
const productName = computed(() => rows.value[0]?.product?.name || rows.value[0]?.itemName || "");
const limit = 12;
let version = 0, timer;
async function load() {
  const run = ++version;
  loading.value = true; error.value = "";
  try {
    const [stats, result] = await Promise.all([scopedToProduct.value ? null : expiryService.summary(), expiryService.batches({ ...Object.fromEntries(Object.entries(filters).filter(([,v]) => v)), page: page.value, limit })]);
    if (run !== version) return;
    const lastPage = Math.max(1, Math.ceil(result.total / limit));
    if (page.value > lastPage) { page.value = lastPage; return await load(); }
    summary.value = stats; rows.value = result.data; total.value = result.total;
  } catch (cause) { if (run === version) error.value = cause.response?.data?.message || "Không tải được cảnh báo. Vui lòng thử lại."; }
  finally { if (run === version) loading.value = false; }
}
function search() { page.value = 1; void load(); }
function saved() { message.value = "Đã lưu đề xuất giảm giá."; void load(); }
watch(() => [route.query.inventoryItemId, route.query.product_id, route.query.status], ([inventoryItemId, productId, status]) => {
  filters.inventoryItemId = typeof inventoryItemId === "string" ? inventoryItemId : "";
  filters.product_id = typeof productId === "string" ? productId : "";
  filters.status = expiryFilterKeys.includes(status) ? status : "";
  filters.keyword = "";
  rows.value = []; summary.value = null; total.value = 0; message.value = ""; selected.value = null;
  search();
}, { immediate: true });
onMounted(() => { timer = setInterval(load, 60000); });
onBeforeUnmount(() => { ++version; clearInterval(timer); });
</script>
<template>
  <div class="admin-workflow-page">
    <AdminPageHeading stacked :title="(scopedToProduct ? 'Hạn sử dụng theo sản phẩm' : 'Cảnh báo hạn sử dụng')">
      <template #description>
        <p v-if="scopedToProduct">{{ productName ? productName + ' · ' : '' }}Chỉ hiển thị các lô còn tồn của sản phẩm được chọn.</p>
        <p>Theo ngày lịch Việt Nam. Lô hết hạn hôm nay ngừng bán.</p>
      </template>
      <template #extra>
        <RouterLink v-if="scopedToProduct" :to="{ name: 'admin-inventory-items' }">← Kho hàng</RouterLink>
      </template>
    </AdminPageHeading>

    <AdminStatRow v-if="summary" class="admin-stat-row--orders" :items="[['total', 'Tổng lô còn tồn'], ['warning', filterLabels.warning], ['urgent', filterLabels.urgent], ['expired', 'Hết hạn còn tồn']].map(([key, label]) => ({ key, label, value: summary[key] }))" />
    <AdminPanel v-if="summary?.unknown" as="div">
      <AdminPanelBody class="admin-action-row" role="status">
        <span>Có {{ summary.unknown }} lô thiếu hạn sử dụng cần rà soát và đang chặn xuất bán.</span>
      </AdminPanelBody>
    </AdminPanel>
    <p v-if="message" role="status">{{ message }}</p>

    <AdminPanel aria-labelledby="expiry-list-heading">
      <AdminPanelHeader id="expiry-list-heading" as="h2">Danh sách lô</AdminPanelHeader>
      <AdminPanelBody>
        <AdminToolbar class="admin-form--stacked expiry-filters" @submit.prevent="search" unstyled as="form">
          <div class="admin-form__fields">
            <label class="admin-form__field">
              Tìm sản phẩm / mã lô
              <input v-model="filters.keyword" maxlength="150" class="admin-toolbar__input" type="search" />
            </label>
            <label class="admin-form__field">
              Mức cảnh báo
              <select v-model="filters.status" class="admin-toolbar__select" @change="search">
                <option value="">Tất cả</option>
                <option v-for="(label, key) in filterLabels" :key="key" :value="key">{{ label }}</option>
              </select>
            </label>
            <label class="admin-form__field">
              Sắp xếp
              <select v-model="filters.sort_by" class="admin-toolbar__select" @change="search">
                <option value="expiryDate">Hạn sử dụng</option>
                <option value="quantity">Tồn kho</option>
                <option value="createdAt">Ngày nhập</option>
              </select>
            </label>
            <label class="admin-form__field">
              Thứ tự
              <select v-model="filters.sort_order" class="admin-toolbar__select" @change="search">
                <option value="asc">Tăng dần</option>
                <option value="desc">Giảm dần</option>
              </select>
            </label>
          </div>
          <div class="admin-action-row">
            <button type="submit" class="admin-btn admin-btn--primary" :disabled="loading">Tìm kiếm</button>
          </div>
        </AdminToolbar>

        <div v-if="error" class="admin-action-row" role="alert">
          <span>{{ error }}</span>
          <button type="button" class="admin-btn admin-btn--secondary" @click="load">Thử lại</button>
        </div>
        <AdminEmptyState v-else-if="loading"  role="status" as="p">Đang tải cảnh báo…</AdminEmptyState>
        <AdminEmptyState v-else-if="!rows.length" as="p">{{ scopedToProduct ? 'Không có lô còn tồn của sản phẩm này phù hợp bộ lọc.' : 'Không có lô phù hợp bộ lọc.' }}</AdminEmptyState>
        <AdminTableRegion v-else  role="region" tabindex="0" aria-label="Bảng cảnh báo hạn sử dụng, có thể cuộn ngang">
          <AdminTable>
            <thead>
              <tr>
                <th scope="col">Mã lô</th>
                <th scope="col">Sản phẩm</th>
                <th scope="col">Ngày nhập</th>
                <th scope="col">Hạn sử dụng</th>
                <th scope="col">Còn lại</th>
                <th scope="col">Tồn kho</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="batch in rows" :key="batch._id">
                <td>{{ inventoryBatchNumber(batch) }}</td>
                <td><InventoryProductIdentity :record="batch" /></td>
                <td class="admin-date">{{ expiryDate(batch.createdAt) }}</td>
                <td class="admin-date">{{ expiryDate(batch.expiryDate) }}</td>
                <td class="admin-nowrap">{{ batch.daysRemaining === null ? 'Chưa xác định' : batch.daysRemaining + ' ngày' }}</td>
                <td class="admin-nowrap">{{ batch.quantity }} {{ batch.product?.unit || batch.unit }}</td>
                <td>
                  <span class="admin-badge" :class="expiryClass(batch.expiryStatus)">{{ expiryLabels[batch.expiryStatus] }}</span>
                  <small v-if="batch.status === 'locked'"> Đang khóa</small>
                </td>
                <td>
                  <div class="admin-action-row">
                    <RouterLink :to="{ name: 'admin-inventory-expiry-detail', params: { id: batch._id }, query: { inventoryItemId: filters.inventoryItemId || undefined, product_id: filters.product_id || undefined } }" class="admin-btn admin-btn--secondary">Xem</RouterLink>
                    <button v-if="batch.sellable && ['warning', 'urgent'].includes(batch.expiryStatus) && batch.product" type="button" class="admin-btn admin-btn--primary" @click="selected = batch._id">Đề xuất giảm giá</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </AdminTable>
        </AdminTableRegion>
        <AdminPagination v-model="page" :total-items="total" :page-size="limit" @change="load" />
      </AdminPanelBody>
    </AdminPanel>
    <PromotionProposalModal :batch-id="selected" @close="selected = null" @saved="saved" />
  </div>
</template>

<style scoped>
.expiry-filters {
  margin-bottom: 16px;
}

.admin-panel > h2 {
  margin: 0;
  font-size: 16px;
}

.table-responsive {
  max-width: 100%;
  overflow-x: auto;
}

.admin-table {
  min-width: 850px;
}

</style>
