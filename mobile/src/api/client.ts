import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { showToast } from '../store/useToastStore';

interface ApiEnvelope<T = unknown> {
  code: number;
  message: string;
  data: T;
}

/**
 * 统一 HTTP 请求客户端：
 * 1. 动态注入用户在设置中配置的 API BaseURL 与 Bearer Token；
 * 2. 公共请求层并发写操作防重（防止短时间连点发出完全相同的非幂等写请求）；
 * 3. 遇到 401 自动尝试 RefreshToken 无感续期，失效则清理会话返回登录页；
 * 4. 统一解包后端 data 并对失败请求执行单次 Toast 提示，页面层无需重复弹窗。
 */
export const httpClient = axios.create({
  timeout: 50000,
});

const inflightWriteKeys = new Set<string>();

/**
 * 为非 GET 写请求计算请求指纹（排除 FormData 文件流），用于公共请求层防连点重发
 */
function buildWriteDedupKey(config: InternalAxiosRequestConfig): string | null {
  const method = (config.method || 'get').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return null;
  }
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    return null;
  }
  const serialized =
    typeof config.data === 'string'
      ? config.data
      : JSON.stringify(config.data ?? {});
  return `${method}:${config.url || ''}:${serialized}`;
}

function releaseWriteDedupKey(config?: InternalAxiosRequestConfig) {
  if (!config) return;
  const key = (config as InternalAxiosRequestConfig & { _dedupKey?: string })._dedupKey;
  if (key) {
    inflightWriteKeys.delete(key);
  }
}

httpClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const baseURL = useSettingsStore.getState().apiBaseUrl;
  const token = useAuthStore.getState().accessToken;
  config.baseURL = baseURL;
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const dedupKey = buildWriteDedupKey(config);
  if (dedupKey) {
    if (inflightWriteKeys.has(dedupKey)) {
      const dupErr = new Error('请求正在提交中，请勿重复点击') as Error & {
        __isDuplicateRequest?: boolean;
      };
      dupErr.__isDuplicateRequest = true;
      return Promise.reject(dupErr);
    }
    inflightWriteKeys.add(dedupKey);
    (config as InternalAxiosRequestConfig & { _dedupKey?: string })._dedupKey =
      dedupKey;
  }

  return config;
});

let refreshPromise: Promise<string | null> | null = null;

/**
 * 并发 401 时复用同一次刷新令牌请求，避免多请求竞争导致重复登出
 */
async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }
  const currentRefresh = useAuthStore.getState().refreshToken;
  if (!currentRefresh) {
    return null;
  }
  const baseURL = useSettingsStore.getState().apiBaseUrl;
  refreshPromise = axios
    .post<ApiEnvelope<{ accessToken: string; refreshToken: string }>>(
      `${baseURL}/auth/refresh`,
      { refreshToken: currentRefresh },
      { timeout: 10000 },
    )
    .then(async (res) => {
      const tokens = res.data?.data;
      if (tokens?.accessToken && tokens?.refreshToken) {
        await useAuthStore
          .getState()
          .setTokens(tokens.accessToken, tokens.refreshToken);
        return tokens.accessToken;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

httpClient.interceptors.response.use(
  (response) => {
    releaseWriteDedupKey(response.config);
    const payload = response.data as ApiEnvelope;
    if (payload && typeof payload === 'object' && 'data' in payload) {
      return payload.data as any;
    }
    return response.data;
  },
  async (error: AxiosError<ApiEnvelope> & { __isDuplicateRequest?: boolean }) => {
    if (error?.__isDuplicateRequest) {
      return Promise.reject(error);
    }

    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retried?: boolean;
      _dedupKey?: string;
      _silentError?: boolean;
    };
    releaseWriteDedupKey(originalRequest);

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retried &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      originalRequest._retried = true;
      const newToken = await tryRefreshAccessToken();
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return httpClient(originalRequest);
      }
      await useAuthStore.getState().clearSession();
      showToast('登录已过期，请重新登录', 'error');
      return Promise.reject(error);
    }

    const backendMsg = error.response?.data?.message;
    const readableMsg =
      backendMsg ||
      (error.code === 'ECONNABORTED'
        ? '网络请求超时，请检查服务器连接'
        : error.message?.includes('Network Error')
          ? '无法连接到后端服务器，请核对服务器地址配置'
          : '请求处理失败，请稍后重试');

    // 启动静默检查版本等后台探测请求可显式关闭全局错误弹窗，避免打扰用户
    if (!originalRequest?._silentError) {
      showToast(readableMsg, 'error');
    }
    return Promise.reject(new Error(readableMsg));
  },
);

/**
 * 将后端返回的静态资源相对路径（如 /uploads/xxx.jpg）拼接为完整可加载图片 URL
 */
export function resolveUploadUrl(relativeOrFullUrl: string): string {
  if (!relativeOrFullUrl) return '';
  if (/^https?:\/\//i.test(relativeOrFullUrl)) {
    return relativeOrFullUrl;
  }
  const apiBase = useSettingsStore.getState().apiBaseUrl;
  const serverOrigin = apiBase.replace(/\/api\/?$/, '');
  return `${serverOrigin}${relativeOrFullUrl.startsWith('/') ? '' : '/'}${relativeOrFullUrl}`;
}
