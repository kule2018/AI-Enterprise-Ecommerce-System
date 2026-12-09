<template>
  <div>
    <BaseTablePage
      title="库存预警"
      :query="query"
      :total="total"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="级别">
          <el-select v-model="query.level" placeholder="全部" clearable style="width: 140px">
            <el-option label="预警" value="WARN" />
            <el-option label="强提醒" value="CRITICAL" />
          </el-select>
        </el-form-item>
      </template>

      <template #toolbar>
        <el-button type="primary" @click="loadSuggestions">补货建议</el-button>
      </template>

      <template #table>
        <el-row :gutter="16" class="summary-row">
          <el-col :span="8">
            <el-card shadow="never"><div class="stat"><span>预警数</span><strong>{{ summary.warnCount }}</strong></div></el-card>
          </el-col>
          <el-col :span="8">
            <el-card shadow="never"><div class="stat"><span>强提醒数</span><strong class="danger">{{ summary.criticalCount }}</strong></div></el-card>
          </el-col>
          <el-col :span="8">
            <el-card shadow="never"><div class="stat"><span>SKU 数</span><strong>{{ summary.totalSkuCount }}</strong></div></el-card>
          </el-col>
        </el-row>

        <el-table :data="list" v-loading="loading" size="small">
          <el-table-column label="商品" min-width="180">
            <template #default="{ row }">
              <div>{{ row.skuName }}</div>
              <div class="muted">{{ row.specs }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="warehouseName" label="仓库" width="140" />
          <el-table-column prop="available" label="可用量" width="100" />
          <el-table-column prop="warningStock" label="预警库存" width="100" />
          <el-table-column prop="safetyStock" label="安全库存" width="100" />
          <el-table-column prop="gap" label="缺口" width="100" />
          <el-table-column label="级别" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="row.level === 'CRITICAL' ? 'danger' : 'warning'">
                {{ row.level === 'CRITICAL' ? '强提醒' : '预警' }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <el-dialog v-model="suggestVisible" title="补货建议" width="860px">
      <el-table :data="suggestions" size="small" v-loading="suggestLoading">
        <el-table-column prop="skuName" label="SKU" min-width="160" />
        <el-table-column prop="warehouseId" label="仓库 ID" width="160" />
        <el-table-column prop="available" label="可用量" width="90" />
        <el-table-column prop="avgDailySales" label="日均销量" width="100" />
        <el-table-column prop="leadTimeDays" label="提前期(天)" width="100" />
        <el-table-column prop="inTransitAmount" label="在途量" width="90" />
        <el-table-column prop="suggestQty" label="建议补货量" width="110">
          <template #default="{ row }"><strong class="primary">{{ row.suggestQty }}</strong></template>
        </el-table-column>
        <el-table-column label="级别" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.level === 'CRITICAL' ? 'danger' : 'warning'">{{ row.level }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
      <template #footer><el-button @click="suggestVisible = false">关闭</el-button></template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import BaseTablePage from '@/components/BaseTablePage.vue';
import { inventoryWarningApi } from '@/api';

const query = reactive({ level: '' });
const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const summary = ref({ warnCount: 0, criticalCount: 0, totalSkuCount: 0 });
const suggestVisible = ref(false);
const suggestLoading = ref(false);
const suggestions = ref<any[]>([]);

const fetchList = async (q: any, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const result = await inventoryWarningApi.list({ ...q, page, pageSize });
    list.value = Array.isArray(result) ? result : (result?.list ?? []);
    total.value = result?.total ?? list.value.length;
  } finally {
    loading.value = false;
  }
};

const onSearch = (q: any, page: number, pageSize: number) => fetchList(q, page, pageSize);

const loadSuggestions = async () => {
  suggestVisible.value = true;
  suggestLoading.value = true;
  try {
    const result = await inventoryWarningApi.replenishment();
    suggestions.value = Array.isArray(result) ? result : (result?.list ?? []);
  } finally {
    suggestLoading.value = false;
  }
};

onMounted(async () => {
  await fetchList(query, 1, 20);
  try {
    summary.value = await inventoryWarningApi.summary();
  } catch {
    // 汇总失败不影响主列表
  }
});
</script>

<style scoped>
.summary-row { margin-bottom: 16px; }
.stat { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; }
.stat strong { font-size: 22px; }
.stat .danger { color: #f56c6c; }
.stat .primary { color: #409eff; }
.muted { color: #909399; font-size: 12px; }
</style>
