export type AddressComponent = {
  long_name: string;
  short_name: string;
  types: string[];
};

// Event date entry for recurring events
export type EventDateRecord = {
  id: string;
  event_id: string;
  date: string; // YYYY-MM-DD
  is_cancelled: boolean;
  notes: string | null;
  created_at: string;
};

export type EventRecord = {
  id: string;
  title: string;
  description: string | null;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM:SS
  end_time: string | null; // HH:MM:SS
  location: string;
  organizer_name: string;
  organizer_email: string;
  organizer_phone: string | null;
  category: string | null;
  /** 'seeded' = collected by an Ortis town agent from an official page (source_url). */
  status: 'pending' | 'approved' | 'rejected' | 'seeded';
  /** Gemeinde (AGS) the event belongs to; Röbel 13071124 by default. */
  place_ags?: string;
  source_url?: string | null;
  image_url: string | null;
  audio_url: string | null;
  website_url: string | null;
  ticket_price: number | null;
  max_attendees: number | null;
  created_at: string;
  updated_at: string;
  is_popular: boolean | null;
  is_cancelled: boolean | null; // Whole event cancelled — shows "Abgesagt" badge
  is_recurring: boolean | null; // Whether event has multiple dates
  // Optional: populated when fetching with dates
  event_dates?: EventDateRecord[];
  // Google Maps location data
  latitude: number | null;
  longitude: number | null;
  place_id: string | null;
  formatted_address: string | null;
  address_components: AddressComponent[] | null;
  // Livestream
  livestream_url: string | null;
  livestream_active: boolean | null;
  // Creator account
  account_id: string | null;
  account?: Account;
  // Normalized display identity, resolved at fetch time (never a wallet).
  // Org accounts → account name/avatar; citizens → owner's users row.
  author?: { name: string; avatarUrl: string | null };
};

// Extended type for event with all dates loaded
export type EventWithDates = EventRecord & {
  event_dates: EventDateRecord[];
};

// Recurrence pattern type for date generation helpers
export type RecurrencePattern = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export type Filters = {
  query: string;
  category: string | 'all';
  freeOnly: boolean;
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
};

export type NewsArticle = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string; // Rich text HTML content
  cover_image_url: string | null;
  author_name: string;
  author_email: string | null;
  category: string | null;
  tags: string[] | null;
  /** 'seeded' = collected by an Ortis town agent from an official page (source_url). */
  status: 'draft' | 'published' | 'archived' | 'seeded';
  place_ags?: string;
  source_url?: string | null;
  is_featured: boolean | null;
  view_count: number;
  published_at: string | null; // ISO timestamp
  created_at: string;
  updated_at: string;
};

export type NewsFilters = {
  query: string;
  category: string | 'all';
  featured: boolean;
};

export type WeatherData = {
  temperature: {
    high: number;
    low: number;
  };
  condition: string;
  conditionCode: string;
  precipitationProbability: number;
  windSpeed: number;
  humidity: number;
  uvIndex: number;
};

export type DeviceInfo = {
  os?: string;
  appVersion?: string;
  deviceModel?: string;
};

export type FeedbackRecord = {
  id: string;
  user_wallet_address: string | null;
  feedback_type: 'bug_report' | 'feature_request' | 'general' | 'improvement';
  subject: string;
  message: string;
  contact_email: string | null;
  contact_phone: string | null;
  device_info: DeviceInfo;
  source?: 'app_form' | 'web_form' | 'mecky';
  status: 'new' | 'in_review' | 'resolved' | 'closed';
  created_at: string;
  updated_at: string;
};

export type MovieRecord = {
  id: string;
  title: string;
  description: string | null;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM:SS
  cover_image_url: string | null;
  trailer_youtube_url: string | null;
  fsk: string | null; // e.g., "FSK 0", "FSK 6", "FSK 12", "FSK 16", "FSK 18"
  status: 'draft' | 'published' | 'archived';
  created_at: string;
  updated_at: string;
};

// Restaurant types
export type OpeningHoursDay = {
  open: string; // HH:MM
  close: string; // HH:MM
  closed?: boolean;
};

export type OpeningHours = {
  monday?: OpeningHoursDay;
  tuesday?: OpeningHoursDay;
  wednesday?: OpeningHoursDay;
  thursday?: OpeningHoursDay;
  friday?: OpeningHoursDay;
  saturday?: OpeningHoursDay;
  sunday?: OpeningHoursDay;
};

export type RestaurantRecord = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  background_color: string;
  address: string | null;
  phone: string | null;
  website_url: string | null;
  opening_hours: OpeningHours | null;
  latitude: number | null;
  longitude: number | null;
  status: 'pending' | 'approved' | 'rejected' | 'published';
  is_featured: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  account_id: string | null;
  /** Linked org account, when embedded (Erkunden rail). */
  account?: Pick<Account, 'cover_url' | 'avatar_url' | 'address' | 'opening_hours'> | null;
};

export type BusinessCategory =
  | 'gastronomie'
  | 'einzelhandel'
  | 'handwerk'
  | 'dienstleistung'
  | 'gesundheit'
  | 'bildung'
  | 'kultur'
  | 'sport'
  | 'tourismus'
  | 'immobilien'
  | 'sonstiges';

export type BusinessRecord = {
  id: string;
  owner_wallet_address: string | null;
  name: string;
  slug: string;
  description: string | null;
  category: BusinessCategory;
  phone: string | null;
  email: string | null;
  website_url: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  opening_hours: OpeningHours | null;
  cover_image_url: string | null;
  logo_url: string | null;
  gallery_images: string[] | null;
  status: 'pending' | 'published' | 'rejected';
  admin_notes: string | null;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
};

export type MapEntityType = 'event' | 'restaurant' | 'business' | 'poi' | 'org';

export type MenuCategoryRecord = {
  id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
};

export type MenuItemRecord = {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  /** ~480 px copy of image_url for lists; null = use image_url. */
  image_thumb_url?: string | null;
  is_vegetarian: boolean;
  is_vegan: boolean;
  is_available: boolean;
  sides_required: boolean;
  sides_label: string;
  variants_label: string;
  sort_order: number;
  created_at: string;
};

export type MenuItemSide = {
  id: string;
  menu_item_id: string;
  name: string;
  description: string | null;
  price_delta: number;
  is_default: boolean;
  sort_order: number;
  created_at: string;
};

export type MenuItemVariant = {
  id: string;
  menu_item_id: string;
  name: string;
  price: number;
  is_default: boolean;
  sort_order: number;
  created_at: string;
};

export type AccountRatingSummary = {
  account_id: string;
  rating_count: number;
  avg_stars: number | null;
};

export type AccountRatingRecord = {
  id: string;
  account_id: string;
  wallet_address: string;
  /** Null when the user commented without rating. */
  stars: number | null;
  comment: string | null;
  created_at: string;
  updated_at: string;
};

export type MenuItemVoteSummary = {
  menu_item_id: string;
  vote_count: number;
  percent_liked: number;
};

export type MenuItemVoteRecord = {
  id: string;
  menu_item_id: string;
  wallet_address: string;
  vote: 1 | -1;
  created_at: string;
};

export type AccountVoteSummary = {
  account_id: string;
  up_count: number;
  down_count: number;
  vote_count: number;
  percent_liked: number;
};

export type AccountVoteRecord = {
  id: string;
  account_id: string;
  wallet_address: string;
  vote: 1 | -1;
  created_at: string;
};

/** "Merken" or "Gewesen" — a person holds exactly one per org. */
export type AccountSaveState = 'to_try' | 'been';

export type AccountSave = {
  id: string;
  account_id: string;
  wallet_address: string;
  state: AccountSaveState;
  created_at: string;
  updated_at: string;
};

export type AccountSaveSummary = {
  account_id: string;
  to_try_count: number;
  been_count: number;
  save_count: number;
};

/** One face in the "Gespeichert von" rail. */
export type SaverProfile = {
  wallet_address: string;
  username: string | null;
  profile_picture_url: string | null;
  state: AccountSaveState;
};

/**
 * A visitor's photo + text ABOUT an org. Not event_experiences — there
 * `account_id` means "posted as this org", here the org is the subject.
 */
export type AccountExperience = {
  id: string;
  account_id: string;
  wallet_address: string;
  content: string;
  media_urls: string[] | null;
  video_url: string | null;
  status: 'published' | 'deleted';
  created_at: string;
  author?: AccountCommentAuthor | null;
};

/** One photo in an organisation's gallery (map sheet + org profile). */
export type AccountPhoto = {
  id: string;
  account_id: string;
  url: string;
  caption: string | null;
  sort_order: number;
  uploaded_by: string;
  created_at: string;
};

export type AccountCommentAuthor = {
  wallet_address: string;
  username: string | null;
  profile_picture_url: string | null;
  is_verified_citizen: boolean | null;
  tier: string | null;
};

/** Reply to an account comment. Lives in its own table — see the migration. */
export type AccountCommentReply = {
  id: string;
  rating_id: string;
  wallet_address: string;
  content: string;
  created_at: string;
  author?: AccountCommentAuthor | null;
};

/**
 * A comment on an org. Backed by `account_ratings`, so a user holds exactly
 * one — editing replaces it. `stars` is null when they commented without
 * rating, which is what the sheet composer writes by default.
 */
export type AccountComment = {
  id: string;
  account_id: string;
  wallet_address: string;
  stars: number | null;
  comment: string | null;
  created_at: string;
  updated_at: string;
  author?: AccountCommentAuthor | null;
  replies: AccountCommentReply[];
  like_count: number;
  liked_by_me: boolean;
};

export type MenuItemWithDetails = MenuItemRecord & {
  sides: MenuItemSide[];
  variants: MenuItemVariant[];
  vote_summary: MenuItemVoteSummary | null;
};

export type SpecialMenuRecord = {
  id: string;
  restaurant_id: string;
  name: string;
  description: string | null;
  cover_image_url: string | null;
  icon_image_url: string | null;
  price: number | null;
  start_date: string | null; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD
  status: 'draft' | 'published' | 'archived';
  sort_order: number;
  created_at: string;
};

export type SpecialMenuCategoryRecord = {
  id: string;
  special_menu_id: string;
  name: string;
  sort_order: number;
};

export type SpecialMenuItemRecord = {
  id: string;
  special_menu_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number | null;
  is_vegetarian: boolean;
  sort_order: number;
  image_url?: string | null;
  image_thumb_url?: string | null;
};

/** Active Mittagstisch for the Erkunden rail: menu + its dishes (with their day category) + the restaurant. */
export type SpecialMenuWithItems = SpecialMenuRecord & {
  restaurant:
    | (Pick<RestaurantRecord, 'name' | 'slug' | 'logo_url'> & {
        account?: Pick<Account, 'avatar_url'> | null;
      })
    | null;
  special_menu_items: (SpecialMenuItemRecord & { category?: { name: string } | null })[];
};

// Extended types with relations
export type MenuCategoryWithItems = MenuCategoryRecord & {
  menu_items: MenuItemRecord[];
};

export type RestaurantWithMenus = RestaurantRecord & {
  menu_categories: MenuCategoryWithItems[];
  special_menus: SpecialMenuRecord[];
};

export type SpecialMenuCategoryWithItems = SpecialMenuCategoryRecord & {
  special_menu_items: SpecialMenuItemRecord[];
};

export type SpecialMenuWithDetails = SpecialMenuRecord & {
  restaurant: RestaurantRecord;
  special_menu_categories: SpecialMenuCategoryWithItems[];
};

export type NotificationLogEntry = {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  data: { type?: 'event' | 'news'; eventId?: string; slug?: string; [key: string]: unknown } | null;
  status: string;
  created_at: string;
};

// User tiers — unified role system
export type UserTier = 'guest' | 'tourist' | 'citizen';

// Account types
export type AccountType = 'personal' | 'organisation';
export type OrgSubType =
  | 'restaurant'
  | 'unternehmen'
  | 'verein'
  | 'stadt'
  | 'fraktion'
  | 'journalist';
/** @deprecated Use OrgSubType instead */
export type OrgType = OrgSubType;

export type ExternStatus = 'pending' | 'approved' | 'rejected';

export type Account = {
  id: string;
  account_type: AccountType;
  sub_type: OrgSubType | null;
  name: string;
  bio: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  /** Ortis: 'unclaimed' = auto-created from crawled events, run by an AI agent until the organiser claims it. */
  claim_status?: 'claimed' | 'unclaimed';
  /** Agent character id (stine, klaas, …) for unclaimed profiles. */
  agent_character?: string | null;
  website_url?: string | null;
  is_verified: boolean;
  slug: string | null;
  is_extern: boolean;
  extern_status: ExternStatus | null;
  extern_reason: string | null;
  extern_reviewed_by: string | null;
  extern_reviewed_at: string | null;
  contact_email: string | null;
  opening_hours: OpeningHours | null;
  /** Public postal address of the org, as displayed in the app. */
  address: string | null;
  /**
   * Map pin for orgs that have no restaurants/businesses row of their own
   * (Vereine, Fraktionen, die Stadt). Null when the org is already on the map
   * through its own place — otherwise it would draw a second pin on top of it.
   */
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  updated_at: string;
};

/** The columns OrgAccountCard reads — what the Erkunden rail fetches. */
export type OrgAccountCardRecord = Pick<
  Account,
  'id' | 'name' | 'avatar_url' | 'cover_url' | 'address' | 'is_verified'
>;

// ── Org sub-type labels & feature gating ──────────────────────────

export const SUB_TYPE_LABELS: Record<OrgSubType, string> = {
  restaurant: 'Restaurant',
  unternehmen: 'Unternehmen',
  verein: 'Verein',
  stadt: 'Stadt',
  fraktion: 'Fraktion',
  journalist: 'Journalist:in',
};

export const SUB_TYPE_EMOJI: Record<OrgSubType, string> = {
  restaurant: '🍽️',
  unternehmen: '🏪',
  verein: '🤝',
  stadt: '🏛️',
  fraktion: '⚖️',
  journalist: '📝',
};

export type SubTypeFeatures = {
  blog: boolean;
  members: boolean;
  openingHours: boolean;
  products: boolean;
  ads: boolean;
  events: boolean;
  partner: boolean;
};

export function subTypeFeatures(subType: OrgSubType | null): SubTypeFeatures {
  switch (subType) {
    case 'restaurant':
    case 'unternehmen':
      return { blog: true, members: true, openingHours: true, products: true, ads: true, events: true, partner: true };
    case 'verein':
    case 'stadt':
    case 'fraktion':
      return { blog: true, members: true, openingHours: true, products: false, ads: false, events: true, partner: false };
    case 'journalist':
      return { blog: true, members: true, openingHours: true, products: false, ads: false, events: false, partner: false };
    default:
      return { blog: false, members: false, openingHours: false, products: false, ads: false, events: false, partner: false };
  }
}

export function isOrgAccount(account: Account | null | undefined): boolean {
  return !!account && account.account_type === 'organisation';
}

export function canPublishBlog(account: Account | null | undefined): boolean {
  if (!account || account.account_type !== 'organisation') return false;
  if (!account.is_extern) return true;
  return account.extern_status === 'approved';
}

export function isExternPending(account: Account | null | undefined): boolean {
  return !!account && account.is_extern && account.extern_status === 'pending';
}

// ── Blog articles (org-published) ──────────────────────────────────

export type BlogArticle = {
  id: string;
  account_id: string;
  author_account_id: string | null;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string; // HTML
  cover_image_url: string | null;
  category: string | null;
  tags: string[];
  status: 'draft' | 'published' | 'archived';
  is_featured: boolean;
  view_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AccountOwner = {
  account_id: string;
  wallet_address: string;
  role: 'owner' | 'admin' | 'member';
  invited_by: string | null;
  joined_at: string;
};

// Backward compatibility aliases
export type UserRole = UserTier;
export type AppMode = 'tourist' | 'citizen' | 'org';

export type UserRecord = {
  id: string;
  wallet_address: string;
  tier: UserTier;
  username: string | null;
  display_name: string | null;
  bio: string | null;
  profile_picture_url: string | null;
  cover_image_url: string | null;
  phone_number: string | null;
  phone_verified: boolean;
  email: string | null;
  email_verified: boolean;
  auth_provider: string | null;
  nft_balance: number;
  has_delegated: boolean;
  delegate_address: string | null;
  is_verified_citizen: boolean;
  citizen_verification_date: string | null;
  verification_status: 'pending' | 'approved' | 'rejected';
  neighborhood: string | null;
  interests: string[];
  vereine: string[];
  gamification_points: number;
  total_votes_cast: number;
  voting_streak: number;
  last_vote_date: string | null;
  achievements: unknown[];
  active_account_id: string | null;
  privacy_settings: Record<string, string>;
  preferred_role: 'buerger' | 'tourist' | 'organisation' | null;
  onboarding_completed_at: string | null;
  terms_accepted_at: string | null;
  /** Denormalized asset_url of the currently-equipped profile_frame reward. Synced via DB trigger. */
  equipped_frame_asset_url: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string;
};

// Business deal types
export type DealType = 'discount' | 'special' | 'event' | 'new_product';
export type DealStatus = 'draft' | 'active' | 'paused' | 'expired';

export type BusinessDealRecord = {
  id: string;
  business_id: string;
  title: string;
  description: string | null;
  deal_type: DealType;
  deal_value: string | null;
  image_url: string | null;
  media_urls: string[] | null;
  video_url: string | null;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  status: DealStatus;
  is_boosted: boolean;
  boost_expires_at: string | null;
  views_count: number;
  clicks_count: number;
  created_at: string;
  updated_at: string;
};

export type CreateDealInput = Pick<BusinessDealRecord, 'business_id' | 'title' | 'deal_type'> &
  Partial<Pick<BusinessDealRecord, 'description' | 'deal_value' | 'image_url' | 'start_date' | 'end_date' | 'status'>>;

export type CreateBusinessInput = Pick<BusinessRecord, 'name' | 'category'> &
  Partial<Pick<BusinessRecord, 'description' | 'phone' | 'email' | 'website_url' | 'address' | 'cover_image_url' | 'logo_url'>> & {
  owner_wallet_address: string;
};

export type DealAnalytics = {
  totalDeals: number;
  activeDeals: number;
  totalViews: number;
  totalClicks: number;
  boostedDeals: number;
  dealsByType: Record<DealType, number>;
};

export type AccountMode = 'personal' | 'business'; // deprecated — use Account system

// ── Org member management & invites ─────────────────────────────────

export type OrgRole = 'owner' | 'admin' | 'member';

export type InviteTokenStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';

export type InviteToken = {
  id: string;
  account_id: string;
  role: 'admin' | 'member';
  invited_by: string;
  invited_wallet: string | null;
  token: string;
  status: InviteTokenStatus;
  expires_at: string;
  created_at: string;
};

export type InviteTokenWithUser = InviteToken & {
  invited_user?: Pick<UserRecord, 'username' | 'profile_picture_url' | 'tier'>;
};

export type InviteTokenWithAccount = InviteToken & {
  account: Account;
  inviter?: Pick<UserRecord, 'username' | 'profile_picture_url'>;
};

export type UserNotification = {
  id: string;
  recipient_wallet: string;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
};

export type MemberWithProfile = AccountOwner & {
  user: Pick<UserRecord, 'username' | 'profile_picture_url' | 'tier'>;
};

// Marketplace listing types
export type MarketplacePriceType = 'fixed' | 'negotiable' | 'free';
export type MarketplaceCondition = 'neu' | 'wie_neu' | 'gut' | 'akzeptabel';
export type MarketplaceListingType = 'product' | 'service';

export type MarketplaceListingRecord = {
  id: string;
  seller_wallet_address: string;
  account_id: string | null;
  title: string;
  description: string | null;
  price: number;
  price_type: MarketplacePriceType;
  category: string;
  condition: MarketplaceCondition | null;
  neighborhood: string | null;
  media_urls: string[] | null;
  listing_type: MarketplaceListingType;
  /** Calendly event type this listing books natively (null = off; "Anfragen" stays primary). */
  booking_event_type_uri?: string | null;
  status: 'active' | 'sold' | 'reserved' | 'deleted';
  views_count: number;
  created_at: string;
  updated_at: string;
};

// Extended deal record with joined business info
export type BusinessDealWithBusiness = BusinessDealRecord & {
  business?: Pick<BusinessRecord, 'id' | 'name' | 'slug' | 'logo_url' | 'category'>;
};

// App release config — singleton row driving the "Update available" modal.
export type AppReleaseConfig = {
  id: number;
  ios_latest_version: string;
  android_latest_version: string;
  ios_store_url: string;
  android_store_url: string;
  title_de: string;
  body_de: string;
  cta_label_de: string;
  dismiss_label_de: string;
  is_active: boolean;
  updated_at: string;
  /** Optional hero image (e.g. an event flyer); missing on DBs before 20261107a. */
  image_url?: string | null;
};

// Announcement (generic full-screen modal for promotions, updates, etc.)
export type AnnouncementRecord = {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_link: string | null;
  cta_type: 'deep_link' | 'external_url';
  is_active: boolean;
  priority: number;
  show_once: boolean;
  starts_at: string | null;
  ends_at: string | null;
  min_app_version: string | null;
  max_app_version: string | null;
  created_at: string;
  updated_at: string;
};
