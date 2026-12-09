<template>
  <div>
    <el-card shadow="never" style="border: none; margin-bottom: 14px">
      <div style="display: flex; gap: 12px; align-items: center">
        <el-input
          v-model="keyword"
          placeholder="输入关键词，支持自然语言语义搜索"
          clearable
          style="max-width: 460px"
          @keyup.enter="load"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <el-select
          v-model="categoryId"
          placeholder="全部类目"
          clearable
          style="width: 160px"
          @change="load"
        >
          <el-option
            v-for="c in categories"
            :key="c.id"
            :label="c.name"
            :value="c.id"
          />
        </el-select>
        <el-select
          v-model="brandId"
          placeholder="全部品牌"
          clearable
          style="width: 150px"
          @change="load"
        >
          <el-option v-for="b in brands" :key="b.id" :label="b.name" :value="b.id" />
        </el-select>
        <el-button type="primary" @click="load">搜索</el-button>
        <el-tag v-if="strategy" type="info" effect="plain">
          检索策略：{{ strategyLabel }}
        </el-tag>
      </div>
    </el-card>

    <div v-loading="loading">
      <el-row :gutter="12">
        <el-col :span="6" v-for="p in products" :key="p.id">
          <el-card shadow="hover" class="product-card" :body-style="{ padding: '0' }">
            <div @click="$router.push(`/product/${p.id}`)">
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
                  <span class="price-symbol">¥</span>{{ p.minPrice.toFixed(2) }}
                </div>
                <div
                  v-if="p.score !== undefined"
                  style="font-size: 11px; color: #9ca3af; margin-top: 4px"
                >
                  相关度 {{ p.score }}
                </div>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>

      <el-empty v-if="!loading && !products.length" description="未找到相关商品" />

      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="total, prev, pager, next"
          @current-change="load"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { catalogApi } from '@/api';

const route = useRoute();
const keyword = ref((route.query.keyword as string) ?? '');
const categoryId = ref((route.query.categoryId as string) ?? '');
const brandId = ref('');
const products = ref<any[]>([]);
const categories = ref<any[]>([]);
const brands = ref<any[]>([]);
const page = ref(1);
const pageSize = 12;
const total = ref(0);
const strategy = ref('');
const loading = ref(false);

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#f3f4f6"/><text x="300" y="310" font-size="28" fill="#9ca3af" text-anchor="middle">暂无图片</text></svg>`,
  );

const strategyLabel = computed(
  () =>
    ({ KEYWORD: '关键词', SEMANTIC: '语义', HYBRID: '混合' })[strategy.value] ??
    strategy.value,
);

const load = async () => {
  loading.value = true;
  try {
    const data = await catalogApi.search({
      keyword: keyword.value,
      categoryId: categoryId.value || undefined,
      brandId: brandId.value || undefined,
      page: page.value,
      pageSize,
    });
    products.value = data.list ?? [];
    total.value = data.total ?? 0;
    strategy.value = data.strategy ?? '';
  } finally {
    loading.value = false;
  }
};

onMounted(async () => {
  try {
    categories.value = (await catalogApi.categories()) ?? [];
    brands.value = (await catalogApi.brands()) ?? [];
  } catch {
    /* 忽略 */
  }
  await load();
});
</script>
