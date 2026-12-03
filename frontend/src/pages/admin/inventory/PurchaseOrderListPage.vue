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
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import purchaseOrderService from "@/services/purchase-order.service";
import supplierService from "@/services/supplier.service";
import AdminPagination from "@/components/admin/common/AdminPagination.vue";

const router = useRouter();
const purchaseOrders = ref([]);
const suppliers = ref([]);
const loading = ref(false);
const actionLoadingId = ref("");
const currentPage = ref(1);
const pageSize = ref(12);

const filters = reactive({
  keyword: "",
  status: "",
  supplierId: "",
});

const filteredOrders = computed(() => {
  const q = filters.keyword.trim().toLowerCase();

  return purchaseOrders.value.filter((item) => {
    const supplierName = getSupplierName(item.supplierId);
    const matchKeyword =
      !q ||
      [
        item.purchaseCode,
        item.note,
        supplierName,
        ...(item.items || []).flatMap((sub) => [
          sub.itemCode,
          sub.itemName,
          sub.batchNumber,
        ]),
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));

    const matchStatus = !filters.status || item.status === filters.status;
    const matchSupplier =
      !filters.supplierId || normalizeId(item.supplierId) === filters.supplierId;

    return matchKeyword && matchStatus && matchSupplier;
  });
});

const paginatedOrders = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredOrders.value.slice(start, start + pageSize.value);
});

const totalAmount = computed(() =>
  filteredOrders.value.reduce((sum, item) => sum + Number(item.totalAmount || 0), 0),
);
const draftCount = computed(
  () => filteredOrders.value.filter((item) => item.status === "draft").length,
);
const importedCount = computed(
  () => filteredOrders.value.filter((item) => item.status === "imported").length,
);

function normalizeList(res) {
  return Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
}

function getId(item) {
  return item?._id || item?.id || "";
}

function getSupplierName(id) {
  const supplier = suppliers.value.find((item) => getId(item) === normalizeId(id));
  return supplier?.name || normalizeId(id) || "---";
}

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

function statusClass(status) {
  if (status === "imported") return "admin-badge--success";
  if (status === "cancelled") return "admin-badge--danger";
  if (status === "draft") return "admin-badge--warning";
  return "admin-badge--info";
}

async function fetchData() {
  loading.value = true;
  try {
    const [orderRes, supplierRes] = await Promise.all([
      purchaseOrderService.getAll(),
      supplierService.getAll(),
    ]);

    purchaseOrders.value = normalizeList(orderRes);
    suppliers.value = normalizeList(supplierRes);
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể tải phiếu nhập"));
  } finally {
    loading.value = false;
  }
}

async function confirmImport(item) {
  if (!(await adminConfirm("Xác nhận nhập kho phiếu này?"))) return;

  actionLoadingId.value = getId(item);
  try {
    await purchaseOrderService.confirmImport(getId(item));
    await fetchData();
    (await adminAlert("Nhập kho thành công"));
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể nhập kho"));
  } finally {
    actionLoadingId.value = "";
  }
}

async function cancelOrder(item) {
  if (!(await adminConfirm("Hủy phiếu nhập này?"))) return;

  actionLoadingId.value = getId(item);
  try {
    await purchaseOrderService.cancel(getId(item));
    await fetchData();
    (await adminAlert("Hủy phiếu nhập thành công"));
  } catch (error) {
    console.error(error);
    (await adminAlert(error?.response?.data?.message || "Không thể hủy phiếu nhập"));
  } finally {
    actionLoadingId.value = "";
  }
}

watch(
  () => [filters.keyword, filters.status, filters.supplierId],
  () => {
    currentPage.value = 1;
  },
);

watch(filteredOrders, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) currentPage.value = maxPage;
});

onMounted(fetchData);
</script>

<template>
  <div class="admin-page">
    <AdminPageHeading stacked title="Phiếu nhập kho" description="Quản lý phiếu nhập, xác nhận nhập kho và theo dõi tổng tiền nhập." />

    <AdminStatRow class="admin-stat-row--orders" :items="[
        { label: 'Tổng phiếu', value: filteredOrders.length },
        { label: 'Nháp', value: draftCount },
        { label: 'Đã nhập', value: importedCount },
        { label: 'Tổng tiền', value: formatPrice(totalAmount) },
      ]" />

    <AdminPanel>
      <AdminPanelHeader flex title="Danh sách phiếu nhập">
        <template #actions>
          <div class="purchase-order-actions">
          <button class="admin-btn admin-btn--secondary" @click="fetchData">
            Làm mới
          </button>
          <button
            class="admin-btn admin-btn--primary"
            @click="router.push({ name: 'admin-purchase-order-create' })"
          >
            <i class="fa-solid fa-plus me-1"></i>
            Tạo phiếu nhập
          </button>
        </div>
        </template>
      </AdminPanelHeader>

      <AdminPanelBody>
        <AdminToolbar class="row">
          <div class="col-md-5 col-lg-5">
            <input
              v-model="filters.keyword"
              type="text"
              class="admin-toolbar__input"
              placeholder="Tìm mã phiếu, hàng, lô, nhà cung cấp"
            />
          </div>
          <div class="col-md-3 col-lg-3">
            <select v-model="filters.status" class="admin-toolbar__select">
              <option value="">Tất cả trạng thái</option>
              <option value="draft">Nháp</option>
              <option value="imported">Đã nhập kho</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </div>
          <div class="col-md-4 col-lg-4">
            <select v-model="filters.supplierId" class="admin-toolbar__select">
              <option value="">Tất cả nhà cung cấp</option>
              <option v-for="supplier in suppliers" :key="getId(supplier)" :value="getId(supplier)">
                {{ supplier.name }}
              </option>
            </select>
          </div>
        </AdminToolbar>

        <AdminEmptyState v-if="loading">Đang tải phiếu nhập...</AdminEmptyState>
        <AdminEmptyState v-else-if="!filteredOrders.length">
          Chưa có phiếu nhập phù hợp
        </AdminEmptyState>

        <AdminTableRegion v-else>
          <AdminTable class="admin-table--orders">
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Nhà cung cấp</th>
                <th>Số dòng</th>
                <th>Tổng tiền</th>
                <th>Trạng thái</th>
                <th>Người lập phiếu</th>
                <th>Ngày tạo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in paginatedOrders" :key="getId(item)">
                <td>
                  <strong>{{ item.purchaseCode || getId(item) }}</strong>
                  <div class="purchase-order-sub">{{ item.note || "---" }}</div>
                </td>
                <td>{{ getSupplierName(item.supplierId) }}</td>
                <td>{{ item.items?.length || 0 }}</td>
                <td class="admin-price-cell">{{ formatPrice(item.totalAmount) }}</td>
                <td>
                  <span class="admin-badge" :class="statusClass(item.status)">
                    {{ statusText(item.status) }}
                  </span>
                </td>
                <td>{{ item.createdByName || "Không xác định" }}</td>
                <td>{{ formatDate(item.createdAt) }}</td>
                <td>
                  <div class="admin-action-stack admin-action-stack--row">
                    <button
                      class="admin-btn admin-btn--primary"
                      @click="
                        router.push({
                          name: 'admin-purchase-order-detail',
                          params: { id: getId(item) },
                        })
                      "
                    >
                      Chi tiết
                    </button>
                    <button
                      v-if="item.status === 'draft'"
                      class="admin-btn admin-btn--success"
                      :disabled="actionLoadingId === getId(item)"
                      @click="confirmImport(item)"
                    >
                      Nhập kho
                    </button>
                    <button
                      v-if="item.status === 'draft'"
                      class="admin-btn admin-btn--danger"
                      :disabled="actionLoadingId === getId(item)"
                      @click="cancelOrder(item)"
                    >
                      Hủy
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </AdminTable>

          <AdminPagination
            v-model="currentPage"
            :total-items="filteredOrders.length"
            :page-size="pageSize"
          />
        </AdminTableRegion>
      </AdminPanelBody>
    </AdminPanel>
  </div>
</template>

<style scoped>
.purchase-order-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.purchase-order-sub {
  color: #7b8794;
  font-size: 12px;
  margin-top: 4px;
  max-width: 260px;
}
</style>
