<template>
  <el-card shadow="never">
    <div class="toolbar">
      <h3 class="page-title">组织架构</h3>
      <div class="toolbar-spacer"></div>
      <el-button type="primary" @click="openDialog()">新建组织</el-button>
    </div>

    <el-table :data="treeData" row-key="id" default-expand-all v-loading="loading">
      <el-table-column prop="name" label="组织名称" min-width="220" />
      <el-table-column prop="code" label="编码" width="140" />
      <el-table-column prop="level" label="层级" width="80" />
      <el-table-column prop="sort" label="排序" width="80" />
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
            {{ row.status === 'ACTIVE' ? '正常' : '停用' }}
          </el-tag>
        </template>
      </el-table-column>
    </el-table>
  </el-card>

  <el-dialog v-model="dialogVisible" title="新建组织" width="420px">
    <el-form :model="form" label-width="90px">
      <el-form-item label="组织名称" required>
        <el-input v-model="form.name" />
      </el-form-item>
      <el-form-item label="编码">
        <el-input v-model="form.code" />
      </el-form-item>
      <el-form-item label="上级组织">
        <el-select v-model="form.parentId" clearable style="width: 100%">
          <el-option v-for="o in orgs" :key="o.id" :label="o.name" :value="o.id" />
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
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { orgApi } from '@/api';

const orgs = ref<any[]>([]);
const loading = ref(false);
const dialogVisible = ref(false);
const form = reactive<any>({ name: '', code: '', parentId: '' });

const treeData = computed(() => {
  const map = new Map<string, any>();
  const roots: any[] = [];
  for (const o of orgs.value) map.set(o.id, { ...o, children: [] });
  for (const o of orgs.value) {
    const node = map.get(o.id);
    if (o.parentId && map.has(o.parentId)) {
      map.get(o.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
});

const load = async () => {
  loading.value = true;
  try {
    orgs.value = (await orgApi.list()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const openDialog = () => {
  Object.assign(form, { name: '', code: '', parentId: '' });
  dialogVisible.value = true;
};

const save = async () => {
  if (!form.name) {
    ElMessage.warning('请填写组织名称');
    return;
  }
  await orgApi.create(form);
  dialogVisible.value = false;
  ElMessage.success('创建成功');
  load();
};
</script>
