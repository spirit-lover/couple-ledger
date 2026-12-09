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
import { UserAvatar } from '../components/UserAvatar';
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
 * 情侣空间中心页：
 * 聚焦情侣一对一绑定与纪念日、伴侣账单互动动态及共同消费 AA 平账结算三大核心模块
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

  const [loading, setLoading] = useState(false);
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
  const [datePickerTarget, setDatePickerTarget] = useState<
    'bind' | 'edit' | null
  >(null);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [editSpaceModalOpen, setEditSpaceModalOpen] = useState(false);
  const [spaceNameDraft, setSpaceNameDraft] = useState('');
  const [spaceDateDraft, setSpaceDateDraft] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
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
            refreshing={loading}
            onRefresh={loadAll}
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
                <UserAvatar
                  avatarUrl={coupleInfo.partner.avatarUrl}
                  nickname={coupleInfo.partner.nickname}
                  size={46}
                  tone="partner"
                />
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
                <Pressable onPress={handleUnbind}>
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.expense,
                      fontWeight: '600',
                    }}
                  >
                    解除绑定
                  </Text>
                </Pressable>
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
                  <Text
                    style={{
                      fontSize: 14,
                      color: colors.textPrimary,
                      fontWeight: '700',
                    }}
                  >
                    📷 扫码
                  </Text>
                </Pressable>
              </View>

              <View style={styles.bindRow}>
                <Pressable
                  onPress={() => setDatePickerTarget('bind')}
                  style={[
                    styles.input,
                    styles.datePickField,
                    { flex: 1, backgroundColor: colors.surfaceMuted },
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

        {/* 3. AA 垫付与一键平账中心 */}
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
              邀请码：{coupleInfo?.myInviteCode}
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
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
              编辑情侣空间信息
            </Text>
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

      {/* 相机扫码绑定模态窗 */}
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
              const cleaned = data.replace(/^couple-ledger:\/\/bind\//i, '').trim();
              if (cleaned) {
                executeBind(cleaned);
              }
            }}
          />
          <Pressable
            onPress={() => setScannerOpen(false)}
            style={[
              styles.scannerCloseBtn,
              { bottom: Math.max(insets.bottom, 20) + 12 },
            ]}
          >
            <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 15 }}>
              取消扫码
            </Text>
          </Pressable>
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
    paddingHorizontal: 14,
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
  scannerCloseBtn: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
});
