<script setup>
import { computed } from 'vue';
import { dismissNotice } from '@/composables/useStorefrontNotice';
const props = defineProps({ notice: { type: Object, required: true } });
// Native modal dialogs live above normal z-index layers. Keep their feedback
// in the open dialog so it remains visible and keyboard accessible.
const target = computed(() => {
  void props.notice;
  return typeof document === 'undefined' ? 'body' : document.querySelector('dialog[open]') || 'body';
});
</script>
<template>
  <Teleport :to="target">
    <div class="user-app sage-storefront store-notice-host" style="display: contents">
      <div class="store-notice" :class="notice.type" :role="notice.type === 'error' ? 'alert' : 'status'" aria-atomic="true">
        <i class="fa-solid fa-circle-info" aria-hidden="true"></i>
        <div class="store-notice-content"><p>{{ notice.message }}</p><div v-if="$slots.default" class="store-notice-actions"><slot /></div></div>
        <button v-if="!notice.persistent || !$slots.default" type="button" class="store-notice-close" aria-label="Đóng thông báo" @click="dismissNotice(notice)">×</button>
      </div>
    </div>
  </Teleport>
</template>
