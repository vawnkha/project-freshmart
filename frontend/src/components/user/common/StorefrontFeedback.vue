<script setup>
import { computed, onBeforeUnmount, shallowRef, useSlots, watch } from 'vue';
import { dismissNotice, notify, storefrontNotice } from '@/composables/useStorefrontNotice';
import StorefrontNotice from './StorefrontNotice.vue';
const props = defineProps({ message: String, type: { type: String, default: 'info' }, persistent: Boolean });
const published = shallowRef(null);
const slots = useSlots();
const renderer = Symbol('storefront-feedback');
const current = computed(() => published.value && storefrontNotice.value === published.value && published.value.renderer === renderer);
watch(() => [props.message, props.type, props.persistent], () => {
  if (!props.message) { if (current.value) dismissNotice(published.value); published.value = null; return; }
  published.value = notify(props.message, props.type, { renderer, persistent: props.persistent });
}, { immediate: true });
// A newer transient toast may temporarily take the shared position. Restore
// unresolved recovery controls afterwards so a locked operation stays usable.
watch(storefrontNotice, notice => {
  if (!notice && props.message && props.persistent && slots.default) {
    published.value = notify(props.message, props.type, { renderer, persistent: true });
  }
});
onBeforeUnmount(() => { if (current.value) dismissNotice(published.value); });
</script>
<template><StorefrontNotice v-if="current" :notice="published"><template v-if="$slots.default" #default><slot /></template></StorefrontNotice></template>
