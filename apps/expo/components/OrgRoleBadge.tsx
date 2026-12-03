import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@/context/ThemeContext';
import type { OrgRole } from '@/lib/types';

type Props = {
  role: OrgRole;
  size?: 'small' | 'medium';
};

const ROLE_CONFIG: Record<OrgRole, { label: string; bgLight: string; bgDark: string; textLight: string; textDark: string }> = {
  owner: {
    label: 'Inhaber',
    bgLight: '#000000',
    bgDark: '#FFFFFF',
    textLight: '#FFFFFF',
    textDark: '#0C0A09',
  },
  admin: {
    label: 'Admin',
    bgLight: '#F5F5F4',
    bgDark: '#292524',
    textLight: '#1C1917',
    textDark: '#E7E5E4',
  },
  member: {
    label: 'Mitglied',
    bgLight: '#E5E7EB',
    bgDark: '#374151',
    textLight: '#4B5563',
    textDark: '#9CA3AF',
  },
};

export default function OrgRoleBadge({ role, size = 'small' }: Props) {
  const { isDark } = useTheme();
  const config = ROLE_CONFIG[role];

  return (
    <View
      style={[
        styles.badge,
        size === 'medium' && styles.badgeMedium,
        { backgroundColor: isDark ? config.bgDark : config.bgLight },
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          size === 'medium' && styles.badgeTextMedium,
          { color: isDark ? config.textDark : config.textLight },
        ]}
      >
        {config.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  badgeMedium: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: 'MonaSans-Medium',
  },
  badgeTextMedium: {
    fontSize: 13,
  },
});
