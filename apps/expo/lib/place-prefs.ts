/**
 * Place preferences (Ortis onboarding): country, Bundesland, Heimatort, news area,
 * Erkunden interests and the optional birthday.
 *
 * Device-first: every change lands in AsyncStorage (`place.prefs.v1`) immediately and is then
 * pushed to Supabase (`upsert_my_place_prefs`, migration 20261203_user_place_prefs.sql). A failed
 * remote write never blocks the UI — the mirror is retried on the next save / hydrate.
 * Content is NOT region-filtered yet; this only records the choice.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/lib/supabase';
import { useUser } from '@/context/UserContext';

export type StateCode =
  | 'bw' | 'by' | 'be' | 'bb' | 'hb' | 'hh' | 'he' | 'mv'
  | 'ni' | 'nw' | 'rp' | 'sl' | 'sn' | 'st' | 'sh' | 'th';

export interface StateInfo {
  code: StateCode;
  name: string;
  capital: string;
  /** Number of Gemeinden (Destatis GV-ISys, 31.12.2024 — matches assets/data/gemeinden-de.json). */
  gemeinden: number;
  /** Rough centre, used for the map fallback before a Heimatort is chosen. */
  center: [number, number]; // [lng, lat]
}

/** Alphabetical (the order of the Bundesland carousel). */
export const STATES: readonly StateInfo[] = [
  { code: 'bw', name: 'Baden-Württemberg', capital: 'Stuttgart', gemeinden: 1103, center: [9.0, 48.6] },
  { code: 'by', name: 'Bayern', capital: 'München', gemeinden: 2227, center: [11.4, 48.9] },
  { code: 'be', name: 'Berlin', capital: 'Berlin', gemeinden: 1, center: [13.405, 52.52] },
  { code: 'bb', name: 'Brandenburg', capital: 'Potsdam', gemeinden: 413, center: [13.0, 52.4] },
  { code: 'hb', name: 'Bremen', capital: 'Bremen', gemeinden: 2, center: [8.8, 53.08] },
  { code: 'hh', name: 'Hamburg', capital: 'Hamburg', gemeinden: 1, center: [10.0, 53.55] },
  { code: 'he', name: 'Hessen', capital: 'Wiesbaden', gemeinden: 425, center: [9.0, 50.6] },
  { code: 'mv', name: 'Mecklenburg-Vorpommern', capital: 'Schwerin', gemeinden: 725, center: [12.5, 53.8] },
  { code: 'ni', name: 'Niedersachsen', capital: 'Hannover', gemeinden: 964, center: [9.2, 52.6] },
  { code: 'nw', name: 'Nordrhein-Westfalen', capital: 'Düsseldorf', gemeinden: 396, center: [7.5, 51.5] },
  { code: 'rp', name: 'Rheinland-Pfalz', capital: 'Mainz', gemeinden: 2302, center: [7.4, 49.9] },
  { code: 'sl', name: 'Saarland', capital: 'Saarbrücken', gemeinden: 53, center: [6.95, 49.4] },
  { code: 'sn', name: 'Sachsen', capital: 'Dresden', gemeinden: 418, center: [13.3, 51.0] },
  { code: 'st', name: 'Sachsen-Anhalt', capital: 'Magdeburg', gemeinden: 218, center: [11.7, 51.95] },
  { code: 'sh', name: 'Schleswig-Holstein', capital: 'Kiel', gemeinden: 1106, center: [9.8, 54.2] },
  { code: 'th', name: 'Thüringen', capital: 'Erfurt', gemeinden: 605, center: [11.0, 50.9] },
];

export const DEFAULT_STATE: StateCode = 'mv';

export function stateByCode(code: string | null | undefined): StateInfo | undefined {
  return STATES.find((s) => s.code === code);
}

export interface CountryInfo {
  code: string;
  name: string;
  flag: string;
  active: boolean;
}

export const COUNTRIES: readonly CountryInfo[] = [
  { code: 'NL', name: 'Niederlande', flag: '🇳🇱', active: false },
  { code: 'DK', name: 'Dänemark', flag: '🇩🇰', active: false },
  { code: 'PL', name: 'Polen', flag: '🇵🇱', active: false },
  { code: 'DE', name: 'Deutschland', flag: '🇩🇪', active: true },
  { code: 'AT', name: 'Österreich', flag: '🇦🇹', active: false },
  { code: 'CH', name: 'Schweiz', flag: '🇨🇭', active: false },
  { code: 'LU', name: 'Luxemburg', flag: '🇱🇺', active: false },
];

/** Radius steps for "Mein Gebiet → Umkreis" (km). */
export const RADIUS_STEPS = [5, 10, 15, 20, 30, 50, 75, 100] as const;
export const DEFAULT_RADIUS_KM = 15;

/** Röbel/Müritz — the only place with the Bürger role / citizen-data steps for now. */
export const ROEBEL_AGS = '13071124';

/** One drawn area: a closed ring of [lng, lat] pairs. */
export type Ring = [number, number][];

export interface PlacePrefs {
  country: string;
  stateCode: StateCode | null;
  homeAgs: string | null;
  homeName: string | null;
  homeLat: number | null;
  homeLng: number | null;
  regionMode: 'radius' | 'drawn' | null;
  radiusKm: number | null;
  /** Polygons (each = [outer ring]) when regionMode = 'drawn'. */
  regions: Ring[][] | null;
  /** Visible Erkunden block ids; null = all. */
  interests: string[] | null;
  /** Further followed Gemeinden (AGS) outside the area, e.g. where someone works. */
  extraPlaces: string[] | null;
  /** ISO date (YYYY-MM-DD). */
  birthDate: string | null;
  updatedAt: string | null;
}

export const EMPTY_PLACE_PREFS: PlacePrefs = {
  country: 'DE',
  stateCode: null,
  homeAgs: null,
  homeName: null,
  homeLat: null,
  homeLng: null,
  regionMode: null,
  radiusKm: null,
  regions: null,
  interests: null,
  extraPlaces: null,
  birthDate: null,
  updatedAt: null,
};

export function isRoebelHome(prefs: PlacePrefs | null | undefined): boolean {
  return prefs?.homeAgs === ROEBEL_AGS;
}

// ── Store ────────────────────────────────────────────────────────────

const STORAGE_KEY = 'place.prefs.v1';

let cache: PlacePrefs = EMPTY_PLACE_PREFS;
let hydrated = false;
let loadPromise: Promise<void> | null = null;
/** Remote write still owed (failed or not yet attempted). */
let dirtyRemote = false;
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((l) => l());

function sanitize(raw: unknown): PlacePrefs {
  if (!raw || typeof raw !== 'object') return EMPTY_PLACE_PREFS;
  return { ...EMPTY_PLACE_PREFS, ...(raw as Partial<PlacePrefs>) };
}

function load(): Promise<void> {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          cache = sanitize(parsed?.prefs ?? parsed);
          dirtyRemote = !!parsed?.dirtyRemote;
        }
      } catch {
        cache = EMPTY_PLACE_PREFS;
      }
      hydrated = true;
      notify();
    })();
  }
  return loadPromise;
}

async function persistLocal(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ prefs: cache, dirtyRemote }));
  } catch {
    // Device-local mirror only; the in-memory value still holds for this session.
  }
}

type RemoteRow = {
  country: string | null;
  state_code: string | null;
  home_ags: string | null;
  home_name: string | null;
  home_lat: number | null;
  home_lng: number | null;
  region_mode: 'radius' | 'drawn' | null;
  radius_km: number | null;
  regions: Ring[][] | null;
  interests: string[] | null;
  extra_places: string[] | null;
  birth_date: string | null;
  updated_at: string | null;
};

function toRemote(p: Partial<PlacePrefs>): Record<string, unknown> {
  const map: Record<keyof Omit<PlacePrefs, 'updatedAt'>, string> = {
    country: 'country',
    stateCode: 'state_code',
    homeAgs: 'home_ags',
    homeName: 'home_name',
    homeLat: 'home_lat',
    homeLng: 'home_lng',
    regionMode: 'region_mode',
    radiusKm: 'radius_km',
    regions: 'regions',
    interests: 'interests',
    extraPlaces: 'extra_places',
    birthDate: 'birth_date',
  };
  const out: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(map)) {
    if (k in p) out[col] = (p as Record<string, unknown>)[k] ?? null;
  }
  return out;
}

function fromRemote(r: RemoteRow): PlacePrefs {
  return {
    country: r.country ?? 'DE',
    stateCode: (r.state_code as StateCode | null) ?? null,
    homeAgs: r.home_ags,
    homeName: r.home_name,
    homeLat: r.home_lat,
    homeLng: r.home_lng,
    regionMode: r.region_mode,
    radiusKm: r.radius_km,
    regions: r.regions,
    interests: r.interests,
    extraPlaces: r.extra_places ?? null,
    birthDate: r.birth_date,
    updatedAt: r.updated_at,
  };
}

type AnyRpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

async function pushRemote(wallet: string | null | undefined, patch: Record<string, unknown>): Promise<boolean> {
  if (!wallet || Object.keys(patch).length === 0) return false;
  try {
    // No generated DB types in the app: rpc() is untyped, hence the cast.
    const { error } = await (supabase as unknown as { rpc: AnyRpc }).rpc('upsert_my_place_prefs', { p_wallet: wallet.toLowerCase(), p_prefs: patch });
    return !error;
  } catch {
    return false;
  }
}

/** Current prefs (hydrates from AsyncStorage on first call). */
export async function getPlacePrefs(): Promise<PlacePrefs> {
  await load();
  return cache;
}

/**
 * Remote sync stays OFF until upsert/get run through a signature-checked edge function
 * (the 20261203 RPC draft trusts a client-supplied wallet and was never applied).
 * Until then place prefs are device-local (AsyncStorage).
 */
export const REMOTE_PLACE_PREFS_ENABLED = false;

/**
 * Save a partial change: local first (instant), then Supabase. Never throws.
 * The whole object is pushed, so an earlier failed remote write is healed too.
 */
export async function savePlacePrefs(patch: Partial<PlacePrefs>, wallet?: string | null): Promise<PlacePrefs> {
  await load();
  cache = { ...cache, ...patch, updatedAt: new Date().toISOString() };
  dirtyRemote = true;
  notify();
  await persistLocal();
  // Fire-and-forget: RN fetch has no timeout, so awaiting the remote write could hang the
  // onboarding "Weiter" button forever (it did, with the RPC not deployed).
  if (REMOTE_PLACE_PREFS_ENABLED) {
    void pushRemote(wallet, toRemote(cache)).then(async (ok) => {
      if (ok) {
        dirtyRemote = false;
        await persistLocal();
      }
    });
  }
  return cache;
}

/**
 * Pull the server row once per session (e.g. a reinstall) — the newer side wins.
 * A pending local change is pushed instead.
 */
let remoteSyncedFor: string | null = null;
export async function syncPlacePrefs(wallet: string | null | undefined): Promise<void> {
  if (!REMOTE_PLACE_PREFS_ENABLED || !wallet || remoteSyncedFor === wallet) return;
  remoteSyncedFor = wallet;
  await load();
  if (dirtyRemote) {
    if (await pushRemote(wallet, toRemote(cache))) {
      dirtyRemote = false;
      await persistLocal();
    }
    return;
  }
  try {
    const { data, error } = await (supabase as unknown as { rpc: AnyRpc }).rpc('get_my_place_prefs', { p_wallet: wallet.toLowerCase() });
    const row = (Array.isArray(data) ? data[0] : data) as RemoteRow | null;
    if (error || !row || !row.updated_at) return;
    if (!cache.updatedAt || row.updated_at > cache.updatedAt) {
      cache = fromRemote(row);
      notify();
      await persistLocal();
    }
  } catch {
    // Table/RPC missing (migration not applied yet) or offline — the local copy stays.
  }
}

// ── Hook ─────────────────────────────────────────────────────────────

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void load();
  return () => {
    listeners.delete(listener);
  };
}
const getSnapshot = () => cache;
/** Synchronous read for non-React callers (data layer); EMPTY until hydrated. */
export const getPlacePrefsSnapshot = (): PlacePrefs => cache;
const getHydrated = () => hydrated;

export function usePlacePrefs() {
  const prefs = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const ready = useSyncExternalStore(subscribe, getHydrated, getHydrated);
  const { user } = useUser();
  const wallet = user?.wallet_address ?? null;

  useEffect(() => {
    void syncPlacePrefs(wallet);
  }, [wallet]);

  const save = useCallback((patch: Partial<PlacePrefs>) => savePlacePrefs(patch, wallet), [wallet]);

  return { prefs, ready, save };
}
