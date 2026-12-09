<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">购物车</h3>
      <div class="toolbar-spacer"></div>
      <el-button size="small" @click="toggleAll(true)">全选</el-button>
      <el-button size="small" @click="toggleAll(false)">取消全选</el-button>
      <el-button size="small" type="danger" plain @click="clearCart">清空</el-button>
    </div>

    <el-table :data="cartStore.items" v-loading="loading">
      <el-table-column label="">
        <template #default="{ row }">
          <el-checkbox
            :model-value="row.selected"
            :disabled="!row.available"
            @change="(v: any) => toggle(row.skuId, v)"
          />
        </template>
      </el-table-column>
      <el-table-column label="商品" min-width="320">
        <template #default="{ row }">
          <div style="display: flex; gap: 10px; align-items: center">
            <img
              :src="row.image || placeholder"
              style="width: 56px; height: 56px; object-fit: cover; border-radius: 6px"
            />
            <div>
              <div style="font-size: 13px">{{ row.productName }}</div>
              <div style="font-size: 12px; color: #9ca3af">{{ row.skuName }}</div>
              <el-tag
                v-if="!row.available"
                type="danger"
                size="small"
                effect="plain"
              >
                {{ row.invalidReason }}
              </el-tag>
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="单价" width="110">
        <template #default="{ row }">
          <span class="price">¥{{ row.price.toFixed(2) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="数量" width="150">
        <template #default="{ row }">
          <el-input-number
            :model-value="row.quantity"
            :min="1"
            :max="row.stock || 999"
            size="small"
            @change="(v: any) => updateQty(row.skuId, v)"
          />
        </template>
      </el-table-column>
      <el-table-column label="小计" width="110">
        <template #default="{ row }">
          <span class="price">¥{{ (row.price * row.quantity).toFixed(2) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="90">
        <template #default="{ row }">
          <el-button link type="danger" @click="remove(row.skuId)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !cartStore.items.length" description="购物车是空的" />

    <div
      v-if="cartStore.items.length"
      style="
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 16px;
        margin-top: 16px;
        padding-top: 14px;
        border-top: 1px solid #e5e7eb;
      "
    >
      <span>已选 {{ cartStore.selectedCount }} 件</span>
      <span class="price" style="font-size: 20px">
        合计 ¥{{ selectedTotal.toFixed(2) }}
      </span>
      <el-button
        type="primary"
        size="large"
        :disabled="!cartStore.selectedCount"
        @click="$router.push('/checkout')"
      >
        去结算
      </el-button>
    </div>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { useCartStore } from '@/stores/cart';

const cartStore = useCartStore();
const loading = ref(false);

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#f3f4f6"/></svg>`,
  );

const selectedTotal = computed(() =>
  cartStore.selectedItems.reduce(
    (sum, i) => sum + i.price * i.quantity,
    0,
  ),
);

onMounted(async () => {
  loading.value = true;
  try {
    await cartStore.load();
  } finally {
    loading.value = false;
  }
});

const toggle = (skuId: string, checked: boolean) =>
  cartStore.toggle(skuId, checked);
const toggleAll = (checked: boolean) => cartStore.toggleAll(checked);
const updateQty = (skuId: string, qty: number) =>
  cartStore.updateQuantity(skuId, qty);
const remove = async (skuId: string) => {
  await cartStore.remove(skuId);
  ElMessage.success('已删除');
};
const clearCart = async () => {
  await cartStore.clear();
  ElMessage.success('购物车已清空');
};
</script>
