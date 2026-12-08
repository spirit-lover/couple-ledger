import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { UserProfile } from '../types/api';

const TOKEN_KEYS = {
  ACCESS: 'cl_access_token',
  REFRESH: 'cl_refresh_token',
  USER_CACHE: 'cl_user_cache',
};

async function readSecure(key: string): Promise<string | null> {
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

async function writeSecure(key: string, value: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      return;
    }
    if (value === null) {
      await SecureStore.deleteItemAsync(key);
    } else {
      await SecureStore.setItemAsync(key, value);
    }
  } catch {
    // 忽略安全存储清理异常
  }
}

interface AuthState {
  hydrated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  user: UserProfile | null;
  dataVersion: number;
  hydrateAuth: () => Promise<void>;
  setSession: (params: {
    accessToken: string;
    refreshToken: string;
    user: UserProfile;
  }) => Promise<void>;
  setTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  setUser: (user: UserProfile) => Promise<void>;
  bumpDataVersion: () => void;
  clearSession: () => Promise<void>;
}

/**
 * 登录凭证与用户上下文仓库：统一管理 JWT 双令牌持久化、用户信息同步及跨页账单刷新信号
 */
export const useAuthStore = create<AuthState>((set) => ({
  hydrated: false,
  accessToken: null,
  refreshToken: null,
  user: null,
  dataVersion: 0,

  hydrateAuth: async () => {
    const [access, refresh, rawUser] = await Promise.all([
      readSecure(TOKEN_KEYS.ACCESS),
      readSecure(TOKEN_KEYS.REFRESH),
      readSecure(TOKEN_KEYS.USER_CACHE),
    ]);
    let parsedUser: UserProfile | null = null;
    if (rawUser) {
      try {
        parsedUser = JSON.parse(rawUser) as UserProfile;
      } catch {
        parsedUser = null;
      }
    }
    set({
      hydrated: true,
      accessToken: access,
      refreshToken: refresh,
      user: parsedUser,
    });
  },

  setSession: async ({ accessToken, refreshToken, user }) => {
    await Promise.all([
      writeSecure(TOKEN_KEYS.ACCESS, accessToken),
      writeSecure(TOKEN_KEYS.REFRESH, refreshToken),
      writeSecure(TOKEN_KEYS.USER_CACHE, JSON.stringify(user)),
    ]);
    set({ accessToken, refreshToken, user });
  },

  setTokens: async (accessToken, refreshToken) => {
    await Promise.all([
      writeSecure(TOKEN_KEYS.ACCESS, accessToken),
      writeSecure(TOKEN_KEYS.REFRESH, refreshToken),
    ]);
    set({ accessToken, refreshToken });
  },

  setUser: async (user) => {
    await writeSecure(TOKEN_KEYS.USER_CACHE, JSON.stringify(user));
    set({ user });
  },

  bumpDataVersion: () => {
    set((s) => ({ dataVersion: s.dataVersion + 1 }));
  },

  clearSession: async () => {
    await Promise.all([
      writeSecure(TOKEN_KEYS.ACCESS, null),
      writeSecure(TOKEN_KEYS.REFRESH, null),
      writeSecure(TOKEN_KEYS.USER_CACHE, null),
    ]);
    set({ accessToken: null, refreshToken: null, user: null });
  },
}));
