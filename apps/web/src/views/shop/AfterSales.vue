<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">我的售后</h3>
      <div class="toolbar-spacer"></div>
      <el-select
        v-model="status"
        placeholder="全部状态"
        clearable
        style="width: 170px"
        @change="onStatusChange"
      >
        <el-option label="待审核" value="APPLIED" />
        <el-option label="待买家回寄" value="WAITING_RETURN" />
        <el-option label="处理中" value="PROCESSING" />
        <el-option label="换货中" value="EXCHANGING" />
        <el-option label="已拒绝" value="REJECTED" />
        <el-option label="已撤销" value="CANCELLED" />
      </el-select>
    </div>

    <el-table :data="list" v-loading="loading">
      <el-table-column prop="afterSaleNo" label="售后单号" min-width="180" />
      <el-table-column label="类型" width="110">
        <template #default="{ row }">
          {{ TYPE_TEXT[row.type] ?? row.type }}
        </template>
      </el-table-column>
      <el-table-column prop="quantity" label="数量" width="80" />
      <el-table-column label="退款金额" width="110">
        <template #default="{ row }">
          <span class="price">¥{{ Number(row.refundAmount ?? 0).toFixed(2) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="120">
        <template #default="{ row }">
          <el-tag size="small" :type="statusType(row.status)">
            {{ STATUS_TEXT[row.status] ?? row.status }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="reason" label="原因" min-width="160" />
      <el-table-column prop="auditRemark" label="处理说明" min-width="160">
        <template #default="{ row }">
          <span v-if="row.auditRemark">{{ row.auditRemark }}</span>
          <span v-else style="color: #9ca3af">-</span>
        </template>
      </el-table-column>
      <el-table-column label="申请时间" width="170">
        <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="170" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'WAITING_RETURN'"
            link
            type="primary"
            @click="openTracking(row)"
          >
            填写回寄物流
          </el-button>
          <el-button
            v-if="row.status === 'APPLIED'"
            link
            type="danger"
            @click="cancel(row)"
          >
            撤销
          </el-button>
          <el-button link type="info" @click="openDetail(row)">详情</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !list.length" description="暂无售后记录" />

    <div class="pagination-bar">
      <el-pagination
        v-model:current-page="page"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @current-change="load"
      />
    </div>

    <!-- 回寄物流 -->
    <el-dialog v-model="trackingVisible" title="填写回寄物流" width="480px">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        style="margin-bottom: 12px"
        title="退货退款 / 换货需先寄回商品"
        description="仓库收货并质检通过后才会发起退款，未入库前不予退款。"
      />
      <el-form label-width="90px">
        <el-form-item label="物流公司">
          <el-input v-model="trackingForm.logisticsName" placeholder="如：顺丰速运" />
        </el-form-item>
        <el-form-item label="回寄单号" required>
          <el-input v-model="trackingForm.trackingNo" placeholder="请输入运单号" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="trackingVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitTracking">
          提交
        </el-button>
      </template>
    </el-dialog>

    <!-- 详情 -->
    <el-dialog v-model="detailVisible" title="售后详情" width="560px">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="售后单号">
          {{ detail?.afterSaleNo }}
        </el-descriptions-item>
        <el-descriptions-item label="订单号">
          {{ detail?.orderNo || detail?.orderId }}
        </el-descriptions-item>
        <el-descriptions-item label="商品">
          {{ detail?.productName || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="规格">
          {{ detail?.skuName || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="类型">
          {{ TYPE_TEXT[detail?.type] ?? detail?.type }}
        </el-descriptions-item>
        <el-descriptions-item label="数量">
          {{ detail?.quantity }}
        </el-descriptions-item>
        <el-descriptions-item label="退款金额">
          ¥{{ Number(detail?.refundAmount ?? 0).toFixed(2) }}
        </el-descriptions-item>
        <el-descriptions-item label="状态">
          {{ STATUS_TEXT[detail?.status] ?? detail?.status }}
        </el-descriptions-item>
        <el-descriptions-item label="回寄单号" :span="2">
          {{ detail?.returnReceipt?.returnTrackingNo || '未填写' }}
        </el-descriptions-item>
        <el-descriptions-item label="入库状态" :span="2">
          {{
            detail?.returnReceipt
              ? (RECEIPT_TEXT[detail.returnReceipt.status] ??
                detail.returnReceipt.status)
              : '无需入库'
          }}
        </el-descriptions-item>
        <el-descriptions-item label="质检状态" :span="2">
          {{
            detail?.returnReceipt?.qualityStatus
              ? (QUALITY_TEXT[detail.returnReceipt.qualityStatus] ??
                detail.returnReceipt.qualityStatus)
              : '-'
          }}
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { afterSaleApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 10;
const loading = ref(false);
const submitting = ref(false);
const status = ref('');
const detail = ref<any>(null);

const TYPE_TEXT: Record<string, string> = {
  REFUND_ONLY: '仅退款',
  RETURN_REFUND: '退货退款',
  EXCHANGE: '换货',
};
const STATUS_TEXT: Record<string, string> = {
  APPLIED: '待审核',
  APPROVED: '已通过',
  PROCESSING: '处理中',
  WAITING_RETURN: '待买家回寄',
  EXCHANGING: '换货中',
  REJECTED: '已拒绝',
  CANCELLED: '已撤销',
};
const RECEIPT_TEXT: Record<string, string> = {
  CREATED: '已创建',
  IN_TRANSIT: '运输中',
  RECEIVED: '已收货',
  QUALIFIED: '质检合格',
  REJECTED: '质检不合格',
};
const QUALITY_TEXT: Record<string, string> = {
  PENDING: '待质检',
  QUALIFIED: '合格',
  UNQUALIFIED: '不合格',
};

const statusType = (s: string) => {
  if (['APPROVED', 'PROCESSING', 'EXCHANGING'].includes(s)) return 'success';
  if (['REJECTED', 'CANCELLED'].includes(s)) return 'info';
  return 'warning';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    const data = await afterSaleApi.list({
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

const trackingVisible = ref(false);
const trackingForm = ref({ trackingNo: '', logisticsName: '' });
const current = ref<any>(null);

const openTracking = (row: any) => {
  current.value = row;
  trackingForm.value = { trackingNo: '', logisticsName: '' };
  trackingVisible.value = true;
};

const submitTracking = async () => {
  if (!trackingForm.value.trackingNo) {
    ElMessage.warning('请填写回寄单号');
    return;
  }
  submitting.value = true;
  try {
    await afterSaleApi.submitReturnTracking(current.value.id, {
      trackingNo: trackingForm.value.trackingNo,
      logisticsName: trackingForm.value.logisticsName || undefined,
    });
    ElMessage.success('回寄信息已提交');
    trackingVisible.value = false;
    load();
  } finally {
    submitting.value = false;
  }
};

const cancel = async (row: any) => {
  await ElMessageBox.confirm('确定撤销售后申请？', '提示', { type: 'warning' });
  await afterSaleApi.mineCancel(row.id);
  ElMessage.success('已撤销');
  load();
};

const detailVisible = ref(false);

const openDetail = async (row: any) => {
  try {
    detail.value = await afterSaleApi.mineDetail(row.id);
  } catch {
    detail.value = row;
  }
  detailVisible.value = true;
};
</script>
