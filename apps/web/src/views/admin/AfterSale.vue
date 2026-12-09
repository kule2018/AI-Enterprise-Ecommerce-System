<template>
  <BaseTablePage
    title="售后管理"
    :query="query"
    :total="total"
    @search="onSearch"
  >
    <template #query="{ query }">
      <el-form-item label="状态">
        <el-select v-model="query.status" placeholder="全部" clearable style="width: 150px">
          <el-option label="待审核" value="APPLIED" />
          <el-option label="已通过" value="APPROVED" />
          <el-option label="处理中" value="PROCESSING" />
          <el-option label="已拒绝" value="REJECTED" />
        </el-select>
      </el-form-item>
    </template>

    <template #table>
      <el-table :data="list" v-loading="loading">
        <el-table-column prop="afterSaleNo" label="售后单号" min-width="180" />
        <el-table-column prop="orderId" label="订单 id" min-width="200" />
        <el-table-column label="类型" width="120">
          <template #default="{ row }">{{ TYPE_TEXT[row.type] ?? row.type }}</template>
        </el-table-column>
        <el-table-column label="数量" width="80" prop="quantity" />
        <el-table-column label="退款金额" width="120">
          <template #default="{ row }">
            <span class="price">¥{{ row.refundAmount.toFixed(2) }}</span>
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
        <el-table-column label="操作" width="140">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'APPLIED'"
              link
              type="primary"
              @click="audit(row, true)"
            >
              通过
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
import { afterSaleApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const query = ref<Record<string, any>>({ status: '' });

const TYPE_TEXT: Record<string, string> = {
  REFUND_ONLY: '仅退款',
  RETURN_REFUND: '退货退款',
  EXCHANGE: '换货',
};
const STATUS_TEXT: Record<string, string> = {
  APPLIED: '待审核',
  APPROVED: '已通过',
  PROCESSING: '处理中',
  REJECTED: '已拒绝',
};

const statusType = (s: string) => {
  if (s === 'APPROVED' || s === 'PROCESSING') return 'success';
  if (s === 'REJECTED') return 'info';
  return 'warning';
};

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await afterSaleApi.list({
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
  const remark = await ElMessageBox.prompt('请输入审核备注', '审核', {
    inputValue: approved ? '同意' : '拒绝',
  }).then((r: any) => r.value);
  await afterSaleApi.audit(row.id, { approved, remark });
  ElMessage.success('已处理');
  onSearch({ ...query.value }, 1, 20);
};
</script>
