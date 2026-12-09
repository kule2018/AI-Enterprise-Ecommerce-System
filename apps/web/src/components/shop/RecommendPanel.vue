<template>
  <div>
    <div class="toolbar">
      <h3 class="page-title">{{ title }}</h3>
      <div class="toolbar-spacer"></div>
      <el-button link type="primary" @click="load">换一批</el-button>
    </div>

    <el-row :gutter="12" v-loading="loading">
      <el-col :span="6" v-for="p in products" :key="p.spuId">
        <el-card shadow="hover" class="product-card" :body-style="{ padding: '0' }">
          <div @click="goProduct(p.spuId)">
            <img class="product-image" :src="p.images?.[0] || placeholder" />
            <div style="padding: 12px">
              <div
                style="
                  font-size: 13px;
                  height: 40px;
                  overflow: hidden;
                  line-height: 20px;
                "
              >
                {{ p.title }}
              </div>
              <div style="margin-top: 8px" class="price">
                <span class="price-symbol">¥</span>{{ Number(p.minPrice ?? 0).toFixed(2) }}
              </div>
              <div style="font-size: 12px; color: #9ca3af; margin-top: 4px">
                已售 {{ p.sales ?? 0 }} · 评分
                {{ Number(p.rating ?? 0).toFixed(1) }}
              </div>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-empty
      v-if="!loading && !products.length"
      description="暂无推荐商品"
      :image-size="70"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { recommendationApi } from '@/api';

const props = withDefaults(
  defineProps<{
    /** 传入商品 id 时给出相关推荐，否则给出猜你喜欢 */
    spuId?: string;
    title?: string;
    limit?: number;
  }>(),
  {
    spuId: '',
    title: '猜你喜欢',
    limit: 8,
  },
);

const router = useRouter();
const products = ref<any[]>([]);
const loading = ref(false);

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#f3f4f6"/><text x="300" y="310" font-size="28" fill="#9ca3af" text-anchor="middle">暂无图片</text></svg>`,
  );

const load = async () => {
  loading.value = true;
  try {
    const rows = props.spuId
      ? await recommendationApi.related(props.spuId, props.limit)
      : await recommendationApi.guess(props.limit);
    products.value = rows ?? [];
  } catch {
    products.value = [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

watch(
  () => props.spuId,
  () => load(),
);

const goProduct = (spuId: string) => router.push(`/product/${spuId}`);
</script>
