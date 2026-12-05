import { openEvent, openListing } from '@/lib/navigation/openDetail';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useBookingAvailable } from '@/lib/booking';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Linking,
  Share,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/hooks/useGoBack';
import { Image } from 'expo-image';
import { useTheme } from '@/context/ThemeContext';
import { useAccount } from '@/context/AccountContext';
import { useUser } from '@/context/UserContext';
import { Ionicons } from '@expo/vector-icons';
import { useRelations } from '@/context/RelationsContext';
import FollowButton from '@/components/follow/FollowButton';
import { FollowCounts } from '@/components/follow/FollowersDrawer';
import ChevronLeftIcon from '@/assets/icons/chevron-left.svg';
import PencilEditIcon from '@/assets/icons/pencil-edit-01.svg';
import AvatarStack from '@/components/AvatarStack';
import ProfileTabs from '@/components/profile/ProfileTabs';
import ProfileOfferRows from '@/components/profile/ProfileOfferRows';
import AccountPostsList from '@/components/profile/AccountPostsList';
import MenuImage, { prefetchMenuImages } from '@/components/MenuImage';
import InlineErrorBoundary from '@/components/InlineErrorBoundary';
import RatingModal from '@/components/RatingModal';
import MenuSearchModal from '@/components/MenuSearchModal';
import FeaturedMenuItemsGrid from '@/components/FeaturedMenuItemsGrid';
import MenuItemThumbs from '@/components/MenuItemThumbs';
import ThumbsVote from '@/components/ThumbsVote';
import OrgProfileHero, { HERO_HEIGHT, OrgHeroImages, OrgIdentitySheet, orgHeroImageUrl, type HeroAction } from '@/components/org/OrgProfileHero';
import CollapsingHeroScreen, { type DetailAction } from '@/components/detail/CollapsingHeroScreen';
import { DETAIL_HEADER_BAR } from '@/components/detail/collapseRanges';
import { Bone } from '@/components/skeleton/Skeleton';
import BusinessProfileView from '@/components/org/BusinessProfileView';
import { HeartFilledIcon, HeartIcon, SearchIcon, ShareIcon } from '@/components/Icons';
import { useOrgSheetData } from '@/hooks/useOrgSheetData';
import { describeOpenState, formatAddress, formatListingPrice as formatPrice, orgCategoryLabel, orgShareUrl } from '@/lib/org-profile';
import StickyCategoryBar from '@/components/StickyCategoryBar';
import MenuCategoriesSheet from '@/components/MenuCategoriesSheet';
import { useAccountRating } from '@/hooks/useAccountRating';
import { useAccountVote } from '@/hooks/useAccountVote';
import { useGastroData } from '@/hooks/useGastroData';
import { fetchAccountById } from '@/lib/supabase-accounts';
import { fetchMembersWithProfiles } from '@/lib/supabase-member-management';
import { fetchAccountPosts, fetchEventsByAccount } from '@/lib/supabase-posts';
import { fetchOrgListings } from '@/lib/supabase-marketplace';
import { listForAccount as listBlogForAccount } from '@/lib/supabase-blog-articles';
import { fetchDealsByBusiness } from '@/lib/supabase-deals';
import { resolveOrgLocation, type OrgLocation } from '@/lib/org-location';
import { useCredentialsGate } from '@/lib/credreg/gate';
import { fetchOrgPublic } from '@/lib/credreg/api';
import type { OrgPublicView } from '@/lib/credreg/types';
import OrgCredentialsPublic, { replacesMemberSection } from '@/components/org/OrgCredentialsPublic';
import { fetchMiniAppsOfOrg, type MiniApp } from '@/lib/miniapps';
import { useInstalledMiniApps } from '@/lib/miniapp-installs';
import { useMatchCredentials } from '@/lib/miniapp-credentials';
import { openDecision } from '@/lib/miniapp-open';
import MiniAppColumnRail from '@/components/miniapp/MiniAppColumnRail';
import { hasMenuPrice, isRestaurantOpen } from '@/lib/utils';
import {
  subTypeFeatures,
  type Account,
  type MemberWithProfile,
  type OrgSubType,
  type OpeningHours,
  type EventRecord,
  type BlogArticle,
  type MarketplaceListingRecord,
  type BusinessDealRecord,
} from '@/lib/types';
import type { PostRecord } from '@/lib/types/feed';
import { trackEvent } from '@/lib/analytics/track';
import UnclaimedOrganiserCard from '@/components/organiser/UnclaimedOrganiserCard';
import { eventImagesOf, isUnclaimed } from '@/lib/organiser-profiles';
import { findOrCreateConversation } from '@/lib/supabase-messages';

/** Wallets left out of the public member list (they keep their role). */
const HIDDEN_MEMBER_WALLETS = new Set(['0xc49de63ccfee46c6c5c3e393293f66779799fb28']);

// Sticky category bar sits below the collapsing app header (status bar + bar).
const STICKY_OFFSET = 56 + DETAIL_HEADER_BAR;

type TabKey = 'menu' | 'info' | 'posts';

const DAY_LABELS: { key: keyof OpeningHours; label: string }[] = [
  { key: 'monday', label: 'Mo' },
  { key: 'tuesday', label: 'Di' },
  { key: 'wednesday', label: 'Mi' },
  { key: 'thursday', label: 'Do' },
  { key: 'friday', label: 'Fr' },
  { key: 'saturday', label: 'Sa' },
  { key: 'sunday', label: 'So' },
];

const SUB_TYPE_LABELS: Partial<Record<OrgSubType, { emoji: string; label: string }>> = {
  verein: { emoji: '🏛️', label: 'Verein' },
  restaurant: { emoji: '🍽️', label: 'Restaurant' },
  stadt: { emoji: '🏛️', label: 'Stadt' },
  fraktion: { emoji: '📋', label: 'Fraktion' },
  unternehmen: { emoji: '🏢', label: 'Unternehmen' },
  journalist: { emoji: '📰', label: 'Journalismus' },
};

function subTypeLabel(subType: OrgSubType | null): { emoji: string; label: string } | null {
  if (!subType) return null;
  return SUB_TYPE_LABELS[subType] ?? null;
}

function formatEventDate(date: string | null | undefined, time: string | null): string {
  if (!date || typeof date !== 'string') return '';
  try {
    const d = new Date(date + 'T' + (time ?? '00:00:00'));
    if (Number.isNaN(d.getTime())) return date;
    const day = d.toLocaleDateString('de-DE', { day: '2-digit', month: 'short' });
    if (!time) return day;
    const hhmm = String(time).slice(0, 5);
    return `${day} · ${hhmm}`;
  } catch {
    return date;
  }
}


export default function PublicAccountScreen() {
  return (
    <InlineErrorBoundary label="account-screen">
      <PublicAccountScreenInner />
    </InlineErrorBoundary>
  );
}

function PublicAccountScreenInner() {
  const goBack = useGoBack();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { switchAccount, activeAccount: viewerAccount } = useAccount();
  const [organiserImages, setOrganiserImages] = useState<string[]>([]);
  useEffect(() => {
    // Own active account doesn't count as a profile view.
    if (id && id !== viewerAccount?.id) trackEvent({ objectType: 'profile', objectId: String(id), metric: 'view', surface: 'profile' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const { user } = useUser();
  const { isFollowing, isMuted, mute, unmute } = useRelations();
  const insets = useSafeAreaInsets();

  const [account, setAccount] = useState<Account | null>(null);
  const unclaimedId = account?.claim_status === 'unclaimed' && !account.cover_url ? account.id : null;
  useEffect(() => {
    if (!unclaimedId) return;
    eventImagesOf(unclaimedId).then(setOrganiserImages).catch(() => {});
  }, [unclaimedId]);
  const [members, setMembers] = useState<MemberWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  // Track only the user-selected tab. The displayed tab is derived from
  // sub_type + this state via `activeTab` below, so gastros land on
  // "menu" from the very first render with no info→menu flicker.
  const [tabSelection, setTabSelection] = useState<TabKey | null>(null);
  const [ratingModalOpen, setRatingModalOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [categoriesSheetOpen, setCategoriesSheetOpen] = useState(false);
  const [activeCategoryIdx, setActiveCategoryIdx] = useState(0);
  const [isBarStuck, setIsBarStuck] = useState(false);
  const [heroPage, setHeroPage] = useState(0);
  const categoryYsRef = React.useRef<Record<string, number>>({});
  const scrollRef = React.useRef<ScrollView>(null);
  // Hoisted from below — these MUST live above any conditional return to keep
  // the hook count stable across renders. Their consumers (handleScroll,
  // jumpToCategory, handleCategoryLayout, handleWrapperLayout) are plain
  // closures defined further down and can read these refs without issue.
  const gastroWrapperY = React.useRef(0);
  const sectionYs = React.useRef<Record<string, number>>({});
  // Y of the in-flow sticky-bar slot; used to decide when to show the
  // absolute overlay copy of the bar.
  const slot5Y = React.useRef<number>(Number.POSITIVE_INFINITY);
  const { summary: ratingSummary } = useAccountRating(account?.id ?? null);
  const {
    summary: voteSummary,
    userVote: accountUserVote,
    isSignedIn: voteSignedIn,
    setVote: setAccountVote,
    clearVote: clearAccountVoteState,
  } = useAccountVote(account?.id ?? null);
  // Photos, comments (with replies) and the "Merken" save state — the same
  // data the map sheet shows for this org.
  const sheet = useOrgSheetData(account?.id ?? null);
  const isRestaurant = account?.sub_type === 'restaurant';
  const gastroData = useGastroData(isRestaurant ? account?.id : null);
  // Warm the image cache as soon as the menu arrives, so rows below the fold
  // are ready when the user scrolls to them.
  useEffect(() => {
    if (gastroData.categories.length) prefetchMenuImages(gastroData.categories.flatMap((c) => c.items));
  }, [gastroData.categories]);

  // Stable callbacks for StickyCategoryBar (memoized) — they read refs +
  // gastroData.categories, both of which are stable across scroll events,
  // so the sticky bar doesn't re-render on every scroll tick.
  const jumpToCategory = useCallback((idx: number) => {
    const cat = gastroData.categories[idx];
    if (!cat) return;
    const sectionY = sectionYs.current[cat.id];
    if (sectionY == null) return;
    const absolute = gastroWrapperY.current + sectionY - STICKY_OFFSET + 1;
    scrollRef.current?.scrollTo({ y: absolute, animated: true });
    setActiveCategoryIdx(idx);
  }, [gastroData.categories]);

  const openCategoriesSheet = useCallback(() => {
    setCategoriesSheetOpen(true);
  }, []);

  // Stable array reference so React.memo on StickyCategoryBar can skip
  // re-renders on scroll-driven activeCategoryIdx updates.
  const stickyCategoriesProp = useMemo(
    () => gastroData.categories.map((c) => ({ id: c.id, name: c.name })),
    [gastroData.categories],
  );

  const activeTab: TabKey =
    tabSelection ?? (account?.sub_type === 'restaurant' ? 'menu' : 'info');

  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [blogArticles, setBlogArticles] = useState<BlogArticle[]>([]);
  const [listings, setListings] = useState<MarketplaceListingRecord[]>([]);
  const [deals, setDeals] = useState<BusinessDealRecord[]>([]);
  const [orgLocation, setOrgLocation] = useState<OrgLocation | null>(null);
  // Mini apps this org confirmed (lib/miniapp-org-binding.ts); the rail shows only when there are any.
  const [orgMiniApps, setOrgMiniApps] = useState<MiniApp[]>([]);
  const { isInstalled: isMiniAppInstalled } = useInstalledMiniApps();
  const { held: miniAppHeld, ready: miniAppReady } = useMatchCredentials();
  const isMiniAppLocked = useCallback(
    (app: MiniApp) => openDecision(app, miniAppHeld, miniAppReady) === 'locked',
    [miniAppHeld, miniAppReady],
  );
  const openOrgMiniApp = useCallback((app: MiniApp) => router.push(`/mini-app/${app.slug}` as any), [router]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [acc, mem] = await Promise.all([
          fetchAccountById(id),
          fetchMembersWithProfiles(id),
        ]);
        if (cancelled) return;
        setAccount(acc);
        setMembers(mem);
      } catch (err) {
        console.error('Error loading account:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!account || account.account_type !== 'organisation') return;
    let cancelled = false;
    (async () => {
      try {
        const [postsRes, eventsRes, blogRes, listingsRes, location] = await Promise.all([
          fetchAccountPosts(account.id, { pageSize: 12 }).catch(() => ({ data: [] as PostRecord[], hasMore: false })),
          fetchEventsByAccount(account.id, 12).catch(() => [] as EventRecord[]),
          listBlogForAccount(account.id).catch(() => [] as BlogArticle[]),
          fetchOrgListings(account.id).catch(() => [] as MarketplaceListingRecord[]),
          resolveOrgLocation(account, members).catch(() => null),
        ]);
        if (cancelled) return;
        void fetchMiniAppsOfOrg(account.id).then((list) => {
          if (!cancelled) setOrgMiniApps(list);
        });
        setPosts(postsRes.data);
        setEvents(eventsRes as EventRecord[]);
        setBlogArticles(blogRes.filter((a) => a.status === 'published'));
        setListings(listingsRes.filter((l) => l.status === 'active'));
        setOrgLocation(location);

        if (location?.entityType === 'business' && location.entityId) {
          const dealsList = await fetchDealsByBusiness(location.entityId).catch(() => []);
          if (!cancelled) {
            setDeals(dealsList.filter((d) => d.is_active && d.status === 'active'));
          }
        }
      } catch (err) {
        console.error('Error loading org content:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [account, members]);

  const products = useMemo(
    () =>
      listings.filter(
        (l) => l && l.id && typeof l.title === 'string' && l.listing_type === 'product'
      ),
    [listings]
  );
  const services = useMemo(
    () =>
      listings.filter(
        (l) => l && l.id && typeof l.title === 'string' && l.listing_type === 'service'
      ),
    [listings]
  );

  const myWallet = user?.wallet_address?.toLowerCase() ?? null;
  const myRole = useMemo(
    () =>
      myWallet
        ? members.find(
            (m) =>
              typeof m?.wallet_address === 'string' &&
              m.wallet_address.toLowerCase() === myWallet
          )?.role ?? null
        : null,
    [members, myWallet]
  );
  const canEdit = myRole === 'owner' || myRole === 'admin';
  // Owner connected a Calendly → "Termin buchen" (books with the owner, e.g. Anna's 1:1 training).
  const ownerWallet = members.find((m) => m?.role === 'owner' && typeof m?.wallet_address === 'string')?.wallet_address ?? null;
  const bookableService = services.find((l) => !!l.booking_event_type_uri) ?? null;
  const canBook = useBookingAvailable(bookableService ? ownerWallet : null) && !!bookableService;
  const credentialsGate = useCredentialsGate();
  // Public register view (offices, public members, badges); only fetched behind the open gate.
  const [orgPublic, setOrgPublic] = useState<{ id: string; view: OrgPublicView | null } | null>(null);
  const publicAccountId = typeof id === 'string' ? id : null;
  useEffect(() => {
    if (credentialsGate !== true || !publicAccountId) return;
    let alive = true;
    void fetchOrgPublic(publicAccountId).then((view) => {
      if (alive) setOrgPublic({ id: publicAccountId, view });
    });
    return () => {
      alive = false;
    };
  }, [credentialsGate, publicAccountId]);
  const orgPublicView = credentialsGate === true && orgPublic?.id === publicAccountId ? orgPublic.view : null;
  const registerMembers = replacesMemberSection(orgPublicView, credentialsGate);
  // Max keeps owner/admin rights on many orgs to manage them, but should not
  // be presented as part of their team on the public org page.
  const visibleMembers = useMemo(
    () =>
      members.filter(
        (m) => typeof m?.wallet_address !== 'string' || !HIDDEN_MEMBER_WALLETS.has(m.wallet_address.toLowerCase())
      ),
    [members]
  );

  const safeEvents = useMemo(
    () => events.filter((e) => e && e.id && typeof e.title === 'string'),
    [events]
  );
  const safeBlog = useMemo(
    () => blogArticles.filter((a) => a && a.id && typeof a.title === 'string'),
    [blogArticles]
  );
  const safeDeals = useMemo(
    () => deals.filter((d) => d && d.id && typeof d.title === 'string'),
    [deals]
  );

  if (loading) {
    return <AccountPageSkeleton onBack={goBack} />;
  }

  if (!account || account.account_type !== 'organisation') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={goBack} style={styles.backButton}>
            <ChevronLeftIcon width={24} height={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Profil</Text>
          <View style={styles.backButton} />
        </View>
        <View style={styles.centered}>
          <Text style={[styles.emptyText, { color: colors.textTertiary }]}>Nicht verfügbar</Text>
        </View>
      </SafeAreaView>
    );
  }

  const memberAvatars = visibleMembers.slice(0, 3).map((m) => ({
    avatar_url: m.user?.profile_picture_url ?? null,
    username: m.user?.username ?? null,
  }));

  const showExternBadge = account.is_extern && account.extern_status !== 'approved';

  const openingHours: OpeningHours | null =
    account.opening_hours ??
    orgLocation?.restaurant?.opening_hours ??
    orgLocation?.business?.opening_hours ??
    null;
  const openStatus = openingHours ? isRestaurantOpen(openingHours) : null;
  const supportsOpeningHours = subTypeFeatures(account.sub_type).openingHours;

  const goToOwnerScreen = async (
    pathname: '/org/settings' | '/org/opening-hours' | '/edit-org' | '/org/credentials',
  ) => {
    try {
      await switchAccount(account.id);
    } catch (err) {
      console.error('switchAccount failed:', err);
    }
    router.push(pathname as any);
  };

  const openMap = () => {
    if (!orgLocation) return;
    router.push({
      pathname: '/location',
      params: {
        focusEntityType: orgLocation.entityType,
        focusEntityId: orgLocation.entityId,
        filterOnly: 'orgs',
      },
    } as any);
  };

  const handleContactPress = () => {
    if (!account.contact_email) return;
    Linking.openURL(`mailto:${account.contact_email}`).catch(() => undefined);
  };

  const hasValidCoords =
    !!orgLocation &&
    Number.isFinite(orgLocation.lat) &&
    Number.isFinite(orgLocation.lon);

  const address = formatAddress(orgLocation?.address ?? account.address);
  // Auto-created organiser profiles have no cover: their own event images form the banner.
  const heroImages = [
    ...new Set(
      [account.cover_url, ...sheet.photos.map((p) => p.url), ...(account.cover_url ? [] : organiserImages)].filter(
        (u): u is string => !!u
      )
    ),
  ];
  const messageUnclaimed = async () => {
    if (!viewerAccount?.id) {
      router.push('/login');
      return;
    }
    const convo = await findOrCreateConversation(viewerAccount.id, account.id);
    if (convo) router.push({ pathname: '/messages/[conversationId]', params: { conversationId: convo.id } } as any);
  };
  const heroRating = sheet.ratingSummary ?? ratingSummary;
  const liked = sheet.mySave != null;
  const toggleLike = () => {
    if (!user?.wallet_address) {
      router.push('/login');
      return;
    }
    // Heart = "Merken"; tapping while saved (either state) clears it.
    void sheet.setSave(sheet.mySave ?? 'to_try');
  };
  const shareAccount = () => {
    trackEvent({ objectType: 'profile', objectId: account.id, metric: 'share', surface: 'share_sheet' });
    Share.share({ message: `${account.name}\n${orgShareUrl(account)}` }).catch(() => undefined);
  };
  const closeRatingModal = () => {
    setRatingModalOpen(false);
    void sheet.refresh();
  };
  const heroActions: HeroAction[] = [
    ...(isRestaurant
      ? [{
          key: 'search',
          icon: <SearchIcon size={22} color={colors.textPrimary} />,
          onPress: () => setSearchModalOpen(true),
          accessibilityLabel: 'Speisekarte durchsuchen',
        }]
      : []),
    ...(canEdit
      ? [{
          key: 'edit',
          icon: <PencilEditIcon width={20} height={20} color={colors.textPrimary} />,
          onPress: () => goToOwnerScreen('/edit-org'),
          accessibilityLabel: 'Profil bearbeiten',
        }]
      : []),
    ...(!canEdit && user
      ? [{
          key: 'mute',
          icon: <Ionicons name={isMuted(account.id) ? 'volume-high-outline' : 'volume-mute-outline'} size={22} color={colors.textPrimary} />,
          onPress: () => void (isMuted(account.id) ? unmute(account.id, null) : mute(account.id, null)),
          accessibilityLabel: isMuted(account.id) ? 'Stummschaltung aufheben' : 'Stummschalten',
        }]
      : []),
  ];

  // Same actions for the collapsing header: icons are re-colored as the
  // glass circle fades into the app header.
  const detailActions: DetailAction[] = [
    ...(isRestaurant
      ? [{
          key: 'search',
          renderIcon: (c: string) => <SearchIcon size={22} color={c} />,
          onPress: () => setSearchModalOpen(true),
          accessibilityLabel: 'Speisekarte durchsuchen',
        }]
      : []),
    ...(canEdit
      ? [{
          key: 'edit',
          renderIcon: (c: string) => <PencilEditIcon width={20} height={20} color={c} />,
          onPress: () => goToOwnerScreen('/edit-org'),
          accessibilityLabel: 'Profil bearbeiten',
        }]
      : []),
    ...(!canEdit && user
      ? [{
          key: 'mute',
          renderIcon: (c: string) => <Ionicons name={isMuted(account.id) ? 'volume-high-outline' : 'volume-mute-outline'} size={22} color={c} />,
          onPress: () => void (isMuted(account.id) ? unmute(account.id, null) : mute(account.id, null)),
          accessibilityLabel: isMuted(account.id) ? 'Stummschaltung aufheben' : 'Stummschalten',
        }]
      : []),
    {
      key: 'share',
      renderIcon: (c: string) => <ShareIcon size={22} color={c} />,
      onPress: shareAccount,
      accessibilityLabel: 'Teilen',
    },
    {
      key: 'like',
      renderIcon: (c: string) => (liked ? <HeartFilledIcon size={22} color="#E53935" /> : <HeartIcon size={22} color={c} />),
      onPress: toggleLike,
      accessibilityLabel: liked ? 'Gefällt mir entfernen' : 'Gefällt mir',
    },
  ];

  const followRow = (
    <View style={styles.followRow}>
      <FollowCounts accountId={account.id} canOpenList={canEdit} refreshKey={isFollowing(account.id)} />
      <FollowButton accountId={account.id} muteWallet={null} ownAccountIds={canEdit ? [account.id] : []} />
    </View>
  );

  const hero = (
    <OrgProfileHero
      images={heroImages}
      logoUrl={account.avatar_url ?? orgLocation?.restaurant?.logo_url ?? null}
      name={account.name}
      verified={account.is_verified}
      category={orgCategoryLabel(account, orgLocation?.business)}
      ratingSummary={heroRating}
      openState={describeOpenState(openingHours)}
      address={address}
      onOpenLocation={hasValidCoords ? openMap : undefined}
      onRatingPress={() => setRatingModalOpen(true)}
      onBack={goBack}
      onShare={shareAccount}
      liked={liked}
      onToggleLike={toggleLike}
      extraActions={heroActions}
    />
  );

  if (account.sub_type === 'unternehmen') {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <BusinessProfileView
          account={account}
          hero={hero}
          followRow={followRow}
          members={visibleMembers}
          services={services}
          products={products}
          deals={safeDeals}
          events={safeEvents}
          blog={safeBlog}
          postsCount={posts.length}
          openingHours={openingHours}
          phone={orgLocation?.business?.phone ?? null}
          website={orgLocation?.business?.website_url ?? null}
          address={address}
          ratingSummary={heroRating}
          comments={sheet.comments}
          liked={liked}
          canEdit={canEdit}
          onBack={goBack}
          onShare={shareAccount}
          onToggleLike={toggleLike}
          onRate={() => setRatingModalOpen(true)}
          onOpenMap={hasValidCoords ? openMap : undefined}
          onEditHours={() => goToOwnerScreen('/org/opening-hours')}
        />
        <RatingModal
          visible={ratingModalOpen}
          accountId={account.id}
          accountName={account.name}
          onClose={closeRatingModal}
        />
      </View>
    );
  }

  const renderInfoTab = () => (
    <>
      {canBook && ownerWallet && !canEdit ? (
        <Pressable
          onPress={() => {
            const svc = bookableService;
            if (!svc) return;
            router.push({
              pathname: '/booking/[wallet]',
              params: {
                wallet: ownerWallet,
                eventType: svc.booking_event_type_uri ?? '',
                listingId: svc.id,
                listingTitle: svc.title,
                ...(svc.media_urls?.[0] ? { listingImage: svc.media_urls[0] } : {}),
              },
            } as any);
          }}
          style={({ pressed }) => [{ marginHorizontal: 16, marginTop: 16, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.textPrimary }, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
        >
          <Text style={{ fontFamily: 'MonaSans-SemiBold', fontSize: 16, color: colors.background }}>Termin buchen</Text>
        </Pressable>
      ) : null}
      {/* Contact */}
      {account.contact_email ? (
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Kontakt</Text>
          <Pressable onPress={handleContactPress} accessibilityRole="link">
            <Text style={[styles.linkText, { color: colors.primary }]}>{account.contact_email}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Owners/admins: entry to "Mitglieder & Ausweise" (credential register) */}
      {canEdit && credentialsGate === true ? (
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <Pressable onPress={() => goToOwnerScreen('/org/credentials')} accessibilityRole="button" accessibilityLabel="Mitglieder & Ausweise">
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Mitglieder & Ausweise</Text>
            <Text style={[styles.membersCount, { color: colors.primary }]}>Verwalten</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Credential register (open question 1): offices, public members, the org's badges. With
          register types its member list replaces the account_owners stack below. */}
      {orgPublicView ? <OrgCredentialsPublic data={orgPublicView} showMembers={registerMembers} /> : null}

      {/* Members */}
      {!registerMembers && visibleMembers.length > 0 && (
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Mitglieder</Text>
          <View style={styles.membersRow}>
            <AvatarStack
              users={memberAvatars}
              totalCount={visibleMembers.length}
              maxVisible={3}
              size="large"
            />
            <Text style={[styles.membersCount, { color: colors.textSecondary }]}>
              {visibleMembers.length} {visibleMembers.length === 1 ? 'Mitglied' : 'Mitglieder'}
            </Text>
          </View>
        </View>
      )}

      {/* Öffnungszeiten — promoted above all other content sections */}
      {supportsOpeningHours && (openingHours || canEdit) ? (
        <InlineErrorBoundary label="org-opening-hours">
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Öffnungszeiten</Text>
            <View style={styles.sectionHeaderRight}>
              {openStatus ? (
                <Text
                  style={[
                    styles.openStatus,
                    { color: openStatus.isOpen ? colors.success : colors.textTertiary },
                  ]}
                >
                  {openStatus.isOpen
                    ? `Offen${openStatus.closesAt ? ` · bis ${openStatus.closesAt}` : ''}`
                    : openStatus.opensAt
                      ? `Geschlossen · öffnet ${openStatus.opensAt}`
                      : 'Geschlossen'}
                </Text>
              ) : null}
              {canEdit ? (
                <Pressable
                  onPress={() => goToOwnerScreen('/org/opening-hours')}
                  style={styles.iconButton}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Öffnungszeiten bearbeiten"
                >
                  <PencilEditIcon width={18} height={18} color={colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>
          </View>
          {openingHours ? (
            <View style={styles.hoursList}>
              {DAY_LABELS.map(({ key, label }) => {
                const day = openingHours[key];
                const closed = !day || day.closed;
                return (
                  <View key={key} style={styles.hoursRow}>
                    <Text style={[styles.hoursDay, { color: colors.textSecondary }]}>{label}</Text>
                    <Text style={[styles.hoursTime, { color: colors.textPrimary }]}>
                      {closed ? 'Geschlossen' : `${day!.open} – ${day!.close}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Pressable
              onPress={() => goToOwnerScreen('/org/opening-hours')}
              style={[styles.ctaButton, { borderColor: colors.borderSecondary }]}
              accessibilityRole="button"
            >
              <Text style={[styles.ctaButtonText, { color: colors.primary }]}>
                Öffnungszeiten festlegen
              </Text>
            </Pressable>
          )}
        </View>
        </InlineErrorBoundary>
      ) : null}

      {/* Mini-Apps this org confirmed */}
      {orgMiniApps.length > 0 && (
        <InlineErrorBoundary label="org-mini-apps">
        <View style={[styles.section, styles.sectionFlush, { borderTopColor: colors.border }]}>
          <View style={[styles.sectionHeaderRow, styles.sectionHeaderInset]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Mini-Apps</Text>
            <Text style={[styles.sectionCount, { color: colors.textTertiary }]}>{orgMiniApps.length}</Text>
          </View>
          <MiniAppColumnRail
            apps={orgMiniApps}
            isInstalled={isMiniAppInstalled}
            isLocked={isMiniAppLocked}
            onOpen={openOrgMiniApp}
          />
        </View>
        </InlineErrorBoundary>
      )}

      {/* Events */}
      {safeEvents.length > 0 && (
        <InlineErrorBoundary label="org-events">
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Veranstaltungen</Text>
            <Text style={[styles.sectionCount, { color: colors.textTertiary }]}>{safeEvents.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {safeEvents.map((event) => (
              <Pressable
                key={event.id}
                onPress={() => openEvent({ id: event.id })}
                style={[styles.mediaCard, { backgroundColor: colors.surface, borderColor: colors.borderSecondary }]}
                accessibilityRole="button"
              >
                {event.image_url ? (
                  <Image source={{ uri: event.image_url }} style={styles.mediaCardImage} contentFit="cover" />
                ) : (
                  <View style={[styles.mediaCardImage, { backgroundColor: colors.cardPlaceholder }]} />
                )}
                <View style={styles.mediaCardBody}>
                  <Text style={[styles.mediaCardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                    {event.title}
                  </Text>
                  <Text style={[styles.mediaCardMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                    {formatEventDate(event.date, event.time)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        </InlineErrorBoundary>
      )}

      {/* Blog */}
      {safeBlog.length > 0 && (
        <InlineErrorBoundary label="org-blog">
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Artikel</Text>
            <Text style={[styles.sectionCount, { color: colors.textTertiary }]}>{safeBlog.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {safeBlog.map((article) => (
              <Pressable
                key={article.id}
                onPress={() => router.push(`/blog/${article.id}` as any)}
                style={[styles.mediaCard, { backgroundColor: colors.surface, borderColor: colors.borderSecondary }]}
                accessibilityRole="button"
              >
                {article.cover_image_url ? (
                  <Image source={{ uri: article.cover_image_url }} style={styles.mediaCardImage} contentFit="cover" />
                ) : (
                  <View style={[styles.mediaCardImage, { backgroundColor: colors.cardPlaceholder }]} />
                )}
                <View style={styles.mediaCardBody}>
                  <Text style={[styles.mediaCardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                    {article.title}
                  </Text>
                  {article.excerpt ? (
                    <Text style={[styles.mediaCardMeta, { color: colors.textSecondary }]} numberOfLines={2}>
                      {article.excerpt}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        </InlineErrorBoundary>
      )}

      {/* Produkte */}
      {products.length > 0 && (
        <InlineErrorBoundary label="org-products">
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Produkte</Text>
            <Text style={[styles.sectionCount, { color: colors.textTertiary }]}>{products.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {products.map((listing) => (
              <Pressable
                key={listing.id}
                onPress={() => openListing({ id: listing.id })}
                style={[styles.mediaCard, { backgroundColor: colors.surface, borderColor: colors.borderSecondary }]}
                accessibilityRole="button"
              >
                {listing.media_urls && listing.media_urls.length > 0 ? (
                  <Image source={{ uri: listing.media_urls[0] }} style={styles.mediaCardImage} contentFit="cover" />
                ) : (
                  <View style={[styles.mediaCardImage, { backgroundColor: colors.cardPlaceholder }]} />
                )}
                <View style={styles.mediaCardBody}>
                  <Text style={[styles.mediaCardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                    {listing.title}
                  </Text>
                  <Text style={[styles.mediaCardMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                    {formatPrice(listing.price, listing.price_type)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        </InlineErrorBoundary>
      )}

      {/* Services */}
      {services.length > 0 && (
        <InlineErrorBoundary label="org-services">
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Services</Text>
            <Text style={[styles.sectionCount, { color: colors.textTertiary }]}>{services.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {services.map((listing) => (
              <Pressable
                key={listing.id}
                onPress={() => openListing({ id: listing.id })}
                style={[styles.mediaCard, { backgroundColor: colors.surface, borderColor: colors.borderSecondary }]}
                accessibilityRole="button"
              >
                {listing.media_urls && listing.media_urls.length > 0 ? (
                  <Image source={{ uri: listing.media_urls[0] }} style={styles.mediaCardImage} contentFit="cover" />
                ) : (
                  <View style={[styles.mediaCardImage, { backgroundColor: colors.cardPlaceholder }]} />
                )}
                <View style={styles.mediaCardBody}>
                  <Text style={[styles.mediaCardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                    {listing.title}
                  </Text>
                  <Text style={[styles.mediaCardMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                    {formatPrice(listing.price, listing.price_type)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
        </InlineErrorBoundary>
      )}

      {/* Deals (only when a linked business is found) */}
      {safeDeals.length > 0 && (
        <InlineErrorBoundary label="org-deals">
        <View style={[styles.section, { borderTopColor: colors.border }]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Deals</Text>
            <Text style={[styles.sectionCount, { color: colors.textTertiary }]}>{safeDeals.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {safeDeals.map((deal) => (
              <View
                key={deal.id}
                style={[styles.mediaCard, { backgroundColor: colors.surface, borderColor: colors.borderSecondary }]}
              >
                {deal.image_url ? (
                  <Image source={{ uri: deal.image_url }} style={styles.mediaCardImage} contentFit="cover" />
                ) : (
                  <View style={[styles.mediaCardImage, { backgroundColor: colors.cardPlaceholder }]} />
                )}
                <View style={styles.mediaCardBody}>
                  <Text style={[styles.mediaCardTitle, { color: colors.textPrimary }]} numberOfLines={2}>
                    {deal.title}
                  </Text>
                  {deal.deal_value ? (
                    <Text style={[styles.mediaCardMeta, { color: colors.primary }]} numberOfLines={1}>
                      {deal.deal_value}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
        </InlineErrorBoundary>
      )}

      {/* Standort — tap-to-open. Inline Mapbox was removed because the
          native GL crash was blanking the screen (see Hotfix #6). */}
      {orgLocation ? (
        <InlineErrorBoundary label="org-location">
          <View style={[styles.section, { borderTopColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Standort</Text>
            {orgLocation.address ? (
              <Text style={[styles.bioText, { color: colors.textPrimary, marginBottom: 12 }]}>
                {formatAddress(orgLocation.address)}
              </Text>
            ) : null}
            {hasValidCoords ? (
              <Pressable
                onPress={openMap}
                accessibilityRole="button"
                accessibilityLabel={`${account.name} auf der Karte ansehen`}
                style={({ pressed }) => [
                  styles.locationButton,
                  {
                    borderColor: colors.borderSecondary,
                    backgroundColor: colors.surface,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={{ color: colors.primary, fontFamily: 'MonaSans-Medium', fontSize: 15 }}>
                  Auf Karte ansehen →
                </Text>
              </Pressable>
            ) : null}
          </View>
        </InlineErrorBoundary>
      ) : null}
    </>
  );

  // Category Y positions tracked via gastroWrapperY + sectionYs refs hoisted
  // above the early-return so the hook count stays stable across renders.
  const handleCategoryLayout = (id: string, y: number) => {
    sectionYs.current[id] = y;
  };
  const handleWrapperLayout = (y: number) => { gastroWrapperY.current = y; };

  const handleScroll = (e: any) => {
    const y = e.nativeEvent.contentOffset.y;

    // Toggle the absolute-overlay copy of the sticky bar based on whether
    // the in-flow slot has scrolled off the top.
    const shouldStick = y >= slot5Y.current - STICKY_OFFSET;
    if (shouldStick !== isBarStuck) setIsBarStuck(shouldStick);

    if (activeTab !== 'menu' || !gastroData.categories.length) return;
    const adjusted = y + STICKY_OFFSET;
    let idx = 0;
    for (let i = 0; i < gastroData.categories.length; i++) {
      const sectionY = sectionYs.current[gastroData.categories[i].id];
      if (sectionY == null) continue;
      const absolute = gastroWrapperY.current + sectionY;
      if (absolute <= adjusted) idx = i;
      else break;
    }
    if (idx !== activeCategoryIdx) setActiveCategoryIdx(idx);
  };

  const showStickyBar = activeTab === 'menu' && isRestaurant && gastroData.categories.length > 0;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={[]}>
      <CollapsingHeroScreen
        scrollRef={scrollRef}
        heroHeight={HERO_HEIGHT}
        imageUri={heroImages.length ? orgHeroImageUrl(heroImages[Math.min(heroPage, heroImages.length - 1)]) : null}
        renderHero={() => (
          <OrgHeroImages images={heroImages} counterBottom={24 + 14} onPageChange={setHeroPage} />
        )}
        title={account.name}
        onBack={goBack}
        actions={detailActions}
        contentContainerStyle={styles.scrollContent}
        onScrollJS={(y) => handleScroll({ nativeEvent: { contentOffset: { y } } })}
      >
        <OrgIdentitySheet
          logoUrl={account.avatar_url ?? orgLocation?.restaurant?.logo_url ?? null}
          name={account.name}
          verified={account.is_verified}
          category={orgCategoryLabel(account, orgLocation?.business)}
          ratingSummary={heroRating}
          openState={describeOpenState(openingHours)}
          address={address}
          onOpenLocation={hasValidCoords ? openMap : undefined}
          onRatingPress={() => setRatingModalOpen(true)}
        />

        {/* Extern status, bio and thumbs vote under the identity header */}
        <View style={styles.identityBlock}>
          {followRow}
          {isUnclaimed(account) && (
            <UnclaimedOrganiserCard
              accountId={account.id}
              accountName={account.name}
              agentCharacter={account.agent_character}
              onMessage={messageUnclaimed}
            />
          )}
          {showExternBadge && (
            <View style={styles.pillRow}>
              <View style={[styles.subTypePill, { backgroundColor: colors.surfaceSecondary }]}>
                <Text style={[styles.subTypeText, { color: colors.textSecondary }]}>
                  Extern · {account.extern_status === 'pending' ? 'in Prüfung' : 'abgelehnt'}
                </Text>
              </View>
            </View>
          )}

          {account.bio ? (
            <Text style={[styles.bioText, { color: colors.textPrimary }]}>{account.bio}</Text>
          ) : null}

          <View>
            <ThumbsVote
              interactive
              size="md"
              upCount={voteSummary?.up_count ?? null}
              userVote={accountUserVote}
              onVote={(v) => {
                if (!voteSignedIn) return;
                if (accountUserVote === v) clearAccountVoteState();
                else setAccountVote(v);
              }}
            />
            {!voteSignedIn && (
              <Text style={[styles.bioText, { color: colors.textTertiary, marginTop: 6 }]}>
                Melde dich an, um zu bewerten.
              </Text>
            )}
          </View>
        </View>

        {/* Selling ("Zu verkaufen") + open ads ("Anzeigen") rows, above the tabs */}
        <ProfileOfferRows listings={listings} deals={deals} />

        {/* Tabs */}
        <View style={styles.tabsWrap}>
          <ProfileTabs
            tabs={[
              ...(account.sub_type === 'restaurant'
                ? [{ key: 'menu' as const, label: 'Speisekarte' }]
                : []),
              { key: 'info' as const, label: 'Info' },
              { key: 'posts' as const, label: 'Beiträge', count: posts.length },
            ]}
            active={activeTab}
            onChange={(key) => setTabSelection(key as TabKey)}
          />
        </View>

        {/* slot 4 — featured grid */}
        {activeTab === 'menu' && isRestaurant && !gastroData.loading && gastroData.categories.length > 0 ? (
          <FeaturedMenuItemsGrid
            accountId={account.id}
            items={gastroData.categories.flatMap((c) => c.items)}
            voteSummaries={gastroData.voteSummaries}
          />
        ) : (
          <View />
        )}

        {/* slot 5 — in-flow sticky category bar. Records its Y position
            via onLayout so handleScroll knows when to show the absolute
            overlay copy at the top. The in-flow bar stays in the layout
            (so menu rows don't jump) but is hidden with opacity: 0 while
            the overlay is visible — so the user only sees one bar. */}
        {showStickyBar ? (
          <View
            onLayout={(e) => { slot5Y.current = e.nativeEvent.layout.y; }}
            style={{ opacity: isBarStuck ? 0 : 1 }}
            pointerEvents={isBarStuck ? 'none' : 'auto'}
          >
            <StickyCategoryBar
              categories={stickyCategoriesProp}
              activeIndex={activeCategoryIdx}
              onSelect={jumpToCategory}
              onOpenSheet={openCategoriesSheet}
            />
          </View>
        ) : (
          <View />
        )}

        {/* slot 6 — menu content */}
        {activeTab === 'menu' && isRestaurant ? (
          gastroData.loading ? (
            <MenuSkeleton />
          ) : (
            <View
              onLayout={(e) => handleWrapperLayout(e.nativeEvent.layout.y)}
              style={{ paddingBottom: 24 }}
            >
              {gastroData.categories.map((cat) => (
                <View
                  key={cat.id}
                  onLayout={(e) => handleCategoryLayout(cat.id, e.nativeEvent.layout.y)}
                  style={[styles.gastroCategorySection, { borderTopColor: colors.border }]}
                >
                  <Text style={[styles.gastroCategoryName, { color: colors.textPrimary }]}>{cat.name}</Text>
                  {cat.items.length === 0 ? (
                    <Text style={[styles.gastroEmpty, { color: colors.textSecondary }]}>Keine Gerichte</Text>
                  ) : (
                    cat.items.map((item, idx) => (
                      <Pressable
                        key={item.id}
                        onPress={() => router.push(`/account/${account.id}/menu/${item.id}` as any)}
                        style={[
                          styles.gastroItemRow,
                          idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.gastroItemName, { color: colors.textPrimary }]} numberOfLines={1}>{item.name}</Text>
                          <View style={styles.gastroMetaRow}>
                            {hasMenuPrice(item.price) && (
                              <Text style={[styles.gastroItemPrice, { color: colors.textPrimary }]}>
                                {item.has_variants ? `ab €${item.price.toFixed(2)}` : `€${item.price.toFixed(2)}`}
                              </Text>
                            )}
                            <MenuItemThumbs summary={gastroData.voteSummaries[item.id] ?? null} />
                          </View>
                          {!!item.description && (
                            <Text style={[styles.gastroItemDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                              {item.description}
                            </Text>
                          )}
                        </View>
                        {item.image_url ? (
                          <MenuImage uri={item.image_url} thumbUri={item.image_thumb_url} borderRadius={8} style={styles.gastroThumb} />
                        ) : null}
                      </Pressable>
                    ))
                  )}
                </View>
              ))}
            </View>
          )
        ) : (
          <View />
        )}

        {/* slot 7 — info tab */}
        {activeTab === 'info' ? (
          <InlineErrorBoundary label="org-info">{renderInfoTab()}</InlineErrorBoundary>
        ) : (
          <View />
        )}

        {/* slot 8 — posts tab */}
        {activeTab === 'posts' ? (
          <InlineErrorBoundary label="org-posts-list">
            <AccountPostsList accountId={account.id} />
          </InlineErrorBoundary>
        ) : (
          <View />
        )}
      </CollapsingHeroScreen>


      {/* Sticky category bar — rendered OUTSIDE the ScrollView as an
          absolute overlay so its taps aren't fought over by the parent
          ScrollView's gesture recognizer (which was the root cause of
          taps failing when the bar was sticky via stickyHeaderIndices).
          Offset by safe-area top so the bar sits below the status bar /
          notch on every device. */}
      {showStickyBar && isBarStuck && (
        <View
          pointerEvents="box-none"
          style={[styles.stickyOverlay, { top: insets.top + DETAIL_HEADER_BAR, backgroundColor: colors.background }]}
        >
          <StickyCategoryBar
            categories={stickyCategoriesProp}
            activeIndex={activeCategoryIdx}
            onSelect={jumpToCategory}
            onOpenSheet={openCategoriesSheet}
          />
        </View>
      )}

      <RatingModal
        visible={ratingModalOpen}
        accountId={account.id}
        accountName={account.name}
        onClose={closeRatingModal}
      />
      {isRestaurant && (
        <MenuCategoriesSheet
          visible={categoriesSheetOpen}
          categories={stickyCategoriesProp}
          activeIndex={activeCategoryIdx}
          onSelect={(idx) => { setCategoriesSheetOpen(false); setTimeout(() => jumpToCategory(idx), 200); }}
          onClose={() => setCategoriesSheetOpen(false)}
        />
      )}
      {isRestaurant && (
        <MenuSearchModal
          visible={searchModalOpen}
          accountId={account.id}
          onClose={() => setSearchModalOpen(false)}
        />
      )}
    </SafeAreaView>
  );
}

// Skeleton tree shaped to mirror the real screen: photo, identity sheet
// (logo, name, category, meta line, location row), bio + vote, tab strip and
// the menu (featured cards, category bar, rows matching `gastroItemRow`).
// When the real content arrives, each placeholder swaps into its matching
// slot in place, so the user perceives one continuous loading state.
function AccountPageSkeleton({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  return (
    <CollapsingHeroScreen
      heroHeight={HERO_HEIGHT}
      onBack={onBack}
      loading
      contentContainerStyle={styles.scrollContent}
      skeleton={
        <>
          {/* Info sheet — logo, name, category, meta line, location row */}
          <View style={styles.skeletonSheet}>
            <View style={[styles.skeletonLogo, { borderColor: colors.background, backgroundColor: colors.background }]}>
              <Bone width={68} height={68} radius={34} />
            </View>
            <Bone width="70%" height={30} radius={6} />
            <Bone width={110} height={16} radius={4} />
            <Bone width="60%" height={18} radius={4} />
            <Bone width="100%" height={50} radius={14} style={{ marginTop: 8 }} />
          </View>

          {/* Bio + thumbs vote */}
          <View style={styles.identityBlock}>
            <Bone width="95%" height={14} radius={4} />
            <Bone width="65%" height={14} radius={4} />
            <Bone width={88} height={34} radius={17} />
          </View>

          {/* Tab strip */}
          <View style={[styles.tabsWrap, styles.skeletonTabs, { borderBottomColor: colors.border }]}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={styles.skeletonTab}>
                <Bone width={72} height={14} radius={4} />
              </View>
            ))}
          </View>

          <MenuSkeleton />
        </>
      }
    />
  );
}

// Menu part of the skeleton: "Beliebte Gerichte" cards (FeaturedMenuItemsGrid),
// the category bar (StickyCategoryBar) and one category of rows.
function MenuSkeleton() {
  const { colors } = useTheme();
  return (
    <View>
      <View style={styles.skeletonFeatured}>
        <Bone width={170} height={22} radius={4} style={{ marginHorizontal: 16, marginBottom: 12 }} />
        <ScrollView horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.skeletonFeaturedRow}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ width: 160, gap: 8 }}>
              <Bone width={160} height={160} radius={12} />
              <Bone width="80%" height={14} radius={4} />
              <Bone width="40%" height={13} radius={4} />
            </View>
          ))}
        </ScrollView>
      </View>

      <View style={[styles.skeletonCategoryBar, { borderBottomColor: colors.border }]}>
        <Bone width={40} height={40} radius={20} />
        {[64, 88, 56, 72].map((w, i) => (
          <Bone key={i} width={w} height={14} radius={4} />
        ))}
      </View>

      <View style={[styles.gastroCategorySection, { borderTopColor: colors.border }]}>
        <Bone width={140} height={22} radius={4} style={{ marginBottom: 12 }} />
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[styles.gastroItemRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
          >
            <View style={{ flex: 1, gap: 8 }}>
              <Bone width="60%" height={16} radius={4} />
              <Bone width="30%" height={13} radius={4} />
              <Bone width="90%" height={13} radius={4} />
            </View>
            <Bone width={96} height={96} radius={8} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: 'MonaSansSemiCondensed-SemiBold',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    fontFamily: 'MonaSans-Regular',
  },
  scrollContent: {
    paddingBottom: 40,
  },
  backPill: {
    position: 'absolute',
    left: 16,
  },
  followRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8 },
  identityBlock: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  skeletonLogo: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    marginTop: -62,
    marginBottom: 2,
  },
  skeletonTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  skeletonTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 16,
  },
  skeletonFeatured: {
    paddingTop: 16,
    paddingBottom: 8,
  },
  skeletonFeaturedRow: {
    paddingHorizontal: 16,
    gap: 12,
  },
  skeletonCategoryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  skeletonSheet: {
    paddingHorizontal: 16,
    paddingTop: 24,
    gap: 10,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  subTypePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  subTypeText: {
    fontSize: 13,
    fontFamily: 'MonaSans-Medium',
  },
  tabsWrap: {
    marginTop: 20,
  },
  section: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderTopWidth: 1,
    marginHorizontal: 16,
    marginTop: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  // The mini-app rail brings its own 16px gutter; the header keeps the section's inset.
  sectionFlush: { paddingHorizontal: 0 },
  sectionHeaderInset: { paddingHorizontal: 16 },
  sectionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: 'MonaSansSemiCondensed-SemiBold',
    marginBottom: 8,
  },
  sectionCount: {
    fontSize: 13,
    fontFamily: 'MonaSans-Medium',
    marginBottom: 8,
  },
  bioText: {
    fontSize: 15,
    fontFamily: 'MonaSans-Regular',
    lineHeight: 22,
  },
  linkText: {
    fontSize: 15,
    fontFamily: 'MonaSans-Medium',
  },
  membersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  membersCount: {
    fontSize: 14,
    fontFamily: 'MonaSans-Medium',
  },
  hList: {
    gap: 12,
    paddingRight: 16,
  },
  mediaCard: {
    width: 200,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  mediaCardImage: {
    width: '100%',
    height: 110,
  },
  mediaCardBody: {
    padding: 10,
    gap: 4,
  },
  mediaCardTitle: {
    fontSize: 14,
    fontFamily: 'MonaSans-SemiBold',
    lineHeight: 18,
  },
  mediaCardMeta: {
    fontSize: 12,
    fontFamily: 'MonaSans-Medium',
  },
  locationButton: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'flex-start',
  },
  openStatus: {
    fontSize: 13,
    fontFamily: 'MonaSans-Medium',
  },
  hoursList: {
    gap: 6,
  },
  hoursRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hoursDay: {
    fontSize: 14,
    fontFamily: 'MonaSans-Medium',
    width: 40,
  },
  hoursTime: {
    fontSize: 14,
    fontFamily: 'MonaSans-Regular',
  },
  ctaButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  ctaButtonText: {
    fontSize: 14,
    fontFamily: 'MonaSansSemiCondensed-Bold',
  },
  gastroCategorySection: {
    paddingHorizontal: 16,
    paddingTop: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  gastroCategoryName: {
    fontSize: 22,
    fontFamily: 'MonaSans-Medium',
    marginBottom: 12,
  },
  gastroEmpty: {
    fontSize: 14,
    fontFamily: 'MonaSans-Regular',
    paddingVertical: 12,
  },
  gastroItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  gastroItemName: {
    fontSize: 16,
    fontFamily: 'MonaSans-Medium',
  },
  gastroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  gastroItemPrice: {
    fontSize: 13,
    fontFamily: 'MonaSans-Regular',
  },
  gastroItemDesc: {
    fontSize: 13,
    fontFamily: 'MonaSans-Regular',
    marginTop: 4,
  },
  gastroThumb: {
    width: 96,
    height: 96,
    borderRadius: 8,
  },
  statusBarBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 101,
  },
  stickyOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 100,
    // `top` is set inline from useSafeAreaInsets().top so the bar
    // clears the status bar / dynamic island on every device.
  },
});
