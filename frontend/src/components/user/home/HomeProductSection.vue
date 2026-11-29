<script setup>
import { useHomeResource } from '@/composables/useHomeResource';
import productService from '@/services/product.service';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { sortProducts, productComparePrice } from '@/utils/storefront.util';
import { normalizeId } from '@/utils/id.util';
import { useBatchPromotionStore } from '@/stores/user/batch-promotions';
import { catalogStock } from '@/utils/catalog-query.util';
import { publicSearchProducts } from '@/utils/storefront-shell.util';
import ProductCard from '@/components/user/product/ProductCard.vue';
import SectionHeading from '@/components/user/common/SectionHeading.vue';
import SageSkeleton from '@/components/user/sage/SageSkeleton.vue';
import SageEmptyState from '@/components/user/sage/SageEmptyState.vue';
import SageErrorState from '@/components/user/sage/SageErrorState.vue';
import SageTabs from '@/components/user/sage/SageTabs.vue';
const { data: products, loading, error, load } = useHomeResource(
  () => productService.getAll(), 'Không thể tải sản phẩm. Vui lòng thử lại.',
  rows => sortProducts(publicSearchProducts(rows), 'newest'),
);
// Filter the complete public catalog before limiting the displayed cards.
const view = ref('new');
const views = [{ value:'new', label:'Mới cập nhật' }, { value:'stock', label:'Còn hàng' }, { value:'discount', label:'Giảm giá' }];
const promotions = useBatchPromotionStore();
let unsubscribe;
onMounted(() => { unsubscribe = promotions.subscribe(); });
onBeforeUnmount(() => unsubscribe?.());
const promotedIds = computed(() => new Set(promotions.offers.map(offer => normalizeId(offer.productId)).filter(Boolean)));
const visibleProducts = computed(() => {
  const rows = view.value === 'stock' ? products.value.filter(p => catalogStock(p) !== null && catalogStock(p) > 0)
    : view.value === 'discount' ? products.value.filter(p => productComparePrice(p) !== null
      || (promotions.hasRefreshed ? promotedIds.value.has(normalizeId(p._id || p.id)) : Array.isArray(p.batchPromotions) && p.batchPromotions.length > 0))
    : products.value;
  return rows.slice(0, 4);
});
</script>
<template>
  <section class="home-sage-section home-products" :aria-busy="loading" aria-label="Sản phẩm">
    <div class="container">
      <SectionHeading eyebrow="Sản phẩm" title="Dễ xem. Dễ lựa chọn." to="/products" link-text="Xem tất cả" />
      <div v-if="loading" class="home-sage-product-grid"><SageSkeleton v-for="n in 4" :key="n" media :lines="3" label="Đang tải sản phẩm" /></div>
      <SageErrorState v-else-if="error" heading-tag="h3" :title="error" @retry="load" />
      <SageEmptyState v-else-if="!products.length" heading-tag="h3" title="Sản phẩm đang được cập nhật" description="Hãy quay lại để khám phá sản phẩm mới." />
      <SageTabs v-else v-model="view" :items="views" label="Xem sản phẩm theo nhóm" class="home-product-tabs">
        <div v-if="visibleProducts.length" class="home-sage-product-grid">
          <div v-for="(product, index) in visibleProducts" :key="product._id || product.id" class="reveal" :style="{ '--i': index % 4 }"><ProductCard :product="product" /></div>
        </div>
        <SageEmptyState v-else heading-tag="h3" :title="view === 'discount' ? 'Chưa có sản phẩm giảm giá' : 'Chưa có sản phẩm trong nhóm này'" description="Bạn có thể xem nhóm khác hoặc mở toàn bộ sản phẩm." />
      </SageTabs>
    </div>
  </section>
</template>
