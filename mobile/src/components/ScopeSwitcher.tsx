import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { analytics } from '../analytics';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAppTheme } from '../theme/theme';
import { ViewScope } from '../types/api';

/**
 * 三视角胶囊切换器：一键在「双人合并」「我的账单」「TA 的账单」间切换全局账单与报表视角
 */
export const ScopeSwitcher: React.FC<{ screen?: 'Home' | 'Stats' }> = ({
  screen = 'Home',
}) => {
  const colors = useAppTheme();
  const viewScope = useSettingsStore((s) => s.viewScope);
  const setViewScope = useSettingsStore((s) => s.setViewScope);
  const user = useAuthStore((s) => s.user);

  const partnerLabel = user?.partner?.nickname
    ? `${user.partner.nickname}的`
    : 'TA的账单';

  const tabs: Array<{ key: ViewScope; label: string }> = [
    { key: 'all', label: '双人合并' },
    { key: 'mine', label: '我的账单' },
    { key: 'partner', label: partnerLabel },
  ];

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}
    >
      {tabs.map((tab) => {
        const active = viewScope === tab.key;
        return (
          <Pressable
            key={tab.key}
            onPress={() => {
              if (tab.key !== viewScope) {
                setViewScope(tab.key);
                analytics.track('view_scope_change', {
                  scope: tab.key,
                  screen,
                });
              }
            }}
            style={[
              styles.tab,
              active ? { backgroundColor: colors.primary } : null,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                { color: active ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
});
