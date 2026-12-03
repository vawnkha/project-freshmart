<script setup>
import { computed, nextTick, ref, useId } from 'vue';
import { normalizeId } from '@/utils/id.util';
import { inventoryProductLabel } from '@/utils/inventory-display.util';
import InventoryProductIdentity from './InventoryProductIdentity.vue';

const props = defineProps({
  keyword: { type: String, default: '' },
  inventoryItemId: { type: String, default: '' },
  items: { type: Array, default: () => [] },
  loading: Boolean,
  placeholder: { type: String, default: 'Tìm tên/mã sản phẩm hoặc chọn sản phẩm' },
});
const emit = defineEmits(['update:keyword', 'update:inventoryItemId']);
const pickerOpen = ref(false), activeOption = ref(-1), searchInput = ref(null), pickerList = ref(null);
const listId = 'inventory-search-' + useId();
const suggestedItems = computed(() => {
  const keyword = props.keyword.trim().toLowerCase();
  return props.items.filter(item => !keyword || inventoryProductLabel(item).toLowerCase().includes(keyword));
});
function closePicker() { pickerOpen.value = false; activeOption.value = -1; }
function searchInventory(event) {
  emit('update:keyword', event.target.value);
  pickerOpen.value = true;
  activeOption.value = -1;
}
function selectInventoryItem(item = null) {
  emit('update:inventoryItemId', item ? normalizeId(item) : '');
  if (item) emit('update:keyword', '');
  closePicker();
}
function clearInventorySearch() {
  emit('update:keyword', '');
  emit('update:inventoryItemId', '');
  searchInput.value?.focus();
  closePicker();
}
async function handlePickerKey(event) {
  if (event.isComposing) return;
  if (event.key === 'Escape' && pickerOpen.value) {
    event.preventDefault(); event.stopPropagation(); closePicker();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    if (pickerOpen.value && activeOption.value >= 0 && activeOption.value <= suggestedItems.value.length) {
      selectInventoryItem(activeOption.value === 0 ? null : suggestedItems.value[activeOption.value - 1]);
    } else closePicker();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault(); pickerOpen.value = true;
    const last = suggestedItems.value.length;
    activeOption.value = activeOption.value === -1 && event.key === 'ArrowUp'
      ? last : Math.max(0, Math.min(last, activeOption.value + (event.key === 'ArrowDown' ? 1 : -1)));
    await nextTick();
    pickerList.value?.querySelector(`[data-picker-index="${activeOption.value}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }
}
</script>

<template>
  <div class="inventory-search">
    <div class="inventory-search__field">
      <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
      <input ref="searchInput" :value="keyword" type="text" class="admin-toolbar__input" :placeholder="placeholder"
        aria-label="Tìm kiếm hoặc chọn hàng kho" role="combobox" autocomplete="off" aria-autocomplete="list"
        :aria-expanded="pickerOpen" :aria-controls="listId"
        :aria-activedescendant="pickerOpen && activeOption >= 0 && activeOption <= suggestedItems.length ? listId + '-' + activeOption : undefined"
        @input="searchInventory" @focus="pickerOpen = true" @click="pickerOpen = true" @blur="closePicker" @keydown="handlePickerKey" />
      <button v-if="keyword || inventoryItemId" type="button" class="inventory-search__clear" aria-label="Xóa tìm kiếm và bộ lọc sản phẩm" @mousedown.prevent @click="clearInventorySearch">×</button>
      <i v-else class="fa-solid fa-chevron-down inventory-search__arrow" aria-hidden="true"></i>
    </div>
    <ul v-if="pickerOpen" :id="listId" ref="pickerList" class="inventory-search__results" role="listbox" aria-label="Chọn hàng kho" :aria-busy="loading">
      <li :id="listId + '-0'" role="option" data-picker-index="0" :aria-selected="!inventoryItemId" :class="{ 'is-active': activeOption === 0 }" @mousedown.prevent @click="selectInventoryItem()">Tất cả hàng kho</li>
      <li v-for="(item, index) in suggestedItems" :id="listId + '-' + (index + 1)" :key="normalizeId(item)" role="option" :data-picker-index="index + 1" :aria-selected="normalizeId(item) === inventoryItemId" :class="{ 'is-active': activeOption === index + 1 }" @mousedown.prevent @click="selectInventoryItem(item)">
        <InventoryProductIdentity :record="item" />
      </li>
      <li v-if="loading" class="inventory-search__notice" role="presentation">Đang tải sản phẩm…</li>
      <li v-else-if="!suggestedItems.length" class="inventory-search__notice" role="presentation">Không có sản phẩm gợi ý. Bạn vẫn có thể tìm theo nội dung đã nhập.</li>
    </ul>
  </div>
</template>

<style scoped>
.inventory-search { position: relative; min-width: 0; }
.inventory-search__field { position: relative; }
.inventory-search__field > .fa-magnifying-glass { position: absolute; top: 50%; left: 12px; transform: translateY(-50%); color: var(--admin-text); pointer-events: none; }
.inventory-search__field input { padding-left: 36px; padding-right: 36px; }
.inventory-search__clear, .inventory-search__arrow { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); color: var(--admin-text); }
.inventory-search__clear { width: 28px; height: 28px; border: 0; background: transparent; font-size: 22px; cursor: pointer; }
.inventory-search__arrow { right: 14px; pointer-events: none; font-size: 12px; }
.inventory-search__results { position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 30; max-height: 320px; overflow-y: auto; margin: 0; padding: 4px; list-style: none; background: var(--admin-card); border: 1px solid var(--admin-border); border-radius: 6px; box-shadow: 0 8px 20px #223a871a; }
.inventory-search__results [role="option"] { padding: 10px 12px; border-radius: 4px; cursor: pointer; color: var(--admin-text); overflow-wrap: anywhere; }
.inventory-search__results [role="option"]:hover, .inventory-search__results .is-active, .inventory-search__results [aria-selected="true"] { background: #eef6ff; color: #255d91; }
.inventory-search__notice { padding: 10px 12px; color: var(--admin-text); font-size: 13px; }
</style>
