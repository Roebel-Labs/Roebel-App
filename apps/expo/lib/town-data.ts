// "Röbel in Zahlen": public municipal data shaped by the town-data edge function from the
// Stadtstack partner API. The API key lives only in that function; the app never sees it.
import { supabase } from '@/lib/supabase';

export const ROEBEL_AGS = '13071124';

export type TownSource = { label: string; url: string | null };

export type TownIndicator = {
  id: string;
  title: string;
  hint: string | null;
  value: number;
  unit: string;
  peer_median: number | null;
  peer_n: number | null;
  verdict: 'more_favourable' | 'less_favourable' | null;
  period: string;
  source: TownSource;
};

export type TownData = {
  ags: string;
  name: string;
  fetched_at: string;
  stale?: boolean;
  profile: {
    population: number;
    area_km2: number;
    district: string | null;
    reference_date: string | null;
    source: TownSource;
  } | null;
  solar: {
    units: number;
    kw: number;
    kw_is_lower_bound: boolean;
    storage_units: number;
    new_this_year: number;
    year: number;
    by_year: { year: number; units: number }[];
    source: TownSource;
    licence: string | null;
  } | null;
  compare: { items: TownIndicator[]; caution: string | null } | null;
  facts: { items: TownIndicator[] } | null;
  heat: {
    deadline: string;
    plan_found: boolean;
    evidence_url: string | null;
    source: TownSource;
  } | null;
  bus: {
    date: string;
    trips: number;
    lines: string[];
    first: string | null;
    last: string | null;
    truncated: boolean;
    note: string;
    source: TownSource;
  } | null;
  provider: TownSource;
};

export async function fetchTownData(ags: string = ROEBEL_AGS): Promise<TownData> {
  const { data, error } = await supabase.functions.invoke('town-data', { body: { ags } });
  if (error) throw error;
  if (!data || (data as { error?: string }).error) throw new Error((data as { error?: string })?.error ?? 'no data');
  return data as TownData;
}

const de = (n: number, digits = 0) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 11074 kW → "11,1 MW", 750 kW → "750 kW". */
export function formatPower(kw: number): string {
  return kw >= 1000 ? `${de(kw / 1000, 1)} MW` : `${de(kw)} kW`;
}

/** Indicator value with its unit, German number format. */
export function formatIndicator(value: number | null, unit: string): string {
  if (value === null || !Number.isFinite(value)) return '–';
  const digits = Math.abs(value) >= 100 ? 0 : 1;
  const u = unit === '%' ? ' %' : unit ? ` ${unit}` : '';
  return `${de(value, digits)}${u}`;
}

export function formatNumber(n: number): string {
  return de(n);
}

/** "2028-06-30" → "30.06.2028". */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}
