<template>
  <div>
    <BaseTablePage
      title="运费模板"
      :query="query"
      :total="total"
      :show-pagination="false"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="商家 ID">
          <el-input
            v-model="query.merchantId"
            placeholder="留空为平台默认模板"
            clearable
            style="width: 240px"
          />
        </el-form-item>
      </template>

      <template #toolbar>
        <el-button type="primary" @click="openCreate">新建模板</el-button>
        <el-button @click="openCalc">运费试算</el-button>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="name" label="模板名称" min-width="160" />
          <el-table-column label="归属" width="140">
            <template #default="{ row }">
              <el-tag v-if="row.isDefault" size="small" type="success">
                平台默认
              </el-tag>
              <span v-else style="font-size: 12px; color: #9ca3af">
                {{ row.merchantId || '平台默认' }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="计费方式" width="110">
            <template #default="{ row }">
              {{ CHARGE_TEXT[row.chargeType] ?? row.chargeType }}
            </template>
          </el-table-column>
          <el-table-column label="首件/首重" width="130">
            <template #default="{ row }">
              {{ row.firstUnit }} 件 / ¥{{ yuan(row.firstFee) }}
            </template>
          </el-table-column>
          <el-table-column label="续件/续重" width="130">
            <template #default="{ row }">
              {{ row.additionalUnit }} 件 / ¥{{ yuan(row.additionalFee) }}
            </template>
          </el-table-column>
          <el-table-column label="包邮门槛" width="120">
            <template #default="{ row }">
              <span v-if="Number(row.freeShippingThreshold) > 0">
                ¥{{ yuan(row.freeShippingThreshold) }}
              </span>
              <span v-else style="color: #9ca3af">不包邮</span>
            </template>
          </el-table-column>
          <el-table-column label="偏远加价" width="110">
            <template #default="{ row }">
              ¥{{ yuan(row.remoteAreaSurcharge) }}
            </template>
          </el-table-column>
          <el-table-column label="偏远地区" min-width="160">
            <template #default="{ row }">
              <span v-if="parseAreas(row.remoteAreas).length">
                {{ parseAreas(row.remoteAreas).join('、') }}
              </span>
              <span v-else style="color: #9ca3af">-</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <el-tag size="small" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                {{ row.status === 'ACTIVE' ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button
                link
                :type="row.status === 'ACTIVE' ? 'danger' : 'success'"
                @click="toggleStatus(row)"
              >
                {{ row.status === 'ACTIVE' ? '停用' : '启用' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <!-- 模板编辑 -->
    <el-dialog v-model="editVisible" :title="editingId ? '编辑运费模板' : '新建运费模板'" width="560px">
      <el-form :model="form" label-width="120px">
        <el-form-item label="模板名称" required>
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="所属商家 ID">
          <el-input v-model="form.merchantId" placeholder="留空表示平台默认模板" />
        </el-form-item>
        <el-form-item label="计费方式">
          <el-select v-model="form.chargeType" style="width: 100%">
            <el-option label="按件" value="BY_QUANTITY" />
            <el-option label="按重量" value="BY_WEIGHT" />
          </el-select>
        </el-form-item>
        <el-form-item label="首件/首重数量">
          <el-input-number v-model="form.firstUnit" :min="1" />
        </el-form-item>
        <el-form-item label="首件/首重运费">
          <el-input-number v-model="form.firstFee" :min="0" :precision="2" :step="1" />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">元</span>
        </el-form-item>
        <el-form-item label="续件/续重数量">
          <el-input-number v-model="form.additionalUnit" :min="1" />
        </el-form-item>
        <el-form-item label="续件/续重运费">
          <el-input-number
            v-model="form.additionalFee"
            :min="0"
            :precision="2"
            :step="1"
          />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">元</span>
        </el-form-item>
        <el-form-item label="包邮门槛">
          <el-input-number
            v-model="form.freeShippingThreshold"
            :min="0"
            :precision="2"
            :step="10"
          />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">
            元，0 表示不包邮
          </span>
        </el-form-item>
        <el-form-item label="偏远地区加价">
          <el-input-number
            v-model="form.remoteAreaSurcharge"
            :min="0"
            :precision="2"
            :step="1"
          />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">元</span>
        </el-form-item>
        <el-form-item label="偏远地区">
          <el-select
            v-model="form.remoteAreas"
            multiple
            filterable
            allow-create
            default-first-option
            style="width: 100%"
            placeholder="选择或输入省份"
          >
            <el-option
              v-for="p in REMOTE_PROVINCES"
              :key="p"
              :label="p"
              :value="p"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="平台默认">
          <el-switch v-model="form.isDefault" />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">
            同一租户仅一个默认模板
          </span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitForm">
          保存
        </el-button>
      </template>
    </el-dialog>

    <!-- 运费试算 -->
    <el-dialog v-model="calcVisible" title="运费试算" width="520px">
      <el-form :model="calcForm" label-width="110px">
        <el-form-item label="商家 ID">
          <el-input v-model="calcForm.merchantId" placeholder="留空使用平台默认模板" />
        </el-form-item>
        <el-form-item label="收货省份">
          <el-input v-model="calcForm.province" placeholder="如：新疆" />
        </el-form-item>
        <el-form-item label="商品件数">
          <el-input-number v-model="calcForm.quantity" :min="1" />
        </el-form-item>
        <el-form-item label="商品小计">
          <el-input-number v-model="calcForm.subtotal" :min="0" :precision="2" :step="10" />
          <span style="margin-left: 8px; color: #9ca3af; font-size: 12px">元</span>
        </el-form-item>
      </el-form>
      <el-descriptions v-if="calcResult" :column="1" border size="small" style="margin-top: 8px">
        <el-descriptions-item label="使用模板">
          {{ calcResult.templateName ?? '未匹配到模板' }}
        </el-descriptions-item>
        <el-descriptions-item label="是否包邮">
          {{ calcResult.freeShipping ? '是' : '否' }}
        </el-descriptions-item>
        <el-descriptions-item label="运费合计">
          <span class="price">¥{{ calcResult.freightAmount?.toFixed(2) ?? '0.00' }}</span>
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="calcVisible = false">关闭</el-button>
        <el-button type="primary" :loading="calculating" @click="doCalc">试算</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { freightApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const submitting = ref(false);
const calculating = ref(false);
const query = ref<Record<string, any>>({ merchantId: '' });
const editingId = ref('');
const calcResult = ref<any>(null);

const CHARGE_TEXT: Record<string, string> = {
  BY_QUANTITY: '按件',
  BY_WEIGHT: '按重量',
};

const REMOTE_PROVINCES = [
  '新疆',
  '西藏',
  '青海',
  '内蒙古',
  '宁夏',
  '甘肃',
  '云南',
  '贵州',
  '海南',
  '黑龙江',
  '吉林',
];

const yuan = (v: any) => (Number(v ?? 0) / 100).toFixed(2);

const parseAreas = (v: any): string[] => {
  if (!v) return [];
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
};

const onSearch = async (q: Record<string, any>) => {
  loading.value = true;
  try {
    const rows = (await freightApi.templates({
      merchantId: q.merchantId || undefined,
    })) ?? [];
    list.value = rows;
    total.value = rows.length;
  } finally {
    loading.value = false;
  }
};

onMounted(() => onSearch({ ...query.value }));

const editVisible = ref(false);
const form = ref<any>({
  name: '',
  merchantId: '',
  chargeType: 'BY_QUANTITY',
  firstUnit: 1,
  firstFee: 10,
  additionalUnit: 1,
  additionalFee: 2,
  freeShippingThreshold: 99,
  remoteAreaSurcharge: 0,
  remoteAreas: [] as string[],
  isDefault: false,
});

const resetForm = (row?: any) => {
  form.value = row
    ? {
        name: row.name,
        merchantId: row.merchantId ?? '',
        chargeType: row.chargeType,
        firstUnit: row.firstUnit,
        firstFee: Number(row.firstFee ?? 0) / 100,
        additionalUnit: row.additionalUnit,
        additionalFee: Number(row.additionalFee ?? 0) / 100,
        freeShippingThreshold: Number(row.freeShippingThreshold ?? 0) / 100,
        remoteAreaSurcharge: Number(row.remoteAreaSurcharge ?? 0) / 100,
        remoteAreas: parseAreas(row.remoteAreas),
        isDefault: row.isDefault,
      }
    : {
        name: '',
        merchantId: '',
        chargeType: 'BY_QUANTITY',
        firstUnit: 1,
        firstFee: 10,
        additionalUnit: 1,
        additionalFee: 2,
        freeShippingThreshold: 99,
        remoteAreaSurcharge: 0,
        remoteAreas: [] as string[],
        isDefault: false,
      };
};

const openCreate = () => {
  editingId.value = '';
  resetForm();
  editVisible.value = true;
};

const openEdit = (row: any) => {
  editingId.value = row.id;
  resetForm(row);
  editVisible.value = true;
};

const submitForm = async () => {
  if (!form.value.name) {
    ElMessage.warning('请填写模板名称');
    return;
  }
  const payload = {
    name: form.value.name,
    merchantId: form.value.merchantId || undefined,
    chargeType: form.value.chargeType,
    firstUnit: form.value.firstUnit,
    firstFee: Math.round(form.value.firstFee * 100),
    additionalUnit: form.value.additionalUnit,
    additionalFee: Math.round(form.value.additionalFee * 100),
    freeShippingThreshold: Math.round(form.value.freeShippingThreshold * 100),
    remoteAreaSurcharge: Math.round(form.value.remoteAreaSurcharge * 100),
    remoteAreas: form.value.remoteAreas,
    isDefault: form.value.isDefault,
  };
  submitting.value = true;
  try {
    if (editingId.value) {
      await freightApi.update(editingId.value, payload);
    } else {
      await freightApi.create(payload);
    }
    ElMessage.success('保存成功');
    editVisible.value = false;
    onSearch({ ...query.value });
  } finally {
    submitting.value = false;
  }
};

const toggleStatus = async (row: any) => {
  await freightApi.update(row.id, {
    status: row.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
  });
  ElMessage.success('已更新状态');
  onSearch({ ...query.value });
};

const calcVisible = ref(false);
const calcForm = ref({
  merchantId: '',
  province: '',
  quantity: 1,
  subtotal: 100,
});

const openCalc = () => {
  calcResult.value = null;
  calcVisible.value = true;
};

const doCalc = async () => {
  calculating.value = true;
  try {
    calcResult.value = await freightApi.calculate({
      merchantId: calcForm.value.merchantId || undefined,
      province: calcForm.value.province || undefined,
      items: [
        {
          skuId: 'CALC-SKU',
          merchantId: calcForm.value.merchantId || undefined,
          quantity: calcForm.value.quantity,
          subtotal: Math.round(calcForm.value.subtotal * 100),
        },
      ],
    });
  } finally {
    calculating.value = false;
  }
};
</script>
