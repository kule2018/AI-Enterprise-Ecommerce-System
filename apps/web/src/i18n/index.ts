import { reactive, computed, readonly } from 'vue';

/**
 * 多语言框架（文档 27.1）。
 *
 * 轻量实现：文案资源按语言包管理，缺失翻译回退到基准语言（zh-CN），
 * 并在控制台标记待翻译项。后续可平滑替换为 vue-i18n。
 */

export type Locale = 'zh-CN' | 'en-US';

export const LOCALES: Array<{ code: Locale; label: string }> = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'en-US', label: 'English' },
];

const STORAGE_KEY = 'ecommerce_locale';

const messages: Record<Locale, Record<string, string>> = {
  'zh-CN': {
    'common.search': '搜索',
    'common.reset': '重置',
    'common.confirm': '确定',
    'common.cancel': '取消',
    'common.create': '新建',
    'common.edit': '编辑',
    'common.delete': '删除',
    'common.status': '状态',
    'common.actions': '操作',
    'common.all': '全部',
    'nav.home': '首页',
    'nav.products': '商品',
    'nav.cart': '购物车',
    'nav.orders': '我的订单',
    'nav.admin': '进入后台',
    'nav.shop': '返回商城',
    'auth.login': '登录',
    'auth.logout': '退出登录',
    'i18n.switch': '语言',
  },
  'en-US': {
    'common.search': 'Search',
    'common.reset': 'Reset',
    'common.confirm': 'Confirm',
    'common.cancel': 'Cancel',
    'common.create': 'Create',
    'common.edit': 'Edit',
    'common.delete': 'Delete',
    'common.status': 'Status',
    'common.actions': 'Actions',
    'common.all': 'All',
    'nav.home': 'Home',
    'nav.products': 'Products',
    'nav.cart': 'Cart',
    'nav.orders': 'My Orders',
    'nav.admin': 'Admin',
    'nav.shop': 'Back to Store',
    'auth.login': 'Sign In',
    'auth.logout': 'Sign Out',
    'i18n.switch': 'Language',
  },
};

const state = reactive<{ locale: Locale }>({
  locale: (localStorage.getItem(STORAGE_KEY) as Locale) || 'zh-CN',
});

/** 翻译：缺失时回退基准语言，并标记待翻译 */
export function t(key: string, params?: Record<string, any>): string {
  let text = messages[state.locale]?.[key];
  if (text === undefined) {
    text = messages['zh-CN'][key] ?? key;
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      console.warn(`[i18n] 缺少 ${state.locale} 翻译: ${key}`);
    }
  }
  if (params) {
    text = text.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m));
  }
  return text;
}

/** 当前语言（只读 ref） */
export const locale = computed(() => state.locale);

/** 切换语言并持久化 */
export function setLocale(next: Locale): void {
  if (!messages[next]) return;
  state.locale = next;
  localStorage.setItem(STORAGE_KEY, next);
  document.documentElement.lang = next;
}

/** 供组件直接使用的 i18n 对象 */
export const i18n = {
  t,
  locale,
  setLocale,
  locales: readonly(LOCALES),
  messages: readonly(messages),
};

export default i18n;
