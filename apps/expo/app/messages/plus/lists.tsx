import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { PlusScreen, Group, Row, SectionTitle, plusStyles } from '@/components/messages/plus/PlusScreen';
import UserAvatarWithFrame from '@/components/UserAvatarWithFrame';
import { chatFont, useChatTokens } from '@/components/chat/tokens';
import { useMessaging } from '@/context/MessagingContext';
import { safeDisplayName } from '@/lib/supabase-messages';
import { CHAT_SOUNDS, CHAT_THEMES } from '@/lib/chat-plus/catalog';
import { newId, toggleInList, updateChatPrefs, useChatPrefs } from '@/lib/chat-plus/prefs';

/** Overview of all lists, or — with ?listId= — one list: name, members, design and tone. */
export default function ListsScreen() {
  const { listId } = useLocalSearchParams<{ listId?: string }>();
  return listId ? <ListDetail listId={listId} /> : <ListOverview />;
}

function ListOverview() {
  const router = useRouter();
  const t = useChatTokens();
  const p = useChatPrefs();
  const [name, setName] = useState('');

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = newId();
    updateChatPrefs((s) => ({ lists: [...s.lists, { id, name: trimmed, conversationIds: [] }] }));
    setName('');
    router.push({ pathname: '/messages/plus/lists', params: { listId: id } } as any);
  };

  return (
    <PlusScreen title="Chat-Listen" subtitle="Listen erscheinen als Filter über deinen Chats. Design und Ton einer Liste gelten für alle Chats darin.">
      {p.lists.length ? (
        <>
          <SectionTitle>Deine Listen</SectionTitle>
          <Group>
            {p.lists.map((l, i) => (
              <Row
                key={l.id}
                first={i === 0}
                icon="layers"
                label={l.name}
                value={`${l.conversationIds.length} Chats`}
                onPress={() => router.push({ pathname: '/messages/plus/lists', params: { listId: l.id } } as any)}
              />
            ))}
          </Group>
        </>
      ) : null}
      <SectionTitle>Neue Liste</SectionTitle>
      <View style={styles.newRow}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="z. B. Familie, Verein, Arbeit"
          placeholderTextColor={t.textTertiary}
          onSubmitEditing={create}
          returnKeyType="done"
          style={[styles.input, { backgroundColor: t.groupedBackground, color: t.textPrimary }]}
        />
        <Pressable
          onPress={create}
          accessibilityLabel="Liste anlegen"
          style={[styles.add, { backgroundColor: name.trim() ? t.textPrimary : t.groupedBackground }]}
        >
          <Feather name="plus" size={22} color={name.trim() ? t.background : t.textTertiary} />
        </Pressable>
      </View>
    </PlusScreen>
  );
}

function ListDetail({ listId }: { listId: string }) {
  const router = useRouter();
  const t = useChatTokens();
  const p = useChatPrefs();
  const { conversations } = useMessaging();
  const list = p.lists.find((l) => l.id === listId);
  if (!list) return <PlusScreen title="Liste gelöscht">{null}</PlusScreen>;

  const remove = () => {
    updateChatPrefs((s) => ({
      lists: s.lists.filter((l) => l.id !== listId),
      focus: s.focus.filter((f) => f.listId !== listId),
    }));
    router.back();
  };

  return (
    <PlusScreen title={list.name}>
      <Group>
        <Row
          first
          icon="droplet"
          label="Design"
          value={list.theme ? CHAT_THEMES.find((x) => x.id === list.theme)?.name : 'Wie überall'}
          onPress={() => router.push({ pathname: '/messages/plus/theme', params: { listId } } as any)}
        />
        <Row
          icon="bell"
          label="Ton"
          value={list.sound ? CHAT_SOUNDS.find((x) => x.id === list.sound)?.name : 'Wie überall'}
          onPress={() => router.push({ pathname: '/messages/plus/sounds', params: { listId } } as any)}
        />
      </Group>
      <SectionTitle>Chats in dieser Liste</SectionTitle>
      {conversations.length === 0 ? (
        <Text style={[plusStyles.hint, { color: t.textSecondary }]}>Noch keine Chats.</Text>
      ) : (
        conversations.map((c) => {
          const name = safeDisplayName(c.peerName, c.peerUsername);
          const inList = list.conversationIds.includes(c.id);
          return (
            <Pressable
              key={c.id}
              onPress={() => toggleInList(listId, c.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: inList }}
              accessibilityLabel={name}
              style={({ pressed }) => [styles.member, pressed && { opacity: 0.6 }]}
            >
              <UserAvatarWithFrame
                size={40}
                radius={14}
                uri={c.peerAvatarUrl}
                fallbackInitial={(name[0] || '?').toUpperCase()}
                frameAssetUrl={null}
              />
              <Text style={[styles.memberName, { color: t.textPrimary }]} numberOfLines={1}>
                {name}
              </Text>
              <View
                style={[
                  styles.check,
                  inList ? { backgroundColor: t.link, borderColor: t.link } : { borderColor: t.separator },
                ]}
              >
                {inList ? <Feather name="check" size={16} color="#fff" /> : null}
              </View>
            </Pressable>
          );
        })
      )}
      <View style={{ height: 24 }} />
      <Group>
        <Row first icon="trash-2" label="Liste löschen" destructive onPress={remove} chevron={false} />
      </Group>
    </PlusScreen>
  );
}

const styles = StyleSheet.create({
  newRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 18, alignItems: 'center' },
  input: { flex: 1, height: 50, borderRadius: 25, paddingHorizontal: 18, fontSize: 17, fontFamily: chatFont.regular },
  add: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 8 },
  memberName: { flex: 1, fontSize: 17, fontFamily: chatFont.regular },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
