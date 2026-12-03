<script setup>
defineProps({ as: { type: String, default: 'div' }, unstyled: Boolean });
</script>

<template>
  <component :is="as" :class="{ 'admin-empty-state': !unstyled }"><slot /></component>
</template>
