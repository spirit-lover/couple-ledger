import { useColorScheme } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';

export interface AppColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  primary: string;
  primarySoft: string;
  partnerAccent: string;
  partnerSoft: string;
  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  warning: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  tabBar: string;
}

export const LIGHT_COLORS: AppColors = {
  isDark: false,
  background: '#F8F6F4',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F2EFEA',
  primary: '#FF6B4A',
  primarySoft: '#FFF0EC',
  partnerAccent: '#3B82F6',
  partnerSoft: '#EFF6FF',
  income: '#10B981',
  incomeSoft: '#ECFDF5',
  expense: '#F43F5E',
  expenseSoft: '#FFF1F2',
  warning: '#F59E0B',
  textPrimary: '#1E293B',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  border: '#E8E4DF',
  tabBar: '#FFFFFF',
};

export const DARK_COLORS: AppColors = {
  isDark: true,
  background: '#0F141C',
  surface: '#18202C',
  surfaceElevated: '#212B3B',
  surfaceMuted: '#253042',
  primary: '#FF7D5F',
  primarySoft: '#3A2322',
  partnerAccent: '#60A5FA',
  partnerSoft: '#1E2F4D',
  income: '#34D399',
  incomeSoft: '#13322B',
  expense: '#FB7185',
  expenseSoft: '#391D28',
  warning: '#FBBF24',
  textPrimary: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#64748B',
  border: '#2B374B',
  tabBar: '#151C27',
};

/**
 * 根据用户主题偏好（跟随系统 / 浅色 / 深色）返回实时语义化配色方案
 */
export function useAppTheme(): AppColors {
  const systemScheme = useColorScheme();
  const themeMode = useSettingsStore((s) => s.themeMode);

  if (themeMode === 'dark') {
    return DARK_COLORS;
  }
  if (themeMode === 'light') {
    return LIGHT_COLORS;
  }
  return systemScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;
}
