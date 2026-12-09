import axios, { AxiosError, AxiosInstance } from 'axios';
import { ElMessage } from 'element-plus';

export interface ApiResult<T = any> {
  code: number;
  message: string;
  data: T;
  traceId?: string;
  timestamp: number;
}

const TOKEN_KEY = 'ecommerce_access_token';
const REFRESH_KEY = 'ecommerce_refresh_token';

export const tokenStore = {
  get access(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },
  set access(v: string) {
    localStorage.setItem(TOKEN_KEY, v);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  set refresh(v: string) {
    localStorage.setItem(REFRESH_KEY, v);
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

const instance: AxiosInstance = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

instance.interceptors.request.use((config) => {
  const token = tokenStore.access;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers['x-trace-id'] = `web-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  return config;
});

let refreshing = false;

instance.interceptors.response.use(
  (response) => {
    const body = response.data as ApiResult;
    if (body && typeof body.code === 'number' && body.code !== 0) {
      ElMessage.error(body.message || '请求失败');
      return Promise.reject(new Error(body.message));
    }
    return body?.data ?? response.data;
  },
  async (error: AxiosError<ApiResult>) => {
    const status = error.response?.status;
    const message = error.response?.data?.message ?? error.message;

    if (status === 401 && !refreshing) {
      refreshing = true;
      try {
        const refreshToken = tokenStore.refresh;
        if (refreshToken) {
          const resp = await axios.post<ApiResult>(
            '/api/auth/refresh',
            { refreshToken },
          );
          const data = resp.data?.data;
          if (data?.accessToken) {
            tokenStore.access = data.accessToken;
            tokenStore.refresh = data.refreshToken;
            const retryConfig = error.config;
            retryConfig.headers.Authorization = `Bearer ${data.accessToken}`;
            return instance.request(retryConfig);
          }
        }
      } catch {
        /* 刷新失败则登出 */
      } finally {
        refreshing = false;
      }
      tokenStore.clear();
      if (!location.hash.includes('/login')) {
        location.hash = '#/login';
      }
    }

    ElMessage.error(message || '网络异常');
    return Promise.reject(error);
  },
);

export const http = {
  get: <T = any>(url: string, params?: any) =>
    instance.get<any, T>(url, { params }),
  post: <T = any>(url: string, data?: any) =>
    instance.post<any, T>(url, data),
  put: <T = any>(url: string, data?: any) => instance.put<any, T>(url, data),
  delete: <T = any>(url: string) => instance.delete<any, T>(url),
};

export default instance;
