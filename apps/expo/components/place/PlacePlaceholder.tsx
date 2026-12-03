/**
 * What a place shows when it has no content (yet): a quiet card, never an error.
 * - seeding: agents are collecting public events/news for it
 * - placeholder: nobody is here yet — invite to be the first
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import type { PlaceStatus } from '@/lib/place-scope';

interface Props {
  placeName: string;
  status: PlaceStatus;
  /** "Beiträge", "Veranstaltungen" … — omit for the general card. */
  what?: string;
  compact?: boolean;
}

export function PlacePlaceholder({ placeName, status, what, compact }: Props) {
  const { colors } = useTheme();
  const title = what
    ? `Noch keine ${what} in ${placeName}`
    : status === 'seeding'
      ? `${placeName} kommt zu Ortis`
      : `In ${placeName} ist es noch ruhig`;
  const body =
    status === 'seeding'
      ? 'Wir sammeln gerade öffentliche Termine und Meldungen aus offiziellen Quellen. Schau bald wieder vorbei.'
      : 'Hier gibt es noch keine Inhalte. Teile als Erste oder Erster etwas aus deinem Ort.';

  return (
    <View style={[styles.card, compact && styles.compact, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={[styles.icon, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <Ionicons name={status === 'seeding' ? 'sparkles-outline' : 'leaf-outline'} size={20} color={colors.textPrimary} />
      </View>
      <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
      {!compact ? <Text style={[styles.body, { color: colors.textSecondary }]}>{body}</Text> : null}
      {!compact ? (
        <View style={styles.skeletons}>
          {[0.9, 0.7, 0.8].map((w, i) => (
            <View key={i} style={[styles.skeletonLine, { width: `${w * 100}%`, backgroundColor: colors.skeleton }]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 16, marginVertical: 12, padding: 20, borderRadius: 20, borderWidth: 1 },
  compact: { paddingVertical: 14 },
  icon: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontFamily: fontFamily.heading, fontSize: 20, lineHeight: 24 },
  body: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 21, marginTop: 6 },
  skeletons: { marginTop: 16, gap: 8 },
  skeletonLine: { height: 10, borderRadius: 5 },
});
