<script setup>
defineProps({ as: { type: String, default: 'section' } });
</script>

<template>
  <component :is="as" class="admin-panel"><slot /></component>
</template>
