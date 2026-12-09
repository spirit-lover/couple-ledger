import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';

interface DatePickerModalProps {
  visible: boolean;
  value: string;
  title?: string;
  onSelect: (dateStr: string) => void;
  onClose: () => void;
}

const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];

/**
 * 格式化本地 Date 对象为 YYYY-MM-DD 字符串
 */
function formatLocalDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 获取距今天偏移若干天后的 YYYY-MM-DD 字符串
 */
function getOffsetDateStr(offsetDays: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  return formatLocalDate(dt);
}

/**
 * 轻量可视化日历日期选择弹窗：支持今天/昨天/前天快选与按月点选，完整适配明暗主题与底部安全区
 */
export const DatePickerModal: React.FC<DatePickerModalProps> = ({
  visible,
  value,
  title = '选择日期',
  onSelect,
  onClose,
}) => {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  const todayStr = useMemo(() => formatLocalDate(new Date()), []);
  const yesterdayStr = useMemo(() => getOffsetDateStr(-1), []);
  const twoDaysAgoStr = useMemo(() => getOffsetDateStr(-2), []);

  const parseBaseYm = (dateStr: string) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [y, m] = dateStr.split('-').map(Number);
      return { year: y, month: m };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  };

  const [cursor, setCursor] = useState(() => parseBaseYm(value));

  useEffect(() => {
    if (visible) {
      setCursor(parseBaseYm(value));
    }
  }, [visible, value]);

  const shiftMonth = (delta: number) => {
    setCursor((prev) => {
      const dt = new Date(prev.year, prev.month - 1 + delta, 1);
      return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
    });
  };

  const cells = useMemo(() => {
    const firstDay = new Date(cursor.year, cursor.month - 1, 1);
    const totalDays = new Date(cursor.year, cursor.month, 0).getDate();
    const leadingEmpty = (firstDay.getDay() + 6) % 7;
    const ymPrefix = `${cursor.year}-${String(cursor.month).padStart(2, '0')}`;

    const list: Array<{
      key: string;
      dayNum: number | null;
      dateStr: string | null;
    }> = [];
    for (let i = 0; i < leadingEmpty; i++) {
      list.push({ key: `e_${i}`, dayNum: null, dateStr: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${ymPrefix}-${String(d).padStart(2, '0')}`;
      list.push({ key: dateStr, dayNum: d, dateStr });
    }
    while (list.length % 7 !== 0) {
      list.push({ key: `t_${list.length}`, dayNum: null, dateStr: null });
    }
    return list;
  }, [cursor]);

  const handlePick = (dateStr: string) => {
    onSelect(dateStr);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={styles.grabberWrap}>
            <View style={[styles.grabber, { backgroundColor: colors.border }]} />
          </View>

          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={styles.closeIconBtn}
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* 快捷日期胶囊 */}
          <View style={styles.quickRow}>
            {[
              { label: '今天', date: todayStr },
              { label: '昨天', date: yesterdayStr },
              { label: '前天', date: twoDaysAgoStr },
            ].map((opt) => {
              const active = value === opt.date;
              return (
                <Pressable
                  key={opt.label}
                  onPress={() => handlePick(opt.date)}
                  style={[
                    styles.quickChip,
                    {
                      backgroundColor: active
                        ? colors.primary
                        : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      color: active ? '#FFFFFF' : colors.textSecondary,
                    }}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 年月切换条 */}
          <View style={styles.monthBar}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              style={[styles.navBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Ionicons
                name="chevron-back"
                size={18}
                color={colors.textPrimary}
              />
            </Pressable>
            <Text style={[styles.monthText, { color: colors.textPrimary }]}>
              {cursor.year}年{cursor.month}月
            </Text>
            <Pressable
              onPress={() => shiftMonth(1)}
              style={[styles.navBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textPrimary}
              />
            </Pressable>
          </View>

          {/* 星期表头 */}
          <View style={styles.weekRow}>
            {WEEK_HEADERS.map((w) => (
              <Text
                key={w}
                style={[styles.weekCell, { color: colors.textMuted }]}
              >
                {w}
              </Text>
            ))}
          </View>

          {/* 日历网格 */}
          <View style={styles.grid}>
            {cells.map((cell) => {
              if (!cell.dateStr || cell.dayNum === null) {
                return <View key={cell.key} style={styles.dayCell} />;
              }
              const isSelected = value === cell.dateStr;
              const isToday = cell.dateStr === todayStr;

              return (
                <Pressable
                  key={cell.key}
                  onPress={() => handlePick(cell.dateStr!)}
                  style={styles.dayCell}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      isSelected
                        ? { backgroundColor: colors.primary }
                        : isToday
                          ? {
                              backgroundColor: colors.primarySoft,
                              borderWidth: 1,
                              borderColor: colors.primary,
                            }
                          : null,
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: isSelected || isToday ? '700' : '500',
                        color: isSelected
                          ? '#FFFFFF'
                          : isToday
                            ? colors.primary
                            : colors.textPrimary,
                      }}
                    >
                      {cell.dayNum}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  grabberWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  closeIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  quickChip: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthText: {
    fontSize: 16,
    fontWeight: '800',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekCell: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.285%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
