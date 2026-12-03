<script setup>
import AdminTable from '@/components/admin/common/AdminTable.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';
defineProps({ items: { type: Array, default: () => [] }, compact: Boolean });
</script>
<template>
  <div v-if="items.length" class="subscription-stock-shortages">
    <ul v-if="compact" class="subscription-stock-shortages-list">
      <li v-for="item in items" :key="item.productId">
        <strong>{{ item.name }}</strong><small v-if="item.expiryLabel">{{ item.expiryLabel }}<template v-if="item.expiryChoice?.group === 'long'"> · Còn tối thiểu {{ item.expiryChoice.minRemainingDays }} ngày</template></small>
        <span>Cần {{ item.requiredQuantity }} · Tồn khả dụng {{ item.availableQuantity }} · <strong>Nhập thêm {{ item.missingQuantity }} {{ item.unit || 'sản phẩm' }}</strong></span>
      </li>
    </ul>
    <template v-else>
      <h3>Sản phẩm cần bổ sung cho kỳ giao</h3>
      <AdminTableRegion>
        <AdminTable>
          <thead><tr><th>Sản phẩm</th><th>Cần giao</th><th>Tồn khả dụng</th><th>Cần nhập thêm</th></tr></thead>
          <tbody><tr v-for="item in items" :key="item.productId">
            <td>{{ item.name }}<small v-if="item.expiryLabel">{{ item.expiryLabel }}<template v-if="item.expiryChoice?.group === 'long'"> · Còn tối thiểu {{ item.expiryChoice.minRemainingDays }} ngày</template></small></td>
            <td>{{ item.requiredQuantity }} {{ item.unit }}</td><td>{{ item.availableQuantity }} {{ item.unit }}</td>
            <td><strong>{{ item.missingQuantity }} {{ item.unit }}</strong></td>
          </tr></tbody>
        </AdminTable>
      </AdminTableRegion>
      <p v-if="items.some(item => item.expiryChoice)">Bổ sung hàng đủ điều kiện bán và đáp ứng nhóm hạn sử dụng của đăng ký cũ để tiếp tục kỳ giao.</p>
      <p v-else>Bổ sung đủ số lượng hàng thường đủ điều kiện bán để tiếp tục kỳ giao.</p>
    </template>
  </div>
</template>
<style scoped>
.subscription-stock-shortages { margin-top: 12px; min-width: 0; width: 100%; max-width: 100%; }
.subscription-stock-shortages h3 { margin: 0 0 10px; color: var(--admin-sidebar); font-size: 16px; }
.subscription-stock-shortages .table-responsive { overflow-x: auto; }
.subscription-stock-shortages .admin-table { min-width: 440px; }
.subscription-stock-shortages th:not(:first-child), .subscription-stock-shortages td:not(:first-child) { white-space: nowrap; }
.subscription-stock-shortages small, .subscription-stock-shortages span { display: block; margin-top: 4px; }
.subscription-stock-shortages small { color: var(--admin-text); }
.subscription-stock-shortages-list { display: grid; gap: 10px; list-style: none; padding: 0; }
.subscription-stock-shortages p { margin-top: 8px; font-size: 13px; }
</style>
