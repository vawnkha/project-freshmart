import { readonly, shallowRef } from 'vue';

const active = shallowRef(null);
const queue = [];
let sequence = 0;
export const adminDialog = readonly(active);

function showNext() {
  if (!active.value && queue.length) active.value = queue.shift();
}

function request(type, message, options = {}) {
  const text = String(message ?? '');
  // Double clicks must not queue a second confirmation for the same action.
  if ([active.value, ...queue].some(item => item?.type === type && item.message === text)) {
    return Promise.resolve(type === 'prompt' ? null : false);
  }
  return new Promise(resolve => {
    queue.push({ id: ++sequence, type, message: text,
      title: options.title || (type === 'confirm' ? 'Xác nhận thao tác' : type === 'prompt' ? 'Nhập thông tin' : 'Thông báo'),
      defaultValue: String(options.defaultValue ?? ''), resolve });
    showNext();
  });
}

export const adminAlert = (message, options) => request('alert', message, options);
export const adminConfirm = (message, options) => request('confirm', message, options);
export const adminPrompt = (message, defaultValue = '') => request('prompt', message, { defaultValue });

export function finishAdminDialog(accepted, value = '') {
  const item = active.value;
  if (!item) return;
  active.value = null;
  item.resolve(item.type === 'prompt' ? accepted ? value : null : accepted);
  // Let focus/inert cleanup finish before displaying a queued dialog.
  setTimeout(showNext, 0);
}

export function cancelAdminDialogs() {
  const pending = [active.value, ...queue];
  active.value = null;
  queue.length = 0;
  for (const item of pending) if (item) item.resolve(item.type === 'prompt' ? null : false);
}
