<script setup>
defineProps({ as: { type: String, default: 'div' }, unstyled: Boolean });
</script>

<template>
  <component :is="as" :class="{ 'admin-toolbar': !unstyled }"><slot /></component>
</template>
