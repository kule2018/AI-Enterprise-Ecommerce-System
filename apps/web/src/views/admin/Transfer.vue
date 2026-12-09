<template>
  <div>
    <BaseTablePage
      title="库存调拨"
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
            <el-option label="已创建" value="CREATED" />
            <el-option label="运输中" value="IN_TRANSIT" />
            <el-option label="已收货" value="RECEIVED" />
            <el-option label="已取消" value="CANCELLED" />
          </el-select>
        </el-form-item>
      </template>

      <template #toolbar>
        <el-button type="primary" @click="openCreate">新建调拨</el-button>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="transferNo" label="调拨单号" min-width="180" />
          <el-table-column label="调出仓 → 调入仓" min-width="220">
            <template #default="{ row }">
              {{ warehouseName(row.fromWarehouseId) }} →
              {{ warehouseName(row.toWarehouseId) }}
            </template>
          </el-table-column>
          <el-table-column label="明细" min-width="220">
            <template #default="{ row }">
              <div
                v-for="(i, idx) in row.items ?? []"
                :key="idx"
                style="font-size: 12px; color: #6b7280"
              >
                {{ i.skuId }} × {{ i.quantity }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="statusType(row.status)">
                {{ STATUS_TEXT[row.status] ?? row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="出库时间" width="170">
            <template #default="{ row }">{{ formatTime(row.dispatchedAt) }}</template>
          </el-table-column>
          <el-table-column label="入库时间" width="170">
            <template #default="{ row }">{{ formatTime(row.receivedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="180" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.status === 'CREATED'"
                link
                type="primary"
                @click="dispatch(row)"
              >
                出库
              </el-button>
              <el-button
                v-if="row.status === 'IN_TRANSIT'"
                link
                type="warning"
                @click="receive(row)"
              >
                入库
              </el-button>
              <el-button
                v-if="['CREATED', 'IN_TRANSIT'].includes(row.status)"
                link
                type="danger"
                @click="cancel(row)"
              >
                取消
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <!-- 新建调拨 -->
    <el-dialog v-model="createVisible" title="新建调拨单" width="640px">
      <el-form label-width="100px">
        <el-form-item label="调出仓" required>
          <el-select v-model="createForm.fromWarehouseId" style="width: 100%">
            <el-option
              v-for="w in warehouses"
              :key="w.id"
              :label="`${w.name}（${w.code}）`"
              :value="w.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="调入仓" required>
          <el-select v-model="createForm.toWarehouseId" style="width: 100%">
            <el-option
              v-for="w in warehouses"
              :key="w.id"
              :label="`${w.name}（${w.code}）`"
              :value="w.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="createForm.remark"
            type="textarea"
            :rows="2"
            placeholder="选填"
          />
        </el-form-item>
        <el-form-item label="调拨明细">
          <el-table :data="createForm.items" size="small">
            <el-table-column label="SKU" min-width="260">
              <template #default="{ row }">
                <el-input v-model="row.skuId" placeholder="SKU ID" />
              </template>
            </el-table-column>
            <el-table-column label="数量" width="160">
              <template #default="{ row }">
                <el-input-number
                  v-model="row.quantity"
                  :min="1"
                  size="small"
                  controls-position="right"
                  style="width: 110px"
                />
              </template>
            </el-table-column>
            <el-table-column width="70">
              <template #default="{ $index }">
                <el-button link type="danger" @click="removeItem($index)">
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-button
            link
            type="primary"
            style="margin-top: 6px"
            @click="addItem"
          >
            + 添加明细
          </el-button>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">
          创建
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { inventoryApi } from '@/api';

const list = ref<any[]>([]);
const warehouses = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const submitting = ref(false);
const query = ref<Record<string, any>>({ status: '' });

const STATUS_TEXT: Record<string, string> = {
  CREATED: '已创建',
  IN_TRANSIT: '运输中',
  RECEIVED: '已收货',
  CANCELLED: '已取消',
};

const statusType = (s: string) => {
  if (s === 'RECEIVED') return 'success';
  if (s === 'CANCELLED') return 'info';
  if (s === 'IN_TRANSIT') return 'warning';
  return 'primary';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const warehouseName = (id: string) =>
  warehouses.value.find((w: any) => w.id === id)?.name ?? id ?? '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await inventoryApi.transfers({
      status: q.status || undefined,
      page,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(async () => {
  try {
    warehouses.value = (await inventoryApi.warehouses()) ?? [];
  } catch {
    /* 忽略 */
  }
  await onSearch({ ...query.value }, 1, 20);
});

const createVisible = ref(false);
const createForm = ref<any>({
  fromWarehouseId: '',
  toWarehouseId: '',
  remark: '',
  items: [] as any[],
});

const openCreate = () => {
  createForm.value = {
    fromWarehouseId: '',
    toWarehouseId: '',
    remark: '',
    items: [{ skuId: '', quantity: 1 }],
  };
  createVisible.value = true;
};

const addItem = () => {
  createForm.value.items.push({ skuId: '', quantity: 1 });
};

const removeItem = (index: number) => {
  createForm.value.items.splice(index, 1);
};

const submitCreate = async () => {
  const form = createForm.value;
  if (!form.fromWarehouseId || !form.toWarehouseId) {
    ElMessage.warning('请选择调出仓与调入仓');
    return;
  }
  if (form.fromWarehouseId === form.toWarehouseId) {
    ElMessage.warning('调出仓与调入仓不能相同');
    return;
  }
  const items = form.items.filter((i: any) => i.skuId);
  if (!items.length) {
    ElMessage.warning('请填写调拨明细');
    return;
  }
  submitting.value = true;
  try {
    await inventoryApi.createTransfer({
      fromWarehouseId: form.fromWarehouseId,
      toWarehouseId: form.toWarehouseId,
      items: items.map((i: any) => ({
        skuId: i.skuId,
        quantity: i.quantity,
      })),
      remark: form.remark || undefined,
    });
    ElMessage.success('调拨单已创建');
    createVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
  } finally {
    submitting.value = false;
  }
};

const dispatch = async (row: any) => {
  await ElMessageBox.confirm(
    '出库后将扣减调出仓库存，确认继续？',
    '出库确认',
    { type: 'warning' },
  );
  await inventoryApi.dispatchTransfer(row.id);
  ElMessage.success('已出库，库存已扣减');
  onSearch({ ...query.value }, 1, 20);
};

const receive = async (row: any) => {
  await ElMessageBox.confirm('确认入库？库存将增加至调入仓。', '入库确认');
  await inventoryApi.receiveTransfer(row.id);
  ElMessage.success('已入库');
  onSearch({ ...query.value }, 1, 20);
};

const cancel = async (row: any) => {
  const remark = await ElMessageBox.prompt('请输入取消原因', '取消调拨', {
    inputValue: '计划取消',
  }).then((r: any) => r.value);
  await inventoryApi.cancelTransfer(row.id, remark);
  ElMessage.success('已取消，已出库部分自动回补库存');
  onSearch({ ...query.value }, 1, 20);
};
</script>
