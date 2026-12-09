import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { resolveUploadUrl } from '../api/client';
import { useAppTheme } from '../theme/theme';

interface UserAvatarProps {
  avatarUrl?: string | null;
  nickname?: string | null;
  size?: number;
  tone?: 'primary' | 'partner';
}

/**
 * 通用圆形用户头像组件：优先展示已上传头像图片，无头像时以柔和底色 + 昵称首字兜底
 */
export const UserAvatar: React.FC<UserAvatarProps> = ({
  avatarUrl,
  nickname,
  size = 44,
  tone = 'primary',
}) => {
  const colors = useAppTheme();
  const radius = size / 2;
  const resolved = avatarUrl ? resolveUploadUrl(avatarUrl) : '';
  const initial = (nickname || '我').trim().slice(0, 1).toUpperCase();

  if (resolved) {
    return (
      <Image
        source={{ uri: resolved }}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.surfaceMuted,
        }}
        resizeMode="cover"
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor:
            tone === 'partner' ? colors.partnerSoft : colors.primarySoft,
        },
      ]}
    >
      <Text
        style={{
          fontSize: Math.max(13, Math.round(size * 0.42)),
          fontWeight: '800',
          color: tone === 'partner' ? colors.partnerAccent : colors.primary,
        }}
      >
        {initial}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
