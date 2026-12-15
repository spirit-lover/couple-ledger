import { APP_VERSION } from '../utils/version';
import { generateUniqueId } from './id';
import {
  AnalyticsEventName,
  AnalyticsEventPayload,
  AnalyticsEventPropertiesMap,
  AnalyticsEventType,
  AnalyticsPlatform,
  AnalyticsStorage,
  AnalyticsTransport,
} from './types';

export interface AnalyticsTrackerOptions {
  transport: AnalyticsTransport;
  storage: AnalyticsStorage;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  sessionTimeoutMs?: number;
  platform?: AnalyticsPlatform;
  appVersion?: string;
  osVersion?: string | null;
  now?: () => number;
}

function inferEventType(eventName: AnalyticsEventName): AnalyticsEventType {
  if (
    eventName === 'app_launch' ||
    eventName === 'app_foreground' ||
    eventName === 'app_background'
  ) {
    return 'lifecycle';
  }
  if (eventName === 'page_view' || eventName === 'page_leave') {
    return 'page';
  }
  return 'action';
}

/**
 * 移动端自研埋点核心引擎：
 * - 内存事件队列 + 达到阈值/定时/切后台批量上报
 * - 本地离线文件持久化兜底（断网或杀进程重启后自动补发）
 * - 自动维护会话 ID（切后台超过 30 分钟轮换新会话）与页面停留时长
 */
export class AnalyticsTracker {
  private readonly transport: AnalyticsTransport;
  private readonly storage: AnalyticsStorage;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;
  private readonly sessionTimeoutMs: number;
  private readonly platform: AnalyticsPlatform;
  private readonly appVersion: string;
  private readonly osVersion: string | null;
  private readonly now: () => number;

  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private anonymousId = generateUniqueId('anon');
  private sessionId = generateUniqueId('sess');
  private sessionStartMs: number;
  private lastBackgroundMs: number | null = null;

  private currentPage: string | null = null;
  private currentPageEnterMs: number | null = null;

  private queue: AnalyticsEventPayload[] = [];
  private isFlushing = false;
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: AnalyticsTrackerOptions) {
    this.transport = options.transport;
    this.storage = options.storage;
    this.batchSize = options.batchSize ?? 10;
    this.flushIntervalMs = options.flushIntervalMs ?? 15000;
    this.maxQueueSize = options.maxQueueSize ?? 500;
    this.sessionTimeoutMs = options.sessionTimeoutMs ?? 30 * 60 * 1000;
    this.platform = options.platform ?? 'android';
    this.appVersion = options.appVersion ?? APP_VERSION;
    this.osVersion = options.osVersion ?? null;
    this.now = options.now ?? (() => Date.now());
    this.sessionStartMs = this.now();
  }

  /**
   * 初始化埋点引擎：恢复持久化匿名 ID 与离线缓存队列，并启动定时上报
   */
  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      const [anonId, persistedQueue] = await Promise.all([
        this.storage.getOrCreateAnonymousId(),
        this.storage.loadQueue(),
      ]);
      this.anonymousId = anonId;

      if (persistedQueue.length > 0) {
        // 将离线缓存事件前置合并，并按 eventId 去重
        const existingIds = new Set(this.queue.map((e) => e.eventId));
        const merged = [
          ...persistedQueue.filter((e) => !existingIds.has(e.eventId)),
          ...this.queue,
        ];
        this.queue = merged.slice(-this.maxQueueSize);
      }

      this.initialized = true;
      this.startTimer();

      if (this.queue.length > 0) {
        void this.flush();
      }
    })();

    return this.initPromise;
  }

  /**
   * 上报强类型业务或生命周期事件
   */
  track<K extends AnalyticsEventName>(
    eventName: K,
    properties?: AnalyticsEventPropertiesMap[K],
    options?: {
      pageName?: string | null;
      durationMs?: number | null;
      eventType?: AnalyticsEventType;
    },
  ): void {
    const timestamp = this.now();
    const payload: AnalyticsEventPayload = {
      eventId: generateUniqueId('evt'),
      eventName,
      eventType: options?.eventType ?? inferEventType(eventName),
      anonymousId: this.anonymousId,
      sessionId: this.sessionId,
      pageName:
        options?.pageName !== undefined ? options.pageName : this.currentPage,
      durationMs:
        typeof options?.durationMs === 'number'
          ? Math.max(0, Math.round(options.durationMs))
          : null,
      platform: this.platform,
      appVersion: this.appVersion,
      osVersion: this.osVersion,
      properties:
        properties && Object.keys(properties).length > 0
          ? (properties as Record<string, unknown>)
          : null,
      clientTime: new Date(timestamp).toISOString(),
    };

    this.queue.push(payload);
    if (this.queue.length > this.maxQueueSize) {
      this.queue = this.queue.slice(-this.maxQueueSize);
    }

    // 异步持久化队列，防止突发性杀进程丢失事件
    void this.storage.saveQueue(this.queue);

    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }

  /**
   * 路由切换追踪：自动结算上一页面停留时长（page_leave）并记录新页面曝光（page_view）
   */
  trackScreenChange(nextPage: string | null | undefined): void {
    if (!nextPage) {
      return;
    }
    const prevPage = this.currentPage;
    if (prevPage === nextPage) {
      return;
    }

    const nowMs = this.now();
    if (prevPage && this.currentPageEnterMs !== null) {
      const durationMs = Math.max(0, nowMs - this.currentPageEnterMs);
      this.track(
        'page_leave',
        { toPage: nextPage },
        { pageName: prevPage, durationMs, eventType: 'page' },
      );
    }

    this.currentPage = nextPage;
    this.currentPageEnterMs = nowMs;
    this.track(
      'page_view',
      { fromPage: prevPage },
      { pageName: nextPage, eventType: 'page' },
    );
  }

  /**
   * App 回到前台：若切后台超过 30 分钟则轮换会话 ID，并重置当前页面计时起点
   */
  onAppForeground(): void {
    const nowMs = this.now();
    let sessionRotated = false;
    if (
      this.lastBackgroundMs !== null &&
      nowMs - this.lastBackgroundMs >= this.sessionTimeoutMs
    ) {
      this.sessionId = generateUniqueId('sess');
      this.sessionStartMs = nowMs;
      sessionRotated = true;
    }
    this.lastBackgroundMs = null;
    if (this.currentPage) {
      this.currentPageEnterMs = nowMs;
    }
    this.track('app_foreground', { sessionRotated }, { eventType: 'lifecycle' });
  }

  /**
   * App 退入后台：结算当前页面停留与会话时长，并立即触发一次批量上报
   */
  onAppBackground(): void {
    const nowMs = this.now();
    this.lastBackgroundMs = nowMs;

    if (this.currentPage && this.currentPageEnterMs !== null) {
      const durationMs = Math.max(0, nowMs - this.currentPageEnterMs);
      this.track(
        'page_leave',
        { toPage: '__background__' },
        { pageName: this.currentPage, durationMs, eventType: 'page' },
      );
      this.currentPageEnterMs = null;
    }

    const sessionDurationMs = Math.max(0, nowMs - this.sessionStartMs);
    this.track(
      'app_background',
      { sessionDurationMs },
      { eventType: 'lifecycle' },
    );

    void this.flush();
  }

  /**
   * 立即批量冲刷内存队列到服务端；失败时安全回队并落盘，不丢数据
   */
  async flush(): Promise<void> {
    if (this.isFlushing || this.queue.length === 0) {
      return;
    }
    this.isFlushing = true;

    try {
      while (this.queue.length > 0) {
        const batch = this.queue.slice(0, this.batchSize);
        const result = await this.transport.sendBatch(batch);

        if (result.ok || result.dropBatch) {
          this.queue = this.queue.slice(batch.length);
          await this.storage.saveQueue(this.queue);
        } else {
          // 网络错误或 5xx：保留队列并持久化，等待下次定时/切后台或重启重试
          await this.storage.saveQueue(this.queue);
          break;
        }
      }
    } catch {
      await this.storage.saveQueue(this.queue);
    } finally {
      this.isFlushing = false;
    }
  }

  getQueueLength(): number {
    return this.queue.length;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  dispose(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private startTimer(): void {
    if (this.flushTimer || this.flushIntervalMs <= 0) {
      return;
    }
    this.flushTimer = setInterval(() => {
      if (this.queue.length > 0) {
        void this.flush();
      }
    }, this.flushIntervalMs);
  }
}
