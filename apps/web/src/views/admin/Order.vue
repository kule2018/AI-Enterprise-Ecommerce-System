<template>
  <BaseTablePage
    title="订单管理"
    :query="query"
    :total="total"
    :advanced="true"
    @search="onSearch"
  >
    <template #query="{ query, advanced }">
      <el-form-item label="订单号">
        <el-input v-model="query.keyword" placeholder="订单号" clearable style="width: 180px" />
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="query.status" placeholder="全部" clearable style="width: 150px">
          <el-option v-for="(t, v) in STATUS_TEXT" :key="v" :label="t" :value="v" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="advanced" label="商品">
        <el-input v-model="query.itemKeyword" placeholder="商品名" clearable style="width: 160px" />
      </el-form-item>
    </template>

    <template #table>
      <el-table :data="list" v-loading="loading">
        <el-table-column label="订单号" prop="orderNo" min-width="180" />
        <el-table-column label="商品" min-width="240">
          <template #default="{ row }">
            <div v-for="i in row.items" :key="i.id" style="font-size: 13px">
              {{ i.productName }} × {{ i.quantity }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="金额" width="110">
          <template #default="{ row }">
            <span class="price">¥{{ row.payAmount.toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="statusType(row.status)">
              {{ STATUS_TEXT[row.status] ?? row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="下单时间" width="170">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="200">
          <template #default="{ row }">
            <el-button link type="primary" @click="viewDetail(row)">详情</el-button>
            <el-button
              v-if="row.status === 'PAID'"
              link
              type="primary"
              @click="ship(row)"
            >
              发货
            </el-button>
            <el-button
              v-if="row.status === 'PENDING_PAYMENT'"
              link
              type="danger"
              @click="cancel(row)"
            >
              取消
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </BaseTablePage>

  <el-drawer v-model="detailVisible" title="订单详情" size="560px">
    <el-descriptions v-if="detail" :column="2" border size="small">
      <el-descriptions-item label="订单号">{{ detail.orderNo }}</el-descriptions-item>
      <el-descriptions-item label="状态">
        {{ STATUS_TEXT[detail.status] ?? detail.status }}
      </el-descriptions-item>
      <el-descriptions-item label="收货人">
        {{ detail.receiver?.name || '-' }}
      </el-descriptions-item>
      <el-descriptions-item label="电话">
        {{ detail.receiver?.phone || '-' }}
      </el-descriptions-item>
      <el-descriptions-item label="地址" :span="2">
        {{ detail.receiver?.address || '-' }}
      </el-descriptions-item>
      <el-descriptions-item label="商品总额">
        ¥{{ detail.totalAmount.toFixed(2) }}
      </el-descriptions-item>
      <el-descriptions-item label="实付金额">
        ¥{{ detail.payAmount.toFixed(2) }}
      </el-descriptions-item>
    </el-descriptions>

    <el-table v-if="detail" :data="detail.items" size="small" style="margin-top: 14px">
      <el-table-column prop="productName" label="商品" />
      <el-table-column prop="quantity" label="数量" width="60" />
      <el-table-column label="小计" width="90">
        <template #default="{ row }">¥{{ row.subtotal.toFixed(2) }}</template>
      </el-table-column>
    </el-table>

    <el-timeline v-if="logs.length" style="margin-top: 16px">
      <el-timeline-item
        v-for="log in logs"
        :key="log.id"
        :timestamp="formatTime(log.createdAt)"
      >
        {{ STATUS_TEXT[log.toStatus] ?? log.toStatus }}
        <span style="color: #9ca3af; font-size: 12px"> · {{ log.reason || '-' }}</span>
      </el-timeline-item>
    </el-timeline>
  </el-drawer>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { orderApi, fulfillmentApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const detail = ref<any>(null);
const logs = ref<any[]>([]);
const detailVisible = ref(false);
const query = ref<Record<string, any>>({
  keyword: '',
  status: '',
  itemKeyword: '',
});

const STATUS_TEXT: Record<string, string> = {
  PENDING_PAYMENT: '待支付',
  PAID: '已支付',
  PENDING_FULFILLMENT: '待发货',
  FULFILLED: '已出库',
  SHIPPED: '已发货',
  RECEIVED: '已收货',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  CLOSED: '已关闭',
  REFUNDING: '退款中',
  REFUNDED: '已退款',
};

const statusType = (s: string) => {
  if (['COMPLETED', 'RECEIVED'].includes(s)) return 'success';
  if (['CANCELLED', 'CLOSED', 'REFUNDED'].includes(s)) return 'info';
  if (['PENDING_PAYMENT', 'REFUNDING'].includes(s)) return 'warning';
  return 'primary';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await orderApi.list({
      keyword: q.keyword || undefined,
      status: q.status || undefined,
      all: '1',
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

const viewDetail = async (row: any) => {
  detail.value = await orderApi.detail(row.id);
  logs.value = (await orderApi.logs(row.id)) ?? [];
  detailVisible.value = true;
};

const ship = async (row: any) => {
  await fulfillmentApi.ship(row.id, {});
  ElMessage.success('已发货');
  onSearch({ ...query.value }, 1, 20);
};

const cancel = async (row: any) => {
  await ElMessageBox.confirm('确定取消该订单？', '提示', { type: 'warning' });
  await orderApi.cancel(row.id, '运营取消');
  ElMessage.success('已取消');
  onSearch({ ...query.value }, 1, 20);
};
</script>
