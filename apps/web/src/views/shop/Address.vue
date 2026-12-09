<template>
  <el-card shadow="never" style="border: none">
    <div class="toolbar">
      <h3 class="page-title">收货地址</h3>
      <div class="toolbar-spacer"></div>
      <el-button type="primary" @click="openDialog()">新增地址</el-button>
    </div>

    <el-table :data="addresses" v-loading="loading">
      <el-table-column label="收货人" prop="receiverName" width="120" />
      <el-table-column label="手机号" prop="receiverPhone" width="140" />
      <el-table-column label="地址" min-width="300">
        <template #default="{ row }">
          {{ row.province }}{{ row.city }}{{ row.district }}{{ row.detailAddress }}
        </template>
      </el-table-column>
      <el-table-column label="标签" width="90">
        <template #default="{ row }">
          <el-tag v-if="row.tag" size="small" effect="plain">{{ row.tag }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="默认" width="80">
        <template #default="{ row }">
          <el-tag v-if="row.isDefault" size="small" type="success">默认</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDialog(row)">编辑</el-button>
          <el-button link type="danger" @click="remove(row.id)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !addresses.length" description="暂无收货地址" />

    <el-dialog v-model="dialogVisible" :title="form.id ? '编辑地址' : '新增地址'" width="480px">
      <el-form :model="form" label-width="90px">
        <el-form-item label="收货人" required>
          <el-input v-model="form.receiverName" placeholder="姓名" />
        </el-form-item>
        <el-form-item label="手机号" required>
          <el-input v-model="form.receiverPhone" placeholder="手机号" />
        </el-form-item>
        <el-form-item label="省份" required>
          <el-input v-model="form.province" placeholder="如：上海市" />
        </el-form-item>
        <el-form-item label="城市" required>
          <el-input v-model="form.city" placeholder="如：上海市" />
        </el-form-item>
        <el-form-item label="区县" required>
          <el-input v-model="form.district" placeholder="如：浦东新区" />
        </el-form-item>
        <el-form-item label="详细地址" required>
          <el-input v-model="form.detailAddress" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="标签">
          <el-input v-model="form.tag" placeholder="如：公司 / 家" />
        </el-form-item>
        <el-form-item label="默认地址">
          <el-switch v-model="form.isDefault" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { addressApi } from '@/api';

const addresses = ref<any[]>([]);
const loading = ref(false);
const dialogVisible = ref(false);

const form = reactive<any>({
  id: '',
  receiverName: '',
  receiverPhone: '',
  province: '',
  city: '',
  district: '',
  detailAddress: '',
  tag: '',
  isDefault: false,
});

const load = async () => {
  loading.value = true;
  try {
    addresses.value = (await addressApi.list()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const openDialog = (row?: any) => {
  Object.assign(form, {
    id: '',
    receiverName: '',
    receiverPhone: '',
    province: '',
    city: '',
    district: '',
    detailAddress: '',
    tag: '',
    isDefault: false,
  });
  if (row) Object.assign(form, row);
  dialogVisible.value = true;
};

const save = async () => {
  if (!form.receiverName || !form.receiverPhone || !form.detailAddress) {
    ElMessage.warning('请填写完整信息');
    return;
  }
  const payload = { ...form };
  delete payload.id;
  if (form.id) {
    await addressApi.update(form.id, payload);
  } else {
    await addressApi.create(payload);
  }
  dialogVisible.value = false;
  ElMessage.success('保存成功');
  load();
};

const remove = async (id: string) => {
  await ElMessageBox.confirm('确定删除该地址？', '提示', { type: 'warning' });
  await addressApi.remove(id);
  ElMessage.success('已删除');
  load();
};
</script>
