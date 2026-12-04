/**
 * Place scope (Ortis multi-tenancy): which Gemeinden' content the app shows right now.
 *
 * Every local row carries `place_ags` (migration 20261203b_place_tenancy, default Röbel).
 * The scope comes only from the place prefs the user sets in the onboarding and in
 * Profil → Mein Ort & Interessen (one app-wide store, `usePlacePrefs`):
 *   - no Heimatort chosen (existing Röbel users)  → Röbel only, exactly like before
 *   - Heimatort + "Mein Gebiet" (radius or drawn)  → Heimatort + every Gemeinde whose centre lies
 *     inside the area
 * Feed, Erkunden, events and news all read this same scope; there is no separate per-screen
 * place picker.
 *
 * Until the tenancy migration is live (`places` table readable) no filter is applied, so the
 * preview build keeps working against the un-migrated database.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { ROEBEL_AGS, getPlacePrefsSnapshot, usePlacePrefs, type PlacePrefs, type Ring } from '@/lib/place-prefs';
import { loadGemeinden, gemeindeByAgs } from '@/lib/gemeinden';

/** Hard cap on Gemeinden per query (a 100 km radius near a city holds several hundred). */
const MAX_SCOPE_AGS = 150;

export type PlaceStatus = 'live' | 'seeding' | 'placeholder';

export interface ScopePlace {
  ags: string;
  name: string;
  /** Registry status; Gemeinden without a `places` row count as placeholder. */
  status: PlaceStatus;
  /** Heimatort / in the area. */
  role: 'home' | 'area';
}

// ── Geometry (pure) ────────────────────────────────────────────────────────────

export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

/** Ray casting; ring = [lng, lat] pairs. */
export function pointInRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Gemeinden (AGS) of the user's area, nearest to the Heimatort first, Heimatort always first.
 * Pure apart from the lazily loaded dataset.
 */
export function areaAgs(prefs: PlacePrefs): string[] {
  if (!prefs.homeAgs) return [ROEBEL_AGS];
  const out = [prefs.homeAgs];
  const { homeLat, homeLng } = prefs;
  if (homeLat == null || homeLng == null) return out;

  const hits: { ags: string; d: number }[] = [];
  if (prefs.regionMode === 'drawn' && prefs.regions?.length) {
    for (const r of loadGemeinden()) {
      if (r[0] === prefs.homeAgs) continue;
      if (prefs.regions.some((poly) => poly[0] && pointInRing(r[4], r[3], poly[0]))) {
        hits.push({ ags: r[0], d: distanceKm(homeLat, homeLng, r[3], r[4]) });
      }
    }
  } else if (prefs.radiusKm) {
    // Cheap bounding box before the haversine.
    const dLat = prefs.radiusKm / 111;
    const dLng = prefs.radiusKm / (111 * Math.cos((homeLat * Math.PI) / 180));
    for (const r of loadGemeinden()) {
      if (r[0] === prefs.homeAgs || Math.abs(r[3] - homeLat) > dLat || Math.abs(r[4] - homeLng) > dLng) continue;
      const d = distanceKm(homeLat, homeLng, r[3], r[4]);
      if (d <= prefs.radiusKm) hits.push({ ags: r[0], d });
    }
  }
  hits.sort((a, b) => a.d - b.d);
  for (const h of hits) {
    if (out.length >= MAX_SCOPE_AGS) break;
    out.push(h.ags);
  }
  return out;
}

// ── Registry (places table) + tenancy probe ────────────────────────────────────

let registry: Map<string, { name: string; status: PlaceStatus }> | null = null;
/** null = not probed yet; false = migration not applied → no filters. */
let tenancyEnabled: boolean | null = null;
let probe: Promise<void> | null = null;

// ── Change notification (registry probe) ───────────────────────────────────────

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
let version = 0;
const getVersion = () => version;
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};

function ensureLoaded(): void {
  if (!probe) {
    probe = (async () => {
      try {
        const { data, error } = await supabase.from('places').select('ags, name, status');
        if (error) throw error;
        registry = new Map((data ?? []).map((p: { ags: string; name: string; status: PlaceStatus }) => [p.ags, { name: p.name, status: p.status }]));
        tenancyEnabled = true;
      } catch {
        tenancyEnabled = false;
        probe = null; // retry on the next mount (offline at start)
      }
      bump();
    })();
  }
}

// ── Hook ────────────────────────────────────────────────────────────────────────

export interface PlaceScope {
  /** False until the tenancy migration is live — callers then skip the place filter. */
  enabled: boolean;
  /** AGS to filter on (`.in('place_ags', ags)`). */
  ags: string[];
  /** Heimatort, then area places that have data. */
  places: ScopePlace[];
  /** Heimatort name, e.g. "Röbel/Müritz". */
  label: string;
  includesRoebel: boolean;
  /** The scope is exactly Röbel — the legacy queries/RPCs are already correct. */
  isRoebelOnly: boolean;
  /** Stable string for React Query keys / effect deps. */
  key: string;
  /** Best status in the scope (live > seeding > placeholder). */
  status: PlaceStatus;
}

export function usePlaceScope(): PlaceScope {
  const { prefs, ready } = usePlacePrefs();
  useSyncExternalStore(subscribe, getVersion, getVersion);

  useEffect(() => {
    ensureLoaded();
  }, []);

  const ags = useMemo(() => (ready ? areaAgs(prefs) : [ROEBEL_AGS]), [ready, prefs]);

  const places = useMemo<ScopePlace[]>(() => {
    const info = (a: string, role: ScopePlace['role']): ScopePlace => {
      const reg = registry?.get(a);
      const name = reg?.name ?? gemeindeByAgs(a)?.name ?? a;
      return { ags: a, name, status: reg?.status ?? 'placeholder', role };
    };
    const list: ScopePlace[] = [info(ags[0], 'home')];
    // Area places only when they actually have content (live/seeding) — a 30 km radius holds
    // dozens of villages that would just say "noch nichts hier".
    for (const a of ags.slice(1)) {
      const reg = registry?.get(a);
      if (reg && reg.status !== 'placeholder') list.push(info(a, 'area'));
    }
    return list;
    // registry changes bump `version`, which re-renders; include it via the store subscription
  }, [ags, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const enabled = tenancyEnabled === true;
  const status: PlaceStatus = places.some((p) => p.status === 'live')
    ? 'live'
    : places.some((p) => p.status === 'seeding')
      ? 'seeding'
      : 'placeholder';

  return {
    enabled,
    ags,
    places,
    label: places[0]?.name ?? 'Mein Ort',
    includesRoebel: ags.includes(ROEBEL_AGS),
    isRoebelOnly: ags.length === 1 && ags[0] === ROEBEL_AGS,
    key: `${enabled ? 1 : 0}:${ags.join(',')}`,
    status,
  };
}

// ── Query helpers ───────────────────────────────────────────────────────────────

/** Minimal shape of a PostgREST filter builder that we need. */
interface InFilterable<T> {
  in(column: string, values: readonly string[]): T;
}

/** Adds the place filter when tenancy is live; no-op otherwise. */
export function withPlace<T extends InFilterable<T>>(q: T, scope: Pick<PlaceScope, 'enabled' | 'ags'>): T {
  return scope.enabled ? q.in('place_ags', scope.ags) : q;
}

/** Event statuses to read: agent-seeded rows only where tenancy is live. */
export function eventStatuses(scope: Pick<PlaceScope, 'enabled'>): string[] {
  return scope.enabled ? ['approved', 'seeded'] : ['approved'];
}

export function newsStatuses(scope: Pick<PlaceScope, 'enabled'>): string[] {
  return scope.enabled ? ['published', 'seeded'] : ['published'];
}

/**
 * place_ags for content created now: the Heimatort from the place settings.
 * undefined → leave it to the column default (Röbel): tenancy not live or no Heimatort chosen.
 */
export function contentPlaceAgs(): string | undefined {
  if (tenancyEnabled !== true) return undefined;
  const prefs = getPlacePrefsSnapshot();
  if (!prefs.homeAgs) return undefined;
  return prefs.homeAgs;
}

/**
 * Snapshot for non-React callers (e.g. lib functions behind hooks): same rules as the hook,
 * read from the current stores.
 */
export function currentScopeSnapshot(prefs: PlacePrefs): Pick<PlaceScope, 'enabled' | 'ags'> {
  return { enabled: tenancyEnabled === true, ags: areaAgs(prefs) };
}
