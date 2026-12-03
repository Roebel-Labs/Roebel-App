// apps/expo/lib/feed-sections.ts
import type {
  FeedType,
  ServiceAlertRecord,
  BusinessDealWithBusiness,
  ProposalFeedRecord,
  ProposalCommentFeedRecord,
  ForumThreadRecord,
  BuergerratSummary,
} from '@/lib/types/feed';
import type {
  EventRecord,
  MarketplaceListingRecord,
  NewsArticle,
  MovieRecord,
  RestaurantRecord,
  SpecialMenuWithItems,
} from '@/lib/types';
import { fetchActiveServiceAlerts, fetchUpcomingEventsForFeed, type PlaceFilter } from '@/lib/supabase-posts';
import { ROEBEL_AGS } from '@/lib/place-prefs';
import { fetchActiveDeals } from '@/lib/supabase-deals';
import { fetchMarketplaceListings } from '@/lib/supabase-marketplace';
import { fetchRecentNews } from '@/lib/supabase-news';
import { fetchUpcomingMovies } from '@/lib/supabase-cinema';
import { fetchFeaturedRestaurants, fetchActiveSpecialMenus } from '@/lib/supabase-restaurants';
import { fetchProposals, type SupabaseProposal } from '@/lib/supabase-proposals';
import { fetchRecentProposalComments } from '@/lib/supabase-proposal-comments';
import { fetchBuergerratSummary, fetchRecentForumThreads } from '@/lib/supabase-forum';

export type FeedSections = {
  alerts: ServiceAlertRecord[];
  deals: BusinessDealWithBusiness[];
  marketplace: MarketplaceListingRecord[];
  events: EventRecord[];
  news: NewsArticle[];
  movies: MovieRecord[];
  restaurants: RestaurantRecord[];
  specialMenus: SpecialMenuWithItems[];
  proposals: SupabaseProposal[];
  proposalComments: ProposalCommentFeedRecord[];
  forumThreads: ForumThreadRecord[];
  buergerrat: BuergerratSummary | null;
};

/**
 * The non-post feed sections (alerts, deals, events, news, …) bundled into a
 * single cacheable unit. Runs its sub-fetches in parallel; failures inside a
 * sub-fetch resolve to [] (each lib fn already catches), so one slow/broken
 * section can never block or break the others — and, unlike before, none of
 * them block the posts from rendering.
 */
export async function fetchFeedSections(feedType: FeedType, scope?: PlaceFilter): Promise<FeedSections> {
  // Röbel-only rails (no place_ags on their tables) disappear for places outside Röbel.
  const roebel = !scope?.enabled || scope.ags.includes(ROEBEL_AGS);
  const isMain = feedType === 'main';
  const isRathaus = feedType === 'rathaus' && roebel;
  const emptyArr = Promise.resolve([] as any[]);

  const [
    alerts,
    deals,
    marketplace,
    events,
    news,
    movies,
    restaurants,
    specialMenus,
    proposals,
    proposalComments,
    forumThreads,
    buergerrat,
  ] = await Promise.all([
    roebel ? fetchActiveServiceAlerts() : emptyArr,
    isMain && roebel ? fetchActiveDeals() : emptyArr,
    isMain && roebel ? fetchMarketplaceListings({ limit: 5 }) : emptyArr,
    isMain ? fetchUpcomingEventsForFeed(5, scope) : emptyArr,
    isMain ? fetchRecentNews(5, scope) : emptyArr,
    isMain && roebel ? fetchUpcomingMovies(6) : emptyArr,
    isMain && roebel ? fetchFeaturedRestaurants() : emptyArr,
    isMain && roebel ? fetchActiveSpecialMenus(3) : emptyArr,
    (isMain && roebel) || isRathaus ? fetchProposals().catch(() => []) : emptyArr,
    isRathaus ? fetchRecentProposalComments(50).catch(() => []) : emptyArr,
    isRathaus ? fetchRecentForumThreads(30).catch(() => []) : emptyArr,
    (isMain && roebel) || isRathaus ? fetchBuergerratSummary().catch(() => null) : Promise.resolve(null),
  ]);

  return {
    alerts,
    deals: deals as BusinessDealWithBusiness[],
    marketplace: marketplace as MarketplaceListingRecord[],
    events: events as EventRecord[],
    news: news as NewsArticle[],
    movies: movies as MovieRecord[],
    restaurants: restaurants as RestaurantRecord[],
    specialMenus: specialMenus as SpecialMenuWithItems[],
    proposals: proposals as SupabaseProposal[],
    proposalComments: proposalComments as ProposalCommentFeedRecord[],
    forumThreads: forumThreads as ForumThreadRecord[],
    buergerrat: buergerrat as BuergerratSummary | null,
  };
}
