<script setup>
import { computed, ref, useId } from 'vue';
import SageButton from '@/components/user/sage/SageButton.vue';
import { useSageOverlay } from '@/composables/useSageOverlay';
import { useSageReducedMotion } from '@/composables/useSageReducedMotion';
import { SAGE_MOTION } from '@/utils/storefront-motion.util';
import { formatMoney } from '@/utils/storefront.util';
import { normalizeId } from '@/utils/id.util';

const props = defineProps({ modelValue: Boolean, order: Object, paymentMethod: String });
const emit = defineEmits(['update:modelValue', 'view-orders', 'go-home']);
const uid = 'checkout-success-' + useId();
const reduced = useSageReducedMotion();
const duration = computed(() => reduced.value ? 1 : SAGE_MOTION.base);
const focusPrimary = ref(true);
const method = computed(() => props.order?.payment_method || props.paymentMethod);
const title = computed(() => method.value === 'paypal' ? 'Thanh toán thành công' : 'Đặt hàng thành công');
const methodLabel = computed(() => method.value === 'paypal' ? 'PayPal' : 'Thanh toán khi nhận hàng (COD)');
const orderCode = computed(() => {
  const value = props.order?._id || props.order?.id;
  return normalizeId(value) || (typeof value === 'string' ? value : '');
});
const total = computed(() => {
  const value = props.order?.total_price ?? props.order?.pricing?.total;
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
});
const hint = computed(() => method.value === 'paypal'
  ? 'Đơn hàng đã được thanh toán qua PayPal.'
  : total.value !== null ? 'Vui lòng chuẩn bị số tiền trên khi nhận hàng.' : 'Xem thông tin thanh toán trong chi tiết đơn hàng.');
function close() { emit('update:modelValue', false); }
const { panel, enter, release, trap } = useSageOverlay(close);
function enterIfOpen(element) {
  if (!props.modelValue) return;
  enter(element);
  if (panel.value && panel.value.scrollHeight > panel.value.clientHeight + 1) {
    // On short screens, show the receipt from its heading rather than scrolling
    // straight to the primary action while the native dialog assigns focus.
    focusPrimary.value = false;
    panel.value.scrollTop = 0;
    panel.value.querySelector('.checkout-success-close')?.focus({ preventScroll: true });
  }
}
</script>

<template>
  <Transition name="checkout-success" appear :duration="duration" @enter="enterIfOpen" @after-leave="release">
    <dialog
      v-show="modelValue" class="checkout-success-dialog" aria-modal="true"
      :aria-labelledby="uid + '-title'" :aria-describedby="uid + '-description'"
      @keydown="trap" @keydown.esc.stop.prevent="close" @cancel.prevent="close"
      @click.self="close" @close="modelValue && close()"
    >
      <div ref="panel" class="checkout-success-card" tabindex="-1">
        <button type="button" class="checkout-success-close" aria-label="Đóng" :autofocus="!focusPrimary || undefined" @click="close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
        <div class="checkout-success-top" aria-hidden="true">
          <svg class="checkout-success-check" viewBox="0 0 96 96">
            <circle cx="48" cy="48" r="38" />
            <path d="m31 49 12 12 23-24" />
          </svg>
          <svg class="checkout-success-wave" viewBox="0 0 560 28" preserveAspectRatio="none">
            <path d="M0 14c46 0 46-12 93-12s47 12 93 12 47-12 94-12 46 12 93 12 47-12 93-12 47 12 94 12v14H0z" />
          </svg>
        </div>
        <div class="checkout-success-body">
          <h2 :id="uid + '-title'" class="checkout-success-title">{{ title }}</h2>
          <p :id="uid + '-description'" class="checkout-success-description">Cảm ơn bạn đã tin tưởng FreshMart. Bạn có thể theo dõi tình trạng đơn trong mục đơn hàng.</p>
          <div class="checkout-success-ticket">
            <dl class="checkout-success-details">
              <div v-if="orderCode" class="checkout-success-row">
                <dt>Mã đơn hàng</dt><dd class="checkout-success-code">{{ orderCode }}</dd>
              </div>
              <div class="checkout-success-row"><dt>Thanh toán</dt><dd>{{ methodLabel }}</dd></div>
            </dl>
            <div class="checkout-success-perforation" aria-hidden="true"></div>
            <div class="checkout-success-ticket-bottom">
              <dl class="checkout-success-total"><dt>Tổng cộng</dt><dd>{{ total === null ? 'Xem chi tiết đơn hàng' : formatMoney(total) }}</dd></dl>
              <p class="checkout-success-hint">{{ hint }}</p>
            </div>
          </div>
          <div class="checkout-success-actions">
            <RouterLink class="sage-button sage-button--primary" to="/profile?tab=orders" :autofocus="focusPrimary || undefined" @click="emit('view-orders')">Xem đơn hàng</RouterLink>
            <SageButton variant="ghost" class="checkout-success-home" @click="emit('go-home')">Về trang chủ</SageButton>
          </div>
        </div>
      </div>
    </dialog>
  </Transition>
</template>

<style scoped>
/* Hallmark · component: checkout success modal · genre: editorial · theme: existing Sage Blue
 * pre-emit critique: P5 H5 E4 S5 R5 V4 · shared overlay lifecycle; server receipt only. */
.checkout-success-dialog {
  --receipt-highlight: color-mix(in srgb, var(--on-primary) 16%, var(--transparent));
  position: fixed; inset: 0; margin: 0; width: 100%; max-width: none; height: 100dvh; max-height: none;
  padding: var(--space-3); border: 0; overflow: auto; overscroll-behavior: contain;
  background: var(--overlay-background); color: var(--text-primary); z-index: var(--z-modal);
}
.checkout-success-dialog[open] { display: grid; place-items: center; }
.checkout-success-dialog::backdrop { background: var(--transparent); -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px); }
.checkout-success-card { position: relative; width: min(100%, 460px); min-width: 0; max-height: calc(100dvh - 24px); overflow: auto; border-radius: var(--radius-container); background: var(--surface); box-shadow: var(--shadow-overlay); }
.checkout-success-close { position: absolute; top: 12px; right: 12px; z-index: 1; width: 44px; height: 44px; display: grid; place-items: center; padding: 12px; border: 0; border-radius: var(--radius-pill); background: var(--receipt-highlight); color: var(--on-primary); cursor: pointer; transition: background-color var(--d-fast) var(--ease-out), transform var(--d-press) var(--ease-out); }
.checkout-success-close svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.checkout-success-top { position: relative; display: grid; place-items: center; padding: 32px 0 44px; background: linear-gradient(145deg, var(--sage), var(--sage-active)); }
.checkout-success-check { width: 88px; height: 88px; color: var(--on-primary); }
.checkout-success-check circle { fill: var(--receipt-highlight); stroke: currentColor; stroke-width: 3; }
.checkout-success-check path { fill: none; stroke: currentColor; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.checkout-success-wave { position: absolute; bottom: -1px; left: 0; width: 100%; height: 24px; fill: var(--surface); }
.checkout-success-body { padding: 4px 28px 24px; text-align: center; }
.checkout-success-dialog .checkout-success-title { margin: 0 0 12px; font: 800 25px/1.3 var(--font-display); font-style: normal; letter-spacing: -.02em; text-transform: none; overflow-wrap: anywhere; }
.checkout-success-dialog .checkout-success-description { max-width: 34ch; margin: 0 auto 24px; color: var(--metadata-ink); font: 400 15px/1.65 var(--font-body); }
.checkout-success-ticket { margin-bottom: 24px; border-radius: var(--radius-card); background: var(--mist); text-align: left; }
.checkout-success-details { padding: 16px 18px; margin: 0; display: grid; gap: 10px; }
.checkout-success-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.8fr); align-items: baseline; gap: 12px; font: 400 14px/1.5 var(--font-body); }
.checkout-success-row dt { color: var(--metadata-ink); font-weight: 400; }
.checkout-success-row dd { min-width: 0; margin: 0; text-align: right; font-weight: 600; overflow-wrap: anywhere; }
.checkout-success-code { font-variant-numeric: tabular-nums; }
.checkout-success-perforation { position: relative; margin-inline: 14px; border-top: 2px dashed var(--mist-2); }
.checkout-success-perforation::before, .checkout-success-perforation::after { content: ''; position: absolute; top: -11px; width: 20px; height: 20px; border-radius: var(--radius-pill); background: var(--surface); }
.checkout-success-perforation::before { left: -24px; }
.checkout-success-perforation::after { right: -24px; }
.checkout-success-ticket-bottom { padding: 16px 18px; }
.checkout-success-total { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 8px; }
.checkout-success-total dt { font: 600 14px/1.5 var(--font-body); }
.checkout-success-total dd { min-width: 0; margin: 0; font: 800 24px/1.3 var(--font-display); color: var(--accent); text-align: right; overflow-wrap: anywhere; }
.checkout-success-dialog .checkout-success-hint { margin: 0; color: var(--metadata-ink); font: 400 13px/1.6 var(--font-body); }
.checkout-success-actions { display: grid; gap: 8px; }
.checkout-success-dialog .checkout-success-actions .sage-button { width: 100%; min-height: 50px; border-radius: var(--radius-input); font-size: 16px; white-space: nowrap; }
.checkout-success-dialog .checkout-success-actions .checkout-success-home { color: var(--accent); border-color: var(--transparent); background: var(--transparent); }
.checkout-success-close:focus-visible { outline: 3px solid var(--focus-inverse); outline-offset: 3px; }
.checkout-success-actions :focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
.checkout-success-close:active { transform: scale(.96); }
@media (hover: hover) and (pointer: fine) {
  .checkout-success-close:hover { background: var(--sage-active); }
  .checkout-success-dialog .checkout-success-actions .checkout-success-home:not(:disabled):hover { background: var(--mist); border-color: var(--transparent); color: var(--accent); }
}
.checkout-success-enter-active .checkout-success-card, .checkout-success-leave-active .checkout-success-card { transition: transform var(--d-base) var(--ease-out), opacity var(--d-fast) var(--ease-out); }
.checkout-success-enter-from .checkout-success-card, .checkout-success-leave-to .checkout-success-card { opacity: 0; transform: translateY(12px) scale(.98); }
@media (max-width: 480px) {
  .checkout-success-body { padding-inline: 20px; }
  .checkout-success-top { padding: 24px 0 36px; }
  .checkout-success-check { width: 72px; height: 72px; }
  .checkout-success-dialog .checkout-success-title { font-size: 22px; }
  .checkout-success-row { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .checkout-success-row dd { text-align: left; }
  .checkout-success-total { flex-wrap: wrap; }
}
@media (max-height: 600px) { .checkout-success-top { padding: 16px 0 28px; } .checkout-success-check { width: 56px; height: 56px; } }
@media (prefers-reduced-motion: reduce) {
  .checkout-success-enter-active .checkout-success-card, .checkout-success-leave-active .checkout-success-card, .checkout-success-close { transition: none; }
}
</style>
