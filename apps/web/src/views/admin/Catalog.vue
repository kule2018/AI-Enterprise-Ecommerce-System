<template>
  <BaseTablePage
    title="商品管理"
    :query="query"
    :total="total"
    :advanced="true"
    @search="onSearch"
  >
    <template #query="{ query }">
      <el-form-item label="商品名称">
        <el-input v-model="query.keyword" placeholder="商品名称" clearable style="width: 180px" />
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="query.status" placeholder="全部" clearable style="width: 140px">
          <el-option label="在售" value="ON_SALE" />
          <el-option label="下架" value="OFF_SALE" />
          <el-option label="草稿" value="DRAFT" />
        </el-select>
      </el-form-item>
      <template v-if="advancedVisible">
        <el-form-item label="类目">
          <el-select v-model="query.categoryId" placeholder="全部" clearable style="width: 160px">
            <el-option v-for="c in categories" :key="c.id" :label="c.name" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="品牌">
          <el-select v-model="query.brandId" placeholder="全部" clearable style="width: 160px">
            <el-option v-for="b in brands" :key="b.id" :label="b.name" :value="b.id" />
          </el-select>
        </el-form-item>
      </template>
    </template>

    <template #toolbar>
      <el-button type="primary" @click="openDialog()">新建商品</el-button>
      <el-button @click="openCategoryDialog()">新建类目</el-button>
    </template>

    <template #table>
      <el-table :data="list" v-loading="loading">
        <el-table-column label="商品" min-width="280">
          <template #default="{ row }">
            <div style="display: flex; gap: 10px; align-items: center">
              <img
                :src="row.images?.[0] || placeholder"
                style="width: 44px; height: 44px; object-fit: cover; border-radius: 6px"
              />
              <div>
                <div style="font-size: 13px">{{ row.title }}</div>
                <div style="font-size: 12px; color: #9ca3af">{{ row.subTitle || '-' }}</div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="价格" width="120">
          <template #default="{ row }">
            <span class="price">¥{{ row.minPrice.toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="销量" width="90" prop="sales" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="statusType(row.status)">
              {{ statusText(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="审核" width="100">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="row.auditStatus === 'APPROVED' ? 'success' : 'warning'">
              {{ row.auditStatus === 'APPROVED' ? '已通过' : '待审核' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="250">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDialog(row)">编辑</el-button>
            <el-button
              v-if="row.auditStatus === 'PENDING'"
              link
              type="success"
              @click="auditSpu(row, true)"
            >
              通过
            </el-button>
            <el-button
              v-if="row.auditStatus === 'PENDING'"
              link
              type="danger"
              @click="auditSpu(row, false)"
            >
              拒绝
            </el-button>
            <el-button link type="primary" @click="toggleStatus(row)">
              {{ row.status === 'ON_SALE' ? '下架' : '上架' }}
            </el-button>
            <el-button link type="primary" @click="viewDetail(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
    </template>
  </BaseTablePage>

  <!-- 商品编辑 -->
  <el-dialog v-model="dialogVisible" :title="form.id ? '编辑商品' : '新建商品'" width="620px">
    <el-form :model="form" label-width="90px">
      <el-form-item label="商品名称" required>
        <el-input v-model="form.title" />
      </el-form-item>
      <el-form-item label="副标题">
        <el-input v-model="form.subTitle" />
      </el-form-item>
      <el-form-item label="类目">
        <el-select v-model="form.categoryId" clearable style="width: 100%">
          <el-option v-for="c in categories" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="品牌">
        <el-select v-model="form.brandId" clearable style="width: 100%">
          <el-option v-for="b in brands" :key="b.id" :label="b.name" :value="b.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="划线价">
        <el-input-number v-model="form.marketPrice" :min="0" :precision="2" />
      </el-form-item>
      <el-form-item label="描述">
        <el-input v-model="form.description" type="textarea" :rows="3" />
      </el-form-item>
      <el-form-item label="SKU">
        <div style="width: 100%">
          <div
            v-for="(s, i) in form.skus"
            :key="i"
            style="display: flex; gap: 8px; margin-bottom: 8px"
          >
            <el-input v-model="s.name" placeholder="规格名" style="flex: 2" />
            <el-input-number v-model="s.price" :min="0" :precision="2" placeholder="价格" style="flex: 1" />
            <el-input-number v-model="s.stock" :min="0" placeholder="库存" style="flex: 1" />
            <el-button link type="danger" @click="form.skus.splice(i, 1)">删</el-button>
          </div>
          <el-button size="small" @click="form.skus.push({ name: '', price: 0, stock: 0 })">
            添加 SKU
          </el-button>
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" @click="save">保存</el-button>
    </template>
  </el-dialog>

  <!-- 类目 -->
  <el-dialog v-model="categoryVisible" title="新建类目" width="420px">
    <el-form :model="categoryForm" label-width="80px">
      <el-form-item label="类目名称" required>
        <el-input v-model="categoryForm.name" />
      </el-form-item>
      <el-form-item label="上级类目">
        <el-select v-model="categoryForm.parentId" clearable style="width: 100%">
          <el-option v-for="c in categories" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="编码">
        <el-input v-model="categoryForm.code" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="categoryVisible = false">取消</el-button>
      <el-button type="primary" @click="saveCategory">保存</el-button>
    </template>
  </el-dialog>

  <!-- 商品详情 -->
  <el-drawer v-model="detailVisible" title="商品详情" size="520px">
    <el-descriptions v-if="detail" :column="1" border size="small">
      <el-descriptions-item label="名称">{{ detail.title }}</el-descriptions-item>
      <el-descriptions-item label="副标题">{{ detail.subTitle || '-' }}</el-descriptions-item>
      <el-descriptions-item label="类目">{{ detail.categoryName || '-' }}</el-descriptions-item>
      <el-descriptions-item label="品牌">{{ detail.brandName || '-' }}</el-descriptions-item>
      <el-descriptions-item label="最低价">¥{{ detail.minPrice.toFixed(2) }}</el-descriptions-item>
      <el-descriptions-item label="规格定义">
        <pre style="font-size: 12px; margin: 0">{{ JSON.stringify(detail.specDefinition, null, 2) }}</pre>
      </el-descriptions-item>
    </el-descriptions>
    <el-table v-if="detail" :data="detail.skus" size="small" style="margin-top: 14px">
      <el-table-column prop="name" label="SKU" />
      <el-table-column label="价格" width="90">
        <template #default="{ row }">¥{{ row.price.toFixed(2) }}</template>
      </el-table-column>
      <el-table-column prop="stock" label="库存" width="80" />
    </el-table>
  </el-drawer>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { catalogApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const categories = ref<any[]>([]);
const brands = ref<any[]>([]);
const query = ref<Record<string, any>>({
  keyword: '',
  status: '',
  categoryId: '',
  brandId: '',
});
const advancedVisible = ref(false);
const dialogVisible = ref(false);
const categoryVisible = ref(false);
const detailVisible = ref(false);
const detail = ref<any>(null);
const form = reactive<any>({});
const categoryForm = reactive<any>({ name: '', parentId: '', code: '' });

const placeholder =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#f3f4f6"/></svg>`,
  );

const statusText = (s: string) =>
  ({ ON_SALE: '在售', OFF_SALE: '下架', DRAFT: '草稿' })[s] ?? s;
const statusType = (s: string) =>
  s === 'ON_SALE' ? 'success' : s === 'OFF_SALE' ? 'info' : 'warning';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await catalogApi.spus({ ...q, page, pageSize });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(async () => {
  try {
    categories.value = (await catalogApi.categories()) ?? [];
    brands.value = (await catalogApi.brands()) ?? [];
  } catch {
    /* 忽略 */
  }
  onSearch({ ...query.value }, 1, 20);
});

const openDialog = (row?: any) => {
  Object.assign(form, {
    id: '',
    title: '',
    subTitle: '',
    categoryId: '',
    brandId: '',
    marketPrice: 0,
    description: '',
    skus: [{ name: '默认规格', price: 0, stock: 0 }],
  });
  if (row) Object.assign(form, { ...row, skus: [{ name: '默认规格', price: row.minPrice, stock: 0 }] });
  dialogVisible.value = true;
};

const save = async () => {
  if (!form.title) {
    ElMessage.warning('请填写商品名称');
    return;
  }
  if (form.id) {
    await catalogApi.updateSpu(form.id, form);
  } else {
    await catalogApi.createSpu(form);
  }
  dialogVisible.value = false;
  ElMessage.success('保存成功');
  onSearch({ ...query.value }, 1, 20);
};

const toggleStatus = async (row: any) => {
  const next = row.status === 'ON_SALE' ? 'OFF_SALE' : 'ON_SALE';
  await catalogApi.changeStatus(row.id, next);
  ElMessage.success('状态已更新');
  onSearch({ ...query.value }, 1, 20);
};

const auditSpu = async (row: any, approved: boolean) => {
  await catalogApi.audit(row.id, {
    approved,
    remark: approved ? '商品信息合规' : '商品信息不符合规范',
  });
  ElMessage.success(approved ? '商品审核通过' : '商品审核已拒绝');
  onSearch({ ...query.value }, 1, 20);
};

const viewDetail = async (row: any) => {
  detail.value = await catalogApi.detail(row.id);
  detailVisible.value = true;
};

const openCategoryDialog = () => {
  Object.assign(categoryForm, { name: '', parentId: '', code: '' });
  categoryVisible.value = true;
};

const saveCategory = async () => {
  if (!categoryForm.name) {
    ElMessage.warning('请填写类目名称');
    return;
  }
  await catalogApi.createCategory(categoryForm);
  categoryVisible.value = false;
  ElMessage.success('创建成功');
  categories.value = (await catalogApi.categories()) ?? [];
};
</script>
