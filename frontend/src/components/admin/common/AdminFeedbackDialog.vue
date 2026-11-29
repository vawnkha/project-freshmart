<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/user/auth';
import { adminDialog, cancelAdminDialogs, finishAdminDialog } from '@/services/admin-dialog.service';
import { useDialogFocus } from '@/composables/useDialogFocus';

const route = useRoute(), auth = useAuthStore();
const panel = ref(null), input = ref('');
const open = computed(() => !!adminDialog.value);
const cancel = () => finishAdminDialog(false);
const accept = () => finishAdminDialog(true, input.value);
let previousOverflow;
watch(open, value => {
  if (value) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
  else if (previousOverflow !== undefined) { document.body.style.overflow = previousOverflow; previousOverflow = undefined; }
}, { flush: 'sync' });
watch(() => adminDialog.value?.id, () => { input.value = adminDialog.value?.defaultValue || ''; }, { flush: 'sync' });
useDialogFocus(open, panel, cancel);
watch(() => route.fullPath, cancelAdminDialogs);
watch(() => auth.userId, cancelAdminDialogs);
onBeforeUnmount(() => {
  cancelAdminDialogs();
  if (previousOverflow !== undefined) document.body.style.overflow = previousOverflow;
});
</script>

<template>
  <Teleport to="body">
    <div v-if="adminDialog" class="admin-modal-mask admin-feedback-mask" @click.self="cancel">
      <section ref="panel" class="admin-modal admin-modal--compact admin-feedback-panel" role="dialog" aria-modal="true" aria-labelledby="admin-feedback-title" aria-describedby="admin-feedback-message" tabindex="-1">
        <header class="admin-modal__header">
          <h2 id="admin-feedback-title" class="admin-modal__title"><i class="fa-solid" :class="adminDialog.type === 'confirm' ? 'fa-circle-question' : 'fa-circle-info'" aria-hidden="true"></i>{{ adminDialog.title }}</h2>
          <button type="button" class="admin-feedback-close" aria-label="Đóng thông báo" @click="cancel">×</button>
        </header>
        <form class="admin-form" @submit.prevent="accept">
          <div class="admin-modal__body">
            <p id="admin-feedback-message" class="admin-feedback-message">{{ adminDialog.message }}</p>
            <label v-if="adminDialog.type === 'prompt'" class="admin-form__field">
              Nội dung
              <input v-model="input" class="admin-form__input" autofocus />
            </label>
          </div>
          <footer class="admin-modal__footer">
            <button v-if="adminDialog.type !== 'alert'" type="button" class="admin-btn admin-btn--secondary" :autofocus="adminDialog.type === 'confirm'" @click="cancel">Hủy</button>
            <button type="submit" class="admin-btn admin-btn--primary" :autofocus="adminDialog.type === 'alert'">{{ adminDialog.type === 'alert' ? 'Đóng' : 'Xác nhận' }}</button>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.admin-feedback-mask { z-index: 4000; backdrop-filter: blur(3px); }
.admin-feedback-panel { width: min(520px, 100%); max-height: calc(100dvh - 32px); box-shadow: 0 16px 48px #1b304829; }
.admin-feedback-panel .admin-modal__title { display: flex; align-items: center; gap: 10px; margin: 0; color: var(--admin-sidebar); }
.admin-feedback-panel .admin-modal__title i { color: var(--admin-info); }
.admin-feedback-message { margin: 0; color: #495057; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
.admin-feedback-message + label { margin-top: 16px; }
.admin-feedback-close { border: 0; background: transparent; color: var(--admin-text); font-size: 26px; line-height: 1; padding: 6px; flex-shrink: 0; }
.admin-feedback-close:focus-visible { outline: 2px solid var(--admin-sidebar); outline-offset: 2px; }
@media (max-height: 480px) { .admin-feedback-mask { align-items: flex-start; } }
</style>
