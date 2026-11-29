import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { PlusScreen, Group, Row, SectionTitle } from '@/components/messages/plus/PlusScreen';
import { ChatPlusOnboardingSheet } from '@/components/messages/plus/ChatPlusOnboardingSheet';
import { GlassCircleButton } from '@/components/chat/GlassCircleButton';
import { useChatTokens } from '@/components/chat/tokens';
import { useChatPrefs, activeSchedules, MAX_PINNED } from '@/lib/chat-plus/prefs';
import { CHAT_SOUNDS, CHAT_THEMES, APP_ICONS } from '@/lib/chat-plus/catalog';

export default function ChatPlusSettings() {
  const router = useRouter();
  const t = useChatTokens();
  const p = useChatPrefs();
  const [tour, setTour] = useState(false);
  const go = (path: string) => () => router.push(path as any);
  const active = activeSchedules(p).length;

  return (
    <PlusScreen
      title="Chat-Einstellungen"
      subtitle="Mach deine Chats zu deinen Chats."
      right={
        <GlassCircleButton accessibilityLabel="Neue Funktionen ansehen" onPress={() => setTour(true)}>
          <Feather name="star" size={20} color={t.icon} />
        </GlassCircleButton>
      }
    >
      <SectionTitle>Aussehen</SectionTitle>
      <Group>
        <Row first icon="droplet" label="Chat-Design" value={CHAT_THEMES.find((x) => x.id === p.theme)?.name} onPress={go('/messages/plus/theme')} />
        <Row icon="grid" label="App-Symbol" value={APP_ICONS.find((x) => x.id === p.appIcon)?.name} onPress={go('/messages/plus/icon')} />
        <Row icon="smile" label="Röbel-Sticker" value="12 kostenlos" onPress={go('/messages/plus/stickers')} />
      </Group>

      <SectionTitle>Benachrichtigungen</SectionTitle>
      <Group>
        <Row first icon="bell" label="Töne" value={CHAT_SOUNDS.find((x) => x.id === p.sound)?.name} onPress={go('/messages/plus/sounds')} />
        <Row icon="moon" label="Fokuszeiten" value={active ? 'Aktiv' : p.focus.length ? `${p.focus.length}` : 'Aus'} onPress={go('/messages/plus/focus')} />
      </Group>

      <SectionTitle>Ordnen</SectionTitle>
      <Group>
        <Row first icon="layers" label="Chat-Listen" value={p.lists.length ? `${p.lists.length}` : undefined} onPress={go('/messages/plus/lists')} />
        <Row icon="map-pin" label="Angepinnte Chats" value={`${p.pinned.length} / ${MAX_PINNED}`} chevron={false} />
        <Row icon="heart" label="Standard-Reaktionen" value={p.reactions.join(' ')} onPress={go('/messages/plus/reactions')} />
      </Group>

      {tour ? <ChatPlusOnboardingSheet onClose={() => setTour(false)} /> : null}
    </PlusScreen>
  );
}
