<template>
  <el-card shadow="never">
    <div class="toolbar">
      <h3 class="page-title">租户管理</h3>
      <div class="toolbar-spacer"></div>
    </div>

    <el-table :data="list" v-loading="loading">
      <el-table-column prop="code" label="租户编码" width="150" />
      <el-table-column prop="name" label="租户名称" min-width="200" />
      <el-table-column label="经营模式" width="130">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">{{ MODEL_TEXT[row.businessModel] ?? row.businessModel }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
            {{ row.status === 'ACTIVE' ? '正常' : '停用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="AI 配额" width="140">
        <template #default="{ row }">
          {{ row.aiUsed }} / {{ row.aiQuota }}
        </template>
      </el-table-column>
      <el-table-column prop="contactName" label="联系人" width="120" />
      <el-table-column prop="contactPhone" label="联系电话" width="150" />
      <el-table-column label="操作" width="140">
        <template #default="{ row }">
          <el-button link type="primary" @click="openSwitch(row)">切换模式</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="switchVisible" title="切换经营模式" width="420px">
      <el-form label-width="110px">
        <el-form-item label="租户">
          <span>{{ switchTarget?.name }}</span>
        </el-form-item>
        <el-form-item label="经营模式">
          <el-select v-model="switchForm.businessModel" style="width: 100%">
            <el-option label="B2C 零售" value="B2C" />
            <el-option label="B2B 批发" value="B2B" />
            <el-option label="B2B2C 平台" value="B2B2C" />
            <el-option label="S2B2C 供应链" value="S2B2C" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="switchVisible = false">取消</el-button>
        <el-button type="primary" :loading="switching" @click="submitSwitch">
          保存
        </el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { tenantApi } from '@/api';

const list = ref<any[]>([]);
const loading = ref(false);
const switching = ref(false);
const switchVisible = ref(false);
const switchTarget = ref<any>(null);
const switchForm = ref({ businessModel: 'B2C' });

const MODEL_TEXT: Record<string, string> = {
  B2C: 'B2C 零售',
  B2B: 'B2B 批发',
  B2B2C: 'B2B2C 平台',
  S2B2C: 'S2B2C 供应链',
};

onMounted(async () => {
  loading.value = true;
  try {
    list.value = (await tenantApi.list()) ?? [];
  } finally {
    loading.value = false;
  }
});

const openSwitch = (row: any) => {
  switchTarget.value = row;
  switchForm.value.businessModel = row.businessModel ?? 'B2C';
  switchVisible.value = true;
};

const submitSwitch = async () => {
  switching.value = true;
  try {
    await tenantApi.switchModel(switchForm.value.businessModel);
    ElMessage.success('经营模式已切换');
    switchVisible.value = false;
    list.value = (await tenantApi.list()) ?? [];
  } catch {
    /* 错误已提示 */
  } finally {
    switching.value = false;
  }
};
</script>
