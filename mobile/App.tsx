import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppLockOverlay } from './src/components/AppLockOverlay';
import { ToastHost } from './src/components/ToastHost';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAuthStore } from './src/store/useAuthStore';
import { useSettingsStore } from './src/store/useSettingsStore';
import { useAppTheme } from './src/theme/theme';

/**
 * 应用内部宿主容器：负责启动时恢复会话与本地偏好，并在从后台恢复时触发隐私安全锁
 */
function AppBootstrap() {
  const colors = useAppTheme();
  const authHydrated = useAuthStore((s) => s.hydrated);
  const hydrateAuth = useAuthStore((s) => s.hydrateAuth);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const hydrateSettings = useSettingsStore((s) => s.hydrateSettings);
  const appLockEnabled = useSettingsStore((s) => s.appLockEnabled);
  const setLocked = useSettingsStore((s) => s.setLocked);

  const appStateRef = useRef<string>(AppState.currentState || 'active');

  useEffect(() => {
    hydrateSettings();
    hydrateAuth();
  }, [hydrateSettings, hydrateAuth]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        appStateRef.current === 'background' &&
        nextState === 'active' &&
        appLockEnabled
      ) {
        setLocked(true);
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [appLockEnabled, setLocked]);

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
      <AppLockOverlay />
      <ToastHost />
    </View>
  );
}

/**
 * 双人记账 React Native (Expo) 根组件入口
 */
export default function App() {
  return (
    <SafeAreaProvider>
      <AppBootstrap />
    </SafeAreaProvider>
  );
}
