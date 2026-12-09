<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">我的工单</h3>
      <div class="toolbar-spacer"></div>
      <el-select
        v-model="status"
        placeholder="全部状态"
        clearable
        style="width: 160px"
        @change="onStatusChange"
      >
        <el-option label="待受理" value="OPEN" />
        <el-option label="处理中" value="PROCESSING" />
        <el-option label="待我回复" value="PENDING_USER" />
        <el-option label="已解决" value="RESOLVED" />
        <el-option label="已关闭" value="CLOSED" />
      </el-select>
      <el-button type="primary" @click="openCreate">提交工单</el-button>
    </div>

    <el-table :data="list" v-loading="loading">
      <el-table-column prop="ticketNo" label="工单号" min-width="180" />
      <el-table-column label="标题" min-width="220">
        <template #default="{ row }">
          <div style="font-size: 13px">{{ row.title }}</div>
          <div style="font-size: 12px; color: #9ca3af">
            {{ (row.content || '').slice(0, 40) }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="优先级" width="90">
        <template #default="{ row }">
          <el-tag size="small" :type="priorityType(row.priority)">
            {{ PRIORITY_TEXT[row.priority] ?? row.priority }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag size="small" :type="statusType(row.status)">
            {{ STATUS_TEXT[row.status] ?? row.status }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="SLA 截止" width="170">
        <template #default="{ row }">{{ formatTime(row.dueAt) }}</template>
      </el-table-column>
      <el-table-column label="解决结果" min-width="180">
        <template #default="{ row }">
          <span v-if="row.resolution" style="font-size: 13px">
            {{ row.resolution }}
          </span>
          <span v-else style="color: #9ca3af">-</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button link type="primary" @click="openRecords(row)">
            处理记录
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !list.length" description="暂无工单记录" />

    <div class="pagination-bar">
      <el-pagination
        v-model:current-page="page"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="load"
      />
    </div>

    <!-- 提交工单 -->
    <el-dialog v-model="createVisible" title="提交客服工单" width="520px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="工单标题" required>
          <el-input v-model="form.title" placeholder="简要描述问题" />
        </el-form-item>
        <el-form-item label="问题类型">
          <el-select v-model="form.type" style="width: 100%">
            <el-option label="售后咨询" value="AFTERSALE" />
            <el-option label="物流查询" value="LOGISTICS" />
            <el-option label="支付问题" value="PAYMENT" />
            <el-option label="商品咨询" value="PRODUCT" />
            <el-option label="其他" value="OTHER" />
          </el-select>
        </el-form-item>
        <el-form-item label="紧急程度">
          <el-select v-model="form.priority" style="width: 100%">
            <el-option label="普通（24 小时响应）" value="NORMAL" />
            <el-option label="较高（8 小时响应）" value="HIGH" />
            <el-option label="紧急（2 小时响应）" value="URGENT" />
            <el-option label="较低（48 小时响应）" value="LOW" />
          </el-select>
        </el-form-item>
        <el-form-item label="详细描述">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="请描述具体情况，便于客服定位问题"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">
          提交
        </el-button>
      </template>
    </el-dialog>

    <!-- 处理记录 -->
    <el-dialog v-model="recordsVisible" title="工单处理记录" width="560px">
      <el-timeline>
        <el-timeline-item
          v-for="(r, i) in current?.records ?? []"
          :key="i"
          :timestamp="formatTime(r.createdAt)"
        >
          <el-tag size="small" effect="plain">{{ r.action }}</el-tag>
          <div style="font-size: 13px; margin-top: 4px">{{ r.content || '-' }}</div>
        </el-timeline-item>
      </el-timeline>
      <el-empty
        v-if="!(current?.records ?? []).length"
        description="暂无处理记录"
        :image-size="60"
      />
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { ticketApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(false);
const submitting = ref(false);
const status = ref('');
const current = ref<any>(null);

const STATUS_TEXT: Record<string, string> = {
  OPEN: '待受理',
  PROCESSING: '处理中',
  PENDING_USER: '待我回复',
  RESOLVED: '已解决',
  CLOSED: '已关闭',
};
const PRIORITY_TEXT: Record<string, string> = {
  URGENT: '紧急',
  HIGH: '较高',
  NORMAL: '普通',
  LOW: '较低',
};

const statusType = (s: string) => {
  if (s === 'RESOLVED') return 'success';
  if (s === 'CLOSED') return 'info';
  if (s === 'PENDING_USER') return 'warning';
  return 'primary';
};
const priorityType = (p: string) => {
  if (p === 'URGENT') return 'danger';
  if (p === 'HIGH') return 'warning';
  return 'info';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    const data = await ticketApi.mine({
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

onMounted(load);

const onStatusChange = () => {
  page.value = 1;
  load();
};

const createVisible = ref(false);
const form = ref({
  title: '',
  content: '',
  type: 'OTHER',
  priority: 'NORMAL',
});

const openCreate = () => {
  form.value = { title: '', content: '', type: 'OTHER', priority: 'NORMAL' };
  createVisible.value = true;
};

const submitCreate = async () => {
  if (!form.value.title) {
    ElMessage.warning('请填写工单标题');
    return;
  }
  submitting.value = true;
  try {
    await ticketApi.create({
      title: form.value.title,
      content: form.value.content || undefined,
      type: form.value.type,
      priority: form.value.priority,
    });
    ElMessage.success('工单已提交，客服将尽快受理');
    createVisible.value = false;
    load();
  } finally {
    submitting.value = false;
  }
};

const recordsVisible = ref(false);

const openRecords = (row: any) => {
  current.value = row;
  recordsVisible.value = true;
};
</script>
