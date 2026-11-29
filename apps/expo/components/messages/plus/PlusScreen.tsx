// Shared chrome for the chat-extras settings screens (app/messages/plus/*): floating back button,
// large title, grouped rows — same anatomy as the messages inbox.
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { GlassCircleButton } from '@/components/chat/GlassCircleButton';
import { chatFont, useChatTokens } from '@/components/chat/tokens';

export function PlusScreen({
  title,
  subtitle,
  children,
  right,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  const t = useChatTokens();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={[styles.container, { backgroundColor: t.background }]}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 8 + 44 + 4, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.largeTitle, { color: t.textPrimary }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: t.textSecondary }]}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <GlassCircleButton accessibilityLabel="Zurück" onPress={() => router.back()}>
          <Feather name="chevron-left" size={26} color={t.icon} />
        </GlassCircleButton>
        {right}
      </View>
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const t = useChatTokens();
  return <Text style={[styles.sectionTitle, { color: t.textSecondary }]}>{children}</Text>;
}

export function Group({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useChatTokens();
  return <View style={[styles.group, { backgroundColor: t.groupedBackground }, style]}>{children}</View>;
}

export function Row({
  icon,
  label,
  value,
  onPress,
  first,
  destructive,
  toggle,
  onToggle,
  chevron = !!onPress,
}: {
  icon?: keyof typeof Feather.glyphMap;
  label: string;
  value?: string;
  onPress?: () => void;
  first?: boolean;
  destructive?: boolean;
  toggle?: boolean;
  onToggle?: (v: boolean) => void;
  chevron?: boolean;
}) {
  const t = useChatTokens();
  const color = destructive ? t.recordingRed : t.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onToggle ? 'switch' : 'button'}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed && onPress ? { opacity: 0.6 } : null]}
    >
      {icon ? <Feather name={icon} size={20} color={destructive ? t.recordingRed : t.icon} style={styles.rowIcon} /> : null}
      <View
        style={[
          styles.rowBody,
          !first ? { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: t.separator } : null,
        ]}
      >
        <Text style={[styles.rowLabel, { color }]} numberOfLines={1}>
          {label}
        </Text>
        {value ? (
          <Text style={[styles.rowValue, { color: t.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        ) : null}
        {onToggle ? <Switch value={!!toggle} onValueChange={onToggle} /> : null}
        {chevron && !onToggle ? <Feather name="chevron-right" size={18} color={t.textTertiary} /> : null}
      </View>
    </Pressable>
  );
}

export const plusStyles = StyleSheet.create({
  pad: { paddingHorizontal: 20 },
  hint: { fontSize: 14, fontFamily: chatFont.regular, paddingHorizontal: 24, paddingTop: 8, lineHeight: 19 },
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  largeTitle: {
    fontSize: 30,
    fontFamily: chatFont.bold,
    letterSpacing: -0.6,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 4,
  },
  subtitle: { fontSize: 16, fontFamily: chatFont.regular, paddingHorizontal: 20, paddingBottom: 8, lineHeight: 21 },
  sectionTitle: {
    fontSize: 13,
    fontFamily: chatFont.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    paddingHorizontal: 24,
    paddingTop: 22,
    paddingBottom: 8,
  },
  group: { marginHorizontal: 18, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
  rowIcon: { marginRight: 14 },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingRight: 16, gap: 8 },
  rowLabel: { flex: 1, fontSize: 17, fontFamily: chatFont.regular },
  rowValue: { fontSize: 16, fontFamily: chatFont.regular, maxWidth: 160 },
});
