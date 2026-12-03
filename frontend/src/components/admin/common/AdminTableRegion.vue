<script setup>
defineProps({ unstyled: Boolean });
</script>

<template>
  <div :class="{ 'table-responsive': !unstyled }"><slot /></div>
</template>
