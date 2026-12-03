<script setup>
import { onBeforeUnmount, ref, useId, watch } from 'vue';
import userService from '@/services/user.service';
import AuthEmailForm from './AuthEmailForm.vue';
import { useAuthRequestContext } from './useAuthRequestContext';
import { emailSchema } from '@/validators/common.validator';
import { userError } from '@/utils/user-error.util';
const props = defineProps({
  email: { type: String, default: '' },
  backTo: { type: String, default: '/login' },
  backLabel: { type: String, default: 'Quay lại đăng nhập' },
});
const emit = defineEmits(['back']);
const context = useAuthRequestContext(), email = ref(props.email), busy = ref(false), message = ref(''), error = ref('');
const inputId = useId(); let disposed = false;
watch(() => props.email, value => { if (!busy.value) email.value = value; });
watch(email, () => { error.value = ''; message.value = ''; });
watch(context.key, () => { busy.value = false; message.value = ''; error.value = ''; email.value = ''; emit('back'); }, { flush: 'sync' });
onBeforeUnmount(() => { disposed = true; });
async function send() {
  if (busy.value || disposed) return;
  const parsed = emailSchema.safeParse(email.value);
  if (!parsed.success) { message.value = ''; error.value = 'Vui lòng nhập email hợp lệ.'; return; }
  const owner = context.capture(); busy.value = true; message.value = ''; error.value = '';
  try {
    const result = await userService.resendActivation(parsed.data);
    if (!disposed && context.current(owner)) message.value = result.message;
  } catch (cause) { if (!disposed && context.current(owner)) error.value = userError(cause, 'Chưa thể gửi yêu cầu. Vui lòng thử lại sau.'); }
  finally { if (!disposed && context.current(owner)) busy.value = false; }
}
</script>
<template>
  <AuthEmailForm
    class="activation-resend"
    title="Gửi lại email kích hoạt"
    description="Chưa kích hoạt hoặc liên kết đã hết hạn? Nhập email đã đăng ký để nhận liên kết kích hoạt mới."
    :input-id="inputId"
    label="Email nhận liên kết kích hoạt"
    v-model="email"
    submit-label="Gửi lại email kích hoạt"
    :loading="busy"
    :error-message="error"
    :success-message="message"
    :back-to="backTo"
    :back-label="backLabel"
    @submit="send"
    @back="emit('back')"
  />
</template>
