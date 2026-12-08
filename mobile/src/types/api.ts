export type ViewScope = 'all' | 'mine' | 'partner';
export type TransactionType = 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'REFUND';
export type TransactionOwnership = 'PERSONAL' | 'SHARED';
export type AccountType = 'CASH' | 'WECHAT' | 'ALIPAY' | 'BANK' | 'CREDIT' | 'OTHER';
export type ReportPeriod = 'week' | 'month' | 'year';

export interface PartnerBrief {
  id: string;
  username: string;
  nickname: string;
  avatarUrl: string | null;
}

export interface UserProfile {
  id: string;
  username: string;
  nickname: string;
  avatarUrl: string | null;
  inviteCode: string;
  coupleSpaceId: string | null;
  partner: PartnerBrief | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: UserProfile;
}

export interface CoupleInfoResponse {
  isBound: boolean;
  myInviteCode: string;
  qrPayload: string;
  space: {
    id: string;
    spaceName: string;
    anniversaryDate: string | null;
    togetherDays: number | null;
    createdAt: string;
  } | null;
  partner: PartnerBrief | null;
}

export interface AccountItem {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  icon: string;
  color: string;
  balance: number;
  includeInNetWorth: boolean;
  sortOrder: number;
}

export interface AccountsSummaryResponse {
  summary: {
    totalAssets: number;
    totalLiabilities: number;
    netWorth: number;
  };
  accounts: AccountItem[];
}

export interface CategoryItem {
  id: string;
  userId: string;
  name: string;
  type: 'EXPENSE' | 'INCOME';
  icon: string;
  color: string;
  isSystem: boolean;
  sortOrder: number;
}

export interface ReactionItem {
  id: string;
  userId: string;
  emoji: string;
}

export interface CommentItem {
  id: string;
  userId: string;
  nickname: string;
  avatarUrl: string | null;
  isMine: boolean;
  content: string;
  createdAt: string;
}

export interface InteractionFeedItem {
  id: string;
  kind: 'REACTION' | 'COMMENT';
  transactionId: string;
  actorId: string;
  actorNickname: string;
  emoji: string | null;
  content: string | null;
  billCategoryName: string;
  billCategoryIcon: string;
  billAmount: number;
  billNote: string;
  isRead: boolean;
  createdAt: string;
}

export interface UnreadInteractionsResponse {
  unreadCount: number;
  items: InteractionFeedItem[];
}

export interface TransactionItem {
  id: string;
  userId: string;
  coupleSpaceId: string | null;
  isMine: boolean;
  recorder: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
  };
  type: TransactionType;
  amount: number;
  refundedAmount: number;
  categoryId: string | null;
  category: {
    id: string;
    name: string;
    icon: string;
    color: string;
  } | null;
  accountId: string;
  account: {
    id: string;
    name: string;
    icon: string;
  } | null;
  targetAccountId: string | null;
  targetAccount: {
    id: string;
    name: string;
    icon: string;
  } | null;
  relatedTransactionId: string | null;
  ownership: TransactionOwnership;
  needAa: boolean;
  payerShareAmount: number | null;
  settlementId: string | null;
  isPrivate: boolean;
  occurredAt: string;
  note: string;
  tags: string[];
  images: string[];
  reactions: ReactionItem[];
  commentCount: number;
  comments?: CommentItem[];
  createdAt: string;
}

export interface TransactionsListResponse {
  summary: {
    totalExpense: number;
    totalIncome: number;
    netBalance: number;
    sharedExpense: number;
    count: number;
  };
  items: TransactionItem[];
}

export interface CalendarDayStat {
  date: string;
  expense: number;
  income: number;
  count: number;
}

export interface CalendarResponse {
  yearMonth: string;
  days: CalendarDayStat[];
}

export interface BudgetSection {
  budgetId: string | null;
  totalBudget: number;
  totalSpent: number;
  remaining: number;
  usagePercent: number;
  isOverBudget: boolean;
  categoryBudgets: Array<{
    id: string;
    categoryId: string;
    categoryName: string;
    categoryIcon: string;
    amount: number;
    spent: number;
    remaining: number;
    usagePercent: number;
    isOverBudget: boolean;
  }>;
}

export interface BudgetOverviewResponse {
  yearMonth: string;
  personal: BudgetSection;
  couple: BudgetSection | null;
}

export interface SettlementSummaryResponse {
  isBound: boolean;
  unsettledCount: number;
  totalSharedAmount: number;
  myPaidTotal: number;
  partnerPaidTotal: number;
  netAmount: number;
  direction: 'PARTNER_OWES_ME' | 'I_OWE_PARTNER' | 'BALANCED' | 'NONE';
  fromUser: { id: string; nickname: string } | null;
  toUser: { id: string; nickname: string } | null;
  pendingBills: Array<{
    id: string;
    payerId: string;
    payerNickname: string;
    effectiveAmount: number;
    otherOwesAmount: number;
    note: string;
    occurredAt: string;
  }>;
  history: Array<{
    id: string;
    netAmount: number;
    totalSharedAmount: number;
    transactionCount: number;
    note: string;
    createdAt: string;
  }>;
}

export interface SavingsGoalItem {
  id: string;
  coupleSpaceId: string | null;
  ownerUserId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  icon: string;
  color: string;
  deadline: string | null;
  status: 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  progressPercent: number;
  contributions: Array<{
    userId: string;
    nickname: string;
    netAmount: number;
  }>;
  recentRecords: Array<{
    id: string;
    goalId: string;
    userId: string;
    nickname: string;
    type: 'DEPOSIT' | 'WITHDRAW';
    amount: number;
    note: string;
    createdAt: string;
  }>;
}

export interface RecurringRuleItem {
  id: string;
  userId: string;
  name: string;
  type: 'EXPENSE' | 'INCOME';
  amount: number;
  categoryId: string;
  accountId: string;
  ownership: TransactionOwnership;
  needAa: boolean;
  frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  nextRunDate: string;
  lastRunDate: string | null;
  isActive: boolean;
  note: string;
}

export interface ReportAnalyticsResponse {
  period: ReportPeriod;
  startDate: string;
  endDate: string;
  viewScope: ViewScope;
  summary: TransactionsListResponse['summary'];
  trend: Array<{
    key: string;
    label: string;
    expense: number;
    income: number;
  }>;
  expenseBreakdown: Array<{
    name: string;
    icon: string;
    color: string;
    amount: number;
    count: number;
    percent: number;
  }>;
  incomeBreakdown: Array<{
    name: string;
    icon: string;
    color: string;
    amount: number;
    count: number;
    percent: number;
  }>;
  coupleComparison: {
    isBound: boolean;
    myNickname: string;
    partnerNickname: string;
    myExpense: number;
    partnerExpense: number;
    sharedExpense: number;
    myPercent: number;
    partnerPercent: number;
  };
  topExpenses: TransactionItem[];
}
