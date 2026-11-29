// Mini chat mock (two phones like the reference) that previews a chat design.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useChatTokens } from '@/components/chat/tokens';
import { WALLPAPER_SOURCE } from '@/lib/chat-plus/catalog';

export function ThemePreview({ color, wallpaper }: { color: string | null; wallpaper: boolean }) {
  const t = useChatTokens();
  const own = color ?? t.bubbleUser;
  return (
    <View style={styles.row}>
      <View style={[styles.phone, { borderColor: t.separator, backgroundColor: t.background }]}>
        <View style={[styles.search, { backgroundColor: t.groupedBackground }]} />
        <View style={styles.chips}>
          <View style={[styles.chip, { backgroundColor: own }]} />
          <View style={[styles.chip, { borderColor: t.separator, borderWidth: 1.5 }]} />
          <View style={[styles.chip, { borderColor: t.separator, borderWidth: 1.5 }]} />
        </View>
        {[3, 1, 0].map((n, i) => (
          <View key={i} style={styles.listRow}>
            <View style={[styles.avatar, { backgroundColor: t.groupedBackground }]} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={[styles.line, { width: '50%', backgroundColor: t.groupedBackground }]} />
              <View style={[styles.line, { width: '80%', backgroundColor: t.groupedBackground }]} />
            </View>
            {n ? <View style={[styles.badge, { backgroundColor: own }]} /> : null}
          </View>
        ))}
      </View>
      <View style={[styles.phone, { borderColor: t.separator, backgroundColor: t.background, overflow: 'hidden' }]}>
        {wallpaper ? (
          <Image source={WALLPAPER_SOURCE} style={StyleSheet.absoluteFill} contentFit="cover" tintColor={t.textTertiary} />
        ) : null}
        <View style={[styles.bubble, { backgroundColor: t.bubbleBot, alignSelf: 'flex-start', width: '62%' }]} />
        <View style={[styles.bubble, { backgroundColor: own, alignSelf: 'flex-end', width: '58%' }]} />
        <View style={[styles.bubble, { backgroundColor: own, alignSelf: 'flex-end', width: '40%', height: 26 }]} />
        <View style={{ flex: 1 }} />
        <View style={styles.inputRow}>
          <View style={[styles.input, { backgroundColor: t.groupedBackground }]} />
          <View style={[styles.mic, { backgroundColor: own }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: 20, paddingVertical: 12 },
  phone: { flex: 1, aspectRatio: 0.58, borderRadius: 26, borderWidth: 1.5, padding: 10, gap: 8 },
  search: { height: 18, borderRadius: 9 },
  chips: { flexDirection: 'row', gap: 5 },
  chip: { width: 30, height: 14, borderRadius: 7 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  avatar: { width: 26, height: 26, borderRadius: 9 },
  line: { height: 6, borderRadius: 3 },
  badge: { width: 14, height: 14, borderRadius: 7 },
  bubble: { height: 34, borderRadius: 12, marginTop: 4 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { flex: 1, height: 22, borderRadius: 11 },
  mic: { width: 22, height: 22, borderRadius: 11 },
});
