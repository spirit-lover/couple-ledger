import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToastStore } from '../store/useToastStore';

/**
 * 全局顶部单次通知横幅：统一呈现接口错误或操作反馈，点击即可提前关闭
 */
export const ToastHost: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { visible, message, type, hideToast } = useToastStore();

  if (!visible || !message) {
    return null;
  }

  const bgColor =
    type === 'error'
      ? '#E11D48'
      : type === 'success'
        ? '#059669'
        : '#1E293B';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { top: Math.max(insets.top + 8, 24) }]}
    >
      <Pressable
        onPress={hideToast}
        style={[styles.banner, { backgroundColor: bgColor }]}
      >
        <Text style={styles.text} numberOfLines={3}>
          {message}
        </Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  banner: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    maxWidth: 460,
    width: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
