<template>
  <div>
    <el-card shadow="never" style="margin-bottom: 16px; border: none">
      <div
        style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: linear-gradient(90deg, #eff6ff, #f5f3ff);
          padding: 22px 26px;
          border-radius: 8px;
        "
      >
        <div>
          <div style="font-size: 20px; font-weight: 700">
            AI 智能导购 · 对话即交易
          </div>
          <div style="color: #6b7280; margin-top: 8px; font-size: 13px">
            用一句话描述需求，AI 自动完成搜索、比价、加购与下单提案
          </div>
        </div>
        <el-button type="primary" size="large" @click="$router.push('/ai')">
          开始对话
        </el-button>
      </div>
    </el-card>

    <el-row :gutter="12" style="margin-bottom: 16px">
      <el-col :span="6" v-for="c in categories" :key="c.id">
        <el-card
          shadow="hover"
          style="text-align: center; border: none"
          @click="goCategory(c.id)"
        >
          <div style="font-size: 14px; font-weight: 600">{{ c.name }}</div>
          <div style="font-size: 12px; color: #9ca3af; margin-top: 4px">
            L{{ c.level }}
          </div>
        </el-card>
      </el-col>
    </el-row>

    <div class="toolbar">
      <h3 class="page-title">热销商品</h3>
      <div class="toolbar-spacer"></div>
      <el-radio-group v-model="sortBy" size="small" @change="load">
        <el-radio-button value="sales">销量</el-radio-button>
        <el-radio-button value="price_asc">价格升序</el-radio-button>
        <el-radio-button value="price_desc">价格降序</el-radio-button>
        <el-radio-button value="newest">最新</el-radio-button>
      </el-radio-group>
    </div>

    <el-row :gutter="12">
      <el-col :span="6" v-for="p in products" :key="p.id">
        <el-card shadow="hover" class="product-card" :body-style="{ padding: '0' }">
          <div @click="goProduct(p.id)">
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
                <span
                  v-if="p.marketPrice > p.minPrice"
                  style="
                    color: #9ca3af;
                    font-weight: 400;
                    font-size: 12px;
                    text-decoration: line-through;
                    margin-left: 6px;
                  "
                >
                  ¥{{ p.marketPrice.toFixed(2) }}
                </span>
              </div>
              <div style="font-size: 12px; color: #9ca3af; margin-top: 4px">
                已售 {{ p.sales }}
              </div>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-empty v-if="!loading && !products.length" description="暂无商品" />
    <div v-loading="loading" style="height: 200px" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { catalogApi } from '@/api';

const router = useRouter();
const products = ref<any[]>([]);
const categories = ref<any[]>([]);
const sortBy = ref('sales');
const loading = ref(false);

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#f3f4f6"/><text x="300" y="310" font-size="28" fill="#9ca3af" text-anchor="middle">暂无图片</text></svg>`,
  );

const load = async () => {
  loading.value = true;
  try {
    const data = await catalogApi.spus({ pageSize: 8, sortBy: sortBy.value });
    products.value = data.list ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(async () => {
  try {
    categories.value = (await catalogApi.categories()) ?? [];
  } catch {
    /* 忽略 */
  }
  await load();
});

const goProduct = (id: string) => router.push(`/product/${id}`);
const goCategory = (id: string) =>
  router.push({ path: '/search', query: { categoryId: id } });
</script>
