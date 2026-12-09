<template>
  <div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="优惠券" name="coupons">
        <div class="toolbar">
          <h3 class="page-title">优惠券列表</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="couponDialog = true">新建优惠券</el-button>
        </div>
        <div class="table-card">
          <el-table :data="coupons" v-loading="loading">
            <el-table-column prop="name" label="名称" min-width="180" />
            <el-table-column label="类型" width="120">
              <template #default="{ row }">{{ COUPON_TYPE[row.type] ?? row.type }}</template>
            </el-table-column>
            <el-table-column label="优惠" width="130">
              <template #default="{ row }">
                <span v-if="row.type === 'DISCOUNT'">{{ (100 - row.discountRate) / 10 }} 折</span>
                <span v-else class="price">¥{{ (Number(row.amount) / 100).toFixed(2) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="门槛" width="120">
              <template #default="{ row }">
                ¥{{ (Number(row.thresholdAmount) / 100).toFixed(2) }}
              </template>
            </el-table-column>
            <el-table-column label="发放/总量" width="110">
              <template #default="{ row }">{{ row.issuedQuantity }}/{{ row.totalQuantity }}</template>
            </el-table-column>
            <el-table-column label="已使用" width="90" prop="usedQuantity" />
          </el-table>
        </div>
      </el-tab-pane>

      <el-tab-pane label="促销活动" name="activities">
        <div class="toolbar">
          <h3 class="page-title">促销活动</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="activityDialog = true">新建活动</el-button>
        </div>
        <div class="table-card">
          <el-table :data="activities" v-loading="loading">
            <el-table-column prop="name" label="活动名称" min-width="200" />
            <el-table-column label="类型" width="140">
              <template #default="{ row }">{{ ACT_TYPE[row.type] ?? row.type }}</template>
            </el-table-column>
            <el-table-column label="门槛" width="120">
              <template #default="{ row }">
                ¥{{ (Number(row.thresholdAmount) / 100).toFixed(2) }}
              </template>
            </el-table-column>
            <el-table-column label="优惠" width="130">
              <template #default="{ row }">
                <span v-if="row.type === 'BATCH_DISCOUNT' || row.type === 'MEMBER_PRICE'">
                  {{ (100 - row.discountRate) / 10 }} 折
                </span>
                <span v-else class="price">
                  -¥{{ (Number(row.reductionAmount) / 100).toFixed(2) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="有效期" min-width="280">
              <template #default="{ row }">
                {{ formatTime(row.startAt) }} ~ {{ formatTime(row.endAt) }}
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <el-tab-pane label="用户券" name="userCoupons">
        <div class="table-card">
          <el-table :data="userCoupons" v-loading="loading">
            <el-table-column prop="name" label="名称" min-width="180" />
            <el-table-column label="优惠" width="120">
              <template #default="{ row }">
                <span v-if="row.type === 'DISCOUNT'">{{ (100 - row.discountRate) / 10 }} 折</span>
                <span v-else class="price">¥{{ (Number(row.amount) / 100).toFixed(2) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag size="small">{{ COUPON_STATUS[row.status] ?? row.status }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="有效期" width="180">
              <template #default="{ row }">{{ formatTime(row.expireAt) }}</template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="couponDialog" title="新建优惠券" width="460px">
      <el-form :model="couponForm" label-width="90px">
        <el-form-item label="名称" required>
          <el-input v-model="couponForm.name" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="couponForm.type" style="width: 100%">
            <el-option label="满减券" value="FULL_REDUCTION" />
            <el-option label="折扣券" value="DISCOUNT" />
            <el-option label="固定金额券" value="FIXED" />
          </el-select>
        </el-form-item>
        <el-form-item label="优惠金额">
          <el-input-number v-model="couponForm.amount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="折扣率" v-if="couponForm.type === 'DISCOUNT'">
          <el-input-number v-model="couponForm.discountRate" :min="1" :max="99" />
        </el-form-item>
        <el-form-item label="使用门槛">
          <el-input-number v-model="couponForm.thresholdAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="发放总量">
          <el-input-number v-model="couponForm.totalQuantity" :min="1" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="couponDialog = false">取消</el-button>
        <el-button type="primary" @click="saveCoupon">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="activityDialog" title="新建促销活动" width="460px">
      <el-form :model="activityForm" label-width="90px">
        <el-form-item label="名称" required>
          <el-input v-model="activityForm.name" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="activityForm.type" style="width: 100%">
            <el-option label="满减" value="FULL_REDUCTION" />
            <el-option label="限时折扣" value="LIMITED_TIME" />
            <el-option label="批量折扣" value="BATCH_DISCOUNT" />
            <el-option label="会员价" value="MEMBER_PRICE" />
          </el-select>
        </el-form-item>
        <el-form-item label="门槛">
          <el-input-number v-model="activityForm.thresholdAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="优惠金额">
          <el-input-number v-model="activityForm.reductionAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="折扣率">
          <el-input-number v-model="activityForm.discountRate" :min="1" :max="99" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="activityDialog = false">取消</el-button>
        <el-button type="primary" @click="saveActivity">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { promotionApi } from '@/api';

const activeTab = ref('coupons');
const coupons = ref<any[]>([]);
const activities = ref<any[]>([]);
const userCoupons = ref<any[]>([]);
const loading = ref(false);
const couponDialog = ref(false);
const activityDialog = ref(false);

const couponForm = reactive<any>({
  name: '',
  type: 'FULL_REDUCTION',
  amount: 0,
  discountRate: 90,
  thresholdAmount: 0,
  totalQuantity: 100,
});
const activityForm = reactive<any>({
  name: '',
  type: 'FULL_REDUCTION',
  thresholdAmount: 0,
  reductionAmount: 0,
  discountRate: 90,
});

const COUPON_TYPE: Record<string, string> = {
  FULL_REDUCTION: '满减券',
  DISCOUNT: '折扣券',
  FIXED: '固定金额券',
};
const ACT_TYPE: Record<string, string> = {
  FULL_REDUCTION: '满减',
  LIMITED_TIME: '限时折扣',
  BATCH_DISCOUNT: '批量折扣',
  MEMBER_PRICE: '会员价',
};
const COUPON_STATUS: Record<string, string> = {
  UNUSED: '未使用',
  LOCKED: '锁定中',
  USED: '已使用',
  EXPIRED: '已过期',
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const load = async () => {
  loading.value = true;
  try {
    coupons.value = (await promotionApi.coupons()) ?? [];
    activities.value = (await promotionApi.activities()) ?? [];
    userCoupons.value = (await promotionApi.myCoupons()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const saveCoupon = async () => {
  if (!couponForm.name) {
    ElMessage.warning('请填写名称');
    return;
  }
  await promotionApi.createCoupon(couponForm);
  couponDialog.value = false;
  ElMessage.success('创建成功');
  load();
};

const saveActivity = async () => {
  if (!activityForm.name) {
    ElMessage.warning('请填写名称');
    return;
  }
  await promotionApi.createActivity(activityForm);
  activityDialog.value = false;
  ElMessage.success('创建成功');
  load();
};
</script>
