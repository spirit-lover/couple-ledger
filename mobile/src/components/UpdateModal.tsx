import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { showToast } from '../store/useToastStore';
import { useAppTheme } from '../theme/theme';
import { AppVersionCheckResponse } from '../types/api';

interface UpdateModalProps {
  visible: boolean;
  info: AppVersionCheckResponse | null;
  onClose: () => void;
}

/**
 * 应用版本更新提示弹窗：
 * 展示当前版本与目标版本对比、更新日志，并通过系统浏览器打开下载地址；
 * 当 forceUpdate 为 true 时禁用关闭按钮与系统返回键。
 */
export const UpdateModal: React.FC<UpdateModalProps> = ({
  visible,
  info,
  onClose,
}) => {
  const colors = useAppTheme();
  const [opening, setOpening] = useState(false);

  if (!visible || !info) {
    return null;
  }

  const handleOpenDownload = async () => {
    if (!info.downloadUrl) {
      showToast('暂未配置更新下载地址', 'error');
      return;
    }
    setOpening(true);
    try {
      await Linking.openURL(info.downloadUrl);
    } catch {
      showToast('无法打开下载链接，请稍后重试', 'error');
    } finally {
      setOpening(false);
    }
  };

  const noteLines = info.releaseNotes
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!info.forceUpdate) {
          onClose();
        }
      }}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View
            style={[styles.iconBadge, { backgroundColor: colors.primarySoft }]}
          >
            <Ionicons
              name="rocket-outline"
              size={28}
              color={colors.primary}
            />
          </View>

          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {info.forceUpdate ? '发现重要版本更新' : '发现新版本'}
          </Text>

          <View style={styles.versionRow}>
            <View
              style={[
                styles.versionPill,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Text
                style={[styles.versionText, { color: colors.textSecondary }]}
              >
                v{info.currentVersion}
              </Text>
            </View>
            <Ionicons
              name="arrow-forward"
              size={14}
              color={colors.textMuted}
            />
            <View
              style={[
                styles.versionPill,
                { backgroundColor: colors.primarySoft },
              ]}
            >
              <Text style={[styles.versionText, { color: colors.primary }]}>
                v{info.latestVersion}
              </Text>
            </View>
          </View>

          {info.releaseDate ? (
            <Text style={[styles.dateHint, { color: colors.textMuted }]}>
              发布日期：{info.releaseDate}
            </Text>
          ) : null}

          <ScrollView
            style={[
              styles.notesBox,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
            contentContainerStyle={{ gap: 6 }}
          >
            <Text style={[styles.notesHeading, { color: colors.textSecondary }]}>
              更新内容
            </Text>
            {noteLines.length > 0 ? (
              noteLines.map((line, idx) => (
                <Text
                  key={idx}
                  style={[styles.noteLine, { color: colors.textPrimary }]}
                >
                  {line}
                </Text>
              ))
            ) : (
              <Text style={[styles.noteLine, { color: colors.textPrimary }]}>
                优化日常使用体验与问题修复
              </Text>
            )}
          </ScrollView>

          {info.forceUpdate ? (
            <Text style={[styles.forceHint, { color: colors.expense }]}>
              当前版本过旧，请前往下载最新版本后继续使用
            </Text>
          ) : null}

          <View style={styles.actions}>
            {!info.forceUpdate ? (
              <Pressable
                onPress={onClose}
                disabled={opening}
                style={[
                  styles.actionBtn,
                  { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: 14,
                    fontWeight: '700',
                  }}
                >
                  暂不更新
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={handleOpenDownload}
              disabled={opening}
              style={[
                styles.actionBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: opening ? 0.78 : 1,
                },
              ]}
            >
              {opening ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text
                  style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}
                >
                  立即前往下载
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  versionPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  versionText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dateHint: {
    fontSize: 12,
    marginBottom: 12,
  },
  notesBox: {
    width: '100%',
    maxHeight: 160,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginTop: 4,
    marginBottom: 14,
  },
  notesHeading: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  noteLine: {
    fontSize: 13,
    lineHeight: 20,
  },
  forceHint: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 12,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  actionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
