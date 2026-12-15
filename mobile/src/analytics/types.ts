import { ReportPeriod, TransactionOwnership, TransactionType, ViewScope } from '../types/api';
import { ThemeMode } from '../store/useSettingsStore';

export type AnalyticsEventType = 'lifecycle' | 'page' | 'action' | 'error';
export type AnalyticsPlatform = 'android' | 'ios' | 'web';

/**
 * 全链路埋点事件字典与强类型脱敏属性约束：
 * 严禁在 properties 中采集密码、Token、账单备注（note）或具体金额数值等敏感信息
 */
export interface AnalyticsEventPropertiesMap {
  // 1. 应用生命周期
  app_launch: {
    hasSession: boolean;
  };
  app_foreground: {
    sessionRotated: boolean;
  };
  app_background: {
    sessionDurationMs: number;
  };

  // 2. 页面导航与停留
  page_view: {
    fromPage?: string | null;
  };
  page_leave: {
    toPage?: string | null;
  };

  // 3. 认证与账户
  auth_login_success: Record<string, never>;
  auth_login_fail: {
    mode: 'login' | 'register';
  };
  auth_register_success: Record<string, never>;
  auth_logout: Record<string, never>;
  profile_nickname_update: Record<string, never>;

  // 4. 账单核心记账与操作
  transaction_create: {
    type: TransactionType;
    ownership: TransactionOwnership;
    isPrivate: boolean;
    hasNote: boolean;
    tagCount: number;
  };
  transaction_update: {
    type: TransactionType;
    ownership: TransactionOwnership;
    isPrivate: boolean;
  };
  transaction_delete: {
    type: TransactionType;
  };
  transaction_refund_create: {
    originType: TransactionType;
  };
  transaction_toggle_privacy: {
    isPrivate: boolean;
    screen: 'TransactionDetail' | 'Profile';
  };

  // 5. 视图与统计筛选
  view_scope_change: {
    scope: ViewScope;
    screen: 'Home' | 'Stats';
  };
  home_view_mode_change: {
    viewMode: 'list' | 'calendar';
  };
  stats_period_change: {
    period: ReportPeriod;
  };

  // 6. 情侣空间
  couple_bind_success: {
    syncHistoryScope: 'ALL' | 'CURRENT_MONTH' | 'NONE';
  };
  couple_unbind: Record<string, never>;
  couple_sync_history: {
    syncedCount: number;
  };
  couple_info_update: Record<string, never>;

  // 7. 预算、分类、周期记账、导入导出与设置
  budget_upsert: {
    scope: 'PERSONAL' | 'COUPLE';
    hasCoupleBudget: boolean;
  };
  category_create: {
    categoryType: 'EXPENSE' | 'INCOME';
  };
  category_archive: {
    categoryType: 'EXPENSE' | 'INCOME';
  };
  recurring_create: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    type: 'EXPENSE' | 'INCOME';
  };
  recurring_run_now: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  };
  recurring_delete: {
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  };
  bill_import_csv: {
    source: 'WECHAT' | 'ALIPAY' | 'UNKNOWN';
    importedCount: number;
    skippedCount: number;
  };
  bill_export_csv: {
    viewScope: ViewScope;
  };
  theme_mode_change: {
    themeMode: ThemeMode;
  };
  reminder_toggle: {
    enabled: boolean;
  };
  app_version_check: {
    hasUpdate: boolean;
    forceUpdate: boolean;
  };
  app_update_prompt_shown: {
    forceUpdate: boolean;
    latestVersion: string;
  };
}

export type AnalyticsEventName = keyof AnalyticsEventPropertiesMap;

export interface AnalyticsEventPayload {
  eventId: string;
  eventName: AnalyticsEventName;
  eventType: AnalyticsEventType;
  anonymousId: string;
  sessionId: string;
  pageName?: string | null;
  durationMs?: number | null;
  platform: AnalyticsPlatform;
  appVersion: string;
  osVersion?: string | null;
  properties?: Record<string, unknown> | null;
  clientTime: string;
}

export interface AnalyticsSendResult {
  ok: boolean;
  /** true 表示客户端参数或永久性 4xx 错误，应丢弃该批次避免死循环重试 */
  dropBatch?: boolean;
}

export interface AnalyticsTransport {
  sendBatch(events: AnalyticsEventPayload[]): Promise<AnalyticsSendResult>;
}

export interface AnalyticsStorage {
  getOrCreateAnonymousId(): Promise<string>;
  loadQueue(): Promise<AnalyticsEventPayload[]>;
  saveQueue(events: AnalyticsEventPayload[]): Promise<void>;
}
