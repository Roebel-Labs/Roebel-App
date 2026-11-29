import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { PlusScreen, plusStyles } from '@/components/messages/plus/PlusScreen';
import { chatFont, useChatTokens } from '@/components/chat/tokens';
import { CHAT_SOUNDS } from '@/lib/chat-plus/catalog';
import { playChatSound } from '@/lib/chat-plus/sound';
import { useChatPrefs, updateChatPrefs } from '@/lib/chat-plus/prefs';

/** Global tone, or — with ?conversationId= / ?listId= — the tone of one chat or list. */
export default function SoundsScreen() {
  const { conversationId, listId, name } = useLocalSearchParams<{ conversationId?: string; listId?: string; name?: string }>();
  const t = useChatTokens();
  const p = useChatPrefs();
  const [playing, setPlaying] = useState<string | null>(null);
  const list = listId ? p.lists.find((l) => l.id === listId) : undefined;
  const scoped = !!conversationId || !!list;

  const selected = conversationId ? p.chatSounds[conversationId] ?? null : list ? list.sound ?? null : p.sound;

  const select = (id: string | null) => {
    if (id) {
      setPlaying(id);
      playChatSound(id);
      setTimeout(() => setPlaying((cur) => (cur === id ? null : cur)), 1200);
    }
    if (conversationId) {
      updateChatPrefs((s) => {
        const chatSounds = { ...s.chatSounds };
        if (id) chatSounds[conversationId] = id;
        else delete chatSounds[conversationId];
        return { chatSounds };
      });
    } else if (list) {
      updateChatPrefs((s) => ({ lists: s.lists.map((l) => (l.id === list.id ? { ...l, sound: id ?? undefined } : l)) }));
    } else if (id) {
      updateChatPrefs({ sound: id });
    }
  };

  const options: { id: string | null; name: string }[] = [
    ...(scoped ? [{ id: null, name: 'Wie überall' }] : []),
    ...CHAT_SOUNDS.map((s) => ({ id: s.id, name: s.name })),
  ];

  return (
    <PlusScreen
      title={conversationId ? `Ton für ${name ?? 'diesen Chat'}` : list ? `Ton für „${list.name}“` : 'Töne'}
      subtitle="Tippe auf einen Ton, um ihn zu hören und auszuwählen."
    >
      <View style={styles.list}>
        {options.map((o) => {
          const isSel = o.id === selected;
          const canPlay = !!o.id && o.id !== 'standard';
          return (
            <Pressable
              key={o.id ?? 'inherit'}
              onPress={() => select(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSel }}
              accessibilityLabel={o.name}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              <View style={[styles.play, { borderColor: t.separator }]}>
                <Feather
                  name={canPlay ? (playing === o.id ? 'volume-2' : 'play') : 'smartphone'}
                  size={18}
                  color={canPlay ? t.link : t.textTertiary}
                />
              </View>
              <Text style={[styles.name, { color: t.textPrimary }]}>{o.name}</Text>
              {isSel ? <Feather name="check" size={22} color={t.link} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Text style={[plusStyles.hint, { color: t.textSecondary }]}>
        Eigene Töne spielen, wenn eine Nachricht kommt, während die App offen ist. Ist die App geschlossen, nutzt dein
        Telefon seinen Benachrichtigungston.
      </Text>
    </PlusScreen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 10 },
  play: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontSize: 18, fontFamily: chatFont.regular },
});
