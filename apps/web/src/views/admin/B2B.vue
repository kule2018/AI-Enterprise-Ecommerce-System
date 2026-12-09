<template>
  <div>
    <el-tabs v-model="activeTab">
      <!-- 常购清单 -->
      <el-tab-pane label="常购清单" name="lists">
        <div class="toolbar">
          <h3 class="page-title">常购清单</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="listDialog = true">新建清单</el-button>
        </div>
        <div class="table-card">
          <el-table :data="lists" v-loading="loading">
            <el-table-column prop="name" label="清单名称" min-width="180" />
            <el-table-column label="商品数" width="100">
              <template #default="{ row }">{{ row.itemCount }}</template>
            </el-table-column>
            <el-table-column label="周期" width="130">
              <template #default="{ row }">
                {{ row.cycleConfig?.cycle || '不设置' }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="260">
              <template #default="{ row }">
                <el-button link type="primary" @click="viewList(row)">查看</el-button>
                <el-button link type="primary" @click="repurchase(row)">一键复购</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loading && !lists.length" description="暂无常购清单" />
        </div>
      </el-tab-pane>

      <!-- BOM 批量导入 -->
      <el-tab-pane label="BOM 批量导入" name="batch">
        <el-card shadow="never">
          <el-alert
            type="info"
            :closable="false"
            show-icon
            style="margin-bottom: 14px"
            title="批量导入格式"
            description="每行一条：物料编码,数量。物料编码对应 SKU 的条码（barcode）。导入结果会直接把商品加入购物车。"
          />
          <el-input
            v-model="batchText"
            type="textarea"
            :rows="10"
            placeholder="例如：&#10;SKU12345678,10&#10;SKU87654321,5"
          />
          <div style="margin-top: 14px; display: flex; gap: 10px">
            <el-button type="primary" :loading="importing" @click="doImport">
              解析并导入购物车
            </el-button>
            <el-button @click="parseOnly">仅解析预览</el-button>
          </div>

          <el-table v-if="preview.length" :data="preview" style="margin-top: 16px" size="small">
            <el-table-column prop="materialCode" label="物料编码" min-width="200" />
            <el-table-column prop="quantity" label="数量" width="90" />
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <el-tag size="small" :type="row.status === 'SUCCESS' ? 'success' : 'danger'">
                  {{ row.status === 'SUCCESS' ? '成功' : '失败' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="message" label="备注" min-width="200" />
          </el-table>
        </el-card>
      </el-tab-pane>

      <!-- 询报价 -->
      <el-tab-pane label="询报价" name="inquiry">
        <div class="toolbar">
          <h3 class="page-title">询报价单</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="inquiryDialog = true">发起询价</el-button>
        </div>
        <div class="table-card">
          <el-table :data="inquiries" v-loading="loading">
            <el-table-column prop="inquiryNo" label="询价单号" min-width="180" />
            <el-table-column prop="title" label="标题" min-width="180" />
            <el-table-column label="报价数" width="90">
              <template #default="{ row }">{{ row.quotations.length }}</template>
            </el-table-column>
            <el-table-column label="最低报价" width="120">
              <template #default="{ row }">
                <span class="price">
                  ¥{{ (row.quotations[0]?.amount ?? 0).toFixed(2) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag size="small">{{ INQUIRY_STATUS[row.status] ?? row.status }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="110">
              <template #default="{ row }">
                <el-button link type="primary" @click="compare(row)">比价</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- 发票 -->
      <el-tab-pane label="发票" name="invoice">
        <div class="toolbar">
          <h3 class="page-title">发票申请</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="invoiceDialog = true">申请发票</el-button>
        </div>
        <div class="table-card">
          <el-table :data="invoices" v-loading="loading">
            <el-table-column prop="invoiceNo" label="发票号" min-width="180" />
            <el-table-column prop="title" label="抬头" min-width="200" />
            <el-table-column prop="taxNo" label="税号" min-width="180" />
            <el-table-column label="金额" width="120">
              <template #default="{ row }">
                <span class="price">¥{{ (Number(row.amount) / 100).toFixed(2) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag size="small">{{ INVOICE_STATUS[row.status] ?? row.status }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="100">
              <template #default="{ row }">
                <el-button
                  v-if="row.status === 'APPLIED'"
                  link
                  type="primary"
                  @click="issue(row)"
                >
                  开具
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- 合同 -->
      <el-tab-pane label="合同" name="contract">
        <div class="toolbar">
          <h3 class="page-title">合同管理</h3>
          <div class="toolbar-spacer"></div>
          <el-button type="primary" @click="contractDialog = true">新建合同</el-button>
        </div>
        <div class="table-card">
          <el-table :data="contracts" v-loading="loading">
            <el-table-column prop="contractNo" label="合同编号" min-width="180" />
            <el-table-column prop="title" label="标题" min-width="200" />
            <el-table-column label="金额" width="130">
              <template #default="{ row }">
                <span class="price">¥{{ (Number(row.amount) / 100).toFixed(2) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110">
              <template #default="{ row }">
                <el-tag size="small">{{ CONTRACT_STATUS[row.status] ?? row.status }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="100">
              <template #default="{ row }">
                <el-button
                  v-if="row.status === 'DRAFT'"
                  link
                  type="primary"
                  @click="signContract(row)"
                >
                  签署
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 清单明细 -->
    <el-drawer v-model="listDrawer" title="清单明细" size="480px">
      <el-table :data="currentList?.items ?? []" size="small">
        <el-table-column prop="productName" label="商品" min-width="180" />
        <el-table-column prop="materialCode" label="物料编码" width="160" />
        <el-table-column prop="quantity" label="数量" width="70" />
        <el-table-column label="上次价格" width="100">
          <template #default="{ row }">¥{{ row.lastPrice.toFixed(2) }}</template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <!-- 比价 -->
    <el-drawer v-model="compareDrawer" title="报价比价" size="480px">
      <el-table :data="compareData?.quotations ?? []" size="small">
        <el-table-column label="商家" min-width="140">
          <template #default="{ row }">{{ row.merchantId }}</template>
        </el-table-column>
        <el-table-column label="报价" width="120">
          <template #default="{ row }">
            <span class="price">¥{{ row.amount.toFixed(2) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="有效期" width="170">
          <template #default="{ row }">
            {{ row.validUntil ? new Date(row.validUntil).toLocaleDateString('zh-CN') : '-' }}
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <el-dialog v-model="listDialog" title="新建常购清单" width="420px">
      <el-form :model="listForm" label-width="90px">
        <el-form-item label="清单名称" required>
          <el-input v-model="listForm.name" />
        </el-form-item>
        <el-form-item label="采购周期">
          <el-select v-model="listForm.cycle" style="width: 100%">
            <el-option label="不设置" value="" />
            <el-option label="每周" value="WEEK" />
            <el-option label="每月" value="MONTH" />
            <el-option label="每季度" value="QUARTER" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="listDialog = false">取消</el-button>
        <el-button type="primary" @click="saveList">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="inquiryDialog" title="发起询价" width="460px">
      <el-form :model="inquiryForm" label-width="90px">
        <el-form-item label="标题" required>
          <el-input v-model="inquiryForm.title" />
        </el-form-item>
        <el-form-item label="商品编码">
          <el-input v-model="inquiryForm.materialCodes" placeholder="多个编码用逗号分隔" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="inquiryForm.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="inquiryDialog = false">取消</el-button>
        <el-button type="primary" @click="saveInquiry">提交</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="invoiceDialog" title="申请发票" width="440px">
      <el-form :model="invoiceForm" label-width="90px">
        <el-form-item label="发票类型">
          <el-select v-model="invoiceForm.type" style="width: 100%">
            <el-option label="增值税普通发票" value="VAT_NORMAL" />
            <el-option label="增值税专用发票" value="VAT_SPECIAL" />
            <el-option label="电子发票" value="ELECTRONIC" />
          </el-select>
        </el-form-item>
        <el-form-item label="抬头" required>
          <el-input v-model="invoiceForm.title" />
        </el-form-item>
        <el-form-item label="税号">
          <el-input v-model="invoiceForm.taxNo" />
        </el-form-item>
        <el-form-item label="金额" required>
          <el-input-number v-model="invoiceForm.amount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="邮箱">
          <el-input v-model="invoiceForm.email" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="invoiceDialog = false">取消</el-button>
        <el-button type="primary" @click="saveInvoice">提交</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="contractDialog" title="新建合同" width="440px">
      <el-form :model="contractForm" label-width="90px">
        <el-form-item label="合同标题" required>
          <el-input v-model="contractForm.title" />
        </el-form-item>
        <el-form-item label="金额" required>
          <el-input-number v-model="contractForm.amount" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item label="生效日期">
          <el-date-picker v-model="contractForm.startAt" type="date" style="width: 100%" />
        </el-form-item>
        <el-form-item label="到期日期">
          <el-date-picker v-model="contractForm.endAt" type="date" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="contractDialog = false">取消</el-button>
        <el-button type="primary" @click="saveContract">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { b2bApi, catalogApi } from '@/api';

const activeTab = ref('lists');
const lists = ref<any[]>([]);
const inquiries = ref<any[]>([]);
const invoices = ref<any[]>([]);
const contracts = ref<any[]>([]);
const preview = ref<any[]>([]);
const loading = ref(false);
const importing = ref(false);
const batchText = ref('');
const listDrawer = ref(false);
const compareDrawer = ref(false);
const currentList = ref<any>(null);
const compareData = ref<any>(null);
const listDialog = ref(false);
const inquiryDialog = ref(false);
const invoiceDialog = ref(false);
const contractDialog = ref(false);

const listForm = reactive<any>({ name: '', cycle: '' });
const inquiryForm = reactive<any>({ title: '', materialCodes: '', remark: '' });
const invoiceForm = reactive<any>({
  type: 'VAT_NORMAL',
  title: '',
  taxNo: '',
  amount: 0,
  email: '',
});
const contractForm = reactive<any>({
  title: '',
  amount: 0,
  startAt: '',
  endAt: '',
});

const INQUIRY_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  QUOTED: '已报价',
  ORDERED: '已转单',
  CANCELLED: '已取消',
};
const INVOICE_STATUS: Record<string, string> = {
  APPLIED: '待开具',
  ISSUED: '已开具',
  SENT: '已寄送',
  VOID: '已作废',
};
const CONTRACT_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  SIGNED: '已签署',
  EXPIRED: '已过期',
  TERMINATED: '已终止',
};

const load = async () => {
  loading.value = true;
  try {
    lists.value = (await b2bApi.lists()) ?? [];
    inquiries.value = (await b2bApi.inquiries())?.list ?? [];
    invoices.value = (await b2bApi.invoices()) ?? [];
    contracts.value = (await b2bApi.contracts()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(load);

const viewList = (row: any) => {
  currentList.value = row;
  listDrawer.value = true;
};

const repurchase = async (row: any) => {
  const result = await b2bApi.repurchase(row.id);
  ElMessage.success(`已加入 ${result.added} 件商品到购物车`);
};

const parseOnly = async () => {
  const rows = await b2bApi.parseBatch(batchText.value);
  preview.value = rows.map((r: any) => ({ ...r, status: 'PARSED', message: '' }));
  ElMessage.info(`解析到 ${rows.length} 行`);
};

const doImport = async () => {
  importing.value = true;
  try {
    const result = await b2bApi.batchImport({ text: batchText.value });
    preview.value = result.details ?? [];
    ElMessage.success(`导入完成：成功 ${result.success} 条，失败 ${result.failed} 条`);
  } finally {
    importing.value = false;
  }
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

const saveInquiry = async () => {
  if (!inquiryForm.title) {
    ElMessage.warning('请填写标题');
    return;
  }
  // 通过物料编码查找 SKU
  const items: any[] = [];
  for (const code of inquiryForm.materialCodes.split(/[,，\s]+/).filter(Boolean)) {
    const spus = await catalogApi.spus({ keyword: code, pageSize: 5 });
    const spu = spus?.list?.[0];
    if (spu?.skus?.[0]) {
      items.push({ skuId: spu.skus[0].id, quantity: 1, name: spu.title });
    }
  }
  await b2bApi.createInquiry({
    title: inquiryForm.title,
    items,
    remark: inquiryForm.remark,
  });
  inquiryDialog.value = false;
  ElMessage.success('询价已提交');
  load();
};

const saveInvoice = async () => {
  if (!invoiceForm.title || !invoiceForm.amount) {
    ElMessage.warning('请填写完整信息');
    return;
  }
  await b2bApi.applyInvoice({
    ...invoiceForm,
    amount: Math.round(invoiceForm.amount * 100),
  });
  invoiceDialog.value = false;
  ElMessage.success('申请已提交');
  load();
};

const issue = async (row: any) => {
  await b2bApi.issueInvoice(row.id);
  ElMessage.success('已开具');
  load();
};

const saveContract = async () => {
  if (!contractForm.title || !contractForm.amount) {
    ElMessage.warning('请填写完整信息');
    return;
  }
  await b2bApi.createContract({
    title: contractForm.title,
    amount: Math.round(contractForm.amount * 100),
    startAt: contractForm.startAt || undefined,
    endAt: contractForm.endAt || undefined,
  });
  contractDialog.value = false;
  ElMessage.success('创建成功');
  load();
};

const signContract = async (row: any) => {
  await b2bApi.signContract(row.id);
  ElMessage.success('已签署');
  load();
};
</script>
