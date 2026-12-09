<template>
  <div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="发货单" name="shipments">
        <BaseTablePage
          title="发货单列表"
          :query="query"
          :total="total"
          @search="onSearch"
        >
          <template #query="{ query }">
            <el-form-item label="订单号">
              <el-input v-model="query.orderId" placeholder="订单 id" clearable style="width: 200px" />
            </el-form-item>
            <el-form-item label="状态">
              <el-select v-model="query.status" placeholder="全部" clearable style="width: 140px">
                <el-option label="已发货" value="SHIPPED" />
                <el-option label="已签收" value="SIGNED" />
              </el-select>
            </el-form-item>
          </template>
          <template #table>
            <el-table :data="list" v-loading="loading">
              <el-table-column prop="shipmentNo" label="发货单号" min-width="180" />
              <el-table-column prop="orderId" label="订单 id" min-width="200" />
              <el-table-column prop="trackingNo" label="物流单号" min-width="180" />
              <el-table-column label="状态" width="100">
                <template #default="{ row }">
                  <el-tag size="small" :type="row.status === 'SIGNED' ? 'success' : 'primary'">
                    {{ row.status === 'SIGNED' ? '已签收' : '运输中' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="发货时间" width="170">
                <template #default="{ row }">{{ formatTime(row.shippedAt) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="150">
                <template #default="{ row }">
                  <el-button link type="primary" @click="viewTracks(row)">轨迹</el-button>
                  <el-button link type="primary" @click="sign(row)">签收</el-button>
                </template>
              </el-table-column>
            </el-table>
          </template>
        </BaseTablePage>
      </el-tab-pane>

      <el-tab-pane label="履约预警" name="overdue">
        <div class="table-card">
          <el-table :data="overdue" v-loading="loading">
            <el-table-column prop="shipmentNo" label="发货单号" min-width="180" />
            <el-table-column prop="orderId" label="订单 id" min-width="200" />
            <el-table-column label="超时时间" width="180">
              <template #default="{ row }">{{ formatTime(row.deadlineAt) }}</template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loading && !overdue.length" description="暂无超时未发货订单" />
        </div>
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="trackVisible" title="物流轨迹" size="460px">
      <el-timeline>
        <el-timeline-item
          v-for="t in tracks"
          :key="t.id"
          :timestamp="formatTime(t.occurredAt)"
        >
          {{ t.context }}
        </el-timeline-item>
      </el-timeline>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import BaseTablePage from '@/components/BaseTablePage.vue';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { fulfillmentApi } from '@/api';

const activeTab = ref('shipments');
const list = ref<any[]>([]);
const overdue = ref<any[]>([]);
const tracks = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const trackVisible = ref(false);
const query = ref<Record<string, any>>({ orderId: '', status: '' });

const formatTime = (t: string) =>
  t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '-';

const onSearch = async (q: Record<string, any>, page: number, pageSize: number) => {
  loading.value = true;
  try {
    const data = await fulfillmentApi.shipments({
      orderId: q.orderId || undefined,
      status: q.status || undefined,
      page,
      pageSize,
    });
    list.value = data.list ?? [];
    total.value = data.total ?? 0;
  } finally {
    loading.value = false;
  }
};

const loadOverdue = async () => {
  loading.value = true;
  try {
    overdue.value = (await fulfillmentApi.overdue()) ?? [];
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  onSearch({ ...query.value }, 1, 20);
  loadOverdue();
});

const viewTracks = async (row: any) => {
  const data = await fulfillmentApi.byOrder(row.orderId);
  tracks.value = data?.tracks ?? [];
  trackVisible.value = true;
};

const sign = async (row: any) => {
  await fulfillmentApi.sign(row.id);
  ElMessage.success('已签收');
  onSearch({ ...query.value }, 1, 20);
};
</script>
