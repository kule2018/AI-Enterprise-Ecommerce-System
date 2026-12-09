<template>
  <BaseTablePage
    title="用户管理"
    :query="query"
    :total="total"
    :advanced="true"
    @search="onSearch"
  >
    <template #query="{ query, advanced }">
      <el-form-item label="关键字">
        <el-input v-model="query.keyword" placeholder="用户名/昵称/手机" clearable style="width: 180px" />
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="query.status" placeholder="全部" clearable style="width: 140px">
          <el-option label="正常" value="ACTIVE" />
          <el-option label="禁用" value="DISABLED" />
          <el-option label="锁定" value="LOCKED" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="advanced" label="组织">
        <el-select v-model="query.orgId" placeholder="全部" clearable style="width: 160px">
          <el-option v-for="o in orgs" :key="o.id" :label="o.name" :value="o.id" />
        </el-select>
      </el-form-item>
    </template>

    <template #toolbar>
      <el-button type="primary" @click="openDialog()">新建用户</el-button>
    </template>

    <template #table>
      <el-table :data="list" v-loading="loading">
        <el-table-column prop="username" label="用户名" width="140" />
        <el-table-column prop="nickname" label="昵称" width="140" />
        <el-table-column prop="phone" label="手机号" width="140" />
        <el-table-column label="类型" width="110">
          <template #default="{ row }">{{ TYPE_TEXT[row.userType] ?? row.userType }}</template>
        </el-table-column>
        <el-table-column label="会员等级" width="100">
          <template #default="{ row }">
            <el-tag v-if="row.memberLevel > 0" size="small" type="warning">
              V{{ row.memberLevel }}
            </el-tag>
            <span v-else style="color: #9ca3af">普通</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
              {{ row.status === 'ACTIVE' ? '正常' : row.status === 'DISABLED' ? '禁用' : '锁定' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="最近登录" width="170">
          <template #default="{ row }">{{ formatTime(row.lastLoginAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="150">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDialog(row)">编辑</el-button>
            <el-button link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </BaseTablePage>

  <el-dialog v-model="dialogVisible" :title="form.id ? '编辑用户' : '新建用户'" width="460px">
    <el-form :model="form" label-width="90px">
      <el-form-item label="用户名" required>
        <el-input v-model="form.username" :disabled="!!form.id" />
      </el-form-item>
      <el-form-item label="昵称" required>
        <el-input v-model="form.nickname" />
      </el-form-item>
      <el-form-item v-if="!form.id" label="密码" required>
        <el-input v-model="form.password" type="password" />
      </el-form-item>
      <el-form-item label="手机号">
        <el-input v-model="form.phone" />
      </el-form-item>
      <el-form-item label="邮箱">
        <el-input v-model="form.email" />
      </el-form-item>
      <el-form-item label="组织">
        <el-select v-model="form.orgId" clearable style="width: 100%">
          <el-option v-for="o in orgs" :key="o.id" :label="o.name" :value="o.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="会员等级">
        <el-input-number v-model="form.memberLevel" :min="0" :max="10" />
      </el-form-item>
      <el-form-item label="角色">
        <el-select v-model="form.roleIds" multiple style="width: 100%">
          <el-option v-for="r in roles" :key="r.id" :label="r.name" :value="r.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="form.status" style="width: 100%">
          <el-option label="正常" value="ACTIVE" />
          <el-option label="禁用" value="DISABLED" />
          <el-option label="锁定" value="LOCKED" />
        </el-select>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { userApi, roleApi, orgApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const roles = ref<any[]>([]);
const orgs = ref<any[]>([]);
const dialogVisible = ref(false);
const query = ref<Record<string, any>>({ keyword: '', status: '', orgId: '' });
const form = reactive<any>({});

const TYPE_TEXT: Record<string, string> = {
  CONSUMER: '消费者',
  BUYER: '企业采购',
  MERCHANT: '商家',
  OPERATOR: '运营',
  ADMIN: '管理员',
};

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await userApi.list({
      keyword: q.keyword || undefined,
      status: q.status || undefined,
      orgId: q.orgId || undefined,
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
    roles.value = (await roleApi.list()) ?? [];
    orgs.value = (await orgApi.list()) ?? [];
  } catch {
    /* 忽略 */
  }
  onSearch({ ...query.value }, 1, 20);
});

const openDialog = (row?: any) => {
  Object.assign(form, {
    id: '',
    username: '',
    nickname: '',
    password: '',
    phone: '',
    email: '',
    orgId: '',
    roleIds: [],
    status: 'ACTIVE',
    memberLevel: 0,
  });
  if (row) Object.assign(form, { ...row, password: '' });
  dialogVisible.value = true;
};

const save = async () => {
  if (!form.username || !form.nickname) {
    ElMessage.warning('请填写完整信息');
    return;
  }
  if (form.id) {
    const payload = { ...form };
    delete payload.password;
    await userApi.update(form.id, payload);
  } else {
    if (!form.password) {
      ElMessage.warning('请设置初始密码');
      return;
    }
    await userApi.create(form);
  }
  dialogVisible.value = false;
  ElMessage.success('保存成功');
  onSearch({ ...query.value }, 1, 20);
};

const remove = async (row: any) => {
  await ElMessageBox.confirm(`确定删除用户「${row.nickname}」？`, '提示', { type: 'warning' });
  await userApi.remove(row.id);
  ElMessage.success('已删除');
  onSearch({ ...query.value }, 1, 20);
};
</script>
