import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { analytics } from '../analytics';
import { reportsApi } from '../api/services';
import { ScopeSwitcher } from '../components/ScopeSwitcher';
import { CategoryDonutChart, TrendBarChart } from '../components/SvgCharts';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAppTheme } from '../theme/theme';
import { ReportAnalyticsResponse, ReportPeriod } from '../types/api';
import {
  formatMoney,
  getCurrentYearMonth,
  shiftYearMonth,
} from '../utils/calculator';
import { formatLocalDateStr } from '../utils/date';

/**
 * 多维统计分析页：
 * 支持周/月/年周期切换、三视角筛选、双人支出占比对比、SVG 收支趋势图、分类环形饼图及大额支出排行
 */
export const StatsScreen: React.FC = () => {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const viewScope = useSettingsStore((s) => s.viewScope);
  const dataVersion = useAuthStore((s) => s.dataVersion);

  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [yearMonth, setYearMonth] = useState(getCurrentYearMonth());
  const [yearNum, setYearNum] = useState(new Date().getFullYear());
  const [breakdownTab, setBreakdownTab] = useState<'EXPENSE' | 'INCOME'>(
    'EXPENSE',
  );

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [report, setReport] = useState<ReportAnalyticsResponse | null>(null);

  const anchor =
    period === 'month'
      ? yearMonth
      : period === 'year'
        ? String(yearNum)
        : formatLocalDateStr();

  const loadAnalytics = useCallback(async (isPullRefresh = false) => {
    if (isPullRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await reportsApi.analytics({
        period,
        anchor,
        viewScope,
      });
      setReport(res);
    } catch {
      // 拦截器已提示
    } finally {
      if (isPullRefresh) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, [period, anchor, viewScope]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, dataVersion]);

  const activeBreakdown =
    breakdownTab === 'EXPENSE'
      ? report?.expenseBreakdown || []
      : report?.incomeBreakdown || [];

  const activeTotal =
    breakdownTab === 'EXPENSE'
      ? report?.summary.totalExpense || 0
      : report?.summary.totalIncome || 0;

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: 96 + insets.bottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadAnalytics(true)}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>
          多维收支统计
        </Text>

        {/* 周 / 月 / 年维度切换 */}
        <View
          style={[
            styles.periodBar,
            { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          ]}
        >
          {(
            [
              { key: 'week', label: '本周' },
              { key: 'month', label: '按月' },
              { key: 'year', label: '按年' },
            ] as const
          ).map((p) => {
            const active = period === p.key;
            return (
              <Pressable
                key={p.key}
                onPress={() => {
                  if (p.key !== period) {
                    setPeriod(p.key);
                    analytics.track('stats_period_change', { period: p.key });
                  }
                }}
                style={[
                  styles.periodItem,
                  active ? { backgroundColor: colors.surface } : null,
                ]}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '700',
                    color: active ? colors.primary : colors.textSecondary,
                  }}
                >
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 月份或年份前后翻页器 */}
        {period !== 'week' ? (
          <View style={styles.anchorNav}>
            <Pressable
              onPress={() => {
                if (period === 'month') {
                  setYearMonth((ym) => shiftYearMonth(ym, -1));
                } else {
                  setYearNum((y) => y - 1);
                }
              }}
              style={[styles.arrowBtn, { backgroundColor: colors.surface }]}
            >
              <Text style={{ color: colors.textPrimary }}>◀</Text>
            </Pressable>
            <Text style={[styles.anchorLabel, { color: colors.textPrimary }]}>
              {period === 'month'
                ? `${yearMonth.replace('-', '年')}月`
                : `${yearNum}年度`}
            </Text>
            <Pressable
              onPress={() => {
                if (period === 'month') {
                  setYearMonth((ym) => shiftYearMonth(ym, 1));
                } else {
                  setYearNum((y) => y + 1);
                }
              }}
              style={[styles.arrowBtn, { backgroundColor: colors.surface }]}
            >
              <Text style={{ color: colors.textPrimary }}>▶</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={{ marginBottom: 12 }}>
          <ScopeSwitcher screen="Stats" />
        </View>

        {loading && !report ? (
          <View style={styles.initialLoadingBox}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 10 }}>
              正在加载统计报表...
            </Text>
          </View>
        ) : null}

        {loading && !refreshing && Boolean(report) ? (
          <View
            style={[
              styles.inlineLoadingBar,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <ActivityIndicator size="small" color={colors.primary} />
            <Text
              style={{
                fontSize: 12,
                fontWeight: '600',
                color: colors.textSecondary,
              }}
            >
              统计数据更新中...
            </Text>
          </View>
        ) : null}

        {report ? (
          <>
            {/* 双人消费对比卡片 */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  💑 双人消费贡献对比
                </Text>
                <Text style={{ fontSize: 12, color: colors.income, fontWeight: '700' }}>
                  共同花销 {formatMoney(report.coupleComparison.sharedExpense)}
                </Text>
              </View>

              <View style={styles.compareRow}>
                <View>
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {report.coupleComparison.myNickname} (我)
                  </Text>
                  <Text
                    style={{
                      fontSize: 17,
                      fontWeight: '800',
                      color: colors.primary,
                      marginTop: 2,
                    }}
                  >
                    {formatMoney(report.coupleComparison.myExpense)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>
                    {report.coupleComparison.partnerNickname}
                  </Text>
                  <Text
                    style={{
                      fontSize: 17,
                      fontWeight: '800',
                      color: colors.partnerAccent,
                      marginTop: 2,
                    }}
                  >
                    {formatMoney(report.coupleComparison.partnerExpense)}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.dualBarTrack,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <View
                  style={{
                    width: `${report.coupleComparison.myPercent}%`,
                    backgroundColor: colors.primary,
                    height: '100%',
                  }}
                />
                <View
                  style={{
                    width: `${report.coupleComparison.partnerPercent}%`,
                    backgroundColor: colors.partnerAccent,
                    height: '100%',
                  }}
                />
              </View>
              <View style={styles.comparePercentRow}>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  占比 {report.coupleComparison.myPercent}%
                </Text>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  占比 {report.coupleComparison.partnerPercent}%
                </Text>
              </View>
            </View>

            {/* 收支趋势柱状图 */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  📊 收支趋势
                </Text>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  红: 支出 · 绿: 收入
                </Text>
              </View>
              <TrendBarChart data={report.trend} />
            </View>

            {/* 分类占比环形饼图与排行榜 */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  🍩 分类构成排行
                </Text>
                <View style={styles.miniSwitch}>
                  {(['EXPENSE', 'INCOME'] as const).map((tp) => {
                    const active = breakdownTab === tp;
                    return (
                      <Pressable
                        key={tp}
                        onPress={() => setBreakdownTab(tp)}
                        style={[
                          styles.miniSwitchBtn,
                          {
                            backgroundColor: active
                              ? colors.primary
                              : colors.surfaceMuted,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: '700',
                            color: active ? '#FFF' : colors.textSecondary,
                          }}
                        >
                          {tp === 'EXPENSE' ? '支出' : '收入'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {activeBreakdown.length > 0 ? (
                <>
                  <CategoryDonutChart
                    slices={activeBreakdown}
                    totalAmount={activeTotal}
                    centerLabel={
                      breakdownTab === 'EXPENSE' ? '总支出' : '总收入'
                    }
                  />

                  <View style={{ gap: 10, marginTop: 8 }}>
                    {activeBreakdown.map((item) => (
                      <View key={item.name}>
                        <View style={styles.rankLine}>
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '700',
                              color: colors.textPrimary,
                            }}
                          >
                            {item.icon} {item.name}{' '}
                            <Text
                              style={{
                                fontSize: 11,
                                color: colors.textMuted,
                                fontWeight: '500',
                              }}
                            >
                              ({item.count}笔 · {item.percent}%)
                            </Text>
                          </Text>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: '700',
                              color: colors.textPrimary,
                            }}
                          >
                            {formatMoney(item.amount)}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.rankTrack,
                            { backgroundColor: colors.surfaceMuted },
                          ]}
                        >
                          <View
                            style={{
                              width: `${Math.min(100, item.percent)}%`,
                              height: '100%',
                              backgroundColor: item.color,
                              borderRadius: 3,
                            }}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <Text
                  style={{
                    textAlign: 'center',
                    color: colors.textMuted,
                    paddingVertical: 22,
                    fontSize: 13,
                  }}
                >
                  当前周期暂无{breakdownTab === 'EXPENSE' ? '支出' : '收入'}数据
                </Text>
              )}
            </View>

            {/* 单笔大额支出排行榜 Top 10 */}
            {report.topExpenses.length > 0 ? (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.cardTitle,
                    { color: colors.textPrimary, marginBottom: 10 },
                  ]}
                >
                  🏆 大额支出 Top {report.topExpenses.length}
                </Text>
                {report.topExpenses.map((tx, idx) => (
                  <Pressable
                    key={tx.id}
                    onPress={() =>
                      navigation.navigate('TransactionDetail', {
                        transactionId: tx.id,
                      })
                    }
                    style={styles.topRow}
                  >
                    <Text
                      style={[
                        styles.topIndex,
                        {
                          color:
                            idx < 3 ? colors.primary : colors.textMuted,
                        },
                      ]}
                    >
                      #{idx + 1}
                    </Text>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '700',
                          color: colors.textPrimary,
                        }}
                        numberOfLines={1}
                      >
                        {tx.category?.icon} {tx.category?.name || '支出'} ·{' '}
                        {tx.recorder.nickname}
                      </Text>
                      {tx.note ? (
                        <Text
                          style={{ fontSize: 11, color: colors.textMuted }}
                          numberOfLines={1}
                        >
                          {tx.note}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '700',
                        color: colors.expense,
                      }}
                    >
                      -{formatMoney(tx.amount)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 96,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 12,
  },
  periodBar: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    marginBottom: 10,
  },
  periodItem: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
  },
  anchorNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 10,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anchorLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  initialLoadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  inlineLoadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  compareRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  dualBarTrack: {
    height: 10,
    borderRadius: 5,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  comparePercentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  miniSwitch: {
    flexDirection: 'row',
    gap: 6,
  },
  miniSwitchBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  rankLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  rankTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  topIndex: {
    width: 28,
    fontSize: 13,
    fontWeight: '800',
  },
});
