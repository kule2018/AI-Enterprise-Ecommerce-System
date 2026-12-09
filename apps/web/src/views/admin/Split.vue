<template>
  <div>
    <div class="toolbar"><h3 class="page-title">分账管理</h3></div>
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="分账记录" name="records">
        <el-table :data="records" v-loading="loading" size="small">
          <el-table-column prop="orderNo" label="订单号" min-width="180" />
          <el-table-column label="实付金额" width="120">
            <template #default="{ row }">{{ formatMoney(row.payAmount) }}</template>
          </el-table-column>
          <el-table-column label="层级" width="100">
            <template #default="{ row }">{{ levelText(row.level) }}</template>
          </el-table-column>
          <el-table-column label="接收方" width="140">
            <template #default="{ row }">{{ row.receiverType }}{{ row.receiverId ? `(${row.receiverId.slice(0, 6)})` : '' }}</template>
          </el-table-column>
          <el-table-column label="比例" width="90">
            <template #default="{ row }">{{ (row.ratio / 100).toFixed(2) }}%</template>
          </el-table-column>
          <el-table-column label="分账金额" width="120">
            <template #default="{ row }"><strong>{{ formatMoney(row.amount) }}</strong></template>
          </el-table-column>
          <el-table-column label="规则版本" width="90">
            <template #default="{ row }">v{{ row.ruleVersion }}</template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'CONFIRMED' ? 'success' : 'warning'">
                {{ row.status === 'CONFIRMED' ? '已确认' : '待确认' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="确认时间" width="170">
            <template #default="{ row }">{{ formatTime(row.confirmAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="row.status === 'CONFIRMED'" @click="confirm(row)">确认分账</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="pagination-bar">
          <el-pagination
            v-model:current-page="page"
            :page-size="pageSize"
            :total="total"
            layout="total, prev, pager, next"
            @current-change="loadRecords"
          />
        </div>
      </el-tab-pane>

      <el-tab-pane label="分账规则" name="rules">
        <div class="tab-toolbar"><el-button type="primary" @click="ruleVisible = true">新增规则版本</el-button></div>
        <el-table :data="rules" size="small" v-loading="ruleLoading">
          <el-table-column label="层级" width="120">
            <template #default="{ row }">{{ levelText(row.level) }}</template>
          </el-table-column>
          <el-table-column prop="receiverType" label="接收方类型" width="130" />
          <el-table-column label="比例" width="100">
            <template #default="{ row }">{{ (row.ratio / 100).toFixed(2) }}%</template>
          </el-table-column>
          <el-table-column prop="priority" label="优先级" width="90" />
          <el-table-column label="版本" width="80">
            <template #default="{ row }">v{{ row.ruleVersion }}</template>
          </el-table-column>
          <el-table-column label="生效时间" width="170">
            <template #default="{ row }">{{ formatTime(row.effectiveFrom) }}</template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status }}</el-tag>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="ruleVisible" title="新增分账规则版本" width="520px">
      <el-form label-width="120px">
        <el-form-item label="层级" required>
          <el-select v-model="ruleForm.level" style="width: 100%">
            <el-option label="平台" value="PLATFORM" />
            <el-option label="一级经销商" value="L1" />
            <el-option label="二级经销商" value="L2" />
            <el-option label="终端渠道" value="CHANNEL" />
          </el-select>
        </el-form-item>
        <el-form-item label="接收方类型" required>
          <el-select v-model="ruleForm.receiverType" style="width: 100%">
            <el-option label="平台" value="PLATFORM" />
            <el-option label="商家" value="MERCHANT" />
            <el-option label="经销商" value="DEALER" />
          </el-select>
        </el-form-item>
        <el-form-item label="比例(%)" required>
          <el-input-number v-model="ruleForm.ratioPercent" :min="0" :max="100" :precision="2" style="width: 100%" />
        </el-form-item>
        <el-form-item label="优先级">
          <el-input-number v-model="ruleForm.priority" :min="1" :max="999" style="width: 100%" />
        </el-form-item>
        <el-form-item label="接收方 ID">
          <el-input v-model="ruleForm.receiverId" placeholder="平台主体可留空" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ruleVisible = false">取消</el-button>
        <el-button type="primary" :loading="ruleSubmitting" @click="submitRule">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { splitApi } from '@/api';

const activeTab = ref('records');
const records = ref<any[]>([]);
const rules = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;
const loading = ref(false);
const ruleLoading = ref(false);
const ruleVisible = ref(false);
const ruleSubmitting = ref(false);

const ruleForm = reactive({ level: 'L1', receiverType: 'DEALER', ratioPercent: 0, priority: 100, receiverId: '' });

const LEVEL_TEXT: Record<string, string> = {
  PLATFORM: '平台', L1: '一级经销商', L2: '二级经销商', CHANNEL: '终端渠道',
};
const levelText = (level: string) => LEVEL_TEXT[level] ?? level;
const formatMoney = (cents?: any) => {
  const n = Number(cents ?? 0);
  return `¥${(n / 100).toFixed(2)}`;
};
const formatTime = (v?: string) => (v ? new Date(v).toLocaleString('zh-CN') : '-');

const loadRecords = async () => {
  loading.value = true;
  try {
    const result = await splitApi.list({ page: page.value, pageSize });
    records.value = Array.isArray(result) ? result : (result?.list ?? []);
    total.value = result?.total ?? records.value.length;
  } finally {
    loading.value = false;
  }
};

const loadRules = async () => {
  ruleLoading.value = true;
  try {
    const result = await splitApi.rules();
    rules.value = Array.isArray(result) ? result : (result?.list ?? []);
  } finally {
    ruleLoading.value = false;
  }
};

onMounted(() => { loadRecords(); loadRules(); });

const confirm = async (row: any) => {
  await ElMessageBox.confirm(`确认订单 ${row.orderNo} 的分账？`, '提示', { type: 'warning' });
  await splitApi.confirm({ orderId: row.orderId });
  ElMessage.success('已确认');
  await loadRecords();
};

const submitRule = async () => {
  ruleSubmitting.value = true;
  try {
    // 前端百分比 → 后端基点整数（10000 = 100%）
    await splitApi.upsertRule({
      level: ruleForm.level,
      receiverType: ruleForm.receiverType,
      ratio: Math.round(ruleForm.ratioPercent * 100),
      priority: ruleForm.priority,
      receiverId: ruleForm.receiverId || null,
    });
    ruleVisible.value = false;
    ElMessage.success('规则版本已创建');
    await loadRules();
  } finally {
    ruleSubmitting.value = false;
  }
};
</script>

<style scoped>
.toolbar { display: flex; align-items: center; margin-bottom: 12px; }
.page-title { margin: 0; font-size: 18px; }
.tab-toolbar { margin-bottom: 12px; text-align: right; }
.pagination-bar { margin-top: 16px; text-align: right; }
</style>
