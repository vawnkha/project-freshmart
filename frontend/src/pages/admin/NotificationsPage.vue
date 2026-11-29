<!-- Hallmark · pre-emit critique: P4 H5 E4 S5 R5 V4 · existing admin tokens -->
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { captureAuthRequestContext } from '@/stores/user/auth';
import { useAdminNotificationStore } from '@/stores/admin/notification';
import { adminAlert, adminConfirm } from '@/services/admin-dialog.service';
import notificationService from '@/services/notification.service';
import AdminPagination from '@/components/admin/common/AdminPagination.vue';

const router = useRouter(), store = useAdminNotificationStore();
const busy = ref(''), error = ref(''), status = ref('');
const activeTab = ref('');
const tabs = [{ type: '', label: 'Tất cả' }, { type: 'order', label: 'Đơn hàng' }, { type: 'subscription', label: 'Đơn định kỳ' }, { type: 'contact', label: 'Liên hệ' }];
let disposed = false;
const locked = computed(() => store.loading || !!busy.value);
const matchingItems = computed(() => activeTab.value ? store.items.filter(item => item.type === activeTab.value) : store.items);
const rows = computed(() => matchingItems.value.slice((store.currentPage - 1) * store.pageSize, store.currentPage * store.pageSize));
const tabLabel = computed(() => tabs.find(tab => tab.type === activeTab.value).label);
const tabCount = type => type ? store.items.filter(item => item.type === type).length : store.items.length;
const tabId = type => 'nd-tab-' + (type || 'all');
function chooseTab(type) {
  if (locked.value) return;
  activeTab.value = type; store.currentPage = 1; store.setSelectedIds([]); status.value = '';
}
function tabKeydown(event, index) {
  let next;
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  else return;
  event.preventDefault(); chooseTab(tabs[next].type);
  event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus();
}
const idOf = item => String(item._id || item.id);
const allSelected = computed(() => rows.value.length > 0 && rows.value.every(item => store.selectedIds.includes(idOf(item))));
const partlySelected = computed(() => !allSelected.value && rows.value.some(item => store.selectedIds.includes(idOf(item))));
const types = { order: 'Đơn hàng', subscription: 'Đơn định kỳ', contact: 'Liên hệ', inventory_expiry: 'Hạn sử dụng' };
const icons = { order: 'fa-cart-shopping', subscription: 'fa-calendar-days', contact: 'fa-envelope', inventory_expiry: 'fa-box' };
const formatTime = value => value && Number.isFinite(+new Date(value)) ? new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Chưa ghi nhận thời gian';

async function refresh() {
  if (locked.value) return;
  error.value = ''; status.value = '';
  try { await store.fetchNotifications({ keyword: '', type: '', is_read: '' }); }
  catch (cause) { if (!disposed) error.value = cause?.response?.data?.message || 'Không thể tải thông báo. Vui lòng thử lại.'; }
}
function selectAll() { store.toggleSelectAllCurrentPage(rows.value.map(idOf)); }

async function action(key, work) {
  if (locked.value) return;
  const context = captureAuthRequestContext();
  busy.value = key; status.value = '';
  try { await work(() => !disposed && !!context?.isCurrent()); }
  catch (cause) {
    if (!disposed && context?.isCurrent()) await adminAlert(cause?.response?.data?.message || 'Không thể xử lý thông báo. Vui lòng thử lại.');
  } finally { busy.value = ''; }
}
async function markRead(item) {
  await action('read-' + idOf(item), async current => {
    await store.markOneAsRead(idOf(item));
    if (!current()) return;
    if (current()) status.value = 'Đã đánh dấu thông báo là đã đọc.';
  });
}
async function markAllRead() {
  if (error.value || !store.unreadCount) return;
  await action('read-all', async current => {
    await store.markAllAsRead();
    if (current()) status.value = 'Đã đánh dấu tất cả thông báo là đã đọc.';
  });
}
async function open(item) {
  await action('open-' + idOf(item), async current => {
    await store.markOneAsRead(idOf(item));
    if (!current()) return;
    const validId = value => /^[a-f\d]{24}$/i.test(String(value || ''));
    if (item.type === 'subscription' && validId(item.data?.subscriptionId)) return router.push('/admin/subscriptions/' + item.data.subscriptionId);
    if (item.type === 'inventory_expiry' && validId(item.data?.batchId)) return router.push('/admin/inventory-expiry/' + item.data.batchId);
    if (item.type === 'order' && validId(item.data?.order_id)) return router.push('/admin/orders/' + item.data.order_id);
    if (item.type === 'contact') return router.push('/admin/contacts');
    status.value = 'Đã đánh dấu thông báo là đã đọc.';
  });
}
async function remove(item) {
  await action('delete-' + idOf(item), async current => {
    if (!await adminConfirm('Xóa thông báo này? Thao tác không thể hoàn tác.') || !current()) return;
    await store.removeOne(idOf(item));
    if (current()) status.value = 'Đã xóa thông báo.';
  });
}
async function removeSelected() {
  if (error.value || !store.selectedIds.length) return;
  await action('delete-selected', async current => {
    const count = store.selectedIds.length;
    if (!await adminConfirm(`Xóa ${count} thông báo đã chọn? Thao tác không thể hoàn tác.`) || !current()) return;
    await store.removeSelected();
    if (current()) status.value = 'Đã xóa các thông báo đã chọn.';
  });
}
async function removeAll() {
  if (error.value || !matchingItems.value.length) return;
  await action('delete-all', async current => {
    const type = activeTab.value, label = tabLabel.value;
    if (!await adminConfirm(`Xóa tất cả ${matchingItems.value.length} thông báo trong mục “${label}”? Thao tác không thể hoàn tác.`) || !current()) return;
    await notificationService.removeAll({ keyword: '', type, is_read: '' });
    if (!current()) return;
    await store.fetchNotifications({ keyword: '', type: '', is_read: '' });
    if (!current()) return;
    await store.fetchUnreadCount();
    if (current()) status.value = `Đã xóa thông báo trong mục “${label}”.`;
  });
}
watch(() => matchingItems.value.length, count => { store.currentPage = Math.min(store.currentPage, Math.max(1, Math.ceil(count / store.pageSize))); });
onMounted(async () => {
  try {
    await store.loadInitialData();
    if (!disposed && (store.filters.keyword || store.filters.type || store.filters.is_read)) await refresh();
  }
  catch (cause) { if (!disposed) error.value = cause?.response?.data?.message || 'Không thể tải thông báo. Vui lòng thử lại.'; }
});
onBeforeUnmount(() => { disposed = true; });
</script>

<template>
  <div class="admin-notifications-page">
    <header class="nd-heading">
      <div><h1>Thông báo</h1><p>Đơn hàng, đơn định kỳ và liên hệ từ khách hàng.</p></div>
      <div class="nd-heading-actions"><span class="nd-unread-count"><span aria-hidden="true"></span>{{ store.unreadCount }} chưa đọc</span><button type="button" class="nd-button" :disabled="locked" @click="refresh"><i class="fa-solid fa-rotate-right" :class="{ 'fa-spin': store.loading }" aria-hidden="true"></i>Làm mới</button><button type="button" class="nd-button nd-button--primary nd-mark-all" :disabled="locked || !!error || !store.unreadCount" @click="markAllRead"><i class="fa-solid fa-check-double" aria-hidden="true"></i>{{ busy === 'read-all' ? 'Đang đánh dấu…' : 'Đánh dấu tất cả đã đọc' }}</button></div>
    </header>

    <div class="nd-tabs" role="tablist" aria-label="Loại thông báo">
      <button v-for="(tab, index) in tabs" :id="tabId(tab.type)" :key="tab.type" type="button" role="tab" :aria-selected="activeTab === tab.type" aria-controls="nd-tab-panel" :tabindex="activeTab === tab.type ? 0 : -1" :disabled="locked" @click="chooseTab(tab.type)" @keydown="tabKeydown($event, index)">{{ tab.label }}<span class="nd-tab-count" :aria-label="tabCount(tab.type) + ' thông báo'">{{ tabCount(tab.type) }}</span></button>
    </div>
    <section id="nd-tab-panel" class="nd-panel" role="tabpanel" :aria-labelledby="tabId(activeTab)">
      <div class="nd-selection">
        <label class="nd-select-all"><input type="checkbox" :checked="allSelected" :indeterminate="partlySelected" :disabled="locked || !!error || !rows.length" @change="selectAll" /><span>Chọn tất cả <small>trang này</small></span></label>
        <span class="nd-selection-count">{{ store.selectedIds.length ? 'Đã chọn ' + store.selectedIds.length : matchingItems.length + ' thông báo' }}</span>
        <div class="nd-bulk-actions"><button type="button" class="nd-button nd-button--danger" :disabled="locked || !!error || !store.selectedIds.length" @click="removeSelected"><i class="fa-regular fa-trash-can" aria-hidden="true"></i>Xóa đã chọn</button><button type="button" class="nd-button nd-button--quiet" :disabled="locked || !!error || !matchingItems.length" @click="removeAll">{{ activeTab ? 'Xóa mục này' : 'Xóa tất cả' }}</button></div>
      </div>
      <p v-if="status" class="nd-status" role="status"><i class="fa-solid fa-circle-check" aria-hidden="true"></i>{{ status }}</p>
      <div v-if="error" class="nd-state nd-state--error" role="alert"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i><p>{{ error }}</p><button type="button" class="nd-button" :disabled="locked" @click="refresh">Thử lại</button></div>
      <div v-else-if="store.loading" class="nd-state" role="status"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i><p>Đang tải thông báo…</p></div>
      <div v-else-if="!rows.length" class="nd-state"><i class="fa-regular fa-bell" aria-hidden="true"></i><h2>Không có thông báo</h2><p>Thông báo mới sẽ xuất hiện tại đây.</p></div>

      <ul v-else class="nd-list">
        <li v-for="item in rows" :key="idOf(item)" class="nd-item" :class="{ 'nd-item--unread': !item.is_read, 'nd-item--selected': store.selectedIds.includes(idOf(item)) }">
          <label class="nd-card-select"><input class="nd-row-check" type="checkbox" :checked="store.selectedIds.includes(idOf(item))" :aria-label="'Chọn thông báo: ' + item.title" :disabled="locked" @change="store.toggleSelectedId(idOf(item))" /></label>
          <span class="nd-icon" :class="'nd-icon--' + item.type"><i class="fa-solid" :class="icons[item.type] || 'fa-bell'" aria-hidden="true"></i></span>
          <button type="button" class="nd-message" :aria-label="'Xem thông báo: ' + item.title + (item.is_read ? ' (đã đọc)' : ' (chưa đọc)')" :disabled="locked" @click="open(item)">
            <span class="nd-card-top"><span class="nd-type">{{ types[item.type] || 'Hệ thống' }}</span><time class="nd-card-time" :datetime="item.created_at">{{ formatTime(item.created_at) }}</time></span>
            <span class="nd-title">{{ item.title }}</span><span class="nd-content">{{ item.content }}</span>
            <span v-if="item.type === 'inventory_expiry' && item.data?.current" class="nd-content">Tồn hiện tại: {{ item.data.current.quantity }} {{ item.data.unit }} · Còn {{ item.data.current.daysRemaining ?? 'chưa xác định' }} ngày.</span>
          </button>
          <div class="nd-row-actions"><button v-if="!item.is_read" type="button" class="nd-icon-button" :aria-label="'Đánh dấu đã đọc: ' + item.title" title="Đánh dấu đã đọc" :disabled="locked" :aria-busy="busy === 'read-' + idOf(item)" @click="markRead(item)"><i class="fa-solid" :class="busy === 'read-' + idOf(item) ? 'fa-circle-notch fa-spin' : 'fa-check'" aria-hidden="true"></i></button><button type="button" class="nd-icon-button nd-icon-button--danger" :aria-label="'Xóa thông báo: ' + item.title" title="Xóa thông báo" :disabled="locked" :aria-busy="busy === 'delete-' + idOf(item)" @click="remove(item)"><i :class="busy === 'delete-' + idOf(item) ? 'fa-solid fa-circle-notch fa-spin' : 'fa-regular fa-trash-can'" aria-hidden="true"></i><span>Xóa</span></button></div>
        </li>
      </ul>
      <div class="nd-pagination"><AdminPagination v-model="store.currentPage" :total-items="matchingItems.length" :page-size="store.pageSize" :max-visible="5" /></div>
    </section>
  </div>
</template>

<style scoped>
.admin-notifications-page {
  --nd-ink: var(--admin-sidebar); --nd-muted: color-mix(in srgb, var(--admin-text) 80%, var(--admin-sidebar)); --nd-paper: var(--admin-card); --nd-rule: var(--admin-border);
  --nd-soft: var(--admin-bg); --nd-accent: var(--admin-accent); --nd-danger: color-mix(in srgb, var(--admin-danger) 80%, var(--admin-sidebar)); --nd-success: color-mix(in srgb, var(--admin-success) 70%, var(--admin-sidebar));
  --nd-unread: color-mix(in srgb, var(--admin-info) 10%, var(--nd-paper)); --nd-selected: color-mix(in srgb, var(--nd-accent) 11%, var(--nd-paper));
  --nd-accent-ink: color-mix(in srgb, var(--nd-accent) 42%, var(--nd-ink)); --nd-danger-soft: color-mix(in srgb, var(--nd-danger) 6%, var(--nd-paper));
  color: var(--nd-ink); min-width: 0; width: 100%;
}
.admin-notifications-page * { box-sizing: border-box; min-width: 0; }
.nd-heading { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 18px; }
.nd-heading h1 { margin: 0 0 6px; color: var(--nd-ink); font-size: 28px; font-weight: 700; line-height: 1.2; font-style: normal; overflow-wrap: anywhere; }
.nd-heading p { color: var(--nd-muted); margin: 0; font-size: 14px; }
.nd-heading-actions { display: flex; align-items: center; gap: 16px; flex-shrink: 0; }
.nd-unread-count { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; white-space: nowrap; }
.nd-unread-count > span { width: 6px; height: 6px; border-radius: 50%; background: var(--nd-accent); }
.nd-panel { border: 1px solid var(--nd-rule); border-radius: 10px; overflow: hidden; background: var(--nd-paper); }
.nd-tabs { display: flex; gap: 8px; margin-bottom: 16px; border-bottom: 1px solid var(--nd-rule); }
.nd-tabs > button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 13px 18px; background: transparent; border: 0; border-bottom: 2px solid transparent; color: var(--nd-muted); font: inherit; font-size: 14px; font-weight: 600; white-space: nowrap; cursor: pointer; }
.nd-tabs > button[aria-selected="true"] { color: var(--nd-ink); border-bottom-color: var(--nd-accent); }
.nd-tabs > button:hover:not(:disabled) { color: var(--nd-ink); background: var(--nd-unread); }
.nd-tabs > button:focus-visible { outline: 2px solid var(--nd-accent); outline-offset: -3px; }
.nd-tabs > button:active:not(:disabled) { background: var(--nd-selected); }
.nd-tabs > button:disabled { opacity: .48; cursor: not-allowed; }
.nd-tab-count { display: inline-grid; place-items: center; min-width: 22px; height: 22px; border-radius: 12px; padding: 0 6px; background: var(--nd-soft); font-size: 12px; line-height: 1; font-weight: 600; }
.nd-tabs > button[aria-selected="true"] .nd-tab-count { background: var(--nd-ink); color: var(--nd-paper); }
.nd-button { display: inline-flex; justify-content: center; align-items: center; gap: 7px; min-height: 40px; padding: 8px 12px; border: 1px solid var(--nd-rule); border-radius: 6px; background: var(--nd-paper); color: var(--nd-ink); font: inherit; font-size: 13px; font-weight: 600; white-space: nowrap; cursor: pointer; }
.nd-button:hover:not(:disabled) { background: var(--nd-soft); border-color: var(--nd-muted); }
.nd-button--primary { background: var(--nd-ink); color: var(--nd-paper); border-color: var(--nd-ink); }
.nd-button--primary:hover:not(:disabled) { background: var(--admin-sidebar-dark); color: var(--nd-paper); }
.nd-button--quiet { border-color: transparent; color: var(--nd-muted); background: transparent; }
.nd-button--danger { color: var(--nd-danger); background: var(--nd-danger-soft); border-color: var(--nd-rule); }
.nd-button--danger:hover:not(:disabled) { background: var(--nd-danger-soft); border-color: var(--nd-danger); }
.nd-button:disabled, .nd-icon-button:disabled { opacity: .48; cursor: not-allowed; }
.nd-button:focus-visible, .nd-icon-button:focus-visible, .nd-message:focus-visible, .nd-row-check:focus-visible, .nd-select-all input:focus-visible { outline: 2px solid var(--nd-accent); outline-offset: 2px; }
.nd-button:active:not(:disabled), .nd-icon-button:active:not(:disabled) { transform: translateY(1px); }
.nd-selection { display: flex; align-items: center; gap: 14px; padding: 12px 20px; background: color-mix(in srgb, var(--nd-soft) 55%, var(--nd-paper)); border-bottom: 1px solid var(--nd-rule); }
.nd-select-all { display: inline-flex; align-items: center; gap: 10px; margin: 0; cursor: pointer; font-size: 13px; white-space: nowrap; }
.nd-select-all input, .nd-row-check { width: 17px; height: 17px; flex-shrink: 0; accent-color: var(--nd-accent-ink); cursor: pointer; margin: 0; }
.nd-select-all small { color: var(--nd-muted); font-size: 12px; }
.nd-selection-count { color: var(--nd-muted); font-size: 12px; }
.nd-bulk-actions { display: flex; gap: 4px; margin-left: auto; }
.nd-list { display: grid; gap: 12px; list-style: none; padding: 16px; margin: 0; background: var(--nd-soft); }
.nd-item { display: grid; grid-template-columns: 44px 48px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 18px 18px 18px 10px; border: 1px solid var(--nd-rule); border-radius: 10px; background: var(--nd-paper); }
.nd-item--unread { background: var(--nd-unread); }
.nd-item--selected { border-color: var(--nd-accent-ink); }
.nd-item:focus-within { border-color: var(--nd-accent-ink); }
.nd-card-select { display: grid; place-items: center; width: 44px; height: 44px; cursor: pointer; margin: 0; }
.nd-row-check { width: 18px; height: 18px; margin: 0; }
.nd-icon { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 12px; background: var(--nd-soft); color: var(--nd-ink); font-size: 19px; }
.nd-icon--subscription { background: var(--nd-selected); color: var(--nd-accent-ink); }
.nd-icon--contact { color: var(--admin-info); }
.nd-icon--inventory_expiry { color: var(--admin-danger); }
.nd-message { display: block; width: 100%; background: transparent; border: 0; padding: 0; margin: 0; font: inherit; text-align: left; color: var(--nd-ink); cursor: pointer; }
.nd-title { display: block; margin-top: 8px; font-size: 16px; font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; }
.nd-item--unread .nd-title { font-weight: 700; }
.nd-content { display: block; margin-top: 5px; font-size: 14px; line-height: 1.6; color: var(--nd-muted); overflow-wrap: anywhere; }
.nd-card-top { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; font-size: 12px; color: var(--nd-muted); }
.nd-type { padding: 3px 7px; border-radius: 4px; background: var(--nd-soft); font-size: 11px; font-weight: 600; color: var(--nd-ink); }
.nd-card-time { margin-left: auto; white-space: nowrap; }
.nd-row-actions { display: flex; align-items: center; gap: 8px; }
.nd-icon-button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 44px; min-height: 44px; padding: 0 12px; border: 1px solid var(--nd-rule); border-radius: 6px; background: var(--nd-paper); color: var(--nd-muted); cursor: pointer; font: inherit; font-size: 13px; font-weight: 600; white-space: nowrap; }
.nd-icon-button:hover:not(:disabled) { border-color: var(--nd-rule); color: var(--nd-ink); background: var(--nd-paper); }
.nd-icon-button--danger { color: var(--nd-danger); }
.nd-icon-button--danger:hover:not(:disabled) { color: var(--nd-danger); background: var(--nd-danger-soft); border-color: var(--nd-danger); }
@media (hover: hover) { .nd-item:hover { border-color: var(--nd-muted); } .nd-message:hover .nd-title { color: var(--nd-accent-ink); } }
.nd-state { text-align: center; padding: 48px 20px; color: var(--nd-muted); }
.nd-state > i { font-size: 24px; color: var(--nd-muted); }
.nd-state h2 { font-size: 17px; color: var(--nd-ink); margin: 14px 0 8px; font-weight: 600; }
.nd-state p { margin: 12px 0; font-size: 14px; }
.nd-state--error { color: var(--nd-danger); }
.nd-state--error > i { color: var(--nd-danger); }
.nd-status { display: flex; align-items: center; gap: 8px; margin: 0; padding: 12px 20px; font-size: 13px; color: var(--nd-success); border-bottom: 1px solid var(--nd-rule); }
.nd-pagination { padding: 0 20px; }
.nd-pagination :deep(.admin-pagination) { margin: 0; padding: 16px 0; }
@media (max-width: 1100px) {
  .nd-heading { flex-direction: column; align-items: flex-start; }
  .nd-heading-actions { width: 100%; flex-wrap: wrap; gap: 10px; }
  .nd-tabs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0; }
  .nd-selection { flex-wrap: wrap; }
  .nd-bulk-actions { flex-wrap: wrap; }
  .nd-item { grid-template-columns: 44px 48px minmax(0, 1fr); align-items: start; }
  .nd-row-actions { grid-column: 3; justify-content: flex-end; padding-top: 10px; border-top: 1px solid var(--nd-rule); }
}
@media (max-width: 560px) {
  .nd-heading { flex-direction: column; align-items: flex-start; gap: 12px; }
  .nd-heading h1 { font-size: 25px; }
  .nd-heading-actions { width: 100%; justify-content: space-between; }
  .nd-mark-all { width: 100%; }
  .nd-tabs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0; }
  .nd-tabs > button { padding: 12px 8px; font-size: 13px; gap: 6px; }
  .nd-selection { padding: 12px 14px; gap: 10px; }
  .nd-bulk-actions { width: 100%; margin: 0; }
  .nd-select-all small { display: none; }
  .nd-list { padding: 10px; gap: 10px; }
  .nd-item { grid-template-columns: 44px minmax(0, 1fr); gap: 8px; padding: 14px 12px 12px 4px; align-items: start; }
  .nd-icon { display: none; }
  .nd-row-actions { grid-column: 2; justify-content: flex-end; padding-top: 10px; border-top: 1px solid var(--nd-rule); }
  .nd-card-select { align-self: start; }
  .nd-card-time { width: 100%; margin: 0; }
  .nd-title { font-size: 15px; }
  .nd-content { font-size: 13px; }
  .nd-pagination { padding: 0 14px; }
  .nd-pagination :deep(.admin-pagination) { align-items: flex-start; }
}
@media (prefers-reduced-motion: reduce) { .fa-spin { animation: none; } }
</style>
