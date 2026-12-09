<template>
  <div>
    <el-tabs v-model="activeTab" @tab-change="onTabChange">
      <el-tab-pane label="待评价" name="reviewable" />
      <el-tab-pane label="我的评价" name="mine" />
    </el-tabs>

    <el-card shadow="never" style="border: none">
      <!-- 待评价 -->
      <div v-if="activeTab === 'reviewable'">
        <div class="toolbar">
          <h3 class="page-title">可评价商品</h3>
        </div>
        <el-table :data="reviewable" v-loading="loading">
          <el-table-column label="商品" min-width="280">
            <template #default="{ row }">
              <div style="display: flex; gap: 10px; align-items: center">
                <el-image
                  :src="row.image || placeholder"
                  fit="cover"
                  style="width: 48px; height: 48px; border-radius: 6px"
                />
                <div>
                  <div style="font-size: 13px">{{ row.productName }}</div>
                  <div style="font-size: 12px; color: #9ca3af">
                    {{ row.skuName || '-' }} · 订单 {{ row.orderNo || row.orderId }}
                  </div>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="quantity" label="数量" width="80" />
          <el-table-column label="状态" width="120">
            <template #default="{ row }">
              <el-tag v-if="row.refunded" size="small" type="info">已退款</el-tag>
              <el-tag v-else size="small" type="success">可评价</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-button
                link
                type="primary"
                :disabled="row.refunded"
                @click="openCreate(row)"
              >
                发表评价
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-empty v-if="!loading && !reviewable.length" description="暂无可评价商品" />
      </div>

      <!-- 我的评价 -->
      <div v-else>
        <div class="toolbar">
          <h3 class="page-title">我的评价</h3>
        </div>
        <el-table :data="mine" v-loading="loading">
          <el-table-column label="商品" min-width="220">
            <template #default="{ row }">
              <div style="font-size: 13px">{{ row.productName || '-' }}</div>
              <div style="font-size: 12px; color: #9ca3af">
                {{ row.skuName || '-' }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="评分" width="130">
            <template #default="{ row }">
              <el-rate :model-value="row.score" disabled size="small" />
            </template>
          </el-table-column>
          <el-table-column label="内容" min-width="200">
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
          <el-table-column label="状态" width="100">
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
          <el-table-column label="评价时间" width="170">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="100">
            <template #default="{ row }">
              <el-button
                v-if="row.auditStatus === 'APPROVED' && !row.isAppend"
                link
                type="primary"
                @click="openAppend(row)"
              >
                追评
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-empty v-if="!loading && !mine.length" description="还没有发表过评价" />
      </div>

      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="total, prev, pager, next"
          @current-change="loadMine"
        />
      </div>
    </el-card>

    <!-- 发表评价 -->
    <el-dialog v-model="createVisible" :title="parentReviewId ? '发表追评' : '发表评价'" width="560px">
      <el-form label-width="90px">
        <el-form-item label="商品">
          <span style="font-size: 13px">{{ form.productName }}</span>
        </el-form-item>
        <el-form-item label="评分" required>
          <el-rate v-model="form.score" show-text :texts="['很差', '较差', '一般', '满意', '非常满意']" />
        </el-form-item>
        <el-form-item label="评价内容">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="说说你的使用感受"
          />
        </el-form-item>
        <el-form-item label="图片链接">
          <el-input
            v-model="mediaText"
            placeholder="多个图片链接用逗号分隔，选填"
          />
        </el-form-item>
        <el-form-item label="匿名">
          <el-switch v-model="form.anonymous" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitReview">
          提交评价
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { reviewApi } from '@/api';

const activeTab = ref('reviewable');
const reviewable = ref<any[]>([]);
const mine = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(false);
const submitting = ref(false);
const parentReviewId = ref('');
const mediaText = ref('');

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

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#f3f4f6"/></svg>`,
  );

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const loadReviewable = async () => {
  loading.value = true;
  try {
    reviewable.value = (await reviewApi.reviewable()) ?? [];
  } finally {
    loading.value = false;
  }
};

const loadMine = async () => {
  loading.value = true;
  try {
    const data = await reviewApi.mine({
      page: page.value,
      pageSize,
    });
    mine.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(loadReviewable);

const onTabChange = () => {
  if (activeTab.value === 'mine') {
    page.value = 1;
    loadMine();
  } else {
    loadReviewable();
  }
};

const createVisible = ref(false);
const form = ref<any>({
  orderId: '',
  orderItemId: '',
  productName: '',
  score: 5,
  content: '',
  anonymous: false,
});

const openCreate = (row: any) => {
  parentReviewId.value = '';
  form.value = {
    orderId: row.orderId,
    orderItemId: row.orderItemId,
    productName: row.productName,
    score: 5,
    content: '',
    anonymous: false,
  };
  mediaText.value = '';
  createVisible.value = true;
};

const openAppend = (row: any) => {
  parentReviewId.value = row.id;
  form.value = {
    orderId: row.orderId,
    orderItemId: row.orderItemId,
    productName: row.productName,
    score: row.score,
    content: '',
    anonymous: false,
  };
  mediaText.value = '';
  createVisible.value = true;
};

const submitReview = async () => {
  if (!form.value.score) {
    ElMessage.warning('请选择评分');
    return;
  }
  const mediaUrls = mediaText.value
    .split(/[,，\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  submitting.value = true;
  try {
    await reviewApi.create({
      orderId: form.value.orderId,
      orderItemId: form.value.orderItemId,
      score: form.value.score,
      content: form.value.content || undefined,
      mediaUrls: mediaUrls.length ? mediaUrls : undefined,
      anonymous: form.value.anonymous,
      parentReviewId: parentReviewId.value || undefined,
    });
    ElMessage.success('评价已提交，审核通过后展示');
    createVisible.value = false;
    loadReviewable();
    loadMine();
  } finally {
    submitting.value = false;
  }
};
</script>
