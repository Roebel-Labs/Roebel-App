/**
 * Ort-Wechsler: a chip ("Röbel/Müritz ▾") that opens a sheet listing the user's places —
 * Heimatort, followed extra places and area places that have content — plus "Mein Gebiet"
 * (all of them) and an inline search to follow another Gemeinde.
 */
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/context/ThemeContext';
import { fontFamily } from '@/constants/theme';
import { usePlacePrefs } from '@/lib/place-prefs';
import { usePlaceScope, type ScopePlace } from '@/lib/place-scope';
import { searchGemeinden } from '@/lib/gemeinden';

const STATUS_LABEL: Record<ScopePlace['status'], string> = {
  live: 'Gemeinschaft aktiv',
  seeding: 'Öffentliche Infos',
  placeholder: 'Noch leer',
};

export function PlaceSwitcher({ style }: { style?: object }) {
  const { colors } = useTheme();
  const scope = usePlaceScope();
  const [open, setOpen] = useState(false);

  // Nothing to switch before the tenancy migration is live or for a plain Röbel user.
  if (!scope.enabled) return null;

  return (
    <>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setOpen(true);
        }}
        style={({ pressed }) => [styles.chip, { borderColor: colors.border, backgroundColor: colors.surface }, pressed && { opacity: 0.7 }, style]}
        accessibilityRole="button"
        accessibilityLabel={`Ort wechseln, aktuell ${scope.label}`}
      >
        <Ionicons name="location-outline" size={15} color={colors.textPrimary} />
        <Text style={[styles.chipText, { color: colors.textPrimary }]} numberOfLines={1}>
          {scope.label}
        </Text>
        <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
      </Pressable>
      <PlaceSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function PlaceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const scope = usePlaceScope();
  const { prefs, save } = usePlacePrefs();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  const hits = useMemo(() => (query.trim().length >= 2 ? searchGemeinden(query, 8, prefs.stateCode) : []), [query, prefs.stateCode]);

  const pick = (ags: string) => {
    Haptics.selectionAsync().catch(() => {});
    scope.setActive(ags);
    onClose();
  };

  const follow = async (ags: string) => {
    const extras = prefs.extraPlaces ?? [];
    if (!extras.includes(ags) && ags !== prefs.homeAgs) await save({ extraPlaces: [...extras, ags] });
    setQuery('');
    setAdding(false);
    pick(ags);
  };

  const unfollow = async (ags: string) => {
    await save({ extraPlaces: (prefs.extraPlaces ?? []).filter((a) => a !== ags) });
    if (scope.active === ags) scope.setActive('all');
  };

  const Row = ({ ags, title, subtitle, selected, onRemove }: { ags: string; title: string; subtitle: string; selected: boolean; onRemove?: () => void }) => (
    <Pressable onPress={() => pick(ags)} style={({ pressed }) => [styles.row, { borderColor: colors.border }, pressed && { backgroundColor: colors.pressedOverlay }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[styles.rowSub, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={10} accessibilityLabel={`${title} nicht mehr folgen`} style={styles.iconBtn}>
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </Pressable>
      ) : null}
      {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.primary} /> : <View style={[styles.radio, { borderColor: colors.border }]} />}
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[styles.scrim, { backgroundColor: colors.scrim }]} onPress={onClose} />
      <View style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.border, paddingBottom: insets.bottom + 16 }]}>
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>Ort wählen</Text>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
          {scope.places.length > 1 ? (
            <Row ags="all" title="Mein Gebiet" subtitle={`${scope.places.length} Orte zusammen`} selected={scope.active === 'all'} />
          ) : null}
          {scope.places.map((p) => (
            <Row
              key={p.ags}
              ags={p.ags}
              title={p.name}
              subtitle={`${p.role === 'home' ? 'Heimatort' : p.role === 'extra' ? 'Gefolgt' : 'In deinem Gebiet'} · ${STATUS_LABEL[p.status]}`}
              selected={scope.active === p.ags || (scope.places.length === 1 && scope.active === 'all')}
              onRemove={p.role === 'extra' ? () => void unfollow(p.ags) : undefined}
            />
          ))}

          {adding ? (
            <View style={styles.search}>
              <View style={[styles.searchPill, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Ionicons name="search" size={16} color={colors.textSecondary} />
                <TextInput
                  autoFocus
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Ort suchen"
                  placeholderTextColor={colors.textTertiary}
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                />
              </View>
              {hits.map(({ gemeinde }) => (
                <Pressable key={gemeinde.ags} onPress={() => void follow(gemeinde.ags)} style={({ pressed }) => [styles.hit, pressed && { backgroundColor: colors.pressedOverlay }]}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{gemeinde.name}</Text>
                  <Ionicons name="add" size={20} color={colors.textPrimary} />
                </Pressable>
              ))}
            </View>
          ) : (
            <Pressable onPress={() => setAdding(true)} style={({ pressed }) => [styles.add, pressed && { opacity: 0.7 }]}>
              <Ionicons name="add-circle-outline" size={20} color={colors.textPrimary} />
              <Text style={[styles.addText, { color: colors.textPrimary }]}>Weiteren Ort folgen</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
    maxWidth: 240,
  },
  chipText: { fontFamily: fontFamily.semiBold, fontSize: 14, flexShrink: 1 },
  scrim: StyleSheet.absoluteFill,
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
  title: { fontFamily: fontFamily.heading, fontSize: 24, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  rowTitle: { fontFamily: fontFamily.semiBold, fontSize: 16 },
  rowSub: { fontFamily: fontFamily.regular, fontSize: 13, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
  iconBtn: { padding: 4 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 16 },
  addText: { fontFamily: fontFamily.medium, fontSize: 15 },
  search: { paddingTop: 12 },
  searchPill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontFamily: fontFamily.regular, fontSize: 16 },
  hit: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 4 },
});
