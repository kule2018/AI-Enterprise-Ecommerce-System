<template>
  <div v-loading="loading">
    <el-card v-if="detail" shadow="never" style="border: none">
      <el-row :gutter="24">
        <el-col :span="9">
          <el-image
            :src="detail.images?.[0] || placeholder"
            fit="cover"
            style="width: 100%; height: 380px; border-radius: 8px"
          />
        </el-col>
        <el-col :span="15">
          <h2 style="margin: 0 0 6px; font-size: 21px">{{ detail.title }}</h2>
          <div style="color: #6b7280; font-size: 13px">{{ detail.subTitle }}</div>

          <div
            style="
              background: #fff7f6;
              padding: 16px;
              border-radius: 8px;
              margin: 16px 0;
            "
          >
            <div class="price" style="font-size: 28px">
              <span class="price-symbol">¥</span>{{ detail.minPrice.toFixed(2) }}
              <span
                v-if="detail.marketPrice > detail.minPrice"
                style="
                  color: #9ca3af;
                  font-weight: 400;
                  font-size: 14px;
                  text-decoration: line-through;
                  margin-left: 10px;
                "
              >
                ¥{{ detail.marketPrice.toFixed(2) }}
              </span>
            </div>
            <div style="font-size: 12px; color: #9ca3af; margin-top: 6px">
              已售 {{ detail.sales }} · 商品编号 {{ detail.id }}
            </div>
          </div>

          <el-descriptions :column="2" border size="small" style="margin-bottom: 16px">
            <el-descriptions-item label="品牌">{{ detail.brandName || '-' }}</el-descriptions-item>
            <el-descriptions-item label="类目">{{ detail.categoryName || '-' }}</el-descriptions-item>
            <el-descriptions-item
              v-for="(val, key) in detail.attributes"
              :key="key"
              :label="key"
            >
              {{ val }}
            </el-descriptions-item>
          </el-descriptions>

          <div v-if="skus.length > 1" style="margin-bottom: 14px">
            <div style="font-size: 13px; color: #6b7280; margin-bottom: 6px">
              选择规格
            </div>
            <el-radio-group v-model="selectedSkuId">
              <el-radio
                v-for="s in skus"
                :key="s.id"
                :value="s.id"
                :disabled="s.stock <= 0"
              >
                {{ s.name }} ¥{{ s.price.toFixed(2) }}
              </el-radio>
            </el-radio-group>
          </div>

          <el-form label-width="60px" style="max-width: 420px">
            <el-form-item label="数量">
              <el-input-number
                v-model="quantity"
                :min="1"
                :max="currentSku?.stock || 1"
              />
            </el-form-item>
          </el-form>

          <div style="display: flex; gap: 12px">
            <el-button
              type="primary"
              size="large"
              :disabled="!currentSku || currentSku.stock <= 0"
              @click="addToCart"
            >
              加入购物车
            </el-button>
            <el-button
              size="large"
              :disabled="!currentSku || currentSku.stock <= 0"
              @click="buyNow"
            >
              立即购买
            </el-button>
            <el-button size="large" :loading="favLoading" @click="toggleFavorite">
              <el-icon><Star /></el-icon>
              {{ favorited ? '已收藏' : '收藏' }}
            </el-button>
            <el-button size="large" @click="$router.push('/ai')">
              <el-icon><ChatDotRound /></el-icon>
              AI 导购
            </el-button>
          </div>

          <div style="margin-top: 18px; font-size: 13px; line-height: 1.9; color: #374151">
            <div style="font-weight: 600; margin-bottom: 6px">商品详情</div>
            {{ detail.description }}
          </div>
        </el-col>
      </el-row>
    </el-card>

    <el-card v-if="detail" shadow="never" style="border: none; margin-top: 14px">
      <ProductReviews :spu-id="String(route.params.id)" />
    </el-card>

    <el-card v-if="detail" shadow="never" style="border: none; margin-top: 14px">
      <RecommendPanel :spu-id="String(route.params.id)" title="相关推荐" />
    </el-card>

    <el-card shadow="never" style="border: none; margin-top: 14px">
      <RecommendPanel title="猜你喜欢" />
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  browsingHistoryApi,
  catalogApi,
  cartApi,
  favoriteApi,
} from '@/api';
import ProductReviews from '@/components/shop/ProductReviews.vue';
import RecommendPanel from '@/components/shop/RecommendPanel.vue';
import { useCartStore } from '@/stores/cart';
import { useUserStore } from '@/stores/user';

const route = useRoute();
const router = useRouter();
const cartStore = useCartStore();
const userStore = useUserStore();

const detail = ref<any>(null);
const skus = computed(() => detail.value?.skus ?? []);
const selectedSkuId = ref('');
const quantity = ref(1);
const loading = ref(false);
const favorited = ref(false);
const favLoading = ref(false);

const currentSku = computed(
  () => skus.value.find((s: any) => s.id === selectedSkuId.value) ?? skus.value[0],
);

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#f3f4f6"/><text x="300" y="310" font-size="28" fill="#9ca3af" text-anchor="middle">暂无图片</text></svg>`,
  );

onMounted(async () => {
  loading.value = true;
  try {
    detail.value = await catalogApi.detail(route.params.id as string);
    selectedSkuId.value = detail.value?.skus?.[0]?.id ?? '';
  } finally {
    loading.value = false;
  }
  await loadFavoriteState();
  await recordHistory();
});

/** 收藏状态 */
const loadFavoriteState = async () => {
  if (!userStore.isLoggedIn) return;
  try {
    const data = await favoriteApi.list({ pageSize: 100 });
    favorited.value = (data.list ?? []).some(
      (f: any) => f.spuId === route.params.id,
    );
  } catch {
    /* 忽略 */
  }
};

const toggleFavorite = async () => {
  if (!requireLogin()) return;
  favLoading.value = true;
  try {
    if (favorited.value) {
      await favoriteApi.remove(route.params.id as string);
      favorited.value = false;
      ElMessage.success('已取消收藏');
    } else {
      await favoriteApi.add({
        spuId: route.params.id as string,
        skuId: selectedSkuId.value || undefined,
      });
      favorited.value = true;
      ElMessage.success('收藏成功');
    }
  } finally {
    favLoading.value = false;
  }
};

/** 浏览足迹（写入失败不影响页面） */
const recordHistory = async () => {
  if (!userStore.isLoggedIn) return;
  try {
    await browsingHistoryApi.record({
      spuId: route.params.id as string,
      source: 'DETAIL',
    });
  } catch {
    /* 忽略 */
  }
};

const requireLogin = () => {
  if (!userStore.isLoggedIn) {
    ElMessage.warning('请先登录');
    router.push('/login');
    return false;
  }
  return true;
};

const addToCart = async () => {
  if (!requireLogin()) return;
  if (!currentSku.value) return;
  await cartStore.add(currentSku.value.id, quantity.value);
  ElMessage.success('已加入购物车');
};

const buyNow = async () => {
  if (!requireLogin()) return;
  if (!currentSku.value) return;
  await cartApi.add({
    skuId: currentSku.value.id,
    quantity: quantity.value,
    selected: true,
  });
  await cartStore.load();
  router.push('/checkout');
};
</script>
