<template>
  <div>
    <el-alert
      type="info"
      :closable="false"
      show-icon
      style="margin-bottom: 12px"
      title="叠加裁决规则"
      description="同一互斥组内的优惠按策略裁决，不同组之间可叠加。未配置时默认「活动与券互斥取大」。"
    />

    <BaseTablePage
      title="优惠叠加规则"
      :query="query"
      :total="total"
      :show-pagination="false"
      @search="onSearch"
    >
      <template #toolbar>
        <el-button type="primary" @click="openCreate">新建规则</el-button>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="name" label="规则名称" min-width="160" />
          <el-table-column label="裁决策略" width="180">
            <template #default="{ row }">
              <el-tag size="small" :type="policyType(row.policy)">
                {{ POLICY_TEXT[row.policy] ?? row.policy }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="参与类型" min-width="200">
            <template #default="{ row }">
              <el-tag
                v-for="t in parseTypes(row.groupTypes)"
                :key="t"
                size="small"
                effect="plain"
                style="margin-right: 4px"
              >
                {{ SOURCE_TEXT[t] ?? t }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="groupName" label="互斥组" width="120" />
          <el-table-column prop="priority" label="优先级" width="90" />
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                {{ row.status === 'ACTIVE' ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button
                link
                :type="row.status === 'ACTIVE' ? 'danger' : 'success'"
                @click="toggleStatus(row)"
              >
                {{ row.status === 'ACTIVE' ? '停用' : '启用' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <el-dialog v-model="editVisible" :title="editingId ? '编辑叠加规则' : '新建叠加规则'" width="520px">
      <el-form :model="form" label-width="110px">
        <el-form-item label="规则名称" required>
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="裁决策略" required>
          <el-select v-model="form.policy" style="width: 100%">
            <el-option
              label="互斥取大（同组只享受一个）"
              value="EXCLUSIVE"
            />
            <el-option label="可叠加（按顺序依次扣减）" value="STACKABLE" />
            <el-option label="按优先级裁决（同优先级取大）" value="PRIORITY" />
          </el-select>
        </el-form-item>
        <el-form-item label="参与优惠来源" required>
          <el-checkbox-group v-model="form.groupTypes">
            <el-checkbox label="ACTIVITY">活动优惠</el-checkbox>
            <el-checkbox label="COUPON">优惠券</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="互斥组名">
          <el-input v-model="form.groupName" placeholder="同组名视为同一互斥组" />
        </el-form-item>
        <el-form-item label="优先级">
          <el-input-number v-model="form.priority" :min="1" :max="999" />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">
            数值越小越优先
          </span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitForm">
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { promotionApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const submitting = ref(false);
const query = ref<Record<string, any>>({});
const editingId = ref('');

const POLICY_TEXT: Record<string, string> = {
  EXCLUSIVE: '互斥取大',
  STACKABLE: '可叠加',
  PRIORITY: '按优先级裁决',
};
const SOURCE_TEXT: Record<string, string> = {
  ACTIVITY: '活动优惠',
  COUPON: '优惠券',
};

const policyType = (p: string) => {
  if (p === 'STACKABLE') return 'success';
  if (p === 'PRIORITY') return 'warning';
  return 'info';
};

const parseTypes = (v: any): string[] => {
  if (!v) return [];
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
};

const onSearch = async () => {
  loading.value = true;
  try {
    const rows = (await promotionApi.stackRules()) ?? [];
    list.value = rows;
    total.value = rows.length;
  } finally {
    loading.value = false;
  }
};

onMounted(() => onSearch());

const editVisible = ref(false);
const form = ref<any>({
  name: '',
  policy: 'EXCLUSIVE',
  groupTypes: ['ACTIVITY', 'COUPON'] as string[],
  groupName: 'DEFAULT',
  priority: 100,
});

const openCreate = () => {
  editingId.value = '';
  form.value = {
    name: '',
    policy: 'EXCLUSIVE',
    groupTypes: ['ACTIVITY', 'COUPON'],
    groupName: 'DEFAULT',
    priority: 100,
  };
  editVisible.value = true;
};

const openEdit = (row: any) => {
  editingId.value = row.id;
  form.value = {
    name: row.name,
    policy: row.policy,
    groupTypes: parseTypes(row.groupTypes),
    groupName: row.groupName,
    priority: row.priority,
  };
  editVisible.value = true;
};

const submitForm = async () => {
  if (!form.value.name) {
    ElMessage.warning('请填写规则名称');
    return;
  }
  if (!form.value.groupTypes.length) {
    ElMessage.warning('请选择参与优惠来源');
    return;
  }
  submitting.value = true;
  try {
    const payload = {
      name: form.value.name,
      policy: form.value.policy,
      groupTypes: form.value.groupTypes,
      groupName: form.value.groupName || 'DEFAULT',
      priority: form.value.priority,
    };
    if (editingId.value) {
      await promotionApi.updateStackRule(editingId.value, payload);
    } else {
      await promotionApi.createStackRule(payload);
    }
    ElMessage.success('保存成功');
    editVisible.value = false;
    onSearch();
  } finally {
    submitting.value = false;
  }
};

const toggleStatus = async (row: any) => {
  await promotionApi.updateStackRule(row.id, {
    status: row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
  });
  ElMessage.success('已更新状态');
  onSearch();
};
</script>
