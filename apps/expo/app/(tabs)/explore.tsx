import React, { useState, useCallback, useMemo, useRef } from 'react';
import ChristmasGarland from '@/components/christmas/ChristmasGarland';
import SupportBanner from '@/components/christmas/SupportBanner';
import { useChristmasSeason } from '@/lib/christmas';
import { View, Text, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import Animated, { runOnJS, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePlaceScope, withPlace, eventStatuses, newsStatuses, type PlaceScope } from '@/lib/place-scope';
import { PlacePlaceholder } from '@/components/place/PlacePlaceholder';
import { useTheme } from '@/context/ThemeContext';
import { supabase } from '@/lib/supabase';
import { fetchExploreDeals } from '@/lib/supabase-deals';
import { fetchExploreListings } from '@/lib/supabase-marketplace';
import { fetchLiveMiniApps } from '@/lib/miniapps';
import { partitionExploreEvents, rankHighlights } from '@/lib/explore-events';
import { useAfterInteractions } from '@/hooks/useAfterInteractions';
import { fontFamily } from '@/constants/theme';
import {
  useExploreLayout,
  visibleBlockIds,
  miniAppSlugOf,
  type ExploreBlockId,
} from '@/lib/explore-layout';
import PinnedMiniAppBlock from '@/components/explore/PinnedMiniAppBlock';
import MiniAppSuggestion from '@/components/explore/MiniAppSuggestion';
import ExploreEditBoard from '@/components/explore/ExploreEditBoard';
import { EXPLORE_SECTION_TITLE } from '@/components/explore/sectionTitleStyle';
import type {
  EventRecord,
  NewsArticle,
  MovieRecord,
  RestaurantRecord,
} from '@/lib/types';

import BottomNavigation, { BOTTOM_NAV_HEIGHT } from '@/components/BottomNavigation';
import { GlassBackdrop, GlassProvider } from '@/components/GlassSurface';
import ExploreSearchBar from '@/components/ExploreSearchBar';
import ExploreCategoryChips from '@/components/ExploreCategoryChips';
import HeroCarousel from '@/components/HeroCarousel';
import ThisWeekEventsHorizontal from '@/components/ThisWeekEventsHorizontal';
import AllEventsHorizontal from '@/components/AllEventsHorizontal';
import NewsSection from '@/components/NewsSection';
import RestaurantSection from '@/components/RestaurantSection';
import MovieSection from '@/components/MovieSection';
import MarketplaceSection from '@/components/MarketplaceSection';
import NearbyEventsSection from '@/components/NearbyEventsSection';
import NearbyOrgAccountsSection, {
  ORG_ACCOUNTS_QUERY_KEY,
  fetchOrgAccountsSection,
} from '@/components/NearbyOrgAccountsSection';
import MapFAB from '@/components/MapFAB';
import MiniAppsEntry from '@/components/miniapp/MiniAppsEntry';
import AudioSection, { AUDIO_SHOWS_QUERY_KEY } from '@/components/audio/AudioSection';
import SpecialMenuExploreSection from '@/components/explore/SpecialMenuExploreSection';
import VacationRentalSection from '@/components/explore/VacationRentalSection';
import MiniPlayer from '@/components/audio/MiniPlayer';
import { useAudioPlayerControls } from '@/context/AudioPlayerContext';
import { fetchAudioShows } from '@/lib/audio-content';
import SearchModal from '@/components/SearchModal';
import { Skeleton, HeroCarouselSkeleton } from '@/components/SkeletonLoader';
import { ShimmerGroup } from '@/components/feed/Shimmer';
import { useNavCompanionStyle, useNavHideStyle } from '@/hooks/useScrollChrome';
import ScreenTransition from '@/components/skeleton/ScreenTransition';
import { ExploreEntrySkeleton, RailSectionSkeleton } from '@/components/skeleton/EntrySkeletons';

const EVENT_CARD_COLUMNS =
  'id, title, date, time, location, formatted_address, address_components, image_url, is_popular, is_cancelled, organizer_name, ticket_price, place_ags';

// Stable (module-level) empty-array fallbacks: `data ?? []` would mint a new
// array identity every render, which defeats the useMemo below.
const EMPTY_EVENTS: EventRecord[] = [];
const EMPTY_NEWS: NewsArticle[] = [];
const EMPTY_MOVIES: MovieRecord[] = [];
const EMPTY_RESTAURANTS: RestaurantRecord[] = [];

/** Erkunden blocks backed by tables without place_ags — Röbel content only. */
const ROEBEL_ONLY_BLOCKS = new Set(['movies', 'audio', 'marketplace', 'special_menu', 'vacation_rentals', 'businesses']);

const todayISO = () => new Date().toISOString().split('T')[0];

// Hero + the first four rails, matching the old fixed first paint.
const ABOVE_FOLD_BLOCKS = 5;

type Scope = Pick<PlaceScope, 'enabled' | 'ags'>;

async function fetchExploreEvents(scope: Scope) {
  const { data } = await withPlace(supabase
    .from('events')
    .select(EVENT_CARD_COLUMNS)
    .in('status', eventStatuses(scope)), scope)
    .gte('date', todayISO()) // LIMIT: only today+future
    .order('date', { ascending: true })
    .order('time', { ascending: true, nullsFirst: true })
    .limit(60); // LIMIT
  return (data ?? []) as EventRecord[];
}

async function fetchExplorePopularEvents(scope: Scope) {
  const { data } = await withPlace(supabase
    .from('events')
    .select(EVENT_CARD_COLUMNS)
    .in('status', eventStatuses(scope)), scope)
    .eq('is_popular', true)
    // Filter server-side: without this the limit could be spent entirely on
    // past popular events and the hero would come back empty.
    .gte('date', todayISO())
    .order('date', { ascending: true })
    .order('time', { ascending: true, nullsFirst: true })
    .limit(5);
  return (data ?? []) as EventRecord[];
}

/** event_id → number of people interested, for the highlight ranking. */
async function fetchInterestCounts(eventIds: string[]): Promise<Record<string, number>> {
  if (eventIds.length === 0) return {};
  const { data } = await supabase.from('event_interests').select('event_id').in('event_id', eventIds);
  const counts: Record<string, number> = {};
  for (const row of (data ?? []) as Array<{ event_id: string }>) counts[row.event_id] = (counts[row.event_id] ?? 0) + 1;
  return counts;
}

async function fetchExploreNews(scope: Scope) {
  const { data } = await withPlace(supabase
    .from('news_articles')
    .select('id, slug, title, cover_image_url, author_name, published_at, created_at, excerpt, status')
    .in('status', newsStatuses(scope)), scope)
    .order('published_at', { ascending: false })
    .limit(20); // LIMIT
  return (data ?? []) as NewsArticle[];
}

async function fetchExploreMovies() {
  const { data } = await supabase
    .from('movies')
    .select('id, title, date, cover_image_url, fsk, status')
    .eq('status', 'published')
    .gte('date', todayISO()) // the rail only shows upcoming screenings
    .order('date', { ascending: true })
    .limit(12); // LIMIT: the rail renders at most 6
  return (data ?? []) as MovieRecord[];
}

async function fetchExploreRestaurants(scope: Scope) {
  const { data } = await withPlace(supabase
    .from('restaurants')
    // NOTE: no opening_hours/address here — restaurants has no opening_hours
    // column, and a nonexistent column 42703-fails the whole select and hides
    // the section. Cover, logo, address and hours come from the linked org
    // account (what the detail page shows); the FK is pinned (PGRST201).
    .select(
      'id, slug, name, cover_image_url, logo_url, background_color, account_id, ' +
        'account:accounts!restaurants_account_id_fkey(cover_url, avatar_url, address, opening_hours)'
    )
    .eq('status', 'published'), scope)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
    .limit(50); // LIMIT
  return (data ?? []) as RestaurantRecord[];
}

// Section skeleton: title bar + horizontal row of card-shaped placeholders,
// mirroring the horizontal-rail layout every explore section uses.
function SectionRailSkeleton({ titleWidth = '40%' }: { titleWidth?: `${number}%` }) {
  // Exact rail geometry (ThisWeekEventsHorizontal + HorizontalEventCard): no jump on load.
  return <RailSectionSkeleton titleWidth={titleWidth} />;
}

export default function ExploreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const christmas = useChristmasSeason();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  // Controls context only changes on track switches, never per playback tick.
  const { track: audioTrack } = useAudioPlayerControls();

  const [refreshing, setRefreshing] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  // FAB show/hide-on-scroll runs entirely on the UI thread (Reanimated) so a
  // direction flip never triggers a JS re-render of this screen. MapFAB owns
  // the actual translateY/opacity tween (via useAnimatedStyle) off this
  // shared value — this only tracks scroll position + the visible/hidden bit.
  const lastScrollY = useSharedValue(0);
  const fabVisible = useSharedValue(true);
  const navHideStyle = useNavHideStyle(fabVisible);
  const miniPlayerStyle = useNavCompanionStyle(fabVisible);
  // When the user taps a result/tile inside the search modal we close the modal
  // and navigate, but flag it to reopen once Explore regains focus — so pressing
  // back from the subpage returns to the search page, not the bare feed.
  const reopenSearch = useRef(false);

  // Progressive first paint: everything from the Mini-Apps grid downward
  // mounts once the initial interactions settle, so the search bar, chips,
  // hero and the first two rails reach the screen without waiting on six
  // more FlatLists and their images.
  const belowFoldReady = useAfterInteractions();

  useFocusEffect(
    useCallback(() => {
      if (reopenSearch.current) {
        reopenSearch.current = false;
        setShowSearchModal(true);
      }
    }, [])
  );

  // Ortis multi-tenancy: which Gemeinden' content to show (lib/place-scope.ts).
  const scope = usePlaceScope();
  const scopeArgs = useMemo(() => ({ enabled: scope.enabled, ags: scope.ags }), [scope.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tables without place_ags (Kino, Hören, Angebote, Orgs, Mittagstisch …) are Röbel content.
  const roebelBlocks = !scope.enabled || scope.includesRoebel;

  const eventsQuery = useQuery({
    queryKey: ['explore', 'events', scope.key],
    queryFn: () => fetchExploreEvents(scopeArgs),
    meta: { persist: true },
  });
  const popularQuery = useQuery({
    queryKey: ['explore', 'popular-events', scope.key],
    queryFn: () => fetchExplorePopularEvents(scopeArgs),
    meta: { persist: true },
  });
  const newsQuery = useQuery({
    queryKey: ['explore', 'news', scope.key],
    queryFn: () => fetchExploreNews(scopeArgs),
    meta: { persist: true },
  });
  const moviesQuery = useQuery({
    queryKey: ['explore', 'movies'],
    queryFn: fetchExploreMovies,
    enabled: roebelBlocks,
    meta: { persist: true },
  });
  const restaurantsQuery = useQuery({
    queryKey: ['explore', 'restaurants', scope.key],
    queryFn: () => fetchExploreRestaurants(scopeArgs),
    meta: { persist: true },
  });
  const dealsQuery = useQuery({
    queryKey: ['explore', 'deals'],
    queryFn: () => fetchExploreDeals(12), // pool; the rail shows a random 4
    enabled: roebelBlocks,
    meta: { persist: true },
  });
  const listingsQuery = useQuery({
    queryKey: ['explore', 'listings'],
    queryFn: () => fetchExploreListings(24), // pool; the rail shows a random 6
    enabled: roebelBlocks,
    meta: { persist: true },
  });
  // The org-accounts and mini-apps rails own their queries, but they mount
  // below the fold (deferred). Subscribing here with the same keys starts
  // those requests in the first network burst; the sections then hydrate
  // from cache the moment they mount. notifyOnChangeProps: [] keeps their
  // state changes from re-rendering this screen.
  useQuery({
    queryKey: ORG_ACCOUNTS_QUERY_KEY,
    queryFn: fetchOrgAccountsSection,
    meta: { persist: true },
    notifyOnChangeProps: [],
  });
  useQuery({
    queryKey: AUDIO_SHOWS_QUERY_KEY,
    queryFn: fetchAudioShows,
    meta: { persist: true },
    notifyOnChangeProps: [],
  });
  useQuery({
    queryKey: ['explore', 'mini-apps'],
    queryFn: fetchLiveMiniApps,
    meta: { persist: true },
    notifyOnChangeProps: [],
  });

  const events = eventsQuery.data ?? EMPTY_EVENTS;
  const popularEvents = popularQuery.data ?? EMPTY_EVENTS;
  const newsArticles = newsQuery.data ?? EMPTY_NEWS;
  const movies = moviesQuery.data ?? EMPTY_MOVIES;
  const restaurants = restaurantsQuery.data ?? EMPTY_RESTAURANTS;
  const deals = dealsQuery.data;
  const listings = listingsQuery.data;

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      // Every explore query, including the ones owned by the rails
      // (restaurant ratings, org accounts, mini apps).
      await queryClient.refetchQueries({ queryKey: ['explore'], type: 'active' });
    } finally {
      setRefreshing(false);
    }
  };

  const handleTabPress = (tab: 'home' | 'explore' | 'profile') => {
    if (tab === 'home') {
      router.replace('/');
    } else if (tab === 'profile') {
      router.push('/profile');
    }
  };

  // Same thresholds/direction logic as the old JS-thread handler
  // (scroll down 10px -> hide, scroll up 10px -> show), just running as a
  // worklet on the UI thread instead of via setState on every frame. The
  // translateY/opacity tween itself lives in MapFAB's useAnimatedStyle.
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      const currentY = event.contentOffset.y;
      if (currentY <= 0) {
        fabVisible.value = true;
      } else if (currentY > lastScrollY.value + 10) {
        fabVisible.value = false;
      } else if (currentY < lastScrollY.value - 10) {
        fabVisible.value = true;
      }
      lastScrollY.value = currentY;
    },
  });

  // One pass buckets the event list for all three event rails. `events` /
  // `popularEvents` are referentially stable across renders (EMPTY_EVENTS
  // fallback, unchanged query data), so these only recompute when the
  // underlying query data actually changes.
  // Highlights: ranked by interest, ties random per app session (lib/explore-events.ts).
  const [highlightSeed] = useState(() => Math.random());
  const highlightPool = useMemo(() => [...popularEvents, ...events], [popularEvents, events]);
  const highlightIds = useMemo(() => highlightPool.map((e) => e.id).sort(), [highlightPool]);
  const interestQuery = useQuery({
    queryKey: ['explore', 'interest-counts', highlightIds.join(',')],
    queryFn: () => fetchInterestCounts(highlightIds),
    enabled: highlightIds.length > 0,
  });
  const heroEvents = useMemo(
    () => rankHighlights(highlightPool, interestQuery.data ?? {}, highlightSeed),
    [highlightPool, interestQuery.data, highlightSeed]
  );
  const eventBuckets = useMemo(() => partitionExploreEvents(events), [events]);

  // Progressive first paint keeps working with any order: the first
  // ABOVE_FOLD_BLOCKS visible blocks mount immediately, the rest after
  // interactions settle.
  const { layout } = useExploreLayout();

  // Edit mode (components/explore/ExploreEditBoard.tsx). Entered by a
  // long-press anywhere on the sections or the button at the bottom; left via
  // Fertig, Android back, or leaving the screen.
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const scrollRef = useRef<Animated.ScrollView>(null);
  const enterEdit = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setEditing(true);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);
  const exitEdit = useCallback(() => {
    setEditing(false);
    setDragging(false);
  }, []);
  useFocusEffect(useCallback(() => exitEdit, [exitEdit]));
  // maxDistance: a finger that starts scrolling a rail never counts as a long-press.
  const editLongPress = Gesture.LongPress()
    .minDuration(450)
    .maxDistance(12)
    .onStart(() => {
      'worklet';
      runOnJS(enterEdit)();
    });
  const visible = useMemo(() => visibleBlockIds(layout), [layout]);
  const aboveFold = visible.slice(0, ABOVE_FOLD_BLOCKS);
  const belowFold = visible.slice(ABOVE_FOLD_BLOCKS);

  // A place outside Röbel: Röbel-only rails disappear; empty rails collapse into one
  // placeholder card where the hero would be.
  const placeEmpty =
    !roebelBlocks && !eventsQuery.isPending && !newsQuery.isPending && events.length === 0 && newsArticles.length === 0;

  const renderBlock = (id: string) => {
    const pinnedSlug = miniAppSlugOf(id);
    if (pinnedSlug) return <PinnedMiniAppBlock key={id} slug={pinnedSlug} />;
    if (!roebelBlocks) {
      if (ROEBEL_ONLY_BLOCKS.has(id)) return null;
      if (id === 'hero' && placeEmpty) return <PlacePlaceholder key={id} placeName={scope.label} status={scope.status} />;
      if (id === 'hero' && !popularQuery.isPending && heroEvents.length === 0) return null;
      if (id === 'news' && !newsQuery.isPending && newsArticles.length === 0) return null;
      if (id === 'restaurants' && !restaurantsQuery.isPending && restaurants.length === 0) return null;
    }
    switch (id as ExploreBlockId) {
      case 'hero':
        // Popular events, neighbours teased at both edges
        return popularQuery.isPending ? (
          <HeroCarouselSkeleton key={id} />
        ) : (
          <HeroCarousel key={id} events={heroEvents} showPagination containerStyle={styles.hero} />
        );
      case 'this_week':
        return eventsQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="35%" />
        ) : (
          <ThisWeekEventsHorizontal key={id} events={eventBuckets.thisWeek} />
        );
      case 'all_events':
        return eventsQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="50%" />
        ) : (
          <AllEventsHorizontal key={id} events={eventBuckets.later} />
        );
      case 'nearby_events':
        return eventsQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="30%" />
        ) : (
          <NearbyEventsSection key={id} titleStyle={EXPLORE_SECTION_TITLE} events={eventBuckets.nearby} />
        );
      case 'movies':
        return moviesQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="25%" />
        ) : (
          <MovieSection key={id} titleStyle={EXPLORE_SECTION_TITLE} movies={movies} />
        );
      case 'audio':
        // Hören: short stories, audiobooks, podcasts
        return <AudioSection key={id} />;
      case 'mini_apps':
        return <MiniAppsEntry key={id} />;
      case 'marketplace':
        // Listings + promotional deals in one rail
        return listingsQuery.isPending || dealsQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="35%" />
        ) : (
          <MarketplaceSection key={id} listings={listings ?? []} deals={deals} />
        );
      case 'news':
        return newsQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="40%" />
        ) : (
          <NewsSection key={id} titleStyle={EXPLORE_SECTION_TITLE} articles={newsArticles} />
        );
      case 'special_menu':
        // Mittagstisch dishes; hidden when no menu is active
        return <SpecialMenuExploreSection key={id} />;
      case 'vacation_rentals':
        return <VacationRentalSection key={id} />;
      case 'restaurants':
        return restaurantsQuery.isPending ? (
          <SectionRailSkeleton key={id} titleWidth="40%" />
        ) : (
          <RestaurantSection key={id} titleStyle={EXPLORE_SECTION_TITLE} restaurants={restaurants} />
        );
      case 'businesses':
        // Nearby Org Accounts (Unternehmen)
        return <NearbyOrgAccountsSection key={id} />;
      default:
        return null;
    }
  };

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <GlassProvider>
      {/* GlassBackdrop: the surface the frosted bottom nav samples on
          Android. Passthrough View on web; the nav overlay stays OUTSIDE. */}
      <GlassBackdrop style={[styles.glassBody, { backgroundColor: colors.background }]}>
      <Animated.ScrollView
        // flex:1 is load-bearing on web: react-native-web sizes an unstyled
        // ScrollView to its content, so `overflow-y: auto` never has anything
        // to scroll and the page (body has overflow:hidden) just clips it.
        // Native bounds it regardless, which is why this only broke the PWA.
        ref={scrollRef}
        style={styles.scrollView}
        scrollEnabled={!dragging}
        showsVerticalScrollIndicator={false}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
      >
        <ChristmasGarland />
        {/* Search bar */}
        <ExploreSearchBar onPress={() => setShowSearchModal(true)} />

        {/* Category tiles */}
        <ExploreCategoryChips />

        {editing ? (
          // iOS-style edit mode: every section as a wiggling card
          <ExploreEditBoard onDone={exitEdit} onDragActive={setDragging} />
        ) : (
          <>
            {/* Personalised blocks (lib/explore-layout.ts): order + visibility
                come from the user's layout, falling back to the default.
                Long-press anywhere on them enters edit mode for the whole screen. */}
            <GestureDetector gesture={editLongPress}>
              <View collapsable={false}>
                {aboveFold.slice(0, 1).map(renderBlock)}
                {/* At most one fitting mini app, below the first block (suggest only). */}
                <MiniAppSuggestion />
                {aboveFold.slice(1, 2).map(renderBlock)}
                {/* Christmas: "Ortis unterstützen" after the second block. */}
                {christmas && <SupportBanner marginTop={8} />}
                {aboveFold.slice(2).map(renderBlock)}

                {belowFoldReady ? (
                  belowFold.map(renderBlock)
                ) : belowFold.length > 0 ? (
                  <>
                    <SectionRailSkeleton titleWidth="35%" />
                    <SectionRailSkeleton titleWidth="40%" />
                    <SectionRailSkeleton titleWidth="40%" />
                  </>
                ) : null}
              </View>
            </GestureDetector>

            {/* Visible way into edit mode (Profil → Darstellung is the other) */}
            <Pressable
              onPress={enterEdit}
              style={({ pressed }) => [
                styles.customize,
                { borderColor: colors.border },
                pressed && { opacity: 0.7 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Erkunden bearbeiten"
            >
              <Text style={[styles.customizeText, { color: colors.textSecondary }]}>Erkunden bearbeiten</Text>
            </Pressable>
          </>
        )}

        {/* Clearance for the now-overlaying glass BottomNavigation (+ mini player) */}
        <View style={{ height: BOTTOM_NAV_HEIGHT + insets.bottom + 10 + (audioTrack ? 68 : 0) }} />
      </Animated.ScrollView>
      </GlassBackdrop>

      {/* First open: matched skeleton until the hero data is there; back from a detail page: blur → sharp. */}
      <ScreenTransition tab="explore" safeAreaTop skeleton={<ExploreEntrySkeleton />} ready={!popularQuery.isPending} />

      {/* Search Modal */}
      <SearchModal
        visible={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        onNavigate={() => {
          reopenSearch.current = true;
          setShowSearchModal(false);
        }}
      />

      {/* Map FAB */}
      {!editing && <MapFAB visible={fabVisible} bottomOffset={audioTrack ? 64 : 0} />}

      {/* Now-playing bar, floating just above the glass nav */}
      {/* Glides down into the nav's place while the nav is hidden. */}
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, miniPlayerStyle]}>
        <MiniPlayer style={[styles.miniPlayer, { bottom: BOTTOM_NAV_HEIGHT + insets.bottom + 8 }]} />
      </Animated.View>

      {/* Bottom Navigation — slides away with the Karte pill on scroll-down, like Austausch */}
      <Animated.View style={[styles.navOverlay, navHideStyle]}>
        <BottomNavigation activeTab="explore" onTabPress={handleTabPress} glass />
      </Animated.View>
      </GlassProvider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  glassBody: {
    flex: 1,
  },
  hero: {
    paddingTop: 4,
    paddingBottom: 8,
  },
  navOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  miniPlayer: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  skeletonSection: {
    marginBottom: 32,
  },
  customize: {
    alignSelf: 'center',
    marginTop: 24,
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    justifyContent: 'center',
  },
  customizeText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
  },
  skeletonRow: {
    flexDirection: 'row',
  },
});
