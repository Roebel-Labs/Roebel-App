import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/context/ThemeContext';
import { DEFAULT_STATE, stateByCode, usePlacePrefs } from '@/lib/place-prefs';
import {
  gemeindeByAgs,
  largestInState,
  popularGemeinden,
  searchGemeinden,
  type Gemeinde,
  type GemeindeHit,
} from '@/lib/gemeinden';
import { StepShell, StepTitle, type StepProps } from '@/components/onboarding/StepShell';

export const GEMEINDEN_ATTRIBUTION =
  'Ortsdaten: © Statistisches Bundesamt (Destatis), 2025, Datenlizenz Deutschland – Namensnennung – Version 2.0';

type Row =
  | { kind: 'header'; title: string }
  | { kind: 'place'; hit: GemeindeHit };

function Highlighted({ name, match, color, dim }: { name: string; match: GemeindeHit['match']; color: string; dim: string }) {
  if (!match) return <Text style={[styles.placeName, { color }]}>{name}</Text>;
  const [a, b] = match;
  return (
    <Text style={[styles.placeName, { color: dim }]}>
      {name.slice(0, a)}
      <Text style={{ color }}>{name.slice(a, b)}</Text>
      {name.slice(b)}
    </Text>
  );
}

/**
 * Step 5 — Heimatort. Search pill with live results over all ~11,000 German Gemeinden
 * (bundled, loaded on first use); empty state lists the largest places of the chosen state
 * and a few popular ones. Matched letters are highlighted.
 */
export function HometownStep({ mode, onDone, onBack, stepIndex, stepCount }: StepProps) {
  const { colors } = useTheme();
  const { prefs, save } = usePlacePrefs();
  const stateCode = prefs.stateCode ?? DEFAULT_STATE;
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [selected, setSelected] = useState<Gemeinde | null>(() => gemeindeByAgs(prefs.homeAgs));
  const [saving, setSaving] = useState(false);

  const rows = useMemo<Row[]>(() => {
    if (deferred.trim()) {
      return searchGemeinden(deferred, 40, stateCode).map((hit) => ({ kind: 'place', hit }));
    }
    const out: Row[] = [{ kind: 'header', title: 'In deinem Bundesland' }];
    for (const g of largestInState(stateCode, 8)) out.push({ kind: 'place', hit: { gemeinde: g, match: null } });
    out.push({ kind: 'header', title: 'Beliebte Orte' });
    for (const g of popularGemeinden()) out.push({ kind: 'place', hit: { gemeinde: g, match: null } });
    return out;
  }, [deferred, stateCode]);

  const pick = (g: Gemeinde) => {
    Haptics.selectionAsync().catch(() => {});
    setSelected(g);
  };

  const confirm = async () => {
    if (!selected) return;
    setSaving(true);
    await save({
      homeAgs: selected.ags,
      homeName: selected.name,
      homeLat: selected.lat,
      homeLng: selected.lng,
      stateCode: selected.stateCode,
    });
    setSaving(false);
    onDone();
  };

  return (
    <StepShell
      mode={mode}
      editTitle="Heimatort"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={confirm}
      nextDisabled={!selected}
      busy={saving}
    >
      <StepTitle>Wo ist dein Zuhause?</StepTitle>
      <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Ionicons name="search" size={18} color={colors.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Ort suchen"
          placeholderTextColor={colors.textTertiary}
          style={[styles.searchInput, { color: colors.textPrimary }]}
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          clearButtonMode="while-editing"
          accessibilityLabel="Ort suchen"
        />
      </View>

      <FlatList
        data={rows}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={styles.list}
        keyExtractor={(r, i) => (r.kind === 'header' ? `h-${r.title}` : `${r.hit.gemeinde.ags}-${i}`)}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textSecondary }]}>Kein Ort gefunden. Prüfe die Schreibweise.</Text>
        }
        ListFooterComponent={<Text style={[styles.attrib, { color: colors.textTertiary }]}>{GEMEINDEN_ATTRIBUTION}</Text>}
        renderItem={({ item }) => {
          if (item.kind === 'header') {
            return <Text style={[styles.header, { color: colors.textSecondary }]}>{item.title}</Text>;
          }
          const g = item.hit.gemeinde;
          const isSel = selected?.ags === g.ags;
          return (
            <Pressable
              onPress={() => pick(g)}
              style={[styles.row, { borderColor: isSel ? colors.textPrimary : colors.border }]}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSel }}
            >
              <View style={styles.rowText}>
                <Highlighted name={g.name} match={item.hit.match} color={colors.textPrimary} dim={colors.textSecondary} />
                <Text style={[styles.meta, { color: colors.textTertiary }]}>
                  {stateByCode(g.stateCode)?.name} · {g.population.toLocaleString('de-DE')} Einwohner
                </Text>
              </View>
              {isSel ? (
                <View style={[styles.check, { backgroundColor: colors.primary }]}>
                  <Ionicons name="checkmark" size={16} color={colors.primaryForeground} />
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    </StepShell>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    height: 50,
    marginTop: 20,
  },
  searchInput: { flex: 1, fontFamily: 'MonaSans-Regular', fontSize: 16, paddingVertical: 0 },
  list: { flex: 1, marginTop: 12 },
  header: {
    fontFamily: 'MonaSans-SemiBold',
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
  },
  rowText: { flex: 1 },
  placeName: { fontFamily: 'MonaSans-SemiBold', fontSize: 16 },
  meta: { fontFamily: 'MonaSans-Regular', fontSize: 13, marginTop: 2 },
  check: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  empty: { fontFamily: 'MonaSans-Regular', fontSize: 15, marginTop: 24, textAlign: 'center' },
  attrib: { fontFamily: 'MonaSans-Regular', fontSize: 11, lineHeight: 15, marginTop: 16, marginBottom: 12 },
});
