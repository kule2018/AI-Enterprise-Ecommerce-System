<template>
  <div class="admin-layout">
    <aside class="admin-sidebar">
      <div class="admin-logo">
        <el-icon><Shop /></el-icon>
        <span>AI 电商交易系统</span>
      </div>
      <div class="admin-menu">
        <el-menu
          :default-active="activeMenu"
          router
          background-color="transparent"
          text-color="#cfd8e3"
          active-text-color="#ffffff"
        >
          <el-menu-item index="/admin/dashboard">
            <el-icon><DataAnalysis /></el-icon>
            <span>数据看板</span>
          </el-menu-item>

          <el-sub-menu index="biz">
            <template #title>
              <el-icon><Goods /></el-icon>
              <span>交易管理</span>
            </template>
            <el-menu-item index="/admin/catalog">商品管理</el-menu-item>
            <el-menu-item index="/admin/order">订单管理</el-menu-item>
            <el-menu-item index="/admin/inventory">库存管理</el-menu-item>
            <el-menu-item index="/admin/stocktake">库存盘点</el-menu-item>
            <el-menu-item index="/admin/transfer">库存调拨</el-menu-item>
            <el-menu-item index="/admin/fulfillment">履约管理</el-menu-item>
            <el-menu-item index="/admin/freight">运费模板</el-menu-item>
            <el-menu-item index="/admin/promotion">营销管理</el-menu-item>
            <el-menu-item index="/admin/stack-rule">优惠叠加规则</el-menu-item>
            <el-menu-item index="/admin/inventory-warning">库存预警</el-menu-item>
            <el-menu-item index="/admin/aftersale">售后管理</el-menu-item>
            <el-menu-item index="/admin/return-receipt">退货入库</el-menu-item>
            <el-menu-item index="/admin/refund">退款审核</el-menu-item>
          </el-sub-menu>

          <el-sub-menu index="service">
            <template #title>
              <el-icon><ChatDotRound /></el-icon>
              <span>用户服务</span>
            </template>
            <el-menu-item index="/admin/review">评价管理</el-menu-item>
            <el-menu-item index="/admin/ticket">客服工单</el-menu-item>
            <el-menu-item index="/admin/notification">通知记录</el-menu-item>
            <el-menu-item index="/admin/split">分账管理</el-menu-item>
          </el-sub-menu>

          <el-sub-menu index="b2b">
            <template #title>
              <el-icon><OfficeBuilding /></el-icon>
              <span>企业采购</span>
            </template>
            <el-menu-item index="/admin/b2b">采购管理</el-menu-item>
            <el-menu-item index="/admin/settlement">对账结算</el-menu-item>
            <el-menu-item index="/admin/merchant">商家管理</el-menu-item>
          </el-sub-menu>

          <el-sub-menu index="ops">
            <template #title>
              <el-icon><Setting /></el-icon>
              <span>系统管理</span>
            </template>
            <el-menu-item index="/admin/user">用户管理</el-menu-item>
            <el-menu-item index="/admin/role">角色权限</el-menu-item>
            <el-menu-item index="/admin/org">组织架构</el-menu-item>
            <el-menu-item index="/admin/tenant">租户管理</el-menu-item>
            <el-menu-item index="/admin/apikey">API Key</el-menu-item>
            <el-menu-item index="/admin/open-platform">开放平台</el-menu-item>
            <el-menu-item index="/admin/currency">多币种与税费</el-menu-item>
            <el-menu-item index="/admin/risk">风控管理</el-menu-item>
            <el-menu-item index="/admin/audit">审计日志</el-menu-item>
            <el-menu-item index="/admin/knowledge">AI 知识库</el-menu-item>
          </el-sub-menu>
        </el-menu>
      </div>
    </aside>

    <div class="admin-main">
      <header class="admin-header">
        <div style="font-size: 14px; color: #6b7280">
          {{ currentTitle }}
        </div>
        <div style="display: flex; align-items: center; gap: 14px">
          <el-select
            :model-value="locale"
            size="small"
            style="width: 120px"
            @update:model-value="(v: any) => setLocale(v)"
          >
            <el-option v-for="l in locales" :key="l.code" :label="l.label" :value="l.code" />
          </el-select>
          <el-tag size="small" type="info">
            {{ userStore.user?.tenantName || '未登录' }}
          </el-tag>
          <el-dropdown @command="onCommand">
            <span style="cursor: pointer; font-size: 13px">
              <el-icon><User /></el-icon>
              {{ userStore.displayName }}
              <el-icon><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="shop">返回商城</el-dropdown-item>
                <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main class="admin-content">
        <router-view v-if="userStore.user" />
        <el-empty v-else description="正在加载用户信息..." />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessageBox } from 'element-plus';
import { useUserStore } from '@/stores/user';
import { i18n } from '@/i18n';

const { locale, setLocale, locales } = i18n;

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();

const activeMenu = computed(() => route.path);
const currentTitle = computed(() => (route.meta?.title as string) ?? '');

onMounted(async () => {
  if (!userStore.user) {
    try {
      await userStore.fetchProfile();
    } catch {
      /* 交由路由守卫处理 */
    }
  }
});

const onCommand = async (command: string) => {
  if (command === 'shop') {
    router.push('/');
  } else if (command === 'logout') {
    await ElMessageBox.confirm('确定退出登录？', '提示', { type: 'warning' });
    await userStore.logout();
    router.push('/login');
  }
};
</script>
