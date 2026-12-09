import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from './src/components/ToastHost';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAuthStore } from './src/store/useAuthStore';
import { useSettingsStore } from './src/store/useSettingsStore';
import { useAppTheme } from './src/theme/theme';

/**
 * 应用内部宿主容器：负责启动时恢复会话与本地偏好设置
 */
function AppBootstrap() {
  const colors = useAppTheme();
  const authHydrated = useAuthStore((s) => s.hydrated);
  const hydrateAuth = useAuthStore((s) => s.hydrateAuth);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);

  useEffect(() => {
    hydrateSettings();
    hydrateAuth();
  }, [hydrateSettings, hydrateAuth]);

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
