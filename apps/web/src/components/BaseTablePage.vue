<template>
  <div>
    <el-card v-if="showQuery" shadow="never" class="query-panel">
      <el-form :model="query" inline label-width="80px" @submit.prevent>
        <slot name="query" :query="query" :advanced="advancedVisible" />
        <el-form-item label-width="0">
          <div class="query-actions">
            <el-button type="primary" @click="handleSearch">查询</el-button>
            <el-button @click="handleReset">重置</el-button>
            <el-button v-if="advanced" link type="primary" @click="toggleAdvanced">
              {{ advancedVisible ? '收起高级查询' : '高级查询' }}
            </el-button>
            <el-button
              v-if="advancedVisible"
              link
              type="warning"
              @click="exitAdvanced"
            >
              退出高级查询
            </el-button>
          </div>
        </el-form-item>
      </el-form>
    </el-card>

    <div class="toolbar">
      <h3 class="page-title">{{ title }}</h3>
      <div class="toolbar-spacer"></div>
      <slot name="toolbar" />
    </div>

    <div class="table-card">
      <slot name="table" />
      <div v-if="showPagination" class="pagination-bar">
        <el-pagination
          v-model:current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="total, sizes, prev, pager, next"
          :page-sizes="[10, 20, 50, 100]"
          @current-change="onPageChange"
          @size-change="onSizeChange"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    title: string;
    query?: Record<string, any>;
    pageSize?: number;
    showQuery?: boolean;
    showPagination?: boolean;
    advanced?: boolean;
    total?: number;
  }>(),
  {
    query: () => ({}),
    pageSize: 20,
    showQuery: true,
    showPagination: true,
    advanced: false,
    total: 0,
  },
);

const emit = defineEmits<{
  (e: 'search', query: Record<string, any>, page: number, pageSize: number): void;
}>();

const page = ref(1);
const size = ref(props.pageSize);
const advancedVisible = ref(false);
const query = reactive<Record<string, any>>({ ...props.query });

watch(
  () => props.pageSize,
  (v) => {
    size.value = v;
  },
);

const handleSearch = () => {
  page.value = 1;
  emit('search', { ...query }, page.value, size.value);
};

const handleReset = () => {
  for (const key of Object.keys(query)) {
    query[key] = props.query[key];
  }
  handleSearch();
};

const toggleAdvanced = () => {
  advancedVisible.value = !advancedVisible.value;
};

const exitAdvanced = () => {
  advancedVisible.value = false;
};

const onPageChange = (p: number) => {
  page.value = p;
  emit('search', { ...query }, page.value, size.value);
};

const onSizeChange = (s: number) => {
  size.value = s;
  page.value = 1;
  emit('search', { ...query }, page.value, size.value);
};
</script>
