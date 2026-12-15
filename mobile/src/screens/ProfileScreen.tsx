import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { analytics } from '../analytics';
import {
  appVersionApi,
  authApi,
  budgetsApi,
  categoriesApi,
  importExportApi,
  recurringApi,
  transactionsApi,
} from '../api/services';
import { LoadingOverlay } from '../components/LoadingOverlay';
import { UpdateModal } from '../components/UpdateModal';
import { useAuthStore } from '../store/useAuthStore';
import { ThemeMode, useSettingsStore } from '../store/useSettingsStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import {
  AppVersionCheckResponse,
  BudgetOverviewResponse,
  CategoryItem,
  RecurringRuleItem,
  TransactionItem,
  TransactionOwnership,
} from '../types/api';
import { formatMoney, getCurrentYearMonth } from '../utils/calculator';
import { formatLocalDateStr } from '../utils/date';
import { APP_VERSION } from '../utils/version';

const QUICK_REMINDER_TIMES = [
  { label: '20:00', hour: 20, minute: 0 },
  { label: '21:00', hour: 21, minute: 0 },
  { label: '21:30', hour: 21, minute: 30 },
  { label: '22:00', hour: 22, minute: 0 },
];

/**
 * 格式化小时分钟为 HH:mm
 */
function formatHourMinute(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * 我的与设置页面：
 * 支持个人昵称修改、月度预算、自定义收支分类、周期自动记账（带顶部关闭与键盘避让）、惊喜私密账单揭秘夹、CSV 导入导出、深色模式与自定义每日提醒时间
 */
export const ProfileScreen: React.FC = () => {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  const { user, setUser, clearSession, bumpDataVersion, dataVersion } =
    useAuthStore();
  const {
    themeMode,
    setThemeMode,
    viewScope,
    reminderEnabled,
    reminderHour,
    reminderMinute,
    configureDailyReminder,
  } = useSettingsStore();

  const currentYm = getCurrentYearMonth();

  const [budgetInfo, setBudgetInfo] = useState<BudgetOverviewResponse | null>(
    null,
  );
  const [recurringRules, setRecurringRules] = useState<RecurringRuleItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [privateVault, setPrivateVault] = useState<{
    count: number;
    totalExpense: number;
    totalIncome: number;
    items: TransactionItem[];
  }>({ count: 0, totalExpense: 0, totalIncome: 0, items: [] });

  // 预算弹窗
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [personalBudgetStr, setPersonalBudgetStr] = useState('');
  const [coupleBudgetStr, setCoupleBudgetStr] = useState('');

  // 分类管理弹窗
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [newCatIcon, setNewCatIcon] = useState('🛒');

  // 周期自动记账弹窗
  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [recCategoryId, setRecCategoryId] = useState('');
  const [recOwnership, setRecOwnership] =
    useState<TransactionOwnership>('PERSONAL');
  const [recFreq, setRecFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>(
    'MONTHLY',
  );

  // 惊喜私密账单揭秘夹弹窗
  const [privateModalOpen, setPrivateModalOpen] = useState(false);

  // 提醒时间自定义弹窗
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [draftHour, setDraftHour] = useState(reminderHour);
  const [draftMinute, setDraftMinute] = useState(reminderMinute);

  // 个人资料弹窗
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(user?.nickname || '');

  const [busyIo, setBusyIo] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [savingBudget, setSavingBudget] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingRecurring, setSavingRecurring] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [actionLoadingText, setActionLoadingText] = useState<string | null>(
    null,
  );
  const [updateInfo, setUpdateInfo] = useState<AppVersionCheckResponse | null>(
    null,
  );
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const recFilteredCategories = useMemo(
    () => categories.filter((c) => c.type === recType),
    [categories, recType],
  );

  const loadMeta = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const [bgt, rec, cats, vault] = await Promise.all([
        budgetsApi.getOverview(currentYm),
        recurringApi.list(),
        categoriesApi.list(),
        transactionsApi.privateVault(),
      ]);
      setBudgetInfo(bgt);
      setRecurringRules(rec);
      setCategories(cats);
      setPrivateVault(vault);
      setPersonalBudgetStr(String(bgt.personal.totalBudget || 0));
      if (bgt.couple) {
        setCoupleBudgetStr(String(bgt.couple.totalBudget || 0));
      }
      setRecCategoryId((prev) => {
        if (prev && cats.some((c) => c.id === prev)) return prev;
        const firstExp = cats.find((c) => c.type === 'EXPENSE');
        return firstExp?.id || '';
      });
    } catch {
      // 统一请求层已提示
    } finally {
      setLoadingMeta(false);
    }
  }, [currentYm]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta, dataVersion]);

  /**
   * 揭秘并公开私密账单：公开后立即计入双方正常流水、统计图表与预算进度
   */
  const handleRevealPrivateBill = (tx: TransactionItem) => {
    Alert.alert(
      '揭秘并公开该笔账单',
      `确认将「${tx.category?.name || '账单'} ${formatMoney(tx.amount)}」公开给伴侣并正式计入收支统计吗？`,
      [
        { text: '再藏一会', style: 'cancel' },
        {
          text: '🎉 立即揭秘',
          onPress: async () => {
            setActionLoadingText('正在揭秘并同步账单...');
            try {
              await transactionsApi.togglePrivacy(tx.id);
              analytics.track('transaction_toggle_privacy', {
                isPrivate: false,
                screen: 'Profile',
              });
              bumpDataVersion();
              loadMeta();
              showToast('已揭秘公开！该笔惊喜账单已同步至双方流水 🎉', 'success');
            } catch {
              // 拦截器已提示
            } finally {
              setActionLoadingText(null);
            }
          },
        },
      ],
    );
  };

  /**
   * 保存个人月度预算及（已绑定伴侣时的）情侣共同月度预算
   */
  const handleSaveBudgets = async () => {
    Keyboard.dismiss();
    const pVal = Number(personalBudgetStr || '0');
    if (!Number.isFinite(pVal) || pVal < 0) {
      showToast('请输入合法的个人预算金额', 'error');
      return;
    }
    setSavingBudget(true);
    try {
      let latest = await budgetsApi.upsert({
        scope: 'PERSONAL',
        yearMonth: currentYm,
        amount: pVal,
      });
      let hasCoupleBudget = false;
      if (user?.partner && coupleBudgetStr.trim() !== '') {
        const cVal = Number(coupleBudgetStr);
        if (Number.isFinite(cVal) && cVal >= 0) {
          latest = await budgetsApi.upsert({
            scope: 'COUPLE',
            yearMonth: currentYm,
            amount: cVal,
          });
          hasCoupleBudget = true;
        }
      }
      analytics.track('budget_upsert', {
        scope: hasCoupleBudget ? 'COUPLE' : 'PERSONAL',
        hasCoupleBudget,
      });
      setBudgetInfo(latest);
      setBudgetModalOpen(false);
      bumpDataVersion();
      showToast('月度预算已更新', 'success');
    } catch {
      // 保留草稿
    } finally {
      setSavingBudget(false);
    }
  };

  /**
   * 新增或重命名保存自定义收支分类
   */
  const handleCreateCategory = async () => {
    Keyboard.dismiss();
    if (!newCatName.trim()) {
      showToast('请输入分类名称', 'error');
      return;
    }
    setSavingCategory(true);
    try {
      if (editingCatId) {
        await categoriesApi.update(editingCatId, {
          name: newCatName,
          icon: newCatIcon || '🛒',
        });
        setEditingCatId(null);
        setNewCatName('');
        showToast('分类已修改', 'success');
      } else {
        await categoriesApi.create({
          name: newCatName,
          type: newCatType,
          icon: newCatIcon || '🛒',
        });
        analytics.track('category_create', { categoryType: newCatType });
        setNewCatName('');
        showToast('自定义分类已添加', 'success');
      }
      loadMeta();
      bumpDataVersion();
    } catch {
      // 保留草稿
    } finally {
      setSavingCategory(false);
    }
  };

  /**
   * 重置周期自动记账表单状态
   */
  const resetRecurringForm = () => {
    setEditingRuleId(null);
    setRecName('');
    setRecAmount('');
    setRecType('EXPENSE');
    setRecOwnership('PERSONAL');
    setRecFreq('MONTHLY');
    const firstExp = categories.find((c) => c.type === 'EXPENSE');
    setRecCategoryId(firstExp?.id || '');
  };

  /**
   * 创建或修改周期自动记账规则（严格使用用户所选收支类型与分类）
   */
  const handleSaveRecurring = async () => {
    Keyboard.dismiss();
    if (!recName.trim()) {
      showToast('请输入周期记账名称', 'error');
      return;
    }
    const amt = Number(recAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('请输入大于 0 的金额', 'error');
      return;
    }
    const chosenCatId = recCategoryId || recFilteredCategories[0]?.id;
    if (!chosenCatId) {
      showToast('请选择对应的收支分类', 'error');
      return;
    }
    setSavingRecurring(true);
    try {
      const next = editingRuleId
        ? await recurringApi.update(editingRuleId, {
            name: recName,
            type: recType,
            amount: amt,
            categoryId: chosenCatId,
            ownership: recOwnership,
            frequency: recFreq,
          })
        : await recurringApi.create({
            name: recName,
            type: recType,
            amount: amt,
            categoryId: chosenCatId,
            ownership: recOwnership,
            frequency: recFreq,
          });
      setRecurringRules(next);
      if (!editingRuleId) {
        analytics.track('recurring_create', {
          frequency: recFreq,
          type: recType,
        });
      }
      resetRecurringForm();
      showToast(
        editingRuleId ? '周期记账规则已更新' : '周期自动记账规则已启用',
        'success',
      );
    } catch {
      // 保留草稿
    } finally {
      setSavingRecurring(false);
    }
  };

  /**
   * 保存自定义每日提醒时间；若提醒已开启则立即重新注册本地定时通知
   */
  const handleSaveReminderTime = async () => {
    try {
      await configureDailyReminder({
        enabled: reminderEnabled,
        hour: draftHour,
        minute: draftMinute,
      });
      setReminderModalOpen(false);
      showToast(
        `提醒时间已设为每日 ${formatHourMinute(draftHour, draftMinute)}`,
        'success',
      );
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  /**
   * 选择微信支付或支付宝导出的 CSV 文件并上传导入（自动兼容 GB18030/UTF-8 及单号防重）
   */
  const handleImportCsv = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) {
      return;
    }
    setBusyIo(true);
    setActionLoadingText('正在解析并导入账单...');
    try {
      const asset = res.assets[0];
      const result = await importExportApi.importCsv(
        asset.uri,
        asset.name || 'bills.csv',
      );
      analytics.track('bill_import_csv', {
        source: result.source ?? 'UNKNOWN',
        importedCount: result.importedCount,
        skippedCount: result.skippedDuplicateCount,
      });
      bumpDataVersion();
      showToast(
        `导入完成：新增 ${result.importedCount} 笔，跳过重复 ${result.skippedDuplicateCount} 笔`,
        'success',
      );
    } catch {
      // 拦截器已提示
    } finally {
      setBusyIo(false);
      setActionLoadingText(null);
    }
  };

  /**
   * 导出当前视角下的账单为带 UTF-8 BOM 的 Excel 兼容 CSV 文件并唤起系统分享保存
   */
  const handleExportCsv = async () => {
    setBusyIo(true);
    setActionLoadingText('正在生成导出报表...');
    try {
      const { filename, csvContent } = await importExportApi.exportCsvJson({
        viewScope,
        yearMonth: currentYm,
      });
      analytics.track('bill_export_csv', { viewScope });

      if (Platform.OS === 'web') {
        showToast(`已生成 ${filename}`, 'success');
        return;
      }

      const targetFile = new File(Paths.cache, filename);
      targetFile.create({ overwrite: true });
      await targetFile.write(csvContent);

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(targetFile.uri, {
          mimeType: 'text/csv',
          dialogTitle: '导出保存简记 CSV 报表',
        });
      } else {
        showToast(`账单已导出至缓存: ${targetFile.uri}`, 'success');
      }
    } catch {
      // 拦截器已提示
    } finally {
      setBusyIo(false);
      setActionLoadingText(null);
    }
  };

  /**
   * 手动检查客户端是否有新版本可用
   */
  const handleCheckUpdate = async () => {
    setActionLoadingText('正在检查新版本...');
    try {
      const platform =
        Platform.OS === 'ios'
          ? 'ios'
          : Platform.OS === 'web'
            ? 'web'
            : 'android';
      const res = await appVersionApi.check({
        platform,
        currentVersion: APP_VERSION,
      });
      analytics.track('app_version_check', {
        hasUpdate: Boolean(res.hasUpdate),
        forceUpdate: Boolean(res.forceUpdate),
      });
      if (res.hasUpdate) {
        setUpdateInfo(res);
        setUpdateModalOpen(true);
      } else {
        showToast(`当前已是最新版本 v${APP_VERSION}`, 'success');
      }
    } catch {
      // 拦截器已提示
    } finally {
      setActionLoadingText(null);
    }
  };

  /**
   * 更新个人昵称
   */
  const handleSaveProfile = async () => {
    Keyboard.dismiss();
    setSavingProfile(true);
    try {
      if (nicknameDraft.trim() && nicknameDraft.trim() !== user?.nickname) {
        const updatedUser = await authApi.updateProfile({
          nickname: nicknameDraft,
        });
        analytics.track('profile_nickname_update');
        await setUser(updatedUser);
        bumpDataVersion();
      }
      setProfileModalOpen(false);
      showToast('个人资料已保存', 'success');
    } catch {
      // 保留草稿
    } finally {
      setSavingProfile(false);
    }
  };

  const formattedReminderTime = formatHourMinute(reminderHour, reminderMinute);
  const myInitial = (user?.nickname || '我').trim().slice(0, 1).toUpperCase();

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
      >
        <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>
          我的与设置
        </Text>

        {/* 个人信息卡片（清爽首字徽标，无头像上传逻辑） */}
        <Pressable
          onPress={() => {
            setNicknameDraft(user?.nickname || '');
            setProfileModalOpen(true);
          }}
          style={[
            styles.card,
            styles.userRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View
            style={[
              styles.initialCircle,
              { backgroundColor: colors.primarySoft },
            ]}
          >
            <Text
              style={{
                fontSize: 22,
                fontWeight: '800',
                color: colors.primary,
              }}
            >
              {myInitial}
            </Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={[styles.nickname, { color: colors.textPrimary }]}>
              {user?.nickname || '记账达人'}
            </Text>
            <Text style={[styles.userMeta, { color: colors.textMuted }]}>
              账号: {user?.username} · 邀请码: {user?.inviteCode}
            </Text>
          </View>

          <Text
            style={{
              fontSize: 13,
              color: colors.primary,
              fontWeight: '700',
            }}
          >
            编辑 ›
          </Text>
        </Pressable>

        {/* 账务效率工具组 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
              预算与账务效率
            </Text>
            {loadingMeta ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : null}
          </View>

          <Pressable
            onPress={() => setBudgetModalOpen(true)}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              🎯 月度预算设置
            </Text>
            <Text style={[styles.menuValue, { color: colors.textMuted }]}>
              个人 {formatMoney(budgetInfo?.personal.totalBudget || 0)} ›
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setCatModalOpen(true)}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              🗂️ 自定义收支分类管理
            </Text>
            <Text style={[styles.menuValue, { color: colors.textMuted }]}>
              共 {categories.length} 个分类 ›
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              resetRecurringForm();
              setRecurringModalOpen(true);
            }}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              ⏰ 周期自动记账（房租/会员/工资）
            </Text>
            <Text style={[styles.menuValue, { color: colors.textMuted }]}>
              {recurringRules.length} 条规则 ›
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setPrivateModalOpen(true)}
            style={[styles.menuItem, styles.menuItemLast]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                🎁 惊喜私密账单（待揭秘）
              </Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>
                暂不计入双方总额与预算，送出礼物后可一键揭秘
              </Text>
            </View>
            <Text
              style={[
                styles.menuValue,
                {
                  color:
                    privateVault.count > 0 ? colors.warning : colors.textMuted,
                  fontWeight: privateVault.count > 0 ? '700' : '500',
                },
              ]}
            >
              {privateVault.count} 笔 ›
            </Text>
          </Pressable>
        </View>

        {/* 数据导入导出组 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.rowBetween}>
            <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
              微信 / 支付宝账单迁移与备份
            </Text>
            {busyIo ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : null}
          </View>

          <Pressable
            onPress={handleImportCsv}
            disabled={busyIo}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              📥 导入微信 / 支付宝 CSV 账单
            </Text>
            <Text
              style={[
                styles.menuValue,
                { color: colors.primary, fontWeight: '700' },
              ]}
            >
              选择文件 ›
            </Text>
          </Pressable>

          <Pressable
            onPress={handleExportCsv}
            disabled={busyIo}
            style={[styles.menuItem, styles.menuItemLast]}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              📤 导出本月账单为 Excel / CSV
            </Text>
            <Text
              style={[
                styles.menuValue,
                { color: colors.income, fontWeight: '700' },
              ]}
            >
              立即导出 ›
            </Text>
          </Pressable>
        </View>

        {/* 外观与记账提醒 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
            外观与记账提醒
          </Text>

          <View style={styles.menuItem}>
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              🌗 深色模式外观
            </Text>
            <View style={styles.themeCapsules}>
              {(
                [
                  { key: 'system', label: '跟随系统' },
                  { key: 'light', label: '浅色' },
                  { key: 'dark', label: '深色' },
                ] as Array<{ key: ThemeMode; label: string }>
              ).map((opt) => {
                const active = themeMode === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      if (opt.key !== themeMode) {
                        void setThemeMode(opt.key);
                        analytics.track('theme_mode_change', {
                          themeMode: opt.key,
                        });
                      }
                    }}
                    style={[
                      styles.themeChip,
                      {
                        backgroundColor: active
                          ? colors.primary
                          : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? '#FFF' : colors.textSecondary,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.menuItem, styles.menuItemLast]}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                🔔 每日 {formattedReminderTime} 记账提醒
              </Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>
                定时推送本地通知，防止遗漏日常花销
              </Text>
              <Pressable
                onPress={() => {
                  setDraftHour(reminderHour);
                  setDraftMinute(reminderMinute);
                  setReminderModalOpen(true);
                }}
                style={[
                  styles.timeEditChip,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={14}
                  color={colors.primary}
                />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: colors.primary,
                  }}
                >
                  修改提醒时间（{formattedReminderTime}）
                </Text>
              </Pressable>
            </View>
            <Switch
              value={reminderEnabled}
              onValueChange={async (val) => {
                try {
                  await configureDailyReminder({
                    enabled: val,
                    hour: reminderHour,
                    minute: reminderMinute,
                  });
                  analytics.track('reminder_toggle', { enabled: val });
                  showToast(
                    val
                      ? `已开启每日 ${formattedReminderTime} 记账提醒`
                      : '已关闭每日记账提醒',
                    'success',
                  );
                } catch (err) {
                  showToast((err as Error).message, 'error');
                }
              }}
              trackColor={{ true: colors.primary }}
            />
          </View>
        </View>

        {/* 关于与版本更新 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
            关于与版本更新
          </Text>
          <Pressable
            onPress={handleCheckUpdate}
            style={[styles.menuItem, styles.menuItemLast]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                🚀 检查版本更新
              </Text>
              <Text style={[styles.menuSub, { color: colors.textMuted }]}>
                当前版本 v{APP_VERSION}
              </Text>
            </View>
            <Text
              style={[
                styles.menuValue,
                { color: colors.primary, fontWeight: '700' },
              ]}
            >
              立即检查 ›
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() =>
            Alert.alert('退出登录', '确定要退出当前账号吗？', [
              { text: '取消', style: 'cancel' },
              {
                text: '退出登录',
                style: 'destructive',
                onPress: async () => {
                  analytics.track('auth_logout');
                  await analytics.flush();
                  await clearSession();
                },
              },
            ])
          }
          style={[
            styles.logoutBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text
            style={{ color: colors.expense, fontWeight: '700', fontSize: 15 }}
          >
            退出当前账号
          </Text>
        </Pressable>
      </ScrollView>

      {/* 月度预算设置弹窗 */}
      <Modal
        visible={budgetModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBudgetModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={styles.backdropDismissLayer}
            onPress={() => Keyboard.dismiss()}
          />
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {currentYm} 月度预算设置
              </Text>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setBudgetModalOpen(false);
                }}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              我的个人月总预算（元）
            </Text>
            <TextInput
              value={personalBudgetStr}
              onChangeText={setPersonalBudgetStr}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={() => Keyboard.dismiss()}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            {user?.partner ? (
              <>
                <Text
                  style={[styles.fieldHint, { color: colors.textSecondary }]}
                >
                  💑 情侣空间共同月总预算（元）
                </Text>
                <TextInput
                  value={coupleBudgetStr}
                  onChangeText={setCoupleBudgetStr}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={() => Keyboard.dismiss()}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </>
            ) : null}
            <View style={styles.modalBtns}>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setBudgetModalOpen(false);
                }}
                disabled={savingBudget}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                  取消
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveBudgets}
                disabled={savingBudget}
                style={[
                  styles.halfBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: savingBudget ? 0.78 : 1,
                  },
                ]}
              >
                {savingBudget ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}
                  >
                    保存
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 自定义分类管理弹窗 */}
      <Modal
        visible={catModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCatModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={styles.backdropDismissLayer}
            onPress={() => Keyboard.dismiss()}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                maxHeight: '82%',
              },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                自定义收支分类
              </Text>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setCatModalOpen(false);
                }}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.inlineRow}>
              {(['EXPENSE', 'INCOME'] as const).map((tp) => (
                <Pressable
                  key={tp}
                  onPress={() => setNewCatType(tp)}
                  style={[
                    styles.themeChip,
                    {
                      backgroundColor:
                        newCatType === tp
                          ? colors.primary
                          : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: newCatType === tp ? '#FFF' : colors.textSecondary,
                      fontSize: 13,
                      fontWeight: '700',
                    }}
                  >
                    {tp === 'EXPENSE' ? '支出分类' : '收入分类'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.inlineRow}>
              <TextInput
                value={newCatIcon}
                onChangeText={setNewCatIcon}
                placeholder="图标"
                returnKeyType="done"
                onSubmitEditing={() => Keyboard.dismiss()}
                style={[
                  styles.input,
                  {
                    width: 56,
                    textAlign: 'center',
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={newCatName}
                onChangeText={setNewCatName}
                placeholder="新分类名称"
                placeholderTextColor={colors.textMuted}
                returnKeyType="done"
                onSubmitEditing={() => Keyboard.dismiss()}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={handleCreateCategory}
                disabled={savingCategory}
                style={[
                  styles.addInlineBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: savingCategory ? 0.78 : 1,
                  },
                ]}
              >
                {savingCategory ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}
                  >
                    {editingCatId ? '保存' : '添加'}
                  </Text>
                )}
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: 280, marginVertical: 8 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {categories
                .filter((c) => c.type === newCatType)
                .map((c, idx, arr) => (
                  <View key={c.id} style={styles.listRow}>
                    <Text
                      style={{
                        color: colors.textPrimary,
                        fontSize: 15,
                        flex: 1,
                      }}
                    >
                      {c.icon} {c.name}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      {idx > 0 ? (
                        <Pressable
                          onPress={async () => {
                            setActionLoadingText('正在调整分类顺序...');
                            try {
                              const prev = arr[idx - 1];
                              await Promise.all([
                                categoriesApi.update(c.id, {
                                  sortOrder: prev.sortOrder,
                                }),
                                categoriesApi.update(prev.id, {
                                  sortOrder: c.sortOrder,
                                }),
                              ]);
                              loadMeta();
                              bumpDataVersion();
                            } catch {
                              // 拦截器已提示
                            } finally {
                              setActionLoadingText(null);
                            }
                          }}
                        >
                          <Text
                            style={{
                              color: colors.textSecondary,
                              fontSize: 13,
                            }}
                          >
                            ↑上移
                          </Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => {
                          setEditingCatId(c.id);
                          setNewCatIcon(c.icon);
                          setNewCatName(c.name);
                        }}
                      >
                        <Text style={{ color: colors.primary, fontSize: 13 }}>
                          重命名
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={async () => {
                          setActionLoadingText('正在停用分类...');
                          try {
                            await categoriesApi.archive(c.id);
                            analytics.track('category_archive', {
                              categoryType: c.type,
                            });
                            loadMeta();
                            bumpDataVersion();
                          } catch {
                            // 拦截器已提示
                          } finally {
                            setActionLoadingText(null);
                          }
                        }}
                      >
                        <Text style={{ color: colors.expense, fontSize: 13 }}>
                          停用
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
            </ScrollView>

            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setCatModalOpen(false);
              }}
              style={[
                styles.fullCloseBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontWeight: '700',
                  fontSize: 14,
                }}
              >
                完成
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 周期自动记账弹窗：顶部常驻关闭按钮 + KeyboardAvoidingView + 滑动/点击失焦，彻底防止键盘遮挡 */}
      <Modal
        visible={recurringModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRecurringModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={styles.backdropDismissLayer}
            onPress={() => Keyboard.dismiss()}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                maxHeight: '86%',
              },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                {editingRuleId ? '编辑周期记账规则' : '周期自动记账管理'}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭周期自动记账弹窗"
                onPress={() => {
                  Keyboard.dismiss();
                  setRecurringModalOpen(false);
                }}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            {/* 收支类型 + 周期频率 */}
            <View style={[styles.inlineRow, { flexWrap: 'wrap' }]}>
              {(
                [
                  { k: 'EXPENSE', l: '支出' },
                  { k: 'INCOME', l: '收入' },
                ] as const
              ).map((tp) => (
                <Pressable
                  key={tp.k}
                  onPress={() => {
                    Keyboard.dismiss();
                    setRecType(tp.k);
                    const first = categories.find((c) => c.type === tp.k);
                    if (first) setRecCategoryId(first.id);
                  }}
                  style={[
                    styles.themeChip,
                    {
                      backgroundColor:
                        recType === tp.k
                          ? tp.k === 'INCOME'
                            ? colors.income
                            : colors.primary
                          : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: recType === tp.k ? '#FFF' : colors.textSecondary,
                      fontSize: 13,
                      fontWeight: '700',
                    }}
                  >
                    {tp.l}
                  </Text>
                </Pressable>
              ))}

              <View style={{ width: 6 }} />

              {(
                [
                  { k: 'MONTHLY', l: '每月' },
                  { k: 'WEEKLY', l: '每周' },
                  { k: 'DAILY', l: '每日' },
                ] as const
              ).map((f) => (
                <Pressable
                  key={f.k}
                  onPress={() => {
                    Keyboard.dismiss();
                    setRecFreq(f.k);
                  }}
                  style={[
                    styles.themeChip,
                    {
                      backgroundColor:
                        recFreq === f.k ? colors.primary : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: recFreq === f.k ? '#FFF' : colors.textSecondary,
                      fontSize: 13,
                      fontWeight: '700',
                    }}
                  >
                    {f.l}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* 分类选择横滑区 */}
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              选择记账分类
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{ marginBottom: 10 }}
              contentContainerStyle={{ gap: 8 }}
            >
              {recFilteredCategories.map((cat) => {
                const active = cat.id === recCategoryId;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      Keyboard.dismiss();
                      setRecCategoryId(cat.id);
                    }}
                    style={[
                      styles.catPickChip,
                      {
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surfaceMuted,
                        borderColor: active ? colors.primary : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: active ? '700' : '500',
                        color: active ? colors.primary : colors.textPrimary,
                      }}
                    >
                      {cat.icon} {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.inlineRow}>
              <TextInput
                value={recName}
                onChangeText={setRecName}
                placeholder="名称（如房租、工资）"
                placeholderTextColor={colors.textMuted}
                returnKeyType="done"
                onSubmitEditing={() => Keyboard.dismiss()}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <TextInput
                value={recAmount}
                onChangeText={setRecAmount}
                keyboardType="decimal-pad"
                placeholder="金额"
                placeholderTextColor={colors.textMuted}
                returnKeyType="done"
                onSubmitEditing={() => Keyboard.dismiss()}
                style={[
                  styles.input,
                  {
                    width: 88,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={handleSaveRecurring}
                disabled={savingRecurring}
                style={[
                  styles.addInlineBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: savingRecurring ? 0.78 : 1,
                  },
                ]}
              >
                {savingRecurring ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}
                  >
                    {editingRuleId ? '保存' : '新增'}
                  </Text>
                )}
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: 200, marginVertical: 6 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {recurringRules.map((rule) => {
                const cat = categoryMap.get(rule.categoryId);
                return (
                  <View key={rule.id} style={styles.listRow}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text
                        style={{
                          color: colors.textPrimary,
                          fontWeight: '700',
                          fontSize: 14,
                        }}
                      >
                        {cat?.icon || '📝'} {rule.name} ·{' '}
                        {formatMoney(rule.amount)}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                        分类：{cat?.name || '未匹配'} · 下次：{rule.nextRunDate}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Pressable
                        onPress={() => {
                          setEditingRuleId(rule.id);
                          setRecName(rule.name);
                          setRecAmount(String(rule.amount));
                          setRecType(rule.type);
                          setRecCategoryId(rule.categoryId);
                          setRecOwnership(rule.ownership);
                          setRecFreq(rule.frequency);
                        }}
                      >
                        <Text
                          style={{
                            color: colors.primary,
                            fontSize: 13,
                            fontWeight: '700',
                          }}
                        >
                          编辑
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={async () => {
                          setActionLoadingText('正在执行周期入账...');
                          try {
                            const next = await recurringApi.runNow(rule.id);
                            analytics.track('recurring_run_now', {
                              frequency: rule.frequency,
                            });
                            setRecurringRules(next);
                            bumpDataVersion();
                            showToast('已立即生成一笔周期账单', 'success');
                          } catch {
                            // 拦截器已提示
                          } finally {
                            setActionLoadingText(null);
                          }
                        }}
                      >
                        <Text
                          style={{
                            color: colors.income,
                            fontSize: 13,
                            fontWeight: '700',
                          }}
                        >
                          记一笔
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={async () => {
                          setActionLoadingText('正在删除周期规则...');
                          try {
                            const next = await recurringApi.remove(rule.id);
                            analytics.track('recurring_delete', {
                              frequency: rule.frequency,
                            });
                            setRecurringRules(next);
                            if (editingRuleId === rule.id) {
                              resetRecurringForm();
                            }
                          } catch {
                            // 拦截器已提示
                          } finally {
                            setActionLoadingText(null);
                          }
                        }}
                      >
                        <Text style={{ color: colors.expense, fontSize: 13 }}>
                          删除
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setRecurringModalOpen(false);
              }}
              style={[
                styles.fullCloseBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontWeight: '700',
                  fontSize: 14,
                }}
              >
                关闭
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 惊喜私密账单（待揭秘）专属弹窗 */}
      <Modal
        visible={privateModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPrivateModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                maxHeight: '82%',
              },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                🎁 惊喜私密账单（待揭秘）
              </Text>
              <Pressable
                onPress={() => setPrivateModalOpen(false)}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text
              style={{
                fontSize: 13,
                color: colors.textMuted,
                marginBottom: 12,
                lineHeight: 19,
              }}
            >
              以下账单当前彻底独立于常规总额、图表与预算之外（双方看到的合并总额完全一致，绝不剧透）。点击「揭秘公开」即可正式展示给伴侣。
            </Text>

            {privateVault.items.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 28 }}>
                <Text style={{ fontSize: 32, marginBottom: 8 }}>🎁</Text>
                <Text style={{ fontSize: 14, color: colors.textMuted }}>
                  当前没有隐藏中的惊喜私密账单
                </Text>
              </View>
            ) : (
              <>
                <View
                  style={[
                    styles.vaultSummary,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.textSecondary,
                      fontWeight: '600',
                    }}
                  >
                    共 {privateVault.count} 笔待揭秘
                  </Text>
                  <Text
                    style={{
                      fontSize: 14,
                      color: colors.warning,
                      fontWeight: '800',
                    }}
                  >
                    合计支出 {formatMoney(privateVault.totalExpense)}
                  </Text>
                </View>

                <ScrollView style={{ maxHeight: 280, marginVertical: 8 }}>
                  {privateVault.items.map((tx) => (
                    <View key={tx.id} style={styles.listRow}>
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: '700',
                            color: colors.textPrimary,
                          }}
                        >
                          {tx.category?.icon || '🎁'}{' '}
                          {tx.category?.name || '惊喜账单'} ·{' '}
                          {formatMoney(tx.amount)}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12,
                            color: colors.textMuted,
                            marginTop: 2,
                          }}
                          numberOfLines={1}
                        >
                          {formatLocalDateStr(tx.occurredAt)}
                          {tx.note ? ` · ${tx.note}` : ''}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => handleRevealPrivateBill(tx)}
                        style={[
                          styles.revealBtn,
                          { backgroundColor: '#FEF3C7' },
                        ]}
                      >
                        <Text
                          style={{
                            color: '#B45309',
                            fontSize: 12,
                            fontWeight: '700',
                          }}
                        >
                          🎉 揭秘公开
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              </>
            )}

            <Pressable
              onPress={() => setPrivateModalOpen(false)}
              style={[
                styles.fullCloseBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text
                style={{
                  color: colors.textPrimary,
                  fontWeight: '700',
                  fontSize: 14,
                }}
              >
                关闭
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 自定义每日提醒时间弹窗 */}
      <Modal
        visible={reminderModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReminderModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                设置每日记账提醒时间
              </Text>
              <Pressable
                onPress={() => setReminderModalOpen(false)}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.quickTimeRow}>
              {QUICK_REMINDER_TIMES.map((opt) => {
                const active =
                  draftHour === opt.hour && draftMinute === opt.minute;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => {
                      setDraftHour(opt.hour);
                      setDraftMinute(opt.minute);
                    }}
                    style={[
                      styles.quickTimeChip,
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

            <View style={styles.stepperRow}>
              <View style={styles.stepperCol}>
                <Text style={[styles.fieldHint, { color: colors.textMuted }]}>
                  小时
                </Text>
                <View style={styles.stepperCtrl}>
                  <Pressable
                    onPress={() => setDraftHour((h) => (h + 23) % 24)}
                    style={[
                      styles.stepBtn,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: '700',
                        color: colors.textPrimary,
                      }}
                    >
                      −
                    </Text>
                  </Pressable>
                  <Text style={[styles.stepVal, { color: colors.textPrimary }]}>
                    {String(draftHour).padStart(2, '0')}
                  </Text>
                  <Pressable
                    onPress={() => setDraftHour((h) => (h + 1) % 24)}
                    style={[
                      styles.stepBtn,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: '700',
                        color: colors.textPrimary,
                      }}
                    >
                      +
                    </Text>
                  </Pressable>
                </View>
              </View>

              <Text style={[styles.colonText, { color: colors.textMuted }]}>
                :
              </Text>

              <View style={styles.stepperCol}>
                <Text style={[styles.fieldHint, { color: colors.textMuted }]}>
                  分钟
                </Text>
                <View style={styles.stepperCtrl}>
                  <Pressable
                    onPress={() => setDraftMinute((m) => (m + 55) % 60)}
                    style={[
                      styles.stepBtn,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: '700',
                        color: colors.textPrimary,
                      }}
                    >
                      −
                    </Text>
                  </Pressable>
                  <Text style={[styles.stepVal, { color: colors.textPrimary }]}>
                    {String(draftMinute).padStart(2, '0')}
                  </Text>
                  <Pressable
                    onPress={() => setDraftMinute((m) => (m + 5) % 60)}
                    style={[
                      styles.stepBtn,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 18,
                        fontWeight: '700',
                        color: colors.textPrimary,
                      }}
                    >
                      +
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>

            <View style={styles.modalBtns}>
              <Pressable
                onPress={() => setReminderModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                  取消
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveReminderTime}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}>
                  保存时间
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 个人资料弹窗 */}
      <Modal
        visible={profileModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <Pressable
            style={styles.backdropDismissLayer}
            onPress={() => Keyboard.dismiss()}
          />
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                修改个人资料
              </Text>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setProfileModalOpen(false);
                }}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              我的显示昵称
            </Text>
            <TextInput
              value={nicknameDraft}
              onChangeText={setNicknameDraft}
              returnKeyType="done"
              onSubmitEditing={() => Keyboard.dismiss()}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <View style={styles.modalBtns}>
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setProfileModalOpen(false);
                }}
                disabled={savingProfile}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontSize: 14 }}>
                  取消
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveProfile}
                disabled={savingProfile}
                style={[
                  styles.halfBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: savingProfile ? 0.78 : 1,
                  },
                ]}
              >
                {savingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}
                  >
                    保存
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <UpdateModal
        visible={updateModalOpen}
        info={updateInfo}
        onClose={() => setUpdateModalOpen(false)}
      />

      <LoadingOverlay
        visible={Boolean(actionLoadingText)}
        text={actionLoadingText || undefined}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { paddingHorizontal: 16 },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 14,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  initialCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  nickname: {
    fontSize: 18,
    fontWeight: '800',
  },
  userMeta: {
    fontSize: 13,
    marginTop: 4,
  },
  groupTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.18)',
  },
  menuItemLast: {
    borderBottomWidth: 0,
    paddingBottom: 4,
  },
  menuLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  menuValue: {
    fontSize: 13,
  },
  menuSub: {
    fontSize: 12,
    marginTop: 3,
  },
  timeEditChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 8,
  },
  themeCapsules: {
    flexDirection: 'row',
    gap: 6,
  },
  themeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  catPickChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  logoutBtn: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  backdropDismissLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalCloseIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  fieldHint: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    height: 42,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    marginBottom: 10,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  halfBtn: {
    flex: 1,
    height: 44,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
    alignItems: 'center',
  },
  addInlineBtn: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.2)',
  },
  fullCloseBtn: {
    height: 44,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  vaultSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 6,
  },
  revealBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
  },
  quickTimeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  quickTimeChip: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 16,
  },
  stepperCol: {
    alignItems: 'center',
  },
  stepperCtrl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVal: {
    fontSize: 22,
    fontWeight: '800',
    minWidth: 32,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  colonText: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 22,
  },
});
