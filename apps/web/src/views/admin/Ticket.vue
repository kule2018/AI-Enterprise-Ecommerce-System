<template>
  <div>
    <el-row :gutter="12" style="margin-bottom: 12px">
      <el-col :span="12">
        <el-card shadow="never" style="border: none">
          <div class="toolbar" style="margin-bottom: 8px">
            <h3 class="page-title">超时未响应工单</h3>
            <div class="toolbar-spacer"></div>
            <el-button link type="primary" @click="loadOverdue">刷新</el-button>
          </div>
          <el-table :data="overdue" v-loading="loadingOverdue" size="small">
            <el-table-column prop="ticketNo" label="工单号" min-width="170" />
            <el-table-column prop="title" label="标题" min-width="180" />
            <el-table-column label="优先级" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="priorityType(row.priority)">
                  {{ PRIORITY_TEXT[row.priority] ?? row.priority }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="超时时长" width="100">
              <template #default="{ row }">{{ row.overdueHours }} 小时</template>
            </el-table-column>
          </el-table>
          <el-empty
            v-if="!loadingOverdue && !overdue.length"
            description="暂无超时工单"
            :image-size="60"
          />
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card shadow="never" style="border: none">
          <div class="toolbar" style="margin-bottom: 8px">
            <h3 class="page-title">工单 SLA 规则</h3>
          </div>
          <el-descriptions :column="1" border size="small">
            <el-descriptions-item label="紧急 URGENT">2 小时内响应</el-descriptions-item>
            <el-descriptions-item label="高 HIGH">8 小时内响应</el-descriptions-item>
            <el-descriptions-item label="普通 NORMAL">24 小时内响应</el-descriptions-item>
            <el-descriptions-item label="低 LOW">48 小时内响应</el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>
    </el-row>

    <BaseTablePage
      title="客服工单"
      :query="query"
      :total="total"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 150px"
          >
            <el-option label="待受理" value="OPEN" />
            <el-option label="处理中" value="PROCESSING" />
            <el-option label="待用户回复" value="PENDING_USER" />
            <el-option label="已解决" value="RESOLVED" />
            <el-option label="已关闭" value="CLOSED" />
          </el-select>
        </el-form-item>
        <el-form-item label="类型">
          <el-select
            v-model="query.type"
            placeholder="全部"
            clearable
            style="width: 150px"
          >
            <el-option label="售后咨询" value="AFTERSALE" />
            <el-option label="物流查询" value="LOGISTICS" />
            <el-option label="支付问题" value="PAYMENT" />
            <el-option label="商品咨询" value="PRODUCT" />
            <el-option label="其他" value="OTHER" />
          </el-select>
        </el-form-item>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="ticketNo" label="工单号" min-width="180" />
          <el-table-column label="标题" min-width="200">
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
            <template #default="{ row }">
              <span :style="{ color: isOverdue(row) ? '#e11d48' : '' }">
                {{ formatTime(row.dueAt) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="处理记录" width="100">
            <template #default="{ row }">
              <el-button link type="primary" @click="openRecords(row)">
                {{ (row.records ?? []).length }} 条
              </el-button>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="!['CLOSED'].includes(row.status)"
                link
                type="primary"
                @click="openHandle(row)"
              >
                处理
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <!-- 处理工单 -->
    <el-dialog v-model="handleVisible" title="处理工单" width="520px">
      <el-form label-width="90px">
        <el-form-item label="工单号">
          <span>{{ current?.ticketNo }}</span>
        </el-form-item>
        <el-form-item label="目标状态">
          <el-select v-model="handleForm.status" style="width: 100%">
            <el-option label="受理中" value="PROCESSING" />
            <el-option label="待用户回复" value="PENDING_USER" />
            <el-option label="已解决" value="RESOLVED" />
            <el-option label="已关闭" value="CLOSED" />
          </el-select>
        </el-form-item>
        <el-form-item label="处理内容">
          <el-input
            v-model="handleForm.content"
            type="textarea"
            :rows="3"
            placeholder="填写处理说明"
          />
        </el-form-item>
        <el-form-item label="解决结果">
          <el-input
            v-model="handleForm.resolution"
            type="textarea"
            :rows="2"
            placeholder="解决时填写结论"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="handleVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitHandle">
          提交
        </el-button>
      </template>
    </el-dialog>

    <!-- 处理记录 -->
    <el-dialog v-model="recordsVisible" title="处理记录" width="560px">
      <el-timeline>
        <el-timeline-item
          v-for="(r, i) in current?.records ?? []"
          :key="i"
          :timestamp="formatTime(r.createdAt)"
        >
          <el-tag size="small" effect="plain">{{ r.action }}</el-tag>
          <div style="font-size: 13px; margin-top: 4px">
            {{ r.content || '-' }}
          </div>
        </el-timeline-item>
      </el-timeline>
      <el-empty
        v-if="!(current?.records ?? []).length"
        description="暂无处理记录"
        :image-size="60"
      />
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { ticketApi } from '@/api';

const list = ref<any[]>([]);
const overdue = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const loadingOverdue = ref(false);
const query = ref<Record<string, any>>({ status: '', type: '' });
const current = ref<any>(null);
const submitting = ref(false);

const STATUS_TEXT: Record<string, string> = {
  OPEN: '待受理',
  PROCESSING: '处理中',
  PENDING_USER: '待用户回复',
  RESOLVED: '已解决',
  CLOSED: '已关闭',
};
const PRIORITY_TEXT: Record<string, string> = {
  URGENT: '紧急',
  HIGH: '高',
  NORMAL: '普通',
  LOW: '低',
};

const statusType = (s: string) => {
  if (s === 'RESOLVED') return 'success';
  if (s === 'CLOSED') return 'info';
  if (s === 'OPEN') return 'warning';
  return 'primary';
};
const priorityType = (p: string) => {
  if (p === 'URGENT') return 'danger';
  if (p === 'HIGH') return 'warning';
  return 'info';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const isOverdue = (row: any) =>
  row.status === 'OPEN' &&
  row.dueAt &&
  new Date(row.dueAt).getTime() < Date.now();

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await ticketApi.list({
      status: q.status || undefined,
      type: q.type || undefined,
      page,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

const loadOverdue = async () => {
  loadingOverdue.value = true;
  try {
    overdue.value = (await ticketApi.overdue()) ?? [];
  } finally {
    loadingOverdue.value = false;
  }
};

onMounted(() => {
  onSearch({ ...query.value }, 1, 20);
  loadOverdue();
});

const handleVisible = ref(false);
const handleForm = ref({ status: 'PROCESSING', content: '', resolution: '' });

const openHandle = (row: any) => {
  current.value = row;
  handleForm.value = {
    status: row.status === 'OPEN' ? 'PROCESSING' : 'RESOLVED',
    content: '',
    resolution: '',
  };
  handleVisible.value = true;
};

const submitHandle = async () => {
  submitting.value = true;
  try {
    await ticketApi.handle(current.value.id, {
      status: handleForm.value.status,
      content: handleForm.value.content || undefined,
      resolution: handleForm.value.resolution || undefined,
    });
    ElMessage.success('工单已处理');
    handleVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
    loadOverdue();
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
