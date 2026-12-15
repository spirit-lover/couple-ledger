import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { generateUniqueId } from './id';
import { AnalyticsEventPayload, AnalyticsStorage } from './types';

const ANONYMOUS_ID_KEY = 'cl_analytics_anonymous_id';
const WEB_QUEUE_STORAGE_KEY = 'cl_analytics_offline_queue';
const NATIVE_QUEUE_FILENAME = 'cl_analytics_queue.json';
const MAX_STORED_EVENTS = 500;

async function readSecureItem(key: string): Promise<string | null> {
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

async function writeSecureItem(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {
    // 忽略底层存储不可用异常
  }
}

/**
 * 本地离线存储实现：
 * - anonymousId 持久化在 SecureStore（Web 端 localStorage）
 * - 未上报事件队列持久化在 expo-file-system 文档目录（Web 端 localStorage），杀进程/断网重启后可自动补发
 */
export class DefaultAnalyticsStorage implements AnalyticsStorage {
  async getOrCreateAnonymousId(): Promise<string> {
    const existing = await readSecureItem(ANONYMOUS_ID_KEY);
    if (existing && existing.length >= 4) {
      return existing;
    }
    const created = generateUniqueId('anon');
    await writeSecureItem(ANONYMOUS_ID_KEY, created);
    return created;
  }

  async loadQueue(): Promise<AnalyticsEventPayload[]> {
    try {
      if (Platform.OS === 'web') {
        if (typeof localStorage === 'undefined') return [];
        const raw = localStorage.getItem(WEB_QUEUE_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? (parsed.slice(-MAX_STORED_EVENTS) as AnalyticsEventPayload[])
          : [];
      }

      const file = new File(Paths.document, NATIVE_QUEUE_FILENAME);
      if (!file.exists) {
        return [];
      }
      const raw = await file.text();
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed.slice(-MAX_STORED_EVENTS) as AnalyticsEventPayload[])
        : [];
    } catch {
      return [];
    }
  }

  async saveQueue(events: AnalyticsEventPayload[]): Promise<void> {
    const trimmed = events.slice(-MAX_STORED_EVENTS);
    const serialized = JSON.stringify(trimmed);
    try {
      if (Platform.OS === 'web') {
        if (typeof localStorage !== 'undefined') {
          if (trimmed.length === 0) {
            localStorage.removeItem(WEB_QUEUE_STORAGE_KEY);
          } else {
            localStorage.setItem(WEB_QUEUE_STORAGE_KEY, serialized);
          }
        }
        return;
      }

      const file = new File(Paths.document, NATIVE_QUEUE_FILENAME);
      if (trimmed.length === 0) {
        if (file.exists) {
          file.delete();
        }
        return;
      }
      file.create({ overwrite: true });
      await file.write(serialized);
    } catch {
      // 埋点存储异常静默降级，绝不影响主业务
    }
  }
}
