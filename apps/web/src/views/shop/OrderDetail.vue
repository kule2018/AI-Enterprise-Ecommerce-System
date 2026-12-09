<template>
  <div v-loading="loading">
    <el-card v-if="order" shadow="never" style="border: none; margin-bottom: 14px">
      <div class="toolbar">
        <h3 class="page-title">订单详情</h3>
        <div class="toolbar-spacer"></div>
        <el-tag :type="statusType(order.status)">{{ statusText(order.status) }}</el-tag>
      </div>

      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="订单号">{{ order.orderNo }}</el-descriptions-item>
        <el-descriptions-item label="下单时间">
          {{ formatTime(order.createdAt) }}
        </el-descriptions-item>
        <el-descriptions-item label="收货人">
          {{ order.receiver?.name || '-' }} {{ order.receiver?.phone || '' }}
        </el-descriptions-item>
        <el-descriptions-item label="收货地址">
          {{ order.receiver?.address || '-' }}
        </el-descriptions-item>
        <el-descriptions-item label="商品总额">
          ¥{{ order.totalAmount.toFixed(2) }}
        </el-descriptions-item>
        <el-descriptions-item label="优惠金额">
          -¥{{ order.discountAmount.toFixed(2) }}
        </el-descriptions-item>
        <el-descriptions-item label="实付金额">
          <span class="price" style="font-size: 17px">
            ¥{{ order.payAmount.toFixed(2) }}
          </span>
        </el-descriptions-item>
        <el-descriptions-item label="订单备注">
          {{ order.remark || '-' }}
        </el-descriptions-item>
      </el-descriptions>

      <div style="margin-top: 16px; display: flex; gap: 10px">
        <el-button
          v-if="order.status === 'PENDING_PAYMENT'"
          type="primary"
          @click="pay"
        >
          去支付
        </el-button>
        <el-button v-if="paymentNo" @click="mockPay">
          模拟支付成功
        </el-button>
        <el-button
          v-if="['PENDING_PAYMENT', 'PAID'].includes(order.status)"
          @click="openReceiver"
        >
          修改收货信息
        </el-button>
        <el-button
          v-if="['PAID', 'SHIPPED', 'RECEIVED', 'COMPLETED'].includes(order.status)"
          @click="openAfterSale"
        >
          申请售后
        </el-button>
        <el-button
          v-if="['RECEIVED', 'COMPLETED'].includes(order.status)"
          type="warning"
          @click="$router.push('/reviews')"
        >
          去评价
        </el-button>
        <el-button @click="$router.push('/aftersales')">我的售后</el-button>
        <el-button @click="$router.push('/orders')">返回列表</el-button>
      </div>
    </el-card>

    <el-card v-if="order" shadow="never" style="border: none; margin-bottom: 14px">
      <h3 class="page-title" style="margin-bottom: 12px">商品清单</h3>
      <el-table :data="order.items">
        <el-table-column label="商品" min-width="260">
          <template #default="{ row }">
            <div style="font-size: 13px">{{ row.productName }}</div>
            <div style="font-size: 12px; color: #9ca3af">{{ row.skuName }}</div>
          </template>
        </el-table-column>
        <el-table-column label="单价" width="100">
          <template #default="{ row }">¥{{ row.unitPrice.toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="数量" width="80" prop="quantity" />
        <el-table-column label="小计" width="110">
          <template #default="{ row }">
            <span class="price">¥{{ row.subtotal.toFixed(2) }}</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card v-if="order" shadow="never" style="border: none; margin-bottom: 14px">
      <h3 class="page-title" style="margin-bottom: 12px">状态流转</h3>
      <el-timeline>
        <el-timeline-item
          v-for="log in logs"
          :key="log.id"
          :timestamp="formatTime(log.createdAt)"
        >
          {{ statusText(log.toStatus) }}
          <span style="color: #9ca3af; font-size: 12px"> · {{ log.reason || '-' }}</span>
        </el-timeline-item>
      </el-timeline>
    </el-card>

    <el-card v-if="shipment" shadow="never" style="border: none">
      <h3 class="page-title" style="margin-bottom: 12px">物流信息</h3>
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="发货单号">
          {{ shipment.shipmentNo }}
        </el-descriptions-item>
        <el-descriptions-item label="物流单号">
          {{ shipment.trackingNo }}
        </el-descriptions-item>
      </el-descriptions>
      <el-timeline style="margin-top: 14px">
        <el-timeline-item
          v-for="t in shipment.tracks"
          :key="t.id"
          :timestamp="formatTime(t.occurredAt)"
        >
          {{ t.context }}
        </el-timeline-item>
      </el-timeline>
    </el-card>

    <!-- 修改收货信息 -->
    <el-dialog v-model="receiverVisible" title="修改收货信息" width="520px">
      <el-form label-width="90px">
        <el-form-item label="收货人">
          <el-input v-model="receiverForm.receiverName" />
        </el-form-item>
        <el-form-item label="联系电话">
          <el-input v-model="receiverForm.receiverPhone" />
        </el-form-item>
        <el-form-item label="收货地址">
          <el-input
            v-model="receiverForm.receiverAddress"
            type="textarea"
            :rows="2"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="receiverVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingReceiver" @click="saveReceiver">
          保存
        </el-button>
      </template>
    </el-dialog>

    <!-- 申请售后 -->
    <el-dialog v-model="afterSaleVisible" title="申请售后" width="520px">
      <el-form label-width="90px">
        <el-form-item label="售后商品">
          <el-select v-model="afterSaleForm.orderItemId" style="width: 100%">
            <el-option
              v-for="i in order?.items ?? []"
              :key="i.id"
              :label="`${i.productName} / ${i.skuName}（可退 ${i.quantity} 件）`"
              :value="i.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="售后类型">
          <el-select v-model="afterSaleForm.type" style="width: 100%">
            <el-option label="仅退款" value="REFUND_ONLY" />
            <el-option label="退货退款" value="RETURN_REFUND" />
            <el-option label="换货" value="EXCHANGE" />
          </el-select>
        </el-form-item>
        <el-form-item label="数量">
          <el-input-number
            v-model="afterSaleForm.quantity"
            :min="1"
            :max="maxReturnQty"
          />
        </el-form-item>
        <el-form-item label="申请原因">
          <el-input
            v-model="afterSaleForm.reason"
            type="textarea"
            :rows="3"
            placeholder="请描述问题原因"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="afterSaleVisible = false">取消</el-button>
        <el-button type="primary" :loading="submittingAfterSale" @click="submitAfterSale">
          提交申请
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import { orderApi, paymentApi, fulfillmentApi, afterSaleApi } from '@/api';

const route = useRoute();
const order = ref<any>(null);
const logs = ref<any[]>([]);
const shipment = ref<any>(null);
const paymentNo = ref((route.query.paymentNo as string) ?? '');
const loading = ref(false);

const STATUS_TEXT: Record<string, string> = {
  PENDING_PAYMENT: '待支付',
  PAID: '已支付',
  PENDING_FULFILLMENT: '待发货',
  FULFILLED: '已出库',
  SHIPPED: '已发货',
  RECEIVED: '已收货',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  CLOSED: '已关闭',
  REFUNDING: '退款中',
  REFUNDED: '已退款',
};
const statusText = (s: string) => STATUS_TEXT[s] ?? s;
const statusType = (s: string) => {
  if (['COMPLETED', 'RECEIVED'].includes(s)) return 'success';
  if (['CANCELLED', 'CLOSED', 'REFUNDED'].includes(s)) return 'info';
  if (['PENDING_PAYMENT', 'REFUNDING'].includes(s)) return 'warning';
  return 'primary';
};
const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    const id = route.params.id as string;
    order.value = await orderApi.detail(id);
    logs.value = (await orderApi.logs(id)) ?? [];
    try {
      shipment.value = await fulfillmentApi.byOrder(id);
    } catch {
      shipment.value = null;
    }
    if (!paymentNo.value) {
      const pays = await paymentApi.list({ orderId: id });
      const pending = (pays?.list ?? []).find(
        (p: any) => p.status === 'PENDING' || p.status === 'PAYING',
      );
      paymentNo.value = pending?.paymentNo ?? '';
    }
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const pay = async () => {
  const data = await paymentApi.create({
    orderId: order.value.id,
    idempotencyKey: `pay-${order.value.id}`,
  });
  paymentNo.value = data.payment.paymentNo;
  ElMessage.success('支付单已创建，可点击"模拟支付成功"完成支付');
};

const mockPay = async () => {
  await paymentApi.mockSuccess(paymentNo.value);
  ElMessage.success('支付成功');
  await load();
};

// ---------------------------------------------------- 修改收货信息
const receiverVisible = ref(false);
const savingReceiver = ref(false);
const receiverForm = ref({
  receiverName: '',
  receiverPhone: '',
  receiverAddress: '',
});

const openReceiver = () => {
  receiverForm.value = {
    receiverName: order.value?.receiver?.name ?? '',
    receiverPhone: order.value?.receiver?.phone ?? '',
    receiverAddress: order.value?.receiver?.address ?? '',
  };
  receiverVisible.value = true;
};

const saveReceiver = async () => {
  savingReceiver.value = true;
  try {
    await orderApi.updateReceiver(order.value.id, receiverForm.value);
    ElMessage.success('收货信息已更新');
    receiverVisible.value = false;
    await load();
  } catch {
    /* 错误已提示 */
  } finally {
    savingReceiver.value = false;
  }
};

// ---------------------------------------------------- 申请售后
const afterSaleVisible = ref(false);
const submittingAfterSale = ref(false);
const afterSaleForm = ref({
  orderItemId: '',
  type: 'REFUND_ONLY',
  quantity: 1,
  reason: '',
});

const maxReturnQty = computed(() => {
  const item = (order.value?.items ?? []).find(
    (i: any) => i.id === afterSaleForm.value.orderItemId,
  );
  return item ? item.quantity : 1;
});

const openAfterSale = () => {
  const first = order.value?.items?.[0];
  afterSaleForm.value = {
    orderItemId: first?.id ?? '',
    type: 'REFUND_ONLY',
    quantity: 1,
    reason: '',
  };
  afterSaleVisible.value = true;
};

const submitAfterSale = async () => {
  submittingAfterSale.value = true;
  try {
    await afterSaleApi.apply({
      orderId: order.value.id,
      orderItemId: afterSaleForm.value.orderItemId,
      type: afterSaleForm.value.type,
      quantity: afterSaleForm.value.quantity,
      reason: afterSaleForm.value.reason,
    });
    ElMessage.success('售后申请已提交');
    afterSaleVisible.value = false;
  } catch {
    /* 错误已提示 */
  } finally {
    submittingAfterSale.value = false;
  }
};
</script>
