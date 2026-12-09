<template>
  <el-card shadow="never">
    <div class="toolbar">
      <h3 class="page-title">AI 知识库</h3>
      <div class="toolbar-spacer"></div>
      <el-button type="primary" @click="dialogVisible = true">新增文档</el-button>
    </div>

    <el-alert
      type="info"
      :closable="false"
      show-icon
      style="margin-bottom: 14px"
      title="RAG 说明"
      description="文档上传后自动解析并切分为知识片段，向量检索后用于智能客服与 AI 导购的问答增强。"
    />

    <el-table :data="list" v-loading="loading">
      <el-table-column prop="title" label="标题" min-width="200" />
      <el-table-column label="类型" width="110">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">{{ row.type }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="片段数" width="100">
        <template #default="{ row }">{{ row.chunkCount }}</template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="row.status === 'PARSED' ? 'success' : 'warning'">
            {{ row.status === 'PARSED' ? '已解析' : row.status }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="创建时间" width="180">
        <template #default="{ row }">
          {{ new Date(row.createdAt).toLocaleString('zh-CN') }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button link type="primary" @click="view(row)">查看</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-empty v-if="!loading && !list.length" description="暂无知识库文档" />
  </el-card>

  <el-dialog v-model="dialogVisible" title="新增知识库文档" width="560px">
    <el-form :model="form" label-width="80px">
      <el-form-item label="标题" required>
        <el-input v-model="form.title" />
      </el-form-item>
      <el-form-item label="类型">
        <el-select v-model="form.type" style="width: 100%">
          <el-option label="FAQ" value="FAQ" />
          <el-option label="商品手册" value="MANUAL" />
          <el-option label="售后政策" value="POLICY" />
        </el-select>
      </el-form-item>
      <el-form-item label="内容" required>
        <el-input v-model="form.content" type="textarea" :rows="8" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" @click="save">保存</el-button>
    </template>
  </el-dialog>

  <el-drawer v-model="detailVisible" title="文档内容" size="560px">
    <pre style="font-size: 13px; white-space: pre-wrap; line-height: 1.8">{{
      detail?.content
    }}</pre>
  </el-drawer>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { aiApi } from '@/api';

const list = ref<any[]>([]);
const loading = ref(false);
const dialogVisible = ref(false);
const detailVisible = ref(false);
const detail = ref<any>(null);
const form = reactive<any>({ title: '', type: 'FAQ', content: '' });

const load = async () => {
  loading.value = true;
  try {
    list.value = (await aiApi.knowledge()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const save = async () => {
  if (!form.title || !form.content) {
    ElMessage.warning('请填写标题与内容');
    return;
  }
  await aiApi.createKnowledge(form);
  dialogVisible.value = false;
  ElMessage.success('已保存');
  load();
};

const view = (row: any) => {
  detail.value = row;
  detailVisible.value = true;
};
</script>
