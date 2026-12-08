import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { budgetsApi, transactionsApi } from '../api/services';
import { CalendarGrid } from '../components/CalendarGrid';
import { ScopeSwitcher } from '../components/ScopeSwitcher';
import { TransactionCard } from '../components/TransactionCard';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAppTheme } from '../theme/theme';
import {
  BudgetOverviewResponse,
  CalendarDayStat,
  TransactionItem,
  TransactionsListResponse,
} from '../types/api';
import {
  formatDayHeader,
  formatMoney,
  getCurrentYearMonth,
  shiftYearMonth,
} from '../utils/calculator';

interface DayGroupItem {
  dateKey: string;
  dayExpense: number;
  dayIncome: number;
  records: TransactionItem[];
}

/**
 * 账单主首页：
 * 集成月份切换、三视角胶囊（双人合并/我的/TA的）、月度预算预警条、流水列表与日历视图切换及关键词搜索过滤
 */
export const HomeScreen: React.FC = () => {
  const colors = useAppTheme();
  const navigation = useNavigation<any>();
  const viewScope = useSettingsStore((s) => s.viewScope);
  const dataVersion = useAuthStore((s) => s.dataVersion);
  const user = useAuthStore((s) => s.user);

  const [yearMonth, setYearMonth] = useState(getCurrentYearMonth());
  const [displayMode, setDisplayMode] = useState<'list' | 'calendar'>('list');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [onlyShared, setOnlyShared] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');

  const [loading, setLoading] = useState(false);
  const [listData, setListData] = useState<TransactionsListResponse>({
    summary: {
      totalExpense: 0,
      totalIncome: 0,
      netBalance: 0,
      sharedExpense: 0,
      count: 0,
    },
    items: [],
  });
  const [calendarDays, setCalendarDays] = useState<CalendarDayStat[]>([]);
  const [budgetInfo, setBudgetInfo] = useState<BudgetOverviewResponse | null>(
    null,
  );

  /**
   * 并行拉取当前月份与视角下的账单流水、日历按日聚合及预算使用进度
   */
  const fetchHomeData = useCallback(async () => {
    setLoading(true);
    try {
      const [txRes, calRes, bgtRes] = await Promise.all([
        transactionsApi.list({
          viewScope,
          yearMonth,
          ownership: onlyShared ? 'SHARED' : undefined,
          keyword: appliedKeyword || undefined,
        }),
        transactionsApi.calendar(yearMonth, viewScope),
        budgetsApi.getOverview(yearMonth),
      ]);
      setListData(txRes);
      setCalendarDays(calRes.days);
      setBudgetInfo(bgtRes);
    } catch {
      // 错误提示由请求拦截器统一触发
    } finally {
      setLoading(false);
    }
  }, [viewScope, yearMonth, onlyShared, appliedKeyword]);

  useEffect(() => {
    fetchHomeData();
  }, [fetchHomeData, dataVersion]);

  /**
   * 按本地自然日对流水进行分组并汇总当日收支小计
   */
  const groupedDays = useMemo<DayGroupItem[]>(() => {
    const filtered = selectedDate
      ? listData.items.filter((item) => {
          const dt = new Date(item.occurredAt);
          const dKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          return dKey === selectedDate;
        })
      : listData.items;

    const map = new Map<string, DayGroupItem>();
    for (const tx of filtered) {
      const dt = new Date(tx.occurredAt);
      const dKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const group = map.get(dKey) || {
        dateKey: dKey,
        dayExpense: 0,
        dayIncome: 0,
        records: [],
      };
      if (tx.type === 'EXPENSE') {
        group.dayExpense += tx.amount;
      } else if (tx.type === 'REFUND') {
        group.dayExpense = Math.max(0, group.dayExpense - tx.amount);
      } else if (tx.type === 'INCOME') {
        group.dayIncome += tx.amount;
      }
      group.records.push(tx);
      map.set(dKey, group);
    }

    return Array.from(map.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey),
    );
  }, [listData.items, selectedDate]);

  const activeBudget =
    viewScope === 'mine'
      ? budgetInfo?.personal
      : budgetInfo?.couple && budgetInfo.couple.totalBudget > 0
        ? budgetInfo.couple
        : budgetInfo?.personal;

  const handleOpenDetail = useCallback(
    (item: TransactionItem) => {
      navigation.navigate('TransactionDetail', { transactionId: item.id });
    },
    [navigation],
  );

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <FlatList
        data={groupedDays}
        keyExtractor={(g) => g.dateKey}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={fetchHomeData}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View>
            {/* 顶部月份切换与视图模式切换 */}
            <View style={styles.headerRow}>
              <View style={styles.monthSelector}>
                <Pressable
                  onPress={() => {
                    setSelectedDate(null);
                    setYearMonth((ym) => shiftYearMonth(ym, -1));
                  }}
                  style={[
                    styles.monthArrow,
                    { backgroundColor: colors.surface },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                    ◀
                  </Text>
                </Pressable>
                <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>
                  {yearMonth.replace('-', '年')}月
                </Text>
                <Pressable
                  onPress={() => {
                    setSelectedDate(null);
                    setYearMonth((ym) => shiftYearMonth(ym, 1));
                  }}
                  style={[
                    styles.monthArrow,
                    { backgroundColor: colors.surface },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                    ▶
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => {
                  setSelectedDate(null);
                  setDisplayMode((m) => (m === 'list' ? 'calendar' : 'list'));
                }}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.modeBtnText, { color: colors.textPrimary }]}>
                  {displayMode === 'list' ? '📅 日历视图' : '📋 流水视图'}
                </Text>
              </Pressable>
            </View>

            {/* 三视角切换器 */}
            <View style={styles.scopeBox}>
              <ScopeSwitcher />
            </View>

            {/* 月度核心收支汇总面板 */}
            <View
              style={[
                styles.heroCard,
                { backgroundColor: colors.primary },
              ]}
            >
              <View style={styles.heroMain}>
                <View>
                  <Text style={styles.heroLabel}>本月净支出</Text>
                  <Text style={styles.heroExpense}>
                    {formatMoney(listData.summary.totalExpense)}
                  </Text>
                </View>
                <View style={styles.heroRightBadge}>
                  <Text style={styles.heroSharedText}>
                    共同开销 {formatMoney(listData.summary.sharedExpense)}
                  </Text>
                </View>
              </View>

              <View style={styles.heroFooter}>
                <Text style={styles.heroSubItem}>
                  收入 {formatMoney(listData.summary.totalIncome)}
                </Text>
                <Text style={styles.heroSubItem}>
                  结余 {formatMoney(listData.summary.netBalance)}
                </Text>
              </View>

              {activeBudget && activeBudget.totalBudget > 0 ? (
                <View style={styles.budgetBarBox}>
                  <View style={styles.budgetLabelRow}>
                    <Text style={styles.budgetLabelText}>
                      月预算 {formatMoney(activeBudget.totalBudget)}
                    </Text>
                    <Text style={styles.budgetLabelText}>
                      {activeBudget.isOverBudget
                        ? `已超支 ${formatMoney(Math.abs(activeBudget.remaining))}`
                        : `剩余 ${formatMoney(activeBudget.remaining)} (${activeBudget.usagePercent}%)`}
                    </Text>
                  </View>
                  <View style={styles.budgetTrack}>
                    <View
                      style={[
                        styles.budgetFill,
                        {
                          width: `${Math.min(100, activeBudget.usagePercent)}%`,
                          backgroundColor: activeBudget.isOverBudget
                            ? '#FDE047'
                            : '#FFFFFF',
                        },
                      ]}
                    />
                  </View>
                </View>
              ) : null}
            </View>

            {/* 搜索与共同消费快速筛选条 */}
            <View style={styles.filterRow}>
              <View
                style={[
                  styles.searchBox,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <TextInput
                  value={keyword}
                  onChangeText={setKeyword}
                  onSubmitEditing={() => setAppliedKeyword(keyword.trim())}
                  returnKeyType="search"
                  placeholder="搜索备注或分类关键词..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                />
                {keyword ? (
                  <Pressable
                    onPress={() => {
                      setKeyword('');
                      setAppliedKeyword('');
                    }}
                  >
                    <Text style={{ color: colors.textMuted, paddingHorizontal: 4 }}>
                      ✕
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                onPress={() => setOnlyShared((v) => !v)}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: onlyShared
                      ? colors.incomeSoft
                      : colors.surface,
                    borderColor: onlyShared ? colors.income : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: onlyShared ? colors.income : colors.textSecondary,
                  }}
                >
                  仅看共同
                </Text>
              </Pressable>
            </View>

            {/* 日历视图 */}
            {displayMode === 'calendar' ? (
              <CalendarGrid
                yearMonth={yearMonth}
                days={calendarDays}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
              />
            ) : null}

            {/* 未绑定伴侣且切换到 TA 的账单时的友好引导 */}
            {viewScope === 'partner' && !user?.partner ? (
              <Pressable
                onPress={() => navigation.navigate('CoupleAssets')}
                style={[
                  styles.bindTipCard,
                  {
                    backgroundColor: colors.partnerSoft,
                    borderColor: colors.partnerAccent,
                  },
                ]}
              >
                <Text
                  style={[styles.bindTipTitle, { color: colors.partnerAccent }]}
                >
                  💑 还没有绑定对象哦
                </Text>
                <Text
                  style={[styles.bindTipDesc, { color: colors.textSecondary }]}
                >
                  点击前往「情侣与资产」输入对方邀请码或扫码绑定，即可实时互相查看账单～
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        renderItem={({ item: group }) => (
          <View style={styles.dayGroup}>
            <View style={styles.dayHeader}>
              <Text style={[styles.dayTitle, { color: colors.textSecondary }]}>
                {formatDayHeader(group.dateKey)}
              </Text>
              <Text style={[styles.daySum, { color: colors.textMuted }]}>
                {group.dayExpense > 0
                  ? `支 ${formatMoney(group.dayExpense)}  `
                  : ''}
                {group.dayIncome > 0
                  ? `收 ${formatMoney(group.dayIncome)}`
                  : ''}
              </Text>
            </View>
            {group.records.map((record) => (
              <TransactionCard
                key={record.id}
                item={record}
                onPress={handleOpenDetail}
              />
            ))}
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>📒</Text>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                暂无符合条件的账单记录
              </Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                点击底部中央的「+ 记一笔」记录你们的第一笔花销吧
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 96,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 10,
  },
  monthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  monthArrow: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scopeBox: {
    marginBottom: 12,
  },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 12,
  },
  heroMain: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    marginBottom: 4,
  },
  heroExpense: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  heroRightBadge: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  heroSharedText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  heroFooter: {
    flexDirection: 'row',
    gap: 20,
    marginTop: 12,
  },
  heroSubItem: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 13,
    fontWeight: '600',
  },
  budgetBarBox: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  budgetLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  budgetLabelText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  budgetTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.28)',
    overflow: 'hidden',
  },
  budgetFill: {
    height: '100%',
    borderRadius: 4,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  chipBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bindTipCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  bindTipTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  bindTipDesc: {
    fontSize: 12,
    lineHeight: 18,
  },
  dayGroup: {
    marginBottom: 10,
  },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  dayTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  daySum: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 12,
  },
});
