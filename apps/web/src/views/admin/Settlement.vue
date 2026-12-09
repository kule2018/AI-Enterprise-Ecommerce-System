<template>
  <div>
    <el-tabs v-model="activeTab">
      <!-- 对账 -->
      <el-tab-pane label="对账中心" name="recon">
        <div class="toolbar">
          <h3 class="page-title">对账记录</h3>
          <div class="toolbar-spacer"></div>
          <el-date-picker
            v-model="period"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            style="width: 260px"
          />
          <el-button type="primary" @click="doReconcile">执行对账</el-button>
        </div>
        <div class="table-card">
          <el-table :data="reconciliations" v-loading="loading">
            <el-table-column prop="reconNo" label="对账单号" min-width="180" />
            <el-table-column label="周期" min-width="200">
              <template #default="{ row }">
                {{ formatDate(row.periodStart) }} ~ {{ formatDate(row.periodEnd) }}
              </template>
            </el-table-column>
            <el-table-column label="订单/支付/退款" width="160">
              <template #default="{ row }">
                {{ row.orderCount }}/{{ row.paymentCount }}/{{ row.refundCount }}
              </template>
            </el-table-column>
            <el-table-column label="订单金额" width="130">
              <template #default="{ row }">
                ¥{{ row.orderAmount.toFixed(2) }}
              </template>
            </el-table-column>
            <el-table-column label="支付金额" width="130">
              <template #default="{ row }">
                ¥{{ row.paymentAmount.toFixed(2) }}
              </template>
            </el-table-column>
            <el-table-column label="差异" width="120">
              <template #default="{ row }">
                <span
                  :style="{
                    color: row.diffAmount !== 0 ? '#e11d48' : '#059669',
                    fontWeight: 600,
                  }"
                >
                  ¥{{ row.diffAmount.toFixed(2) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'BALANCED' ? 'success' : 'danger'">
                  {{ row.status === 'BALANCED' ? '平账' : '有差异' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="90">
              <template #default="{ row }">
                <el-button link type="primary" @click="viewDiff(row)">差异明细</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loading && !reconciliations.length" description="暂无对账记录" />
        </div>
      </el-tab-pane>

      <!-- 结算 -->
      <el-tab-pane label="结算单" name="settlement">
        <div class="toolbar">
          <h3 class="page-title">供应商结算单</h3>
          <div class="toolbar-spacer"></div>
          <el-date-picker
            v-model="period"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            style="width: 260px"
          />
          <el-button type="primary" @click="createSettlement">生成结算单</el-button>
        </div>
        <div class="table-card">
          <el-table :data="settlements" v-loading="loading">
            <el-table-column prop="settlementNo" label="结算单号" min-width="180" />
            <el-table-column label="周期" min-width="200">
              <template #default="{ row }">
                {{ formatDate(row.periodStart) }} ~ {{ formatDate(row.periodEnd) }}
              </template>
            </el-table-column>
            <el-table-column label="订单金额" width="130">
              <template #default="{ row }">¥{{ row.orderAmount.toFixed(2) }}</template>
            </el-table-column>
            <el-table-column label="退款冲减" width="130">
              <template #default="{ row }">-¥{{ row.refundAmount.toFixed(2) }}</template>
            </el-table-column>
            <el-table-column label="平台佣金" width="130">
              <template #default="{ row }">-¥{{ row.commissionAmount.toFixed(2) }}</template>
            </el-table-column>
            <el-table-column label="应结金额" width="140">
              <template #default="{ row }">
                <span class="price" style="font-size: 15px">
                  ¥{{ row.settleAmount.toFixed(2) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag size="small" :type="statusType(row.status)">
                  {{ SETTLE_STATUS[row.status] ?? row.status }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="150">
              <template #default="{ row }">
                <el-button
                  v-if="row.status === 'PENDING'"
                  link
                  type="primary"
                  @click="confirmSettle(row)"
                >
                  确认
                </el-button>
                <el-button
                  v-if="row.status === 'CONFIRMED'"
                  link
                  type="primary"
                  @click="paySettle(row)"
                >
                  付款
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="diffDrawer" title="差异明细" size="600px">
      <el-table :data="diffDetail" size="small">
        <el-table-column prop="type" label="类型" width="200" />
        <el-table-column prop="orderNo" label="单据" width="180" />
        <el-table-column label="金额" width="120">
          <template #default="{ row }">
            ¥{{ ((row.amount ?? row.paymentAmount ?? 0) / 100).toFixed(2) }}
          </template>
        </el-table-column>
        <el-table-column prop="message" label="说明" min-width="200" />
      </el-table>
      <el-empty v-if="!diffDetail.length" description="无差异" />
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { billingApi } from '@/api';

const activeTab = ref('recon');
const reconciliations = ref<any[]>([]);
const settlements = ref<any[]>([]);
const diffDetail = ref<any[]>([]);
const loading = ref(false);
const diffDrawer = ref(false);
const period = ref<[Date, Date] | null>(null);

const SETTLE_STATUS: Record<string, string> = {
  PENDING: '待确认',
  CONFIRMED: '待付款',
  PAID: '已付款',
};

const statusType = (s: string) => {
  if (s === 'PAID') return 'success';
  if (s === 'CONFIRMED') return 'warning';
  return 'info';
};

const formatDate = (t: string) =>
  t ? new Date(t).toLocaleDateString('zh-CN') : '-';

const load = async () => {
  loading.value = true;
  try {
    reconciliations.value = (await billingApi.reconciliations())?.list ?? [];
    settlements.value = (await billingApi.settlements())?.list ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const range = () => {
  if (period.value?.length === 2) {
    return {
      periodStart: period.value[0].toISOString(),
      periodEnd: period.value[1].toISOString(),
    };
  }
  const end = new Date();
  const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { periodStart: start.toISOString(), periodEnd: end.toISOString() };
};

const doReconcile = async () => {
  await billingApi.reconcile(range());
  ElMessage.success('对账完成');
  load();
};

const createSettlement = async () => {
  await billingApi.createSettlement(range());
  ElMessage.success('结算单已生成');
  load();
};

const viewDiff = (row: any) => {
  diffDetail.value = row.diffDetail ?? [];
  diffDrawer.value = true;
};

const confirmSettle = async (row: any) => {
  await billingApi.confirmSettlement(row.id);
  ElMessage.success('已确认');
  load();
};

const paySettle = async (row: any) => {
  await billingApi.paySettlement(row.id);
  ElMessage.success('已付款');
  load();
};
</script>
