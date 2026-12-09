import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';
import { tokenStore } from '@/api/request';

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/auth/Login.vue'),
    meta: { public: true, title: '登录' },
  },

  // ------------------------------------------------------ 后台管理布局
  {
    path: '/admin',
    component: () => import('@/layouts/AdminLayout.vue'),
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/admin/Dashboard.vue'),
        meta: { title: '数据看板', permission: 'dashboard:view' },
      },
      {
        path: 'catalog',
        name: 'Catalog',
        component: () => import('@/views/admin/Catalog.vue'),
        meta: { title: '商品管理', permission: 'catalog:list' },
      },
      {
        path: 'order',
        name: 'Order',
        component: () => import('@/views/admin/Order.vue'),
        meta: { title: '订单管理', permission: 'order:list' },
      },
      {
        path: 'inventory',
        name: 'Inventory',
        component: () => import('@/views/admin/Inventory.vue'),
        meta: { title: '库存管理', permission: 'inventory:list' },
      },
      {
        path: 'fulfillment',
        name: 'Fulfillment',
        component: () => import('@/views/admin/Fulfillment.vue'),
        meta: { title: '履约管理', permission: 'fulfillment:list' },
      },
      {
        path: 'promotion',
        name: 'Promotion',
        component: () => import('@/views/admin/Promotion.vue'),
        meta: { title: '营销管理', permission: 'promotion:list' },
      },
      {
        path: 'aftersale',
        name: 'AfterSale',
        component: () => import('@/views/admin/AfterSale.vue'),
        meta: { title: '售后管理' },
      },
      {
        path: 'return-receipt',
        name: 'ReturnReceipt',
        component: () => import('@/views/admin/ReturnReceipt.vue'),
        meta: { title: '退货入库', permission: 'aftersale:audit' },
      },
      {
        path: 'stocktake',
        name: 'Stocktake',
        component: () => import('@/views/admin/Stocktake.vue'),
        meta: { title: '库存盘点', permission: 'inventory:list' },
      },
      {
        path: 'transfer',
        name: 'Transfer',
        component: () => import('@/views/admin/Transfer.vue'),
        meta: { title: '库存调拨', permission: 'inventory:list' },
      },
      {
        path: 'freight',
        name: 'FreightTemplate',
        component: () => import('@/views/admin/FreightTemplate.vue'),
        meta: { title: '运费模板', permission: 'freight:list' },
      },
      {
        path: 'stack-rule',
        name: 'StackRule',
        component: () => import('@/views/admin/StackRule.vue'),
        meta: { title: '优惠叠加规则', permission: 'promotion:list' },
      },
      {
        path: 'review',
        name: 'Review',
        component: () => import('@/views/admin/Review.vue'),
        meta: { title: '评价管理', permission: 'review:list' },
      },
      {
        path: 'ticket',
        name: 'Ticket',
        component: () => import('@/views/admin/Ticket.vue'),
        meta: { title: '客服工单', permission: 'ticket:list' },
      },
      {
        path: 'notification',
        name: 'Notification',
        component: () => import('@/views/admin/Notification.vue'),
        meta: { title: '通知记录', permission: 'notify:list' },
      },
      {
        path: 'refund',
        name: 'Refund',
        component: () => import('@/views/admin/Refund.vue'),
        meta: { title: '退款审核', permission: 'refund:audit' },
      },
      {
        path: 'user',
        name: 'User',
        component: () => import('@/views/admin/User.vue'),
        meta: { title: '用户管理', permission: 'user:list' },
      },
      {
        path: 'role',
        name: 'Role',
        component: () => import('@/views/admin/Role.vue'),
        meta: { title: '角色权限', permission: 'role:list' },
      },
      {
        path: 'org',
        name: 'Org',
        component: () => import('@/views/admin/Org.vue'),
        meta: { title: '组织架构', permission: 'org:list' },
      },
      {
        path: 'tenant',
        name: 'Tenant',
        component: () => import('@/views/admin/Tenant.vue'),
        meta: { title: '租户管理', permission: 'tenant:list' },
      },
      {
        path: 'apikey',
        name: 'ApiKey',
        component: () => import('@/views/admin/ApiKey.vue'),
        meta: { title: 'API Key', permission: 'apikey:list' },
      },
      {
        path: 'audit',
        name: 'Audit',
        component: () => import('@/views/admin/Audit.vue'),
        meta: { title: '审计日志', permission: 'audit:list' },
      },
      {
        path: 'b2b',
        name: 'B2B',
        component: () => import('@/views/admin/B2B.vue'),
        meta: { title: '企业采购' },
      },
      {
        path: 'settlement',
        name: 'Settlement',
        component: () => import('@/views/admin/Settlement.vue'),
        meta: { title: '对账结算' },
      },
      {
        path: 'risk',
        name: 'Risk',
        component: () => import('@/views/admin/Risk.vue'),
        meta: { title: '风控管理' },
      },
      {
        path: 'merchant',
        name: 'Merchant',
        component: () => import('@/views/admin/Merchant.vue'),
        meta: { title: '商家管理' },
      },
      {
        path: 'knowledge',
        name: 'Knowledge',
        component: () => import('@/views/admin/Knowledge.vue'),
        meta: { title: 'AI 知识库', permission: 'ai:knowledge' },
      },
      {
        path: 'open-platform',
        name: 'OpenPlatform',
        component: () => import('@/views/admin/OpenPlatform.vue'),
        meta: { title: '开放平台', permission: 'openplatform:list' },
      },
      {
        path: 'inventory-warning',
        name: 'InventoryWarning',
        component: () => import('@/views/admin/InventoryWarning.vue'),
        meta: { title: '库存预警', permission: 'inventory:list' },
      },
      {
        path: 'split',
        name: 'Split',
        component: () => import('@/views/admin/Split.vue'),
        meta: { title: '分账管理', permission: 'billing:list' },
      },
      {
        path: 'currency',
        name: 'Currency',
        component: () => import('@/views/admin/Currency.vue'),
        meta: { title: '多币种与税费', permission: 'currency:list' },
      },
    ],
  },

  // ------------------------------------------------------ 前台商城布局
  {
    path: '/',
    component: () => import('@/layouts/ShopLayout.vue'),
    children: [
      {
        path: '',
        name: 'ShopHome',
        component: () => import('@/views/shop/Home.vue'),
        meta: { title: '首页' },
      },
      {
        path: 'search',
        name: 'ShopSearch',
        component: () => import('@/views/shop/Search.vue'),
        meta: { title: '商品搜索' },
      },
      {
        path: 'product/:id',
        name: 'ShopProduct',
        component: () => import('@/views/shop/ProductDetail.vue'),
        meta: { title: '商品详情' },
      },
      {
        path: 'cart',
        name: 'ShopCart',
        component: () => import('@/views/shop/Cart.vue'),
        meta: { title: '购物车', requiresAuth: true },
      },
      {
        path: 'checkout',
        name: 'ShopCheckout',
        component: () => import('@/views/shop/Checkout.vue'),
        meta: { title: '结算', requiresAuth: true },
      },
      {
        path: 'orders',
        name: 'ShopOrders',
        component: () => import('@/views/shop/Orders.vue'),
        meta: { title: '我的订单', requiresAuth: true },
      },
      {
        path: 'orders/:id',
        name: 'ShopOrderDetail',
        component: () => import('@/views/shop/OrderDetail.vue'),
        meta: { title: '订单详情', requiresAuth: true },
      },
      {
        path: 'ai',
        name: 'ShopAi',
        component: () => import('@/views/shop/AiAssistant.vue'),
        meta: { title: 'AI 导购', requiresAuth: true },
      },
      {
        path: 'address',
        name: 'ShopAddress',
        component: () => import('@/views/shop/Address.vue'),
        meta: { title: '收货地址', requiresAuth: true },
      },
      {
        path: 'b2b',
        name: 'ShopB2B',
        component: () => import('@/views/shop/B2BPurchase.vue'),
        meta: { title: '企业采购', requiresAuth: true },
      },
      {
        path: 'favorites',
        name: 'ShopFavorites',
        component: () => import('@/views/shop/Favorites.vue'),
        meta: { title: '我的收藏', requiresAuth: true },
      },
      {
        path: 'history',
        name: 'ShopBrowsingHistory',
        component: () => import('@/views/shop/BrowsingHistory.vue'),
        meta: { title: '浏览足迹', requiresAuth: true },
      },
      {
        path: 'notifications',
        name: 'ShopNotifications',
        component: () => import('@/views/shop/Notifications.vue'),
        meta: { title: '消息通知', requiresAuth: true },
      },
      {
        path: 'reviews',
        name: 'ShopReviews',
        component: () => import('@/views/shop/Reviews.vue'),
        meta: { title: '我的评价', requiresAuth: true },
      },
      {
        path: 'aftersales',
        name: 'ShopAfterSales',
        component: () => import('@/views/shop/AfterSales.vue'),
        meta: { title: '我的售后', requiresAuth: true },
      },
      {
        path: 'tickets',
        name: 'ShopTickets',
        component: () => import('@/views/shop/Tickets.vue'),
        meta: { title: '客服工单', requiresAuth: true },
      },
      {
        path: 'notification-preferences',
        name: 'ShopNotificationPreferences',
        component: () => import('@/views/shop/NotificationPreferences.vue'),
        meta: { title: '通知偏好', requiresAuth: true },
      },
    ],
  },

  { path: '/:pathMatch(.*)*', redirect: '/login' },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

router.beforeEach(async (to) => {
  const title = to.meta?.title as string;
  if (title) document.title = `${title} · AI 企业级电商交易系统`;

  const token = tokenStore.access;
  if (to.meta?.public) return true;

  if (!token) {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
  return true;
});

export default router;
