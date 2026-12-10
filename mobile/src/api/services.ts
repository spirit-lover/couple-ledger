import {
  AppVersionCheckResponse,
  AuthResponse,
  BudgetOverviewResponse,
  CalendarResponse,
  CategoryItem,
  CoupleInfoResponse,
  RecurringRuleItem,
  ReportAnalyticsResponse,
  ReportPeriod,
  SettlementSummaryResponse,
  TransactionItem,
  TransactionOwnership,
  TransactionType,
  TransactionsListResponse,
  UserProfile,
  ViewScope,
} from '../types/api';
import { httpClient } from './client';

/**
 * 认证与个人资料接口集合
 */
export const authApi = {
  register: (data: { username: string; password: string; nickname?: string }) =>
    httpClient.post<any, AuthResponse>('/auth/register', data),
  login: (data: { username: string; password: string }) =>
    httpClient.post<any, AuthResponse>('/auth/login', data),
  me: () => httpClient.get<any, UserProfile>('/auth/me'),
  updateProfile: (data: { nickname?: string }) =>
    httpClient.patch<any, UserProfile>('/auth/profile', data),
};

/**
 * 情侣空间绑定与纪念日接口集合
 */
export const couplesApi = {
  getInfo: () => httpClient.get<any, CoupleInfoResponse>('/couples/info'),
  bind: (data: {
    inviteCode: string;
    anniversaryDate?: string;
    spaceName?: string;
    syncHistoryScope?: 'ALL' | 'CURRENT_MONTH' | 'NONE';
  }) => httpClient.post<any, CoupleInfoResponse>('/couples/bind', data),
  syncHistory: (scope: 'ALL' | 'CURRENT_MONTH' = 'ALL') =>
    httpClient.post<any, { syncedCount: number }>('/couples/sync-history', {
      scope,
    }),
  updateInfo: (data: { spaceName?: string; anniversaryDate?: string }) =>
    httpClient.patch<any, CoupleInfoResponse>('/couples/info', data),
  unbind: () => httpClient.post<any, { unbound: boolean }>('/couples/unbind'),
};

/**
 * 收支分类管理接口集合
 */
export const categoriesApi = {
  list: (type?: 'EXPENSE' | 'INCOME') =>
    httpClient.get<any, CategoryItem[]>('/categories', {
      params: type ? { type } : undefined,
    }),
  create: (data: {
    name: string;
    type: 'EXPENSE' | 'INCOME';
    icon?: string;
    color?: string;
  }) => httpClient.post<any, CategoryItem>('/categories', data),
  update: (
    id: string,
    data: Partial<{
      name: string;
      icon: string;
      color: string;
      sortOrder: number;
    }>,
  ) => httpClient.patch<any, CategoryItem>(`/categories/${id}`, data),
  archive: (id: string) =>
    httpClient.delete<any, { archived: boolean }>(`/categories/${id}`),
};

/**
 * 账单核心记账、三视角查询、日历视图与私密切换接口集合
 */
export const transactionsApi = {
  list: (params: {
    viewScope?: ViewScope;
    yearMonth?: string;
    startDate?: string;
    endDate?: string;
    type?: TransactionType;
    categoryId?: string;
    ownership?: TransactionOwnership;
    keyword?: string;
    minAmount?: number;
    maxAmount?: number;
  }) =>
    httpClient.get<any, TransactionsListResponse>('/transactions', { params }),

  calendar: (yearMonth: string, viewScope: ViewScope) =>
    httpClient.get<any, CalendarResponse>('/transactions/calendar', {
      params: { yearMonth, viewScope },
    }),

  privateVault: () =>
    httpClient.get<
      any,
      {
        count: number;
        totalExpense: number;
        totalIncome: number;
        items: TransactionItem[];
      }
    >('/transactions/private-vault'),

  detail: (id: string) =>
    httpClient.get<any, TransactionItem>(`/transactions/${id}`),

  create: (data: {
    type: TransactionType;
    amount: number;
    categoryId?: string | null;
    relatedTransactionId?: string | null;
    ownership?: TransactionOwnership;
    needAa?: boolean;
    payerShareAmount?: number | null;
    isPrivate?: boolean;
    occurredAt?: string;
    note?: string;
    tags?: string[];
  }) => httpClient.post<any, TransactionItem>('/transactions', data),

  update: (id: string, data: Record<string, unknown>) =>
    httpClient.patch<any, TransactionItem>(`/transactions/${id}`, data),

  togglePrivacy: (id: string) =>
    httpClient.patch<any, TransactionItem>(
      `/transactions/${id}/toggle-privacy`,
    ),

  remove: (id: string) =>
    httpClient.delete<any, { deleted: boolean; id: string }>(
      `/transactions/${id}`,
    ),
};

/**
 * AA 共同消费垫付结算接口集合
 */
export const settlementsApi = {
  summary: () =>
    httpClient.get<any, SettlementSummaryResponse>('/settlements/summary'),
  settle: (note?: string) =>
    httpClient.post<any, SettlementSummaryResponse>('/settlements/settle', {
      note,
    }),
};

/**
 * 个人与情侣共同月度预算接口集合
 */
export const budgetsApi = {
  getOverview: (yearMonth: string) =>
    httpClient.get<any, BudgetOverviewResponse>('/budgets', {
      params: { yearMonth },
    }),
  upsert: (data: {
    scope: 'PERSONAL' | 'COUPLE';
    yearMonth: string;
    categoryId?: string | null;
    amount: number;
  }) => httpClient.post<any, BudgetOverviewResponse>('/budgets', data),
};

/**
 * 周期自动记账接口集合
 */
export const recurringApi = {
  list: () => httpClient.get<any, RecurringRuleItem[]>('/recurring'),
  create: (data: {
    name: string;
    type: 'EXPENSE' | 'INCOME';
    amount: number;
    categoryId: string;
    ownership?: TransactionOwnership;
    needAa?: boolean;
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    nextRunDate?: string;
    note?: string;
  }) => httpClient.post<any, RecurringRuleItem[]>('/recurring', data),
  update: (
    id: string,
    data: Partial<{
      name: string;
      type: 'EXPENSE' | 'INCOME';
      amount: number;
      categoryId: string;
      ownership: TransactionOwnership;
      needAa: boolean;
      frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
      note: string;
    }>,
  ) => httpClient.patch<any, RecurringRuleItem[]>(`/recurring/${id}`, data),
  toggle: (id: string, isActive: boolean) =>
    httpClient.patch<any, RecurringRuleItem[]>(`/recurring/${id}/toggle`, {
      isActive,
    }),
  runNow: (id: string) =>
    httpClient.post<any, RecurringRuleItem[]>(`/recurring/${id}/run`),
  remove: (id: string) =>
    httpClient.delete<any, RecurringRuleItem[]>(`/recurring/${id}`),
};

/**
 * 多维统计报表接口集合
 */
export const reportsApi = {
  analytics: (params: {
    period: ReportPeriod;
    anchor?: string;
    viewScope: ViewScope;
  }) =>
    httpClient.get<any, ReportAnalyticsResponse>('/reports/analytics', {
      params,
    }),
};

/**
 * 微信/支付宝 CSV 导入导出接口集合
 */
export const importExportApi = {
  importCsv: async (uri: string, filename = 'bills.csv') => {
    const formData = new FormData();
    formData.append('file', {
      uri,
      name: filename,
      type: 'text/csv',
    } as any);
    return httpClient.post<
      any,
      {
        source: 'WECHAT' | 'ALIPAY' | null;
        totalParsed: number;
        importedCount: number;
        skippedDuplicateCount: number;
      }
    >('/import-export/import-csv', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  exportCsvJson: (params: { viewScope?: ViewScope; yearMonth?: string }) =>
    httpClient.get<any, { filename: string; csvContent: string }>(
      '/import-export/export-csv',
      {
        params: { ...params, format: 'json' },
      },
    ),
};

/**
 * 应用版本更新检查接口集合
 */
export const appVersionApi = {
  check: (params: {
    platform: 'android' | 'ios' | 'web';
    currentVersion: string;
    silentError?: boolean;
  }) =>
    httpClient.get<any, AppVersionCheckResponse>('/app/version', {
      params: {
        platform: params.platform,
        currentVersion: params.currentVersion,
      },
      ...(params.silentError ? ({ _silentError: true } as any) : {}),
    }),
};
