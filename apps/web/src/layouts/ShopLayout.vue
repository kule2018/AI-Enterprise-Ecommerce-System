<template>
  <div class="shop-layout">
    <header class="shop-header">
      <div class="shop-header-inner">
        <div class="shop-brand">AI 电商交易系统</div>
        <div class="shop-search">
          <el-input
            v-model="keyword"
            placeholder="搜索商品，支持自然语言语义检索"
            clearable
            @keyup.enter="onSearch"
          >
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
            <template #append>
              <el-button @click="onSearch">搜索</el-button>
            </template>
          </el-input>
        </div>
        <nav class="shop-nav">
          <router-link to="/">首页</router-link>
          <router-link to="/search">全部商品</router-link>
          <router-link to="/ai">AI 导购</router-link>
          <router-link to="/b2b">企业采购</router-link>
          <router-link to="/orders">我的订单</router-link>
          <router-link to="/favorites">我的收藏</router-link>
          <router-link to="/notifications">
            消息
            <el-badge v-if="unreadCount" :value="unreadCount" type="danger" />
          </router-link>
          <router-link to="/cart">
            购物车
            <el-badge
              v-if="cartStore.selectedCount"
              :value="cartStore.selectedCount"
              type="danger"
            />
          </router-link>
          <el-select
            :model-value="locale"
            size="small"
            style="width: 110px"
            @update:model-value="(v: any) => setLocale(v)"
          >
            <el-option v-for="l in locales" :key="l.code" :label="l.label" :value="l.code" />
          </el-select>
          <el-dropdown @command="onCommand">
            <span style="cursor: pointer">
              <el-icon><User /></el-icon>
              {{ userStore.displayName || '登录' }}
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="reviews">我的评价</el-dropdown-item>
                <el-dropdown-item command="aftersales">我的售后</el-dropdown-item>
                <el-dropdown-item command="tickets">客服工单</el-dropdown-item>
                <el-dropdown-item command="notification-preferences">通知偏好</el-dropdown-item>
                <el-dropdown-item command="history">浏览足迹</el-dropdown-item>
                <el-dropdown-item command="admin">进入后台</el-dropdown-item>
                <el-dropdown-item command="login" v-if="!userStore.isLoggedIn">
                  登录
                </el-dropdown-item>
                <el-dropdown-item command="logout" v-if="userStore.isLoggedIn" divided>
                  退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </nav>
      </div>
    </header>

    <main class="shop-main">
      <router-view />
    </main>

    <footer class="shop-footer">
      AI 企业级电商交易系统 · 支持 B2C / B2B / B2B2C / S2B2C 多模式统一交易
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { notificationApi } from '@/api';
import { useCartStore } from '@/stores/cart';
import { useUserStore } from '@/stores/user';
import { i18n } from '@/i18n';

const { locale, setLocale, locales } = i18n;

const router = useRouter();
const cartStore = useCartStore();
const userStore = useUserStore();
const keyword = ref('');
const unreadCount = ref(0);

const loadUnread = async () => {
  if (!userStore.isLoggedIn) return;
  try {
    const data = await notificationApi.unreadCount();
    unreadCount.value = data?.count ?? 0;
  } catch {
    /* 忽略 */
  }
};

onMounted(async () => {
  if (userStore.isLoggedIn) {
    try {
      await cartStore.load();
    } catch {
      /* 忽略购物车加载失败 */
    }
    await loadUnread();
  }
});

const onSearch = () => {
  router.push({ path: '/search', query: { keyword: keyword.value } });
};

const onCommand = async (command: string) => {
  if (command === 'login') {
    router.push('/login');
  } else if (command === 'admin') {
    router.push('/admin/dashboard');
  } else if (command === 'logout') {
    await userStore.logout();
    router.push('/login');
  } else {
    router.push(`/${command}`);
  }
};
</script>
