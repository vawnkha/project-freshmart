<script setup>
import AdminEmptyState from '@/components/admin/common/AdminEmptyState.vue';
import AdminPageHeading from '@/components/admin/common/AdminPageHeading.vue';
import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminPanelBody from '@/components/admin/common/AdminPanelBody.vue';
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';
import AdminStatRow from '@/components/admin/common/AdminStatRow.vue';
import AdminTable from '@/components/admin/common/AdminTable.vue';
import AdminTableRegion from '@/components/admin/common/AdminTableRegion.vue';
import AdminToolbar from '@/components/admin/common/AdminToolbar.vue';

import { adminAlert, adminConfirm } from '@/services/admin-dialog.service';
import { normalizeId } from "@/utils/id.util";
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { useSchemaForm } from "@/composables/useSchemaForm";
import { toTypedSchema } from "@vee-validate/zod";
import categoryService from "@/services/category.service";
import productService from "@/services/product.service";
import adminProductService from "@/services/admin-product.service";
import ProductIdentityFields from '@/components/admin/common/ProductIdentityFields.vue';
import { hasSellingPrice, isProductVisible } from '@/utils/product-visibility.util';
import TechnicalSpecsEditor from '@/components/admin/common/TechnicalSpecsEditor.vue';
import RichTextEditor from '@/components/admin/common/RichTextEditor.vue';
import { cleanSpecs } from '@/validators/technical-specs.validator';
const technicalEditor = ref(null);
const metadata = reactive({ technicalSpecs: {}, packageMeasure: null, packageSize: '', storageInstruction: '', expiryMonths: '' });
import AdminPagination from "@/components/admin/common/AdminPagination.vue";
import AdminExportButton from "@/components/admin/common/AdminExportButton.vue";
import {
  imageFileSchema,
  optionalNonNegativeNumberSchema,
  optionalObjectIdSchema,
  optionalString,
  requiredString,
  z,
} from "@/validators/common.validator";
import { mapBackendValidationErrors } from "@/utils/validation-error.util";

const products = ref([]);
const categories = ref([]);
const keyword = ref("");
const showEditModal = ref(false);
const saving = ref(false);

const currentPage = ref(1);
const pageSize = ref(12);

const thumbnailInputRef = ref(null);
const imagesInputRef = ref(null);

const currentThumbnail = ref("");
const currentImages = ref([]);
const newThumbnailPreview = ref("");
const newImagePreviews = ref([]);

const editForm = reactive({
  note: "",
  productCode: "", slug: "", brandId: "", manufacturerId: "", shortDescription: "",
  _id: "",
  name: "",
  category_id: "",
  description: "",
  price: "",
  stock: "",
  unit: "",
  inventoryItemId: "",
  status: "draft",
  thumbnail: null,
  images: [],
});

const productEditSchema = toTypedSchema(
  z.object({
    name: requiredString("Ten san pham la bat buoc"),
    category_id: optionalObjectIdSchema,
    description: optionalString,
    price: optionalNonNegativeNumberSchema,
    stock: optionalNonNegativeNumberSchema,
    unit: optionalString,
    inventoryItemId: optionalObjectIdSchema,
    status: z.enum(["draft", "active", "inactive", "in_stock", "out_stock", "out_of_stock"]),
    thumbnail: imageFileSchema.optional(),
    images: z.array(imageFileSchema).max(4, "Anh chi tiet toi da 4 file"),
  }),
);

const isEditingInventoryProduct = computed(() => Boolean(editForm.inventoryItemId));

const {
  errors: editErrors,
  resetForm: resetEditValidation,
  setErrors: setEditErrors,
  setValues: setEditValues,
  validate: validateEditVee,
} = useSchemaForm({
  validationSchema: productEditSchema,
  values: () => ({
    ...editForm,
    stock: isEditingInventoryProduct.value ? "" : editForm.stock,
    images: [...editForm.images],
  }),
});

const filteredProducts = computed(() => {
  const q = keyword.value.trim().toLowerCase();
  if (!q) return products.value;

  return products.value.filter((item) =>
    [
      item.name,
      item.description,
      item.category_name,
      item.category?.name,
      item.category_id,
      item.productCode,
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q)),
  );
});

const paginatedProducts = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredProducts.value.slice(start, start + pageSize.value);
});

const totalProducts = computed(() => products.value.length);
const inStockProducts = computed(
  () => products.value.filter((item) => Number(item.stock) > 0).length,
);
const outOfStockProducts = computed(
  () => products.value.filter((item) => Number(item.stock) <= 0).length,
);

async function fetchData() {
  try {
    const [productRes, categoryRes] = await Promise.all([
      adminProductService.getAll(),
      categoryService.getAll(),
    ]);

    products.value = productRes?.data || [];
    categories.value = categoryRes?.data || categoryRes || [];
  } catch (error) {
    console.error("Lỗi tải dữ liệu sản phẩm:", error);
    (await adminAlert(error?.response?.data?.message || "Không thể tải danh sách sản phẩm"));
  }
}

function hasInventoryLink(item) {
  return Boolean(normalizeId(item?.inventoryItemId));
}

function openEditModal(item) {
  Object.assign(metadata, { technicalSpecs: JSON.parse(JSON.stringify(item.technicalSpecs || {})), packageMeasure: item.packageMeasure ? { ...item.packageMeasure } : null,
    packageSize: item.packageSize || '', storageInstruction: item.storageInstruction || '', expiryMonths: item.expiryMonths ?? '' });
  resetEditValidation();
  for (const key of ['productCode', 'slug', 'shortDescription', 'note']) editForm[key] = item[key] || '';
  editForm.brandId = normalizeId(item.brandId);
  editForm.manufacturerId = normalizeId(item.manufacturerId);
  editForm._id = item._id || item.id;
  editForm.name = item.name || "";
  editForm.category_id = normalizeId(item.category_id || item.category);
  editForm.description = item.description || "";
  editForm.price = item.sellingPrice ?? item.price ?? "";
  editForm.stock = item.stock ?? "";
  editForm.unit = item.unit || "";
  editForm.inventoryItemId = normalizeId(item.inventoryItemId);
  editForm.status = item.status || "active";
  editForm.thumbnail = null;
  editForm.images = [];

  currentThumbnail.value = item.thumbnail || "";
  currentImages.value = Array.isArray(item.images) ? item.images : [];
  newThumbnailPreview.value = "";
  newImagePreviews.value = [];

  showEditModal.value = true;

  nextTick(() => {
    if (thumbnailInputRef.value) thumbnailInputRef.value.value = "";
    if (imagesInputRef.value) imagesInputRef.value.value = "";
  });
}

function closeEditModal() {
  showEditModal.value = false;
  resetEditValidation();
}

function triggerThumbnailInput() {
  thumbnailInputRef.value?.click();
}

function triggerImagesInput() {
  imagesInputRef.value?.click();
}

function onEditThumbnailChange(event) {
  const file = event.target.files?.[0] || null;
  editForm.thumbnail = file;
  newThumbnailPreview.value = file ? URL.createObjectURL(file) : "";
}

function onEditImagesChange(event) {
  const files = Array.from(event.target.files || []).slice(0, 4);
  editForm.images = files;
  newImagePreviews.value = files.map((file) => URL.createObjectURL(file));
}

function clearNewThumbnail() {
  editForm.thumbnail = null;
  newThumbnailPreview.value = "";
  if (thumbnailInputRef.value) {
    thumbnailInputRef.value.value = "";
  }
}

function removeNewImage(index) {
  editForm.images.splice(index, 1);
  newImagePreviews.value.splice(index, 1);

  if (editForm.images.length === 0 && imagesInputRef.value) {
    imagesInputRef.value.value = "";
  }
}

function clearAllNewImages() {
  editForm.images = [];
  newImagePreviews.value = [];
  if (imagesInputRef.value) {
    imagesInputRef.value.value = "";
  }
}

async function validateEditForm() {
  setEditValues({
    name: editForm.name,
    category_id: editForm.category_id,
    description: editForm.description,
    price: editForm.price,
    stock: isEditingInventoryProduct.value ? "" : editForm.stock,
    unit: editForm.unit,
    inventoryItemId: editForm.inventoryItemId,
    status: editForm.status,
    thumbnail: editForm.thumbnail,
    images: [...editForm.images],
  });
  const result = await validateEditVee();
  return result.valid;
}

async function submitEdit(nextStatus = editForm.status) {
  if (!technicalEditor.value?.validate()) return;
  if (saving.value) return;
  saving.value = true;
  const valid = await validateEditForm();
  if (!valid) { saving.value = false; return; }

  saving.value = true;
  try {
    const data = new FormData();
    data.append('technicalSpecs', JSON.stringify(cleanSpecs(metadata.technicalSpecs)));
    data.append('packageMeasure', JSON.stringify(metadata.packageMeasure?.value ? metadata.packageMeasure : null));
    for (const key of ['packageSize','storageInstruction','expiryMonths']) data.append(key, metadata[key]);
    for (const key of ['productCode','slug','brandId','manufacturerId','shortDescription','note']) data.append(key, editForm[key]);
    data.append("name", editForm.name);
    data.append("category_id", editForm.category_id);
    data.append("description", editForm.description);
    data.append("sellingPrice", String(editForm.price));
    data.append("unit", editForm.unit);
    data.append("status", nextStatus);

    if (editForm.thumbnail) {
      data.append("thumbnail", editForm.thumbnail);
    }

    if (editForm.images.length > 0) {
      editForm.images.forEach((file) => {
        data.append("images", file);
      });
    }

    await productService.update(editForm._id, data);
    closeEditModal();
    await fetchData();
    (await adminAlert("Cập nhật sản phẩm thành công"));
  } catch (error) {
    console.error("Lỗi cập nhật sản phẩm:", error);
    setEditErrors(mapBackendValidationErrors(error));
    (await adminAlert(error?.response?.data?.message || "Cập nhật sản phẩm thất bại"));
  } finally {
    saving.value = false;
  }
}

const visibilityBusy = reactive({});
const visibilityError = ref('');
const priceProduct = ref(null);
const visibilityPrice = ref('');
const priceError = ref('');

async function saveVisibility(item, status, sellingPrice) {
  if (visibilityBusy[item._id]) return;
  visibilityBusy[item._id] = true;
  visibilityError.value = '';
  priceError.value = '';
  try {
    const data = new FormData();
    data.append('status', status);
    if (sellingPrice !== undefined) data.append('sellingPrice', String(sellingPrice));
    const response = await productService.update(item._id, data);
    const updated = response?.data || response;
    Object.assign(item, updated);
    priceProduct.value = null;
  } catch (error) {
    const message = error?.response?.data?.message || 'Không thể cập nhật trạng thái sản phẩm';
    if (priceProduct.value) priceError.value = message;
    else visibilityError.value = message;
  } finally { visibilityBusy[item._id] = false; }
}

function toggleVisibility(item) {
  if (isProductVisible(item)) return saveVisibility(item, 'draft');
  if (hasSellingPrice(item)) return saveVisibility(item, 'active');
  priceProduct.value = item;
  visibilityPrice.value = '';
  priceError.value = '';
}

function publishWithPrice() {
  if (!hasSellingPrice({ sellingPrice: visibilityPrice.value })) {
    priceError.value = 'Giá bán phải là số hợp lệ lớn hơn 0';
    return;
  }
  return saveVisibility(priceProduct.value, 'active', Number(visibilityPrice.value));
}

async function removeProduct(id) {
  if (!(await adminConfirm("Bạn có chắc muốn xóa sản phẩm này?\n\nDữ liệu sau khi xóa sẽ không thể khôi phục."))) return;

  try {
    await productService.delete(id);

    if (paginatedProducts.value.length === 1 && currentPage.value > 1) {
      currentPage.value -= 1;
    }

    await fetchData();
    (await adminAlert("Xóa sản phẩm thành công"));
  } catch (error) {
    if (!error?.response || error.response.status >= 500) console.error("Lỗi xóa sản phẩm:", error);
    (await adminAlert(error?.response?.data?.message || "Xóa sản phẩm thất bại"));
  }
}



function handlePageChange(page) {
  currentPage.value = page;
}

watch(keyword, () => {
  currentPage.value = 1;
});

watch(filteredProducts, (list) => {
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize.value));
  if (currentPage.value > maxPage) currentPage.value = maxPage;
});

onMounted(fetchData);
</script>

<template>
  <div class="admin-page">
    <AdminPageHeading stacked title="Quản lý sản phẩm" description="Danh sách tất cả sản phẩm" />

    <AdminStatRow class="admin-stat-row--products" :items="[
        { label: 'Tổng sản phẩm', value: totalProducts },
        { label: 'Còn hàng', value: inStockProducts },
        { label: 'Hết hàng', value: outOfStockProducts },
        { label: 'Danh mục', value: categories.length },
      ]" />

    <AdminPanel class="admin-panel--products">
      <AdminPanelHeader flex title="Danh sách sản phẩm" subtitle=" Quản lý thông tin sản phẩm và hiển thị trên website. ">
        <template #actions>
          <div class="product-list-actions">
          <AdminExportButton mode="products" :rows="filteredProducts" :categories="categories" :disabled="saving" />
          <RouterLink class="admin-btn admin-btn--primary" to="/admin/products/create">Thêm sản phẩm</RouterLink>
          <button class="admin-btn admin-btn--secondary" @click="fetchData">
            Làm mới
          </button>
        </div>
        </template>
      </AdminPanelHeader>

      <AdminPanelBody>
        <AdminToolbar class="admin-toolbar--single">
          <input
            v-model="keyword"
            type="text"
            class="admin-toolbar__input"
            placeholder="Tìm kiếm"
          />
        </AdminToolbar>

        <AdminEmptyState v-if="!filteredProducts.length">
          Không có sản phẩm phù hợp
        </AdminEmptyState>

        <AdminTableRegion v-else>
          <AdminTable class="admin-table--products">
            <thead>
              <tr>
                <th>Hình ảnh</th>
                <th>Tên sản phẩm</th>
                <th>Danh mục</th>
                <th>Mô tả</th>
                <th>SL</th>
                <th>Giá</th>
                <th>ĐV</th>
                <th>Trạng thái</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              <tr v-for="item in paginatedProducts" :key="item._id || item.id">
                <td>
                  <div class="admin-product-thumb-wrap">
                    <img v-if="item.thumbnail"
                      :src="item.thumbnail"
                      class="admin-thumb admin-thumb--product"
                      :alt="item.name"
                    />
                    <span v-else class="admin-note">Chưa có ảnh</span>
                  </div>
                </td>

                <td>
                  <div class="admin-product-info">
                    <strong>{{ item.name }}</strong>
                    <div class="admin-note">{{ item.productCode }}</div>
                  </div>
                </td>

                <td>
                  {{
                    item.category_name ||
                    item.category?.name ||
                    item.category_id ||
                    "---"
                  }}
                </td>

                <td>
                  <div class="admin-description-cell">
                    {{ item.description || "---" }}
                  </div>
                </td>

                <td>
                  <strong>{{ item.stock }}</strong>
                  <div v-if="hasInventoryLink(item)" class="admin-note">
                    Từ tổng tồn kho
                  </div>
                </td>

                <td class="admin-price-cell">
                  {{ item.sellingPrice == null ? "Chưa thiết lập" : Number(item.sellingPrice).toLocaleString("vi-VN") + " VNĐ" }}
                </td>

                <td>{{ item.unit || "---" }}</td>

                <td>
                  <button type="button" role="switch" :aria-checked="isProductVisible(item)"
                    :aria-label="`Hiển thị ${item.name}`" class="product-visibility-toggle"
                    :disabled="Boolean(visibilityBusy[item._id])" @click="toggleVisibility(item)">
                    <span class="product-visibility-track" aria-hidden="true"></span>
                    {{ visibilityBusy[item._id] ? 'Đang lưu…' : isProductVisible(item) ? 'Hiển thị' : 'Ẩn' }}
                  </button>
                </td>

                <td>
                  <div class="admin-action-stack admin-action-stack--row">
                    <button
                      class="admin-btn admin-btn--success"
                      @click="openEditModal(item)"
                    >
                      <i class="fa-solid fa-pen-to-square me-1"></i>
                      Chỉnh sửa
                    </button>

                    <button
                      class="admin-btn admin-btn--danger"
                      @click="removeProduct(item._id || item.id)"
                    >
                      <i class="fa-solid fa-trash me-1"></i>
                      Xóa
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </AdminTable>

          <AdminPagination
            v-model="currentPage"
            :total-items="filteredProducts.length"
            :page-size="pageSize"
            @change="handlePageChange"
          />
        </AdminTableRegion>
      </AdminPanelBody>
    </AdminPanel>

    <div v-if="priceProduct" class="admin-modal-mask" @click.self="!visibilityBusy[priceProduct._id] && (priceProduct = null)">
      <form class="admin-modal" role="dialog" aria-modal="true" aria-labelledby="visibility-price-title" @submit.prevent="publishWithPrice">
        <div class="admin-modal__header"><h2 id="visibility-price-title" class="admin-modal__title">Yêu cầu bổ sung giá bán</h2></div>
        <div class="admin-modal__body">
          <p>Sản phẩm chưa được thiết lập giá bán. Vui lòng nhập giá bán trước khi hiển thị trên website.</p>
          <p class="admin-note">
            Giá nhập gần nhất
            <strong v-if="Number.isFinite(priceProduct.lastImportPrice)">
              {{ priceProduct.lastImportPrice.toLocaleString('vi-VN') }} VNĐ
            </strong>
            <span v-else>Chưa có lần nhập kho đã xác nhận</span>
          </p>
          <label for="visibility-price">Giá bán (VNĐ)</label>
          <input id="visibility-price" v-model="visibilityPrice" type="number" min="0.01" step="any" class="admin-form__control" autofocus />
          <p v-if="priceError" role="alert" class="admin-form__error">{{ priceError }}</p>
        </div>
        <div class="admin-modal__footer">
          <button type="button" class="admin-btn admin-btn--secondary" :disabled="visibilityBusy[priceProduct._id]" @click="priceProduct = null">Hủy</button>
          <button type="submit" class="admin-btn admin-btn--success" :disabled="visibilityBusy[priceProduct._id]">{{ visibilityBusy[priceProduct._id] ? 'Đang lưu…' : 'Lưu và hiển thị' }}</button>
        </div>
      </form>
    </div>
    <div
      v-if="showEditModal"
      class="admin-modal-mask"
      @click.self="closeEditModal"
    >
      <div class="admin-modal admin-modal--product">
        <div class="admin-modal__header">
          <div class="admin-modal__title">Chỉnh sửa sản phẩm</div>
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            aria-label="Đóng chỉnh sửa sản phẩm"
            @click="closeEditModal"
          >
            ×
          </button>
        </div>

        <div class="admin-modal__body">
          <ProductIdentityFields :model-value="editForm" />
          <div class="admin-form__row">
            <label class="admin-form__label">Tên sản phẩm *</label>
            <div>
              <input
                v-model="editForm.name"
                class="admin-form__control"
                :class="{ 'is-invalid': editErrors.name }"
              />
              <div v-if="editErrors.name" class="admin-form__error">
                {{ editErrors.name }}
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Danh mục *</label>
            <select v-model="editForm.category_id" class="admin-form__select">
              <option value="">Chọn danh mục</option>
              <option
                v-for="item in categories"
                :key="item._id || item.id"
                :value="item._id || item.id"
              >
                {{ item.name }}
              </option>
            </select>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Mô tả *</label>
            <RichTextEditor v-model="editForm.description" content-type="product" label="Mô tả sản phẩm" min-height="240px" />
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Giá</label>
            <div>
              <input
                v-model="editForm.price"
                type="number"
                min="0"
                class="admin-form__control"
                :class="{ 'is-invalid': editErrors.price }"
              />
              <div v-if="editErrors.price" class="admin-form__error">
                {{ editErrors.price }}
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Số lượng</label>
            <input
              v-model="editForm.stock"
              type="number"
              min="0"
              class="admin-form__control"
              :class="{ 'is-invalid': editErrors.stock }"
              :disabled="true"
            />
            <div v-if="editErrors.stock" class="admin-form__error">
              {{ editErrors.stock }}
            </div>
            <div v-if="isEditingInventoryProduct" class="admin-note mt-2">
              Tồn kho được quản lý bằng lô hàng và tổng tồn, không sửa trực tiếp tại sản phẩm.
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Đơn vị</label>
            <input v-model="editForm.unit" class="admin-form__control" />
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Ảnh đại diện hiện tại</label>
            <div class="admin-image-block">
              <div v-if="currentThumbnail" class="admin-image-grid">
                <div class="admin-image-card admin-image-card--large">
                  <div class="admin-image-preview admin-image-preview--large">
                    <img :src="currentThumbnail" alt="thumbnail-current" />
                  </div>
                  <div class="admin-image-meta">Ảnh đại diện hiện tại</div>
                </div>
              </div>
              <div v-else class="admin-empty-box admin-empty-box--large">
                Chưa có ảnh đại diện
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Đổi ảnh đại diện</label>
            <div class="admin-image-block">
              <div class="admin-upload-box">
                <input
                  ref="thumbnailInputRef"
                  type="file"
                  accept="image/*"
                  class="admin-hidden-input"
                  @change="onEditThumbnailChange"
                />

                <div class="admin-upload-actions">
                  <button
                    type="button"
                    class="admin-btn admin-btn--primary admin-upload-trigger"
                    @click="triggerThumbnailInput"
                  >
                    <i class="fa-solid fa-image"></i>
                    Chọn ảnh đại diện
                  </button>

                  <button
                    v-if="newThumbnailPreview"
                    type="button"
                    class="admin-btn admin-btn--danger"
                    @click="clearNewThumbnail"
                  >
                    Bỏ ảnh mới
                  </button>
                </div>

                <div class="admin-note mt-2">
                  Chọn 1 ảnh làm thumbnail mới cho sản phẩm.
                </div>
              </div>

              <div v-if="newThumbnailPreview" class="admin-image-grid">
                <div class="admin-image-card admin-image-card--large">
                  <div class="admin-image-preview admin-image-preview--large">
                    <img :src="newThumbnailPreview" alt="thumbnail-new" />
                  </div>
                  <div class="admin-image-meta">Thumbnail mới</div>
                </div>
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Ảnh chi tiết hiện tại</label>
            <div class="admin-image-block">
              <div v-if="currentImages.length" class="admin-image-grid">
                <div
                  v-for="(img, index) in currentImages"
                  :key="`current-${index}`"
                  class="admin-image-card"
                >
                  <div class="admin-image-preview">
                    <img :src="img" :alt="`current-image-${index}`" />
                  </div>
                  <div class="admin-image-meta">
                    Ảnh hiện tại {{ index + 1 }}
                  </div>
                </div>
              </div>

              <div v-else class="admin-empty-box">Chưa có ảnh chi tiết</div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Đổi ảnh chi tiết</label>
            <div class="admin-image-block">
              <div class="admin-upload-box">
                <input
                  ref="imagesInputRef"
                  type="file"
                  multiple
                  accept="image/*"
                  class="admin-hidden-input"
                  @change="onEditImagesChange"
                />

                <div class="admin-upload-actions">
                  <button
                    type="button"
                    class="admin-btn admin-btn--primary admin-upload-trigger"
                    @click="triggerImagesInput"
                  >
                    <i class="fa-solid fa-images"></i>
                    Chọn ảnh chi tiết
                  </button>

                  <button
                    v-if="newImagePreviews.length"
                    type="button"
                    class="admin-btn admin-btn--danger"
                    @click="clearAllNewImages"
                  >
                    Xóa toàn bộ ảnh mới
                  </button>
                </div>

                <div class="admin-note mt-2">
                  Tối đa 4 ảnh. Khi chọn ảnh mới, backend sẽ cập nhật lại danh
                  sách ảnh chi tiết.
                </div>
              </div>

              <div v-if="newImagePreviews.length" class="admin-image-grid">
                <div
                  v-for="(img, index) in newImagePreviews"
                  :key="`new-${index}`"
                  class="admin-image-card"
                >
                  <div class="admin-image-preview">
                    <img :src="img" :alt="`new-image-${index}`" />
                  </div>
                  <div class="admin-image-meta">Ảnh mới {{ index + 1 }}</div>
                  <button
                    type="button"
                    class="admin-remove-mini"
                    @click="removeNewImage(index)"
                  >
                    Xóa ảnh này
                  </button>
                </div>
              </div>
            </div>
          </div>

          <TechnicalSpecsEditor general ref="technicalEditor" v-model="metadata.technicalSpecs" v-model:package-measure="metadata.packageMeasure" v-model:package-size="metadata.packageSize" v-model:storage-instruction="metadata.storageInstruction" v-model:expiry-months="metadata.expiryMonths" />
        </div>

        <div class="admin-modal__footer">
          <button
            type="button"
            class="admin-btn admin-btn--secondary"
            @click="closeEditModal"
          >
            Quay lại
          </button>
          <button
            type="button"
            class="admin-btn admin-btn--primary"
            :disabled="saving"
            @click="submitEdit()"
          >
            {{ saving ? "Đang lưu..." : editForm.status === "draft" ? "Lưu bản nháp" : "Cập nhật" }}
          </button>
          <button v-if="editForm.status !== 'active'" type="button"
            class="admin-btn admin-btn--success" :disabled="saving" @click="submitEdit('active')">
            Xuất bản
          </button>
          <button v-if="!['draft', 'inactive'].includes(editForm.status)" type="button" class="admin-btn admin-btn--secondary"
            :disabled="saving" @click="submitEdit('draft')">
            Ẩn sản phẩm
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.product-list-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.product-visibility-toggle { display:inline-flex; align-items:center; gap:8px; border:0; background:transparent; color:inherit; padding:8px 0; white-space:nowrap; cursor:pointer; }
.product-visibility-toggle:disabled { cursor:wait; opacity:.6; }
.product-visibility-track { width:36px; height:20px; border-radius:10px; background:#8491a0; position:relative; }
.product-visibility-track::after { content:''; position:absolute; width:16px; height:16px; top:2px; left:2px; border-radius:50%; background:white; transition:transform .15s; }
.product-visibility-toggle[aria-checked="true"] .product-visibility-track { background:#168579; }
.product-visibility-toggle[aria-checked="true"] .product-visibility-track::after { transform:translateX(16px); }

.admin-modal--product { width:min(1120px,100%); max-height:calc(100dvh - 32px); }
.admin-modal--product .admin-modal__header,.admin-modal--product .admin-modal__footer { padding:12px 16px; }
.admin-modal--product .admin-modal__body { padding:12px 16px; }
.admin-modal--product .admin-modal__header button { min-width:44px; min-height:44px; padding:0; }
.admin-modal--product .admin-modal__footer .admin-btn { min-height:40px; }
@media(max-width:650px) { .admin-modal--product .admin-modal__header,.admin-modal--product .admin-modal__body,.admin-modal--product .admin-modal__footer { padding:12px; } }
@media(max-width:650px) { .admin-modal--product .admin-modal__footer .admin-btn { min-height:44px; } }
</style>
