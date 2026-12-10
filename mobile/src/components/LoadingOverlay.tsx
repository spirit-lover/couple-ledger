import React from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../theme/theme';

interface LoadingOverlayProps {
  visible: boolean;
  text?: string;
}

/**
 * 轻量全屏半透明操作遮罩 Loading 组件：
 * 用于删除、平账、绑定/解绑、CSV 导入导出、检查更新等关键写操作，提供明确进度反馈并防止连点误触
 */
export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({
  visible,
  text = '处理中...',
}) => {
  const colors = useAppTheme();

  if (!visible) {
    return null;
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <ActivityIndicator size="large" color={colors.primary} />
          {text ? (
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              {text}
            </Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  card: {
    minWidth: 148,
    maxWidth: 260,
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
