<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import inventoryBatchService from '@/services/inventory-batch.service';
import { captureAuthRequestContext } from '@/stores/user/auth';
import { adminAlert } from '@/services/admin-dialog.service';
import brandService from '@/services/brand.service';
import manufacturerService from '@/services/manufacturer.service';
import userService from '@/services/user.service';
import { csvText, customerTable, idOf, productTable, stockTable } from '@/utils/list-export.util';
const props = defineProps({ mode: { type: String, required: true }, rows: { type: Array, default: () => [] }, categories: { type: Array, default: () => [] }, disabled: Boolean });
const busy = ref(false), status = ref('');
let disposed = false;
const label = computed(() => props.mode === 'customers' ? 'Xuất khách hàng (CSV)' : props.mode === 'products' ? 'Xuất sản phẩm (CSV)' : 'Xuất tồn theo lô (CSV)');
async function download() {
  if (busy.value || props.disabled || !props.rows.length) return;
  const context = captureAuthRequestContext(), rows = [...props.rows], categories = [...props.categories];
  busy.value = true; status.value = '';
  try {
    const now = new Date(); let table;
    if (props.mode === 'products') {
      const responses = await Promise.all([brandService.getAll(), manufacturerService.getAll()]);
      if (disposed || !context?.isCurrent()) return;
      const lists = responses.map(response => Array.isArray(response?.data) ? response.data : Array.isArray(response) ? response : []);
      const brands = new Map(lists[0].map(row => [idOf(row), row])), manufacturers = new Map(lists[1].map(row => [idOf(row), row]));
      table = productTable(rows.map(row => ({ ...row, brand: row.brand || brands.get(String(row.brandId || row.inventoryItem?.brandId || '')),
        manufacturer: row.manufacturer || manufacturers.get(String(row.manufacturerId || row.inventoryItem?.manufacturerId || '')) })), categories);
    }
    else if (props.mode === 'customers') {
      const response = await userService.getCustomerExportRows();
      if (disposed || !context?.isCurrent()) return;
      if (!Array.isArray(response?.data)) throw new Error('Dữ liệu xuất khách hàng không hợp lệ.');
      const current = new Map(response.data.map(row => [idOf(row), row]));
      const customers = rows.map(row => current.get(idOf(row)));
      if (customers.some(row => !row)) throw new Error('Danh sách khách hàng đã thay đổi. Vui lòng làm mới trước khi xuất.');
      table = customerTable(customers);
    }
    else {
      const response = await inventoryBatchService.getExportRows();
      if (disposed || !context?.isCurrent()) return;
      if (!Array.isArray(response?.data)) throw new Error('Dữ liệu xuất tồn kho không hợp lệ.');
      const selected = new Set(rows.map(row => props.mode === 'batches' ? idOf(row) : String(row.inventoryItemId || '')));
      const batches = response.data.filter(row => selected.has(props.mode === 'batches' ? idOf(row) : String(row.inventoryItemId || '')));
      if (props.mode === 'batches' && batches.length !== selected.size) throw new Error('Danh sách lô đã thay đổi. Vui lòng làm mới trước khi xuất.');
      table = stockTable(batches, props.mode === 'summaries' ? rows : []);
    }
    if (disposed || !context?.isCurrent()) return;
    const blob = new Blob([csvText(table)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = `${props.mode === 'customers' ? 'danh-sach-khach-hang' : props.mode === 'products' ? 'danh-sach-san-pham' : 'ton-kho-theo-lo'}-${now.toISOString().slice(0, 10)}.csv`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.value = 'Đã tạo file CSV theo toàn bộ kết quả sau bộ lọc.';
  } catch (error) { if (!disposed && context?.isCurrent()) await adminAlert(error?.response?.data?.message || error.message || 'Không thể xuất dữ liệu.'); }
  finally { busy.value = false; }
}
onBeforeUnmount(() => { disposed = true; });
</script>
<template>
  <span class="admin-export-control">
    <button type="button" class="admin-btn admin-btn--secondary" :disabled="disabled || busy || !rows.length" :aria-busy="busy" title="Xuất toàn bộ kết quả sau bộ lọc, bao gồm các trang còn lại" @click="download"><i :class="busy ? 'fa-solid fa-spinner fa-spin' : 'fa-solid fa-download'" aria-hidden="true"></i> {{ busy ? 'Đang xuất…' : label }}</button>
    <span class="admin-export-status" role="status">{{ status }}</span>
  </span>
</template>
<style scoped>
.admin-export-control { display: inline-flex; min-width: 0; }
.admin-export-control button { white-space: nowrap; }
.admin-export-status { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
