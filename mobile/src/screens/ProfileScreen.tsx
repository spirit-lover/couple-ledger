import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  accountsApi,
  authApi,
  budgetsApi,
  categoriesApi,
  importExportApi,
  recurringApi,
} from '../api/services';
import { useAuthStore } from '../store/useAuthStore';
import { ThemeMode, useSettingsStore } from '../store/useSettingsStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import {
  AccountItem,
  BudgetOverviewResponse,
  CategoryItem,
  RecurringRuleItem,
} from '../types/api';
import { formatMoney, getCurrentYearMonth } from '../utils/calculator';

/**
 * 我的与效率安全中心页面：
 * 汇总月度预算（个人/情侣共同）、自定义分类、周期自动记账、微信支付宝 CSV 导入导出、每日提醒、指纹密码锁与深色模式
 */
export const ProfileScreen: React.FC = () => {
  const colors = useAppTheme();
  const { user, setUser, clearSession, bumpDataVersion, dataVersion } =
    useAuthStore();
  const {
    themeMode,
    setThemeMode,
    viewScope,
    apiBaseUrl,
    setApiBaseUrl,
    appLockEnabled,
    biometricEnabled,
    configureAppLock,
    setLocked,
    reminderEnabled,
    reminderHour,
    configureDailyReminder,
  } = useSettingsStore();

  const currentYm = getCurrentYearMonth();

  const [budgetInfo, setBudgetInfo] = useState<BudgetOverviewResponse | null>(
    null,
  );
  const [recurringRules, setRecurringRules] = useState<RecurringRuleItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [accounts, setAccounts] = useState<AccountItem[]>([]);

  // 各类轻量管理弹窗开关
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [personalBudgetStr, setPersonalBudgetStr] = useState('');
  const [coupleBudgetStr, setCoupleBudgetStr] = useState('');

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [newCatIcon, setNewCatIcon] = useState('🛒');

  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recFreq, setRecFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>(
    'MONTHLY',
  );

  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [bioDraft, setBioDraft] = useState(biometricEnabled);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(user?.nickname || '');
  const [serverUrlDraft, setServerUrlDraft] = useState(apiBaseUrl);

  const [busyIo, setBusyIo] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [bgt, rec, cats, accs] = await Promise.all([
        budgetsApi.getOverview(currentYm),
        recurringApi.list(),
        categoriesApi.list(),
        accountsApi.list(),
      ]);
      setBudgetInfo(bgt);
      setRecurringRules(rec);
      setCategories(cats);
      setAccounts(accs.accounts);
      setPersonalBudgetStr(String(bgt.personal.totalBudget || 0));
      if (bgt.couple) {
        setCoupleBudgetStr(String(bgt.couple.totalBudget || 0));
      }
    } catch {
      // 统一请求层已提示
    }
  }, [currentYm]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta, dataVersion]);

  /**
   * 保存个人月度预算及（已绑定伴侣时的）情侣共同月度预算
   */
  const handleSaveBudgets = async () => {
    const pVal = Number(personalBudgetStr || '0');
    if (!Number.isFinite(pVal) || pVal < 0) {
      showToast('请输入合法的个人预算金额', 'error');
      return;
    }
    try {
      let latest = await budgetsApi.upsert({
        scope: 'PERSONAL',
        yearMonth: currentYm,
        amount: pVal,
      });
      if (user?.partner && coupleBudgetStr.trim() !== '') {
        const cVal = Number(coupleBudgetStr);
        if (Number.isFinite(cVal) && cVal >= 0) {
          latest = await budgetsApi.upsert({
            scope: 'COUPLE',
            yearMonth: currentYm,
            amount: cVal,
          });
        }
      }
      setBudgetInfo(latest);
      setBudgetModalOpen(false);
      bumpDataVersion();
      showToast('月度预算已更新', 'success');
    } catch {
      // 保留草稿
    }
  };

  /**
   * 新增或重命名保存自定义收支分类
   */
  const handleCreateCategory = async () => {
    if (!newCatName.trim()) {
      showToast('请输入分类名称', 'error');
      return;
    }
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
        setNewCatName('');
        showToast('自定义分类已添加', 'success');
      }
      loadMeta();
    } catch {
      // 保留草稿
    }
  };

  /**
   * 创建周期自动记账规则（如每月房租、会员扣费）
   */
  const handleCreateRecurring = async () => {
    if (!recName.trim()) {
      showToast('请输入周期记账名称', 'error');
      return;
    }
    const amt = Number(recAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('请输入大于 0 的金额', 'error');
      return;
    }
    const defaultCat = categories.find((c) => c.type === 'EXPENSE');
    const defaultAcc = accounts[0];
    if (!defaultCat || !defaultAcc) {
      showToast('缺少默认分类或账户', 'error');
      return;
    }
    try {
      const next = await recurringApi.create({
        name: recName,
        type: 'EXPENSE',
        amount: amt,
        categoryId: defaultCat.id,
        accountId: defaultAcc.id,
        frequency: recFreq,
      });
      setRecurringRules(next);
      setRecName('');
      setRecAmount('');
      showToast('周期自动记账规则已启用', 'success');
    } catch {
      // 保留草稿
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
    try {
      const asset = res.assets[0];
      const result = await importExportApi.importCsv(
        asset.uri,
        asset.name || 'bills.csv',
      );
      bumpDataVersion();
      showToast(
        `导入完成：新增 ${result.importedCount} 笔，跳过重复 ${result.skippedDuplicateCount} 笔`,
        'success',
      );
    } catch {
      // 拦截器已提示
    } finally {
      setBusyIo(false);
    }
  };

  /**
   * 导出当前视角下的账单为带 UTF-8 BOM 的 Excel 兼容 CSV 文件并唤起系统分享保存
   */
  const handleExportCsv = async () => {
    setBusyIo(true);
    try {
      const { filename, csvContent } = await importExportApi.exportCsvJson({
        viewScope,
        yearMonth: currentYm,
      });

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
          dialogTitle: '导出保存双人记账 CSV 报表',
        });
      } else {
        showToast(`账单已导出至缓存: ${targetFile.uri}`, 'success');
      }
    } catch {
      // 拦截器已提示
    } finally {
      setBusyIo(false);
    }
  };

  /**
   * 保存 4 位隐私锁密码及指纹/面容解锁配置
   */
  const handleSaveAppLock = async () => {
    if (!/^\d{4}$/.test(pinDraft)) {
      showToast('请输入 4 位纯数字安全密码', 'error');
      return;
    }
    await configureAppLock({
      enabled: true,
      pinCode: pinDraft,
      biometricEnabled: bioDraft,
    });
    setLockModalOpen(false);
    setPinDraft('');
    showToast('应用隐私安全锁已开启 🔒', 'success');
  };

  /**
   * 更新个人昵称与后端服务器地址
   */
  const handleSaveProfileAndServer = async () => {
    try {
      if (serverUrlDraft.trim() && serverUrlDraft.trim() !== apiBaseUrl) {
        await setApiBaseUrl(serverUrlDraft);
      }
      if (nicknameDraft.trim() && nicknameDraft.trim() !== user?.nickname) {
        const updatedUser = await authApi.updateProfile({
          nickname: nicknameDraft,
        });
        await setUser(updatedUser);
      }
      setProfileModalOpen(false);
      showToast('个人资料与连接设置已保存', 'success');
    } catch {
      // 保留草稿
    }
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>
          我的与设置
        </Text>

        {/* 个人信息卡片 */}
        <Pressable
          onPress={() => {
            setNicknameDraft(user?.nickname || '');
            setServerUrlDraft(apiBaseUrl);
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
              styles.avatarCircle,
              { backgroundColor: colors.primarySoft },
            ]}
          >
            <Text style={{ fontSize: 22 }}>😊</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.nickname, { color: colors.textPrimary }]}>
              {user?.nickname || '记账达人'}
            </Text>
            <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>
              账号: {user?.username} · 邀请码: {user?.inviteCode}
            </Text>
          </View>
          <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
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
          <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
            预算与账务效率
          </Text>

          <Pressable
            onPress={() => setBudgetModalOpen(true)}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              🎯 月度预算设置（个人 / 情侣共同）
            </Text>
            <Text style={{ fontSize: 12, color: colors.textMuted }}>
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
            <Text style={{ fontSize: 12, color: colors.textMuted }}>
              共 {categories.length} 个分类 ›
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setRecurringModalOpen(true)}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              ⏰ 周期自动记账（房租/会员/工资）
            </Text>
            <Text style={{ fontSize: 12, color: colors.textMuted }}>
              {recurringRules.length} 条规则 ›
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
            <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
              选择文件 ›
            </Text>
          </Pressable>

          <Pressable
            onPress={handleExportCsv}
            disabled={busyIo}
            style={styles.menuItem}
          >
            <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
              📤 导出本月账单为 Excel / CSV
            </Text>
            <Text style={{ fontSize: 12, color: colors.income, fontWeight: '700' }}>
              立即导出 ›
            </Text>
          </Pressable>
        </View>

        {/* 外观、提醒与隐私安全锁 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>
            外观、提醒与隐私保护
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
                    onPress={() => setThemeMode(opt.key)}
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
                        fontSize: 11,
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

          <View style={styles.menuItem}>
            <View>
              <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                🔔 每日 21:00 记账温馨提醒
              </Text>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>
                定时发送本地通知防止漏记
              </Text>
            </View>
            <Switch
              value={reminderEnabled}
              onValueChange={async (val) => {
                try {
                  await configureDailyReminder({
                    enabled: val,
                    hour: reminderHour,
                    minute: 0,
                  });
                  showToast(
                    val ? '已开启每晚 21:00 记账提醒' : '已关闭每日记账提醒',
                    'success',
                  );
                } catch (err) {
                  showToast((err as Error).message, 'error');
                }
              }}
              trackColor={{ true: colors.primary }}
            />
          </View>

          <View style={styles.menuItem}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuLabel, { color: colors.textPrimary }]}>
                🔒 指纹 / 面容 / 密码隐私锁
              </Text>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>
                启动或从后台切回时保护账本隐私
              </Text>
            </View>
            {appLockEnabled ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  onPress={() => setLocked(true)}
                  style={[
                    styles.themeChip,
                    { backgroundColor: colors.primarySoft },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.primary,
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    立即锁定
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => configureAppLock({ enabled: false })}
                  style={[
                    styles.themeChip,
                    { backgroundColor: colors.expenseSoft },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.expense,
                      fontSize: 11,
                      fontWeight: '700',
                    }}
                  >
                    关闭
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  setPinDraft('');
                  setBioDraft(true);
                  setLockModalOpen(true);
                }}
                style={[
                  styles.themeChip,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Text
                  style={{
                    color: colors.primary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  开启安全锁
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        <Pressable
          onPress={() =>
            Alert.alert('退出登录', '确定要退出当前账号吗？', [
              { text: '取消', style: 'cancel' },
              {
                text: '退出登录',
                style: 'destructive',
                onPress: () => clearSession(),
              },
            ])
          }
          style={[
            styles.logoutBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={{ color: colors.expense, fontWeight: '700', fontSize: 14 }}>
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
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              {currentYm} 月度预算设置
            </Text>
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              我的个人月总预算（元）
            </Text>
            <TextInput
              value={personalBudgetStr}
              onChangeText={setPersonalBudgetStr}
              keyboardType="decimal-pad"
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
                onPress={() => setBudgetModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveBudgets}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 自定义分类管理弹窗 */}
      <Modal
        visible={catModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCatModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                maxHeight: '80%',
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              自定义收支分类
            </Text>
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
                      fontSize: 12,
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
                style={[
                  styles.input,
                  {
                    width: 54,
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
                style={[
                  styles.addInlineBtn,
                  { backgroundColor: colors.primary },
                ]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>
                  {editingCatId ? '保存' : '添加'}
                </Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 260, marginVertical: 8 }}>
              {categories
                .filter((c) => c.type === newCatType)
                .map((c, idx, arr) => (
                  <View key={c.id} style={styles.listRow}>
                    <Text style={{ color: colors.textPrimary, fontSize: 14, flex: 1 }}>
                      {c.icon} {c.name}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      {idx > 0 ? (
                        <Pressable
                          onPress={async () => {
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
                            } catch {
                              // 拦截器已提示
                            }
                          }}
                        >
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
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
                        <Text style={{ color: colors.primary, fontSize: 12 }}>
                          重命名
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={async () => {
                          try {
                            await categoriesApi.archive(c.id);
                            loadMeta();
                          } catch {
                            // 拦截器已提示
                          }
                        }}
                      >
                        <Text style={{ color: colors.expense, fontSize: 12 }}>
                          停用
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
            </ScrollView>

            <Pressable
              onPress={() => setCatModalOpen(false)}
              style={[
                styles.fullCloseBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                完成
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 周期自动记账弹窗 */}
      <Modal
        visible={recurringModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRecurringModalOpen(false)}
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
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              周期自动记账管理
            </Text>
            <View style={styles.inlineRow}>
              {(
                [
                  { k: 'MONTHLY', l: '每月' },
                  { k: 'WEEKLY', l: '每周' },
                  { k: 'DAILY', l: '每日' },
                ] as const
              ).map((f) => (
                <Pressable
                  key={f.k}
                  onPress={() => setRecFreq(f.k)}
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
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {f.l}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.inlineRow}>
              <TextInput
                value={recName}
                onChangeText={setRecName}
                placeholder="名称（如房租）"
                placeholderTextColor={colors.textMuted}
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
                style={[
                  styles.input,
                  {
                    width: 84,
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={handleCreateRecurring}
                style={[
                  styles.addInlineBtn,
                  { backgroundColor: colors.primary },
                ]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>新增</Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 240, marginVertical: 8 }}>
              {recurringRules.map((rule) => (
                <View key={rule.id} style={styles.listRow}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: colors.textPrimary,
                        fontWeight: '700',
                        fontSize: 13,
                      }}
                    >
                      {rule.name} · {formatMoney(rule.amount)}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      下次执行: {rule.nextRunDate}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <Pressable
                      onPress={async () => {
                        try {
                          const next = await recurringApi.runNow(rule.id);
                          setRecurringRules(next);
                          bumpDataVersion();
                          showToast('已立即生成一笔周期账单', 'success');
                        } catch {
                          // 拦截器已提示
                        }
                      }}
                    >
                      <Text
                        style={{
                          color: colors.income,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        记一笔
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={async () => {
                        try {
                          const next = await recurringApi.remove(rule.id);
                          setRecurringRules(next);
                        } catch {
                          // 拦截器已提示
                        }
                      }}
                    >
                      <Text style={{ color: colors.expense, fontSize: 12 }}>
                        删除
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>

            <Pressable
              onPress={() => setRecurringModalOpen(false)}
              style={[
                styles.fullCloseBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                关闭
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 开启隐私锁设置弹窗 */}
      <Modal
        visible={lockModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLockModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              设置应用隐私锁
            </Text>
            <TextInput
              value={pinDraft}
              onChangeText={setPinDraft}
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              placeholder="设置 4 位纯数字解锁密码"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <View style={[styles.rowBetween, { marginBottom: 14 }]}>
              <Text style={{ color: colors.textPrimary, fontSize: 13 }}>
                同时允许指纹 / FaceID 解锁
              </Text>
              <Switch
                value={bioDraft}
                onValueChange={setBioDraft}
                trackColor={{ true: colors.primary }}
              />
            </View>
            <View style={styles.modalBtns}>
              <Pressable
                onPress={() => setLockModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveAppLock}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>启用</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 个人资料与服务器地址弹窗 */}
      <Modal
        visible={profileModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              修改资料与服务器配置
            </Text>
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              我的显示昵称
            </Text>
            <TextInput
              value={nicknameDraft}
              onChangeText={setNicknameDraft}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              后端 API 地址
            </Text>
            <TextInput
              value={serverUrlDraft}
              onChangeText={setServerUrlDraft}
              autoCapitalize="none"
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
                onPress={() => setProfileModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveProfileAndServer}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 96 },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 12,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    marginBottom: 12,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  nickname: {
    fontSize: 17,
    fontWeight: '800',
  },
  groupTitle: {
    fontSize: 12,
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
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.18)',
  },
  menuLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  themeCapsules: {
    flexDirection: 'row',
    gap: 6,
  },
  themeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  logoutBtn: {
    height: 46,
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
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  fieldHint: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 13,
    marginBottom: 10,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  halfBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  addInlineBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.2)',
  },
  fullCloseBtn: {
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
});
