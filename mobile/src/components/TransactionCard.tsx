import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { TransactionItem } from '../types/api';
import { formatMoney } from '../utils/calculator';

interface TransactionCardProps {
  item: TransactionItem;
  onPress: (item: TransactionItem) => void;
}

/**
 * 单笔账单流水行组件（React.memo 减少列表无效重绘）：
 * 直观呈现收支分类、记录人归属徽标、共同/AA/惊喜私密标签以及伴侣点赞评论动态
 */
export const TransactionCard: React.FC<TransactionCardProps> = React.memo(
  ({ item, onPress }) => {
    const colors = useAppTheme();

    const title =
      item.type === 'TRANSFER'
        ? `${item.account?.name || '账户'} → ${item.targetAccount?.name || '目标账户'}`
        : item.category?.name || (item.type === 'REFUND' ? '关联退款' : '未分类');

    const icon =
      item.type === 'TRANSFER'
        ? '🔄'
        : item.type === 'REFUND'
          ? '↩️'
          : item.category?.icon || '📝';

    const amountColor =
      item.type === 'EXPENSE'
        ? colors.expense
        : item.type === 'INCOME' || item.type === 'REFUND'
          ? colors.income
          : colors.textPrimary;

    const signPrefix =
      item.type === 'EXPENSE'
        ? '-'
        : item.type === 'INCOME' || item.type === 'REFUND'
          ? '+'
          : '';

    const dt = new Date(item.occurredAt);
    const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;

    return (
      <Pressable
        onPress={() => onPress(item)}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: item.isMine
                ? colors.primarySoft
                : colors.partnerSoft,
            },
          ]}
        >
          <Text style={styles.iconText}>{icon}</Text>
        </View>

        <View style={styles.middle}>
          <View style={styles.titleRow}>
            <Text
              style={[styles.title, { color: colors.textPrimary }]}
              numberOfLines={1}
            >
              {title}
            </Text>

            <View
              style={[
                styles.recorderBadge,
                {
                  backgroundColor: item.isMine
                    ? colors.primarySoft
                    : colors.partnerSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.recorderText,
                  {
                    color: item.isMine ? colors.primary : colors.partnerAccent,
                  },
                ]}
              >
                {item.isMine ? '我' : item.recorder.nickname}
              </Text>
            </View>

            {item.ownership === 'SHARED' ? (
              <View
                style={[
                  styles.tagBadge,
                  { backgroundColor: colors.incomeSoft },
                ]}
              >
                <Text style={[styles.tagText, { color: colors.income }]}>
                  {item.needAa ? '共同·AA' : '共同'}
                </Text>
              </View>
            ) : null}

            {item.isPrivate ? (
              <View style={[styles.tagBadge, { backgroundColor: '#FEF3C7' }]}>
                <Text style={[styles.tagText, { color: '#D97706' }]}>
                  🔒私密
                </Text>
              </View>
            ) : null}
          </View>

          <Text
            style={[styles.subtitle, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {timeStr} · {item.account?.name || '资金账户'}
            {item.note ? ` · ${item.note}` : ''}
          </Text>

          {item.reactions.length > 0 || item.commentCount > 0 ? (
            <View style={styles.interactionRow}>
              {item.reactions.length > 0 ? (
                <Text style={[styles.interactionText, { color: colors.textSecondary }]}>
                  {item.reactions.map((r) => r.emoji).join(' ')}
                </Text>
              ) : null}
              {item.commentCount > 0 ? (
                <Text style={[styles.interactionText, { color: colors.textMuted }]}>
                  💬 {item.commentCount}条留言
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.right}>
          <Text style={[styles.amount, { color: amountColor }]}>
            {signPrefix}
            {formatMoney(item.amount)}
          </Text>
          {item.refundedAmount > 0 ? (
            <Text style={[styles.refundHint, { color: colors.income }]}>
              已退 {formatMoney(item.refundedAmount)}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  iconText: {
    fontSize: 20,
  },
  middle: {
    flex: 1,
    marginRight: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  recorderBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  recorderText: {
    fontSize: 10,
    fontWeight: '700',
  },
  tagBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  tagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 3,
  },
  interactionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  interactionText: {
    fontSize: 11,
  },
  right: {
    alignItems: 'flex-end',
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  refundHint: {
    fontSize: 10,
    marginTop: 2,
    fontWeight: '600',
  },
});
