import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import { COUNTRIES, stateByCode, usePlacePrefs } from '@/lib/place-prefs';
import { EXPLORE_BLOCKS } from '@/lib/explore-layout';
import { APP_ICONS } from '@/lib/chat-plus/catalog';
import { currentAppIcon } from '@/lib/chat-plus/app-icon';
import { GEMEINDEN_ATTRIBUTION } from '@/components/onboarding/steps/HometownStep';
import type { PlaceStepId } from '@/components/onboarding/steps';

const fmtDate = (iso: string | null) => {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[3])}.${Number(m[2])}.${m[1]}` : null;
};

/**
 * Profil → Mein Ort & Interessen: everything from the Ortis onboarding, editable later.
 * Each row opens the same step component in edit mode (/settings/place/<step>).
 */
export default function PlaceSettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useUser();
  const { prefs } = usePlacePrefs();
  const appIcon = useMemo(() => APP_ICONS.find((i) => i.id === currentAppIcon())?.name ?? 'Klassisch', []);

  const interestsCount = prefs.interests ? prefs.interests.length : EXPLORE_BLOCKS.length;
  const rows: { id: PlaceStepId | 'icon'; label: string; value: string | null }[] = [
    { id: 'name', label: 'Name', value: user?.display_name ?? null },
    { id: 'birthday', label: 'Geburtstag', value: fmtDate(prefs.birthDate) },
    { id: 'country', label: 'Land', value: COUNTRIES.find((c) => c.code === prefs.country)?.name ?? 'Deutschland' },
    { id: 'state', label: 'Bundesland', value: stateByCode(prefs.stateCode)?.name ?? null },
    { id: 'hometown', label: 'Heimatort', value: prefs.homeName },
    {
      id: 'region',
      label: 'Mein Gebiet',
      value:
        prefs.regionMode === 'drawn'
          ? `${prefs.regions?.length ?? 0} ${prefs.regions?.length === 1 ? 'Bereich' : 'Bereiche'}`
          : prefs.regionMode === 'radius'
            ? `Umkreis ${prefs.radiusKm ?? 15} km`
            : null,
    },
    { id: 'interests', label: 'Interessen', value: `${interestsCount} von ${EXPLORE_BLOCKS.length}` },
    { id: 'icon', label: 'App-Symbol', value: appIcon },
  ];

  const open = (id: PlaceStepId | 'icon') =>
    router.push((id === 'icon' ? '/settings/darstellung' : `/settings/place/${id}`) as any);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.back, { borderColor: colors.border }]}
          accessibilityRole="button"
          accessibilityLabel="Zurück"
        >
          <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Mein Ort & Interessen</Text>
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.group, { borderColor: colors.border }]}>
          {rows.map((r, i) => (
            <Pressable
              key={r.id}
              onPress={() => open(r.id)}
              style={[styles.row, i < rows.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              accessibilityRole="button"
            >
              <Text style={[styles.label, { color: colors.textPrimary }]}>{r.label}</Text>
              <Text style={[styles.value, { color: r.value ? colors.textSecondary : colors.textTertiary }]} numberOfLines={1}>
                {r.value ?? 'Nicht angegeben'}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
            </Pressable>
          ))}
        </View>
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Dein Geburtstag, Heimatort und Gebiet sind privat und nur für dich sichtbar.
        </Text>
        <Text style={[styles.attrib, { color: colors.textTertiary }]}>{GEMEINDEN_ATTRIBUTION}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  back: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'MonaSans-SemiBold', fontSize: 17 },
  content: { padding: 16 },
  group: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 54, gap: 8 },
  label: { fontFamily: 'MonaSans-Medium', fontSize: 15, flexShrink: 0 },
  value: { flex: 1, textAlign: 'right', fontFamily: 'MonaSans-Regular', fontSize: 15 },
  note: { fontFamily: 'MonaSans-Regular', fontSize: 13, lineHeight: 18, marginTop: 14, paddingHorizontal: 4 },
  attrib: { fontFamily: 'MonaSans-Regular', fontSize: 11, lineHeight: 15, marginTop: 10, paddingHorizontal: 4 },
});
