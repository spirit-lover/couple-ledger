import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveUploadUrl } from '../api/client';
import { transactionsApi } from '../api/services';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import { TransactionItem } from '../types/api';
import { formatMoney } from '../utils/calculator';

const EMOJI_OPTIONS = ['❤️', '👍', '😂', '🎉', '🥺', '🧋'];

/**
 * 账单详情、情侣互动留言与关联退款页面：
 * 支持查看小票照片、发送表情点赞、评论讨论、一键公开惊喜私密账单及发起关联退款冲抵
 */
export const TransactionDetailScreen: React.FC = () => {
  const colors = useAppTheme();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const transactionId = String(route.params?.transactionId || '');

  const currentUserId = useAuthStore((s) => s.user?.id);
  const bumpDataVersion = useAuthStore((s) => s.bumpDataVersion);

  const [detail, setDetail] = useState<TransactionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);

  const [refundModalVisible, setRefundModalVisible] = useState(false);
  const [refundAmountStr, setRefundAmountStr] = useState('');
  const [refundNote, setRefundNote] = useState('');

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
   * 切换或取消表情反应
   */
  const handleToggleEmoji = async (emoji: string) => {
    if (!detail) return;
    try {
      const updated = await transactionsApi.toggleReaction(detail.id, emoji);
      setDetail(updated);
      bumpDataVersion();
    } catch {
      // 拦截器已提示
    }
  };

  /**
   * 发送评论留言，成功后清空输入框，失败保留草稿（并发防重由公共请求层拦截）
   */
  const handleSendComment = async () => {
    if (!detail) return;
    if (!commentText.trim()) {
      showToast('请输入留言内容', 'error');
      return;
    }
    try {
      const updated = await transactionsApi.addComment(detail.id, commentText);
      setDetail(updated);
      setCommentText('');
      bumpDataVersion();
    } catch {
      // 保留未发出的评论草稿
    }
  };

  /**
   * 一键切换惊喜私密账单对伴侣的可见性
   */
  const handleTogglePrivacy = async () => {
    if (!detail) return;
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
    }
  };

  /**
   * 确认删除本人账单（资金账户余额自动回滚）
   */
  const handleDelete = () => {
    if (!detail) return;
    Alert.alert('确认删除账单', '删除后将自动回滚对应资金账户余额，是否继续？', [
      { text: '取消', style: 'cancel' },
      {
        text: '确认删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await transactionsApi.remove(detail.id);
            bumpDataVersion();
            showToast('账单已删除并回滚账户余额', 'success');
            navigation.goBack();
          } catch {
            // 拦截器已提示
          }
        },
      },
    ]);
  };

  /**
   * 提交关联退款流水，冲抵原支出分类统计并退回资金账户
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

    try {
      await transactionsApi.create({
        type: 'REFUND',
        amount: num,
        categoryId: detail.categoryId,
        accountId: detail.accountId,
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

      <ScrollView contentContainerStyle={styles.body}>
        {/* 核心金额卡片 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.amountHeader}>
            <Text style={styles.bigEmoji}>
              {detail.type === 'TRANSFER'
                ? '🔄'
                : detail.type === 'REFUND'
                  ? '↩️'
                  : detail.category?.icon || '📝'}
            </Text>
            <Text style={[styles.catLabel, { color: colors.textSecondary }]}>
              {detail.type === 'TRANSFER'
                ? '账户互转'
                : detail.category?.name || '账单记录'}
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
              <Text style={{ color: colors.textMuted }}>记录人</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {detail.recorder.nickname} {detail.isMine ? '(我)' : '(伴侣)'}
              </Text>
            </View>
            <View style={styles.metaLine}>
              <Text style={{ color: colors.textMuted }}>资金账户</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                {detail.type === 'TRANSFER'
                  ? `${detail.account?.name} → ${detail.targetAccount?.name}`
                  : detail.account?.name || '-'}
              </Text>
            </View>
            <View style={styles.metaLine}>
              <Text style={{ color: colors.textMuted }}>消费归属</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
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
              <Text style={{ color: colors.textMuted }}>发生时间</Text>
              <Text style={{ color: colors.textPrimary }}>
                {new Date(detail.occurredAt).toLocaleString()}
              </Text>
            </View>
            {detail.note ? (
              <View style={styles.metaLine}>
                <Text style={{ color: colors.textMuted }}>备注说明</Text>
                <Text
                  style={{
                    color: colors.textPrimary,
                    flex: 1,
                    textAlign: 'right',
                    marginLeft: 16,
                  }}
                >
                  {detail.note}
                </Text>
              </View>
            ) : null}
          </View>

          {/* 凭证小票图片展示（点击可查看全屏高清大图） */}
          {detail.images && detail.images.length > 0 ? (
            <View style={styles.imagesBox}>
              {detail.images.map((img, i) => {
                const fullUri = resolveUploadUrl(img);
                return (
                  <Pressable
                    key={`${img}_${i}`}
                    onPress={() => setPreviewImageUri(fullUri)}
                  >
                    <Image
                      source={{ uri: fullUri }}
                      style={styles.receiptImage}
                      resizeMode="cover"
                    />
                  </Pressable>
                );
              })}
            </View>
          ) : null}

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

        {/* 情侣表情点赞与评论留言互动区 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            💬 情侣账单互动
          </Text>

          <View style={styles.emojiBar}>
            {EMOJI_OPTIONS.map((em) => {
              const myClicked = detail.reactions.some(
                (r) => r.userId === currentUserId && r.emoji === em,
              );
              return (
                <Pressable
                  key={em}
                  onPress={() => handleToggleEmoji(em)}
                  style={[
                    styles.emojiBtn,
                    {
                      backgroundColor: myClicked
                        ? colors.primarySoft
                        : colors.surfaceMuted,
                      borderColor: myClicked ? colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 18 }}>{em}</Text>
                </Pressable>
              );
            })}
          </View>

          {detail.comments && detail.comments.length > 0 ? (
            <View style={styles.commentList}>
              {detail.comments.map((cm) => (
                <View
                  key={cm.id}
                  style={[
                    styles.commentItem,
                    { backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <View style={styles.commentHead}>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: cm.isMine
                          ? colors.primary
                          : colors.partnerAccent,
                      }}
                    >
                      {cm.nickname}
                    </Text>
                    {cm.isMine ? (
                      <Pressable
                        onPress={async () => {
                          try {
                            const next = await transactionsApi.removeComment(
                              cm.id,
                            );
                            setDetail(next);
                            bumpDataVersion();
                          } catch {
                            // 拦截器已提示
                          }
                        }}
                      >
                        <Text style={{ fontSize: 11, color: colors.textMuted }}>
                          删除
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <Text style={{ color: colors.textPrimary, fontSize: 13 }}>
                    {cm.content}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 10 }}>
              还没有留言，给 TA 的这笔账单留句悄悄话吧～
            </Text>
          )}

          <View style={styles.commentInputRow}>
            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              placeholder="写下你的互动留言..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.commentInput,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Pressable
              onPress={handleSendComment}
              style={[styles.sendBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 13 }}>
                发送
              </Text>
            </Pressable>
          </View>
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
                style={[
                  styles.modalAction,
                  { backgroundColor: colors.income },
                ]}
              >
                <Text style={{ color: '#FFF', fontWeight: '700' }}>
                  确认退款
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 小票凭证大图全屏预览弹窗 */}
      <Modal
        visible={Boolean(previewImageUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUri(null)}
      >
        <Pressable
          onPress={() => setPreviewImageUri(null)}
          style={styles.previewBackdrop}
        >
          {previewImageUri ? (
            <Image
              source={{ uri: previewImageUri }}
              style={styles.previewFullImage}
              resizeMode="contain"
            />
          ) : null}
          <Text style={styles.previewCloseHint}>点击任意处关闭小票大图</Text>
        </Pressable>
      </Modal>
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
  metaRows: { gap: 10 },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  imagesBox: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  receiptImage: {
    width: 92,
    height: 92,
    borderRadius: 12,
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
  emojiBar: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  emojiBtn: {
    width: 42,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  commentList: {
    gap: 8,
    marginBottom: 12,
  },
  commentItem: {
    padding: 10,
    borderRadius: 10,
  },
  commentHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  commentInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  commentInput: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  sendBtn: {
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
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
