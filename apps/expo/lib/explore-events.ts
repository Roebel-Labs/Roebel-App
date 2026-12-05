import { isSameWeek, parseISO, startOfDay } from 'date-fns';
import type { EventRecord } from './types';
import { isEventInRoebel } from './utils';

const ROEBEL_AGS = '13071124';

/**
 * "Local" = belongs to the reader's place. Events of another Gemeinde (Ortis town agents,
 * place_ags ≠ Röbel) only reach the list because the query is already scoped to the
 * reader's Heimatort/area, so they are local. Röbel-tagged events keep the old address
 * check (Röbel rows include trips to the surroundings, shown under "In der Nähe").
 */
export function isLocalEvent(event: EventRecord): boolean {
  if (event.place_ags && event.place_ags !== ROEBEL_AGS) return true;
  return isEventInRoebel(event.location, event.formatted_address, event.address_components);
}

export type ExploreEventBuckets = {
  /** Upcoming events this ISO week (Mon–Sun) that take place in Röbel. */
  thisWeek: EventRecord[];
  /** Upcoming non-popular events beyond this week that take place in Röbel. */
  later: EventRecord[];
  /** Upcoming non-popular events outside Röbel, any week. */
  nearby: EventRecord[];
};

const dayStamp = (date: Date) => startOfDay(date).getTime();

/**
 * One pass over the explore event list that yields every rail's bucket.
 * The rails used to re-filter the full list independently (three passes,
 * each re-parsing every date); this parses each event once and keeps the
 * exact per-rail semantics. Past events are dropped everywhere — the query
 * already filters server-side, but a persisted cache restored on a later
 * day still carries yesterday's rows.
 */
export function partitionExploreEvents(
  events: EventRecord[],
  now: Date = new Date()
): ExploreEventBuckets {
  const today = dayStamp(now);
  const thisWeek: EventRecord[] = [];
  const later: EventRecord[] = [];
  const nearby: EventRecord[] = [];

  for (const event of events) {
    const day = dayStamp(parseISO(event.date));
    if (day < today) continue;

    const inWeek = isSameWeek(day, now, { weekStartsOn: 1 });
    const inRoebel = isLocalEvent(event);
    const popular = event.is_popular === true;

    if (inWeek && inRoebel) thisWeek.push(event);
    if (!inWeek && !popular && inRoebel) later.push(event);
    if (!inRoebel && !popular) nearby.push(event);
  }

  return { thisWeek, later, nearby };
}

/** Deterministic 0..1 hash of an id + seed, for a random but stable order within a session. Pure. */
function jitter(id: string, seed: number): number {
  let h = Math.floor(seed * 2 ** 31) | 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h ^ id.charCodeAt(i), 2654435761) + 1) | 0;
  return ((h >>> 0) % 100_000) / 100_000;
}

/**
 * Highlights (hero carousel): upcoming events ranked by how many people are interested;
 * equal counts (e.g. all 0 in a newly seeded town) in random order. Events an editor marked
 * popular come first. Events with an image are preferred; without enough of them the rest
 * fills up. `seed` changes per app session, so the picks rotate. Pure.
 */
export function rankHighlights(
  events: EventRecord[],
  interestCounts: Record<string, number>,
  seed: number,
  limit = 5,
  now: Date = new Date()
): EventRecord[] {
  const today = dayStamp(now);
  const seen = new Set<string>();
  const upcoming = events.filter((e) => {
    if (seen.has(e.id) || e.is_cancelled) return false;
    seen.add(e.id);
    return dayStamp(parseISO(e.date)) >= today;
  });
  const score = (e: EventRecord) =>
    (e.is_popular ? 1_000_000 : 0) + (interestCounts[e.id] ?? 0) * 10 + jitter(e.id, seed);
  const ranked = [...upcoming].sort((a, b) => score(b) - score(a));
  const withImage = ranked.filter((e) => !!e.image_url);
  const picks = withImage.slice(0, limit);
  if (picks.length < limit) picks.push(...ranked.filter((e) => !e.image_url).slice(0, limit - picks.length));
  return picks;
}

/**
 * Hero cards: the popular events that are still upcoming. Returns the input
 * array itself when nothing is dropped so memoized consumers keep identity.
 */
export function selectHeroEvents(popular: EventRecord[], now: Date = new Date()): EventRecord[] {
  const today = dayStamp(now);
  const upcoming = popular.filter((event) => dayStamp(parseISO(event.date)) >= today);
  return upcoming.length === popular.length ? popular : upcoming;
}
