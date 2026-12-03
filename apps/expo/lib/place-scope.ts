/**
 * Place scope (Ortis multi-tenancy): which Gemeinden' content the app shows right now.
 *
 * Every local row carries `place_ags` (migration 20261203b_place_tenancy, default Röbel).
 * The scope is derived from the place prefs:
 *   - no Heimatort chosen (existing Röbel users)  → Röbel only, exactly like before
 *   - Heimatort + "Mein Gebiet" (radius or drawn)  → Heimatort + every Gemeinde whose centre lies
 *     inside the area + any extra followed places
 * The switcher narrows it to one place (or "Mein Gebiet" = all of them).
 *
 * Until the tenancy migration is live (`places` table readable) no filter is applied, so the
 * preview build keeps working against the un-migrated database.
 */
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { ROEBEL_AGS, getPlacePrefsSnapshot, usePlacePrefs, type PlacePrefs, type Ring } from '@/lib/place-prefs';
import { loadGemeinden, gemeindeByAgs } from '@/lib/gemeinden';

/** Hard cap on Gemeinden per query (a 100 km radius near a city holds several hundred). */
const MAX_SCOPE_AGS = 150;
const ACTIVE_KEY = 'place.scope.active.v1';

export type PlaceStatus = 'live' | 'seeding' | 'placeholder';

export interface ScopePlace {
  ags: string;
  name: string;
  /** Registry status; Gemeinden without a `places` row count as placeholder. */
  status: PlaceStatus;
  /** Heimatort / in the area / followed extra place. */
  role: 'home' | 'area' | 'extra';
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

// ── Active selection store ─────────────────────────────────────────────────────

/** 'all' = whole area; otherwise one AGS. */
let active: string = 'all';
let activeHydrated = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
let version = 0;
const getVersion = () => version;
const bump = () => {
  version++;
  notify();
};

function ensureLoaded(): void {
  if (!activeHydrated) {
    activeHydrated = true;
    AsyncStorage.getItem(ACTIVE_KEY)
      .then((v) => {
        if (v && v !== active) {
          active = v;
          bump();
        }
      })
      .catch(() => {});
  }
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

export async function setActivePlace(ags: string): Promise<void> {
  active = ags;
  bump();
  try {
    await AsyncStorage.setItem(ACTIVE_KEY, ags);
  } catch {
    // session-only selection
  }
}

// ── Hook ────────────────────────────────────────────────────────────────────────

export interface PlaceScope {
  /** False until the tenancy migration is live — callers then skip the place filter. */
  enabled: boolean;
  /** AGS to filter on (`.in('place_ags', ags)`). */
  ags: string[];
  /** Every place the switcher offers (home, followed extras, then area places that have data). */
  places: ScopePlace[];
  /** 'all' or one AGS. */
  active: string;
  setActive: (ags: string) => void;
  /** "Röbel/Müritz", "Mein Gebiet" … */
  label: string;
  includesRoebel: boolean;
  /** The scope is exactly Röbel — the legacy queries/RPCs are already correct. */
  isRoebelOnly: boolean;
  /** Stable string for React Query keys / effect deps. */
  key: string;
  /** Status of the single selected place (or the best one in the area). */
  status: PlaceStatus;
}

export function usePlaceScope(): PlaceScope {
  const { prefs, ready } = usePlacePrefs();
  useSyncExternalStore(subscribe, getVersion, getVersion);

  useEffect(() => {
    ensureLoaded();
  }, []);

  const area = useMemo(() => (ready ? areaAgs(prefs) : [ROEBEL_AGS]), [ready, prefs]);
  const extras = useMemo(() => prefs.extraPlaces ?? [], [prefs.extraPlaces]);
  const all = useMemo(() => Array.from(new Set([...area, ...extras])), [area, extras]);

  const places = useMemo<ScopePlace[]>(() => {
    const info = (ags: string, role: ScopePlace['role']): ScopePlace => {
      const reg = registry?.get(ags);
      const name = reg?.name ?? gemeindeByAgs(ags)?.name ?? ags;
      return { ags, name, status: reg?.status ?? 'placeholder', role };
    };
    const home = all[0];
    const list: ScopePlace[] = [info(home, 'home')];
    for (const ags of extras) if (ags !== home) list.push(info(ags, 'extra'));
    // Area places only when they actually have content (live/seeding) — a 30 km radius holds
    // dozens of villages that would just say "noch nichts hier".
    for (const ags of area.slice(1)) {
      const reg = registry?.get(ags);
      if (reg && reg.status !== 'placeholder' && !list.some((p) => p.ags === ags)) list.push(info(ags, 'area'));
    }
    return list;
    // registry changes bump `version`, which re-renders; include it via the store subscription
  }, [all, area, extras, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = active !== 'all' && all.includes(active) ? active : 'all';
  const ags = selected === 'all' ? all : [selected];
  const enabled = tenancyEnabled === true;
  const selectedPlace = places.find((p) => p.ags === selected);
  const status: PlaceStatus =
    selected !== 'all'
      ? selectedPlace?.status ?? 'placeholder'
      : places.some((p) => p.status === 'live')
        ? 'live'
        : places.some((p) => p.status === 'seeding')
          ? 'seeding'
          : 'placeholder';

  const setActive = useCallback((a: string) => void setActivePlace(a), []);

  return {
    enabled,
    ags,
    places,
    active: selected,
    setActive,
    label: selected === 'all' ? (all.length > 1 ? 'Mein Gebiet' : places[0]?.name ?? 'Mein Ort') : selectedPlace?.name ?? 'Mein Ort',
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
 * place_ags for content created now: the place picked in the switcher, else the Heimatort.
 * undefined → leave it to the column default (Röbel): tenancy not live or no Heimatort chosen.
 */
export function contentPlaceAgs(): string | undefined {
  if (tenancyEnabled !== true) return undefined;
  const prefs = getPlacePrefsSnapshot();
  if (!prefs.homeAgs) return undefined;
  return active !== 'all' ? active : prefs.homeAgs;
}

/**
 * Snapshot for non-React callers (e.g. lib functions behind hooks): same rules as the hook,
 * read from the current stores.
 */
export function currentScopeSnapshot(prefs: PlacePrefs): Pick<PlaceScope, 'enabled' | 'ags'> {
  const all = Array.from(new Set([...areaAgs(prefs), ...(prefs.extraPlaces ?? [])]));
  const ags = active !== 'all' && all.includes(active) ? [active] : all;
  return { enabled: tenancyEnabled === true, ags };
}
