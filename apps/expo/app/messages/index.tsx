import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  RefreshControl,
  Linking,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useActiveAccount } from 'thirdweb/react';
import { Feather } from '@expo/vector-icons';
import { useMessaging } from '@/context/MessagingContext';
import { useRequireAuth } from '@/context/AuthGateContext';
import ConversationListItem, {
  AVATAR_SIZE,
  AVATAR_RADIUS,
} from '@/components/messages/ConversationListItem';
import ConversationRowSkeleton from '@/components/messages/ConversationRowSkeleton';
import MessagingContactsRow from '@/components/messages/MessagingContactsRow';
import { BlackPillButton } from '@/components/chat/BlackPillButton';
import { GlassCircleButton } from '@/components/chat/GlassCircleButton';
import { chatFont, haloShadow, useChatTokens } from '@/components/chat/tokens';
import { useXmtp } from '@/context/XmtpContext';
import { useAccount } from '@/context/AccountContext';
import { useSnackbar } from '@/context/SnackbarContext';
import { XMTP_PASSKEY_LINK_HINT } from '@/lib/xmtp/passkey-link';
import { useNotificationsContext } from '@/context/NotificationsContext';
import {
  fetchPersonalAccountIdByWallet,
  findOrCreateConversation,
  type ConversationWithLastMessage,
  type MessagingContact,
} from '@/lib/supabase-messages';
import { safeDisplayName } from '@/lib/supabase-messages';
import { ChatSheetsProvider, useChatSheets } from '@/components/chat/ChatSheetsProvider';
import { ChatPlusOnboardingSheet } from '@/components/messages/plus/ChatPlusOnboardingSheet';
import {
  activeSchedules,
  focusFor,
  MAX_PINNED,
  themeIdFor,
  toggleInList,
  togglePinned,
  useChatPrefs,
  useChatPrefsLoaded,
} from '@/lib/chat-plus/prefs';
import { themeColor } from '@/lib/chat-plus/catalog';

type InboxFilter = 'all' | 'unread' | string; // string = list id

function MeckyRow() {
  const router = useRouter();
  const t = useChatTokens();

  return (
    <Pressable
      style={({ pressed }) => [styles.meckyRow, pressed && { backgroundColor: t.chipBackground }]}
      onPress={() => router.push('/messages/mecky' as any)}
      accessibilityRole="button"
      accessibilityLabel="Mecky, dein KI-Assistent"
    >
      <Image
        source={require('@/assets/illustration/mecky/welcome.png')}
        style={[styles.meckyAvatar, { backgroundColor: t.chipBackground }]}
        contentFit="cover"
      />
      <View style={styles.meckyContent}>
        <Text style={[styles.meckyName, { color: t.textPrimary }]}>Mecky</Text>
        <Text style={[styles.meckySubtitle, { color: t.textSecondary }]}>
          Dein KI-Assistent
        </Text>
      </View>
      <View style={[styles.meckyBadge, { backgroundColor: t.chipBackground }]}>
        <Text style={[styles.meckyBadgeText, { color: t.chipText }]}>KI</Text>
      </View>
    </Pressable>
  );
}

/** Floating white card with the soft halo — replaces the old full-width strips. */
function InboxBanner({
  text,
  action,
  busy,
  onPress,
  label,
}: {
  text: string;
  action?: string;
  busy?: boolean;
  onPress: () => void;
  label: string;
}) {
  const t = useChatTokens();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.banner,
        { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.98 : 1 }] },
        haloShadow(t),
      ]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.bannerText, { color: t.textPrimary }]}>{text}</Text>
      {busy ? (
        <ActivityIndicator size="small" color={t.textPrimary} />
      ) : action ? (
        <Text style={[styles.bannerAction, { color: t.link }]}>{action}</Text>
      ) : null}
    </Pressable>
  );
}

export default function MessagesScreen() {
  return (
    <ChatSheetsProvider>
      <MessagesInbox />
    </ChatSheetsProvider>
  );
}

/** Filter chips over the chat list: Alle · Ungelesen · the user's chat lists · "+". */
function FilterChips({
  value,
  onChange,
  lists,
  onAdd,
}: {
  value: InboxFilter;
  onChange: (v: InboxFilter) => void;
  lists: { id: string; name: string }[];
  onAdd: () => void;
}) {
  const t = useChatTokens();
  const items = [{ id: 'all', name: 'Alle' }, { id: 'unread', name: 'Ungelesen' }, ...lists];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Pressable
            key={it.id}
            onPress={() => onChange(it.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.chip, { backgroundColor: on ? t.textPrimary : t.chipBackground }]}
          >
            <Text style={[styles.chipText, { color: on ? t.background : t.chipText }]}>{it.name}</Text>
          </Pressable>
        );
      })}
      <Pressable
        onPress={onAdd}
        accessibilityLabel="Chat-Liste anlegen"
        style={[styles.chip, styles.chipAdd, { backgroundColor: t.chipBackground }]}
      >
        <Feather name="plus" size={16} color={t.chipText} />
      </Pressable>
    </ScrollView>
  );
}

function MessagesInbox() {
  const router = useRouter();
  const t = useChatTokens();
  const insets = useSafeAreaInsets();
  const account = useActiveAccount();
  const requireAuth = useRequireAuth();
  const {
    conversations,
    isLoading,
    refreshConversations,
  } = useMessaging();

  const isConnected = !!account;

  // While this device hasn't registered its XMTP inbox yet, a banner offers
  // the one-time "Private Nachrichten aktivieren" — the inbox itself (Supabase
  // rail) works regardless.
  const { activationAvailable, activating, activate, passkeyLinkNeeded } = useXmtp();
  const { activeAccount } = useAccount();
  const { showSnackbar } = useSnackbar();
  const [openingWallet, setOpeningWallet] = useState<string | null>(null);

  const handleActivate = async () => {
    const ok = await activate();
    showSnackbar({
      message: ok ? 'Private Nachrichten aktiviert' : 'Aktivierung derzeit nicht möglich',
    });
  };

  const handleOpenContact = async (contact: MessagingContact) => {
    if (!activeAccount?.id || openingWallet) return;
    setOpeningWallet(contact.wallet);
    try {
      const peerId = await fetchPersonalAccountIdByWallet(contact.wallet);
      if (!peerId || peerId === activeAccount.id) return;
      const convo = await findOrCreateConversation(activeAccount.id, peerId);
      if (convo) router.push(`/messages/${convo.id}` as any);
    } catch (err) {
      console.error('Failed to open contact chat:', err);
      showSnackbar({ message: 'Chat konnte nicht geöffnet werden' });
    } finally {
      setOpeningWallet(null);
    }
  };

  // DM pushes die silently when the OS permission is missing (e.g. a fresh
  // install leaves a stale token linked to the wallet). Opening the inbox is
  // the natural moment to (re-)ask — one OS prompt per visit at most, plus a
  // persistent banner that falls back to the system settings.
  const { permissionStatus, requestPermission } = useNotificationsContext();
  const askedRef = useRef(false);
  useEffect(() => {
    if (!isConnected || permissionStatus === 'granted' || askedRef.current) return;
    askedRef.current = true;
    void requestPermission();
  }, [isConnected, permissionStatus, requestPermission]);

  const handleEnablePush = async () => {
    const ok = await requestPermission();
    if (!ok) Linking.openSettings().catch(() => {});
  };

  // ─── Chat extras: onboarding, pins, lists, focus ───
  const prefs = useChatPrefs();
  const prefsLoaded = useChatPrefsLoaded();
  const { openMenu } = useChatSheets();
  const [showTour, setShowTour] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [revealHidden, setRevealHidden] = useState(false);
  // Re-evaluate focus schedules every minute.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (prefsLoaded && isConnected && !prefs.onboardingSeen) {
      const id = setTimeout(() => setShowTour(true), 600);
      return () => clearTimeout(id);
    }
  }, [prefsLoaded, isConnected, prefs.onboardingSeen]);

  // A filter pointing at a deleted list falls back to "Alle".
  useEffect(() => {
    if (filter !== 'all' && filter !== 'unread' && !prefs.lists.some((l) => l.id === filter)) setFilter('all');
  }, [filter, prefs.lists]);

  const { visible: visibleConversations, hiddenCount } = useMemo(() => {
    let rows = conversations;
    if (filter === 'unread') rows = rows.filter((c) => c.hasUnread);
    else if (filter !== 'all') {
      const list = prefs.lists.find((l) => l.id === filter);
      rows = list ? rows.filter((c) => list.conversationIds.includes(c.id)) : rows;
    }
    const hidden = rows.filter((c) => focusFor(prefs, c.id, now) === 'hide');
    if (!revealHidden) rows = rows.filter((c) => !hidden.includes(c));
    const pinnedRows = prefs.pinned
      .map((id) => rows.find((c) => c.id === id))
      .filter((c): c is ConversationWithLastMessage => !!c);
    const rest = rows.filter((c) => !prefs.pinned.includes(c.id));
    return { visible: [...pinnedRows, ...rest], hiddenCount: hidden.length };
  }, [conversations, filter, prefs, now, revealHidden]);

  const focusNow = activeSchedules(prefs, now);

  const openRowMenu = (item: ConversationWithLastMessage) => {
    const name = safeDisplayName(item.peerName, item.peerUsername);
    const pinned = prefs.pinned.includes(item.id);
    openMenu({
      title: name,
      items: [
        [
          {
            label: pinned ? 'Nicht mehr anpinnen' : 'Anpinnen',
            icon: 'map-pin',
            iconSet: 'feather',
            onPress: () => {
              if (togglePinned(item.id) === 'full') {
                showSnackbar({ message: `Du kannst bis zu ${MAX_PINNED} Chats anpinnen.` });
              }
            },
          },
          {
            label: 'Chat-Design',
            icon: 'droplet',
            iconSet: 'feather',
            onPress: () => router.push({ pathname: '/messages/plus/theme', params: { conversationId: item.id, name } } as any),
          },
          {
            label: 'Ton',
            icon: 'bell',
            iconSet: 'feather',
            onPress: () => router.push({ pathname: '/messages/plus/sounds', params: { conversationId: item.id, name } } as any),
          },
        ],
        [
          ...prefs.lists.map((l) => ({
            label: l.conversationIds.includes(item.id) ? `Aus „${l.name}“ entfernen` : `Zu „${l.name}“ hinzufügen`,
            icon: 'layers',
            iconSet: 'feather' as const,
            onPress: () => toggleInList(l.id, item.id),
          })),
          {
            label: 'Neue Chat-Liste …',
            icon: 'plus',
            iconSet: 'feather',
            onPress: () => router.push('/messages/plus/lists' as any),
          },
        ],
      ],
    });
  };

  const renderConversation = ({ item }: { item: ConversationWithLastMessage }) => (
    <ConversationListItem
      conversation={item}
      onPress={() => router.push(`/messages/${item.id}` as any)}
      onLongPress={() => openRowMenu(item)}
      pinned={prefs.pinned.includes(item.id)}
      muted={focusFor(prefs, item.id, now) !== null}
      accent={themeColor(themeIdFor(prefs, item.id))}
    />
  );

  return (
    <View style={[styles.container, { backgroundColor: t.background }]}>
      {/* Floating controls (Mecky-chat style) */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <GlassCircleButton accessibilityLabel="Zurück" onPress={() => router.back()}>
          <Feather name="chevron-left" size={26} color={t.icon} />
        </GlassCircleButton>
        {isConnected ? (
          <View style={styles.headerRight}>
            <GlassCircleButton
              accessibilityLabel="Chat-Einstellungen"
              onPress={() => router.push('/messages/plus' as any)}
            >
              <Feather name="sliders" size={20} color={t.icon} />
            </GlassCircleButton>
            <GlassCircleButton
              accessibilityLabel="Neue Nachricht"
              onPress={() => router.push('/messages/new' as any)}
            >
              <Feather name="edit-2" size={20} color={t.icon} />
            </GlassCircleButton>
          </View>
        ) : null}
      </View>

      {!isConnected ? (
        <View style={styles.flex}>
          <Text style={[styles.largeTitle, { color: t.textPrimary }]}>Nachrichten</Text>
          <MeckyRow />
          <View style={styles.notConnected}>
            <Text style={[styles.emptyTitle, { color: t.textPrimary }]}>Bitte anmelden</Text>
            <Text style={[styles.emptySubtext, { color: t.textSecondary }]}>
              Melde dich an, um Nachrichten zu senden und zu empfangen.
            </Text>
            <BlackPillButton
              label="Anmelden"
              onPress={() => requireAuth(() => {})}
              style={styles.loginButton}
            />
          </View>
        </View>
      ) : (
        <FlatList
          data={visibleConversations}
          keyExtractor={(item) => item.id}
          renderItem={renderConversation}
          ListHeaderComponent={
            <>
              <Text style={[styles.largeTitle, { color: t.textPrimary }]}>Nachrichten</Text>
              {activationAvailable && (
                <InboxBanner
                  text="Ende-zu-Ende-verschlüsselte Nachrichten"
                  action="Aktivieren"
                  busy={activating}
                  onPress={handleActivate}
                  label="Private Nachrichten aktivieren"
                />
              )}
              {passkeyLinkNeeded && (
                // Passkey session on a migrated account: the E2E rail waits for the Safe
                // link; the Supabase rail keeps working.
                <InboxBanner
                  text={XMTP_PASSKEY_LINK_HINT}
                  onPress={() => router.push('/settings/passkey' as any)}
                  label="Nachrichten auf Passkey übertragen"
                />
              )}
              {permissionStatus !== 'granted' && (
                <InboxBanner
                  text="Push-Benachrichtigungen sind aus"
                  action="Aktivieren"
                  onPress={handleEnablePush}
                  label="Push-Benachrichtigungen aktivieren"
                />
              )}
              <MessagingContactsRow onPress={handleOpenContact} openingWallet={openingWallet} />
              <FilterChips
                value={filter}
                onChange={setFilter}
                lists={prefs.lists}
                onAdd={() => router.push('/messages/plus/lists' as any)}
              />
              {focusNow.length > 0 ? (
                <Pressable
                  onPress={() => setRevealHidden((v) => !v)}
                  disabled={hiddenCount === 0 && !revealHidden}
                  style={[styles.focusPill, { backgroundColor: t.chipBackground }]}
                  accessibilityRole="button"
                >
                  <Feather name="moon" size={15} color={t.chipText} />
                  <Text style={[styles.focusText, { color: t.chipText }]} numberOfLines={1}>
                    {focusNow.map((f) => f.name).join(', ')}
                    {hiddenCount > 0
                      ? revealHidden
                        ? ' · ausgeblendete wieder verstecken'
                        : ` · ${hiddenCount} ${hiddenCount === 1 ? 'Chat' : 'Chats'} ausgeblendet`
                      : ' · Chats stumm'}
                  </Text>
                </Pressable>
              ) : null}
              {filter === 'all' ? <MeckyRow /> : null}
            </>
          }
          refreshControl={
            <RefreshControl
              refreshing={isLoading && conversations.length > 0}
              onRefresh={refreshConversations}
              tintColor={t.textSecondary}
            />
          }
          ListEmptyComponent={
            isLoading ? (
              <View>
                {Array.from({ length: 5 }).map((_, i) => (
                  <ConversationRowSkeleton key={i} />
                ))}
              </View>
            ) : filter !== 'all' && conversations.length > 0 ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: t.textPrimary }]}>
                  {filter === 'unread' ? 'Alles gelesen' : 'Diese Liste ist leer'}
                </Text>
                <Text style={[styles.emptySubtext, { color: t.textSecondary }]}>
                  {filter === 'unread'
                    ? 'Neue Nachrichten erscheinen hier.'
                    : 'Halte einen Chat gedrückt, um ihn zur Liste hinzuzufügen.'}
                </Text>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: t.textPrimary }]}>Keine Nachrichten</Text>
                <Text style={[styles.emptySubtext, { color: t.textSecondary }]}>
                  Tippe oben rechts auf den Stift, um zu starten.
                </Text>
              </View>
            )
          }
          contentContainerStyle={{
            paddingTop: insets.top + 8 + 44 + 4,
            paddingBottom: insets.bottom + 32,
          }}
        />
      )}
      {showTour ? <ChatPlusOnboardingSheet onClose={() => setShowTour(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
    paddingTop: 64,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  headerRight: { flexDirection: 'row', gap: 10 },
  chips: { paddingHorizontal: 18, paddingVertical: 8, gap: 8 },
  chip: { height: 34, borderRadius: 17, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center' },
  chipAdd: { width: 34, paddingHorizontal: 0 },
  chipText: { fontSize: 15, fontFamily: chatFont.medium },
  focusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 18,
    marginTop: 4,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  focusText: { flex: 1, fontSize: 14, fontFamily: chatFont.medium },
  largeTitle: {
    fontSize: 30,
    fontFamily: chatFont.bold,
    letterSpacing: -0.6,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 6,
  },
  meckyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 15,
  },
  meckyAvatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_RADIUS,
    borderCurve: 'continuous',
  },
  meckyContent: {
    flex: 1,
    gap: 4,
  },
  meckyName: {
    fontSize: 17,
    fontFamily: chatFont.medium,
    letterSpacing: -0.2,
  },
  meckySubtitle: {
    fontSize: 16,
    fontFamily: chatFont.regular,
  },
  meckyBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  meckyBadgeText: {
    fontSize: 12,
    fontFamily: chatFont.semiBold,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 18,
    marginVertical: 6,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 22,
    gap: 12,
  },
  bannerText: {
    flex: 1,
    fontSize: 15,
    fontFamily: chatFont.regular,
  },
  bannerAction: {
    fontSize: 15,
    fontFamily: chatFont.semiBold,
  },
  notConnected: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  loginButton: {
    marginTop: 24,
    alignSelf: 'stretch',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 40,
    paddingTop: 60,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: chatFont.medium,
    marginBottom: 6,
  },
  emptySubtext: {
    fontSize: 15,
    fontFamily: chatFont.regular,
    textAlign: 'center',
  },
});
