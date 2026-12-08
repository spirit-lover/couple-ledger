import { useNavigation } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  accountsApi,
  authApi,
  couplesApi,
  interactionsApi,
  savingsApi,
  settlementsApi,
} from '../api/services';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import {
  AccountItem,
  AccountType,
  AccountsSummaryResponse,
  CoupleInfoResponse,
  SavingsGoalItem,
  SettlementSummaryResponse,
  UnreadInteractionsResponse,
} from '../types/api';
import { formatMoney } from '../utils/calculator';

const ACCOUNT_TYPE_OPTIONS: Array<{
  type: AccountType;
  label: string;
  icon: string;
}> = [
  { type: 'WECHAT', label: '微信', icon: '💬' },
  { type: 'ALIPAY', label: '支付宝', icon: '💠' },
  { type: 'BANK', label: '储蓄卡', icon: '🏦' },
  { type: 'CASH', label: '现金', icon: '💵' },
  { type: 'CREDIT', label: '信用/花呗', icon: '💳' },
];

/**
 * 情侣空间、AA平账结算、共同存钱罐与多资产账户中心页
 */
export const CoupleAssetsScreen: React.FC = () => {
  const colors = useAppTheme();
  const navigation = useNavigation<any>();
  const dataVersion = useAuthStore((s) => s.dataVersion);
  const bumpDataVersion = useAuthStore((s) => s.bumpDataVersion);
  const setUser = useAuthStore((s) => s.setUser);

  const [cameraPerm, requestCameraPerm] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [coupleInfo, setCoupleInfo] = useState<CoupleInfoResponse | null>(null);
  const [settlement, setSettlement] =
    useState<SettlementSummaryResponse | null>(null);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoalItem[]>([]);
  const [accountsData, setAccountsData] =
    useState<AccountsSummaryResponse | null>(null);
  const [interactionFeed, setInteractionFeed] =
    useState<UnreadInteractionsResponse>({ unreadCount: 0, items: [] });

  // 情侣绑定输入与纪念日编辑状态
  const [partnerCodeInput, setPartnerCodeInput] = useState('');
  const [anniversaryInput, setAnniversaryInput] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [editSpaceModalOpen, setEditSpaceModalOpen] = useState(false);
  const [spaceNameDraft, setSpaceNameDraft] = useState('');
  const [spaceDateDraft, setSpaceDateDraft] = useState('');

  // 新建存钱罐与存取弹窗状态
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDeadline, setGoalDeadline] = useState('');
  const [expandedGoalId, setExpandedGoalId] = useState<string | null>(null);

  const [depositGoal, setDepositGoal] = useState<SavingsGoalItem | null>(null);
  const [depositType, setDepositType] = useState<'DEPOSIT' | 'WITHDRAW'>(
    'DEPOSIT',
  );
  const [depositAmount, setDepositAmount] = useState('');
  const [depositNote, setDepositNote] = useState('');

  // 资产账户新增或校准余额弹窗
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(
    null,
  );
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('BANK');
  const [accBalance, setAccBalance] = useState('0');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cp, st, sv, ac, feed] = await Promise.all([
        couplesApi.getInfo(),
        settlementsApi.summary(),
        savingsApi.list(),
        accountsApi.list(),
        interactionsApi.getUnread(),
      ]);
      setCoupleInfo(cp);
      setSettlement(st);
      setSavingsGoals(sv);
      setAccountsData(ac);
      setInteractionFeed(feed);
    } catch {
      // 拦截器已提示
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll, dataVersion]);

  /**
   * 同步刷新全局用户伴侣概要，使首页三视角切换栏即时显示伴侣昵称
   */
  const syncUserProfile = async () => {
    const profile = await authApi.me();
    await setUser(profile);
    bumpDataVersion();
  };

  /**
   * 通过邀请码或相机扫码载荷绑定情侣关系
   */
  const executeBind = async (code: string) => {
    if (!code.trim()) {
      showToast('请输入伴侣邀请码', 'error');
      return;
    }
    try {
      const info = await couplesApi.bind({
        inviteCode: code,
        anniversaryDate: anniversaryInput,
      });
      setCoupleInfo(info);
      setPartnerCodeInput('');
      await syncUserProfile();
      showToast('🎉 情侣空间绑定成功！现在可以互相查看账单啦', 'success');
      loadAll();
    } catch {
      // 保留输入草稿
    }
  };

  /**
   * 打开相机扫描伴侣邀请二维码
   */
  const handleOpenScanner = async () => {
    if (Platform.OS === 'web') {
      showToast('Web 预览请直接输入 6 位邀请码绑定', 'info');
      return;
    }
    if (!cameraPerm?.granted) {
      const res = await requestCameraPerm();
      if (!res.granted) {
        showToast('请授予相机权限以扫描伴侣二维码', 'error');
        return;
      }
    }
    setScannerOpen(true);
  };

  /**
   * 解除当前情侣绑定关系（二次确认防误触）
   */
  const handleUnbind = () => {
    Alert.alert(
      '解除情侣绑定',
      '解绑后双方各自记录的历史账单均完整保留，但将不再互相共享查看。确认解绑吗？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认解绑',
          style: 'destructive',
          onPress: async () => {
            try {
              await couplesApi.unbind();
              await syncUserProfile();
              showToast('已解除情侣空间绑定', 'info');
              loadAll();
            } catch {
              // 拦截器已提示
            }
          },
        },
      ],
    );
  };

  /**
   * 一键执行共同消费 AA 平账结算
   */
  const handleSettleAa = () => {
    if (!settlement || settlement.unsettledCount === 0) return;
    Alert.alert(
      '确认一键平账',
      `将把当前 ${settlement.unsettledCount} 笔未结算共同账单标记为已平账，净结算额 ${formatMoney(settlement.netAmount)}。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认平账',
          onPress: async () => {
            try {
              const next = await settlementsApi.settle();
              setSettlement(next);
              bumpDataVersion();
              showToast('AA 平账完成！', 'success');
            } catch {
              // 拦截器已提示
            }
          },
        },
      ],
    );
  };

  /**
   * 创建新心愿存钱罐
   */
  const handleCreateGoal = async () => {
    if (!goalName.trim()) {
      showToast('请输入存钱心愿名称', 'error');
      return;
    }
    const target = Number(goalTarget);
    if (!Number.isFinite(target) || target <= 0) {
      showToast('请输入有效的目标金额', 'error');
      return;
    }
    try {
      const next = await savingsApi.create({
        name: goalName,
        targetAmount: target,
        deadline: goalDeadline.trim() || undefined,
      });
      setSavingsGoals(next);
      setGoalName('');
      setGoalTarget('');
      setGoalDeadline('');
      setGoalModalOpen(false);
      showToast('共同存钱罐创建成功', 'success');
    } catch {
      // 保留草稿
    }
  };

  /**
   * 保存修改情侣空间名称与纪念日
   */
  const handleSaveSpaceInfo = async () => {
    try {
      const updated = await couplesApi.updateInfo({
        spaceName: spaceNameDraft.trim() || undefined,
        anniversaryDate: spaceDateDraft.trim() || undefined,
      });
      setCoupleInfo(updated);
      setEditSpaceModalOpen(false);
      showToast('情侣空间纪念日已更新', 'success');
    } catch {
      // 保留草稿
    }
  };

  /**
   * 向存钱罐存入或取出金额
   */
  const handleOperateGoal = async () => {
    if (!depositGoal) return;
    const amt = Number(depositAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('请输入有效的存取金额', 'error');
      return;
    }
    try {
      const next = await savingsApi.operate(depositGoal.id, {
        type: depositType,
        amount: amt,
        note: depositNote,
      });
      setSavingsGoals(next);
      setDepositGoal(null);
      setDepositAmount('');
      setDepositNote('');
      showToast(
        depositType === 'DEPOSIT' ? '存入成功 🎯' : '取出成功',
        'success',
      );
    } catch {
      // 保留草稿
    }
  };

  /**
   * 保存新增账户或更新校准账户余额
   */
  const handleSaveAccount = async () => {
    if (!accName.trim()) {
      showToast('请输入账户名称', 'error');
      return;
    }
    const bal = Number(accBalance || '0');
    if (!Number.isFinite(bal)) {
      showToast('请输入合法的账户余额数字（可为 0 或负数）', 'error');
      return;
    }
    try {
      if (editingAccount) {
        await accountsApi.update(editingAccount.id, {
          name: accName,
          type: accType,
          balance: bal,
        });
        showToast('账户余额已更新校准', 'success');
      } else {
        const iconObj = ACCOUNT_TYPE_OPTIONS.find((o) => o.type === accType);
        await accountsApi.create({
          name: accName,
          type: accType,
          icon: iconObj?.icon || '💳',
          balance: bal,
        });
        showToast('新资金账户已添加', 'success');
      }
      setAccountModalOpen(false);
      loadAll();
    } catch {
      // 保留草稿
    }
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadAll}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>
          情侣空间与资产
        </Text>

        {/* 1. 情侣绑定与纪念日空间卡片 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {coupleInfo?.isBound && coupleInfo.partner && coupleInfo.space ? (
            <>
              <View style={styles.boundHeader}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.spaceTitle, { color: colors.textPrimary }]}
                  >
                    💑 {coupleInfo.space.spaceName}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 3 }}>
                    已绑定伴侣：{coupleInfo.partner.nickname} (@
                    {coupleInfo.partner.username})
                  </Text>
                </View>
                {coupleInfo.space.togetherDays !== null ? (
                  <View
                    style={[
                      styles.daysBadge,
                      { backgroundColor: colors.primarySoft },
                    ]}
                  >
                    <Text
                      style={{
                        color: colors.primary,
                        fontWeight: '800',
                        fontSize: 13,
                      }}
                    >
                      在一起 {coupleInfo.space.togetherDays} 天
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.boundFooter}>
                <Pressable
                  onPress={() => {
                    setSpaceNameDraft(coupleInfo.space?.spaceName || '');
                    setSpaceDateDraft(coupleInfo.space?.anniversaryDate || '');
                    setEditSpaceModalOpen(true);
                  }}
                >
                  <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '600' }}>
                    纪念日：{coupleInfo.space.anniversaryDate || '点击设置'} ✏️
                  </Text>
                </Pressable>
                <Pressable onPress={handleUnbind}>
                  <Text style={{ fontSize: 12, color: colors.expense, fontWeight: '600' }}>
                    解除绑定
                  </Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                💑 绑定我的对象（开启账单互看）
              </Text>
              <View
                style={[
                  styles.myCodeBox,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <View>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                    我的专属邀请码（发给对象输入）
                  </Text>
                  <Text
                    style={{
                      fontSize: 22,
                      fontWeight: '800',
                      color: colors.primary,
                      letterSpacing: 2,
                      marginTop: 2,
                    }}
                  >
                    {coupleInfo?.myInviteCode || '------'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setQrModalVisible(true)}
                  style={[
                    styles.qrTrigger,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={{ color: '#FFF', fontSize: 12, fontWeight: '700' }}>
                    展示二维码
                  </Text>
                </Pressable>
              </View>

              <View style={styles.bindRow}>
                <TextInput
                  value={partnerCodeInput}
                  onChangeText={setPartnerCodeInput}
                  autoCapitalize="characters"
                  placeholder="输入对方的 6 位邀请码"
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
                  onPress={handleOpenScanner}
                  style={[
                    styles.scanBtn,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text style={{ fontSize: 13, color: colors.textPrimary, fontWeight: '700' }}>
                    📷 扫码
                  </Text>
                </Pressable>
              </View>

              <View style={styles.bindRow}>
                <TextInput
                  value={anniversaryInput}
                  onChangeText={setAnniversaryInput}
                  placeholder="恋爱纪念日 YYYY-MM-DD"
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
                  onPress={() => executeBind(partnerCodeInput)}
                  style={[
                    styles.bindSubmitBtn,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 13 }}>
                    立即绑定
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>

        {/* 1.5 情侣账单点赞与评论互动消息动态卡片 */}
        {coupleInfo?.isBound ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.headerBetween}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                  💌 情侣账单互动动态
                </Text>
                {interactionFeed.unreadCount > 0 ? (
                  <View
                    style={{
                      backgroundColor: colors.expense,
                      borderRadius: 10,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={{ color: '#FFF', fontSize: 10, fontWeight: '800' }}>
                      {interactionFeed.unreadCount} 条未读
                    </Text>
                  </View>
                ) : null}
              </View>

              {interactionFeed.unreadCount > 0 ? (
                <Pressable
                  onPress={async () => {
                    try {
                      const next = await interactionsApi.markRead();
                      setInteractionFeed(next);
                      showToast('已全部标记为已读', 'success');
                    } catch {
                      // 拦截器已提示
                    }
                  }}
                >
                  <Text style={{ fontSize: 12, color: colors.primary, fontWeight: '700' }}>
                    全部已读
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {interactionFeed.items.length === 0 ? (
              <Text style={{ fontSize: 12, color: colors.textMuted, paddingVertical: 6 }}>
                伴侣给你的账单发送表情或留言后，会在这里第一时间提醒你哦～
              </Text>
            ) : (
              <View style={{ gap: 8, marginTop: 4 }}>
                {interactionFeed.items.slice(0, 6).map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      navigation.navigate('TransactionDetail', {
                        transactionId: item.transactionId,
                      })
                    }
                    style={[
                      styles.goalItem,
                      {
                        backgroundColor: item.isRead
                          ? colors.surfaceMuted
                          : colors.primarySoft,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: colors.textPrimary,
                          flex: 1,
                        }}
                        numberOfLines={1}
                      >
                        {!item.isRead ? '🔴 ' : ''}
                        {item.actorNickname}{' '}
                        {item.kind === 'REACTION'
                          ? `回应了表情 ${item.emoji}`
                          : `留言: “${item.content}”`}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.primary, fontWeight: '700' }}>
                        查看 ›
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 3 }}>
                      账单：{item.billCategoryIcon} {item.billCategoryName}{' '}
                      {formatMoney(item.billAmount)}
                      {item.billNote ? ` · ${item.billNote}` : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {/* 2. AA 垫付与一键平账中心 */}
        {settlement?.isBound ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.headerBetween}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                ⚖️ 共同消费 AA 结算中心
              </Text>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>
                待结算 {settlement.unsettledCount} 笔
              </Text>
            </View>

            <View
              style={[
                styles.aaSummaryBox,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                {settlement.direction === 'PARTNER_OWES_ME'
                  ? `${settlement.fromUser?.nickname} 需向你结算`
                  : settlement.direction === 'I_OWE_PARTNER'
                    ? `你需向 ${settlement.toUser?.nickname} 结算`
                    : '当前双方共同垫付已两清 ✨'}
              </Text>
              <Text
                style={{
                  fontSize: 24,
                  fontWeight: '800',
                  color:
                    settlement.direction === 'PARTNER_OWES_ME'
                      ? colors.income
                      : settlement.direction === 'I_OWE_PARTNER'
                        ? colors.expense
                        : colors.textPrimary,
                  marginVertical: 4,
                }}
              >
                {formatMoney(settlement.netAmount)}
              </Text>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>
                我已垫付 {formatMoney(settlement.myPaidTotal)} · TA 已垫付{' '}
                {formatMoney(settlement.partnerPaidTotal)}
              </Text>
            </View>

            {settlement.unsettledCount > 0 ? (
              <Pressable
                onPress={handleSettleAa}
                style={[
                  styles.fullPrimaryBtn,
                  { backgroundColor: colors.income },
                ]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}>
                  ✅ 一键平账归档
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* 3. 情侣共同存钱罐 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.headerBetween}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              🐷 情侣共同存钱罐
            </Text>
            <Pressable
              onPress={() => setGoalModalOpen(true)}
              style={[
                styles.smallAddBtn,
                { backgroundColor: colors.primarySoft },
              ]}
            >
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                + 新心愿
              </Text>
            </Pressable>
          </View>

          {savingsGoals.length === 0 ? (
            <Text style={{ fontSize: 12, color: colors.textMuted, paddingVertical: 8 }}>
              还没有设立共同存钱目标，点击右上角建一个「旅行基金」吧～
            </Text>
          ) : (
            <View style={{ gap: 10 }}>
              {savingsGoals.map((goal) => (
                <View
                  key={goal.id}
                  style={[
                    styles.goalItem,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <View style={styles.headerBetween}>
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '700',
                        color: colors.textPrimary,
                      }}
                    >
                      {goal.icon} {goal.name}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: colors.primary,
                      }}
                    >
                      {goal.progressPercent}%
                    </Text>
                  </View>

                  <Text
                    style={{
                      fontSize: 12,
                      color: colors.textSecondary,
                      marginVertical: 4,
                    }}
                  >
                    已存 {formatMoney(goal.currentAmount)} / 目标{' '}
                    {formatMoney(goal.targetAmount)}
                    {goal.deadline ? ` · 截止 ${goal.deadline}` : ''}
                  </Text>

                  <View
                    style={[
                      styles.goalTrack,
                      { backgroundColor: colors.border },
                    ]}
                  >
                    <View
                      style={{
                        width: `${goal.progressPercent}%`,
                        height: '100%',
                        backgroundColor: colors.primary,
                      }}
                    />
                  </View>

                  {goal.contributions.length > 0 ? (
                    <Text
                      style={{
                        fontSize: 11,
                        color: colors.textMuted,
                        marginTop: 6,
                      }}
                    >
                      贡献：
                      {goal.contributions
                        .map(
                          (c) => `${c.nickname} ${formatMoney(c.netAmount)}`,
                        )
                        .join(' · ')}
                    </Text>
                  ) : null}

                  <View style={styles.goalActionRow}>
                    <Pressable
                      onPress={() => {
                        setDepositGoal(goal);
                        setDepositType('DEPOSIT');
                        setDepositAmount('');
                      }}
                      style={[
                        styles.goalMiniBtn,
                        { backgroundColor: colors.primary },
                      ]}
                    >
                      <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '700' }}>
                        存入一笔
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setDepositGoal(goal);
                        setDepositType('WITHDRAW');
                        setDepositAmount('');
                      }}
                      style={[
                        styles.goalMiniBtn,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.textSecondary,
                          fontSize: 11,
                          fontWeight: '600',
                        }}
                      >
                        取出
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        setExpandedGoalId((prev) =>
                          prev === goal.id ? null : goal.id,
                        )
                      }
                      style={[
                        styles.goalMiniBtn,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.textSecondary,
                          fontSize: 11,
                          fontWeight: '600',
                        }}
                      >
                        {expandedGoalId === goal.id ? '收起明细' : '存取明细'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        Alert.alert('删除存钱罐', `确定删除「${goal.name}」吗？`, [
                          { text: '取消', style: 'cancel' },
                          {
                            text: '删除',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                const next = await savingsApi.remove(goal.id);
                                setSavingsGoals(next);
                              } catch {
                                // 拦截器已提示
                              }
                            },
                          },
                        ])
                      }
                      style={[
                        styles.goalMiniBtn,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.expense,
                          fontSize: 11,
                          fontWeight: '600',
                        }}
                      >
                        删除
                      </Text>
                    </Pressable>
                  </View>

                  {expandedGoalId === goal.id ? (
                    <View style={{ marginTop: 8, gap: 4 }}>
                      {goal.recentRecords.length === 0 ? (
                        <Text style={{ fontSize: 11, color: colors.textMuted }}>
                          暂无存取记录
                        </Text>
                      ) : (
                        goal.recentRecords.map((rec) => (
                          <Text
                            key={rec.id}
                            style={{ fontSize: 11, color: colors.textSecondary }}
                          >
                            • {rec.nickname}{' '}
                            {rec.type === 'DEPOSIT' ? '存入' : '取出'}{' '}
                            {formatMoney(rec.amount)}
                            {rec.note ? ` (${rec.note})` : ''}
                          </Text>
                        ))
                      )}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </View>

        {/* 4. 个人多资产账户管理 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.headerBetween}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              💳 我的资产账户
            </Text>
            <Pressable
              onPress={() => {
                setEditingAccount(null);
                setAccName('');
                setAccType('BANK');
                setAccBalance('0');
                setAccountModalOpen(true);
              }}
              style={[
                styles.smallAddBtn,
                { backgroundColor: colors.primarySoft },
              ]}
            >
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                + 新增账户
              </Text>
            </Pressable>
          </View>

          {accountsData ? (
            <>
              <View
                style={[
                  styles.netWorthBanner,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <View>
                  <Text style={{ fontSize: 11, color: colors.textMuted }}>
                    我的净资产
                  </Text>
                  <Text
                    style={{
                      fontSize: 22,
                      fontWeight: '800',
                      color: colors.textPrimary,
                      marginTop: 2,
                    }}
                  >
                    {formatMoney(accountsData.summary.netWorth)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 11, color: colors.income }}>
                    总资产 {formatMoney(accountsData.summary.totalAssets)}
                  </Text>
                  <Text
                    style={{
                      fontSize: 11,
                      color: colors.expense,
                      marginTop: 3,
                    }}
                  >
                    总负债 {formatMoney(accountsData.summary.totalLiabilities)}
                  </Text>
                </View>
              </View>

              {accountsData.accounts.map((acc) => (
                <Pressable
                  key={acc.id}
                  onPress={() => {
                    setEditingAccount(acc);
                    setAccName(acc.name);
                    setAccType(acc.type);
                    setAccBalance(String(acc.balance));
                    setAccountModalOpen(true);
                  }}
                  style={styles.accRow}
                >
                  <Text style={{ fontSize: 18, marginRight: 10 }}>
                    {acc.icon}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '700',
                        color: colors.textPrimary,
                      }}
                    >
                      {acc.name}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textMuted }}>
                      点击可校准余额
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: '700',
                      color:
                        acc.balance < 0 ? colors.expense : colors.textPrimary,
                    }}
                  >
                    {formatMoney(acc.balance)}
                  </Text>
                </Pressable>
              ))}
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* 我的二维码弹窗 */}
      <Modal
        visible={qrModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setQrModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                alignItems: 'center',
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              让对象用「双人记账」扫码绑定
            </Text>
            <View
              style={{
                padding: 16,
                backgroundColor: '#FFFFFF',
                borderRadius: 16,
                marginVertical: 14,
              }}
            >
              {coupleInfo?.qrPayload ? (
                <QRCode value={coupleInfo.qrPayload} size={180} />
              ) : null}
            </View>
            <Text
              style={{
                fontSize: 14,
                fontWeight: '700',
                color: colors.primary,
                marginBottom: 14,
              }}
            >
              邀请码：{coupleInfo?.myInviteCode}
            </Text>
            <Pressable
              onPress={() => setQrModalVisible(false)}
              style={[
                styles.fullPrimaryBtn,
                { backgroundColor: colors.primary, width: '100%' },
              ]}
            >
              <Text style={{ color: '#FFF', fontWeight: '700' }}>关闭</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* 相机扫码弹窗 */}
      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => setScannerOpen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
          <View style={styles.scannerHeader}>
            <Pressable onPress={() => setScannerOpen(false)}>
              <Text style={{ color: '#FFF', fontSize: 16, fontWeight: '700' }}>
                ✕ 关闭扫码
              </Text>
            </Pressable>
          </View>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={(res) => {
              if (res.data) {
                setScannerOpen(false);
                executeBind(res.data);
              }
            }}
          />
        </SafeAreaView>
      </Modal>

      {/* 新建存钱罐弹窗 */}
      <Modal
        visible={goalModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setGoalModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              新建情侣共同存钱罐
            </Text>
            <TextInput
              value={goalName}
              onChangeText={setGoalName}
              placeholder="心愿名称（如：云南双人游基金）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 10,
                },
              ]}
            />
            <TextInput
              value={goalTarget}
              onChangeText={setGoalTarget}
              keyboardType="decimal-pad"
              placeholder="目标金额（元）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 10,
                },
              ]}
            />
            <TextInput
              value={goalDeadline}
              onChangeText={setGoalDeadline}
              placeholder="心愿截止日 YYYY-MM-DD（选填）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 12,
                },
              ]}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => setGoalModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleCreateGoal}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>创建</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 存钱罐存取弹窗 */}
      <Modal
        visible={Boolean(depositGoal)}
        transparent
        animationType="fade"
        onRequestClose={() => setDepositGoal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {depositType === 'DEPOSIT' ? '存入' : '取出'} ·{' '}
              {depositGoal?.name}
            </Text>
            <TextInput
              value={depositAmount}
              onChangeText={setDepositAmount}
              keyboardType="decimal-pad"
              placeholder="金额（元）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 10,
                },
              ]}
            />
            <TextInput
              value={depositNote}
              onChangeText={setDepositNote}
              placeholder="备注（选填）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 12,
                },
              ]}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => setDepositGoal(null)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleOperateGoal}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>确认</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 新增/校准资金账户弹窗 */}
      <Modal
        visible={accountModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAccountModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {editingAccount ? '编辑 / 校准账户余额' : '新增资金账户'}
            </Text>
            <View style={styles.accTypeRow}>
              {ACCOUNT_TYPE_OPTIONS.map((opt) => {
                const active = accType === opt.type;
                return (
                  <Pressable
                    key={opt.type}
                    onPress={() => setAccType(opt.type)}
                    style={[
                      styles.accTypeChip,
                      {
                        backgroundColor: active
                          ? colors.primarySoft
                          : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: active ? colors.primary : colors.textSecondary,
                      }}
                    >
                      {opt.icon} {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={accName}
              onChangeText={setAccName}
              placeholder="账户名称（如：招商银行工资卡）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 10,
                },
              ]}
            />
            <TextInput
              value={accBalance}
              onChangeText={setAccBalance}
              keyboardType="numbers-and-punctuation"
              placeholder="当前余额（信用卡欠款可填负数）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 12,
                },
              ]}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => setAccountModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveAccount}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>保存</Text>
              </Pressable>
            </View>
            {editingAccount ? (
              <Pressable
                onPress={() =>
                  Alert.alert(
                    '归档停用账户',
                    `确定归档「${editingAccount.name}」吗？历史账单记录将完整保留。`,
                    [
                      { text: '取消', style: 'cancel' },
                      {
                        text: '确认停用',
                        style: 'destructive',
                        onPress: async () => {
                          try {
                            await accountsApi.archive(editingAccount.id);
                            setAccountModalOpen(false);
                            loadAll();
                            showToast('账户已归档停用', 'info');
                          } catch {
                            // 拦截器已提示
                          }
                        },
                      },
                    ],
                  )
                }
                style={{ alignItems: 'center', marginTop: 12 }}
              >
                <Text style={{ color: colors.expense, fontSize: 12, fontWeight: '600' }}>
                  停用该账户
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* 编辑情侣空间名称与纪念日弹窗 */}
      <Modal
        visible={editSpaceModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditSpaceModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              修改情侣空间与纪念日
            </Text>
            <TextInput
              value={spaceNameDraft}
              onChangeText={setSpaceNameDraft}
              placeholder="空间名称（如：我们的小金库）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 10,
                },
              ]}
            />
            <TextInput
              value={spaceDateDraft}
              onChangeText={setSpaceDateDraft}
              placeholder="恋爱纪念日 YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  marginBottom: 12,
                },
              ]}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => setEditSpaceModalOpen(false)}
                style={[
                  styles.halfBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveSpaceInfo}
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
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 10,
  },
  headerBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  boundHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spaceTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  daysBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  boundFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.25)',
  },
  myCodeBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  qrTrigger: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  bindRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  input: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  scanBtn: {
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bindSubmitBtn: {
    paddingHorizontal: 18,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aaSummaryBox: {
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  fullPrimaryBtn: {
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAddBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  goalItem: {
    borderRadius: 12,
    padding: 12,
  },
  goalTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  goalActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  goalMiniBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  netWorthBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
  },
  accRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.18)',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerHeader: {
    padding: 16,
    alignItems: 'flex-end',
  },
  accTypeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  accTypeChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
});
