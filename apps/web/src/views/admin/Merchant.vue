<template>
  <div>
    <el-tabs v-model="activeTab">
      <!-- 工作台 -->
      <el-tab-pane label="经营工作台" name="workbench">
        <el-row :gutter="12" style="margin-bottom: 12px">
          <el-col :span="4" v-for="m in metrics" :key="m.key">
            <el-card shadow="never" class="stat-card">
              <div class="stat-label">{{ m.label }}</div>
              <div class="stat-value" :style="{ color: m.color }">
                {{ m.prefix }}{{ m.value }}{{ m.suffix }}
              </div>
            </el-card>
          </el-col>
        </el-row>

        <el-row :gutter="12">
          <el-col :span="14">
            <el-card shadow="never">
              <template #header><span style="font-weight: 600">最近订单</span></template>
              <el-table :data="workbench?.recentOrders ?? []">
                <el-table-column prop="orderNo" label="订单号" min-width="180" />
                <el-table-column label="金额" width="110">
                  <template #default="{ row }">¥{{ row.payAmount.toFixed(2) }}</template>
                </el-table-column>
                <el-table-column label="状态" width="110">
                  <template #default="{ row }">
                    <el-tag size="small">{{ row.status }}</el-tag>
                  </template>
                </el-table-column>
              </el-table>
              <el-empty v-if="!workbench?.recentOrders?.length" description="暂无订单" />
            </el-card>
          </el-col>

          <el-col :span="10">
            <el-card shadow="never">
              <template #header><span style="font-weight: 600">结算记录</span></template>
              <el-table :data="workbench?.settlements ?? []" size="small">
                <el-table-column prop="settlementNo" label="结算单" min-width="170" />
                <el-table-column label="应结" width="110">
                  <template #default="{ row }">¥{{ row.settleAmount.toFixed(2) }}</template>
                </el-table-column>
                <el-table-column label="状态" width="90">
                  <template #default="{ row }">
                    <el-tag size="small">{{ row.status }}</el-tag>
                  </template>
                </el-table-column>
              </el-table>
              <el-empty v-if="!workbench?.settlements?.length" description="暂无结算" />
            </el-card>
          </el-col>
        </el-row>
      </el-tab-pane>

      <!-- 商家列表 -->
      <el-tab-pane label="商家管理" name="merchants">
        <BaseTablePage
          title="商家列表"
          :query="query"
          :total="total"
          @search="onSearch"
        >
          <template #query="{ query }">
            <el-form-item label="审核状态">
              <el-select v-model="query.auditStatus" placeholder="全部" clearable style="width: 150px">
                <el-option label="待审核" value="PENDING" />
                <el-option label="已通过" value="APPROVED" />
                <el-option label="已拒绝" value="REJECTED" />
              </el-select>
            </el-form-item>
          </template>
          <template #table>
            <el-table :data="list" v-loading="loading">
              <el-table-column prop="name" label="商家名称" min-width="180" />
              <el-table-column prop="contactName" label="联系人" width="120" />
              <el-table-column prop="contactPhone" label="联系电话" width="140" />
              <el-table-column label="审核状态" width="110">
                <template #default="{ row }">
                  <el-tag size="small" :type="row.auditStatus === 'APPROVED' ? 'success' : row.auditStatus === 'PENDING' ? 'warning' : 'info'">
                    {{ AUDIT_TEXT[row.auditStatus] ?? row.auditStatus }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="佣金率" width="110">
                <template #default="{ row }">{{ row.commissionRate / 100 }}%</template>
              </el-table-column>
              <el-table-column prop="auditRemark" label="审核意见" min-width="150" />
              <el-table-column label="操作" width="140">
                <template #default="{ row }">
                  <template v-if="row.auditStatus === 'PENDING'">
                    <el-button link type="primary" @click="audit(row, true)">通过</el-button>
                    <el-button link type="danger" @click="audit(row, false)">拒绝</el-button>
                  </template>
                </template>
              </el-table-column>
            </el-table>
          </template>
        </BaseTablePage>
      </el-tab-pane>

      <!-- 我的商品 -->
      <el-tab-pane label="我的商品" name="products">
        <BaseTablePage
          title="商品管理"
          :query="productQuery"
          :total="productTotal"
          @search="onProductSearch"
        >
          <template #query="{ query }">
            <el-form-item label="商品名称">
              <el-input
                v-model="query.keyword"
                placeholder="按标题搜索"
                clearable
                style="width: 180px"
              />
            </el-form-item>
            <el-form-item label="状态">
              <el-select v-model="query.status" placeholder="全部" clearable style="width: 140px">
                <el-option label="在售" value="ON_SALE" />
                <el-option label="下架" value="OFF_SALE" />
                <el-option label="草稿" value="DRAFT" />
              </el-select>
            </el-form-item>
          </template>
          <template #table>
            <el-table :data="productList" v-loading="productLoading">
              <el-table-column prop="title" label="商品标题" min-width="200" />
              <el-table-column label="售价" width="110">
                <template #default="{ row }">¥{{ row.minPrice.toFixed(2) }}</template>
              </el-table-column>
              <el-table-column prop="sales" label="销量" width="80" />
              <el-table-column label="审核" width="100">
                <template #default="{ row }">
                  <el-tag size="small" :type="row.auditStatus === 'APPROVED' ? 'success' : 'warning'">
                    {{ row.auditStatus === 'APPROVED' ? '已通过' : '待审核' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="上架状态" width="100">
                <template #default="{ row }">
                  <el-tag size="small" :type="row.status === 'ON_SALE' ? 'success' : 'info'">
                    {{ row.status === 'ON_SALE' ? '在售' : row.status === 'OFF_SALE' ? '已下架' : '草稿' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="120">
                <template #default="{ row }">
                  <el-button
                    v-if="row.status !== 'ON_SALE'"
                    link
                    type="primary"
                    :disabled="row.auditStatus !== 'APPROVED'"
                    @click="changeProductStatus(row, 'ON_SALE')"
                  >
                    上架
                  </el-button>
                  <el-button
                    v-else
                    link
                    type="danger"
                    @click="changeProductStatus(row, 'OFF_SALE')"
                  >
                    下架
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </template>
        </BaseTablePage>
      </el-tab-pane>

      <!-- 订单发货 -->
      <el-tab-pane label="订单发货" name="ship">
        <el-card shadow="never">
          <template #header>
            <div class="toolbar">
              <span style="font-weight: 600">待发货订单</span>
              <div class="toolbar-spacer"></div>
              <el-button :loading="shipLoading" @click="loadShippable">刷新</el-button>
            </div>
          </template>
          <el-table :data="shippableList" v-loading="shipLoading">
            <el-table-column prop="orderNo" label="订单号" min-width="180" />
            <el-table-column label="金额" width="110">
              <template #default="{ row }">¥{{ row.payAmount.toFixed(2) }}</template>
            </el-table-column>
            <el-table-column prop="receiverName" label="收货人" width="110" />
            <el-table-column prop="receiverAddress" label="收货地址" min-width="220" />
            <el-table-column label="件数" width="80" prop="itemCount" />
            <el-table-column label="操作" width="120">
              <template #default="{ row }">
                <el-button link type="primary" @click="openShip(row)">发货</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!shippableList.length" description="暂无待发货订单" />
        </el-card>
      </el-tab-pane>

      <!-- 入驻申请 -->
      <el-tab-pane label="入驻申请" name="apply">
        <el-card shadow="never">
          <h3 class="page-title" style="margin-bottom: 14px">商家入驻</h3>
          <el-form :model="applyForm" label-width="100px" style="max-width: 520px">
            <el-form-item label="商家名称" required>
              <el-input v-model="applyForm.name" placeholder="公司/品牌名称" />
            </el-form-item>
            <el-form-item label="编码">
              <el-input v-model="applyForm.code" />
            </el-form-item>
            <el-form-item label="联系人">
              <el-input v-model="applyForm.contactName" />
            </el-form-item>
            <el-form-item label="联系电话">
              <el-input v-model="applyForm.contactPhone" />
            </el-form-item>
            <el-form-item label="资质说明">
              <el-input
                v-model="applyForm.qualificationText"
                type="textarea"
                :rows="3"
                placeholder="营业执照号、资质证书等"
              />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="applying" @click="submitApply">
                提交入驻申请
              </el-button>
            </el-form-item>
          </el-form>

          <el-divider />
          <div style="font-size: 13px; color: #6b7280">
            当前入驻状态：
            <el-tag v-if="myMerchant" size="small" :type="myMerchant.auditStatus === 'APPROVED' ? 'success' : 'warning'">
              {{ AUDIT_TEXT[myMerchant.auditStatus] ?? myMerchant.auditStatus }}
            </el-tag>
            <span v-else>尚未提交申请</span>
          </div>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 发货对话框 -->
    <el-dialog v-model="shipVisible" title="订单发货" width="520px">
      <el-form label-width="90px">
        <el-form-item label="订单号">
          <span>{{ shipTarget?.orderNo }}</span>
        </el-form-item>
        <el-form-item label="收货信息">
          <div style="font-size: 13px; color: #374151">
            {{ shipTarget?.receiverName }} {{ shipTarget?.receiverPhone }}
            <div style="color: #6b7280">{{ shipTarget?.receiverAddress }}</div>
          </div>
        </el-form-item>
        <el-form-item label="物流公司">
          <el-input v-model="shipForm.logisticsName" placeholder="如 顺丰速运" />
        </el-form-item>
        <el-form-item label="物流编码">
          <el-input v-model="shipForm.logisticsCode" placeholder="如 SF" />
        </el-form-item>
        <el-form-item label="运单号">
          <el-input v-model="shipForm.trackingNo" placeholder="留空则自动生成" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="shipVisible = false">取消</el-button>
        <el-button type="primary" :loading="shipping" @click="submitShip">确认发货</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { merchantApi } from '@/api';

const activeTab = ref('workbench');
const workbench = ref<any>(null);
const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const applying = ref(false);
const myMerchant = ref<any>(null);
const query = ref<Record<string, any>>({ auditStatus: '' });
const applyForm = reactive<any>({
  name: '',
  code: '',
  contactName: '',
  contactPhone: '',
  qualificationText: '',
});

const AUDIT_TEXT: Record<string, string> = {
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '已拒绝',
};

const metrics = computed(() => {
  const m = workbench.value?.metrics ?? {};
  return [
    { key: 'productCount', label: '商品数', value: m.productCount ?? 0, suffix: ' 个', color: '#2563eb' },
    { key: 'onSaleCount', label: '在售', value: m.onSaleCount ?? 0, suffix: ' 个', color: '#059669' },
    { key: 'orderCount', label: '订单量', value: m.orderCount ?? 0, suffix: ' 单', color: '#7c3aed' },
    { key: 'gmv', label: 'GMV', value: (m.gmv ?? 0).toFixed(2), prefix: '¥', color: '#e11d48' },
  ];
});

const loadWorkbench = async () => {
  loading.value = true;
  try {
    workbench.value = await merchantApi.workbench();
  } finally {
    loading.value = false;
  }
};

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await merchantApi.list({
      auditStatus: q.auditStatus || undefined,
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
  await loadWorkbench();
  onSearch({ ...query.value }, 1, 20);
  try {
    myMerchant.value = await merchantApi.mine();
  } catch {
    myMerchant.value = null;
  }
});

const audit = async (row: any, approved: boolean) => {
  await merchantApi.audit(row.id, { approved, remark: approved ? '资质通过' : '资质不符' });
  ElMessage.success('已处理');
  onSearch({ ...query.value }, 1, 20);
};

const submitApply = async () => {
  if (!applyForm.name) {
    ElMessage.warning('请填写商家名称');
    return;
  }
  applying.value = true;
  try {
    await merchantApi.apply({
      ...applyForm,
      qualifications: applyForm.qualificationText
        ? [{ type: 'LICENSE', name: '营业执照', url: applyForm.qualificationText }]
        : undefined,
    });
    ElMessage.success('入驻申请已提交');
    myMerchant.value = await merchantApi.mine();
  } finally {
    applying.value = false;
  }
};

// ------------------------------------------------------------ 我的商品
const productList = ref<any[]>([]);
const productTotal = ref(0);
const productLoading = ref(false);
const productQuery = ref<Record<string, any>>({ keyword: '', status: '' });

const onProductSearch = async (
  q: Record<string, any>,
  page: number,
  pageSize: number,
) => {
  productLoading.value = true;
  try {
    const data = await merchantApi.products({
      keyword: q.keyword || undefined,
      status: q.status || undefined,
      page,
      pageSize,
    });
    productList.value = data.list ?? [];
    productTotal.value = data.total ?? 0;
  } finally {
    productLoading.value = false;
  }
};

const changeProductStatus = async (row: any, status: string) => {
  await merchantApi.changeProductStatus(row.id, status);
  ElMessage.success(status === 'ON_SALE' ? '已上架' : '已下架');
  onProductSearch({ ...productQuery.value }, 1, 20);
};

// ------------------------------------------------------------ 订单发货
const shippableList = ref<any[]>([]);
const shipLoading = ref(false);
const shipping = ref(false);
const shipVisible = ref(false);
const shipTarget = ref<any>(null);
const shipForm = ref({
  logisticsName: '',
  logisticsCode: '',
  trackingNo: '',
});

const loadShippable = async () => {
  shipLoading.value = true;
  try {
    const data = await merchantApi.shippable({ page: 1, pageSize: 50 });
    shippableList.value = data.list ?? [];
  } catch {
    shippableList.value = [];
  } finally {
    shipLoading.value = false;
  }
};

const openShip = (row: any) => {
  shipTarget.value = row;
  shipForm.value = { logisticsName: '', logisticsCode: '', trackingNo: '' };
  shipVisible.value = true;
};

const submitShip = async () => {
  shipping.value = true;
  try {
    await merchantApi.ship(shipTarget.value.id, {
      logisticsName: shipForm.value.logisticsName || undefined,
      logisticsCode: shipForm.value.logisticsCode || undefined,
      trackingNo: shipForm.value.trackingNo || undefined,
    });
    ElMessage.success('发货成功');
    shipVisible.value = false;
    await loadShippable();
    await loadWorkbench();
  } catch {
    /* 错误已提示 */
  } finally {
    shipping.value = false;
  }
};
</script>
