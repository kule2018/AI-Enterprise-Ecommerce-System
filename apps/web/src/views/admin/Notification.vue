<template>
  <div>
    <BaseTablePage
      title="通知记录"
      :query="query"
      :total="total"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="模板">
          <el-select
            v-model="query.templateCode"
            placeholder="全部"
            clearable
            style="width: 220px"
          >
            <el-option
              v-for="t in TEMPLATES"
              :key="t.code"
              :label="`${t.code} · ${t.title}`"
              :value="t.code"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 140px"
          >
            <el-option label="待发送" value="PENDING" />
            <el-option label="已发送" value="SENT" />
            <el-option label="已读" value="READ" />
            <el-option label="发送失败" value="FAILED" />
          </el-select>
        </el-form-item>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="templateCode" label="模板" min-width="190">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">
                {{ row.templateCode }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="title" label="标题" min-width="180" />
          <el-table-column prop="content" label="内容" min-width="300" show-overflow-tooltip />
          <el-table-column prop="recipientId" label="接收人" min-width="170" />
          <el-table-column label="渠道" width="90">
            <template #default="{ row }">{{ row.channel }}</template>
          </el-table-column>
          <el-table-column label="类型" width="100">
            <template #default="{ row }">
              <el-tag v-if="row.transactional" size="small" type="warning">
                交易类
              </el-tag>
              <el-tag v-else size="small" type="info">营销类</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="statusType(row.status)">
                {{ STATUS_TEXT[row.status] ?? row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="发送时间" width="170">
            <template #default="{ row }">
              {{ formatTime(row.sentAt ?? row.createdAt) }}
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { notificationApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const query = ref<Record<string, any>>({ templateCode: '', status: '' });

/** 通知模板字典（与后端 NOTIFICATION_TEMPLATES 对齐） */
const TEMPLATES = [
  { code: 'ORDER_CREATED', title: '订单提交成功' },
  { code: 'PAYMENT_SUCCESS', title: '支付成功' },
  { code: 'ORDER_CLOSED', title: '订单已关闭' },
  { code: 'ORDER_SHIPPED', title: '商品已发货' },
  { code: 'ORDER_RECEIVED', title: '交易完成' },
  { code: 'AFTERSALE_AUDITED', title: '售后审核结果' },
  { code: 'AFTERSALE_REFUNDED', title: '退款到账' },
  { code: 'RETURN_RECEIVED', title: '退货已签收' },
  { code: 'INQUIRY_QUOTED', title: '收到新的报价' },
  { code: 'SETTLEMENT_CREATED', title: '结算单已生成' },
  { code: 'RISK_BLOCKED', title: '交易被风控拦截' },
  { code: 'PROMOTION_ACTIVITY', title: '你关注的活动开始了' },
];

const STATUS_TEXT: Record<string, string> = {
  PENDING: '待发送',
  SENT: '已发送',
  READ: '已读',
  FAILED: '发送失败',
};

const statusType = (s: string) => {
  if (s === 'READ') return 'success';
  if (s === 'FAILED') return 'danger';
  if (s === 'SENT') return 'primary';
  return 'info';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await notificationApi.adminList({
      templateCode: q.templateCode || undefined,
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
</script>
