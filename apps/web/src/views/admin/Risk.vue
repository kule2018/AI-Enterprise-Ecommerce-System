<template>
  <div>
    <el-tabs v-model="activeTab">
      <!-- 黑名单 -->
      <el-tab-pane label="黑名单" name="blacklist">
        <div class="toolbar">
          <h3 class="page-title">风控黑名单</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="blacklistDialog = true">新增黑名单</el-button>
        </div>
        <div class="table-card">
          <el-table :data="blacklist" v-loading="loading">
            <el-table-column label="类型" width="140">
              <template #default="{ row }">{{ BLACK_TYPE[row.type] ?? row.type }}</template>
            </el-table-column>
            <el-table-column prop="value" label="值" min-width="220" />
            <el-table-column prop="reason" label="原因" min-width="200" />
            <el-table-column label="过期时间" width="170">
              <template #default="{ row }">
                {{ row.expireAt ? new Date(row.expireAt).toLocaleDateString('zh-CN') : '永久' }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="90">
              <template #default="{ row }">
                <el-button link type="danger" @click="removeBlacklist(row)">移除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loading && !blacklist.length" description="暂无黑名单" />
        </div>
      </el-tab-pane>

      <!-- 规则 -->
      <el-tab-pane label="风控规则" name="rules">
        <div class="toolbar">
          <h3 class="page-title">风控规则</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="ruleDialog = true">新增规则</el-button>
        </div>
        <div class="table-card">
          <el-table :data="rules" v-loading="loading">
            <el-table-column prop="name" label="规则名称" min-width="180" />
            <el-table-column label="类型" width="140">
              <template #default="{ row }">{{ RULE_TYPE[row.type] ?? row.type }}</template>
            </el-table-column>
            <el-table-column label="参数" min-width="220">
              <template #default="{ row }">
                <code style="font-size: 12px">{{ row.config || '{}' }}</code>
              </template>
            </el-table-column>
            <el-table-column label="动作" width="110">
              <template #default="{ row }">
                <el-tag size="small" :type="row.action === 'BLOCK' ? 'danger' : 'warning'">
                  {{ ACTION_TEXT[row.action] ?? row.action }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="权重" width="90" prop="weight" />
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                  {{ row.status === 'ACTIVE' ? '启用' : '停用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="90">
              <template #default="{ row }">
                <el-button link type="primary" @click="toggleRule(row)">
                  {{ row.status === 'ACTIVE' ? '停用' : '启用' }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- 风险记录 -->
      <el-tab-pane label="风险交易" name="records">
        <div class="table-card">
          <el-table :data="records" v-loading="loading">
            <el-table-column prop="userId" label="用户" min-width="220" />
            <el-table-column prop="orderId" label="订单 id" min-width="200" />
            <el-table-column label="风险类型" width="150">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ RISK_TYPE[row.riskType] ?? row.riskType }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="风险分" width="100">
              <template #default="{ row }">
                <span :style="{ color: row.riskScore >= 85 ? '#e11d48' : row.riskScore >= 60 ? '#f59e0b' : '#059669', fontWeight: 600 }">
                  {{ row.riskScore }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="决策" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="row.decision === 'BLOCK' ? 'danger' : row.decision === 'REVIEW' ? 'warning' : 'success'">
                  {{ DECISION_TEXT[row.decision] ?? row.decision }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="hitRules" label="命中规则" min-width="240">
              <template #default="{ row }">
                <div v-for="(r, i) in row.hitRules" :key="i" style="font-size: 12px">
                  {{ r }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="140">
              <template #default="{ row }">
                <el-button link type="primary" @click="auditRecord(row, true)">放行</el-button>
                <el-button link type="danger" @click="auditRecord(row, false)">拦截</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loading && !records.length" description="暂无风险记录" />
        </div>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="blacklistDialog" title="新增黑名单" width="420px">
      <el-form :model="blacklistForm" label-width="90px">
        <el-form-item label="类型">
          <el-select v-model="blacklistForm.type" style="width: 100%">
            <el-option label="用户" value="BLACK_USER" />
            <el-option label="手机号" value="BLACK_PHONE" />
            <el-option label="IP" value="BLACK_IP" />
            <el-option label="SKU" value="BLACK_SKU" />
          </el-select>
        </el-form-item>
        <el-form-item label="值" required>
          <el-input v-model="blacklistForm.value" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="blacklistForm.reason" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="过期时间">
          <el-date-picker
            v-model="blacklistForm.expireAt"
            type="datetime"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="blacklistDialog = false">取消</el-button>
        <el-button type="primary" @click="saveBlacklist">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="ruleDialog" title="新增风控规则" width="460px">
      <el-form :model="ruleForm" label-width="90px">
        <el-form-item label="规则名称" required>
          <el-input v-model="ruleForm.name" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="ruleForm.type" style="width: 100%">
            <el-option label="金额限制" value="AMOUNT" />
            <el-option label="频次限制" value="FREQUENCY" />
            <el-option label="额度限制" value="LIMIT" />
          </el-select>
        </el-form-item>
        <el-form-item label="最大金额">
          <el-input-number v-model="ruleForm.maxAmount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="时间窗(分)">
          <el-input-number v-model="ruleForm.window" :min="1" />
        </el-form-item>
        <el-form-item label="最大次数">
          <el-input-number v-model="ruleForm.maxCount" :min="1" />
        </el-form-item>
        <el-form-item label="动作">
          <el-select v-model="ruleForm.action" style="width: 100%">
            <el-option label="拦截" value="BLOCK" />
            <el-option label="人工审核" value="REVIEW" />
            <el-option label="放行" value="ALLOW" />
          </el-select>
        </el-form-item>
        <el-form-item label="权重">
          <el-input-number v-model="ruleForm.weight" :min="0" :max="100" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ruleDialog = false">取消</el-button>
        <el-button type="primary" @click="saveRule">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { riskApi } from '@/api';

const activeTab = ref('blacklist');
const blacklist = ref<any[]>([]);
const rules = ref<any[]>([]);
const records = ref<any[]>([]);
const loading = ref(false);
const blacklistDialog = ref(false);
const ruleDialog = ref(false);

const blacklistForm = reactive<any>({
  type: 'BLACK_USER',
  value: '',
  reason: '',
  expireAt: null,
});
const ruleForm = reactive<any>({
  name: '',
  type: 'AMOUNT',
  maxAmount: 100000,
  window: 60,
  maxCount: 5,
  action: 'BLOCK',
  weight: 50,
});

const BLACK_TYPE: Record<string, string> = {
  BLACK_USER: '用户',
  BLACK_PHONE: '手机号',
  BLACK_IP: 'IP',
  BLACK_SKU: 'SKU',
};
const RULE_TYPE: Record<string, string> = {
  AMOUNT: '金额限制',
  FREQUENCY: '频次限制',
  LIMIT: '额度限制',
  DEVICE: '设备',
  AI_MODEL: '模型评分',
};
const ACTION_TEXT: Record<string, string> = {
  BLOCK: '拦截',
  REVIEW: '人工审核',
  ALLOW: '放行',
};
const RISK_TYPE: Record<string, string> = {
  NORMAL: '正常',
  BLACKLIST: '黑名单',
  ABNORMAL_AMOUNT: '金额异常',
  ABNORMAL_FREQUENCY: '频次异常',
  BRUSH_ORDER: '刷单',
  SUSPICIOUS: '可疑',
};
const DECISION_TEXT: Record<string, string> = {
  ALLOW: '放行',
  REVIEW: '审核',
  BLOCK: '拦截',
};

const load = async () => {
  loading.value = true;
  try {
    blacklist.value = (await riskApi.blacklist())?.list ?? [];
    rules.value = (await riskApi.rules()) ?? [];
    records.value = (await riskApi.records())?.list ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const saveBlacklist = async () => {
  if (!blacklistForm.value) {
    ElMessage.warning('请填写值');
    return;
  }
  await riskApi.addBlacklist({
    ...blacklistForm,
    expireAt: blacklistForm.expireAt
      ? new Date(blacklistForm.expireAt).toISOString()
      : undefined,
  });
  blacklistDialog.value = false;
  ElMessage.success('已添加');
  load();
};

const removeBlacklist = async (row: any) => {
  await riskApi.removeBlacklist(row.id);
  ElMessage.success('已移除');
  load();
};

const saveRule = async () => {
  if (!ruleForm.name) {
    ElMessage.warning('请填写规则名称');
    return;
  }
  await riskApi.createRule({
    name: ruleForm.name,
    type: ruleForm.type,
    action: ruleForm.action,
    weight: ruleForm.weight,
    config: {
      maxAmount: Math.round(ruleForm.maxAmount * 100),
      window: ruleForm.window,
      maxCount: ruleForm.maxCount,
    },
  });
  ruleDialog.value = false;
  ElMessage.success('创建成功');
  load();
};

const toggleRule = async (row: any) => {
  await riskApi.updateRule(row.id, {
    status: row.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
  });
  load();
};

const auditRecord = async (row: any, approved: boolean) => {
  await riskApi.auditRecord(row.id, approved);
  ElMessage.success('已处理');
  load();
};
</script>
