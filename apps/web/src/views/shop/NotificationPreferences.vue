<template>
  <div class="preferences-page">
    <el-card shadow="never">
      <template #header>
        <div class="header">
          <h3>通知偏好</h3>
          <span class="muted">交易类通知为必要通知，不可退订</span>
        </div>
      </template>

      <el-table :data="preferences" v-loading="loading" size="small">
        <el-table-column label="通知类别" min-width="200">
          <template #default="{ row }">
            <div>{{ row.title }}</div>
            <div class="code">{{ row.templateCode }}</div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="row.transactional ? 'info' : 'success'">
              {{ row.transactional ? '交易类' : '营销类' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="渠道" width="120">
          <template #default="{ row }">{{ channelText(row.channel) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <el-tag size="small" :type="row.subscribed ? 'success' : 'info'">
              {{ row.subscribed ? '已订阅' : '已退订' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="订阅" width="140" align="center">
          <template #default="{ row }">
            <el-switch
              v-model="row.subscribed"
              :disabled="row.transactional"
              :loading="row.loading"
              @change="(v: boolean) => update(row, v)"
            />
          </template>
        </el-table-column>
      </el-table>

      <div class="footer-tip">
        <el-alert type="info" :closable="false" title="关闭营销类通知后，将不再收到活动与促销提醒；订单、支付、退款、售后等交易类通知不受影响。" />
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { notificationPreferenceApi } from '@/api';

const preferences = ref<any[]>([]);
const loading = ref(false);

const channelText = (channel: string) => ({
  INAPP: '站内信', SMS: '短信', EMAIL: '邮件', PUSH: '推送', WEBHOOK: 'Webhook',
}[channel] ?? channel);

const load = async () => {
  loading.value = true;
  try {
    const result = await notificationPreferenceApi.list();
    preferences.value = (Array.isArray(result) ? result : (result?.list ?? [])).map((p: any) => ({
      ...p, loading: false,
    }));
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const update = async (row: any, value: boolean) => {
  if (row.transactional) {
    row.subscribed = true;
    ElMessage.warning('交易类通知不可退订');
    return;
  }
  row.loading = true;
  try {
    await notificationPreferenceApi.update({
      templateCode: row.templateCode,
      channel: row.channel,
      subscribed: value,
    });
    ElMessage.success(value ? '已订阅' : '已退订');
  } catch {
    row.subscribed = !value;
  } finally {
    row.loading = false;
  }
};
</script>

<style scoped>
.preferences-page { max-width: 1000px; margin: 0 auto; }
.header { display: flex; align-items: baseline; gap: 12px; }
.header h3 { margin: 0; font-size: 16px; }
.muted { color: #909399; font-size: 13px; }
.code { color: #c0c4cc; font-size: 11px; }
.footer-tip { margin-top: 16px; }
</style>
