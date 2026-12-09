<template>
  <BaseTablePage
    title="审计日志"
    :query="query"
    :total="total"
    :advanced="true"
    @search="onSearch"
  >
    <template #query="{ query, advanced }">
      <el-form-item label="模块">
        <el-select v-model="query.module" placeholder="全部" clearable style="width: 150px">
          <el-option label="AI 提案" value="ai" />
          <el-option label="交易" value="trade" />
          <el-option label="权限" value="iam" />
        </el-select>
      </el-form-item>
      <el-form-item label="操作">
        <el-input v-model="query.action" placeholder="操作标识" clearable style="width: 170px" />
      </el-form-item>
      <el-form-item v-if="advanced" label="Trace">
        <el-input v-model="query.traceId" placeholder="trace id" clearable style="width: 200px" />
      </el-form-item>
    </template>

    <template #table>
      <el-table :data="list" v-loading="loading">
        <el-table-column prop="module" label="模块" width="100" />
        <el-table-column prop="action" label="操作" min-width="180" />
        <el-table-column prop="message" label="描述" min-width="220" />
        <el-table-column label="结果" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="row.result === 'SUCCESS' ? 'success' : 'danger'">
              {{ row.result === 'SUCCESS' ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="traceId" label="Trace" min-width="200" />
        <el-table-column label="时间" width="170">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="详情" width="90">
          <template #default="{ row }">
            <el-button link type="primary" @click="viewDetail(row)">查看</el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </BaseTablePage>

  <el-drawer v-model="detailVisible" title="审计详情" size="520px">
    <el-descriptions :column="1" border size="small">
      <el-descriptions-item label="模块">{{ detail?.module }}</el-descriptions-item>
      <el-descriptions-item label="操作">{{ detail?.action }}</el-descriptions-item>
      <el-descriptions-item label="目标">
        {{ detail?.targetType }} / {{ detail?.targetId }}
      </el-descriptions-item>
      <el-descriptions-item label="操作人">{{ detail?.userId || '-' }}</el-descriptions-item>
      <el-descriptions-item label="Trace">{{ detail?.traceId }}</el-descriptions-item>
      <el-descriptions-item label="详情">
        <pre style="font-size: 12px; margin: 0; white-space: pre-wrap">{{
          detail?.detail || '-'
        }}</pre>
      </el-descriptions-item>
    </el-descriptions>
  </el-drawer>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { auditApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const detail = ref<any>(null);
const detailVisible = ref(false);
const query = ref<Record<string, any>>({
  module: '',
  action: '',
  traceId: '',
});

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await auditApi.list({
      module: q.module || undefined,
      action: q.action || undefined,
      traceId: q.traceId || undefined,
      page,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(() => onSearch({ ...query.value }, 1, 20));

const viewDetail = (row: any) => {
  detail.value = row;
  detailVisible.value = true;
};
</script>
