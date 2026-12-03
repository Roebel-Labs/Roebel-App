import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/context/ThemeContext';
import { EXPLORE_BLOCKS, useExploreLayout, type ExploreBlockId } from '@/lib/explore-layout';
import { usePlacePrefs } from '@/lib/place-prefs';
import { StepShell, StepTitle, type StepProps } from '@/components/onboarding/StepShell';
import { AnimatedNumber } from '@/components/onboarding/AnimatedNumber';

const ICONS: Record<ExploreBlockId, keyof typeof Ionicons.glyphMap> = {
  hero: 'star-outline',
  this_week: 'calendar-outline',
  all_events: 'calendar-number-outline',
  nearby_events: 'location-outline',
  movies: 'film-outline',
  audio: 'headset-outline',
  mini_apps: 'apps-outline',
  marketplace: 'pricetags-outline',
  news: 'newspaper-outline',
  special_menu: 'restaurant-outline',
  restaurants: 'cafe-outline',
  vacation_rentals: 'bed-outline',
  businesses: 'storefront-outline',
};

/**
 * Step 7 — Interessen. One large toggle tile per Erkunden block (lib/explore-layout.ts registry),
 * all on by default. Turning one off hides that block in the person's Erkunden layout
 * (explore.layout.v1); `locked` blocks stay on. The visible set is also kept in place prefs.
 */
export function InterestsStep({ mode, onDone, onBack, stepIndex, stepCount }: StepProps) {
  const { colors } = useTheme();
  const { layout, ready, save: saveLayout } = useExploreLayout();
  const { save } = usePlacePrefs();
  // null = follow the stored layout (it hydrates asynchronously) until the person toggles.
  const [override, setOverride] = useState<Set<string> | null>(null);
  const hidden = override ?? new Set(ready ? layout.hidden : []);
  const [saving, setSaving] = useState(false);

  const selectedCount = EXPLORE_BLOCKS.filter((b) => !hidden.has(b.id)).length;

  const toggle = (id: ExploreBlockId, locked?: boolean) => {
    if (locked) return;
    Haptics.selectionAsync().catch(() => {});
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOverride(next);
  };

  const confirm = async () => {
    setSaving(true);
    const hiddenList = EXPLORE_BLOCKS.filter((b) => hidden.has(b.id) && !b.locked).map((b) => b.id);
    // Only write an override when the choice differs — an untouched layout keeps following the
    // (server) default. The current order incl. pinned mini-apps is kept.
    const same = hiddenList.length === layout.hidden.length && hiddenList.every((id) => layout.hidden.includes(id));
    if (!same) await saveLayout({ order: layout.order, hidden: hiddenList });
    await save({ interests: EXPLORE_BLOCKS.filter((b) => !hidden.has(b.id)).map((b) => b.id) });
    setSaving(false);
    onDone();
  };

  return (
    <StepShell
      mode={mode}
      editTitle="Interessen"
      stepIndex={stepIndex}
      stepCount={stepCount}
      onBack={onBack}
      onNext={confirm}
      busy={saving}
    >
      <StepTitle>Was interessiert dich?</StepTitle>
      <View style={styles.counterRow}>
        <AnimatedNumber value={selectedCount} style={[styles.counter, { color: colors.textPrimary }]} />
        <Text style={[styles.counter, { color: colors.textSecondary }]}> von {EXPLORE_BLOCKS.length} ausgewählt</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        {EXPLORE_BLOCKS.map((b) => {
          const on = !hidden.has(b.id) || !!b.locked;
          return (
            <Pressable
              key={b.id}
              onPress={() => toggle(b.id, b.locked)}
              style={[
                styles.tile,
                on
                  ? { borderColor: colors.textPrimary, borderWidth: 2, backgroundColor: colors.background }
                  : { borderColor: colors.border, borderWidth: 1, backgroundColor: colors.surface },
              ]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: !!b.locked }}
              accessibilityLabel={b.label}
            >
              <View style={styles.tileTop}>
                <Ionicons name={ICONS[b.id]} size={26} color={on ? colors.textPrimary : colors.textTertiary} />
                <View
                  style={[
                    styles.check,
                    on ? { backgroundColor: colors.primary } : { borderColor: colors.borderSecondary, borderWidth: 1.5 },
                  ]}
                >
                  {on && <Ionicons name={b.locked ? 'lock-closed' : 'checkmark'} size={13} color={colors.primaryForeground} />}
                </View>
              </View>
              <Text style={[styles.tileLabel, { color: on ? colors.textPrimary : colors.textSecondary }]} numberOfLines={2}>
                {b.label}
              </Text>
              <Text style={[styles.tileDesc, { color: colors.textTertiary }]} numberOfLines={2}>
                {b.locked ? 'Immer dabei' : b.description}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </StepShell>
  );
}

const styles = StyleSheet.create({
  counterRow: { flexDirection: 'row', marginTop: 8 },
  counter: { fontFamily: 'MonaSans-Medium', fontSize: 15 },
  scroll: { flex: 1, marginTop: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingBottom: 16, rowGap: 12 },
  tile: { width: '48.5%', minHeight: 132, borderRadius: 20, padding: 14 },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  check: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontFamily: 'MonaSansSemiCondensed-Bold', fontSize: 18, lineHeight: 22, marginTop: 14 },
  tileDesc: { fontFamily: 'MonaSans-Regular', fontSize: 12, lineHeight: 16, marginTop: 4 },
});
