<script setup>
defineProps({ unstyled: Boolean });
</script>

<template>
  <table :class="{ 'admin-table': !unstyled }"><slot /></table>
</template>
