<script setup>
import { computed } from 'vue';
import { inventoryProductIdentity } from '@/utils/inventory-display.util';
const props = defineProps({ record: { type: Object, required: true }, inventoryItems: { type: Array, default: () => [] } });
const identity = computed(() => inventoryProductIdentity(props.record, props.inventoryItems));
</script>
<template>
  <div class="inventory-product-identity">
    <strong>{{ identity.name || 'Chưa có tên sản phẩm' }}</strong>
    <small>{{ identity.code || 'Chưa có mã sản phẩm' }}</small>
  </div>
</template>
<style scoped>
.inventory-product-identity { display: flex; flex-direction: column; gap: 4px; min-width: 0; max-width: 320px; overflow-wrap: anywhere; }
.inventory-product-identity strong { font-weight: 600; }
.inventory-product-identity small { color: var(--admin-text); font-size: 12px; font-weight: 400; }
</style>
