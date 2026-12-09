<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">
        消息通知
        <el-badge
          v-if="unread > 0"
          :value="unread"
          type="danger"
          style="margin-left: 10px"
        />
      </h3>
      <div class="toolbar-spacer"></div>
      <el-select
        v-model="status"
        placeholder="全部状态"
        clearable
        style="width: 150px"
        @change="onStatusChange"
      >
        <el-option label="未读" value="SENT" />
        <el-option label="已读" value="READ" />
      </el-select>
    </div>

    <div v-loading="loading">
      <div
        v-for="n in list"
        :key="n.id"
        class="notify-item"
        :class="{ unread: n.status === 'SENT' }"
        @click="markRead(n)"
      >
        <div class="notify-head">
          <span class="notify-title">{{ n.title }}</span>
          <el-tag size="small" effect="plain">{{ n.templateCode }}</el-tag>
          <span class="notify-time">{{ formatTime(n.sentAt ?? n.createdAt) }}</span>
        </div>
        <div class="notify-content">{{ n.content }}</div>
      </div>

      <el-empty v-if="!loading && !list.length" description="暂无消息通知" />
    </div>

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
import { notificationApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;
const loading = ref(false);
const unread = ref(0);
const status = ref('');

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    const data = await notificationApi.list({
      status: status.value || undefined,
      page: page.value,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

const loadUnread = async () => {
  try {
    const data = await notificationApi.unreadCount();
    unread.value = data?.count ?? 0;
  } catch {
    /* 忽略 */
  }
};

onMounted(async () => {
  await load();
  await loadUnread();
});

const onStatusChange = () => {
  page.value = 1;
  load();
};

const markRead = async (n: any) => {
  if (n.status === 'READ') return;
  await notificationApi.markRead(n.id);
  n.status = 'READ';
  loadUnread();
};
</script>

<style scoped>
.notify-item {
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 10px;
  cursor: pointer;
  transition: box-shadow 0.15s;
}
.notify-item:hover {
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06);
}
.notify-item.unread {
  border-left: 3px solid var(--shop-primary);
  background: #f8fbff;
}
.notify-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.notify-title {
  font-size: 14px;
  font-weight: 600;
}
.notify-time {
  margin-left: auto;
  font-size: 12px;
  color: #9ca3af;
}
.notify-content {
  font-size: 13px;
  color: #4b5563;
  line-height: 1.7;
}
</style>
