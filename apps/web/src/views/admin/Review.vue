<template>
  <div>
    <el-tabs v-model="activeTab" @tab-change="onTabChange">
      <el-tab-pane label="待审核" name="pending" />
      <el-tab-pane label="全部评价" name="all" />
    </el-tabs>

    <BaseTablePage
      title="评价管理"
      :query="query"
      :total="total"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="审核状态">
          <el-select
            v-model="query.auditStatus"
            placeholder="全部"
            clearable
            style="width: 140px"
            :disabled="activeTab === 'pending'"
          >
            <el-option label="待审核" value="PENDING" />
            <el-option label="已通过" value="APPROVED" />
            <el-option label="已驳回" value="REJECTED" />
          </el-select>
        </el-form-item>
        <el-form-item label="商品 ID">
          <el-input
            v-model="query.spuId"
            placeholder="商品 ID"
            clearable
            style="width: 200px"
          />
        </el-form-item>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column label="商品" min-width="200">
            <template #default="{ row }">
              <div style="font-size: 13px">{{ row.productName || '-' }}</div>
              <div style="font-size: 12px; color: #9ca3af">
                {{ row.skuName || '-' }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="评分" width="100">
            <template #default="{ row }">
              <el-rate
                :model-value="row.score"
                disabled
                allow-half
                size="small"
              />
            </template>
          </el-table-column>
          <el-table-column label="内容" min-width="220">
            <template #default="{ row }">
              <span style="font-size: 13px">{{ row.content || '-' }}</span>
              <el-tag
                v-if="row.isAppend"
                size="small"
                type="info"
                effect="plain"
                style="margin-left: 6px"
              >
                追评
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="匿名" width="80">
            <template #default="{ row }">
              <el-tag v-if="row.anonymous" size="small" type="info">匿名</el-tag>
              <span v-else style="color: #9ca3af">-</span>
            </template>
          </el-table-column>
          <el-table-column label="审核状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="auditType(row.auditStatus)">
                {{ AUDIT_TEXT[row.auditStatus] ?? row.auditStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="商家回复" min-width="160">
            <template #default="{ row }">
              <span v-if="row.merchantReply" style="font-size: 13px">
                {{ row.merchantReply }}
              </span>
              <span v-else style="color: #9ca3af">-</span>
            </template>
          </el-table-column>
          <el-table-column label="有用" width="70" prop="helpfulCount" />
          <el-table-column label="评价时间" width="170">
            <template #default="{ row }">
              {{ formatTime(row.createdAt) }}
            </template>
          </el-table-column>
          <el-table-column label="操作" width="160" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.auditStatus === 'PENDING'"
                link
                type="primary"
                @click="audit(row, true)"
              >
                通过
              </el-button>
              <el-button
                v-if="row.auditStatus === 'PENDING'"
                link
                type="danger"
                @click="audit(row, false)"
              >
                驳回
              </el-button>
              <el-button
                v-if="row.auditStatus === 'APPROVED' && !row.merchantReply"
                link
                type="warning"
                @click="openReply(row)"
              >
                回复
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <!-- 商家回复 -->
    <el-dialog v-model="replyVisible" title="回复评价" width="520px">
      <el-form label-width="80px">
        <el-form-item label="评价内容">
          <div style="font-size: 13px; color: #6b7280">
            {{ current?.content || '-' }}
          </div>
        </el-form-item>
        <el-form-item label="回复内容">
          <el-input
            v-model="replyContent"
            type="textarea"
            :rows="3"
            placeholder="请输入回复内容"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="replyVisible = false">取消</el-button>
        <el-button type="primary" :loading="replying" @click="submitReply">
          提交回复
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { reviewApi } from '@/api';

const activeTab = ref('pending');
const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const query = ref<Record<string, any>>({ auditStatus: '', spuId: '' });

const AUDIT_TEXT: Record<string, string> = {
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
};

const auditType = (s: string) => {
  if (s === 'APPROVED') return 'success';
  if (s === 'REJECTED') return 'info';
  return 'warning';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    if (activeTab.value === 'pending') {
      const data = await reviewApi.pending({ page, pageSize });
      list.value = data.list ?? [];
      total.value = data.total ?? 0;
      return;
    }
    const data = await reviewApi.list({
      spuId: q.spuId || undefined,
      page,
      pageSize,
    });
    let rows = data.list ?? [];
    if (q.auditStatus) {
      rows = rows.filter((r: any) => r.auditStatus === q.auditStatus);
    }
    list.value = rows;
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

const onTabChange = () => {
  query.value.auditStatus = '';
  onSearch({ ...query.value }, 1, 20);
};

onMounted(() => onSearch({ ...query.value }, 1, 20));

const audit = async (row: any, approved: boolean) => {
  const remark = await ElMessageBox.prompt(
    approved ? '请输入审核备注' : '请输入驳回原因',
    approved ? '审核通过' : '驳回',
    { inputValue: approved ? '内容合规' : '内容不合规' },
  ).then((r: any) => r.value);
  await reviewApi.audit(row.id, { approved, remark });
  ElMessage.success('已处理');
  onSearch({ ...query.value }, 1, 20);
};

const replyVisible = ref(false);
const replying = ref(false);
const current = ref<any>(null);
const replyContent = ref('');

const openReply = (row: any) => {
  current.value = row;
  replyContent.value = '';
  replyVisible.value = true;
};

const submitReply = async () => {
  if (!replyContent.value.trim()) {
    ElMessage.warning('请输入回复内容');
    return;
  }
  replying.value = true;
  try {
    await reviewApi.reply(current.value.id, replyContent.value);
    ElMessage.success('回复成功');
    replyVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
  } finally {
    replying.value = false;
  }
};
</script>
