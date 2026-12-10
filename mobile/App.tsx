import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { appVersionApi } from './src/api/services';
import { ToastHost } from './src/components/ToastHost';
import { UpdateModal } from './src/components/UpdateModal';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAuthStore } from './src/store/useAuthStore';
import { useSettingsStore } from './src/store/useSettingsStore';
import { useAppTheme } from './src/theme/theme';
import { AppVersionCheckResponse } from './src/types/api';
import { APP_VERSION } from './src/utils/version';

/**
 * 应用内部宿主容器：负责启动时恢复会话与本地偏好设置
 */
function AppBootstrap() {
  const colors = useAppTheme();
  const authHydrated = useAuthStore((s) => s.hydrated);
  const hydrateAuth = useAuthStore((s) => s.hydrateAuth);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);
  const [updateInfo, setUpdateInfo] = useState<AppVersionCheckResponse | null>(
    null,
  );
  const [updateVisible, setUpdateVisible] = useState(false);

  useEffect(() => {
    hydrateSettings();
    hydrateAuth();
  }, [hydrateSettings, hydrateAuth]);

  // 水合完成后执行一次静默版本探测；网络异常时不弹错误提示以免打扰用户启动体验
  useEffect(() => {
    if (!authHydrated || !settingsHydrated) {
      return;
    }
    const platform =
      Platform.OS === 'ios'
        ? 'ios'
        : Platform.OS === 'web'
          ? 'web'
          : 'android';
    appVersionApi
      .check({
        platform,
        currentVersion: APP_VERSION,
        silentError: true,
      })
      .then((res) => {
        if (res?.hasUpdate) {
          setUpdateInfo(res);
          setUpdateVisible(true);
        }
      })
      .catch(() => {
        // 静默忽略启动更新探测异常
      });
  }, [authHydrated, settingsHydrated]);

  if (!authHydrated || !settingsHydrated) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={colors.isDark ? 'light' : 'dark'} />
      <RootNavigator />
      <ToastHost />
      <UpdateModal
        visible={updateVisible}
        info={updateInfo}
        onClose={() => setUpdateVisible(false)}
      />
    </View>
  );
}

/**
 * 拾光双记 React Native (Expo) 根组件入口
 */
export default function App() {
  return (
    <SafeAreaProvider>
      <AppBootstrap />
    </SafeAreaProvider>
  );
}
