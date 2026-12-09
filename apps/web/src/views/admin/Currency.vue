<template>
  <div>
    <div class="toolbar"><h3 class="page-title">多币种与税费</h3></div>
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="汇率管理" name="rates">
        <div class="tab-toolbar"><el-button type="primary" @click="rateVisible = true">维护汇率</el-button></div>
        <el-table :data="rates" size="small" v-loading="loading">
          <el-table-column prop="baseCurrency" label="基准币种" width="110" />
          <el-table-column prop="quoteCurrency" label="目标币种" width="110" />
          <el-table-column prop="rate" label="汇率" width="140" />
          <el-table-column label="生效时间" width="170">
            <template #default="{ row }">{{ formatTime(row.effectiveAt) }}</template>
          </el-table-column>
          <el-table-column prop="source" label="来源" width="120" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status }}</el-tag>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="税费规则" name="tax">
        <div class="tab-toolbar"><el-button type="primary" @click="taxVisible = true">维护税费规则</el-button></div>
        <el-table :data="taxRules" size="small">
          <el-table-column prop="taxType" label="税种" width="120" />
          <el-table-column prop="regions" label="适用地区" min-width="160" />
          <el-table-column label="起征额" width="120">
            <template #default="{ row }">{{ formatMoney(row.thresholdAmount, row.currency) }}</template>
          </el-table-column>
          <el-table-column label="税率" width="100">
            <template #default="{ row }">{{ (row.rate / 100).toFixed(2) }}%</template>
          </el-table-column>
          <el-table-column label="固定附加" width="120">
            <template #default="{ row }">{{ formatMoney(row.fixedAmount, row.currency) }}</template>
          </el-table-column>
          <el-table-column prop="currency" label="币种" width="80" />
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="换算试算" name="convert">
        <el-card shadow="never" style="max-width: 560px">
          <el-form label-width="110px">
            <el-form-item label="金额(最小单位)">
              <el-input-number v-model="convertForm.amount" :min="0" :precision="0" style="width: 100%" />
            </el-form-item>
            <el-form-item label="源币种">
              <el-select v-model="convertForm.from" style="width: 100%">
                <el-option v-for="c in currencies" :key="c.code" :label="`${c.code} (${c.minorUnits}位)`" :value="c.code" />
              </el-select>
            </el-form-item>
            <el-form-item label="目标币种">
              <el-select v-model="convertForm.to" style="width: 100%">
                <el-option v-for="c in currencies" :key="c.code" :label="c.code" :value="c.code" />
              </el-select>
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="doConvert">换算</el-button>
            </el-form-item>
          </el-form>
          <el-alert v-if="convertResult" type="success" :closable="false">
            <div>换算结果：<strong>{{ convertResult.amount }}</strong> {{ convertResult.to }}</div>
            <div>使用汇率：{{ convertResult.rate }}（汇率 ID：{{ convertResult.rateId ?? '同币种' }}）</div>
            <div>换算时间：{{ convertResult.convertedAt }}</div>
          </el-alert>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="rateVisible" title="维护汇率" width="480px">
      <el-form label-width="110px">
        <el-form-item label="基准币种" required><el-input v-model="rateForm.baseCurrency" placeholder="CNY" /></el-form-item>
        <el-form-item label="目标币种" required><el-input v-model="rateForm.quoteCurrency" placeholder="USD" /></el-form-item>
        <el-form-item label="汇率" required><el-input v-model="rateForm.rate" placeholder="如 0.14" /></el-form-item>
        <el-form-item label="来源"><el-input v-model="rateForm.source" placeholder="MANUAL" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rateVisible = false">取消</el-button>
        <el-button type="primary" @click="submitRate">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="taxVisible" title="维护税费规则" width="520px">
      <el-form label-width="110px">
        <el-form-item label="税种" required>
          <el-select v-model="taxForm.taxType" style="width: 100%">
            <el-option label="关税" value="DUTY" />
            <el-option label="增值税" value="VAT" />
            <el-option label="处理费" value="HANDLING" />
          </el-select>
        </el-form-item>
        <el-form-item label="适用地区"><el-input v-model="taxForm.regions" placeholder="逗号分隔，* 表示全部" /></el-form-item>
        <el-form-item label="起征额(分)"><el-input-number v-model="taxForm.thresholdAmount" :min="0" :precision="0" style="width: 100%" /></el-form-item>
        <el-form-item label="税率(基点)"><el-input-number v-model="taxForm.rate" :min="0" :max="10000" :precision="0" style="width: 100%" /></el-form-item>
        <el-form-item label="固定附加(分)"><el-input-number v-model="taxForm.fixedAmount" :min="0" :precision="0" style="width: 100%" /></el-form-item>
        <el-form-item label="币种"><el-input v-model="taxForm.currency" placeholder="CNY" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="taxVisible = false">取消</el-button>
        <el-button type="primary" @click="submitTax">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { currencyApi } from '@/api';

const activeTab = ref('rates');
const loading = ref(false);
const rates = ref<any[]>([]);
const taxRules = ref<any[]>([]);
const currencies = ref<any[]>([]);
const rateVisible = ref(false);
const taxVisible = ref(false);
const convertResult = ref<any>(null);

const rateForm = reactive({ baseCurrency: 'CNY', quoteCurrency: 'USD', rate: '', source: 'MANUAL' });
const taxForm = reactive({ taxType: 'VAT', regions: '*', thresholdAmount: 0, rate: 0, fixedAmount: 0, currency: 'CNY' });
const convertForm = reactive({ amount: 10000, from: 'CNY', to: 'USD' });

const formatTime = (v?: string) => (v ? new Date(v).toLocaleString('zh-CN') : '-');
const formatMoney = (cents: any, currency = 'CNY') => `${currency} ${(Number(cents ?? 0) / 100).toFixed(2)}`;

const load = async () => {
  loading.value = true;
  try {
    const [rateList, taxList, dict] = await Promise.all([
      currencyApi.rates(), currencyApi.taxRules(), currencyApi.currencies(),
    ]);
    rates.value = Array.isArray(rateList) ? rateList : (rateList?.list ?? []);
    taxRules.value = Array.isArray(taxList) ? taxList : (taxList?.list ?? []);
    currencies.value = Array.isArray(dict) ? dict : (dict?.list ?? []);
  } finally {
    loading.value = false;
  }
};
onMounted(load);

const submitRate = async () => {
  await currencyApi.upsertRate({ ...rateForm });
  rateVisible.value = false;
  ElMessage.success('汇率已保存');
  await load();
};

const submitTax = async () => {
  await currencyApi.upsertTaxRule({
    ...taxForm,
    regions: taxForm.regions.split(',').map((s) => s.trim()).filter(Boolean),
  });
  taxVisible.value = false;
  ElMessage.success('税费规则已保存');
  await load();
};

const doConvert = async () => {
  convertResult.value = await currencyApi.convert({ ...convertForm });
};
</script>

<style scoped>
.toolbar { display: flex; align-items: center; margin-bottom: 12px; }
.page-title { margin: 0; font-size: 18px; }
.tab-toolbar { margin-bottom: 12px; text-align: right; }
</style>
