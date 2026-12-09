import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import {
  CameraView,
  scanFromURLAsync,
  useCameraPermissions,
} from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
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
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  authApi,
  couplesApi,
  interactionsApi,
  settlementsApi,
} from '../api/services';
import { DatePickerModal } from '../components/DatePickerModal';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import {
  CoupleInfoResponse,
  SettlementSummaryResponse,
  UnreadInteractionsResponse,
} from '../types/api';
import { formatMoney } from '../utils/calculator';

/**
 * 归一化解析二维码或文本中的 6 位伴侣邀请码
 */
function parseInviteCodeFromQr(raw: string): string {
  const cleaned = raw.trim();
  const stripped = cleaned
    .replace(/^COUPLE_LEDGER_INVITE:/i, '')
    .replace(/^couple-ledger:\/\/bind\//i, '')
    .trim();
  return stripped.toUpperCase();
}

/**
 * 情侣空间中心页：
 * 聚焦情侣一对一绑定（支持输码、扫码与相册识码、历史账单同步）、伴侣账单互动动态及共同消费 AA 平账中心（含待结算明细与平账历史）
 */
export const CoupleAssetsScreen: React.FC = () => {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const dataVersion = useAuthStore((s) => s.dataVersion);
  const bumpDataVersion = useAuthStore((s) => s.bumpDataVersion);
  const setUser = useAuthStore((s) => s.setUser);

  const [cameraPerm, requestCameraPerm] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);

  // 拆离静默刷新与手动下拉状态，彻底避免 iOS UIRefreshControl 自动展开导致页面错位
  const [refreshing, setRefreshing] = useState(false);
  const [coupleInfo, setCoupleInfo] = useState<CoupleInfoResponse | null>(null);
  const [settlement, setSettlement] =
    useState<SettlementSummaryResponse | null>(null);
  const [interactionFeed, setInteractionFeed] =
    useState<UnreadInteractionsResponse>({ unreadCount: 0, items: [] });

  // 情侣绑定与纪念日编辑状态
  const [partnerCodeInput, setPartnerCodeInput] = useState('');
  const [anniversaryInput, setAnniversaryInput] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [syncHistoryScope, setSyncHistoryScope] = useState<
    'ALL' | 'CURRENT_MONTH' | 'NONE'
  >('ALL');
  const [datePickerTarget, setDatePickerTarget] = useState<
    'bind' | 'edit' | null
  >(null);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [editSpaceModalOpen, setEditSpaceModalOpen] = useState(false);
  const [spaceNameDraft, setSpaceNameDraft] = useState('');
  const [spaceDateDraft, setSpaceDateDraft] = useState('');

  // AA 明细与历史折叠状态
  const [showAaDetails, setShowAaDetails] = useState(false);

  const loadAll = useCallback(async (isPullRefresh = false) => {
    if (isPullRefresh) {
      setRefreshing(true);
    }
    try {
      const [cp, st, feed] = await Promise.all([
        couplesApi.getInfo(),
        settlementsApi.summary(),
        interactionsApi.getUnread(),
      ]);
      setCoupleInfo(cp);
      setSettlement(st);
      setInteractionFeed(feed);
    } catch {
      // 拦截器已提示
    } finally {
      if (isPullRefresh) {
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    loadAll(false);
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
   * 通过邀请码、相机扫码或相册识码载荷绑定情侣关系，并按所选范围同步绑定前历史账单
   */
  const executeBind = async (rawCode: string) => {
    const code = parseInviteCodeFromQr(rawCode);
    if (!code) {
      showToast('请输入或识别有效的伴侣邀请码', 'error');
      return;
    }
    try {
      const info = await couplesApi.bind({
        inviteCode: code,
        anniversaryDate: anniversaryInput,
        syncHistoryScope,
      });
      setCoupleInfo(info);
      setPartnerCodeInput('');
      await syncUserProfile();
      showToast('🎉 情侣空间绑定成功！现在可以互相查看账单啦', 'success');
      loadAll(false);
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
   * 从手机相册选择伴侣二维码截图并使用原生扫码能力识别邀请码
   */
  const handleScanFromAlbum = async () => {
    if (Platform.OS === 'web') {
      showToast('Web 预览暂不支持相册识码，请直接输入邀请码', 'info');
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('请允许访问相册以选择伴侣二维码图片', 'error');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
    if (picked.canceled || !picked.assets?.[0]?.uri) {
      return;
    }

    try {
      const results = await scanFromURLAsync(picked.assets[0].uri, ['qr']);
      const matched = results.find((r) => Boolean(r.data));
      if (!matched?.data) {
        showToast('未在所选图片中识别到有效二维码，请换一张清晰截图', 'error');
        return;
      }
      const parsedCode = parseInviteCodeFromQr(matched.data);
      if (!parsedCode) {
        showToast('二维码内容不包含有效邀请码', 'error');
        return;
      }
      setScannerOpen(false);
      setPartnerCodeInput(parsedCode);
      Alert.alert(
        '识别到伴侣邀请码',
        `已从图片识别出邀请码：${parsedCode}，是否立即发起绑定？`,
        [
          { text: '仅填入', style: 'cancel' },
          {
            text: '立即绑定',
            onPress: () => executeBind(parsedCode),
          },
        ],
      );
    } catch {
      showToast('图片二维码识别失败，请尝试手动输入 6 位邀请码', 'error');
    }
  };

  /**
   * 为已绑定情侣补同步绑定前的历史非私密账单至当前空间
   */
  const handleSyncHistoryBills = () => {
    Alert.alert(
      '同步历史账单',
      '将把双方绑定前记录的非私密账单同步到当前情侣空间，方便互相查看与统计（私密账单仍保持隐藏）。是否继续？',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '同步全部历史',
          onPress: async () => {
            try {
              const res = await couplesApi.syncHistory('ALL');
              bumpDataVersion();
              showToast(
                res.syncedCount > 0
                  ? `已同步 ${res.syncedCount} 笔历史账单至情侣空间`
                  : '暂无需要补同步的历史账单',
                'success',
              );
            } catch {
              // 拦截器已提示
            }
          },
        },
      ],
    );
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
              loadAll(false);
            } catch {
              // 拦截器已提示
            }
          },
        },
      ],
    );
  };

  /**
   * 一键执行共同消费 AA 平账归档（明确提示不会重复生成收支流水）
   */
  const handleSettleAa = () => {
    if (!settlement || settlement.unsettledCount === 0) return;
    Alert.alert(
      '确认一键平账归档',
      `确认线下已结清 ${formatMoney(settlement.netAmount)} 后点击归档：\n• 将把 ${settlement.unsettledCount} 笔待结算共同账单标记为已平账并写入平账历史\n• 不会额外新增收支流水，避免“双人合并总支出”被重复计算`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认归档',
          onPress: async () => {
            try {
              const next = await settlementsApi.settle();
              setSettlement(next);
              bumpDataVersion();
              showToast('AA 平账已归档至历史记录！', 'success');
            } catch {
              // 拦截器已提示
            }
          },
        },
      ],
    );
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
      showToast('情侣空间信息已更新', 'success');
    } catch {
      // 保留草稿
    }
  };

  const partnerInitial = (coupleInfo?.partner?.nickname || 'TA')
    .trim()
    .slice(0, 1)
    .toUpperCase();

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
            onRefresh={() => loadAll(true)}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>
          情侣空间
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
                <View
                  style={[
                    styles.partnerBadge,
                    { backgroundColor: colors.partnerSoft },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 18,
                      fontWeight: '800',
                      color: colors.partnerAccent,
                    }}
                  >
                    {partnerInitial}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text
                    style={[styles.spaceTitle, { color: colors.textPrimary }]}
                  >
                    {coupleInfo.space.spaceName}
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.textSecondary,
                      marginTop: 3,
                    }}
                  >
                    已绑定：{coupleInfo.partner.nickname} (@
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
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.primary,
                      fontWeight: '600',
                    }}
                  >
                    纪念日：{coupleInfo.space.anniversaryDate || '点击设置'} ✏️
                  </Text>
                </Pressable>

                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <Pressable onPress={handleSyncHistoryBills}>
                    <Text
                      style={{
                        fontSize: 13,
                        color: colors.income,
                        fontWeight: '700',
                      }}
                    >
                      同步历史账单
                    </Text>
                  </Pressable>
                  <Pressable onPress={handleUnbind}>
                    <Text
                      style={{
                        fontSize: 13,
                        color: colors.expense,
                        fontWeight: '600',
                      }}
                    >
                      解绑
                    </Text>
                  </Pressable>
                </View>
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                💑 绑定伴侣（开启账单透明互看）
              </Text>
              <View
                style={[
                  styles.myCodeBox,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <View>
                  <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                    我的专属邀请码（发给对方输入）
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
                  <Text
                    style={{ color: '#FFF', fontSize: 13, fontWeight: '700' }}
                  >
                    展示二维码
                  </Text>
                </Pressable>
              </View>

              <TextInput
                value={partnerCodeInput}
                onChangeText={setPartnerCodeInput}
                autoCapitalize="characters"
                placeholder="输入对方的 6 位邀请码"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceMuted,
                    color: colors.textPrimary,
                  },
                ]}
              />

              <View style={styles.bindRow}>
                <Pressable
                  onPress={handleOpenScanner}
                  style={[
                    styles.scanBtn,
                    { flex: 1, backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Ionicons
                    name="qr-code-outline"
                    size={16}
                    color={colors.textPrimary}
                  />
                  <Text
                    style={{
                      fontSize: 14,
                      color: colors.textPrimary,
                      fontWeight: '700',
                    }}
                  >
                    相机扫码
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleScanFromAlbum}
                  style={[
                    styles.scanBtn,
                    { flex: 1, backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Ionicons
                    name="image-outline"
                    size={16}
                    color={colors.textPrimary}
                  />
                  <Text
                    style={{
                      fontSize: 14,
                      color: colors.textPrimary,
                      fontWeight: '700',
                    }}
                  >
                    相册识码
                  </Text>
                </Pressable>
              </View>

              {/* 绑定时同步历史账单范围选项 */}
              <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
                同步绑定前的历史非私密账单给对方
              </Text>
              <View style={styles.scopeRow}>
                {(
                  [
                    { key: 'ALL', label: '全部历史' },
                    { key: 'CURRENT_MONTH', label: '仅本月' },
                    { key: 'NONE', label: '不同步' },
                  ] as const
                ).map((opt) => {
                  const active = syncHistoryScope === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setSyncHistoryScope(opt.key)}
                      style={[
                        styles.scopeChip,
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
                          fontWeight: '700',
                          color: active ? colors.primary : colors.textSecondary,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.bindRow}>
                <Pressable
                  onPress={() => setDatePickerTarget('bind')}
                  style={[
                    styles.input,
                    styles.datePickField,
                    {
                      flex: 1,
                      marginBottom: 0,
                      backgroundColor: colors.surfaceMuted,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 14 }}>
                    📅 纪念日：{anniversaryInput}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => executeBind(partnerCodeInput)}
                  style={[
                    styles.bindSubmitBtn,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text
                    style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}
                  >
                    立即绑定
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>

        {/* 2. 情侣账单点赞与评论互动消息动态卡片 */}
        {coupleInfo?.isBound ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.headerBetween}>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Text
                  style={[
                    styles.cardTitle,
                    { color: colors.textPrimary, marginBottom: 0 },
                  ]}
                >
                  💌 账单互动动态
                </Text>
                {interactionFeed.unreadCount > 0 ? (
                  <View
                    style={{
                      backgroundColor: colors.expense,
                      borderRadius: 10,
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                    }}
                  >
                    <Text
                      style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}
                    >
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
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.primary,
                      fontWeight: '700',
                    }}
                  >
                    全部已读
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {interactionFeed.items.length === 0 ? (
              <Text
                style={{
                  fontSize: 13,
                  color: colors.textMuted,
                  paddingVertical: 10,
                }}
              >
                伴侣给你的账单发送表情或留言后，会在这里第一时间提醒你～
              </Text>
            ) : (
              <View style={{ gap: 8, marginTop: 8 }}>
                {interactionFeed.items.slice(0, 6).map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      navigation.navigate('TransactionDetail', {
                        transactionId: item.transactionId,
                      })
                    }
                    style={[
                      styles.feedItem,
                      {
                        backgroundColor: item.isRead
                          ? colors.surfaceMuted
                          : colors.primarySoft,
                      },
                    ]}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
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
                      <Text
                        style={{
                          fontSize: 12,
                          color: colors.primary,
                          fontWeight: '700',
                        }}
                      >
                        查看 ›
                      </Text>
                    </View>
                    <Text
                      style={{
                        fontSize: 12,
                        color: colors.textMuted,
                        marginTop: 4,
                      }}
                    >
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

        {/* 3. AA 垫付与一键平账中心（含待结算明细与平账历史记录） */}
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
              <Text style={{ fontSize: 13, color: colors.textMuted }}>
                待结算 {settlement.unsettledCount} 笔
              </Text>
            </View>

            <View
              style={[
                styles.aaSummaryBox,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={{ fontSize: 14, color: colors.textSecondary }}>
                {settlement.direction === 'PARTNER_OWES_ME'
                  ? `${settlement.fromUser?.nickname} 需向你结算`
                  : settlement.direction === 'I_OWE_PARTNER'
                    ? `你需向 ${settlement.toUser?.nickname} 结算`
                    : '当前双方共同垫付已两清 ✨'}
              </Text>
              <Text
                style={{
                  fontSize: 28,
                  fontWeight: '800',
                  color:
                    settlement.direction === 'PARTNER_OWES_ME'
                      ? colors.income
                      : settlement.direction === 'I_OWE_PARTNER'
                        ? colors.expense
                        : colors.textPrimary,
                  marginVertical: 6,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {formatMoney(settlement.netAmount)}
              </Text>
              <Text style={{ fontSize: 13, color: colors.textMuted }}>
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
                <Text
                  style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}
                >
                  ✅ 一键平账归档
                </Text>
              </Pressable>
            ) : null}

            {/* 待结算明细与平账历史折叠开关 */}
            {settlement.pendingBills.length > 0 ||
            settlement.history.length > 0 ? (
              <Pressable
                onPress={() => setShowAaDetails((v) => !v)}
                style={styles.expandToggle}
              >
                <Text
                  style={{
                    fontSize: 13,
                    color: colors.primary,
                    fontWeight: '700',
                  }}
                >
                  {showAaDetails
                    ? '收起明细与平账历史 ▲'
                    : `查看明细与平账历史（${settlement.pendingBills.length} 笔待结 · ${settlement.history.length} 次归档）▼`}
                </Text>
              </Pressable>
            ) : null}

            {showAaDetails ? (
              <View style={{ marginTop: 10, gap: 10 }}>
                {settlement.pendingBills.length > 0 ? (
                  <View>
                    <Text
                      style={[
                        styles.subSectionTitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      待结算共同账单
                    </Text>
                    {settlement.pendingBills.map((bill) => (
                      <Pressable
                        key={bill.id}
                        onPress={() =>
                          navigation.navigate('TransactionDetail', {
                            transactionId: bill.id,
                          })
                        }
                        style={[
                          styles.aaDetailRow,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '700',
                              color: colors.textPrimary,
                            }}
                            numberOfLines={1}
                          >
                            {bill.payerNickname} 垫付{' '}
                            {formatMoney(bill.effectiveAmount)}
                            {bill.note ? ` · ${bill.note}` : ''}
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              color: colors.textMuted,
                              marginTop: 2,
                            }}
                          >
                            对方应分摊 {formatMoney(bill.otherOwesAmount)} ·{' '}
                            {bill.occurredAt.slice(0, 10)}
                          </Text>
                        </View>
                        <Text
                          style={{
                            fontSize: 12,
                            color: colors.primary,
                            fontWeight: '700',
                          }}
                        >
                          详情 ›
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {settlement.history.length > 0 ? (
                  <View>
                    <Text
                      style={[
                        styles.subSectionTitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      近期平账归档历史
                    </Text>
                    {settlement.history.slice(0, 8).map((rec) => (
                      <View
                        key={rec.id}
                        style={[
                          styles.aaDetailRow,
                          { backgroundColor: colors.surfaceMuted },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '700',
                              color: colors.textPrimary,
                            }}
                          >
                            平账净额 {formatMoney(rec.netAmount)}（共{' '}
                            {rec.transactionCount} 笔）
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              color: colors.textMuted,
                              marginTop: 2,
                            }}
                          >
                            {new Date(rec.createdAt).toLocaleString()} · 共同总额{' '}
                            {formatMoney(rec.totalSharedAmount)}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* 我的邀请二维码弹窗 */}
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
                borderColor: colors.border,
                alignItems: 'center',
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              我的伴侣绑定二维码
            </Text>
            <View style={styles.qrFrame}>
              <QRCode
                value={coupleInfo?.qrPayload || coupleInfo?.myInviteCode || ''}
                size={180}
              />
            </View>
            <Text
              style={{
                fontSize: 14,
                color: colors.textSecondary,
                marginVertical: 10,
              }}
            >
              邀请码：{coupleInfo?.myInviteCode}（可截图发给对方相册识码）
            </Text>
            <Pressable
              onPress={() => setQrModalVisible(false)}
              style={[
                styles.fullPrimaryBtn,
                { backgroundColor: colors.primary, width: '100%' },
              ]}
            >
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}>
                关闭
              </Text>
            </Pressable>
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
            <View style={styles.modalHeaderRow}>
              <Text
                style={[
                  styles.modalTitle,
                  { color: colors.textPrimary, marginBottom: 0 },
                ]}
              >
                编辑情侣空间信息
              </Text>
              <Pressable
                onPress={() => setEditSpaceModalOpen(false)}
                style={styles.modalCloseIcon}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              空间名称
            </Text>
            <TextInput
              value={spaceNameDraft}
              onChangeText={setSpaceNameDraft}
              placeholder="例如：我们的小家"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>
              恋爱纪念日
            </Text>
            <Pressable
              onPress={() => setDatePickerTarget('edit')}
              style={[
                styles.input,
                styles.datePickField,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 14 }}>
                📅 {spaceDateDraft || '点击选择日期'}
              </Text>
            </Pressable>
            <View style={styles.modalBtns}>
              <Pressable
                onPress={() => setEditSpaceModalOpen(false)}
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
                onPress={handleSaveSpaceInfo}
                style={[styles.halfBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 14 }}>
                  保存
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 相机扫码绑定模态窗（底部同步支持从相册选二维码图） */}
      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => setScannerOpen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              setScannerOpen(false);
              const cleaned = parseInviteCodeFromQr(data);
              if (cleaned) {
                executeBind(cleaned);
              }
            }}
          />
          <View
            style={[
              styles.scannerFooterRow,
              { bottom: Math.max(insets.bottom, 20) + 12 },
            ]}
          >
            <Pressable
              onPress={handleScanFromAlbum}
              style={styles.scannerActionBtn}
            >
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}>
                🖼️ 相册选图
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setScannerOpen(false)}
              style={styles.scannerActionBtn}
            >
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}>
                取消扫码
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>

      {/* 纪念日日历选择器 */}
      <DatePickerModal
        visible={datePickerTarget !== null}
        value={datePickerTarget === 'edit' ? spaceDateDraft : anniversaryInput}
        title="选择恋爱纪念日"
        onSelect={(dateStr) => {
          if (datePickerTarget === 'edit') {
            setSpaceDateDraft(dateStr);
          } else {
            setAnniversaryInput(dateStr);
          }
        }}
        onClose={() => setDatePickerTarget(null)}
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
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 16,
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
    alignItems: 'center',
  },
  partnerBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spaceTitle: {
    fontSize: 17,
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
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.2)',
  },
  myCodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    marginBottom: 12,
  },
  qrTrigger: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  bindRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  scopeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  scopeChip: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    height: 44,
    borderRadius: 11,
    paddingHorizontal: 12,
    fontSize: 14,
    marginBottom: 10,
  },
  datePickField: {
    justifyContent: 'center',
  },
  scanBtn: {
    height: 44,
    flexDirection: 'row',
    gap: 6,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bindSubmitBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedItem: {
    padding: 12,
    borderRadius: 12,
  },
  aaSummaryBox: {
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  fullPrimaryBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandToggle: {
    marginTop: 12,
    alignItems: 'center',
    paddingVertical: 6,
  },
  subSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  aaDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 11,
    borderRadius: 11,
    marginBottom: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    paddingHorizontal: 20,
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
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
  },
  fieldHint: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  qrFrame: {
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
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
  scannerFooterRow: {
    position: 'absolute',
    left: 24,
    right: 24,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
  },
  scannerActionBtn: {
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
  },
});
