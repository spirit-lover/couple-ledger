import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../theme/theme';
import {
  appendCalculatorKey,
  evaluateCalculatorExpression,
  formatMoney,
  hasPendingOperator,
} from '../utils/calculator';

interface CalculatorPadProps {
  expression: string;
  onChangeExpression: (next: string) => void;
  onSubmit: (finalAmount: number) => void;
  submitting?: boolean;
}

const ROWS = [
  ['7', '8', '9', 'BACKSPACE'],
  ['4', '5', '6', '+'],
  ['1', '2', '3', '-'],
  ['CLEAR', '0', '.', 'ACTION'],
];

/**
 * 极速记账数字运算键盘：支持连续加减表达式实时求值，含中间运算符时右下角变为 "="，否则为 "完成记账"
 */
export const CalculatorPad: React.FC<CalculatorPadProps> = ({
  expression,
  onChangeExpression,
  onSubmit,
  submitting = false,
}) => {
  const colors = useAppTheme();
  const isPendingMath = hasPendingOperator(expression);
  const previewValue = evaluateCalculatorExpression(expression);

  /**
   * 响应单个按键点击，区分求值键与最终提交动作
   */
  const handlePressKey = (key: string) => {
    if (submitting) return;
    if (key === 'ACTION') {
      if (isPendingMath) {
        onChangeExpression(appendCalculatorKey(expression, '='));
      } else {
        onSubmit(previewValue);
      }
      return;
    }
    onChangeExpression(appendCalculatorKey(expression, key));
  };

  return (
    <View
      style={[
        styles.wrapper,
        { backgroundColor: colors.surface, borderTopColor: colors.border },
      ]}
    >
      <View style={styles.displayBar}>
        <Text style={[styles.exprText, { color: colors.textMuted }]} numberOfLines={1}>
          {isPendingMath ? `${expression} =` : '金额'}
        </Text>
        <Text style={[styles.amountText, { color: colors.primary }]} numberOfLines={1}>
          {isPendingMath ? formatMoney(previewValue) : `¥${expression}`}
        </Text>
      </View>

      <View style={styles.grid}>
        {ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((key) => {
              const isAction = key === 'ACTION';
              let label = key;
              if (key === 'BACKSPACE') label = '⌫';
              if (key === 'CLEAR') label = '清零';
              if (isAction) label = isPendingMath ? '=' : '保存';

              return (
                <Pressable
                  key={key}
                  onPress={() => handlePressKey(key)}
                  style={({ pressed }) => [
                    styles.keyBtn,
                    {
                      backgroundColor: isAction
                        ? colors.primary
                        : colors.surfaceMuted,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  {isAction && submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text
                      style={[
                        styles.keyText,
                        {
                          color: isAction ? '#FFFFFF' : colors.textPrimary,
                          fontSize: key === 'CLEAR' || isAction ? 15 : 20,
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 14,
  },
  displayBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  exprText: {
    fontSize: 13,
    flex: 1,
    marginRight: 10,
  },
  amountText: {
    fontSize: 28,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  grid: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  keyBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontWeight: '700',
  },
});
