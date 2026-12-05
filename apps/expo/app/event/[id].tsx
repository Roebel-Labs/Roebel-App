import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Linking,
  Pressable,
  FlatList,
  Share,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useActiveAccount } from 'thirdweb/react';
import { SvgXml } from 'react-native-svg';
import { useGoBack } from '@/hooks/useGoBack';
import { UserIcon, CallIcon, ShareIcon, CalendarIcon, ChevronRight } from '@/components/Icons';
import { supabase } from '@/lib/supabase';
import type { Account, EventRecord, EventDateRecord, OrgSubType } from '@/lib/types';
import { currency, formatDate, formatTime, formatLocationFull, getNextUpcomingDate } from '@/lib/utils';
import { useSnackbar } from '@/context/SnackbarContext';
import CollapsingHeroScreen from '@/components/detail/CollapsingHeroScreen';
import { DETAIL_HEADER_BAR } from '@/components/detail/collapseRanges';
import EventWeatherWidget from '@/components/EventWeatherWidget';
import EventLocationMap from '@/components/EventLocationMap';
import ImageZoomModal from '@/components/ImageZoomModal';
import { logEvent, logCalendarSave } from '@/lib/firebase';
import { requestCalendarPermission, saveEventToCalendar } from '@/lib/calendar';
import { useTheme } from '@/context/ThemeContext';
import { useUser } from '@/context/UserContext';
import { useInterest } from '@/context/InterestContext';
import { useInterestPreviews } from '@/hooks/useInterestPreviews';
import YouTubeEmbed from '@/components/YouTubeEmbed';
import ExperienceSection, { type ExperienceSectionHandle } from '@/components/events/ExperienceSection';
import ExperienceComposerModal from '@/components/events/ExperienceComposerModal';
import InterestCTA, { INTEREST_CTA_HEIGHT } from '@/components/InterestCTA';
import InterestOrbs from '@/components/InterestOrbs';
import InterestSocialRow from '@/components/InterestSocialRow';
import HorizontalEventCard from '@/components/HorizontalEventCard';
import EventCancelledScrim from '@/components/EventCancelledScrim';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import MeckyNotFound from '@/components/MeckyNotFound';
import { QualityStampSection } from '@/components/QualityStampSection';
import { useEventDetail } from '@/hooks/useDetailQueries';
import { trackEventOpen } from '@/lib/queries/detailQueries';
import { fetchAccountById } from '@/lib/supabase-accounts';
import { fontFamily } from '@/constants/theme';
import * as ImagePicker from 'expo-image-picker';
import { useRequireAuth } from '@/context/AuthGateContext';
import { submitEventPoster } from '@/lib/poster-submissions';
import { POSTER_ASPECT_RATIO } from '@/constants/poster';
import { isTicketSalesEnabled } from '@/lib/supabase-app-settings';
import { fetchTicketTypes, formatCents, type TicketTypeRow } from '@/lib/tickets';
import { useLiveShowForEvent } from '@/lib/live';
import LiveEventMedia, { isStreaming, useEventLiveShow } from '@/components/live/LiveEventMedia';
import { useAccount } from '@/context/AccountContext';
import { useCredentialsGate } from '@/lib/credreg/gate';
import EventBadgeOrganiser from '@/components/credentials/EventBadgeOrganiser';
import EventBadgeAttendee from '@/components/credentials/EventBadgeAttendee';
import { trackEvent } from '@/lib/analytics/track';

const EVENT_PUBLISHER_SUB_TYPE_LABELS: Record<OrgSubType, string> = {
  verein: '🏛️ Verein',
  restaurant: '🍽️ Restaurant',
  stadt: '🏛️ Stadt',
  fraktion: '📋 Fraktion',
  unternehmen: '🏢 Unternehmen',
  journalist: '📝 Journalist:in',
};

const GUTTER = 16;
const FLYER_RADIUS = 12;
/** How much of the screen a very tall flyer may take before it shrinks. */
const FLYER_MAX_HEIGHT_RATIO = 0.6;
/** Below the flyer: the sheet overlap (24) + breathing room for the orbs. */
const HERO_BOTTOM_SPACE = 52;

const PlayIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = "#ffffff" }) => {
  const svgXml = `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M18.8906 12.846C18.5371 14.189 16.8667 15.138 13.5257 17.0361C10.296 18.8709 8.6812 19.7884 7.37983 19.4196C6.8418 19.2671 6.35159 18.9776 5.95624 18.5787C5 17.6139 5 15.7426 5 12C5 8.2574 5 6.3861 5.95624 5.42132C6.35159 5.02245 6.8418 4.73288 7.37983 4.58042C8.6812 4.21165 10.296 5.12907 13.5257 6.96393C16.8667 8.86197 18.5371 9.811 18.8906 11.154C19.0365 11.7084 19.0365 12.2916 18.8906 12.846Z" fill="${color}" stroke="${color}" stroke-width="1.5" stroke-linejoin="round"/>
    </svg>
  `;
  return <SvgXml xml={svgXml} />;
};

const OrganizerPhoneButton: React.FC<{ phone: string; color: string }> = ({ phone, color }) => (
  <Pressable
    onPress={() => Linking.openURL(`tel:${phone}`)}
    hitSlop={10}
    style={({ pressed }) => [styles.organizerAction, pressed && styles.pressed]}
    accessibilityRole="button"
    accessibilityLabel={`${phone} anrufen`}
  >
    <CallIcon size={22} color={color} strokeWidth={1.5} />
  </Pressable>
);

export default function EventDetails() {
  const { id, experienceId } = useLocalSearchParams<{ id: string; experienceId?: string }>();
  const router = useRouter();
  const goBack = useGoBack();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const liveSlug = useLiveShowForEvent(typeof id === 'string' ? id : null);
  const liveShow = useEventLiveShow(typeof id === 'string' ? id : null);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { event, isLoading, notFound } = useEventDetail(typeof id === 'string' ? id : undefined);
  const [moreEvents, setMoreEvents] = useState<EventRecord[]>([]);
  const [eventDates, setEventDates] = useState<EventDateRecord[]>([]);
  const [publisherAccount, setPublisherAccount] = useState<Account | null>(null);
  const [imageZoomVisible, setImageZoomVisible] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  // The flyer is shown uncropped at its own ratio; A4 until the image reports its size.
  const [flyerAspect, setFlyerAspect] = useState(POSTER_ASPECT_RATIO);
  const [ticketTypes, setTicketTypes] = useState<TicketTypeRow[]>([]);
  const [salesEnabled, setSalesEnabled] = useState(false);
  const { showSnackbar } = useSnackbar();
  const requireAuth = useRequireAuth();
  const [posterSubmitting, setPosterSubmitting] = useState(false);
  const [posterSubmitted, setPosterSubmitted] = useState(false);
  const { user } = useUser();
  const activeAccount = useActiveAccount();
  const { activeAccount: activeOrg, roleInActiveAccount } = useAccount();
  const credentialsGate = useCredentialsGate();
  const { loadPreviews } = useInterest();
  const scrollRef = useRef<ScrollView>(null);
  const experienceSectionRef = useRef<ExperienceSectionHandle>(null);

  // Count + avatars for the orbs and the social row; forced so a stale rail
  // preview never hides someone who just joined.
  useEffect(() => {
    if (id) loadPreviews([id], { force: true });
  }, [id, loadPreviews]);
  useInterestPreviews(moreEvents);

  // Ticket CTA: only fetched when the citizen-side sales gate is on, and
  // only rendered once there's at least one active ticket type to sell.
  useEffect(() => {
    let cancelled = false;
    async function loadTickets() {
      const enabled = await isTicketSalesEnabled();
      if (cancelled) return;
      setSalesEnabled(enabled);
      if (!enabled || !id) return;
      const types = await fetchTicketTypes(id);
      if (!cancelled) setTicketTypes(types);
    }
    loadTickets();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (id) trackEvent({ objectType: 'event', objectId: String(id), metric: 'view', surface: 'event' });
  }, [id]);

  const handleShare = async () => {
    if (!event) return;

    try {
      await Share.share({
        message: `${event.title}\n\n${event.location ? `📍 ${event.location}\n` : ''}https://www.roebel.app/events/${id}`,
        title: event.title,
      });
      logEvent('share_event', { event_id: event.id, event_title: event.title });
      trackEvent({ objectType: 'event', objectId: event.id, metric: 'share', surface: 'share_sheet' });
    } catch (error) {
      console.error('Error sharing event:', error);
    }
  };

  const handleSaveToCalendar = async () => {
    if (!event) return;

    try {
      const granted = await requestCalendarPermission();
      if (!granted) {
        showSnackbar({
          message: 'Kalender-Zugriff wurde nicht erlaubt',
          duration: 4000,
        });
        return;
      }

      const dateToSave = eventDates.length > 0
        ? getNextUpcomingDate(eventDates.map(d => d.date)) || event.date
        : event.date;

      await saveEventToCalendar({
        title: event.title,
        description: event.description,
        date: dateToSave,
        time: event.time,
        endTime: event.end_time,
        location: event.location,
      });

      logCalendarSave(event.id, event.title);

      showSnackbar({
        message: 'Zum Kalender hinzugefügt',
        duration: 4000,
      });
    } catch (error) {
      console.error('Error saving to calendar:', error);
      showSnackbar({
        message: 'Fehler beim Speichern in den Kalender',
        duration: 4000,
      });
    }
  };

  // View tracking: once per event per session (guarded inside trackEventOpen).
  useEffect(() => {
    if (event) trackEventOpen(event, activeAccount?.address);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, activeAccount?.address]);

  // Secondary data fills in progressively once the event is known.
  const eventId = event?.id;
  const eventAccountId = event?.account_id;
  const eventCategory = event?.category;
  // Ortis: "Weitere Veranstaltungen" stay in the event's own place.
  const eventPlace = event?.place_ags;
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    setEventDates([]);
    setMoreEvents([]);

    // Publisher account (org that created the event) so the organizer row can link to a public org profile.
    if (eventAccountId) {
      fetchAccountById(eventAccountId)
        .then((acc) => {
          if (!cancelled) setPublisherAccount(acc);
        })
        .catch(() => {});
    } else {
      setPublisherAccount(null);
    }

    (async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayString = today.toISOString().split('T')[0];

      // Event dates for recurring events
      const { data: datesData } = await supabase
        .from('event_dates')
        .select('*')
        .eq('event_id', eventId)
        .eq('is_cancelled', false)
        .gte('date', todayString)
        .order('date', { ascending: true });
      if (cancelled) return;
      if (datesData) setEventDates(datesData as EventDateRecord[]);

      // More events (same category if available), only today or later
      let moreEventsQuery = supabase
        .from('events')
        .select('*')
        .in('status', ['approved', 'seeded'])
        .neq('id', eventId)
        .gte('date', todayString)
        .order('date', { ascending: true })
        .limit(5);
      if (eventPlace) moreEventsQuery = moreEventsQuery.eq('place_ags', eventPlace);
      if (eventCategory) moreEventsQuery = moreEventsQuery.eq('category', eventCategory);

      const { data: moreEventsData, error: moreEventsError } = await moreEventsQuery;
      if (cancelled) return;
      if (!moreEventsError && moreEventsData) {
        setMoreEvents(moreEventsData as EventRecord[]);
      } else {
        let fallbackQuery = supabase
          .from('events')
          .select('*')
          .in('status', ['approved', 'seeded'])
          .neq('id', eventId)
          .gte('date', todayString)
          .order('date', { ascending: true })
          .limit(5);
        if (eventPlace) fallbackQuery = fallbackQuery.eq('place_ags', eventPlace);
        const { data: fallbackData } = await fallbackQuery;
        if (!cancelled && fallbackData) setMoreEvents(fallbackData as EventRecord[]);
      }
    })().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [eventId, eventAccountId, eventCategory, eventPlace]);

  if (isLoading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <CollapsingHeroScreen
          heroHeight={insets.top + DETAIL_HEADER_BAR + Math.round(screenWidth * 1.1)}
          onBack={goBack}
          loading
        />
      </>
    );
  }
  if (!event || notFound) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <MeckyNotFound title="Veranstaltung nicht gefunden" />
      </View>
    );
  }

  // Determine which date to display
  const displayDate = eventDates.length > 0
    ? getNextUpcomingDate(eventDates.map(d => d.date)) || event.date
    : event.date;
  const isRecurring = event.is_recurring && eventDates.length > 1;
  const startTime = formatTime(event.time);
  const endTime = formatTime(event.end_time);
  const whenLine =
    formatDate(displayDate) +
    (startTime ? ` • ${startTime}${endTime ? ` – ${endTime}` : ''} Uhr` : '');
  const priceLine = event.ticket_price == null ? null : currency(event.ticket_price);
  const minTicketPrice = ticketTypes.length > 0 ? Math.min(...ticketTypes.map((t) => t.price_cents)) : 0;
  // Events with a live room (live_shows row) open the app-native player; the YouTube embed stays for the rest.
  const showLivestream = !liveSlug && !!(event.livestream_active && event.livestream_url);
  const hasAmbient = !!event.image_url;

  // Flyer box: full width inside the gutters unless that would make a tall
  // poster exceed FLYER_MAX_HEIGHT_RATIO of the screen.
  const maxFlyerWidth = screenWidth - GUTTER * 2;
  const flyerWidth = Math.min(maxFlyerWidth, screenHeight * FLYER_MAX_HEIGHT_RATIO * flyerAspect);
  const flyerHeight = flyerWidth / flyerAspect;

  const mediaHeight = liveSlug || showLivestream ? (maxFlyerWidth * 9) / 16 : flyerHeight;
  // Hero = ambient blur with the uncropped flyer; room for the header bar on
  // top and the sheet overlap + orbs below.
  const heroHeight = Math.round(insets.top + DETAIL_HEADER_BAR + 4 + mediaHeight + HERO_BOTTOM_SPACE);
  const hostName = publisherAccount?.name ?? event.organizer_name;
  const hostAvatar = publisherAccount?.avatar_url ?? null;
  const hostIsOrg = publisherAccount?.account_type === 'organisation';
  const publisherId = publisherAccount?.id;
  // Organiser list: the publishing org (links to its profile) plus the
  // free-text organiser name when it names someone else.
  const showPublisherRow = !!publisherAccount && hostIsOrg;
  const showOrganizerRow =
    !!event.organizer_name &&
    (!showPublisherRow ||
      event.organizer_name.trim().toLowerCase() !== publisherAccount?.name?.trim().toLowerCase());

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <CollapsingHeroScreen
        scrollRef={scrollRef}
        heroHeight={heroHeight}
        imageUri={event.image_url || null}
        heroBackgroundColor={colors.background}
        tone={hasAmbient ? 'dark' : 'auto'}
        renderHero={() => (
          <View style={StyleSheet.absoluteFill}>
            {hasAmbient && event.image_url ? (
              <AmbientBackdrop uri={event.image_url} height={heroHeight} fadeRatio={0.3} />
            ) : null}
            <View style={[styles.hero, { paddingTop: insets.top + DETAIL_HEADER_BAR + 4 }]}>
              {liveSlug ? (
                // Live room: the stream on top (flyer + start time until it goes live); a tap opens the live room.
                <View style={[styles.flyerWrap, { width: maxFlyerWidth }]}>
                  <Pressable
                    onPress={() => router.push({ pathname: '/live/[slug]' as any, params: { slug: liveSlug } })}
                    style={[styles.liveBox, { height: (maxFlyerWidth * 9) / 16 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Livestream öffnen"
                  >
                    {event.image_url ? (
                      <Image source={{ uri: event.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                    ) : null}
                    <View style={styles.liveScrim} />
                    <View style={styles.liveCenter}>
                      <View style={styles.livePlay}>
                        <PlayIcon size={26} color="#111" />
                      </View>
                      <Text style={styles.liveLabel}>
                        {liveShow?.status === 'live'
                          ? 'Livestream ansehen'
                          : liveShow?.starts_at
                            ? `Livestream ab ${new Date(liveShow.starts_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })} Uhr`
                            : 'Livestream'}
                      </Text>
                    </View>
                    {isStreaming(liveShow) ? <LiveEventMedia show={liveShow} large /> : null}
                  </Pressable>
                </View>
              ) : showLivestream ? (
                <View style={[styles.flyerWrap, { width: maxFlyerWidth }]}>
                  <View style={styles.flyer}>
                    <YouTubeEmbed
                      youtubeUrl={event.livestream_url as string}
                      height={maxFlyerWidth * 9 / 16}
                      borderRadius={FLYER_RADIUS}
                    />
                  </View>
                </View>
              ) : (
                <View style={[styles.flyerWrap, { width: flyerWidth, height: flyerHeight }]}>
                  <Pressable
                    onPress={() => setImageZoomVisible(true)}
                    disabled={!event.image_url}
                    style={[styles.flyer, { backgroundColor: colors.cardPlaceholder }]}
                    accessibilityRole="imagebutton"
                    accessibilityLabel="Flyer vergrößern"
                  >
                    {event.image_url ? (
                      <Image
                        source={{ uri: event.image_url }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        cachePolicy="memory-disk"
                        transition={200}
                        priority="high"
                        accessibilityIgnoresInvertColors
                        onLoad={(e) => {
                          const { width, height } = e.source;
                          if (width && height) setFlyerAspect(width / height);
                        }}
                      />
                    ) : null}
                    {event.is_cancelled && <EventCancelledScrim radius={FLYER_RADIUS} />}
                  </Pressable>
                  <InterestOrbs eventId={id as string} />
                </View>
              )}
            </View>
          </View>
        )}
        title={event.title}
        onBack={goBack}
        actions={[
          {
            key: 'share',
            accessibilityLabel: 'Veranstaltung teilen',
            onPress: handleShare,
            renderIcon: (c) => <ShareIcon size={20} color={c} />,
          },
        ]}
        contentContainerStyle={{ paddingBottom: INTEREST_CTA_HEIGHT + insets.bottom + 48 }}
      >
        <View style={styles.headerBlock}>
          <View style={styles.hostRow}>
            <Pressable
              onPress={
                hostIsOrg && publisherId
                  ? () => router.push({ pathname: '/account/[id]' as any, params: { id: publisherId } })
                  : undefined
              }
              disabled={!hostIsOrg}
              style={({ pressed }) => [styles.host, pressed && styles.pressed]}
              accessibilityRole={hostIsOrg ? 'button' : undefined}
              accessibilityLabel={hostIsOrg ? `Profil von ${hostName} öffnen` : undefined}
            >
              {hostAvatar ? (
                <Image
                  source={{ uri: hostAvatar }}
                  style={[styles.hostAvatar, { backgroundColor: colors.cardPlaceholder }]}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View style={[styles.hostAvatar, styles.hostAvatarFallback, { backgroundColor: colors.surfaceSecondary }]}>
                  <UserIcon size={14} color={colors.tabIconActive} strokeWidth={1.5} />
                </View>
              )}
              <Text style={[styles.hostName, { color: colors.textPrimary }]} numberOfLines={1}>
                {hostName}
              </Text>
            </Pressable>
            <Pressable
              onPress={handleSaveToCalendar}
              hitSlop={8}
              style={({ pressed }) => [styles.chromeBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Zum Kalender hinzufügen"
            >
              <CalendarIcon size={22} color={colors.textPrimary} strokeWidth={1.5} />
            </Pressable>
          </View>

          <Text style={[styles.title, { color: colors.textPrimary }]}>{event.title}</Text>

          <Pressable
            onPress={() => router.push(`/location?selectedEventId=${event.id}`)}
            hitSlop={4}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityRole="button"
            accessibilityLabel="Ort auf der Karte anzeigen"
          >
            <Text style={[styles.place, { color: colors.textPrimary }]} numberOfLines={2}>
              {formatLocationFull(event.location)}
            </Text>
          </Pressable>
          <Text style={[styles.when, { color: colors.textSecondary }]}>{whenLine}</Text>
          {isRecurring && (
            <Pressable
              onPress={() => router.push(`/event/${id}/dates`)}
              hitSlop={4}
              style={({ pressed }) => [styles.allDatesLink, pressed && styles.pressed]}
            >
              <Text style={[styles.allDatesText, { color: colors.primary }]}>
                Alle {eventDates.length} Termine anzeigen
              </Text>
              <ChevronRight size={14} color={colors.primary} />
            </Pressable>
          )}
          {priceLine && (
            <Text style={[styles.when, { color: colors.textSecondary }]}>
              {priceLine === 'Kostenlos' ? priceLine : `Eintritt ${priceLine}`}
            </Text>
          )}

          {salesEnabled && !event.is_cancelled && ticketTypes.length > 0 && (
            <Pressable
              onPress={() => router.push({ pathname: '/event/[id]/tickets' as any, params: { id } })}
              style={({ pressed }) => [styles.ticketCta, { backgroundColor: colors.primary }, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.ticketCtaText}>
                {minTicketPrice === 0 ? 'Platz sichern' : `Tickets ab ${formatCents(minTicketPrice)}`}
              </Text>
            </Pressable>
          )}

          <InterestSocialRow eventId={id as string} style={styles.socialRow} />
        </View>

        <View style={styles.sections}>
          {credentialsGate === true && typeof id === 'string' ? (
            event.account_id &&
            activeOrg?.id === event.account_id &&
            (roleInActiveAccount === 'owner' || roleInActiveAccount === 'admin') ? (
              <EventBadgeOrganiser eventId={id} orgAccountId={event.account_id} />
            ) : (
              <EventBadgeAttendee eventId={id} />
            )
          ) : null}
          {liveSlug ? (
            <Pressable
              style={[styles.livestreamCta, { backgroundColor: colors.primary }]}
              onPress={() => router.push({ pathname: '/live/[slug]' as any, params: { slug: liveSlug } })}
              accessibilityRole="button"
            >
              <PlayIcon size={20} color={colors.onPrimary} />
              <Text style={[styles.livestreamCtaText, { color: colors.onPrimary }]}>Live ansehen</Text>
            </Pressable>
          ) : null}
          {showLivestream && (
            <Pressable
              style={[styles.livestreamCta, { backgroundColor: colors.primary }]}
              onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
            >
              <PlayIcon size={20} color={colors.onPrimary} />
              <Text style={[styles.livestreamCtaText, { color: colors.onPrimary }]}>Livestream ansehen</Text>
            </Pressable>
          )}

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Über die Veranstaltung</Text>
            <Text style={[styles.sectionText, { color: colors.textPrimary }]}>
              {event.description || 'Für diese Veranstaltung gibt es noch keine Beschreibung.'}
            </Text>
          </View>

          {event.latitude != null && event.longitude != null && (
            <View style={styles.section}>
              <View style={[styles.listHeader, { borderBottomColor: colors.border }]}>
                <Text style={[styles.listHeaderLabel, { color: colors.textSecondary }]}>Ort</Text>
              </View>
              <EventLocationMap
                latitude={event.latitude}
                longitude={event.longitude}
                label={event.location?.split(',')[0]?.trim() || null}
                eventId={event.id}
                horizontalInset={GUTTER * 2}
              />
            </View>
          )}

          {/* Weather Widget - Only shows if event is within 10 days */}
          <View style={styles.section}>
            <EventWeatherWidget
              date={event.date}
              latitude={event.latitude}
              longitude={event.longitude}
            />
          </View>

          {/* A real flyer for crawled events / events without an image: goes live after admin review. */}
          {(event.status === 'seeded' || !event.image_url) && (
            <Pressable
              disabled={posterSubmitting || posterSubmitted}
              onPress={() =>
                requireAuth(async () => {
                  const picked = await ImagePicker.launchImageLibraryAsync({
                    mediaTypes: ['images'],
                    allowsEditing: false,
                    quality: 0.9,
                  });
                  if (picked.canceled || !picked.assets[0]) return;
                  setPosterSubmitting(true);
                  try {
                    await submitEventPoster({
                      eventId: event.id,
                      imageUri: picked.assets[0].uri,
                      walletAddress: activeAccount?.address ?? null,
                    });
                    setPosterSubmitted(true);
                    showSnackbar({ message: 'Danke! Dein Plakat wird geprüft und dann angezeigt.', duration: 4000 });
                  } catch (e) {
                    console.warn('[event] poster submit failed', e);
                    showSnackbar({ message: 'Das Plakat konnte nicht hochgeladen werden.', duration: 4000 });
                  } finally {
                    setPosterSubmitting(false);
                  }
                })
              }
              style={({ pressed }) => [styles.section, styles.posterSubmit, { borderColor: colors.border }, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={[styles.posterSubmitTitle, { color: colors.textPrimary }]}>
                {posterSubmitted
                  ? 'Plakat eingereicht'
                  : posterSubmitting
                    ? 'Wird hochgeladen …'
                    : 'Eigenes Plakat einreichen'}
              </Text>
              <Text style={[styles.posterSubmitHint, { color: colors.textSecondary }]}>
                {posterSubmitted
                  ? 'Wir prüfen es und zeigen es dann statt des aktuellen Bildes.'
                  : 'Du veranstaltest das? Lade dein echtes Plakat oder Flyer hoch.'}
              </Text>
            </Pressable>
          )}

          {/* Ortis town agents: collected from an official public page, not posted by a person. */}
          {event.status === 'seeded' && event.source_url ? (
            <Pressable
              onPress={() => Linking.openURL(event.source_url!)}
              style={({ pressed }) => [styles.section, pressed && styles.pressed]}
              accessibilityRole="link"
            >
              <Text style={[styles.listHeaderLabel, { color: colors.textSecondary }]}>
                Aus öffentlicher Quelle gesammelt · {hostOf(event.source_url)}
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.section}>
            <View style={[styles.listHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.listHeaderLabel, { color: colors.textSecondary }]}>Veranstalter</Text>
              {event.organizer_email ? (
                <Pressable
                  onPress={() => Linking.openURL(`mailto:${event.organizer_email}`)}
                  hitSlop={8}
                  style={({ pressed }) => pressed && styles.pressed}
                  accessibilityRole="link"
                  accessibilityLabel={`E-Mail an ${event.organizer_name}`}
                >
                  <Text style={[styles.listHeaderLabel, { color: colors.textSecondary }]}>Kontakt</Text>
                </Pressable>
              ) : null}
            </View>

            {showPublisherRow && publisherAccount && (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/account/[id]' as any, params: { id: publisherAccount.id } })
                }
                style={({ pressed }) => [styles.organizerRow, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Profil von ${publisherAccount.name} öffnen`}
              >
                {publisherAccount.avatar_url ? (
                  <Image
                    source={{ uri: publisherAccount.avatar_url }}
                    style={[styles.organizerAvatar, { backgroundColor: colors.cardPlaceholder }]}
                    contentFit="cover"
                    accessibilityIgnoresInvertColors
                  />
                ) : (
                  <View style={[styles.organizerAvatar, styles.organizerAvatarFallback, { backgroundColor: colors.surfaceSecondary }]}>
                    <Text style={[styles.organizerInitial, { color: colors.textPrimary }]}>
                      {publisherAccount.name?.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={styles.organizerInfo}>
                  <Text style={[styles.organizerName, { color: colors.textPrimary }]} numberOfLines={1}>
                    {publisherAccount.name}
                  </Text>
                  {publisherAccount.sub_type && (
                    <Text style={[styles.organizerMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                      {EVENT_PUBLISHER_SUB_TYPE_LABELS[publisherAccount.sub_type]}
                    </Text>
                  )}
                </View>
                {!showOrganizerRow && event.organizer_phone ? (
                  <OrganizerPhoneButton phone={event.organizer_phone} color={colors.textSecondary} />
                ) : null}
                <ChevronRight size={20} color={colors.textTertiary} strokeWidth={1.5} />
              </Pressable>
            )}

            {showOrganizerRow && (
              <View style={styles.organizerRow}>
                <View style={[styles.organizerAvatar, styles.organizerAvatarFallback, { backgroundColor: colors.surfaceSecondary }]}>
                  {event.organizer_name ? (
                    <Text style={[styles.organizerInitial, { color: colors.textPrimary }]}>
                      {event.organizer_name.charAt(0).toUpperCase()}
                    </Text>
                  ) : (
                    <UserIcon size={20} color={colors.tabIconActive} strokeWidth={1.5} />
                  )}
                </View>
                <Text style={[styles.organizerName, styles.organizerInfo, { color: colors.textPrimary }]} numberOfLines={2}>
                  {event.organizer_name}
                </Text>
                {event.organizer_phone ? (
                  <OrganizerPhoneButton phone={event.organizer_phone} color={colors.textSecondary} />
                ) : null}
              </View>
            )}
          </View>

          {/* Event Experiences Section */}
          <ExperienceSection
            ref={experienceSectionRef}
            eventId={id as string}
            highlightExperienceId={experienceId}
            scrollViewRef={scrollRef}
            onOpenComposer={() => setComposerOpen(true)}
          />
        </View>

        {/* More Events Section */}
        {moreEvents.length > 0 && (
          <View style={styles.moreEventsSection}>
            <Text style={[styles.moreEventsTitle, { color: colors.textPrimary }]}>Weitere Veranstaltungen</Text>
            <FlatList
              horizontal
              data={moreEvents}
              renderItem={({ item }) => <HorizontalEventCard event={item} />}
              keyExtractor={(item) => item.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.moreEventsList}
            />
          </View>
        )}

        <QualityStampSection title="Veranstaltungen sind geprüft auf Qualität" />
      </CollapsingHeroScreen>


      {/* Sticky footer: the primary action floats over the scrolling content. */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
        <LinearGradient
          colors={[`${colors.background}00`, colors.background]}
          locations={[0, 0.55]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <InterestCTA eventId={id as string} />
      </View>

      {/* Image Zoom Modal */}
      {event.image_url && (
        <ImageZoomModal
          visible={imageZoomVisible}
          imageUrl={event.image_url}
          onClose={() => setImageZoomVisible(false)}
        />
      )}

      {user && (
        <ExperienceComposerModal
          visible={composerOpen}
          eventId={id as string}
          walletAddress={user.wallet_address}
          onClose={() => setComposerOpen(false)}
          onCreated={(created) => experienceSectionRef.current?.prepend(created)}
          onError={(message) => showSnackbar({ message, duration: 4000 })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  posterSubmit: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 2,
  },
  posterSubmitTitle: {
    fontSize: 16,
    fontFamily: fontFamily.semiBold,
  },
  posterSubmitHint: {
    fontSize: 14,
    fontFamily: fontFamily.regular,
  },
  hero: {
    paddingHorizontal: GUTTER,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: 44,
  },
  chromeBtn: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  liveBox: { width: '100%', backgroundColor: '#000', overflow: 'hidden', borderRadius: FLYER_RADIUS },
  liveScrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  liveCenter: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 10 },
  livePlay: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  liveLabel: { color: '#fff', fontSize: 15, fontFamily: fontFamily.semiBold },
  flyerWrap: {
    alignSelf: 'center',
    marginTop: 10,
    // No overflow clipping here: the orbs sit half outside the flyer.
  },
  flyer: {
    ...StyleSheet.absoluteFill,
    borderRadius: FLYER_RADIUS,
    overflow: 'hidden',
  },
  headerBlock: {
    paddingHorizontal: GUTTER,
    paddingTop: 20,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  host: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hostAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  hostAvatarFallback: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  hostName: {
    flex: 1,
    fontSize: 15,
    fontFamily: fontFamily.semiBold,
  },
  title: {
    fontSize: 30,
    lineHeight: 34,
    fontFamily: fontFamily.heading,
    marginBottom: 12,
  },
  place: {
    fontSize: 17,
    lineHeight: 22,
    fontFamily: fontFamily.semiBold,
    marginBottom: 4,
  },
  when: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: fontFamily.regular,
  },
  ticketCta: {
    marginTop: 12,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketCtaText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: 'MonaSansSemiCondensed-Bold',
  },
  allDatesLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  allDatesText: {
    fontSize: 14,
    fontFamily: fontFamily.medium,
  },
  socialRow: {
    marginTop: 16,
  },
  sections: {
    paddingHorizontal: GUTTER,
    paddingTop: 28,
  },
  livestreamCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    marginBottom: 24,
  },
  livestreamCtaText: {
    fontSize: 16,
    fontFamily: fontFamily.heading,
  },
  section: {
    marginBottom: 28,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'MonaSansSemiCondensed-Medium',
    marginBottom: 12,
  },
  sectionText: {
    fontSize: 16,
    fontFamily: fontFamily.regular,
    lineHeight: 22,
    opacity: 0.85,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  listHeaderLabel: {
    fontSize: 16,
    fontFamily: fontFamily.medium,
  },
  organizerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  organizerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  organizerAvatarFallback: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  organizerInitial: {
    fontSize: 18,
    fontFamily: fontFamily.semiBold,
  },
  organizerInfo: {
    flex: 1,
    gap: 2,
  },
  organizerName: {
    fontSize: 18,
    lineHeight: 23,
    fontFamily: fontFamily.medium,
  },
  organizerMeta: {
    fontSize: 13,
    fontFamily: fontFamily.regular,
  },
  organizerAction: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreEventsSection: {
    marginTop: 16,
  },
  moreEventsTitle: {
    fontSize: 22,
    fontFamily: 'MonaSansSemiCondensed-Medium',
    marginBottom: 12,
    paddingHorizontal: GUTTER,
  },
  moreEventsList: {
    gap: 12,
    paddingHorizontal: GUTTER,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 28,
    paddingHorizontal: GUTTER,
  },
});

function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}
