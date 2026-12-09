import { defineStore } from 'pinia';
import { authApi } from '@/api';
import { tokenStore } from '@/api/request';

export interface AuthUser {
  userId: string;
  username: string;
  nickname: string;
  tenantId: string;
  tenantName: string;
  orgId: string | null;
  orgName: string | null;
  userType: string;
  roles: string[];
  permissions: string[];
  dataScope: string;
}

export const useUserStore = defineStore('user', {
  state: () => ({
    user: null as AuthUser | null,
    loading: false,
  }),
  getters: {
    isLoggedIn: (state) => !!state.user,
    permissions: (state) => state.user?.permissions ?? [],
    hasPermission: (state) => (code: string) =>
      state.user?.permissions?.includes('*') ||
      !!state.user?.permissions?.includes(code),
    displayName: (state) => state.user?.nickname || state.user?.username || '',
  },
  actions: {
    async login(tenantCode: string, username: string, password: string) {
      this.loading = true;
      try {
        const data = await authApi.login({ tenantCode, username, password });
        tokenStore.access = data.accessToken;
        tokenStore.refresh = data.refreshToken;
        this.user = data.user;
        return data;
      } finally {
        this.loading = false;
      }
    },
    async fetchProfile() {
      const data = await authApi.profile();
      this.user = data;
      return data;
    },
    async logout() {
      try {
        await authApi.logout();
      } catch {
        /* 忽略登出异常 */
      }
      tokenStore.clear();
      this.user = null;
    },
  },
});
