import { AnalyticsTracker } from './tracker';
import {
  AnalyticsEventPayload,
  AnalyticsSendResult,
  AnalyticsStorage,
  AnalyticsTransport,
} from './types';

function createMemoryStorage(initialQueue: AnalyticsEventPayload[] = []) {
  let savedQueue: AnalyticsEventPayload[] = [...initialQueue];
  const storage: AnalyticsStorage = {
    getOrCreateAnonymousId: jest.fn(async () => 'anon_test_device'),
    loadQueue: jest.fn(async () => [...savedQueue]),
    saveQueue: jest.fn(async (events: AnalyticsEventPayload[]) => {
      savedQueue = [...events];
    }),
  };
  return {
    storage,
    getSavedQueue: () => savedQueue,
  };
}

describe('AnalyticsTracker', () => {
  it('达到 batchSize 阈值时应自动批量上报并清空离线缓存', async () => {
    const { storage, getSavedQueue } = createMemoryStorage();
    const sentBatches: AnalyticsEventPayload[][] = [];
    const transport: AnalyticsTransport = {
      sendBatch: jest.fn(async (events): Promise<AnalyticsSendResult> => {
        sentBatches.push(events);
        return { ok: true };
      }),
    };

    const tracker = new AnalyticsTracker({
      transport,
      storage,
      batchSize: 3,
      flushIntervalMs: 0,
      platform: 'android',
      appVersion: '1.0.0',
      osVersion: '34',
    });

    await tracker.init();
    tracker.track('app_launch', { hasSession: true });
    tracker.track('home_view_mode_change', { viewMode: 'calendar' });
    expect(sentBatches).toHaveLength(0);

    tracker.track('stats_period_change', { period: 'year' });
    // 等待异步 flush 完成
    await new Promise<void>((r) => setImmediate(() => r()));

    expect(sentBatches).toHaveLength(1);
    expect(sentBatches[0]).toHaveLength(3);
    expect(sentBatches[0][0].anonymousId).toBe('anon_test_device');
    expect(tracker.getQueueLength()).toBe(0);
    expect(getSavedQueue()).toHaveLength(0);
    tracker.dispose();
  });

  it('网络上报失败时应保留事件并落盘，下次 init 可恢复补发', async () => {
    const { storage, getSavedQueue } = createMemoryStorage();
    let shouldFail = true;
    const transport: AnalyticsTransport = {
      sendBatch: jest.fn(async (): Promise<AnalyticsSendResult> => {
        return shouldFail ? { ok: false } : { ok: true };
      }),
    };

    const tracker1 = new AnalyticsTracker({
      transport,
      storage,
      batchSize: 10,
      flushIntervalMs: 0,
      platform: 'ios',
      appVersion: '1.0.0',
    });

    await tracker1.init();
    tracker1.track('couple_info_update');
    await tracker1.flush();

    expect(tracker1.getQueueLength()).toBe(1);
    expect(getSavedQueue()).toHaveLength(1);
    tracker1.dispose();

    // 模拟杀进程重启后网络恢复
    shouldFail = false;
    const tracker2 = new AnalyticsTracker({
      transport,
      storage,
      batchSize: 10,
      flushIntervalMs: 0,
      platform: 'ios',
      appVersion: '1.0.0',
    });

    await tracker2.init();
    await new Promise<void>((r) => setImmediate(() => r()));

    expect(tracker2.getQueueLength()).toBe(0);
    expect(getSavedQueue()).toHaveLength(0);
    tracker2.dispose();
  });

  it('应准确计算页面停留时长并在切后台超 30 分钟后轮换 sessionId', async () => {
    let currentTime = 1_700_000_000_000;
    const { storage } = createMemoryStorage();
    const sent: AnalyticsEventPayload[] = [];
    const transport: AnalyticsTransport = {
      sendBatch: jest.fn(async (events): Promise<AnalyticsSendResult> => {
        sent.push(...events);
        return { ok: true };
      }),
    };

    const tracker = new AnalyticsTracker({
      transport,
      storage,
      batchSize: 50,
      flushIntervalMs: 0,
      sessionTimeoutMs: 30 * 60 * 1000,
      platform: 'android',
      appVersion: '1.0.0',
      now: () => currentTime,
    });

    await tracker.init();
    const firstSessionId = tracker.getSessionId();

    tracker.trackScreenChange('Home');
    currentTime += 5000;
    tracker.trackScreenChange('Stats');
    currentTime += 3000;
    tracker.onAppBackground();
    await new Promise<void>((r) => setImmediate(() => r()));

    const homeLeave = sent.find(
      (e) => e.eventName === 'page_leave' && e.pageName === 'Home',
    );
    const statsLeave = sent.find(
      (e) => e.eventName === 'page_leave' && e.pageName === 'Stats',
    );
    expect(homeLeave?.durationMs).toBe(5000);
    expect(statsLeave?.durationMs).toBe(3000);

    // 31 分钟后回到前台，应生成新 sessionId
    currentTime += 31 * 60 * 1000;
    tracker.onAppForeground();
    expect(tracker.getSessionId()).not.toBe(firstSessionId);
    tracker.dispose();
  });

  it('队列超过 maxQueueSize 上限时应丢弃最旧事件防内存膨胀', async () => {
    const { storage } = createMemoryStorage();
    const transport: AnalyticsTransport = {
      sendBatch: jest.fn(async () => ({ ok: false })),
    };

    const tracker = new AnalyticsTracker({
      transport,
      storage,
      batchSize: 100,
      maxQueueSize: 3,
      flushIntervalMs: 0,
      platform: 'web',
      appVersion: '1.0.0',
    });

    await tracker.init();
    tracker.track('couple_unbind');
    tracker.track('profile_nickname_update');
    tracker.track('couple_info_update');
    tracker.track('auth_logout');

    expect(tracker.getQueueLength()).toBe(3);
    tracker.dispose();
  });
});
