import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { PlusScreen, Group, Row, SectionTitle } from '@/components/messages/plus/PlusScreen';
import { ThemePreview } from '@/components/messages/plus/ThemePreview';
import { ColorGrid } from '@/components/messages/plus/ColorGrid';
import { useChatPrefs, updateChatPrefs, themeIdFor } from '@/lib/chat-plus/prefs';
import { themeColor } from '@/lib/chat-plus/catalog';

/** Global chat design, or — with ?conversationId= / ?listId= — the design of one chat or list. */
export default function ThemeScreen() {
  const { conversationId, listId, name } = useLocalSearchParams<{ conversationId?: string; listId?: string; name?: string }>();
  const p = useChatPrefs();
  const list = listId ? p.lists.find((l) => l.id === listId) : undefined;

  const selected = conversationId
    ? p.chatThemes[conversationId] ?? null
    : list
      ? list.theme ?? null
      : p.theme;
  const effective = conversationId ? themeIdFor(p, conversationId) : list ? list.theme ?? p.theme : p.theme;

  const select = (id: string | null) => {
    if (conversationId) {
      updateChatPrefs((s) => {
        const chatThemes = { ...s.chatThemes };
        if (id) chatThemes[conversationId] = id;
        else delete chatThemes[conversationId];
        return { chatThemes };
      });
    } else if (list) {
      updateChatPrefs((s) => ({ lists: s.lists.map((l) => (l.id === list.id ? { ...l, theme: id ?? undefined } : l)) }));
    } else if (id) {
      updateChatPrefs({ theme: id });
    }
  };

  const title = conversationId ? 'Design für diesen Chat' : list ? `Design für „${list.name}“` : 'Chat-Design';
  return (
    <PlusScreen
      title={title}
      subtitle={
        conversationId
          ? `Nur für den Chat mit ${name ?? 'dieser Person'}. Die andere Person sieht ihre eigenen Farben.`
          : list
            ? 'Gilt für alle Chats in dieser Liste.'
            : 'Deine eigenen Nachrichten erscheinen in dieser Farbe. Nur du siehst dein Design.'
      }
    >
      <ThemePreview color={themeColor(effective)} wallpaper={p.wallpaper} />
      <ColorGrid
        selected={selected}
        onSelect={select}
        inheritLabel={conversationId || list ? 'Wie überall' : undefined}
      />
      {!conversationId && !list ? (
        <>
          <SectionTitle>Hintergrund</SectionTitle>
          <Group>
            <Row first label="Röbel-Muster im Chat" toggle={p.wallpaper} onToggle={(v) => updateChatPrefs({ wallpaper: v })} />
          </Group>
        </>
      ) : null}
    </PlusScreen>
  );
}
