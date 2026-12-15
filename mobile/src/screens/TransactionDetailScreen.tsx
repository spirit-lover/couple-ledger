import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { transactionsApi } from '../api/services';
import { LoadingOverlay } from '../components/LoadingOverlay';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import { TransactionItem } from '../types/api';
import { formatMoney } from '../utils/calculator';
import {
  formatLocalDateStr,
  formatLocalDateTime,
  isBackdatedTransaction,
} from '../utils/date';

/**
 * 账单详情与关联退款页面：
 * 支持查看账单明细、一键公开惊喜私密账单、编辑/删除及发起关联退款冲抵
 */
export const TransactionDetailScreen: React.FC = () => {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const transactionId = String(route.params?.transactionId || '');

  const bumpDataVersion = useAuthStore((s) => s.bumpDataVersion);

  const [detail, setDetail] = useState<TransactionItem | null>(null);
  const [loading, setLoading] = useState(true);

  const [refundModalVisible, setRefundModalVisible] = useState(false);
  const [refundAmountStr, setRefundAmountStr] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [actionLoadingText, setActionLoadingText] = useState<string | null>(
    null,
  );

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const data = await transactionsApi.detail(transactionId);
      setDetail(data);
    } catch {
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  }, [transactionId, navigation]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  /**
   * 一键切换惊喜私密账单对伴侣的可见性
   */
  const handleTogglePrivacy = async () => {
    if (!detail) return;
    setActionLoadingText('正在更新隐私状态...');
    try {
      const updated = await transactionsApi.togglePrivacy(detail.id);
      setDetail(updated);
      bumpDataVersion();
      showToast(
        updated.isPrivate ? '已设为对伴侣隐藏' : '已向伴侣公开该笔惊喜账单 🎉',
        'success',
      );
    } catch {
      // 拦截器已提示
    } finally {
      setActionLoadingText(null);
    }
  };

  /**
   * 确认删除本人账单
   */
  const handleDelete = () => {
    if (!detail) return;
    Alert.alert('确认删除账单', '删除后该笔记录将无法恢复，是否继续？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确认删除',
        style: 'destructive',
        onPress: async () => {
          setActionLoadingText('正在删除账单...');
          try {
            await transactionsApi.remove(detail.id);
            bumpDataVersion();
            showToast('账单已删除', 'success');
            navigation.goBack();
          } catch {
            // 拦截器已提示
          } finally {
            setActionLoadingText(null);
          }
        },
      },
    ]);
  };

  /**
   * 提交关联退款流水，冲抵原支出分类统计
   */
  const handleSubmitRefund = async () => {
    if (!detail) return;
    if (!refundAmountStr.trim()) {
      showToast('请输入退款金额', 'error');
      return;
    }
    const num = Number(refundAmountStr);
    if (!Number.isFinite(num) || num <= 0) {
      showToast('请输入大于 0 的退款金额', 'error');
      return;
    }

    setSubmittingRefund(true);
    try {
      await transactionsApi.create({
        type: 'REFUND',
        amount: num,
        categoryId: detail.categoryId,
        relatedTransactionId: detail.id,
        ownership: detail.ownership,
        note: refundNote.trim() || `关联退款: ${detail.note || detail.category?.name || ''}`,
      });
      setRefundModalVisible(false);
      bumpDataVersion();
      showToast('退款入账成功，已自动冲抵支出', 'success');
      loadDetail();
    } catch {
      // 保留退款表单输入草稿
    } finally {
      setSubmittingRefund(false);
    }
  };

  if (loading || !detail) {
    return (
      <SafeAreaView
        style={[styles.center, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator color={colors.primary} size="large" />
      </SafeAreaView>
    );
  }

  const isBackdated = isBackdatedTransaction(
    detail.occurredAt,
    detail.createdAt,
  );
  const maxRefundable = Math.max(
    0,
    Number((detail.amount - (detail.refundedAmount || 0)).toFixed(2)),
  );

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <View
        style={[
          styles.navBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <Pressable onPress={() => navigation.goBack()}>
          <Text style={[styles.backText, { color: colors.textPrimary }]}>
            ← 返回
          </Text>
        </Pressable>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>
          账单详情
        </Text>
        <View style={{ width: 48 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
      >
        {/* 核心金额卡片 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.amountHeader}>
            <Text style={styles.bigEmoji}>
              {detail.type === 'REFUND'
                ? '↩️'
                : detail.category?.icon || '📝'}
            </Text>
            <Text style={[styles.catLabel, { color: colors.textSecondary }]}>
              {detail.category?.name ||
                (detail.type === 'REFUND' ? '关联退款' : '账单记录')}
            </Text>
            <Text
              style={[
                styles.bigAmount,
                {
                  color:
                    detail.type === 'EXPENSE'
                      ? colors.expense
                      : detail.type === 'INCOME' || detail.type === 'REFUND'
                        ? colors.income
                        : colors.textPrimary,
                },
              ]}
            >
              {detail.type === 'EXPENSE' ? '-' : '+'}
              {formatMoney(detail.amount)}
            </Text>
          </View>

          <View style={styles.metaRows}>
            <View style={styles.metaLine}>
              <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                记录人
              </Text>
              <Text
                style={[
                  styles.metaValue,
                  { color: colors.textPrimary, fontWeight: '700' },
                ]}
              >
                {detail.recorder.nickname} {detail.isMine ? '(我)' : '(伴侣)'}
              </Text>
            </View>
            <View style={styles.metaLine}>
              <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                消费归属
              </Text>
              <Text
                style={[
                  styles.metaValue,
                  { color: colors.textPrimary, fontWeight: '600' },
                ]}
              >
                {detail.ownership === 'SHARED'
                  ? detail.needAa
                    ? detail.payerShareAmount !== null
                      ? `共同消费 (付款人承担 ${formatMoney(detail.payerShareAmount)})`
                      : '情侣共同消费 (AA对半均摊)'
                    : '情侣共同消费 (不计AA)'
                  : '个人独立账单'}
              </Text>
            </View>
            <View style={styles.metaLine}>
              <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                {isBackdated ? '账单日期' : '发生时间'}
              </Text>
              <Text style={[styles.metaValue, { color: colors.textPrimary }]}>
                {isBackdated
                  ? formatLocalDateStr(detail.occurredAt)
                  : formatLocalDateTime(detail.occurredAt)}
              </Text>
            </View>
            {isBackdated && detail.createdAt ? (
              <View style={styles.metaLine}>
                <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                  记账时间
                </Text>
                <Text style={[styles.metaValue, { color: colors.textPrimary }]}>
                  {formatLocalDateTime(detail.createdAt)}
                </Text>
              </View>
            ) : null}
            {detail.note ? (
              <View style={styles.metaLine}>
                <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                  备注说明
                </Text>
                <Text
                  style={[
                    styles.metaValue,
                    {
                      color: colors.textPrimary,
                      flex: 1,
                      textAlign: 'right',
                      marginLeft: 16,
                    },
                  ]}
                >
                  {detail.note}
                </Text>
              </View>
            ) : null}
          </View>

          {/* 本人操作按钮栏：公开惊喜 / 关联退款 / 编辑 / 删除 */}
          {detail.isMine ? (
            <View style={styles.ownerActions}>
              {detail.isPrivate ? (
                <Pressable
                  onPress={handleTogglePrivacy}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: '#FEF3C7' },
                  ]}
                >
                  <Text style={{ color: '#B45309', fontWeight: '700', fontSize: 12 }}>
                    🎁 公开惊喜
                  </Text>
                </Pressable>
              ) : null}

              {detail.type === 'EXPENSE' && maxRefundable > 0 ? (
                <Pressable
                  onPress={() => {
                    setRefundAmountStr(String(maxRefundable));
                    setRefundNote('');
                    setRefundModalVisible(true);
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.incomeSoft },
                  ]}
                >
                  <Text style={{ color: colors.income, fontWeight: '700', fontSize: 12 }}>
                    ↩️ 关联退款
                  </Text>
                </Pressable>
              ) : null}

              {detail.type !== 'REFUND' && !detail.settlementId ? (
                <Pressable
                  onPress={() =>
                    navigation.navigate('RecordModal', {
                      editingTransaction: detail,
                    })
                  }
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    ✏️ 编辑
                  </Text>
                </Pressable>
              ) : null}

              {!detail.settlementId ? (
                <Pressable
                  onPress={handleDelete}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.expenseSoft },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.expense,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    🗑️ 删除
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* 关联退款弹窗 */}
      <Modal
        visible={refundModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRefundModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              发起关联退款（最多可退 {formatMoney(maxRefundable)}）
            </Text>
            <TextInput
              value={refundAmountStr}
              onChangeText={setRefundAmountStr}
              keyboardType="decimal-pad"
              placeholder="退款金额"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <TextInput
              value={refundNote}
              onChangeText={setRefundNote}
              placeholder="退款说明（选填）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <View style={styles.modalBtns}>
              <Pressable
                onPress={() => setRefundModalVisible(false)}
                disabled={submittingRefund}
                style={[
                  styles.modalAction,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>
                  取消
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSubmitRefund}
                disabled={submittingRefund}
                style={[
                  styles.modalAction,
                  {
                    backgroundColor: colors.income,
                    opacity: submittingRefund ? 0.78 : 1,
                  },
                ]}
              >
                {submittingRefund ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFF', fontWeight: '700' }}>
                    确认退款
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <LoadingOverlay
        visible={Boolean(actionLoadingText)}
        text={actionLoadingText || undefined}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backText: { fontSize: 15, fontWeight: '600' },
  navTitle: { fontSize: 16, fontWeight: '700' },
  body: { padding: 16 },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  amountHeader: {
    alignItems: 'center',
    paddingBottom: 14,
    marginBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.25)',
  },
  bigEmoji: { fontSize: 36, marginBottom: 4 },
  catLabel: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
  bigAmount: { fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  metaRows: { gap: 12 },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontSize: 14,
  },
  metaValue: {
    fontSize: 14,
  },
  recorderInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ownerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  modalInput: {
    height: 42,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
    fontSize: 14,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalAction: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  previewFullImage: {
    width: '100%',
    height: '78%',
  },
  previewCloseHint: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 13,
    marginTop: 14,
  },
});
