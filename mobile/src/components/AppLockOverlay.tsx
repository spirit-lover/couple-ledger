import * as LocalAuthentication from 'expo-local-authentication';
import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';

const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'BIO', '0', 'DEL'];

/**
 * 隐私安全锁全屏遮罩（支持指纹 / FaceID 生物识别 + 4位数字密码兜底解锁）
 */
export const AppLockOverlay: React.FC = () => {
  const colors = useAppTheme();
  const { isLocked, appLockEnabled, pinCode, biometricEnabled, setLocked } =
    useSettingsStore();
  const [inputPin, setInputPin] = useState('');

  /**
   * 调用系统指纹或面容 ID 验证身份
   */
  const triggerBiometricAuth = async () => {
    if (!biometricEnabled || Platform.OS === 'web') {
      return;
    }
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: '验证指纹或面容以解锁双人记账',
        fallbackLabel: '输入密码',
      });
      if (res.success) {
        setInputPin('');
        setLocked(false);
      }
    } catch {
      // 忽略取消或硬件繁忙，用户可继续用 4 位数字密码解锁
    }
  };

  useEffect(() => {
    if (isLocked && appLockEnabled) {
      setInputPin('');
      triggerBiometricAuth();
    }
  }, [isLocked, appLockEnabled]);

  if (!appLockEnabled || !isLocked) {
    return null;
  }

  const handlePress = (key: string) => {
    if (key === 'BIO') {
      triggerBiometricAuth();
      return;
    }
    if (key === 'DEL') {
      setInputPin((prev) => prev.slice(0, -1));
      return;
    }
    if (inputPin.length >= 4) {
      return;
    }
    const next = `${inputPin}${key}`;
    setInputPin(next);
    if (next.length === 4) {
      if (next === pinCode) {
        setInputPin('');
        setLocked(false);
      } else {
        showToast('隐私锁密码不正确', 'error');
        setTimeout(() => setInputPin(''), 220);
      }
    }
  };

  return (
    <View style={[styles.overlay, { backgroundColor: colors.background }]}>
      <Text style={styles.lockIcon}>🔒</Text>
      <Text style={[styles.title, { color: colors.textPrimary }]}>
        双人记账隐私保护已锁定
      </Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        请输入 4 位安全密码或使用生物识别解锁
      </Text>

      <View style={styles.dotsRow}>
        {[0, 1, 2, 3].map((idx) => {
          const filled = inputPin.length > idx;
          return (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  backgroundColor: filled ? colors.primary : 'transparent',
                  borderColor: filled ? colors.primary : colors.textMuted,
                },
              ]}
            />
          );
        })}
      </View>

      <View style={styles.pad}>
        {PIN_KEYS.map((k) => (
          <Pressable
            key={k}
            onPress={() => handlePress(k)}
            style={({ pressed }) => [
              styles.key,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text style={[styles.keyText, { color: colors.textPrimary }]}>
              {k === 'BIO' ? '👆指纹' : k === 'DEL' ? '⌫' : k}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 8888,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  lockIcon: {
    fontSize: 42,
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    marginBottom: 24,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 32,
  },
  dot: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
  },
  pad: {
    width: 264,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  key: {
    width: 76,
    height: 58,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: {
    fontSize: 19,
    fontWeight: '700',
  },
});
