<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">浏览足迹</h3>
      <div class="toolbar-spacer"></div>
      <el-button type="danger" plain @click="clear">清空足迹</el-button>
    </div>

    <el-table :data="list" v-loading="loading">
      <el-table-column label="商品" min-width="320">
        <template #default="{ row }">
          <div style="display: flex; gap: 10px; align-items: center">
            <el-image
              :src="row.image || placeholder"
              fit="cover"
              style="width: 48px; height: 48px; border-radius: 6px"
            />
            <div
              style="font-size: 13px; cursor: pointer"
              @click="goProduct(row.spuId)"
            >
              {{ row.productName }}
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="价格" width="110">
        <template #default="{ row }">
          <span class="price">¥{{ Number(row.price ?? 0).toFixed(2) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="来源" width="120">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">
            {{ SOURCE_TEXT[row.source] ?? row.source }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="浏览时间" width="180">
        <template #default="{ row }">{{ formatTime(row.visitedAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button link type="primary" @click="goProduct(row.spuId)">
            查看
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !list.length" description="暂无浏览足迹" />

    <div class="pagination-bar">
      <el-pagination
        v-model:current-page="page"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="load"
      />
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { browsingHistoryApi } from '@/api';

const router = useRouter();
const list = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;
const loading = ref(false);

const SOURCE_TEXT: Record<string, string> = {
  DETAIL: '商品详情',
  SEARCH: '搜索结果',
  RECOMMEND: '推荐位',
  CART: '购物车',
};

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#f3f4f6"/></svg>`,
  );

const formatTime = (t: number | string) => {
  if (!t) return '-';
  const date = typeof t === 'number' ? new Date(t) : new Date(t);
  return date.toLocaleString('zh-CN', { hour12: false });
};

const load = async () => {
  loading.value = true;
  try {
    const data = await browsingHistoryApi.list({
      page: page.value,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const clear = async () => {
  await ElMessageBox.confirm('确定清空全部浏览足迹？', '提示', { type: 'warning' });
  await browsingHistoryApi.clear();
  ElMessage.success('已清空');
  page.value = 1;
  load();
};

const goProduct = (spuId: string) => router.push(`/product/${spuId}`);
</script>
