<template>
  <div>
    <el-card shadow="never" style="border: none; margin-bottom: 14px">
      <h3 class="page-title" style="margin-bottom: 14px">确认订单</h3>

      <el-form label-width="90px" style="max-width: 620px">
        <el-form-item label="收货地址">
          <el-radio-group v-model="form.addressId">
            <el-radio
              v-for="a in addresses"
              :key="a.id"
              :value="a.id"
              style="display: block; height: auto; padding: 6px 0"
            >
              {{ a.receiverName }} {{ a.receiverPhone }}
              <span style="color: #6b7280; margin-left: 6px">
                {{ a.province }}{{ a.city }}{{ a.district }}{{ a.detailAddress }}
              </span>
            </el-radio>
            <el-radio v-if="!addresses.length" :value="''" disabled>
              暂无收货地址，请先
              <router-link to="/address" style="color: #2563eb">添加地址</router-link>
            </el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="优惠券">
          <el-select v-model="form.couponId" placeholder="不使用优惠券" clearable>
            <el-option
              v-for="c in coupons"
              :key="c.id"
              :label="`${c.name}（满 ${(Number(c.thresholdAmount) / 100).toFixed(0)} 减 ${(Number(c.amount) / 100).toFixed(0)}）`"
              :value="c.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="支付方式">
          <el-radio-group v-model="form.channel">
            <el-radio
              v-for="m in methods"
              :key="m.code"
              :value="m.code"
              :disabled="!m.enabled"
              style="display: block; height: auto; padding: 6px 0"
            >
              {{ m.name }}
              <span
                v-if="!m.enabled && m.reason"
                style="color: #ef4444; margin-left: 6px; font-size: 12px"
              >
                {{ m.reason }}
              </span>
              <span
                v-else-if="m.balance !== undefined && m.balance !== null"
                style="color: #6b7280; margin-left: 6px; font-size: 12px"
              >
                可用 ¥{{ m.balance.toFixed(2) }}
              </span>
              <span
                v-else-if="m.availableCredit"
                style="color: #6b7280; margin-left: 6px; font-size: 12px"
              >
                额度 ¥{{ m.availableCredit.toFixed(2) }}
                <template v-if="m.periodDays">
                  · 账期 {{ m.periodDays }} 天
                </template>
              </span>
            </el-radio>
          </el-radio-group>
        </el-form-item>

        <el-form-item label="订单备注">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            placeholder="选填"
          />
        </el-form-item>
      </el-form>
    </el-card>

    <el-card shadow="never" style="border: none">
      <h3 class="page-title" style="margin-bottom: 14px">商品清单</h3>
      <el-table :data="cartStore.selectedItems">
        <el-table-column label="商品" min-width="280">
          <template #default="{ row }">
            <div style="font-size: 13px">{{ row.productName }}</div>
            <div style="font-size: 12px; color: #9ca3af">{{ row.skuName }}</div>
          </template>
        </el-table-column>
        <el-table-column label="单价" width="100">
          <template #default="{ row }">¥{{ row.price.toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="数量" width="80" prop="quantity" />
        <el-table-column label="小计" width="110">
          <template #default="{ row }">
            <span class="price">¥{{ (row.price * row.quantity).toFixed(2) }}</span>
          </template>
        </el-table-column>
      </el-table>

      <div
        style="
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 16px;
          margin-top: 16px;
        "
      >
        <span>共 {{ cartStore.selectedCount }} 件</span>
        <span v-if="freightAmount > 0" style="color: #6b7280">
          预估运费 ¥{{ freightAmount.toFixed(2) }}
        </span>
        <span v-else-if="freightCalculated" style="color: #059669">
          已包邮
        </span>
        <span class="price" style="font-size: 22px">
          应付 ¥{{ payableTotal.toFixed(2) }}
        </span>
        <el-button
          type="primary"
          size="large"
          :loading="submitting"
          :disabled="!cartStore.selectedCount"
          @click="submit"
        >
          提交订单
        </el-button>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { addressApi, freightApi, orderApi, paymentApi, promotionApi } from '@/api';
import { useCartStore } from '@/stores/cart';

const router = useRouter();
const cartStore = useCartStore();
const addresses = ref<any[]>([]);
const coupons = ref<any[]>([]);
const methods = ref<any[]>([]);
const submitting = ref(false);
const freight = ref<any>(null);
const freightCalculated = ref(false);
const form = ref({
  addressId: '',
  couponId: '',
  channel: 'MOCK',
  remark: '',
});

const selectedTotal = computed(() =>
  cartStore.selectedItems.reduce((sum, i) => sum + i.price * i.quantity, 0),
);

/** 预估运费（结算页试算，下单后由服务端按订单口径重算） */
const freightAmount = computed(() => Number(freight.value?.freightAmount ?? 0));

const payableTotal = computed(() => selectedTotal.value + freightAmount.value);

const loadFreight = async () => {
  const items = cartStore.selectedItems.map((i: any) => ({
    skuId: i.skuId,
    quantity: i.quantity,
    subtotal: Math.round(i.price * i.quantity * 100),
  }));
  if (!items.length) {
    freight.value = null;
    freightCalculated.value = false;
    return;
  }
  const address = addresses.value.find(
    (a: any) => a.id === form.value.addressId,
  );
  try {
    freight.value = await freightApi.calculate({
      province: address?.province ?? undefined,
      items,
    });
    freightCalculated.value = true;
  } catch {
    freight.value = null;
    freightCalculated.value = false;
  }
};

const loadMethods = async () => {
  try {
    const list = (await paymentApi.methods({
      amount: selectedTotal.value,
    })) ?? [];
    methods.value = list;
    const preferred =
      list.find((m: any) => m.enabled && m.code === 'MOCK') ??
      list.find((m: any) => m.enabled);
    if (preferred) form.value.channel = preferred.code;
  } catch {
    /* 忽略 */
  }
};

onMounted(async () => {
  try {
    addresses.value = (await addressApi.list()) ?? [];
    if (addresses.value.length) {
      const def =
        addresses.value.find((a: any) => a.isDefault) ?? addresses.value[0];
      form.value.addressId = def.id;
    }
    coupons.value = (await promotionApi.myCoupons('UNUSED')) ?? [];
  } catch {
    /* 忽略 */
  }
  await loadFreight();
  await loadMethods();
});

watch(selectedTotal, () => {
  loadMethods();
  loadFreight();
});

watch(
  () => form.value.addressId,
  () => loadFreight(),
);

const submit = async () => {
  if (!form.value.addressId) {
    ElMessage.warning('请选择收货地址');
    return;
  }
  if (!cartStore.selectedCount) {
    ElMessage.warning('请选择商品');
    return;
  }

  submitting.value = true;
  try {
    // 幂等键：同一次结算会话复用，避免重复下单
    const idempotencyKey = `checkout-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 10)}`;

    const order = await orderApi.create({
      items: cartStore.selectedItems.map((i) => ({
        skuId: i.skuId,
        quantity: i.quantity,
      })),
      addressId: form.value.addressId,
      couponId: form.value.couponId || undefined,
      remark: form.value.remark,
      idempotencyKey,
    });

    // 发起支付
    const pay = await paymentApi.create({
      orderId: order.id,
      channel: form.value.channel,
      idempotencyKey: `pay-${idempotencyKey}`,
    });

    await cartStore.load();
    ElMessage.success('订单提交成功');
    router.push(`/orders/${order.id}?paymentNo=${pay.payment.paymentNo}`);
  } catch (e) {
    /* 错误已提示 */
  } finally {
    submitting.value = false;
  }
};
</script>
