import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/theme';
import {
  appendCalculatorKey,
  evaluateCalculatorExpression,
  hasPendingOperator,
} from '../utils/calculator';

interface CalculatorPadProps {
  expression: string;
  onChangeExpression: (next: string) => void;
  onSubmit: (finalAmount: number) => void;
  accentColor?: string;
  submitting?: boolean;
}

const ROWS = [
  ['7', '8', '9', 'BACKSPACE'],
  ['4', '5', '6', '+'],
  ['1', '2', '3', '-'],
  ['CLEAR', '0', '.', 'ACTION'],
];

/**
 * 极速记账数字运算键盘：支持连续加减表达式实时求值，含中间运算符时确认键变为 "="，否则为 "保存"；底部完整适配全面屏安全区
 */
export const CalculatorPad: React.FC<CalculatorPadProps> = ({
  expression,
  onChangeExpression,
  onSubmit,
  accentColor,
  submitting = false,
}) => {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  const actionBg = accentColor || colors.primary;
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
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      <View style={styles.grid}>
        {ROWS.map((row, rowIndex) => (
          <View key={rowIndex} style={styles.row}>
            {row.map((key) => {
              const isAction = key === 'ACTION';
              const isOp = key === '+' || key === '-' || key === 'BACKSPACE';

              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={
                    key === 'BACKSPACE'
                      ? '退格'
                      : key === 'CLEAR'
                        ? '清零'
                        : isAction
                          ? isPendingMath
                            ? '等于'
                            : '保存账单'
                          : key
                  }
                  onPress={() => handlePressKey(key)}
                  style={({ pressed }) => [
                    styles.keyBtn,
                    {
                      backgroundColor: isAction
                        ? actionBg
                        : isOp
                          ? colors.background
                          : colors.surfaceMuted,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  {isAction && submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : key === 'BACKSPACE' ? (
                    <Ionicons
                      name="backspace-outline"
                      size={22}
                      color={colors.textPrimary}
                    />
                  ) : (
                    <Text
                      style={[
                        styles.keyText,
                        {
                          color: isAction ? '#FFFFFF' : colors.textPrimary,
                          fontSize:
                            key === 'CLEAR' ? 15 : isAction ? 17 : 21,
                        },
                      ]}
                    >
                      {key === 'CLEAR'
                        ? '清零'
                        : isAction
                          ? isPendingMath
                            ? '='
                            : '保存'
                          : key}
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
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontWeight: '700',
  },
});
