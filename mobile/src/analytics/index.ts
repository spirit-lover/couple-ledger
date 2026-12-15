import { Platform } from 'react-native';
import { DefaultAnalyticsStorage } from './storage';
import { AnalyticsTracker } from './tracker';
import { HttpAnalyticsTransport } from './transport';
import { AnalyticsPlatform } from './types';

export * from './types';
export { AnalyticsTracker } from './tracker';

function detectPlatform(): AnalyticsPlatform {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'web') return 'web';
  return 'android';
}

function detectOsVersion(): string | null {
  try {
    return Platform.Version !== undefined ? String(Platform.Version) : null;
  } catch {
    return null;
  }
}

/**
 * 全局埋点追踪单例：供应用入口、路由导航及各业务页面直接调用
 */
export const analytics = new AnalyticsTracker({
  transport: new HttpAnalyticsTransport(),
  storage: new DefaultAnalyticsStorage(),
  platform: detectPlatform(),
  osVersion: detectOsVersion(),
});
