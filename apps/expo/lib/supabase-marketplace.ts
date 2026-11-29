import { supabase } from './supabase';
import type { MarketplaceListingRecord } from './types';
import { trackEvent } from './analytics/track';

export type SellerProfile = {
  accountId: string;
  name: string;
  avatarUrl: string | null;
  /** Set for personal sellers — their profile lives at /user/[username]. */
  username?: string | null;
};

// Never surface a wallet address as a display name. `accounts.name` is
// defaulted to the truncated owner wallet (e.g. "0x12ab34cd...") when a user
// signs up without a username, so a plain 40-hex regex isn't enough — treat
// anything starting with "0x" as wallet-like.
const isWalletLike = (s: string | null | undefined): boolean =>
  !!s && /^0x[a-fA-F0-9]/.test(s.trim());

/**
 * Resolve a seller wallet address to their personal account profile (name +
 * avatar) for display on the listing detail screen. A wallet can own several
 * accounts (e.g. orgs), so we pick the personal one. The display name is taken
 * from the user's profile (display_name → username) so we never render a raw
 * wallet address; the account name is only used as a last resort when it isn't
 * itself a wallet.
 */
export async function fetchSellerProfileByWallet(
  wallet: string
): Promise<SellerProfile | null> {
  const lower = wallet.toLowerCase();
  const [ownersRes, userRes] = await Promise.all([
    supabase
      .from('account_owners' as any)
      .select('account_id, accounts:account_id(id, account_type, name, avatar_url)')
      .eq('wallet_address', lower),
    supabase
      .from('users')
      .select('username, display_name, profile_picture_url')
      .eq('wallet_address', lower)
      .maybeSingle(),
  ]);

  if (ownersRes.error || !ownersRes.data) return null;

  const rows = ownersRes.data as Array<{
    account_id: string;
    accounts: {
      id: string;
      account_type: 'personal' | 'organisation';
      name: string;
      avatar_url: string | null;
    } | null;
  }>;
  const personal = rows.find((r) => r.accounts?.account_type === 'personal');
  if (!personal?.accounts) return null;

  const user = userRes.data as {
    username: string | null;
    display_name: string | null;
    profile_picture_url: string | null;
  } | null;

  const name =
    (user?.display_name && !isWalletLike(user.display_name) && user.display_name) ||
    (user?.username && !isWalletLike(user.username) && user.username) ||
    (!isWalletLike(personal.accounts.name) && personal.accounts.name) ||
    'Jemand';

  return {
    accountId: personal.accounts.id,
    name,
    avatarUrl: user?.profile_picture_url || personal.accounts.avatar_url,
    username: user?.username ?? null,
  };
}

/**
 * Fetch active marketplace listings
 */
export async function fetchMarketplaceListings(options?: {
  category?: string;
  limit?: number;
}): Promise<MarketplaceListingRecord[]> {
  let query = supabase
    .from('marketplace_listings')
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: false });

  if (options?.category) {
    query = query.eq('category', options.category);
  }
  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching marketplace listings:', error);
    return [];
  }

  return data as MarketplaceListingRecord[];
}

// Only the columns MarketplaceCard reads in its compact rail form plus the
// filter/order columns (see the 42703 note in supabase-deals.ts).
const EXPLORE_LISTING_COLUMNS =
  'id, title, price, price_type, condition, neighborhood, media_urls, status, created_at';

/**
 * Newest active listings for the Erkunden Marktplatz rail: narrowed columns,
 * capped at the rail's size. The overview keeps using fetchMarketplaceListings.
 */
export async function fetchExploreListings(limit = 6): Promise<MarketplaceListingRecord[]> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select(EXPLORE_LISTING_COLUMNS)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Error fetching explore listings:', error);
    return [];
  }

  return (data ?? []) as unknown as MarketplaceListingRecord[];
}

/**
 * Create a new marketplace listing
 */
export async function createMarketplaceListing(listing: {
  seller_wallet_address: string;
  account_id?: string;
  title: string;
  description: string;
  price: number;
  price_type: 'fixed' | 'negotiable' | 'free';
  category: string;
  condition: 'neu' | 'wie_neu' | 'gut' | 'akzeptabel' | null;
  neighborhood?: string;
  media_urls?: string[];
  listing_type?: 'product' | 'service';
  booking_event_type_uri?: string | null;
}): Promise<MarketplaceListingRecord | null> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .insert({
      ...listing,
      status: 'active',
      listing_type: listing.listing_type || 'product',
    })
    .select()
    .single();

  if (error) {
    console.error('Error creating marketplace listing:', error);
    throw error;
  }

  return data as MarketplaceListingRecord;
}

/**
 * Fetch a person's own active marketplace listings — the ones they created on
 * their personal account (`account_id IS NULL`), not via an org. Used to show a
 * "Zu verkaufen" row on their public citizen profile. Wallet is matched
 * case-insensitively because seller wallets may be stored checksummed.
 */
export async function fetchPersonalListingsByWallet(
  wallet: string
): Promise<MarketplaceListingRecord[]> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select('*')
    .ilike('seller_wallet_address', wallet)
    .is('account_id', null)
    .eq('status', 'active')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching personal listings:', error);
    return [];
  }

  return data as MarketplaceListingRecord[];
}

/**
 * Fetch marketplace listings scoped to an org account
 */
export async function fetchOrgListings(
  accountId: string,
  listingType?: 'product' | 'service'
): Promise<MarketplaceListingRecord[]> {
  let query = supabase
    .from('marketplace_listings')
    .select('*')
    .eq('account_id', accountId)
    .neq('status', 'deleted')
    .order('created_at', { ascending: false });

  if (listingType) {
    query = query.eq('listing_type', listingType);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching org listings:', error);
    return [];
  }

  return data as MarketplaceListingRecord[];
}

/**
 * Create a marketplace listing scoped to an org account
 */
export async function createOrgListing(
  accountId: string,
  sellerWalletAddress: string,
  listing: {
    title: string;
    description: string;
    price: number;
    price_type: 'fixed' | 'negotiable' | 'free';
    category: string;
    condition: 'neu' | 'wie_neu' | 'gut' | 'akzeptabel' | null;
    neighborhood?: string;
    media_urls?: string[];
    listing_type: 'product' | 'service';
    booking_event_type_uri?: string | null;
  }
): Promise<MarketplaceListingRecord | null> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .insert({
      ...listing,
      account_id: accountId,
      seller_wallet_address: sellerWalletAddress,
      status: 'active',
    })
    .select()
    .single();

  if (error) {
    console.error('Error creating org listing:', error);
    throw error;
  }

  return data as MarketplaceListingRecord;
}

/**
 * Update a marketplace listing
 */
export async function updateListing(
  id: string,
  updates: Partial<Pick<MarketplaceListingRecord, 'title' | 'description' | 'price' | 'price_type' | 'category' | 'condition' | 'media_urls' | 'status' | 'booking_event_type_uri'>>
): Promise<MarketplaceListingRecord | null> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('Error updating listing:', error);
    throw error;
  }

  return data as MarketplaceListingRecord;
}

/**
 * Delete (soft) a marketplace listing
 */
export async function deleteListing(id: string): Promise<void> {
  const { error } = await supabase
    .from('marketplace_listings')
    .update({ status: 'deleted', updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    console.error('Error deleting listing:', error);
    throw error;
  }
}

/**
 * Fetch a single listing by ID
 */
export async function fetchListingById(id: string): Promise<MarketplaceListingRecord | null> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    console.error('Error fetching listing:', error);
    return null;
  }

  return data as MarketplaceListingRecord;
}

/**
 * Fire-and-forget view increment via the public.increment_listing_views RPC.
 * Mirrors apps/web's trackListingView so the count stays consistent across
 * platforms. Errors are swallowed because view tracking must never block UI.
 */
export async function trackListingView(listingId: string): Promise<void> {
  trackEvent({ objectType: 'listing', objectId: listingId, metric: 'view', surface: 'listing' });
  try {
    await (supabase.rpc as any)('increment_listing_views', { listing_id: listingId });
  } catch {
    // fire-and-forget; ignore errors
  }
}
