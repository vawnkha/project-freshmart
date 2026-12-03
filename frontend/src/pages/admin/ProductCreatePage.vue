<script setup>
import AdminPageHeading from '@/components/admin/common/AdminPageHeading.vue';
import AdminPanel from '@/components/admin/common/AdminPanel.vue';
import AdminPanelBody from '@/components/admin/common/AdminPanelBody.vue';
import AdminPanelHeader from '@/components/admin/common/AdminPanelHeader.vue';

import { adminAlert } from '@/services/admin-dialog.service';
import { onMounted, reactive, ref } from "vue";
import { useSchemaForm } from "@/composables/useSchemaForm";
import { toTypedSchema } from "@vee-validate/zod";
import { useRouter } from "vue-router";
import categoryService from "@/services/category.service";
import productService from "@/services/product.service";
import ProductIdentityFields from '@/components/admin/common/ProductIdentityFields.vue';
import TechnicalSpecsEditor from '@/components/admin/common/TechnicalSpecsEditor.vue';
import RichTextEditor from '@/components/admin/common/RichTextEditor.vue';
import { cleanSpecs } from '@/validators/technical-specs.validator';
const technicalEditor = ref(null);
const metadata = reactive({ technicalSpecs: {}, packageMeasure: null, packageSize: '', storageInstruction: '', expiryMonths: '' });
import {
  imageFileSchema,
  optionalNonNegativeNumberSchema,
  objectIdSchema,
  optionalString,
  requiredString,
  z,
} from "@/validators/common.validator";
import { mapBackendValidationErrors } from "@/utils/validation-error.util";

const router = useRouter();
const categories = ref([]);
const thumbnailPreview = ref("");
const imagePreviews = ref([]);
const loading = ref(false);

const form = reactive({
  note: "",
  productCode: "", slug: "", brandId: "", manufacturerId: "", shortDescription: "",
  name: "",
  category_id: "",
  description: "",
  price: "",
  unit: "",
  thumbnail: null,
  images: [],
});

const productCreateSchema = toTypedSchema(
  z.object({
    name: requiredString("Ten san pham la bat buoc"),
    category_id: objectIdSchema,
    description: optionalString,
    price: optionalNonNegativeNumberSchema,
    unit: optionalString,
    thumbnail: imageFileSchema.optional(),
    images: z.array(imageFileSchema).max(4, "Anh chi tiet toi da 4 file"),
  }),
);

const {
  errors,
  setErrors,
  setValues,
  validate: validateVee,
} = useSchemaForm({
  validationSchema: productCreateSchema,
  values: () => ({ ...form, images: [...form.images] }),
});

async function fetchCategories() {
  const res = await categoryService.getAll();
  categories.value = res?.data || res || [];
}

function onThumbnailChange(event) {
  const file = event.target.files?.[0] || null;
  form.thumbnail = file;
  thumbnailPreview.value = file ? URL.createObjectURL(file) : "";
}

function onImagesChange(event) {
  const files = Array.from(event.target.files || []).slice(0, 4);
  form.images = files;
  imagePreviews.value = files.map((file) => URL.createObjectURL(file));
}

async function validateForm() {
  setValues({
    ...form,
    images: [...form.images],
  });
  const result = await validateVee();
  return result.valid;
}

async function submitForm() {
  if (loading.value || !technicalEditor.value?.validate()) return;
  const valid = await validateForm();
  if (!valid) return;

  loading.value = true;
  try {
    const data = new FormData();
    data.append('technicalSpecs', JSON.stringify(cleanSpecs(metadata.technicalSpecs)));
    data.append('packageMeasure', JSON.stringify(metadata.packageMeasure?.value ? metadata.packageMeasure : null));
    for (const key of ['packageSize','storageInstruction','expiryMonths']) if (metadata[key] !== '') data.append(key, metadata[key]);
    data.append("name", form.name);
    data.append("category_id", form.category_id);
    data.append("description", form.description);
    data.append("sellingPrice", form.price === '' ? '' : String(form.price));
    for (const key of ['productCode', 'slug', 'brandId', 'manufacturerId', 'shortDescription', 'note']) {
      if (form[key]) data.append(key, form[key]);
    }
    data.append("unit", form.unit);

    if (form.thumbnail) {
      data.append("thumbnail", form.thumbnail);
    }

    form.images.forEach((file) => {
      data.append("images", file);
    });

    await productService.create(data);
    router.push({ name: "admin-products" });
  } catch (error) {
    console.error("Lỗi thêm sản phẩm:", error);
    setErrors(mapBackendValidationErrors(error));
    (await adminAlert(error?.response?.data?.message || "Thêm sản phẩm thất bại"));
  } finally {
    loading.value = false;
  }
}

onMounted(fetchCategories);
</script>

<template>
  <div>
    <AdminPageHeading>Thêm sản phẩm</AdminPageHeading>

    <AdminPanel>
      <AdminPanelHeader>Thêm sản phẩm</AdminPanelHeader>
      <p class="admin-note">Sản phẩm mới được lưu ở trạng thái Ẩn. Hồ sơ kho được tạo tự động với tồn kho bằng 0.</p>

      <AdminPanelBody>
        <form class="admin-form" @submit.prevent="submitForm">
          <div class="admin-form__row">
            <label class="admin-form__label">Tên sản phẩm *</label>
            <div>
              <input
                v-model="form.name"
                class="admin-form__control"
                :class="{ 'is-invalid': errors.name }"
              />
              <div v-if="errors.name" class="admin-form__error">
                {{ errors.name }}
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Danh mục *</label>
            <div>
            <select
              v-model="form.category_id"
              class="admin-form__select"
              :class="{ 'is-invalid': errors.category_id }"
            >
              <option value="">Chọn danh mục</option>
              <option
                v-for="item in categories"
                :key="item._id || item.id"
                :value="item._id || item.id"
              >
                {{ item.name }}
              </option>
            </select>
              <div v-if="errors.category_id" class="admin-form__error">
                {{ errors.category_id }}
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Mô tả</label>
            <RichTextEditor v-model="form.description" content-type="product" label="Mô tả sản phẩm" min-height="240px" />
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Giá bán (không bắt buộc)</label>
            <input
              v-model="form.price"
              type="number"
              min="0"
              class="admin-form__control"
              :class="{ 'is-invalid': errors.price }"
            />
            <div v-if="errors.price" class="admin-form__error">
              {{ errors.price }}
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Đơn vị</label>
            <input v-model="form.unit" class="admin-form__control" />
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Ảnh đại diện</label>
            <div>
              <input type="file" accept="image/*" @change="onThumbnailChange" />
              <div v-if="errors.thumbnail" class="admin-form__error">
                {{ errors.thumbnail }}
              </div>
              <div v-if="thumbnailPreview" style="margin-top: 10px">
                <img
                  :src="thumbnailPreview"
                  style="
                    width: 110px;
                    height: 110px;
                    object-fit: cover;
                    border: 1px solid #ddd;
                  "
                />
              </div>
            </div>
          </div>

          <div class="admin-form__row">
            <label class="admin-form__label">Ảnh chi tiết</label>
            <div>
              <input
                type="file"
                multiple
                accept="image/*"
                @change="onImagesChange"
              />
              <div v-if="errors.images" class="admin-form__error">
                {{ errors.images }}
              </div>
              <div
                style="
                  display: flex;
                  gap: 10px;
                  flex-wrap: wrap;
                  margin-top: 10px;
                "
              >
                <img
                  v-for="(img, index) in imagePreviews"
                  :key="index"
                  :src="img"
                  style="
                    width: 110px;
                    height: 110px;
                    object-fit: cover;
                    border: 1px solid #ddd;
                  "
                />
              </div>
            </div>
          </div>

          <ProductIdentityFields :model-value="form" />
          <TechnicalSpecsEditor ref="technicalEditor" v-model="metadata.technicalSpecs" v-model:package-measure="metadata.packageMeasure" v-model:package-size="metadata.packageSize" v-model:storage-instruction="metadata.storageInstruction" v-model:expiry-months="metadata.expiryMonths" general />
          <div class="admin-form__actions">
            <button
              type="submit"
              class="admin-btn admin-btn--success"
              :disabled="loading"
            >
              {{ loading ? "Đang thêm..." : "Thêm sản phẩm" }}
            </button>
          </div>
        </form>
      </AdminPanelBody>
    </AdminPanel>
  </div>
</template>
