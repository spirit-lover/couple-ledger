import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { useAuthStore } from '../store/useAuthStore';
import {
  AnalyticsEventPayload,
  AnalyticsSendResult,
  AnalyticsTransport,
} from './types';

/**
 * 独立静默 HTTP 埋点上报通道：
 * 不复用业务 httpClient，彻底隔离业务防重锁、错误 Toast 弹窗与 401 强制登出逻辑
 */
const analyticsHttp = axios.create({
  timeout: 10000,
});

export class HttpAnalyticsTransport implements AnalyticsTransport {
  async sendBatch(
    events: AnalyticsEventPayload[],
  ): Promise<AnalyticsSendResult> {
    if (events.length === 0) {
      return { ok: true };
    }
    const accessToken = useAuthStore.getState().accessToken;
    if (!API_BASE_URL) {
      return { ok: false };
    }

    try {
      await analyticsHttp.post(
        `${API_BASE_URL}/analytics/events`,
        { events },
        {
          headers: accessToken
            ? { Authorization: `Bearer ${accessToken}` }
            : undefined,
        },
      );
      return { ok: true };
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      // 400/413/422 等客户端载荷格式错误时丢弃异常批次，防止队列永久卡死
      if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        return { ok: false, dropBatch: true };
      }
      return { ok: false };
    }
  }
}
