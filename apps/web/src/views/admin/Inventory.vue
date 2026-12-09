<template>
  <div>
    <el-tabs v-model="activeTab">
      <!-- 仓库 -->
      <el-tab-pane label="仓库管理" name="warehouses">
        <div class="toolbar">
          <h3 class="page-title">仓库列表</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="warehouseDialog = true">新建仓库</el-button>
        </div>
        <div class="table-card">
          <el-table :data="warehouses" v-loading="loading">
            <el-table-column prop="name" label="仓库名称" width="150" />
            <el-table-column prop="code" label="编码" width="130" />
            <el-table-column label="所在地" min-width="180">
              <template #default="{ row }">
                {{ row.province }}{{ row.city }}{{ row.district }}
              </template>
            </el-table-column>
            <el-table-column label="时效" width="90">
              <template #default="{ row }">{{ row.deliveryHours }}h</template>
            </el-table-column>
            <el-table-column label="配送成本" width="110">
              <template #default="{ row }">
                ¥{{ (Number(row.deliveryCost) / 100).toFixed(2) }}
              </template>
            </el-table-column>
            <el-table-column label="优先级" width="90" prop="priority" />
          </el-table>
        </div>
      </el-tab-pane>

      <!-- 库存流水 -->
      <el-tab-pane label="库存流水" name="changes">
        <BaseTablePage
          title="库存变更记录"
          :query="query"
          :total="total"
          @search="onSearch"
        >
          <template #query="{ query }">
            <el-form-item label="SKU">
              <el-input v-model="query.skuId" placeholder="SKU id" clearable style="width: 200px" />
            </el-form-item>
          </template>
          <template #table>
            <el-table :data="list" v-loading="loading">
              <el-table-column prop="skuId" label="SKU" min-width="220" />
              <el-table-column label="类型" width="100">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain">{{ CHANGE_TEXT[row.changeType] ?? row.changeType }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="变动" width="100">
                <template #default="{ row }">
                  <span :style="{ color: row.quantity > 0 ? '#059669' : '#e11d48' }">
                    {{ row.quantity > 0 ? '+' : '' }}{{ row.quantity }}
                  </span>
                </template>
              </el-table-column>
              <el-table-column label="变动前" width="90" prop="beforeQty" />
              <el-table-column label="变动后" width="90" prop="afterQty" />
              <el-table-column prop="bizId" label="关联单据" min-width="180" />
              <el-table-column label="时间" width="170">
                <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
              </el-table-column>
            </el-table>
          </template>
        </BaseTablePage>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="warehouseDialog" title="新建仓库" width="440px">
      <el-form :model="warehouseForm" label-width="90px">
        <el-form-item label="仓库名称" required>
          <el-input v-model="warehouseForm.name" />
        </el-form-item>
        <el-form-item label="编码" required>
          <el-input v-model="warehouseForm.code" />
        </el-form-item>
        <el-form-item label="省份">
          <el-input v-model="warehouseForm.province" />
        </el-form-item>
        <el-form-item label="城市">
          <el-input v-model="warehouseForm.city" />
        </el-form-item>
        <el-form-item label="区县">
          <el-input v-model="warehouseForm.district" />
        </el-form-item>
        <el-form-item label="时效(小时)">
          <el-input-number v-model="warehouseForm.deliveryHours" :min="1" />
        </el-form-item>
        <el-form-item label="配送成本">
          <el-input-number v-model="warehouseForm.deliveryCost" :min="0" :precision="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="warehouseDialog = false">取消</el-button>
        <el-button type="primary" @click="saveWarehouse">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { inventoryApi } from '@/api';

const activeTab = ref('warehouses');
const warehouses = ref<any[]>([]);
const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const warehouseDialog = ref(false);
const query = ref<Record<string, any>>({ skuId: '' });
const warehouseForm = reactive<any>({
  name: '',
  code: '',
  province: '',
  city: '',
  district: '',
  deliveryHours: 24,
  deliveryCost: 10,
});

const CHANGE_TEXT: Record<string, string> = {
  RESERVE: '预占',
  DEDUCT: '实扣',
  RESTORE: '回补',
  RELEASE: '释放',
  ADJUST: '调整',
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const loadWarehouses = async () => {
  loading.value = true;
  try {
    warehouses.value = (await inventoryApi.warehouses()) ?? [];
  } finally {
    loading.value = false;
  }
};

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await inventoryApi.changes({
      skuId: q.skuId || undefined,
      page,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  loadWarehouses();
  onSearch({ ...query.value }, 1, 20);
});

const saveWarehouse = async () => {
  if (!warehouseForm.name || !warehouseForm.code) {
    ElMessage.warning('请填写完整信息');
    return;
  }
  await inventoryApi.createWarehouse(warehouseForm);
  warehouseDialog.value = false;
  ElMessage.success('创建成功');
  loadWarehouses();
};
</script>
