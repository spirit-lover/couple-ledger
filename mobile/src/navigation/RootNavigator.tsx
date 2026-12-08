import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
 * 占位空组件：用于底部中央凸起的「+ 记一笔」按钮拦截跳转模态页
 */
const DummyRecordScreen: React.FC = () => <View />;

/**
 * 底部主导航栏：包含账单、统计、中央「+ 记一笔」快捷入口、情侣资产及我的页面
 */
function MainTabs({ navigation }: any) {
  const colors = useAppTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          title: '账单',
          tabBarIcon: () => <Text style={{ fontSize: 19 }}>📒</Text>,
        }}
      />
      <Tab.Screen
        name="Stats"
        component={StatsScreen}
        options={{
          title: '统计',
          tabBarIcon: () => <Text style={{ fontSize: 19 }}>📊</Text>,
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
                onPress={() => navigation.navigate('RecordModal')}
                style={({ pressed }) => [
                  styles.fabButton,
                  {
                    backgroundColor: colors.primary,
                    transform: [{ scale: pressed ? 0.93 : 1 }],
                  },
                ]}
              >
                <Text style={styles.fabPlus}>＋</Text>
              </Pressable>
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="CoupleAssets"
        component={CoupleAssetsScreen}
        options={{
          title: '情侣资产',
          tabBarIcon: () => <Text style={{ fontSize: 19 }}>💑</Text>,
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: '我的',
          tabBarIcon: () => <Text style={{ fontSize: 19 }}>⚙️</Text>,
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
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!accessToken ? (
          <Stack.Screen name="Auth" component={AuthScreen} />
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} />
            <Stack.Screen
              name="RecordModal"
              component={RecordModalScreen}
              options={{ presentation: 'modal' }}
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
    justifyContent: 'center',
  },
  fabButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    marginTop: -18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF6B4A',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabPlus: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 31,
  },
});
