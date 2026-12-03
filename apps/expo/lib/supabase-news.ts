import { supabase } from './supabase';
import type { NewsArticle } from './types';
import { withPlace, newsStatuses } from './place-scope';
import type { PlaceFilter } from './supabase-posts';

/**
 * Fetch recent published news articles for feed integration
 */
export async function fetchRecentNews(limit: number = 5, scope?: PlaceFilter): Promise<NewsArticle[]> {
  let q = supabase
    .from('news_articles')
    .select('*')
    .in('status', scope ? newsStatuses(scope) : ['published']);
  if (scope) q = withPlace(q, scope);
  const { data, error } = await q
    .order('published_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Error fetching news:', error);
    return [];
  }

  return data as NewsArticle[];
}
