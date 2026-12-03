<script setup>
defineProps({
  as: { type: String, default: 'div' },
  stacked: Boolean,
  title: { type: String, default: '' },
  description: { type: String, default: '' },
});
</script>

<template>
  <component :is="as" class="admin-page-title" :class="{ 'admin-page-title--stack': stacked }">
    <slot>
      <h1 v-if="title">{{ title }}</h1>
      <slot name="description"><p v-if="description">{{ description }}</p></slot>
    </slot>
    <slot name="extra" />
  </component>
</template>
