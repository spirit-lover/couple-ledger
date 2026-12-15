import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { analytics } from '../analytics';
import { authApi } from '../api/services';
import { useAuthStore } from '../store/useAuthStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';

/**
 * 登录与注册一体化页面
 */
export const AuthScreen: React.FC = () => {
  const colors = useAppTheme();
  const setSession = useAuthStore((s) => s.setSession);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [loading, setLoading] = useState(false);

  /**
   * 仅执行必填项非空校验，账号长度与唯一性交由后端统一校验提示，失败保留表单草稿
   */
  const handleSubmit = async () => {
    if (!username.trim()) {
      showToast('请输入登录账号', 'error');
      return;
    }
    if (!password.trim()) {
      showToast('请输入登录密码', 'error');
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await authApi.login({ username, password })
          : await authApi.register({
              username,
              password,
              nickname: nickname.trim() ? nickname : undefined,
            });

      await setSession(res);
      analytics.track(
        mode === 'login' ? 'auth_login_success' : 'auth_register_success',
      );
      showToast(
        mode === 'login' ? '欢迎回来！' : '注册成功，已初始化默认收支分类',
        'success',
      );
    } catch {
      analytics.track('auth_login_fail', { mode });
      // 请求拦截器已完成单次错误提示，此处保留输入草稿不清空
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandBox}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logoImage}
              resizeMode="cover"
            />
            <Text style={[styles.appName, { color: colors.textPrimary }]}>
              简记
            </Text>
            <Text style={[styles.tagline, { color: colors.textMuted }]}>
              轻快记录日常收支 · 亦可与 TA 透明共享
            </Text>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.switchBar,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Pressable
                onPress={() => setMode('login')}
                style={[
                  styles.switchItem,
                  mode === 'login'
                    ? { backgroundColor: colors.primary }
                    : null,
                ]}
              >
                <Text
                  style={[
                    styles.switchText,
                    {
                      color:
                        mode === 'login' ? '#FFFFFF' : colors.textSecondary,
                    },
                  ]}
                >
                  账号登录
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setMode('register')}
                style={[
                  styles.switchItem,
                  mode === 'register'
                    ? { backgroundColor: colors.primary }
                    : null,
                ]}
              >
                <Text
                  style={[
                    styles.switchText,
                    {
                      color:
                        mode === 'register' ? '#FFFFFF' : colors.textSecondary,
                    },
                  ]}
                >
                  注册新账号
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              登录账号
            </Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              placeholder="请输入账号（3~32位字母或数字）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  borderColor: colors.border,
                },
              ]}
            />

            {mode === 'register' ? (
              <>
                <Text
                  style={[styles.fieldLabel, { color: colors.textSecondary }]}
                >
                  伴侣可见昵称（选填）
                </Text>
                <TextInput
                  value={nickname}
                  onChangeText={setNickname}
                  placeholder="例如：阿泽 / 小桃"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceMuted,
                      color: colors.textPrimary,
                      borderColor: colors.border,
                    },
                  ]}
                />
              </>
            ) : null}

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              登录密码
            </Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="请输入登录密码（至少 6 位）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceMuted,
                  color: colors.textPrimary,
                  borderColor: colors.border,
                },
              ]}
            />

            <Pressable
              onPress={handleSubmit}
              disabled={loading}
              style={({ pressed }) => [
                styles.submitBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: loading || pressed ? 0.8 : 1,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>
                  {mode === 'login' ? '立即登录' : '注册并开启账本'}
                </Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 22,
    paddingBottom: 36,
    flexGrow: 1,
    justifyContent: 'center',
  },
  brandBox: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoImage: {
    width: 76,
    height: 76,
    borderRadius: 20,
    marginBottom: 12,
  },
  appName: {
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 6,
  },
  tagline: {
    fontSize: 14,
  },
  card: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  switchBar: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    marginBottom: 18,
  },
  switchItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  switchText: {
    fontSize: 14,
    fontWeight: '700',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
    marginBottom: 14,
  },
  submitBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
