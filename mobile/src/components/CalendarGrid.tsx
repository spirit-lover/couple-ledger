import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { CalendarDayStat } from '../types/api';

interface CalendarGridProps {
  yearMonth: string;
  days: CalendarDayStat[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
}

const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];

/**
 * 月度收支日历网格：按周一至周日展示整月每日支出与收入摘要，点击单日可筛选当日流水
 */
export const CalendarGrid: React.FC<CalendarGridProps> = ({
  yearMonth,
  days,
  selectedDate,
  onSelectDate,
}) => {
  const colors = useAppTheme();

  const cells = useMemo(() => {
    const [y, m] = yearMonth.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1);
    const totalDays = new Date(y, m, 0).getDate();
    // 转换为周一=0 ... 周日=6
    const leadingEmpty = (firstDay.getDay() + 6) % 7;

    const statMap = new Map(days.map((d) => [d.date, d]));
    const list: Array<{
      key: string;
      dayNum: number | null;
      dateStr: string | null;
      stat?: CalendarDayStat;
    }> = [];

    for (let i = 0; i < leadingEmpty; i++) {
      list.push({ key: `empty_${i}`, dayNum: null, dateStr: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${yearMonth}-${String(d).padStart(2, '0')}`;
      list.push({
        key: dateStr,
        dayNum: d,
        dateStr,
        stat: statMap.get(dateStr),
      });
    }
    while (list.length % 7 !== 0) {
      list.push({
        key: `tail_${list.length}`,
        dayNum: null,
        dateStr: null,
      });
    }
    return list;
  }, [yearMonth, days]);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <View style={styles.weekRow}>
        {WEEK_HEADERS.map((w) => (
          <Text key={w} style={[styles.weekText, { color: colors.textMuted }]}>
            {w}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          if (!cell.dateStr || cell.dayNum === null) {
            return <View key={cell.key} style={styles.cell} />;
          }
          const isSelected = selectedDate === cell.dateStr;
          const hasExpense = Boolean(cell.stat && cell.stat.expense > 0);
          const hasIncome = Boolean(cell.stat && cell.stat.income > 0);

          return (
            <Pressable
              key={cell.key}
              onPress={() =>
                onSelectDate(isSelected ? null : cell.dateStr)
              }
              style={[
                styles.cell,
                styles.activeCell,
                {
                  backgroundColor: isSelected
                    ? colors.primarySoft
                    : 'transparent',
                  borderColor: isSelected ? colors.primary : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.dayNum,
                  {
                    color: isSelected ? colors.primary : colors.textPrimary,
                  },
                ]}
              >
                {cell.dayNum}
              </Text>
              {hasExpense ? (
                <Text
                  style={[styles.miniAmount, { color: colors.expense }]}
                  numberOfLines={1}
                >
                  -{Math.round(cell.stat!.expense)}
                </Text>
              ) : null}
              {hasIncome ? (
                <Text
                  style={[styles.miniAmount, { color: colors.income }]}
                  numberOfLines={1}
                >
                  +{Math.round(cell.stat!.income)}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    marginBottom: 12,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.285%',
    minHeight: 52,
    alignItems: 'center',
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  activeCell: {
    justifyContent: 'flex-start',
  },
  dayNum: {
    fontSize: 14,
    fontWeight: '700',
  },
  miniAmount: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
});
