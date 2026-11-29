import { ref } from "vue";
import { userMessage } from "@/utils/user-error.util";
export const storefrontNotice = ref(null);
let timer;
export function dismissNotice(expected = storefrontNotice.value) {
  if (storefrontNotice.value !== expected) return;
  clearTimeout(timer);
  storefrontNotice.value = null;
}
export function notify(message, type = "info", options = {}) {
  clearTimeout(timer);
  const text = userMessage(message, { fallback: "Không thể thực hiện thao tác. Vui lòng thử lại." });
  if (storefrontNotice.value?.message !== text || storefrontNotice.value.type !== type
    || (storefrontNotice.value.renderer && options.renderer === undefined)) {
    storefrontNotice.value = { message: text, type };
  }
  const notice = storefrontNotice.value;
  if (options.renderer !== undefined) notice.renderer = options.renderer;
  if (options.persistent !== undefined) notice.persistent = options.persistent;
  if (!notice.persistent) timer = setTimeout(() => dismissNotice(notice), 5500);
  return notice;
}
