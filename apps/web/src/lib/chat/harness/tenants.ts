// Tenant configs (agent harness spec §3). Röbel is tenant #1; every tool is
// tenant-scoped so the next town only adds a config here.
// Facts are taken from the codebase/docs (preset bot instructions, CLAUDE.md,
// docs/CIRCLES_ROEBEL_MUENZEN_STATE.md, legal compliance notes) — never invented.
import type { PlaceCoverage, TenantConfig } from "./types";
import { callStadtstack, TTL, type StadtstackResult } from "../../stadtstack/client";

export const ROEBEL_TENANT: TenantConfig = {
  id: "roebel",
  name: "Röbel/Müritz",
  region: "Mecklenburgische Seenplatte",
  timezone: "Europe/Berlin",
  locale: "de",
  appOrigin: "https://www.roebel.app",
  ags: "13071124",
  assistantName: "Mecky",
  // Stadtstack has statistics and energy for Röbel but no council papers (checked 2026-12-08).
  coverage: { council: false, meetings: false, cases: false, energy: true },
  facts: [
    "Röbel/Müritz ist eine Kleinstadt an der Müritz im Landkreis Mecklenburgische Seenplatte (Mecklenburg-Vorpommern).",
    "Zuständige Stellen: Stadt Röbel/Müritz, Amt Röbel-Müritz und der Landkreis Mecklenburgische Seenplatte.",
    "Die Röbel-App ist eine offene Bürger-App (Open Source) für Röbel: Veranstaltungen, Neuigkeiten, Vereine, Gastronomie, Marktplatz, Vorschläge und Abstimmungen.",
    "Mecky ist das Maskottchen und der KI-Assistent der Röbel-App.",
    "„Röbel Münzen“ sind Röbels Dankeschön fürs Dabeisein und Mitmachen (ein Belohnungssystem auf Circles); nenn sie immer „Röbel Münzen“, nie mit Kürzel und nie „Währung“ oder „Geld“.",
    "Verifizierte Bürgerinnen und Bürger werden von anderen Röbelern bestätigt und können über Vorschläge abstimmen; Abstimmungen sind geheim.",
    "Abstimmungen in der App sind ein Bürgervotum der Bürgerschaft, keine rechtsverbindlichen Beschlüsse der Stadt.",
    "Die Gemeinschaftskasse ist der gemeinsame Topf der Röbeler Gemeinschaft; ihre Zahlen sind in der App öffentlich einsehbar.",
  ],
};

const TENANTS: Record<string, TenantConfig> = { roebel: ROEBEL_TENANT };

export function getTenant(id: string = "roebel"): TenantConfig {
  return TENANTS[id] ?? ROEBEL_TENANT;
}

// ---- place tenants (spec 2026-12-08 place agents §3.1) ------------------------------

export const ROEBEL_AGS = "13071124";
const AGS_RE = /^\d{8}$/;

/** Row of public.places (migration 20261203b_place_tenancy). */
export interface PlaceRow {
  ags: string;
  name: string;
  state_code: string;
  status: "live" | "seeding" | "placeholder" | string;
}

type CallFn = (tool: string, args: Record<string, unknown>, opts: { ttlMs: number }) => Promise<StadtstackResult>;

export interface PlaceTenantDeps {
  loadPlace?: (ags: string) => Promise<PlaceRow | null>;
  call?: CallFn;
}

const STATE_NAMES: Record<string, string> = {
  bw: "Baden-Württemberg", by: "Bayern", be: "Berlin", bb: "Brandenburg", hb: "Bremen", hh: "Hamburg",
  he: "Hessen", mv: "Mecklenburg-Vorpommern", ni: "Niedersachsen", nw: "Nordrhein-Westfalen",
  rp: "Rheinland-Pfalz", sl: "Saarland", sn: "Sachsen", st: "Sachsen-Anhalt", sh: "Schleswig-Holstein", th: "Thüringen",
};

const NO_COVERAGE: PlaceCoverage = { council: false, meetings: false, cases: false, energy: false };

async function loadPlaceFromDb(ags: string): Promise<PlaceRow | null> {
  const { createAdminClient } = await import("../../supabase/admin");
  const { data, error } = await createAdminClient()
    .from("places").select("ags, name, state_code, status").eq("ags", ags).maybeSingle();
  if (error) throw error;
  return (data as PlaceRow | null) ?? null;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function storedCount(layers: Record<string, unknown>, key: string): number {
  const n = obj(layers[key]).stored_count;
  return typeof n === "number" ? n : 0;
}

function coverageOf(r: StadtstackResult): PlaceCoverage {
  if (!r.ok) return { ...NO_COVERAGE };
  const layers = obj(obj(r.data).layers);
  return {
    council: storedCount(layers, "council_papers") > 0,
    meetings: storedCount(layers, "council_meetings") > 0,
    cases: storedCount(layers, "case_chains") > 0,
    energy: storedCount(layers, "energy") > 0,
  };
}

function profileFacts(name: string, r: StadtstackResult): { facts: string[]; region: string | null } {
  if (!r.ok) return { facts: [], region: null };
  const m = obj(obj(r.data).municipality);
  const facts: string[] = [];
  const district = typeof m.district_name === "string" ? m.district_name : null;
  const state = typeof m.state === "string" ? m.state : null;
  if (district || state) facts.push(`${name} liegt ${district ? `im Landkreis ${district}` : ""}${district && state ? " (" : ""}${state ? (district ? `${state})` : `in ${state}`) : ""}.`);
  const parts: string[] = [];
  if (typeof m.population === "number") parts.push(`${m.population.toLocaleString("de-DE")} Einwohner`);
  if (typeof m.area_km2 === "number") parts.push(`${m.area_km2.toLocaleString("de-DE")} km² Fläche`);
  if (parts.length) facts.push(`${name} hat ${parts.join(" und ")} (Destatis).`);
  return { facts, region: district ?? state };
}

function officeFacts(r: StadtstackResult): string[] {
  if (!r.ok) return [];
  const out: string[] = [];
  for (const office of Object.values(obj(obj(r.data).offices))) {
    const o = obj(office);
    const holder = obj(o.current).name;
    if (typeof o.office !== "string" || typeof holder !== "string" || !holder.trim()) continue;
    const stand = typeof o.stand === "string" && o.stand.trim() ? ` (${o.stand.trim()})` : "";
    out.push(`${o.office}: ${holder.trim()}${stand}.`);
  }
  return out;
}

function coverageFacts(name: string, c: PlaceCoverage): string[] {
  const out: string[] = [];
  if (!c.council) out.push(`Für ${name} liegen keine Ratsunterlagen vor.`);
  else if (!c.cases) out.push(`Für ${name} liegen Ratsunterlagen, aber keine nachverfolgten Vorgänge vor.`);
  return out;
}

function genericTenant(ags: string, name: string | null): TenantConfig {
  const label = name ?? "diesem Ort";
  return {
    ...ROEBEL_TENANT,
    id: `place:${ags}`,
    name: label,
    region: "Deutschland",
    ags,
    assistantName: "Ortsassistent",
    coverage: undefined,
    facts: [`${label} ist noch nicht auf Ortis aktiv; es gibt dort noch keine Ortsdaten.`],
  };
}

const memo = new Map<string, { at: number; tenant: TenantConfig }>();
const MEMO_MS = 10 * 60_000;

/**
 * Tenant for the person's home town. Röbel (or anything that is not an AGS) keeps
 * ROEBEL_TENANT; live/seeding places get a Stadtstack-grounded config; unknown or
 * placeholder places a generic one without Stadtstack tools. Never throws.
 */
export async function resolvePlaceTenant(ags: string | null | undefined, deps: PlaceTenantDeps = {}): Promise<TenantConfig> {
  if (typeof ags !== "string" || !AGS_RE.test(ags) || ags === ROEBEL_AGS) return ROEBEL_TENANT;
  const useMemo = !deps.loadPlace && !deps.call;
  const hit = useMemo ? memo.get(ags) : undefined;
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.tenant;

  let place: PlaceRow | null;
  try {
    place = await (deps.loadPlace ?? loadPlaceFromDb)(ags);
  } catch (err) {
    console.error("[harness/tenants] place lookup failed", (err as Error)?.message ?? err);
    return genericTenant(ags, null);
  }
  if (!place || (place.status !== "live" && place.status !== "seeding")) return genericTenant(ags, place?.name ?? null);

  const call: CallFn = deps.call ?? ((tool, args, opts) => callStadtstack(tool, args, opts));
  const [profile, offices, coverage] = await Promise.all([
    call("municipality_profile", { ags }, { ttlMs: TTL.profile }),
    call("office_holders", { ags }, { ttlMs: TTL.profile }),
    call("coverage", { ags }, { ttlMs: TTL.profile }),
  ]);
  const cov = coverageOf(coverage);
  const prof = profileFacts(place.name, profile);
  const tenant: TenantConfig = {
    ...ROEBEL_TENANT,
    id: `place:${ags}`,
    name: place.name,
    region: prof.region ?? STATE_NAMES[place.state_code] ?? "Deutschland",
    ags,
    assistantName: "Ortsassistent",
    coverage: cov,
    facts: [
      ...prof.facts,
      ...officeFacts(offices),
      ...(coverage.ok ? coverageFacts(place.name, cov) : [`Die Ortsdaten für ${place.name} sind gerade nicht abrufbar.`]),
    ],
  };
  if (useMemo) memo.set(ags, { at: Date.now(), tenant });
  return tenant;
}
