<script setup>
defineProps({ items: { type: Array, default: () => [] } });
</script>

<template>
  <div class="admin-stat-row" :style="{ '--admin-stat-columns': Math.max(1, items.length) }">
    <div v-for="(item, index) in items" :key="item.key ?? item.label ?? index" class="admin-stat-card">
      <div class="admin-stat-card__label"><slot name="label" :item="item">{{ item.label }}</slot></div>
      <div class="admin-stat-card__value"><slot name="value" :item="item">{{ item.value }}</slot></div>
    </div>
  </div>
</template>
