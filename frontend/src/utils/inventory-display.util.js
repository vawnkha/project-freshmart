import { normalizeId } from './id.util.js';

const label = value => {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  return /^[a-f\d]{24}$/i.test(text) ? '' : text;
};
export function inventoryProductIdentity(record = {}, inventoryItems = []) {
  const itemId = normalizeId(record.inventoryItemId);
  const linked = itemId ? inventoryItems.find(item => normalizeId(item) === itemId) : null;
  const first = values => values.map(label).find(Boolean) || '';
  return {
    name: first([record.product?.name, linked?.itemName, record.itemName, record.productName, record.name]),
    code: first([record.product?.productCode, linked?.itemCode, record.productCode, record.itemCode]),
  };
}
export function inventoryProductLabel(record) {
  const { name, code } = inventoryProductIdentity(record);
  return [name, code].filter(Boolean).join(' — ') || 'Chưa có thông tin sản phẩm';
}
export const inventoryBatchNumber = batch => label(batch?.batchNumber) || 'Chưa có số lô';
