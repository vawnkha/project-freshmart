<script setup>
import { computed } from 'vue';
const props = defineProps({ order: { type: Object, required: true } });
const expired = computed(() => props.order.deliveryAlert?.blocked && props.order.deliveryAlert.code === 'ORDER_BATCH_EXPIRED');
const batches = computed(() => [...new Set((props.order.deliveryAlert?.affectedItems || []).map(item => item.batchNumber).filter(Boolean))].join(', '));
const guidance = computed(() => {
  if (props.order.payment_status === 'capture_unknown') return 'Cần đối soát kết quả thanh toán trước khi quyết định hủy đơn hoặc hoàn tiền.';
  if (props.order.payment_method === 'paypal' && ['completed', 'refund_pending'].includes(props.order.payment_status)) return 'Liên hệ khách hàng để thống nhất hủy đơn và hoàn tiền PayPal. Chỉ hoàn kho sau khi hoàn tiền thành công.';
  return 'Liên hệ khách hàng để thống nhất hủy đơn. Hàng sẽ được hoàn về đúng lô khi hủy thành công.';
});
</script>

<template>
  <div v-if="expired" class="order-expiry-note" role="note" aria-label="Ghi chú xử lý đơn hàng có lô hết hạn">
    <p><strong>Ghi chú: Đơn có lô hết hạn, không được tiếp tục giao hàng.</strong><span v-if="batches"> Lô cần xử lý: {{ batches }}.</span></p>
    <p>{{ guidance }}</p>
    <p>Lô hết hạn không được mở bán lại sau khi hoàn kho. Nếu khách vẫn muốn mua, tạo đơn mới với lô còn hạn; không tự đổi lô trong đơn cũ.</p>
  </div>
</template>

<style scoped>
.order-expiry-note { padding: 10px 14px; border-left: 3px solid var(--admin-danger); background: var(--admin-card); color: var(--admin-sidebar); font-size: 13px; line-height: 1.6; text-align: left; overflow-wrap: anywhere; }
.order-expiry-note p { margin: 0; }
.order-expiry-note p + p { margin-top: 4px; }
</style>
