/**
 * Supabase Edge Function: town-data
 *
 * Serves the "<Ort> in Zahlen" feed tab (multi-tenant, any municipality AGS). Pulls public municipal data from the Stadtstack
 * partner API (https://mcp.stadtstack.eu, key `roebel-app-partner`), shapes it into small
 * card payloads and caches them in `town_data_cache` (one row per AGS).
 *
 * Rules from Stadtstack:
 *   - The key (secret STADTSTACK_API_KEY) never leaves the server.
 *   - Every figure the app shows carries its source link (`source` on each block).
 *   - Limit is 30 requests/minute: one refresh = 5 calls, at most once per TTL or per day.
 *
 * Public, read-only: deploy with verify_jwt = false. Multi-tenant: any eight-digit municipality
 * AGS (the app sends the user's Heimatort). Quota guard: at most MAX_REFRESHES_PER_MIN fresh
 * places per minute across all callers (5 Stadtstack calls each); beyond that a place without
 * cache gets 429 and the app offers a retry.
 *
 * Request:  POST/GET { ags?: string }  (default Röbel 13071124)
 * Response: TownData (see apps/expo/lib/town-data.ts), plus `stale: true` when a refresh
 *           failed and an older cache row was served instead.
 */

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const STADTSTACK_MCP = 'https://mcp.stadtstack.eu/mcp';
const TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_AGS = '13071124';
const AGS_RE = /^\d{8}$/;
const MAX_REFRESHES_PER_MIN = 4;
/** Stadtstack calls one refresh makes (profile, solar, compare, heat, bus). */
const REFRESH_CALLS = 5;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

type Source = { label: string; url: string | null };

const SOURCE_LABELS: Record<string, string> = {
  'destatis-gv': 'Destatis, Gemeindeverzeichnis',
  mastr: 'Bundesnetzagentur, Marktstammdatenregister',
  'bbsr-inkar-2025': 'BBSR, INKAR 2025',
  'bnetza-mobile-2026-06': 'Bundesnetzagentur, Mobilfunk-Monitoring',
  'destatis-zensus-2022-housing': 'Destatis, Zensus 2022',
  'destatis-zensus-2022-households': 'Destatis, Zensus 2022',
};

function sourceLabel(id: string | null | undefined): string {
  if (!id) return 'Quelle';
  if (SOURCE_LABELS[id]) return SOURCE_LABELS[id];
  if (id.startsWith('destatis-zensus')) return 'Destatis, Zensus 2022';
  if (id.startsWith('bbsr-inkar')) return 'BBSR, INKAR';
  return id;
}

function berlinDate(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(d); // YYYY-MM-DD
}

// deno-lint-ignore no-explicit-any
async function callTool(name: string, args: Record<string, unknown>): Promise<any> {
  const key = Deno.env.get('STADTSTACK_API_KEY');
  if (!key) throw new Error('STADTSTACK_API_KEY not set');
  const res = await fetch(STADTSTACK_MCP, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`${name}: ${body.error.message ?? 'rpc error'}`);
  const text: string | undefined = body.result?.content?.[0]?.text;
  if (!text) throw new Error(`${name}: empty result`);
  // The text starts with a German "Stand der Daten …" line, then the JSON document.
  const start = text.indexOf('{');
  if (start < 0) throw new Error(`${name}: no JSON in result`);
  return JSON.parse(text.slice(start));
}

function firstSentence(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = s.match(/^(.+?[.!?])(\s|$)/);
  const out = (m ? m[1] : s).trim();
  return out.length > 180 ? `${out.slice(0, 177)}…` : out;
}

async function buildPayload(ags: string) {
  const today = berlinDate();
  const [profileRes, energyRes, gapsRes, heatRes, busRes] = await Promise.allSettled([
    callTool('municipality_profile', { ags }),
    callTool('energy_indicators', { ags }),
    callTool('compass_gaps', { ags, k: 5 }),
    callTool('heat_planning', { ags }),
    callTool('departures', { ags, date: today, limit: 500 }),
  ]);

  // ── Steckbrief ───────────────────────────────────────────────────────────
  let profile = null;
  if (profileRes.status === 'fulfilled') {
    const m = profileRes.value.municipality ?? profileRes.value;
    if (m?.population) {
      profile = {
        population: m.population,
        area_km2: m.area_km2,
        district: m.district_name ?? null,
        reference_date: m.population_reference_date ?? null,
        source: { label: sourceLabel(m.source_id), url: m.source_url ?? null } as Source,
      };
    }
  }

  // ── Solar + storage (Marktstammdatenregister) ──────────────────────────
  let solar = null;
  if (energyRes.status === 'fulfilled') {
    // deno-lint-ignore no-explicit-any
    const rows: any[] = energyRes.value.indicators ?? [];
    const live = rows.filter((r) => r.status === 'in_operation');
    const solarLive = live.filter((r) => r.technology === 'solar');
    const storageLive = live.filter((r) => r.technology === 'storage');
    const byYearMap = new Map<number, number>();
    for (const r of solarLive) {
      if (typeof r.year === 'number') byYearMap.set(r.year, (byYearMap.get(r.year) ?? 0) + (r.units ?? 0));
    }
    const thisYear = Number(today.slice(0, 4));
    const by_year = [];
    for (let y = thisYear - 7; y <= thisYear; y++) by_year.push({ year: y, units: byYearMap.get(y) ?? 0 });
    const sum = (xs: typeof rows, f: string) => xs.reduce((a, r) => a + (Number(r[f]) || 0), 0);
    if (solarLive.length) {
      solar = {
        units: sum(solarLive, 'units'),
        kw: Math.round(sum(solarLive, 'net_kw')),
        kw_is_lower_bound: sum(solarLive, 'units_missing_kw') > 0,
        storage_units: sum(storageLive, 'units'),
        new_this_year: byYearMap.get(thisYear) ?? 0,
        year: thisYear,
        by_year,
        source: { label: sourceLabel('mastr'), url: rows[0]?.source_url ?? null } as Source,
        licence: rows[0]?.licence ?? null,
      };
    }
  }

  // ── Compared with similar towns (compass_gaps) ─────────────────────────
  let compare = null;
  let facts = null;
  if (gapsRes.status === 'fulfilled') {
    const g = gapsRes.value;
    // deno-lint-ignore no-explicit-any
    const shape = (x: any) => ({
      id: x.indicator_id,
      title: x.group_title_de ? `${x.group_title_de}: ${x.title_de}` : x.title_de,
      hint: firstSentence(x.definition),
      value: x.value,
      unit: x.unit,
      peer_median: x.peer_median,
      peer_n: x.peer_n,
      verdict: x.verdict ?? null, // more_favourable | less_favourable | null
      period: x.period,
      source: { label: sourceLabel(x.source_id), url: x.source_url ?? null } as Source,
    });
    const dir = (g.with_direction ?? []).map(shape);
    const neutral = (g.without_judgement ?? []).map(shape);
    if (dir.length) compare = { items: dir, caution: g.caution ?? null };
    if (neutral.length) facts = { items: neutral };
  }

  // ── Heat planning (WPG deadline) ───────────────────────────────────────
  let heat = null;
  if (heatRes.status === 'fulfilled') {
    const row = heatRes.value.rows?.[0];
    if (row?.obligation?.deadline) {
      const urls = String(row.obligation.source ?? '').split('|').map((s: string) => s.trim()).filter(Boolean);
      heat = {
        deadline: row.obligation.deadline,
        plan_found: row.status?.status !== 'no evidence found',
        evidence_url: row.status?.evidence_url ?? null,
        source: { label: 'Wärmeplanungsgesetz § 4 + Landesrecht', url: urls[0] ?? null } as Source,
      };
    }
  }

  // ── Buses today (GTFS timetable) ───────────────────────────────────────
  let bus = null;
  if (busRes.status === 'fulfilled') {
    const b = busRes.value;
    // deno-lint-ignore no-explicit-any
    const deps: any[] = b.departures ?? [];
    const trips = new Set(deps.map((d) => d.trip_id));
    const lines = [...new Set(deps.map((d) => d.route_short_name).filter(Boolean))].sort();
    const times = deps.map((d) => String(d.departure_time).slice(0, 5)).sort();
    const feed = b.feeds?.[0];
    bus = {
      date: b.date ?? today,
      trips: trips.size,
      lines,
      first: times[0] ?? null,
      last: times[times.length - 1] ?? null,
      truncated: !!b.truncated,
      note: 'Sollfahrplan, keine Echtzeit.',
      source: {
        label: feed?.publisher ? `${feed.publisher} · ${feed.licence ?? ''}`.trim() : 'GTFS.DE / DELFI · CC BY 4.0',
        url: feed?.source_url ?? 'https://gtfs.de/de/feeds/de_nv/',
      } as Source,
    };
  }

  const m = profileRes.status === 'fulfilled' ? (profileRes.value.municipality ?? profileRes.value) : null;
  return {
    ags,
    name: (m?.name as string | undefined) ?? ags,
    generated_for: today,
    profile,
    solar,
    compare,
    facts,
    heat,
    bus,
    provider: { label: 'Aufbereitet von Stadtstack', url: 'https://stadtstack.eu' } as Source,
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  let ags = DEFAULT_AGS;
  try {
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (typeof body?.ags === 'string') ags = body.ags;
    } else {
      ags = new URL(req.url).searchParams.get('ags') ?? DEFAULT_AGS;
    }
  } catch { /* default */ }
  if (!AGS_RE.test(ags)) return json({ error: 'invalid ags' }, 400);

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: cached } = await supabase
    .from('town_data_cache')
    .select('payload, fetched_at')
    .eq('ags', ags)
    .maybeSingle();

  const fresh =
    cached &&
    Date.now() - new Date(cached.fetched_at).getTime() < TTL_MS &&
    cached.payload?.generated_for === berlinDate();
  if (fresh) return json({ ...cached.payload, fetched_at: cached.fetched_at });

  // Quota guard (Stadtstack: 30 requests/min for the whole key). Primary: the shared token
  // bucket (migration 20261208_stadtstack_cache_quota; 'town_data' = 6/min, the chat agent
  // draws from 'chat'). Fallback while that RPC does not exist: the old per-minute row count.
  let allowed: boolean;
  const { data: took, error: quotaErr } = await supabase.rpc('stadtstack_take_tokens', {
    p_bucket: 'town_data',
    p_n: REFRESH_CALLS,
  });
  if (!quotaErr) {
    allowed = took === true;
  } else {
    const { count } = await supabase
      .from('town_data_cache')
      .select('ags', { count: 'exact', head: true })
      .gte('fetched_at', new Date(Date.now() - 60_000).toISOString());
    allowed = (count ?? 0) < MAX_REFRESHES_PER_MIN;
  }
  if (!allowed) {
    if (cached) return json({ ...cached.payload, fetched_at: cached.fetched_at, stale: true });
    return json({ error: 'busy' }, 429);
  }

  try {
    const payload = await buildPayload(ags);
    const hasAny = payload.profile || payload.solar || payload.compare || payload.heat || payload.bus;
    if (!hasAny) throw new Error('all Stadtstack calls failed');
    const fetched_at = new Date().toISOString();
    await supabase.from('town_data_cache').upsert({ ags, payload, fetched_at });
    return json({ ...payload, fetched_at });
  } catch (err) {
    console.error('town-data refresh failed', err);
    if (cached) return json({ ...cached.payload, fetched_at: cached.fetched_at, stale: true });
    return json({ error: 'data unavailable' }, 502);
  }
});
