import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { analytics } from '../analytics';
import { AuthScreen } from '../screens/AuthScreen';
import { CoupleAssetsScreen } from '../screens/CoupleAssetsScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { RecordModalScreen } from '../screens/RecordModalScreen';
import { StatsScreen } from '../screens/StatsScreen';
import { TransactionDetailScreen } from '../screens/TransactionDetailScreen';
import { useAuthStore } from '../store/useAuthStore';
import { useAppTheme } from '../theme/theme';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

/**
 * 占位空组件：用于底部中央凸起的「+ 记一笔」按钮拦截跳转全屏记账页
 */
const DummyRecordScreen: React.FC = () => <View />;

/**
 * 底部主导航栏：动态适配全面屏底部安全区域，包含账单、统计、中央「+」记账入口、情侣空间及我的页面
 */
function MainTabs({ navigation }: any) {
  const colors = useAppTheme();
  const insets = useSafeAreaInsets();
  // 全面屏 iPhone/Android 底部预留安全区，避免 Tab 项贴近系统手势横条造成误触
  const bottomInset = Math.max(insets.bottom, 10);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          height: 58 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          title: '账单',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'receipt' : 'receipt-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="Stats"
        component={StatsScreen}
        options={{
          title: '统计',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'pie-chart' : 'pie-chart-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="QuickAddTrigger"
        component={DummyRecordScreen}
        options={{
          title: '记一笔',
          tabBarButton: () => (
            <View style={styles.centerBtnContainer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="记一笔"
                onPress={() => navigation.navigate('RecordModal')}
                style={({ pressed }) => [
                  styles.fabButton,
                  {
                    backgroundColor: colors.primary,
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Ionicons name="add" size={30} color="#FFFFFF" />
              </Pressable>
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="CoupleAssets"
        component={CoupleAssetsScreen}
        options={{
          title: '情侣空间',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'heart' : 'heart-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: '我的',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'person' : 'person-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

/**
 * 应用根路由守卫导航器：根据登录令牌状态自动分流至 AuthScreen 或主业务栈
 */
export const RootNavigator: React.FC = () => {
  const colors = useAppTheme();
  const accessToken = useAuthStore((s) => s.accessToken);
  const navigationRef = useNavigationContainerRef<Record<string, object | undefined>>();

  const handleTrackCurrentRoute = () => {
    const routeName = navigationRef.getCurrentRoute()?.name;
    if (routeName) {
      analytics.trackScreenChange(routeName);
    }
  };

  const navTheme = colors.isDark
    ? {
        ...DarkTheme,
        colors: {
          ...DarkTheme.colors,
          background: colors.background,
          card: colors.surface,
          border: colors.border,
          primary: colors.primary,
          text: colors.textPrimary,
        },
      }
    : {
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          background: colors.background,
          card: colors.surface,
          border: colors.border,
          primary: colors.primary,
          text: colors.textPrimary,
        },
      };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      onReady={handleTrackCurrentRoute}
      onStateChange={handleTrackCurrentRoute}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!accessToken ? (
          <Stack.Screen name="Auth" component={AuthScreen} />
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} />
            <Stack.Screen
              name="RecordModal"
              component={RecordModalScreen}
              options={{ presentation: 'fullScreenModal' }}
            />
            <Stack.Screen
              name="TransactionDetail"
              component={TransactionDetailScreen}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  centerBtnContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  fabButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    marginTop: -14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF6B4A',
    shadowOpacity: 0.34,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
