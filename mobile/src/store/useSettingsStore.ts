import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { ViewScope } from '../types/api';

export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEYS = {
  API_BASE_URL: 'cl_api_base_url',
  THEME_MODE: 'cl_theme_mode',
  REMINDER_ENABLED: 'cl_reminder_enabled',
  REMINDER_TIME: 'cl_reminder_time',
};

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  (Platform.OS === 'android'
    ? 'http://10.0.2.2:3100/api'
    : 'http://127.0.0.1:3100/api');

interface SettingsState {
  hydrated: boolean;
  apiBaseUrl: string;
  themeMode: ThemeMode;
  viewScope: ViewScope;
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  hydrateSettings: () => Promise<void>;
  setApiBaseUrl: (url: string) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setViewScope: (scope: ViewScope) => void;
  configureDailyReminder: (params: {
    enabled: boolean;
    hour: number;
    minute: number;
  }) => Promise<void>;
}

/**
 * 安全读取本地存储项（在 Web 调试环境降级为内存/localStorage 兼容，不抛异常）
 */
async function safeGetItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return typeof localStorage !== 'undefined'
        ? localStorage.getItem(key)
        : null;
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

/**
 * 安全写入本地存储项
 */
async function safeSetItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {
    // 忽略底层设备钥匙串偶发不可用异常
  }
}

/**
 * 全局偏好设置仓库：管理 API 服务器地址、深色模式、三视角状态与每日记账提醒
 */
export const useSettingsStore = create<SettingsState>((set) => ({
  hydrated: false,
  apiBaseUrl: DEFAULT_API_URL,
  themeMode: 'system',
  viewScope: 'all',
  reminderEnabled: false,
  reminderHour: 21,
  reminderMinute: 0,

  hydrateSettings: async () => {
    const [savedUrl, savedTheme, remEnabled, remTime] = await Promise.all([
      safeGetItem(STORAGE_KEYS.API_BASE_URL),
      safeGetItem(STORAGE_KEYS.THEME_MODE),
      safeGetItem(STORAGE_KEYS.REMINDER_ENABLED),
      safeGetItem(STORAGE_KEYS.REMINDER_TIME),
    ]);

    let hour = 21;
    let minute = 0;
    if (remTime && /^\d{1,2}:\d{1,2}$/.test(remTime)) {
      const [h, m] = remTime.split(':').map(Number);
      hour = h;
      minute = m;
    }

    set({
      hydrated: true,
      apiBaseUrl: savedUrl || DEFAULT_API_URL,
      themeMode: (savedTheme as ThemeMode) || 'system',
      reminderEnabled: remEnabled === 'true',
      reminderHour: hour,
      reminderMinute: minute,
    });
  },

  setApiBaseUrl: async (url: string) => {
    const cleaned = url.trim().replace(/\/+$/, '');
    await safeSetItem(STORAGE_KEYS.API_BASE_URL, cleaned);
    set({ apiBaseUrl: cleaned });
  },

  setThemeMode: async (mode: ThemeMode) => {
    await safeSetItem(STORAGE_KEYS.THEME_MODE, mode);
    set({ themeMode: mode });
  },

  setViewScope: (scope: ViewScope) => {
    set({ viewScope: scope });
  },

  configureDailyReminder: async ({ enabled, hour, minute }) => {
    if (Platform.OS !== 'web') {
      await Notifications.cancelAllScheduledNotificationsAsync();
      if (enabled) {
        const perm = await Notifications.requestPermissionsAsync();
        if (!perm.granted) {
          throw new Error('未获得系统通知权限，请在手机设置中开启通知');
        }
        await Notifications.scheduleNotificationAsync({
          content: {
            title: '拾光双记 · 记账提醒',
            body: '今天有哪些花销或收入？花 10 秒随手记一笔吧～',
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour,
            minute,
          },
        });
      }
    }

    await Promise.all([
      safeSetItem(STORAGE_KEYS.REMINDER_ENABLED, String(enabled)),
      safeSetItem(STORAGE_KEYS.REMINDER_TIME, `${hour}:${minute}`),
    ]);

    set({
      reminderEnabled: enabled,
      reminderHour: hour,
      reminderMinute: minute,
    });
  },
}));
