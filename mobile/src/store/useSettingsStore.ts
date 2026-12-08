import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { ViewScope } from '../types/api';

export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEYS = {
  API_BASE_URL: 'cl_api_base_url',
  THEME_MODE: 'cl_theme_mode',
  APP_LOCK_ENABLED: 'cl_app_lock_enabled',
  APP_LOCK_PIN: 'cl_app_lock_pin',
  BIOMETRIC_ENABLED: 'cl_biometric_enabled',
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
  appLockEnabled: boolean;
  pinCode: string;
  biometricEnabled: boolean;
  isLocked: boolean;
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  hydrateSettings: () => Promise<void>;
  setApiBaseUrl: (url: string) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setViewScope: (scope: ViewScope) => void;
  configureAppLock: (params: {
    enabled: boolean;
    pinCode?: string;
    biometricEnabled?: boolean;
  }) => Promise<void>;
  setLocked: (locked: boolean) => void;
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
 * 全局偏好与安全设置仓库：管理 API 服务器地址、深色模式、三视角状态、每日提醒及指纹/PIN 隐私锁
 */
export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  apiBaseUrl: DEFAULT_API_URL,
  themeMode: 'system',
  viewScope: 'all',
  appLockEnabled: false,
  pinCode: '',
  biometricEnabled: true,
  isLocked: false,
  reminderEnabled: false,
  reminderHour: 21,
  reminderMinute: 0,

  hydrateSettings: async () => {
    const [
      savedUrl,
      savedTheme,
      lockEnabled,
      savedPin,
      bioEnabled,
      remEnabled,
      remTime,
    ] = await Promise.all([
      safeGetItem(STORAGE_KEYS.API_BASE_URL),
      safeGetItem(STORAGE_KEYS.THEME_MODE),
      safeGetItem(STORAGE_KEYS.APP_LOCK_ENABLED),
      safeGetItem(STORAGE_KEYS.APP_LOCK_PIN),
      safeGetItem(STORAGE_KEYS.BIOMETRIC_ENABLED),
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

    const isLockOn = lockEnabled === 'true' && Boolean(savedPin);
    set({
      hydrated: true,
      apiBaseUrl: savedUrl || DEFAULT_API_URL,
      themeMode: (savedTheme as ThemeMode) || 'system',
      appLockEnabled: isLockOn,
      pinCode: savedPin || '',
      biometricEnabled: bioEnabled !== 'false',
      isLocked: isLockOn,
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

  configureAppLock: async ({ enabled, pinCode, biometricEnabled }) => {
    const nextPin = pinCode !== undefined ? pinCode : get().pinCode;
    const nextBio =
      biometricEnabled !== undefined
        ? biometricEnabled
        : get().biometricEnabled;
    await Promise.all([
      safeSetItem(STORAGE_KEYS.APP_LOCK_ENABLED, String(enabled)),
      safeSetItem(STORAGE_KEYS.APP_LOCK_PIN, nextPin),
      safeSetItem(STORAGE_KEYS.BIOMETRIC_ENABLED, String(nextBio)),
    ]);
    set({
      appLockEnabled: enabled,
      pinCode: nextPin,
      biometricEnabled: nextBio,
      isLocked: false,
    });
  },

  setLocked: (locked: boolean) => {
    if (!get().appLockEnabled) {
      set({ isLocked: false });
      return;
    }
    set({ isLocked: locked });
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
            title: '双人记账温馨提醒 ❤️',
            body: '今天和对象有哪些开销或小确幸？花 10 秒记一笔吧～',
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
