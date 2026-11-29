import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useChatTokens, chatFont } from '@/components/chat/tokens';
import { CHAT_THEMES } from '@/lib/chat-plus/catalog';

/** 5-column swatch grid; the "Standard" swatch shows the app's default bubble colour. */
export function ColorGrid({
  selected,
  onSelect,
  inheritLabel,
}: {
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Adds a first "inherit" swatch (per chat / list: use the global design). */
  inheritLabel?: string;
}) {
  const t = useChatTokens();
  const items: { id: string | null; color: string; name: string }[] = [
    ...(inheritLabel ? [{ id: null, color: 'transparent', name: inheritLabel }] : []),
    ...CHAT_THEMES.map((th) => ({ id: th.id, color: th.color ?? t.bubbleUser, name: th.name })),
  ];
  return (
    <View style={styles.grid}>
      {items.map((it) => {
        const isSel = it.id === selected;
        return (
          <Pressable
            key={it.id ?? 'inherit'}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSel }}
            accessibilityLabel={it.name}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onSelect(it.id);
            }}
            style={styles.cell}
          >
            <View style={[styles.ring, { borderColor: isSel ? t.textPrimary : 'transparent' }]}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: it.color },
                  it.id === null ? { borderWidth: 2, borderColor: t.separator, borderStyle: 'dashed' } : null,
                ]}
              />
            </View>
            <Text style={[styles.name, { color: t.textSecondary }]} numberOfLines={1}>
              {it.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14 },
  cell: { width: '20%', alignItems: 'center', paddingVertical: 6 },
  ring: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 48, height: 48, borderRadius: 24 },
  name: { fontSize: 11, fontFamily: chatFont.medium, marginTop: 3, maxWidth: 64 },
});
