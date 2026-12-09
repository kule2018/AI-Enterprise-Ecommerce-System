<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">我的收藏</h3>
      <div class="toolbar-spacer"></div>
      <el-radio-group v-model="groupName" size="small" @change="onGroupChange">
        <el-radio-button value="">全部</el-radio-button>
        <el-radio-button
          v-for="g in groups"
          :key="g.groupName"
          :value="g.groupName"
        >
          {{ g.groupName }}({{ g.count }})
        </el-radio-button>
      </el-radio-group>
    </div>

    <el-table :data="list" v-loading="loading">
      <el-table-column label="商品" min-width="300">
        <template #default="{ row }">
          <div style="display: flex; gap: 10px; align-items: center">
            <el-image
              :src="row.image || placeholder"
              fit="cover"
              style="width: 48px; height: 48px; border-radius: 6px"
            />
            <div>
              <div
                style="font-size: 13px; cursor: pointer"
                @click="goProduct(row.spuId)"
              >
                {{ row.productName }}
              </div>
              <div style="font-size: 12px; color: #9ca3af">
                {{ row.skuName || '-' }}
              </div>
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="价格" width="110">
        <template #default="{ row }">
          <span class="price">¥{{ Number(row.price ?? 0).toFixed(2) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="分组" width="120">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">{{ row.groupName }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="降价提醒" width="100">
        <template #default="{ row }">
          <el-tag v-if="row.notifyPriceDrop" size="small" type="warning">
            已开启
          </el-tag>
          <span v-else style="color: #9ca3af">-</span>
        </template>
      </el-table-column>
      <el-table-column label="收藏时间" width="170">
        <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="130">
        <template #default="{ row }">
          <el-button link type="primary" @click="goProduct(row.spuId)">
            查看
          </el-button>
          <el-button link type="danger" @click="remove(row)">取消收藏</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !list.length" description="还没有收藏任何商品" />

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
import { favoriteApi } from '@/api';

const router = useRouter();
const list = ref<any[]>([]);
const groups = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(false);
const groupName = ref('');

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#f3f4f6"/></svg>`,
  );

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    const data = await favoriteApi.list({
      groupName: groupName.value || undefined,
      page: page.value,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

const loadGroups = async () => {
  try {
    groups.value = (await favoriteApi.groups()) ?? [];
  } catch {
    /* 忽略 */
  }
};

onMounted(async () => {
  await loadGroups();
  await load();
});

const onGroupChange = () => {
  page.value = 1;
  load();
};

const remove = async (row: any) => {
  await ElMessageBox.confirm('确定取消该收藏？', '提示', { type: 'warning' });
  await favoriteApi.remove(row.spuId);
  ElMessage.success('已取消收藏');
  load();
  loadGroups();
};

const goProduct = (spuId: string) => router.push(`/product/${spuId}`);
</script>
