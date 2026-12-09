<template>
  <div>
    <BaseTablePage
      title="退货入库单"
      :query="query"
      :total="total"
      @search="onSearch"
    >
      <template #query="{ query }">
        <el-form-item label="入库状态">
          <el-select
            v-model="query.status"
            placeholder="全部"
            clearable
            style="width: 160px"
          >
            <el-option label="已创建" value="CREATED" />
            <el-option label="运输中" value="IN_TRANSIT" />
            <el-option label="已收货" value="RECEIVED" />
            <el-option label="质检合格" value="QUALIFIED" />
            <el-option label="质检不合格" value="REJECTED" />
          </el-select>
        </el-form-item>
        <el-form-item label="售后单 ID">
          <el-input
            v-model="query.afterSaleId"
            placeholder="售后单 ID"
            clearable
            style="width: 220px"
          />
        </el-form-item>
      </template>

      <template #table>
        <el-table :data="list" v-loading="loading">
          <el-table-column prop="receiptNo" label="入库单号" min-width="180" />
          <el-table-column prop="afterSaleId" label="售后单 ID" min-width="180" />
          <el-table-column prop="orderId" label="订单 ID" min-width="180" />
          <el-table-column label="数量" width="150">
            <template #default="{ row }">
              申报 {{ row.declaredQty }} / 实收 {{ row.receivedQty ?? '-' }} /
              合格 {{ row.qualifiedQty ?? '-' }}
            </template>
          </el-table-column>
          <el-table-column label="状态" width="110">
            <template #default="{ row }">
              <el-tag size="small" :type="statusType(row.status)">
                {{ STATUS_TEXT[row.status] ?? row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="质检" width="110">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="qualityType(row.qualityStatus)">
                {{ QUALITY_TEXT[row.qualityStatus] ?? row.qualityStatus ?? '-' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="returnTrackingNo" label="回寄单号" min-width="150" />
          <el-table-column label="库存回补" width="90">
            <template #default="{ row }">
              <el-tag v-if="row.stockRestored" size="small" type="success">
                已回补
              </el-tag>
              <span v-else style="color: #9ca3af">-</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="150" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="['CREATED', 'IN_TRANSIT'].includes(row.status)"
                link
                type="primary"
                @click="openReceive(row)"
              >
                收货登记
              </el-button>
              <el-button
                v-if="row.status === 'RECEIVED'"
                link
                type="warning"
                @click="openInspect(row)"
              >
                质检
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </BaseTablePage>

    <!-- 收货登记 -->
    <el-dialog v-model="receiveVisible" title="退货收货登记" width="460px">
      <el-form label-width="100px">
        <el-form-item label="申报数量">
          <span>{{ current?.declaredQty ?? 0 }}</span>
        </el-form-item>
        <el-form-item label="实收数量" required>
          <el-input-number v-model="receiveForm.receivedQty" :min="0" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="receiveForm.remark"
            type="textarea"
            :rows="2"
            placeholder="选填"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="receiveVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitReceive">
          确认收货
        </el-button>
      </template>
    </el-dialog>

    <!-- 质检 -->
    <el-dialog v-model="inspectVisible" title="退货质检" width="460px">
      <el-form label-width="100px">
        <el-form-item label="实收数量">
          <span>{{ current?.receivedQty ?? 0 }}</span>
        </el-form-item>
        <el-form-item label="合格数量" required>
          <el-input-number
            v-model="inspectForm.qualifiedQty"
            :min="0"
            :max="current?.receivedQty ?? 0"
          />
        </el-form-item>
        <el-form-item label="质检备注">
          <el-input
            v-model="inspectForm.remark"
            type="textarea"
            :rows="2"
            placeholder="不合格需说明原因"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="inspectVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitInspect">
          提交质检
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { afterSaleApi } from '@/api';

const list = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const query = ref<Record<string, any>>({ status: '', afterSaleId: '' });
const current = ref<any>(null);
const submitting = ref(false);

const STATUS_TEXT: Record<string, string> = {
  CREATED: '已创建',
  IN_TRANSIT: '运输中',
  RECEIVED: '已收货',
  QUALIFIED: '质检合格',
  REJECTED: '质检不合格',
};
const QUALITY_TEXT: Record<string, string> = {
  PENDING: '待质检',
  QUALIFIED: '合格',
  UNQUALIFIED: '不合格',
};

const statusType = (s: string) => {
  if (s === 'QUALIFIED') return 'success';
  if (s === 'REJECTED') return 'danger';
  if (s === 'RECEIVED') return 'warning';
  return 'info';
};
const qualityType = (s?: string) => {
  if (s === 'QUALIFIED') return 'success';
  if (s === 'UNQUALIFIED') return 'danger';
  return 'info';
};

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await afterSaleApi.returnReceipts({
      status: q.status || undefined,
      afterSaleId: q.afterSaleId || undefined,
      page,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

onMounted(() => onSearch({ ...query.value }, 1, 20));

const receiveVisible = ref(false);
const receiveForm = ref({ receivedQty: 0, remark: '' });

const openReceive = (row: any) => {
  current.value = row;
  receiveForm.value = { receivedQty: row.declaredQty ?? 0, remark: '' };
  receiveVisible.value = true;
};

const submitReceive = async () => {
  submitting.value = true;
  try {
    await afterSaleApi.receiveReturn(current.value.id, {
      receivedQty: receiveForm.value.receivedQty,
      remark: receiveForm.value.remark || undefined,
    });
    ElMessage.success('收货登记成功');
    receiveVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
  } finally {
    submitting.value = false;
  }
};

const inspectVisible = ref(false);
const inspectForm = ref({ qualifiedQty: 0, remark: '' });

const openInspect = (row: any) => {
  current.value = row;
  inspectForm.value = { qualifiedQty: row.receivedQty ?? 0, remark: '' };
  inspectVisible.value = true;
};

const submitInspect = async () => {
  submitting.value = true;
  try {
    await afterSaleApi.inspectReturn(current.value.id, {
      qualifiedQty: inspectForm.value.qualifiedQty,
      remark: inspectForm.value.remark || undefined,
    });
    ElMessage.success('质检完成，合格部分将触发退款');
    inspectVisible.value = false;
    onSearch({ ...query.value }, 1, 20);
  } finally {
    submitting.value = false;
  }
};
</script>
