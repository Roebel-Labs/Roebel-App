import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveAccount } from 'thirdweb/react';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import { ChevronLeft } from '@/components/Icons';
import { fetchConnectionStatus, type ConnectionStatus } from '@/lib/booking';

const CALENDLY_LOGO = require('@/assets/integrations/calendly.png');

/** Profil → Verknüpfungen: services you can connect to your account (first: Calendly). */
export default function VerknuepfungenScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const wallet = useActiveAccount()?.address?.toLowerCase() ?? null;
  const [calendly, setCalendly] = useState<ConnectionStatus | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!wallet) return;
      let alive = true;
      void fetchConnectionStatus(wallet).then((s) => alive && setCalendly(s));
      return () => {
        alive = false;
      };
    }, [wallet]),
  );

  const pill =
    !calendly ? null
      : calendly.state === 'ok' || calendly.state === 'no_types' ? { label: 'Verbunden', fg: '#1F7A45', bg: 'rgba(31,157,85,0.14)' }
        : calendly.state === 'error' ? { label: 'Fehler', fg: colors.error, bg: 'rgba(201,24,26,0.12)' }
          : { label: 'Nicht verbunden', fg: colors.textSecondary, bg: colors.surfaceSecondary };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <Pressable onPress={() => router.back()} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Zurück">
          <ChevronLeft size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Verknüpfungen</Text>
        <View style={styles.iconBtn} />
      </View>

      <View style={styles.content}>
        <Text style={[styles.lead, { color: colors.textSecondary }]}>Verbinde Dienste mit deinem Konto.</Text>

        <View style={[styles.group, { backgroundColor: colors.surface }]}>
          <Pressable
            onPress={() => router.push('/settings/verknuepfungen/calendly' as any)}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={`Calendly, ${pill?.label ?? 'wird geprüft'}`}
          >
            <Image source={CALENDLY_LOGO} style={styles.logo} contentFit="contain" accessible={false} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>Calendly</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>Terminbuchung</Text>
            </View>
            {pill ? (
              <View style={[styles.pill, { backgroundColor: pill.bg }]}>
                <Text style={[styles.pillText, { color: pill.fg }]}>{pill.label}</Text>
              </View>
            ) : null}
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.textTertiary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M9 18l6-6-6-6" />
            </Svg>
          </Pressable>
        </View>

        <Text style={[styles.more, { color: colors.textTertiary }]}>Weitere Verknüpfungen folgen.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingBottom: 8 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fontFamily.heading, fontSize: 20 },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  lead: { fontFamily: fontFamily.regular, fontSize: 15, marginHorizontal: 4 },
  group: { borderRadius: 22, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, minHeight: 68 },
  logo: { width: 40, height: 40 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fontFamily.semiBold, fontSize: 17 },
  rowSub: { fontFamily: fontFamily.regular, fontSize: 13 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: fontFamily.semiBold, fontSize: 12 },
  more: { fontFamily: fontFamily.regular, fontSize: 13, marginHorizontal: 4 },
});
