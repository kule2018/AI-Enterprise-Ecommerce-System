<template>
  <div>
    <el-card shadow="never" style="border: none; margin-bottom: 14px">
      <div
        style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: linear-gradient(90deg, #f0fdf4, #ecfeff);
          padding: 20px 24px;
          border-radius: 8px;
        "
      >
        <div>
          <div style="font-size: 19px; font-weight: 700">企业采购中心</div>
          <div style="color: #6b7280; margin-top: 6px; font-size: 13px">
            常购清单 · 一键复购 · BOM 批量导入 · 询价比价 · 授信账期
          </div>
        </div>
        <div style="display: flex; gap: 10px">
          <el-button @click="$router.push('/cart')">查看购物车</el-button>
          <el-button type="primary" @click="batchDialog = true">BOM 批量导入</el-button>
        </div>
      </div>
    </el-card>

    <el-row :gutter="12">
      <el-col :span="14">
        <el-card shadow="never">
          <template #header>
            <div class="toolbar" style="margin: 0">
              <span style="font-weight: 600">我的常购清单</span>
              <div class="toolbar-spacer"></div>
              <el-button size="small" type="primary" @click="listDialog = true">
                新建清单
              </el-button>
            </div>
          </template>

          <el-table :data="lists" v-loading="loading">
            <el-table-column prop="name" label="清单名称" min-width="160" />
            <el-table-column label="商品数" width="90">
              <template #default="{ row }">{{ row.itemCount }}</template>
            </el-table-column>
            <el-table-column label="周期" width="130">
              <template #default="{ row }">
                <el-tag v-if="row.cycleConfig?.cycle" size="small" type="warning">
                  {{ CYCLE_TEXT[row.cycleConfig.cycle] }}
                  <template v-if="row.cycleConfig.interval > 1">
                    / {{ row.cycleConfig.interval }}
                  </template>
                </el-tag>
                <span v-else style="color: #9ca3af">不设置</span>
              </template>
            </el-table-column>
            <el-table-column label="下次执行" width="150">
              <template #default="{ row }">
                {{
                  row.cycleConfig?.nextRunAt
                    ? new Date(row.cycleConfig.nextRunAt).toLocaleString('zh-CN')
                    : '-'
                }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="240">
              <template #default="{ row }">
                <el-button link type="primary" @click="viewList(row)">明细</el-button>
                <el-button link type="primary" @click="repurchase(row)">一键复购</el-button>
                <el-button link type="primary" @click="openCycle(row)">周期</el-button>
                <el-button
                  v-if="row.cycleConfig?.cycle"
                  link
                  type="success"
                  @click="runCycle(row)"
                >
                  立即执行
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loading && !lists.length" description="暂无常购清单" />
        </el-card>
      </el-col>

      <el-col :span="10">
        <el-card shadow="never">
          <template #header><span style="font-weight: 600">授信额度</span></template>
          <el-descriptions :column="1" border size="small">
            <el-descriptions-item label="授信总额度">¥{{ credit.limit.toFixed(2) }}</el-descriptions-item>
            <el-descriptions-item label="已使用">¥{{ credit.used.toFixed(2) }}</el-descriptions-item>
            <el-descriptions-item label="可用额度">
              <span class="price">¥{{ (credit.limit - credit.used).toFixed(2) }}</span>
            </el-descriptions-item>
          </el-descriptions>
          <el-progress
            :percentage="credit.limit > 0 ? Math.round((credit.used / credit.limit) * 100) : 0"
            :status="credit.limit > 0 && credit.used / credit.limit > 0.8 ? 'exception' : undefined"
            style="margin-top: 12px"
          />
          <div style="font-size: 12px; color: #9ca3af; margin-top: 8px">
            支持授信支付与账期结算，下单时选择「授信支付」渠道即可直接扣减额度。
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never" style="border: none; margin-top: 12px">
      <template #header><span style="font-weight: 600">我的询报价</span></template>
      <el-table :data="inquiries" v-loading="loading">
        <el-table-column prop="inquiryNo" label="询价单号" min-width="180" />
        <el-table-column prop="title" label="标题" min-width="160" />
        <el-table-column label="报价数" width="90">
          <template #default="{ row }">{{ row.quotations.length }}</template>
        </el-table-column>
        <el-table-column label="最低报价" width="130">
          <template #default="{ row }">
            <span class="price">¥{{ (row.quotations[0]?.amount ?? 0).toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag size="small">{{ INQUIRY_STATUS[row.status] ?? row.status }}</el-tag>
          </template>
        </el-table-column>
<el-table-column label="操作" width="150">
              <template #default="{ row }">
                <el-button link type="primary" @click="compare(row)">比价</el-button>
                <el-button
                  v-if="row.status !== 'ORDERED' && row.quotations.length"
                  link
                  type="success"
                  @click="openConvert(row)"
                >
                  转订单
                </el-button>
              </template>
            </el-table-column>
      </el-table>
      <el-empty v-if="!loading && !inquiries.length" description="暂无询价单" />
    </el-card>

    <!-- 清单明细 -->
    <el-drawer v-model="listDrawer" title="清单明细" size="480px">
      <el-table :data="currentList?.items ?? []" size="small">
        <el-table-column prop="productName" label="商品" min-width="180" />
        <el-table-column prop="materialCode" label="物料编码" width="160" />
        <el-table-column prop="quantity" label="数量" width="70" />
        <el-table-column label="上次价" width="100">
          <template #default="{ row }">¥{{ row.lastPrice.toFixed(2) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="80">
          <template #default="{ row }">
            <el-button link type="primary" @click="addToList(row)">加购</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <!-- 比价 -->
    <el-drawer v-model="compareDrawer" title="报价比价" size="480px">
      <el-table :data="compareData?.quotations ?? []" size="small">
        <el-table-column label="报价" width="120">
          <template #default="{ row }">
            <span class="price">¥{{ row.amount.toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="remark" label="备注" min-width="140" />
        <el-table-column label="有效期" width="170">
          <template #default="{ row }">
            {{ row.validUntil ? new Date(row.validUntil).toLocaleDateString('zh-CN') : '-' }}
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!compareData?.quotations?.length" description="暂无报价" />
    </el-drawer>

    <el-dialog v-model="listDialog" title="新建常购清单" width="420px">
      <el-form :model="listForm" label-width="90px">
        <el-form-item label="清单名称" required>
          <el-input v-model="listForm.name" />
        </el-form-item>
        <el-form-item label="采购周期">
          <el-select v-model="listForm.cycle" style="width: 100%">
            <el-option label="不设置" value="" />
            <el-option label="每天" value="DAILY" />
            <el-option label="每周" value="WEEKLY" />
            <el-option label="每月" value="MONTHLY" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="listDialog = false">取消</el-button>
        <el-button type="primary" @click="saveList">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="batchDialog" title="BOM 批量导入" width="560px">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        style="margin-bottom: 12px"
        title="导入格式"
        description="每行一条：物料编码,数量。导入后商品直接加入购物车。"
      />
      <el-tabs v-model="batchTab">
        <el-tab-pane label="Excel 文件" name="excel">
          <el-upload
            :auto-upload="false"
            :show-file-list="false"
            accept=".xlsx,.xls"
            :on-change="onExcelSelected"
          >
            <el-button type="primary" :loading="uploading">选择 Excel 文件</el-button>
          </el-upload>
          <div style="font-size: 12px; color: #9ca3af; margin-top: 8px">
            表头需包含「物料编码」与「数量」两列，也支持无表头的两列数据。
          </div>
        </el-tab-pane>
        <el-tab-pane label="文本粘贴" name="text">
          <el-input
            v-model="batchText"
            type="textarea"
            :rows="10"
            placeholder="SKU12345678,10&#10;SKU87654321,5"
          />
        </el-tab-pane>
      </el-tabs>
      <el-table v-if="preview.length" :data="preview" size="small" style="margin-top: 12px">
        <el-table-column prop="materialCode" label="物料编码" min-width="180" />
        <el-table-column prop="quantity" label="数量" width="80" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 'SUCCESS' ? 'success' : 'danger'">
              {{ row.status === 'SUCCESS' ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="message" label="备注" min-width="150" />
      </el-table>
      <template #footer>
        <el-button @click="batchDialog = false">关闭</el-button>
        <el-button
          v-if="batchTab === 'text'"
          type="primary"
          @click="doImport"
        >
          导入
        </el-button>
      </template>
    </el-dialog>

    <!-- 周期采购配置 -->
    <el-dialog v-model="cycleDialog" title="配置周期性采购" width="440px">
      <el-form :model="cycleForm" label-width="100px">
        <el-form-item label="采购周期" required>
          <el-select v-model="cycleForm.cycle" style="width: 100%">
            <el-option label="每天" value="DAILY" />
            <el-option label="每周" value="WEEKLY" />
            <el-option label="每月" value="MONTHLY" />
          </el-select>
        </el-form-item>
        <el-form-item label="间隔周期数">
          <el-input-number v-model="cycleForm.interval" :min="1" :max="12" />
        </el-form-item>
        <el-form-item label="开始日期">
          <el-date-picker
            v-model="cycleForm.startDate"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="cycleDialog = false">取消</el-button>
        <el-button type="primary" @click="saveCycle">保存</el-button>
      </template>
    </el-dialog>

    <!-- 询价转订单 -->
    <el-dialog v-model="convertDialog" title="报价转订单" width="520px">
      <el-table :data="convertTarget?.quotations ?? []" size="small">
        <el-table-column label="商家" width="130">
          <template #default="{ row }">{{ row.merchantId }}</template>
        </el-table-column>
        <el-table-column label="报价金额" width="120">
          <template #default="{ row }">
            <span class="price">¥{{ row.amount.toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="有效期" width="170">
          <template #default="{ row }">
            {{ row.validUntil ? new Date(row.validUntil).toLocaleDateString('zh-CN') : '-' }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90">
          <template #default="{ row }">
            <el-button link type="primary" @click="doConvert(row)">选此报价</el-button>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="convertDialog = false">取消</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { b2bApi } from '@/api';
import { useCartStore } from '@/stores/cart';

const cartStore = useCartStore();
const lists = ref<any[]>([]);
const inquiries = ref<any[]>([]);
const preview = ref<any[]>([]);
const loading = ref(false);
const listDrawer = ref(false);
const compareDrawer = ref(false);
const listDialog = ref(false);
const batchDialog = ref(false);
const currentList = ref<any>(null);
const compareData = ref<any>(null);
const batchText = ref('');
const listForm = reactive<any>({ name: '', cycle: '' });

const credit = reactive({ limit: 500000, used: 0 });

const CYCLE_TEXT: Record<string, string> = {
  DAILY: '每天',
  WEEKLY: '每周',
  MONTHLY: '每月',
  WEEK: '每周',
  MONTH: '每月',
  QUARTER: '每季度',
};
const INQUIRY_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  QUOTED: '已报价',
  ORDERED: '已转单',
  CANCELLED: '已取消',
};

const load = async () => {
  loading.value = true;
  try {
    lists.value = (await b2bApi.lists()) ?? [];
    inquiries.value = (await b2bApi.inquiries())?.list ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const viewList = (row: any) => {
  currentList.value = row;
  listDrawer.value = true;
};

const addToList = async (item: any) => {
  await cartStore.add(item.skuId, item.quantity);
  ElMessage.success('已加入购物车');
};

const repurchase = async (row: any) => {
  const result = await b2bApi.repurchase(row.id);
  ElMessage.success(`已加入 ${result.added} 件商品到购物车`);
  await cartStore.load();
};

const compare = async (row: any) => {
  compareData.value = await b2bApi.compare(row.id);
  compareDrawer.value = true;
};

const saveList = async () => {
  if (!listForm.name) {
    ElMessage.warning('请填写清单名称');
    return;
  }
  await b2bApi.createList({
    name: listForm.name,
    cycleConfig: listForm.cycle ? { cycle: listForm.cycle } : undefined,
  });
  listDialog.value = false;
  ElMessage.success('创建成功');
  load();
};

const doImport = async () => {
  const result = await b2bApi.batchImport({ text: batchText.value });
  preview.value = result.details ?? [];
  ElMessage.success(`导入完成：成功 ${result.success} 条，失败 ${result.failed} 条`);
  await cartStore.load();
};

// ------------------------------------------------------ Excel 批量导入
const batchTab = ref<'excel' | 'text'>('excel');
const uploading = ref(false);

const onExcelSelected = async (file: any) => {
  uploading.value = true;
  try {
    const result = await b2bApi.importExcel(file.raw ?? file);
    preview.value = result.details ?? [];
    ElMessage.success(
      `导入完成：成功 ${result.success} 条，失败 ${result.failed} 条`,
    );
    await cartStore.load();
  } catch {
    /* 错误已提示 */
  } finally {
    uploading.value = false;
  }
};

// ------------------------------------------------------ 周期性采购
const cycleDialog = ref(false);
const cycleTarget = ref<any>(null);
const cycleForm = reactive<any>({
  cycle: 'WEEKLY',
  interval: 1,
  startDate: new Date().toISOString().slice(0, 10),
});

const openCycle = (row: any) => {
  cycleTarget.value = row;
  cycleForm.cycle = row.cycleConfig?.cycle ?? 'WEEKLY';
  cycleForm.interval = row.cycleConfig?.interval ?? 1;
  cycleForm.startDate =
    row.cycleConfig?.startDate?.slice(0, 10) ??
    new Date().toISOString().slice(0, 10);
  cycleDialog.value = true;
};

const saveCycle = async () => {
  await b2bApi.configureCycle(cycleTarget.value.id, {
    cycle: cycleForm.cycle,
    interval: cycleForm.interval,
    startDate: cycleForm.startDate,
  });
  cycleDialog.value = false;
  ElMessage.success('周期采购已配置');
  await load();
};

const runCycle = async (row: any) => {
  const result = await b2bApi.triggerCycle(row.id);
  ElMessage.success(`已加入 ${result.added} 件商品到购物车`);
  await cartStore.load();
};

// ------------------------------------------------------ 询价转订单
const convertDialog = ref(false);
const convertTarget = ref<any>(null);

const openConvert = (row: any) => {
  convertTarget.value = row;
  convertDialog.value = true;
};

const doConvert = async (quotation: any) => {
  const result = await b2bApi.convertQuotation(quotation.id);
  ElMessage.success(`已生成订单 ${result.orderNo}`);
  convertDialog.value = false;
  await load();
};
</script>
