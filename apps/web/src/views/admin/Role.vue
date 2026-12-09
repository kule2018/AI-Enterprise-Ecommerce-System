<template>
  <div>
    <el-row :gutter="12">
      <el-col :span="8">
        <el-card shadow="never">
          <div class="toolbar">
            <h3 class="page-title">角色列表</h3>
            <div class="toolbar-spacer"></div>
            <el-button type="primary" size="small" @click="roleDialog = true">新建角色</el-button>
          </div>
          <el-table :data="roles" v-loading="loading" highlight-current-row @current-change="onRoleSelect">
            <el-table-column prop="name" label="角色名称" min-width="120" />
            <el-table-column prop="code" label="编码" min-width="120" />
            <el-table-column label="数据权限" width="110">
              <template #default="{ row }">{{ SCOPE_TEXT[row.dataScope] ?? row.dataScope }}</template>
            </el-table-column>
            <el-table-column label="操作" width="80">
              <template #default="{ row }">
                <el-button link type="primary" @click="openRoleDialog(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>

      <el-col :span="16">
        <el-card shadow="never">
          <template #header>
            <div class="toolbar" style="margin: 0">
              <span style="font-weight: 600">
                {{ currentRole ? `「${currentRole.name}」权限配置` : '权限配置' }}
              </span>
              <div class="toolbar-spacer"></div>
              <el-button
                type="primary"
                size="small"
                :disabled="!currentRole"
                @click="savePermissions"
              >
                保存授权
              </el-button>
            </div>
          </template>

          <el-empty v-if="!currentRole" description="请先选择左侧角色" />

          <el-tree
            v-else
            ref="treeRef"
            :data="permissionTree"
            show-checkbox
            node-key="code"
            :props="{ label: 'name', children: 'children' }"
            default-expand-all
          />
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="roleDialog" :title="form.id ? '编辑角色' : '新建角色'" width="440px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="角色名称" required>
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="编码" required>
          <el-input v-model="form.code" :disabled="!!form.id" />
        </el-form-item>
        <el-form-item label="数据权限">
          <el-select v-model="form.dataScope" style="width: 100%">
            <el-option label="全部数据" value="ALL" />
            <el-option label="本租户" value="TENANT" />
            <el-option label="本部门及下级" value="ORG_CHILD" />
            <el-option label="本部门" value="ORG" />
            <el-option label="仅本人" value="SELF" />
          </el-select>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="roleDialog = false">取消</el-button>
        <el-button type="primary" @click="saveRole">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import type { ElTree } from 'element-plus';
import { roleApi, permissionApi } from '@/api';

const roles = ref<any[]>([]);
const permissions = ref<any[]>([]);
const loading = ref(false);
const roleDialog = ref(false);
const currentRole = ref<any>(null);
const treeRef = ref<InstanceType<typeof ElTree>>();
const form = reactive<any>({});

const SCOPE_TEXT: Record<string, string> = {
  ALL: '全部数据',
  TENANT: '本租户',
  ORG_CHILD: '本部门及下级',
  ORG: '本部门',
  SELF: '仅本人',
};

/** 权限树：按 parentCode 分组 */
const permissionTree = computed(() => {
  const map = new Map<string, any>();
  const roots: any[] = [];
  for (const p of permissions.value) {
    map.set(p.code, { ...p, children: [] });
  }
  for (const p of permissions.value) {
    const node = map.get(p.code);
    if (p.parentCode && map.has(p.parentCode)) {
      map.get(p.parentCode).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
});

const load = async () => {
  loading.value = true;
  try {
    roles.value = (await roleApi.list()) ?? [];
    permissions.value = (await permissionApi.list()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const onRoleSelect = (row: any) => {
  currentRole.value = row;
  setTimeout(() => {
    treeRef.value?.setCheckedKeys([]);
  }, 0);
};

const openRoleDialog = (row?: any) => {
  Object.assign(form, {
    id: '',
    name: '',
    code: '',
    dataScope: 'SELF',
    remark: '',
  });
  if (row) Object.assign(form, row);
  roleDialog.value = true;
};

const saveRole = async () => {
  if (!form.name || !form.code) {
    ElMessage.warning('请填写完整信息');
    return;
  }
  if (form.id) {
    ElMessage.info('角色基础信息暂不支持修改，可调整权限授权');
  } else {
    await roleApi.create(form);
  }
  roleDialog.value = false;
  load();
};

const savePermissions = async () => {
  if (!currentRole.value) return;
  const checked = [
    ...(treeRef.value?.getCheckedKeys() ?? []),
    ...(treeRef.value?.getHalfCheckedKeys() ?? []),
  ];
  await roleApi.setPermissions(currentRole.value.id, checked as string[]);
  ElMessage.success('授权已保存');
};
</script>
