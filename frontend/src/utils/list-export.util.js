import { expiryLabels } from './expiry.util.js';
const productStatuses = { active: 'Đang hiển thị', inactive: 'Ngừng hiển thị', draft: 'Chưa niêm yết', in_stock: 'Đang hiển thị', out_stock: 'Đang hiển thị', out_of_stock: 'Đang hiển thị' };
const batchStatuses = { available: 'Có sẵn', locked: 'Đang khóa', expired: 'Hết hạn', sold_out: 'Hết hàng' };
export const idOf = row => String(row?._id || row?.id || '');
const number = value => value !== '' && value != null && Number.isFinite(Number(value)) ? Number(value) : '';
const date = value => value && Number.isFinite(+new Date(value)) ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '';
export function csvText(table) {
  const cell = value => {
    let text = value == null ? '' : String(value);
    // Keep product names/codes as literal text when opened in a spreadsheet.
    if (typeof value !== 'number' && /^[\s\uFEFF]*[=+\-@\t\r\n]/u.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  // Match the list separator used by Excel in this local Vietnamese demo.
  return '\uFEFF' + table.map(row => row.map(cell).join(';')).join('\r\n') + '\r\n';
}
export function productTable(rows, categories = []) {
  const names = new Map(categories.map(row => [idOf(row), row.name]));
  return [
    ['STT', 'Tên sản phẩm', 'Mã sản phẩm', 'Danh mục', 'Thương hiệu', 'Nhà sản xuất', 'Đơn vị', 'Quy cách', 'Giá bán (VND)', 'Tồn khả dụng', 'Trạng thái'],
    ...rows.map((row, i) => [i + 1, row.name || '', row.productCode || '', row.category_name || row.category?.name || names.get(String(row.category_id?._id || row.category_id || '')) || '',
      row.brand?.name || row.brand_name || '', row.manufacturer?.name || row.manufacturer_name || '', row.unit || '', row.packageSize || '',
      number(row.sellingPrice), number(row.stock), productStatuses[row.status] || row.status || '']),
  ];
}
export function customerTable(rows) {
  return [
    ['STT', 'Tên', 'Email', 'SĐT', 'Địa chỉ'],
    ...rows.map((row, index) => [index + 1, row.name || '', row.email || '', String(row.phone || ''), row.address || '']),
  ];
}
export function stockTable(batches, emptyItems = []) {
  const groups = new Map();
  const table = [['Mã sản phẩm', 'Tên sản phẩm', 'Đơn vị', 'Số lô', 'Ngày nhập', 'Hạn sử dụng', 'Trạng thái lô', 'Phân loại hạn dùng',
    'Tồn vật lý', 'Tồn khả dụng', 'Tồn khóa', 'Không khả dụng do hạn dùng', 'Giá nhập (VND)', 'Giá trị tồn vật lý (VND)', 'Vị trí']];
  const createGroup = row => ({ code: row.itemCode || '', name: row.itemName || '', unit: row.unit || '', rows: [], sums: [0, 0, 0, 0], value: 0, completeValue: true });
  for (const row of batches) {
    const key = String(row.inventoryItemId || '') + '\u0000' + (row.unit || '');
    if (!groups.has(key)) groups.set(key, createGroup(row));
    const group = groups.get(key), stock = [row.quantity, row.availableQuantity, row.lockedQuantity, row.expiredQuantity].map(number);
    if (stock.some(value => value === '' || value < 0)) throw new Error('Có lô thiếu số lượng hợp lệ; vui lòng kiểm tra dữ liệu trước khi xuất.');
    const price = number(row.importPrice), value = stock[0] === 0 ? 0 : price === '' || price < 0 ? '' : stock[0] * price;
    stock.forEach((value, i) => { group.sums[i] += value; });
    if (value === '') group.completeValue = false; else group.value += value;
    group.rows.push([group.code, group.name, group.unit, row.batchNumber || '', date(row.importedAt || row.createdAt), date(row.expiryDate), batchStatuses[row.status] || row.status || '', expiryLabels[row.expiryStatus] || '',
      ...stock, price, value, row.warehouseLocation || '']);
  }
  const withBatches = new Set(batches.map(row => String(row.inventoryItemId || '')));
  for (const row of emptyItems) {
    if (!withBatches.has(String(row.inventoryItemId || ''))) groups.set(String(row.inventoryItemId || '') + '\u0000' + (row.unit || ''), createGroup(row));
  }
  for (const group of groups.values()) {
    table.push(...group.rows);
    table.push([group.code, group.name, group.unit, 'Tổng', '', '', '', '', ...group.sums, '', group.completeValue ? group.value : '', '']);
  }
  return table;
}
