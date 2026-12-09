<template>
  <el-card shadow="never">
    <div class="toolbar">
      <h3 class="page-title">API Key 管理</h3>
      <div class="toolbar-spacer"></div>
    </div>

    <el-alert
      type="info"
      :closable="false"
      show-icon
      style="margin-bottom: 14px"
      title="开放平台调用说明"
      description="请求需携带 x-api-key、x-api-timestamp、x-api-nonce、x-api-signature；签名 = HMAC-SHA256(secret, METHOD\nPATH\nTIMESTAMP\nNONCE\nSHA256(body))，时间窗 5 分钟且 nonce 不可重放"
    />

    <div class="toolbar">
      <el-button type="primary" @click="openCreate">创建 Key</el-button>
    </div>

    <el-dialog v-model="createVisible" title="创建 API Key" width="520px">
      <el-form :model="form" label-width="110px">
        <el-form-item label="名称">
          <el-input v-model="form.name" placeholder="例如：ERP 集成" />
        </el-form-item>
        <el-form-item label="权限范围">
          <el-select
            v-model="form.scopes"
            multiple
            filterable
            allow-create
            default-first-option
            placeholder="选择或输入权限编码"
            style="width: 100%"
          >
            <el-option
              v-for="s in scopeOptions"
              :key="s"
              :label="s"
              :value="s"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="限流（次/分钟）">
          <el-input-number v-model="form.rateLimit" :min="1" :max="60000" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">
          创建
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="secretVisible" title="密钥信息" width="560px">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="Secret 仅在创建时展示，请立即保存"
        style="margin-bottom: 12px"
      />
      <el-descriptions :column="1" border>
        <el-descriptions-item label="Key">
          {{ created?.key }}
        </el-descriptions-item>
        <el-descriptions-item label="Secret">
          <span style="word-break: break-all">{{ created?.secret }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="权限范围">
          {{ (created?.scopes ?? []).join(', ') || '无' }}
        </el-descriptions-item>
        <el-descriptions-item label="限流">
          {{ created?.rateLimit }}/分钟
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button type="primary" @click="secretVisible = false">我已保存</el-button>
      </template>
    </el-dialog>

    <el-table :data="list" v-loading="loading">
      <el-table-column prop="name" label="名称" min-width="150" />
      <el-table-column prop="key" label="Key" min-width="260" />
      <el-table-column label="权限范围" min-width="200">
        <template #default="{ row }">
          <el-tag
            v-for="s in row.scopes"
            :key="s"
            size="small"
            effect="plain"
            style="margin-right: 4px"
          >
            {{ s }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="限流" width="100">
        <template #default="{ row }">{{ row.rateLimit }}/分钟</template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="row.enabled ? 'success' : 'info'">
            {{ row.enabled ? '启用' : '已吊销' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="最近使用" width="170">
        <template #default="{ row }">
          {{ row.lastUsedAt ? new Date(row.lastUsedAt).toLocaleString('zh-CN') : '-' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button
            v-if="row.enabled"
            link
            type="danger"
            @click="revoke(row)"
          >
            吊销
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { apiKeyApi } from '@/api';

const list = ref<any[]>([]);
const loading = ref(false);
const creating = ref(false);
const createVisible = ref(false);
const secretVisible = ref(false);
const created = ref<any>(null);

const scopeOptions = [
  'catalog:list',
  'order:list',
  'payment:list',
  'inventory:list',
  'promotion:list',
  'user:list',
  'apikey:list',
];

const form = reactive<{ name: string; scopes: string[]; rateLimit: number }>({
  name: '',
  scopes: ['catalog:list'],
  rateLimit: 600,
});

onMounted(async () => {
  loading.value = true;
  try {
    list.value = (await apiKeyApi.list()) ?? [];
  } finally {
    loading.value = false;
  }
});

const openCreate = () => {
  form.name = '';
  form.scopes = ['catalog:list'];
  form.rateLimit = 600;
  createVisible.value = true;
};

const submitCreate = async () => {
  creating.value = true;
  try {
    created.value = await apiKeyApi.create({ ...form });
    createVisible.value = false;
    secretVisible.value = true;
    list.value = (await apiKeyApi.list()) ?? [];
  } catch (e) {
    /* 错误已提示 */
  } finally {
    creating.value = false;
  }
};

const revoke = async (row: any) => {
  await ElMessageBox.confirm('吊销后该 Key 将立即失效，确定继续？', '提示', {
    type: 'warning',
  });
  await apiKeyApi.revoke(row.id);
  ElMessage.success('已吊销');
  list.value = (await apiKeyApi.list()) ?? [];
};
</script>
