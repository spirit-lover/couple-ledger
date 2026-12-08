import {
  AccountItem,
  AccountType,
  AccountsSummaryResponse,
  AuthResponse,
  BudgetOverviewResponse,
  CalendarResponse,
  CategoryItem,
  CoupleInfoResponse,
  RecurringRuleItem,
  ReportAnalyticsResponse,
  ReportPeriod,
  SavingsGoalItem,
  SettlementSummaryResponse,
  TransactionItem,
  TransactionOwnership,
  TransactionType,
  TransactionsListResponse,
  UnreadInteractionsResponse,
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
  updateProfile: (data: { nickname?: string; avatarUrl?: string }) =>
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
  }) => httpClient.post<any, CoupleInfoResponse>('/couples/bind', data),
  updateInfo: (data: { spaceName?: string; anniversaryDate?: string }) =>
    httpClient.patch<any, CoupleInfoResponse>('/couples/info', data),
  unbind: () => httpClient.post<any, { unbound: boolean }>('/couples/unbind'),
};

/**
 * 多资产账户接口集合
 */
export const accountsApi = {
  list: () => httpClient.get<any, AccountsSummaryResponse>('/accounts'),
  create: (data: {
    name: string;
    type: AccountType;
    icon?: string;
    color?: string;
    balance?: number;
    includeInNetWorth?: boolean;
  }) => httpClient.post<any, AccountItem>('/accounts', data),
  update: (
    id: string,
    data: Partial<{
      name: string;
      type: AccountType;
      balance: number;
      includeInNetWorth: boolean;
    }>,
  ) => httpClient.patch<any, AccountItem>(`/accounts/${id}`, data),
  archive: (id: string) =>
    httpClient.delete<any, { archived: boolean }>(`/accounts/${id}`),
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
 * 情侣账单未读互动消息与一键已读接口集合
 */
export const interactionsApi = {
  getUnread: () =>
    httpClient.get<any, UnreadInteractionsResponse>('/interactions/unread'),
  markRead: (transactionId?: string) =>
    httpClient.post<any, UnreadInteractionsResponse>(
      '/interactions/mark-read',
      transactionId ? { transactionId } : {},
    ),
};

/**
 * 账单核心记账、三视角查询、日历视图、互动与私密切换接口集合
 */
export const transactionsApi = {
  list: (params: {
    viewScope?: ViewScope;
    yearMonth?: string;
    startDate?: string;
    endDate?: string;
    type?: TransactionType;
    categoryId?: string;
    accountId?: string;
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

  detail: (id: string) =>
    httpClient.get<any, TransactionItem>(`/transactions/${id}`),

  create: (data: {
    type: TransactionType;
    amount: number;
    categoryId?: string | null;
    accountId: string;
    targetAccountId?: string | null;
    relatedTransactionId?: string | null;
    ownership?: TransactionOwnership;
    needAa?: boolean;
    payerShareAmount?: number | null;
    isPrivate?: boolean;
    occurredAt?: string;
    note?: string;
    tags?: string[];
    images?: string[];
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

  toggleReaction: (id: string, emoji: string) =>
    httpClient.post<any, TransactionItem>(`/transactions/${id}/reactions`, {
      emoji,
    }),

  addComment: (id: string, content: string) =>
    httpClient.post<any, TransactionItem>(`/transactions/${id}/comments`, {
      content,
    }),

  removeComment: (commentId: string) =>
    httpClient.delete<any, TransactionItem>(
      `/transactions/comments/${commentId}`,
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
 * 情侣共同存钱罐接口集合
 */
export const savingsApi = {
  list: () => httpClient.get<any, SavingsGoalItem[]>('/savings'),
  create: (data: {
    name: string;
    targetAmount: number;
    icon?: string;
    color?: string;
    deadline?: string;
  }) => httpClient.post<any, SavingsGoalItem[]>('/savings', data),
  operate: (
    goalId: string,
    data: {
      type: 'DEPOSIT' | 'WITHDRAW';
      amount: number;
      accountId?: string;
      note?: string;
    },
  ) =>
    httpClient.post<any, SavingsGoalItem[]>(
      `/savings/${goalId}/records`,
      data,
    ),
  remove: (goalId: string) =>
    httpClient.delete<any, SavingsGoalItem[]>(`/savings/${goalId}`),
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
    accountId: string;
    ownership?: TransactionOwnership;
    needAa?: boolean;
    frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    nextRunDate?: string;
    note?: string;
  }) => httpClient.post<any, RecurringRuleItem[]>('/recurring', data),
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
 * 凭证上传与微信/支付宝 CSV 导入导出接口集合
 */
export const importExportApi = {
  uploadImage: async (uri: string, filename = 'receipt.jpg') => {
    const formData = new FormData();
    formData.append('file', {
      uri,
      name: filename,
      type: 'image/jpeg',
    } as any);
    return httpClient.post<any, { url: string; filename: string }>(
      '/uploads/image',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );
  },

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
