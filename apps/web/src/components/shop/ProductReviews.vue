<template>
  <div>
    <div class="toolbar">
      <h3 class="page-title">商品评价</h3>
      <div class="toolbar-spacer"></div>
      <el-radio-group v-model="filter" size="small" @change="onFilterChange">
        <el-radio-button value="">全部</el-radio-button>
        <el-radio-button value="media">有图</el-radio-button>
      </el-radio-group>
    </div>

    <div class="review-summary">
      <div class="score-block">
        <div class="score">{{ aggregate.rating?.toFixed(1) ?? '0.0' }}</div>
        <el-rate :model-value="aggregate.rating ?? 0" disabled allow-half size="small" />
        <div class="count">{{ aggregate.reviewCount ?? 0 }} 条评价</div>
      </div>
      <div class="dist-block">
        <div v-for="s in [5, 4, 3, 2, 1]" :key="s" class="dist-row">
          <span class="dist-label">{{ s }} 星</span>
          <el-progress
            :percentage="distPercent(s)"
            :stroke-width="8"
            :show-text="false"
          />
          <span class="dist-count">{{ aggregate.distribution?.[String(s)] ?? 0 }}</span>
        </div>
      </div>
    </div>

    <div v-loading="loading">
      <div v-for="r in list" :key="r.id" class="review-item">
        <div class="review-head">
          <el-rate :model-value="r.score" disabled size="small" />
          <span class="review-time">{{ formatTime(r.createdAt) }}</span>
          <el-tag v-if="r.isAppend" size="small" type="info" effect="plain">追评</el-tag>
        </div>
        <div class="review-content">{{ r.content || '该用户未填写文字评价' }}</div>
        <div v-if="(r.mediaUrls ?? []).length" class="review-media">
          <el-image
            v-for="(m, i) in r.mediaUrls"
            :key="i"
            :src="m"
            fit="cover"
            style="width: 72px; height: 72px; border-radius: 6px; margin-right: 8px"
            :preview-src-list="r.mediaUrls"
            :initial-index="i"
            preview-teleported
          />
        </div>
        <div v-if="r.merchantReply" class="merchant-reply">
          <span class="reply-label">商家回复：</span>{{ r.merchantReply }}
        </div>
        <div class="review-foot">
          <el-button link type="primary" @click="markHelpful(r)">
            有用（{{ r.helpfulCount ?? 0 }}）
          </el-button>
        </div>
      </div>

      <el-empty v-if="!loading && !list.length" description="暂无评价" :image-size="70" />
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
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { reviewApi } from '@/api';

const props = defineProps<{
  spuId: string;
}>();

const list = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(false);
const filter = ref('');
const aggregate = ref<any>({ rating: 0, reviewCount: 0, distribution: {} });

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const distPercent = (score: number) => {
  const count = aggregate.value.distribution?.[String(score)] ?? 0;
  const all = aggregate.value.reviewCount ?? 0;
  if (!all) return 0;
  return Math.round((count / all) * 100);
};

const load = async () => {
  if (!props.spuId) return;
  loading.value = true;
  try {
    const data = await reviewApi.list({
      spuId: props.spuId,
      hasMedia: filter.value === 'media' ? 'true' : undefined,
      page: page.value,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

const loadAggregate = async () => {
  if (!props.spuId) return;
  try {
    aggregate.value = (await reviewApi.aggregate(props.spuId)) ?? aggregate.value;
  } catch {
    /* 忽略 */
  }
};

onMounted(async () => {
  await load();
  await loadAggregate();
});

watch(
  () => props.spuId,
  () => {
    page.value = 1;
    load();
    loadAggregate();
  },
);

const onFilterChange = () => {
  page.value = 1;
  load();
};

const markHelpful = async (r: any) => {
  await reviewApi.helpful(r.id);
  r.helpfulCount = (r.helpfulCount ?? 0) + 1;
  ElMessage.success('感谢反馈');
};
</script>

<style scoped>
.review-summary {
  display: flex;
  gap: 28px;
  background: #f9fafb;
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 14px;
}
.score-block {
  text-align: center;
  min-width: 120px;
}
.score {
  font-size: 30px;
  font-weight: 700;
  color: #e11d48;
  line-height: 1.2;
}
.count {
  font-size: 12px;
  color: #9ca3af;
  margin-top: 6px;
}
.dist-block {
  flex: 1;
  max-width: 420px;
}
.dist-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}
.dist-label {
  font-size: 12px;
  color: #6b7280;
  width: 34px;
}
.dist-count {
  font-size: 12px;
  color: #9ca3af;
  width: 30px;
}
.review-item {
  border-bottom: 1px solid var(--border-color);
  padding: 12px 0;
}
.review-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.review-time {
  font-size: 12px;
  color: #9ca3af;
}
.review-content {
  font-size: 13px;
  color: #374151;
  line-height: 1.8;
  margin: 6px 0;
}
.review-media {
  margin-bottom: 6px;
}
.merchant-reply {
  background: #f9fafb;
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 13px;
  color: #4b5563;
  margin: 6px 0;
}
.reply-label {
  color: var(--shop-primary);
  font-weight: 600;
}
.review-foot {
  margin-top: 4px;
}
</style>
