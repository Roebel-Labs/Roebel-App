/**
 * German Gemeinden (assets/data/gemeinden-de.json, built by scripts/build-gemeinden.mjs from
 * Destatis GV-ISys, Datenlizenz Deutschland – Namensnennung 2.0). Loaded lazily: the ~560 KB
 * JSON is only parsed when the Heimatort step first asks for it.
 */
import type { StateCode } from '@/lib/place-prefs';

/** [ags, name, stateCode, lat, lng, population] */
export type GemeindeRow = [string, string, StateCode, number, number, number];

export interface Gemeinde {
  ags: string;
  name: string;
  stateCode: StateCode;
  lat: number;
  lng: number;
  population: number;
}

let rows: GemeindeRow[] | null = null;
let normalized: string[] | null = null;

/** Sorted by population, largest first. */
export function loadGemeinden(): GemeindeRow[] {
  if (!rows) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    rows = require('@/assets/data/gemeinden-de.json') as GemeindeRow[];
    normalized = rows.map((r) => normalizeName(r[1]));
  }
  return rows;
}

export function toGemeinde(r: GemeindeRow): Gemeinde {
  return { ags: r[0], name: r[1], stateCode: r[2], lat: r[3], lng: r[4], population: r[5] };
}

/** Case/umlaut-insensitive key: "Röbel/Müritz" → "robel/muritz", ß → ss. */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

export interface GemeindeHit {
  gemeinde: Gemeinde;
  /** [start, end) in the original name to highlight. */
  match: [number, number] | null;
}

/**
 * Ranking: whole-name prefix > word prefix > substring, then population (rows are already
 * population-sorted, so a stable bucket order keeps that). Matches in `preferState` come first
 * within each bucket.
 */
export function searchGemeinden(query: string, limit = 30, preferState?: StateCode | null): GemeindeHit[] {
  const q = normalizeName(query);
  if (!q) return [];
  const all = loadGemeinden();
  const keys = normalized!;
  const buckets: GemeindeHit[][] = [[], [], [], [], [], []];
  for (let i = 0; i < all.length; i++) {
    const key = keys[i];
    const idx = key.indexOf(q);
    if (idx < 0) continue;
    let rank: number;
    if (idx === 0) rank = 0;
    else if (/[\s\-/(.]/.test(key[idx - 1])) rank = 1;
    else rank = 2;
    const pref = preferState && all[i][2] === preferState ? 0 : 3;
    const bucket = buckets[rank + pref];
    if (bucket.length >= limit) continue;
    bucket.push({ gemeinde: toGemeinde(all[i]), match: mapRange(all[i][1], idx, q.length) });
  }
  // Order: preferred-state prefix, other prefix, preferred word-prefix, other word-prefix, …
  const ordered = [buckets[0], buckets[3], buckets[1], buckets[4], buckets[2], buckets[5]].flat();
  return ordered.slice(0, limit);
}

/** The normalized key drops combining marks and expands ß, so offsets may drift — map back. */
function mapRange(name: string, start: number, len: number): [number, number] | null {
  let ni = 0;
  let from = -1;
  for (let i = 0; i < name.length; i++) {
    const n = normalizeName(name[i]).length || 0;
    if (ni === start && from < 0) from = i;
    ni += n;
    if (from >= 0 && ni >= start + len) return [from, i + 1];
  }
  return from >= 0 ? [from, name.length] : null;
}

/** Largest Gemeinden of a state. */
export function largestInState(state: StateCode, limit = 8): Gemeinde[] {
  const out: Gemeinde[] = [];
  for (const r of loadGemeinden()) {
    if (r[2] === state) {
      out.push(toGemeinde(r));
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** "Beliebte Orte" — small curated list, resolved against the dataset. */
const POPULAR_AGS = ['13071124', '13071156', '13003000', '11000000', '02000000', '09162000', '14612000'];

export function popularGemeinden(): Gemeinde[] {
  const all = loadGemeinden();
  return POPULAR_AGS.map((ags) => all.find((r) => r[0] === ags)).filter(Boolean).map((r) => toGemeinde(r!));
}

export function gemeindeByAgs(ags: string | null | undefined): Gemeinde | null {
  if (!ags) return null;
  const r = loadGemeinden().find((x) => x[0] === ags);
  return r ? toGemeinde(r) : null;
}
