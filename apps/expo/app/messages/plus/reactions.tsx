import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { PlusScreen, SectionTitle, plusStyles } from '@/components/messages/plus/PlusScreen';
import { chatFont, haloShadow, useChatTokens } from '@/components/chat/tokens';
import { DEFAULT_REACTIONS, updateChatPrefs, useChatPrefs } from '@/lib/chat-plus/prefs';

// Searchable by German keywords; the field also accepts a typed emoji directly.
const EMOJIS: [string, string][] = [
  ['👍', 'daumen gut ok ja'], ['❤️', 'herz liebe'], ['😂', 'lachen lustig'], ['😮', 'wow staunen'], ['😢', 'traurig weinen'],
  ['🙏', 'danke bitte'], ['🔥', 'feuer heiß'], ['👏', 'klatschen applaus'], ['🎉', 'party feiern'], ['😍', 'verliebt'],
  ['🥰', 'liebe süß'], ['😅', 'puh schwitzen'], ['🤣', 'lachen boden'], ['😊', 'lächeln froh'], ['😉', 'zwinkern'],
  ['🤔', 'denken hmm'], ['😎', 'cool'], ['🥳', 'feiern geburtstag'], ['😴', 'schlafen müde'], ['😡', 'wütend sauer'],
  ['🤯', 'krass explodieren'], ['🙄', 'augenrollen'], ['😬', 'oops peinlich'], ['🫶', 'herz hände'], ['💪', 'stark kraft'],
  ['👀', 'augen gucken'], ['✅', 'erledigt ok haken'], ['💯', 'hundert perfekt'], ['⭐', 'stern'], ['✨', 'glitzer'],
  ['🌞', 'sonne'], ['🌧️', 'regen'], ['⚓', 'anker see'], ['⛵', 'segeln boot'], ['🐟', 'fisch'], ['🦢', 'schwan'],
  ['🍺', 'bier prost'], ['☕', 'kaffee'], ['🍰', 'kuchen'], ['🥨', 'brezel'], ['🎵', 'musik'], ['⚽', 'fußball'],
  ['🤝', 'deal hand'], ['👋', 'winken hallo moin'], ['🫡', 'salut jawohl'], ['🤗', 'umarmen'], ['😇', 'engel brav'], ['💐', 'blumen'],
];

export default function ReactionsScreen() {
  const t = useChatTokens();
  const p = useChatPrefs();
  const [slot, setSlot] = useState(0);
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EMOJIS.map((e) => e[0]);
    const hits = EMOJIS.filter(([e, words]) => e === q || words.includes(q)).map((e) => e[0]);
    // A typed emoji that is not in the list is still allowed.
    if (!hits.length && /\p{Extended_Pictographic}/u.test(q)) return [query.trim()];
    return hits;
  }, [query]);

  const place = (emoji: string) => {
    Haptics.selectionAsync().catch(() => {});
    const next = [...p.reactions];
    const existing = next.indexOf(emoji);
    if (existing >= 0) next[existing] = next[slot];
    next[slot] = emoji;
    updateChatPrefs({ reactions: next });
    setSlot((slot + 1) % next.length);
  };

  return (
    <PlusScreen title="Standard-Reaktionen" subtitle="Tippe einen Platz an und wähle dann ein Emoji.">
      <View style={[styles.bar, { backgroundColor: t.surface }, haloShadow(t)]}>
        {p.reactions.map((e, i) => (
          <Pressable
            key={`${e}-${i}`}
            onPress={() => setSlot(i)}
            accessibilityLabel={`Platz ${i + 1}: ${e}`}
            style={[styles.slot, i === slot && { backgroundColor: t.groupedBackground }]}
          >
            <Text style={styles.slotEmoji}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Suche mit Text oder Emoji"
        placeholderTextColor={t.textTertiary}
        style={[styles.search, { backgroundColor: t.groupedBackground, color: t.textPrimary }]}
      />
      <SectionTitle>Emojis</SectionTitle>
      <View style={styles.grid}>
        {results.map((e) => (
          <Pressable key={e} onPress={() => place(e)} style={styles.cell} accessibilityLabel={e}>
            <Text style={styles.cellEmoji}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={() => updateChatPrefs({ reactions: DEFAULT_REACTIONS })}>
        <Text style={[plusStyles.hint, { color: t.link }]}>Auf Standard zurücksetzen</Text>
      </Pressable>
    </PlusScreen>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignSelf: 'center',
    borderRadius: 32,
    padding: 6,
    gap: 2,
    marginVertical: 16,
  },
  slot: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  slotEmoji: { fontSize: 30 },
  search: { marginHorizontal: 18, height: 48, borderRadius: 24, paddingHorizontal: 18, fontSize: 17, fontFamily: chatFont.regular },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14 },
  cell: { width: '12.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  cellEmoji: { fontSize: 30 },
});
