<template>
  <div>
    <div class="toolbar">
      <h3 class="page-title">开放平台</h3>
    </div>

    <el-tabs v-model="activeTab" type="border-card">
      <!-- 应用管理 -->
      <el-tab-pane label="应用管理" name="apps">
        <div class="tab-toolbar">
          <el-button type="primary" @click="openCreate">新建应用</el-button>
        </div>
        <el-table :data="apps" v-loading="loading" size="small">
          <el-table-column prop="name" label="应用名称" min-width="160" />
          <el-table-column prop="appKey" label="AppKey" min-width="180" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'danger'">
                {{ row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="Scopes" min-width="200">
            <template #default="{ row }">
              <el-tag v-for="s in row.scopes ?? []" :key="s" size="small" class="scope-tag">{{ s }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" width="170">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="140" fixed="right">
            <template #default="{ row }">
              <el-button link type="danger" :disabled="row.status !== 'ACTIVE'" @click="revoke(row)">吊销</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- Webhook 订阅 -->
      <el-tab-pane label="Webhook 订阅" name="subs">
        <div class="tab-toolbar">
          <el-button type="primary" @click="subVisible = true">新增订阅</el-button>
        </div>
        <el-table :data="subscriptions" size="small">
          <el-table-column prop="appId" label="应用 ID" min-width="180" />
          <el-table-column prop="eventType" label="事件类型" min-width="160" />
          <el-table-column prop="callbackUrl" label="回调地址" min-width="260" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="90" fixed="right">
            <template #default="{ row }">
              <el-button link type="danger" @click="removeSub(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 投递记录 -->
      <el-tab-pane label="投递记录" name="deliveries">
        <el-table :data="deliveries" size="small">
          <el-table-column prop="eventType" label="事件" min-width="150" />
          <el-table-column prop="status" label="状态" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'SUCCESS' ? 'success' : row.status === 'DEAD' ? 'danger' : 'warning'">
                {{ row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="responseCode" label="响应码" width="90" />
          <el-table-column prop="retryCount" label="重试次数" width="90" />
          <el-table-column label="耗时(ms)" width="100">
            <template #default="{ row }">{{ row.durationMs ?? '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="row.status === 'SUCCESS'" @click="retryDelivery(row)">重投</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <!-- 调用日志 -->
      <el-tab-pane label="调用日志" name="logs">
        <el-table :data="logs" size="small">
          <el-table-column prop="path" label="路径" min-width="240" />
          <el-table-column prop="method" label="方法" width="80" />
          <el-table-column prop="statusCode" label="状态码" width="90" />
          <el-table-column prop="durationMs" label="耗时(ms)" width="100" />
          <el-table-column prop="ip" label="客户端 IP" width="140" />
          <el-table-column label="时间" width="170">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <!-- 新建应用 -->
    <el-dialog v-model="createVisible" title="新建开放应用" width="520px">
      <el-form label-width="110px">
        <el-form-item label="应用名称" required>
          <el-input v-model="createForm.name" placeholder="请输入应用名称" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="createForm.description" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="回调地址前缀">
          <el-input v-model="createForm.callbackPrefix" placeholder="如 https://example.com/callback" />
        </el-form-item>
        <el-form-item label="Scopes">
          <el-select v-model="createForm.scopes" multiple style="width: 100%">
            <el-option v-for="s in scopeOptions" :key="s" :label="s" :value="s" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">确定</el-button>
      </template>
    </el-dialog>

    <!-- 新建订阅 -->
    <el-dialog v-model="subVisible" title="新增 Webhook 订阅" width="520px">
      <el-form label-width="110px">
        <el-form-item label="应用 ID" required>
          <el-select v-model="subForm.appId" style="width: 100%">
            <el-option v-for="a in apps" :key="a.id" :label="a.name" :value="a.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="事件类型" required>
          <el-input v-model="subForm.eventType" placeholder="如 order.paid" />
        </el-form-item>
        <el-form-item label="回调地址" required>
          <el-input v-model="subForm.callbackUrl" placeholder="必须在应用白名单前缀内" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="subVisible = false">取消</el-button>
        <el-button type="primary" @click="submitSub">确定</el-button>
      </template>
    </el-dialog>

    <!-- 密钥展示（仅创建后一次） -->
    <el-dialog v-model="secretVisible" title="请妥善保存应用凭证" width="520px" :close-on-click-modal="false">
      <el-alert type="warning" :closable="false" title="AppSecret 仅在此展示一次，关闭后无法再次查看，请立即保存。" />
      <div class="secret-block">
        <p><strong>AppKey：</strong>{{ createdSecret?.appKey }}</p>
        <p><strong>AppSecret：</strong>{{ createdSecret?.appSecret }}</p>
      </div>
      <template #footer>
        <el-button type="primary" @click="secretVisible = false">我已保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { openPlatformApi } from '@/api';

const activeTab = ref('apps');
const loading = ref(false);
const submitting = ref(false);
const apps = ref<any[]>([]);
const subscriptions = ref<any[]>([]);
const deliveries = ref<any[]>([]);
const logs = ref<any[]>([]);
const scopeOptions = ref<string[]>([]);
const createVisible = ref(false);
const subVisible = ref(false);
const secretVisible = ref(false);
const createdSecret = ref<any>(null);

const createForm = reactive({ name: '', description: '', callbackPrefix: '', scopes: [] as string[] });
const subForm = reactive({ appId: '', eventType: '', callbackUrl: '' });

const formatTime = (v?: string) => (v ? new Date(v).toLocaleString('zh-CN') : '-');

const load = async () => {
  loading.value = true;
  try {
    const [appList, subList, deliveryList, logList, dictionary] = await Promise.all([
      openPlatformApi.list(),
      openPlatformApi.subscriptions(),
      openPlatformApi.deliveries(),
      openPlatformApi.logs(),
      openPlatformApi.dictionary(),
    ]);
    apps.value = Array.isArray(appList) ? appList : (appList?.list ?? []);
    subscriptions.value = Array.isArray(subList) ? subList : (subList?.list ?? []);
    deliveries.value = Array.isArray(deliveryList) ? deliveryList : (deliveryList?.list ?? []);
    logs.value = Array.isArray(logList) ? logList : (logList?.list ?? []);
    scopeOptions.value = dictionary?.scopes ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const openCreate = () => {
  Object.assign(createForm, { name: '', description: '', callbackPrefix: '', scopes: [] });
  createVisible.value = true;
};

const submitCreate = async () => {
  submitting.value = true;
  try {
    const result = await openPlatformApi.create({ ...createForm });
    createdSecret.value = result;
    createVisible.value = false;
    secretVisible.value = true;
    await load();
  } finally {
    submitting.value = false;
  }
};

const revoke = async (row: any) => {
  await ElMessageBox.confirm(`确认吊销应用「${row.name}」？`, '警告', { type: 'warning' });
  await openPlatformApi.revoke(row.id);
  ElMessage.success('已吊销');
  await load();
};

const submitSub = async () => {
  await openPlatformApi.subscribe({ ...subForm });
  subVisible.value = false;
  ElMessage.success('订阅成功');
  await load();
};

const removeSub = async (row: any) => {
  await ElMessageBox.confirm('确认删除该订阅？', '警告', { type: 'warning' });
  await openPlatformApi.removeSubscription(row.id);
  ElMessage.success('已删除');
  await load();
};

const retryDelivery = async (row: any) => {
  await openPlatformApi.retryDelivery(row.id);
  ElMessage.success('已重新投递');
  await load();
};
</script>

<style scoped>
.toolbar { display: flex; align-items: center; margin-bottom: 12px; }
.page-title { margin: 0; font-size: 18px; }
.tab-toolbar { margin-bottom: 12px; text-align: right; }
.scope-tag { margin-right: 4px; }
.secret-block { margin-top: 16px; padding: 12px; background: #f5f7fa; border-radius: 4px; word-break: break-all; }
.secret-block p { margin: 6px 0; }
</style>
