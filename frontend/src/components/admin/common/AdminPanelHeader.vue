<script setup>
defineProps({
  as: { type: String, default: 'div' },
  flex: Boolean,
  unstyled: Boolean,
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
});
</script>

<template>
  <component :is="as" :class="{ 'admin-panel__header': !unstyled, 'admin-panel__header--flex': !unstyled && (flex || $slots.actions) }">
    <slot>
      <div v-if="title || subtitle">
        <div v-if="title" class="admin-panel__header-title">{{ title }}</div>
        <div v-if="subtitle" class="admin-panel__header-subtitle">{{ subtitle }}</div>
      </div>
    </slot>
    <slot name="actions" />
  </component>
</template>
