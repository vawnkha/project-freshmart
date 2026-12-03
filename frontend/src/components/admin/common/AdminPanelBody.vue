<script setup>
defineProps({ as: { type: String, default: 'div' } });
</script>

<template>
  <component :is="as" class="admin-panel__body"><slot /></component>
</template>
