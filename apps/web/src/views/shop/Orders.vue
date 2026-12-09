<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">我的订单</h3>
      <div class="toolbar-spacer"></div>
      <el-select v-model="status" placeholder="全部状态" clearable style="width: 160px" @change="load">
        <el-option label="待支付" value="PENDING_PAYMENT" />
        <el-option label="已支付" value="PAID" />
        <el-option label="待发货" value="PENDING_FULFILLMENT" />
        <el-option label="已发货" value="SHIPPED" />
        <el-option label="已完成" value="COMPLETED" />
        <el-option label="已取消" value="CANCELLED" />
        <el-option label="已关闭" value="CLOSED" />
        <el-option label="已退款" value="REFUNDED" />
      </el-select>
    </div>

    <el-table :data="orders" v-loading="loading">
      <el-table-column label="订单号" prop="orderNo" min-width="180" />
      <el-table-column label="商品" min-width="260">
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
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag size="small" :type="statusType(row.status)">
            {{ statusText(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="下单时间" width="170">
        <template #default="{ row }">
          {{ formatTime(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150">
        <template #default="{ row }">
          <el-button link type="primary" @click="$router.push(`/orders/${row.id}`)">
            详情
          </el-button>
          <el-button
            v-if="row.status === 'PENDING_PAYMENT'"
            link
            type="danger"
            @click="cancel(row.id)"
          >
            取消
          </el-button>
          <el-button
            v-if="row.status === 'SHIPPED'"
            link
            type="primary"
            @click="receive(row.id)"
          >
            确认收货
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !orders.length" description="暂无订单" />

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
import { ElMessage, ElMessageBox } from 'element-plus';
import { orderApi } from '@/api';

const orders = ref<any[]>([]);
const status = ref('');
const page = ref(1);
const pageSize = 10;
const total = ref(0);
const loading = ref(false);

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

const statusText = (s: string) => STATUS_TEXT[s] ?? s;
const statusType = (s: string) => {
  if (['COMPLETED', 'RECEIVED'].includes(s)) return 'success';
  if (['CANCELLED', 'CLOSED', 'REFUNDED'].includes(s)) return 'info';
  if (['PENDING_PAYMENT', 'REFUNDING'].includes(s)) return 'warning';
  return 'primary';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    const data = await orderApi.list({
      status: status.value || undefined,
      page: page.value,
      pageSize,
    });
    orders.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const cancel = async (id: string) => {
  await ElMessageBox.confirm('确定取消该订单？', '提示', { type: 'warning' });
  await orderApi.cancel(id, '用户取消');
  ElMessage.success('订单已取消');
  load();
};

const receive = async (id: string) => {
  await orderApi.receive(id);
  ElMessage.success('已确认收货');
  load();
};
</script>
