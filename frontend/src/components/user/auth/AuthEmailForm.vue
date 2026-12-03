<script setup>
import AuthPanel from '@/components/user/common/AuthPanel.vue';
import StorefrontFeedback from '@/components/user/common/StorefrontFeedback.vue';
import { emailSchema } from '@/validators/common.validator';

defineProps({
  title: { type: String, required: true },
  description: { type: String, required: true },
  inputId: { type: String, required: true },
  label: { type: String, default: 'Email' },
  modelValue: { type: String, default: '' },
  submitLabel: { type: String, required: true },
  loading: Boolean,
  errorMessage: { type: String, default: '' },
  successMessage: { type: String, default: '' },
  backTo: { type: String, default: '/login' },
  backLabel: { type: String, default: 'Quay lại đăng nhập' },
});
defineEmits(['update:modelValue', 'submit', 'back']);
</script>

<template>
  <AuthPanel :title="title" :description="description">
    <form @submit.prevent="$emit('submit')" novalidate>
      <div class="form-group">
        <label :for="inputId">{{ label }}</label>
        <input
          :id="inputId"
          :value="modelValue"
          @input="$emit('update:modelValue', $event.target.value)"
          :disabled="loading"
          type="email"
          aria-required="true"
          autocomplete="email"
          :aria-invalid="!!errorMessage && !emailSchema.safeParse(modelValue).success"
          :aria-describedby="inputId + '-error'"
        />
        <div :id="inputId + '-error'" class="form-error form-error--field" role="alert">
          {{ !emailSchema.safeParse(modelValue).success ? errorMessage : '' }}
        </div>
      </div>
      <StorefrontFeedback
        :message="successMessage || (emailSchema.safeParse(modelValue).success ? errorMessage : '')"
        :type="successMessage ? 'success' : 'error'"
      />
      <button type="submit" class="btn btn-primary btn-block" :disabled="loading" :aria-busy="loading">
        {{ loading ? 'Đang gửi...' : submitLabel }}
      </button>
      <div class="link">
        <router-link :to="backTo" @click="$emit('back')">{{ backLabel }}</router-link>
      </div>
    </form>
  </AuthPanel>
</template>
