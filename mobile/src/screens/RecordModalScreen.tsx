import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { categoriesApi, transactionsApi } from '../api/services';
import { CalculatorPad } from '../components/CalculatorPad';
import { DatePickerModal } from '../components/DatePickerModal';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import {
  CategoryItem,
  TransactionItem,
  TransactionOwnership,
} from '../types/api';
import {
  evaluateCalculatorExpression,
  formatMoney,
  hasPendingOperator,
} from '../utils/calculator';
import { buildLocalDateTimeIso, formatLocalDateStr } from '../utils/date';

const QUICK_TAGS = ['日常', '约会', '纪念日', '旅行', '囤货', '人情'];

/**
 * 将 YYYY-MM-DD 转换为友好的胶囊展示标签（今天 / 昨天 / MM月DD日）
 */
function formatDateChipLabel(dateStr: string): string {
  const today = formatLocalDateStr(new Date(), 0);
  const yesterday = formatLocalDateStr(new Date(), -1);
  if (dateStr === today) return '今天';
  if (dateStr === yesterday) return '昨天';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [, m, d] = dateStr.split('-');
    return `${Number(m)}月${Number(d)}日`;
  }
  return dateStr;
}

/**
 * 全屏极速记账与编辑页：
 * 仅保留支出/收入双模式，采用顶部安全导航、大号金额抬头、清晰分类网格、紧凑属性胶囊、日历日期选择及与系统键盘互斥的内置运算键盘
 */
export const RecordModalScreen: React.FC = () => {
  const colors = useAppTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const editingTx: TransactionItem | undefined = route.params?.editingTransaction;

  const bumpDataVersion = useAuthStore((s) => s.bumpDataVersion);
  const user = useAuthStore((s) => s.user);

  const [type, setType] = useState<'EXPENSE' | 'INCOME'>(
    editingTx?.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
  );
  const [expression, setExpression] = useState(
    editingTx ? String(editingTx.amount) : '0',
  );
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categoryId, setCategoryId] = useState<string>(
    editingTx?.categoryId || '',
  );

  const [ownership, setOwnership] = useState<TransactionOwnership>(
    editingTx?.ownership || 'PERSONAL',
  );
  const [needAa, setNeedAa] = useState<boolean>(editingTx?.needAa ?? false);
  const [customShareStr, setCustomShareStr] = useState<string>(
    editingTx?.payerShareAmount !== null &&
      editingTx?.payerShareAmount !== undefined
      ? String(editingTx.payerShareAmount)
      : '',
  );
  const [isPrivate, setIsPrivate] = useState<boolean>(
    editingTx?.isPrivate ?? false,
  );
  const [note, setNote] = useState<string>(editingTx?.note || '');
  const [tags, setTags] = useState<string[]>(editingTx?.tags || []);
  const [occurredDate, setOccurredDate] = useState<string>(
    editingTx?.occurredAt
      ? formatLocalDateStr(editingTx.occurredAt)
      : formatLocalDateStr(),
  );

  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [systemKeyboardVisible, setSystemKeyboardVisible] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // 监听系统软键盘显隐：系统键盘弹起时自动隐藏内置数字键盘，彻底消除双键盘冲突与生硬跳动
  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () =>
      setSystemKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setSystemKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    const loadCategories = async () => {
      setLoadingCategories(true);
      try {
        const catList = await categoriesApi.list();
        setCategories(catList);
        if (!editingTx) {
          const firstExpenseCat = catList.find((c) => c.type === 'EXPENSE');
          if (firstExpenseCat) setCategoryId(firstExpenseCat.id);
        }
      } catch {
        // 统一拦截器已提示错误
      } finally {
        setLoadingCategories(false);
      }
    };
    loadCategories();
  }, [editingTx]);

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type],
  );

  const selectedCategory = useMemo(
    () =>
      filteredCategories.find((c) => c.id === categoryId) ||
      filteredCategories[0] ||
      null,
    [filteredCategories, categoryId],
  );

  const accentColor = type === 'INCOME' ? colors.income : colors.primary;
  const accentSoft = type === 'INCOME' ? colors.incomeSoft : colors.primarySoft;
  const isPendingMath = hasPendingOperator(expression);
  const previewValue = evaluateCalculatorExpression(expression);

  /**
   * 切换支出/收入并自动落位到对应类型的首个分类
   */
  const handleSwitchType = (nextType: 'EXPENSE' | 'INCOME') => {
    Keyboard.dismiss();
    setType(nextType);
    const firstMatch = categories.find((c) => c.type === nextType);
    if (firstMatch) {
      setCategoryId(firstMatch.id);
    }
    if (nextType === 'INCOME') {
      setNeedAa(false);
    }
  };

  /**
   * 切换个人/共同消费归属（已绑定伴侣且非私密支出时默认开启 AA）
   */
  const handleToggleOwnership = () => {
    const next: TransactionOwnership =
      ownership === 'PERSONAL' ? 'SHARED' : 'PERSONAL';
    setOwnership(next);
    if (next === 'SHARED' && type === 'EXPENSE' && user?.partner && !isPrivate) {
      setNeedAa(true);
    } else {
      setNeedAa(false);
    }
  };

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  /**
   * 校验必填项后提交记账（保留失败草稿，loading 在 finally 关闭）
   */
  const handleSubmit = async (finalAmount: number) => {
    if (!finalAmount || finalAmount <= 0) {
      showToast('请输入大于 0 的账单金额', 'error');
      return;
    }
    const effectiveCategoryId = categoryId || selectedCategory?.id;
    if (!effectiveCategoryId) {
      showToast('请选择收支分类', 'error');
      return;
    }

    // 统一生成带 Z 后缀的标准 UTC ISO 时间戳：
    // - 编辑账单时保留原有时分秒，避免意外改写发生时刻；
    // - 新增记账时今天取当前本地时分秒，跨天补记固定为本地 12:00:00 避免将今天的记账时分拼到历史日期
    const referenceTime = editingTx?.occurredAt
      ? new Date(editingTx.occurredAt)
      : undefined;
    const occurredAtIso = buildLocalDateTimeIso(occurredDate, referenceTime);

    const effectiveNeedAa =
      type === 'EXPENSE' && ownership === 'SHARED' && !isPrivate
        ? needAa
        : false;
    const parsedCustomShare =
      effectiveNeedAa && customShareStr.trim() !== ''
        ? Number(customShareStr.trim())
        : null;

    const payload = {
      type,
      amount: finalAmount,
      categoryId: effectiveCategoryId,
      ownership,
      needAa: effectiveNeedAa,
      payerShareAmount:
        parsedCustomShare !== null && Number.isFinite(parsedCustomShare)
          ? parsedCustomShare
          : null,
      isPrivate,
      occurredAt: occurredAtIso,
      note,
      tags,
    };

    setSubmitting(true);
    try {
      if (editingTx) {
        await transactionsApi.update(editingTx.id, payload);
        showToast('账单修改已保存', 'success');
      } else {
        await transactionsApi.create(payload);
        showToast('记账成功', 'success');
      }
      bumpDataVersion();
      navigation.goBack();
    } catch {
      // 失败保留页面草稿
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      {/* 顶部安全导航栏：标准 44x44 关闭按钮 + 居中双段式支出/收入切换 */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭记账页"
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.closeBtn,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </Pressable>

        <View
          style={[styles.typeTabs, { backgroundColor: colors.surfaceMuted }]}
        >
          {(
            [
              { key: 'EXPENSE', label: '支出' },
              { key: 'INCOME', label: '收入' },
            ] as const
          ).map((tab) => {
            const active = type === tab.key;
            const tabAccent =
              tab.key === 'INCOME' ? colors.income : colors.primary;
            return (
              <Pressable
                key={tab.key}
                onPress={() => handleSwitchType(tab.key)}
                style={[
                  styles.typeTabItem,
                  active ? { backgroundColor: tabAccent } : null,
                ]}
              >
                <Text
                  style={[
                    styles.typeTabText,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.closeBtn} />
      </View>

      {/* 醒目金额与当前选中分类抬头（点击可一键收起系统键盘切回数字键盘） */}
      <Pressable
        onPress={() => Keyboard.dismiss()}
        style={[
          styles.amountBanner,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <View style={styles.selectedCatRow}>
          <View style={[styles.selectedCatBadge, { backgroundColor: accentSoft }]}>
            <Text style={{ fontSize: 22 }}>{selectedCategory?.icon || '📝'}</Text>
          </View>
          <View>
            <Text style={[styles.selectedCatName, { color: colors.textPrimary }]}>
              {selectedCategory?.name || '选择分类'}
            </Text>
            {isPendingMath ? (
              <Text style={[styles.exprHint, { color: colors.textMuted }]}>
                {expression} =
              </Text>
            ) : null}
          </View>
        </View>

        <Text
          style={[styles.heroAmount, { color: accentColor }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {isPendingMath ? formatMoney(previewValue) : `¥${expression}`}
        </Text>
      </Pressable>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* 分类网格区 */}
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.catGridScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {loadingCategories && filteredCategories.length === 0 ? (
            <View style={styles.catLoadingBox}>
              <ActivityIndicator size="small" color={accentColor} />
              <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 8 }}>
                加载收支分类中...
              </Text>
            </View>
          ) : (
            <View style={styles.catGrid}>
              {filteredCategories.map((cat) => {
                const selected = cat.id === (categoryId || selectedCategory?.id);
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      Keyboard.dismiss();
                      setCategoryId(cat.id);
                    }}
                    style={styles.catCell}
                  >
                    <View
                      style={[
                        styles.catIconBox,
                        {
                          backgroundColor: selected ? accentColor : colors.surface,
                          borderColor: selected ? accentColor : colors.border,
                        },
                      ]}
                    >
                      <Text style={styles.catEmoji}>{cat.icon}</Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.catName,
                        {
                          color: selected ? accentColor : colors.textSecondary,
                          fontWeight: selected ? '700' : '500',
                        },
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>

        {/* 底部紧凑属性与备注工具栏（紧贴数字键盘或系统键盘上方） */}
        <View
          style={[
            styles.toolbarContainer,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          {/* 属性胶囊行：日期选择、个人/共同归属、惊喜私密 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.capsuleRow}
          >
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setDatePickerOpen(true);
              }}
              style={[
                styles.metaChip,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name="calendar-outline"
                size={15}
                color={colors.textPrimary}
              />
              <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>
                {formatDateChipLabel(occurredDate)}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleToggleOwnership}
              style={[
                styles.metaChip,
                {
                  backgroundColor:
                    ownership === 'SHARED' ? colors.incomeSoft : colors.surfaceMuted,
                  borderColor:
                    ownership === 'SHARED' ? colors.income : colors.border,
                },
              ]}
            >
              <Ionicons
                name={ownership === 'SHARED' ? 'people' : 'person-outline'}
                size={15}
                color={
                  ownership === 'SHARED' ? colors.income : colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.metaChipText,
                  {
                    color:
                      ownership === 'SHARED'
                        ? colors.income
                        : colors.textSecondary,
                  },
                ]}
              >
                {ownership === 'SHARED' ? '共同消费' : '个人账单'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const next = !isPrivate;
                setIsPrivate(next);
                if (next) setNeedAa(false);
              }}
              style={[
                styles.metaChip,
                {
                  backgroundColor: isPrivate ? '#FEF3C7' : colors.surfaceMuted,
                  borderColor: isPrivate ? colors.warning : colors.border,
                },
              ]}
            >
              <Ionicons
                name={isPrivate ? 'lock-closed' : 'lock-open-outline'}
                size={15}
                color={isPrivate ? '#B45309' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.metaChipText,
                  { color: isPrivate ? '#B45309' : colors.textSecondary },
                ]}
              >
                {isPrivate ? '对TA隐藏' : '私密'}
              </Text>
            </Pressable>

            {QUICK_TAGS.map((tg) => {
              const active = tags.includes(tg);
              return (
                <Pressable
                  key={tg}
                  onPress={() => toggleTag(tg)}
                  style={[
                    styles.metaChip,
                    {
                      backgroundColor: active ? accentSoft : colors.surfaceMuted,
                      borderColor: active ? accentColor : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.metaChipText,
                      { color: active ? accentColor : colors.textSecondary },
                    ]}
                  >
                    #{tg}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* 共同消费 AA 精简配置条 */}
          {type === 'EXPENSE' && ownership === 'SHARED' && !isPrivate ? (
            <View
              style={[
                styles.aaStrip,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.aaLeft}>
                <Text style={[styles.aaLabel, { color: colors.textPrimary }]}>
                  计入 AA 平账
                </Text>
                <Switch
                  value={needAa}
                  onValueChange={setNeedAa}
                  trackColor={{ true: colors.income }}
                />
              </View>
              {needAa ? (
                <View style={styles.aaShareBox}>
                  <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                    我承担
                  </Text>
                  <TextInput
                    value={customShareStr}
                    onChangeText={setCustomShareStr}
                    keyboardType="decimal-pad"
                    placeholder="默认 50%"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.aaInput,
                      {
                        backgroundColor: colors.surface,
                        color: colors.textPrimary,
                        borderColor: colors.border,
                      },
                    ]}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {/* 备注输入行：聚焦弹出系统键盘时显示「完成」按钮一键切回数字键盘 */}
          <View style={styles.noteRow}>
            <Ionicons
              name="create-outline"
              size={18}
              color={colors.textMuted}
              style={{ marginRight: 8 }}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="添加备注（如：周末晚餐、超市采购）"
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => Keyboard.dismiss()}
              style={[styles.noteInput, { color: colors.textPrimary }]}
            />
            {systemKeyboardVisible ? (
              <Pressable
                onPress={() => Keyboard.dismiss()}
                style={[styles.doneKeyBtn, { backgroundColor: accentColor }]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>
                  完成
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* 系统键盘隐藏时展示内置数字运算键盘，互斥切换避免重叠 */}
        {!systemKeyboardVisible ? (
          <CalculatorPad
            expression={expression}
            onChangeExpression={setExpression}
            onSubmit={handleSubmit}
            accentColor={accentColor}
            submitting={submitting}
          />
        ) : null}
      </KeyboardAvoidingView>

      {/* 可视化日历日期选择弹窗 */}
      <DatePickerModal
        visible={datePickerOpen}
        value={occurredDate}
        title="选择记账日期"
        onSelect={setOccurredDate}
        onClose={() => setDatePickerOpen(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeTabs: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    width: 184,
  },
  typeTabItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  typeTabText: {
    fontSize: 15,
    fontWeight: '700',
  },
  amountBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  selectedCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 12,
  },
  selectedCatBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedCatName: {
    fontSize: 16,
    fontWeight: '700',
  },
  exprHint: {
    fontSize: 12,
    marginTop: 2,
  },
  heroAmount: {
    flex: 1,
    textAlign: 'right',
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  catGridScroll: {
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 16,
  },
  catLoadingBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  catCell: {
    width: '25%',
    alignItems: 'center',
    marginBottom: 16,
  },
  catIconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  catEmoji: {
    fontSize: 24,
  },
  catName: {
    fontSize: 13,
  },
  toolbarContainer: {
    borderTopWidth: 1,
    paddingTop: 10,
    paddingBottom: 8,
  },
  capsuleRow: {
    paddingHorizontal: 14,
    gap: 8,
    paddingBottom: 10,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  metaChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  aaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  aaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aaLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  aaShareBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aaInput: {
    width: 92,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    fontSize: 13,
    textAlign: 'right',
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 40,
  },
  noteInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 6,
  },
  doneKeyBtn: {
    paddingHorizontal: 14,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
});
