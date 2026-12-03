<script setup>
import AuthEmailForm from '@/components/user/auth/AuthEmailForm.vue';
import { userError } from "@/utils/user-error.util";
import { useAuthRequestContext } from "@/components/user/auth/useAuthRequestContext";
import { ref, watch, onBeforeUnmount } from "vue";
import authService from "@/services/auth.service";
import { emailSchema } from "@/validators/common.validator";

const email = ref("");
let disposed=false;
onBeforeUnmount(()=>{disposed=true;});
const requestContext=useAuthRequestContext();
const loading = ref(false);
const errorMessage = ref("");
const successMessage = ref("");

watch(email, () => {
  errorMessage.value = "";
});

watch(requestContext.key,()=>{loading.value=false;errorMessage.value="";successMessage.value="";},{flush:"sync"});

async function handleForgotPassword() {
  if (disposed || loading.value) return;
  errorMessage.value = "";
  successMessage.value = "";

  const parsed = emailSchema.safeParse(email.value);
  if (!parsed.success) {
    errorMessage.value =
      parsed.error.issues[0]?.message || "Email không hợp lệ";
    return;
  }

  const context=requestContext.capture();
  try {
    loading.value = true;

    const res = await authService.forgotPassword(parsed.data);

    if (disposed || !requestContext.current(context)) return;
    successMessage.value =
      res.message || "vui lòng kiểm tra email để đặt lại mật khẩu.";
  } catch (error) {
    if (disposed || !requestContext.current(context)) return;
    errorMessage.value =
      userError(error, "Gửi yêu cầu thất bại");
  } finally {
    if (!disposed && requestContext.current(context)) loading.value = false;
  }
}
</script>

<template>
  <AuthEmailForm
    title="Quên mật khẩu"
    description="Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu."
    input-id="forgot-email"
    v-model="email"
    submit-label="Gửi liên kết khôi phục"
    :loading="loading"
    :error-message="errorMessage"
    :success-message="successMessage"
    @submit="handleForgotPassword"
  />
</template>
