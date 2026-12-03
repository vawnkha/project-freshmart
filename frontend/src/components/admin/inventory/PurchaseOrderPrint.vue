<script setup>
import { computed } from 'vue';

const props = defineProps({
  order: { type: Object, required: true },
  supplier: { type: Object, default: null },
});
const items = computed(() => Array.isArray(props.order.items) ? props.order.items : []);
const createdDate = computed(() => {
  const date = new Date(props.order.createdAt);
  return props.order.createdAt && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }).format(date)
    : '—';
});
</script>

<template>
  <section class="purchase-order-print" aria-label="Bản in phiếu nhập">
    <h1>PHIẾU NHẬP KHO</h1>
    <dl>
      <div><dt>Mã phiếu nhập:</dt><dd>{{ order.purchaseCode || '—' }}</dd></div>
      <div><dt>Ngày tạo:</dt><dd>{{ createdDate }}</dd></div>
      <div><dt>Người lập phiếu:</dt><dd>{{ order.createdByName || 'Không xác định' }}</dd></div>
      <div><dt>Nhà cung cấp:</dt><dd>{{ supplier?.name || 'Chưa có thông tin nhà cung cấp' }}</dd></div>
      <div v-if="supplier?.code"><dt>Mã nhà cung cấp:</dt><dd>{{ supplier.code }}</dd></div>
      <div v-if="supplier?.address"><dt>Địa chỉ:</dt><dd>{{ supplier.address }}</dd></div>
      <div v-if="supplier?.phone"><dt>Điện thoại:</dt><dd>{{ supplier.phone }}</dd></div>
      <div v-if="supplier?.email"><dt>Email:</dt><dd>{{ supplier.email }}</dd></div>
    </dl>
    <table>
      <colgroup><col class="purchase-order-print__index" /><col /><col class="purchase-order-print__quantity" /></colgroup>
      <thead><tr><th scope="col">STT</th><th scope="col">Tên sản phẩm</th><th scope="col">Số lượng</th></tr></thead>
      <tbody>
        <tr v-for="(item, index) in items" :key="item._id || index">
          <td>{{ index + 1 }}</td><td>{{ item.itemName || item.itemCode || 'Chưa có tên sản phẩm' }}</td>
          <td>{{ item.quantity }}{{ item.unit ? ' ' + item.unit : '' }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.purchase-order-print { display: none; }
@media print {
  @page purchase-order { size: A4 portrait; margin: 15mm; }
  :global(body:has(.purchase-order-print)) { margin: 0 !important; background: white !important; }
  :global(body:has(.purchase-order-print) > :not(.purchase-order-print)) { display: none !important; }
  .purchase-order-print { page: purchase-order; display: block !important; width: 100%; color: black; font: 11pt/1.5 Arial, sans-serif; }
  h1 { margin: 0 0 18pt; text-align: center; font-size: 20pt; color: black; }
  dl { margin: 0 0 18pt; break-inside: avoid; }
  dl > div { display: flex; gap: 8pt; margin-bottom: 4pt; }
  dt { flex: 0 0 115pt; font-weight: bold; }
  dd { margin: 0; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { padding: 8pt; border: 1px solid black; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th:first-child, td:first-child { text-align: center; }
  th:last-child, td:last-child { text-align: right; }
  .purchase-order-print__index { width: 45pt; }
  .purchase-order-print__quantity { width: 100pt; }
}
</style>
