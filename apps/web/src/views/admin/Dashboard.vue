<template>
  <div v-loading="loading">
    <el-row :gutter="12" style="margin-bottom: 12px">
      <el-col :span="6" v-for="m in metrics" :key="m.key">
        <el-card shadow="never" class="stat-card">
          <div class="stat-label">{{ m.label }}</div>
          <div class="stat-value" :style="{ color: m.color }">
            {{ m.prefix }}{{ m.value }}{{ m.suffix }}
          </div>
          <div style="font-size: 12px; color: #9ca3af; margin-top: 4px">
            {{ m.hint }}
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="12">
      <el-col :span="14">
        <el-card shadow="never">
          <template #header>
            <div class="toolbar" style="margin: 0">
              <span style="font-weight: 600">近 {{ days }} 天交易趋势</span>
              <div class="toolbar-spacer"></div>
              <el-radio-group v-model="days" size="small" @change="load">
                <el-radio-button :value="7">7 天</el-radio-button>
                <el-radio-button :value="15">15 天</el-radio-button>
                <el-radio-button :value="30">30 天</el-radio-button>
              </el-radio-group>
            </div>
          </template>
          <el-table :data="daily">
            <el-table-column prop="date" label="日期" width="130" />
            <el-table-column label="订单量" width="110">
              <template #default="{ row }">{{ row.orders }}</template>
            </el-table-column>
            <el-table-column label="GMV（元）">
              <template #default="{ row }">
                <span class="price">¥{{ row.gmv.toFixed(2) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="趋势" min-width="200">
              <template #default="{ row }">
                <el-progress
                  :percentage="Math.min(100, Math.round((row.gmv / maxGmv) * 100))"
                  :show-text="false"
                  :stroke-width="8"
                />
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>

      <el-col :span="10">
        <el-card shadow="never">
          <template #header>
            <span style="font-weight: 600">订单状态分布</span>
          </template>
          <div style="display: flex; flex-wrap: wrap; gap: 10px">
            <div
              v-for="s in byStatus.filter((x) => x.count > 0)"
              :key="s.status"
              style="
                flex: 1 1 45%;
                background: #f9fafb;
                border-radius: 8px;
                padding: 12px;
              "
            >
              <div style="font-size: 12px; color: #6b7280">
                {{ statusText(s.status) }}
              </div>
              <div style="font-size: 20px; font-weight: 700; margin-top: 4px">
                {{ s.count }}
              </div>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { dashboardApi } from '@/api';

const loading = ref(false);
const days = ref(7);
const overview = ref<any>({});

const metrics = computed(() => {
  const m = overview.value.metrics ?? {};
  return [
    {
      key: 'orderCount',
      label: '订单量',
      value: m.orderCount ?? 0,
      suffix: ' 单',
      hint: `已支付 ${m.paidOrderCount ?? 0} 单`,
      color: '#2563eb',
    },
    {
      key: 'gmv',
      label: 'GMV',
      value: (m.gmv ?? 0).toFixed(2),
      prefix: '¥',
      hint: `客单价 ¥${m.avgOrderValue ?? 0}`,
      color: '#059669',
    },
    {
      key: 'payConversionRate',
      label: '支付转化率',
      value: m.payConversionRate ?? 0,
      suffix: '%',
      hint: `成功支付 ${m.successfulPayments ?? 0} 笔`,
      color: '#7c3aed',
    },
    {
      key: 'refundRate',
      label: '退款率',
      value: m.refundRate ?? 0,
      suffix: '%',
      hint: `退款 ¥${m.refundAmount ?? 0}`,
      color: '#e11d48',
    },
  ];
});

const daily = computed(() => overview.value.daily ?? []);
const byStatus = computed(() => overview.value.byStatus ?? []);
const maxGmv = computed(() =>
  Math.max(1, ...daily.value.map((d: any) => d.gmv)),
);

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

const load = async () => {
  loading.value = true;
  try {
    overview.value = await dashboardApi.overview(days.value);
  } finally {
    loading.value = false;
  }
};

onMounted(load);
</script>
