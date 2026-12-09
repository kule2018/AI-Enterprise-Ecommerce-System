<template>
  <BaseTablePage
    title="退款审核"
    :query="query"
    :total="total"
    @search="onSearch"
  >
    <template #query="{ query }">
      <el-form-item label="状态">
        <el-select v-model="query.status" placeholder="全部" clearable style="width: 150px">
          <el-option label="待审核" value="APPLIED" />
          <el-option label="已通过" value="APPROVED" />
          <el-option label="成功" value="SUCCESS" />
          <el-option label="已拒绝" value="REJECTED" />
        </el-select>
      </el-form-item>
    </template>

    <template #table>
      <el-table :data="list" v-loading="loading">
        <el-table-column prop="refundNo" label="退款单号" min-width="180" />
        <el-table-column prop="orderId" label="订单 id" min-width="200" />
        <el-table-column label="金额" width="120">
          <template #default="{ row }">
            <span class="price">¥{{ (Number(row.amount) / 100).toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag size="small" :type="statusType(row.status)">
              {{ STATUS_TEXT[row.status] ?? row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="reason" label="原因" min-width="150" />
        <el-table-column label="申请时间" width="170">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="140">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'APPLIED'"
              link
              type="primary"
              @click="audit(row, true)"
            >
              同意退款
            </el-button>
            <el-button
              v-if="row.status === 'APPLIED'"
              link
              type="danger"
              @click="audit(row, false)"
            >
              拒绝
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </BaseTablePage>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { refundApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const query = ref<Record<string, any>>({ status: '' });

const STATUS_TEXT: Record<string, string> = {
  APPLIED: '待审核',
  APPROVED: '已通过',
  PROCESSING: '处理中',
  SUCCESS: '退款成功',
  REJECTED: '已拒绝',
  FAILED: '退款失败',
};

const statusType = (s: string) => {
  if (s === 'SUCCESS') return 'success';
  if (['REJECTED', 'FAILED'].includes(s)) return 'info';
  return 'warning';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await refundApi.list({
      status: q.status || undefined,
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

const audit = async (row: any, approved: boolean) => {
  const remark = await ElMessageBox.prompt('请输入审核备注', '退款审核', {
    inputValue: approved ? '同意退款' : '不符合退款条件',
  }).then((r: any) => r.value);
  await refundApi.audit(row.id, { approved, remark });
  ElMessage.success('已处理');
  onSearch({ ...query.value }, 1, 20);
};
</script>
