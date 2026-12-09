import { TextStyle } from 'react-native';

/**
 * 全应用统一排版阶梯（遵循移动端可读性规范：彻底消除 9–10px 过小文字，正文 15px、辅助说明 13px、徽标下限 11px）
 */
export const TYPOGRAPHY: Record<string, TextStyle> = {
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  body: {
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 21,
  },
  bodyBold: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
  },
  caption: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  captionBold: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 15,
  },
  amountHero: {
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  amountList: {
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
};

/**
 * 统一 4/8dp 间距阶梯
 */
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;
