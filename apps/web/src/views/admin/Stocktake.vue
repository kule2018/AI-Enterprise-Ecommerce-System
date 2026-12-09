<template>
  <div>
    <BaseTablePage
      title="库存盘点"
      :query="query"
      :total="total"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="仓库">
          <el-select
            v-model="query.warehouseId"
            placeholder="全部"
            clearable
            style="width: 180px"
          >
            <el-option
              v-for="w in warehouses"
              :key="w.id"
              :label="w.name"
              :value="w.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 140px"
          >
            <el-option label="已创建" value="CREATED" />
            <el-option label="盘点中" value="COUNTING" />
            <el-option label="已审核" value="APPROVED" />
          </el-select>
        </el-form-item>
      </template>

      <template #toolbar>
        <el-button type="primary" @click="openCreate">新建盘点</el-button>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="stocktakeNo" label="盘点单号" min-width="180" />
          <el-table-column label="仓库" width="150">
            <template #default="{ row }">{{ warehouseName(row.warehouseId) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="statusType(row.status)">
                {{ STATUS_TEXT[row.status] ?? row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="盘点项数" width="100">
            <template #default="{ row }">{{ (row.items ?? []).length }}</template>
          </el-table-column>
          <el-table-column prop="diffCount" label="差异项数" width="100" />
          <el-table-column prop="diffQuantity" label="差异数量" width="100" />
          <el-table-column label="创建时间" width="170">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="190" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="['CREATED', 'COUNTING'].includes(row.status)"
                link
                type="primary"
                @click="openItems(row)"
              >
                录入实盘
              </el-button>
              <el-button
                v-if="row.status === 'COUNTING'"
                link
                type="warning"
                @click="approve(row)"
              >
                审核通过
              </el-button>
              <el-button link type="info" @click="openItems(row)">明细</el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <!-- 新建盘点 -->
    <el-dialog v-model="createVisible" title="新建盘点单" width="460px">
      <el-form label-width="100px">
        <el-form-item label="仓库" required>
          <el-select v-model="createForm.warehouseId" style="width: 100%">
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
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">
          创建
        </el-button>
      </template>
    </el-dialog>

    <!-- 实盘录入 -->
    <el-dialog v-model="itemsVisible" title="实盘录入" width="720px">
      <el-table :data="items" max-height="420" size="small">
        <el-table-column prop="skuId" label="SKU" min-width="240" />
        <el-table-column label="账面数" width="100">
          <template #default="{ row }">{{ row.bookQty }}</template>
        </el-table-column>
        <el-table-column label="实盘数" width="150">
          <template #default="{ row }">
            <el-input-number
              v-model="row.actualQty"
              :min="0"
              size="small"
              controls-position="right"
              style="width: 110px"
            />
          </template>
        </el-table-column>
        <el-table-column label="差异" width="100">
          <template #default="{ row }">
            <span
              :style="{
                color: (row.actualQty ?? 0) - row.bookQty === 0 ? '#6b7280' : '#e11d48',
              }"
            >
              {{ (row.actualQty ?? 0) - row.bookQty }}
            </span>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="itemsVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="submitItems"
        >
          提交盘点结果
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { inventoryApi } from '@/api';

const list = ref<any[]>([]);
const warehouses = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const submitting = ref(false);
const query = ref<Record<string, any>>({ warehouseId: '', status: '' });
const items = ref<any[]>([]);
const current = ref<any>(null);

const STATUS_TEXT: Record<string, string> = {
  CREATED: '已创建',
  COUNTING: '盘点中',
  APPROVED: '已审核',
};

const statusType = (s: string) => {
  if (s === 'APPROVED') return 'success';
  if (s === 'COUNTING') return 'warning';
  return 'info';
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const warehouseName = (id: string) =>
  warehouses.value.find((w: any) => w.id === id)?.name ?? id ?? '-';

const canSubmit = computed(
  () =>
    items.value.length > 0 &&
    items.value.every((i) => i.actualQty !== null && i.actualQty !== undefined),
);

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await inventoryApi.stocktakes({
      warehouseId: q.warehouseId || undefined,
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
const createForm = ref({ warehouseId: '', remark: '' });

const openCreate = () => {
  createForm.value = { warehouseId: '', remark: '' };
  createVisible.value = true;
};

const submitCreate = async () => {
  if (!createForm.value.warehouseId) {
    ElMessage.warning('请选择仓库');
    return;
  }
  submitting.value = true;
  try {
    await inventoryApi.createStocktake({
      warehouseId: createForm.value.warehouseId,
      remark: createForm.value.remark || undefined,
    });
    ElMessage.success('盘点单已创建，已冻结账面库存快照');
    createVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
  } finally {
    submitting.value = false;
  }
};

const itemsVisible = ref(false);

const openItems = (row: any) => {
  current.value = row;
  items.value = (row.items ?? []).map((i: any) => ({
    ...i,
    actualQty: i.actualQty ?? null,
  }));
  itemsVisible.value = true;
};

const submitItems = async () => {
  submitting.value = true;
  try {
    await inventoryApi.submitStocktake(
      current.value.id,
      items.value.map((i: any) => ({
        skuId: i.skuId,
        actualQty: i.actualQty ?? 0,
      })),
    );
    ElMessage.success('盘点结果已提交，待审核后调整库存');
    itemsVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
  } finally {
    submitting.value = false;
  }
};

const approve = async (row: any) => {
  const remark = await ElMessageBox.prompt('请输入审核备注', '审核盘点单', {
    inputValue: '盘点无误，同意调整',
  }).then((r: any) => r.value);
  await inventoryApi.approveStocktake(row.id, remark);
  ElMessage.success('审核通过，库存已按差异调整');
  onSearch({ ...query.value }, 1, 20);
};
</script>
