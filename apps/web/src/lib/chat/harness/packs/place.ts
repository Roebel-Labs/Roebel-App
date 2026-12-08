// Pack 'roebel' (risk 'read'), place tools on the Stadtstack partner API.
// Spec: docs/superpowers/specs/2026-12-08-place-agents-stadtstack-design.md §3.3
//
// The AGS always comes from ctx.tenant.ags; no input schema has a place field and all
// are strict, so the model cannot query another town. Tools are offered only when the
// tenant's coverage has the layer (and council tools only with place_agents_council_enabled).
// Every result emits a `sources` part: Stadtstack's condition is that their source links
// are shown wherever their data is.
import { z } from "zod";
import { shapeOutput } from "../../../roebel-data/shape";
import { callStadtstack, TTL, type StadtstackResult } from "../../../stadtstack/client";
import { stadtstackSourcesPart } from "../../../stadtstack/sources";
import type { HarnessContext, HarnessTool, ToolRegistry } from "../types";

type CallFn = (
  tool: string, args: Record<string, unknown>, opts: { ttlMs: number; turn?: { calls: number } },
) => Promise<StadtstackResult>;

let call: CallFn = (tool, args, opts) => callStadtstack(tool, args, opts);

/** Test seam: replaces the Stadtstack call for this module. */
export function __setStadtstackCall(fn: CallFn): void {
  call = fn;
}

const BUSY = "Die Ortsdaten sind gerade ausgelastet, bitte gleich nochmal.";
const UNAVAILABLE = "Die Ortsdaten sind gerade nicht abrufbar.";
const TURN_LIMIT = "Limit für Ortsabfragen in dieser Antwort erreicht, antworte mit dem, was du hast.";
const COUNCIL_NOTE = "Ein Titel ist kein Beschluss: unterscheide Vorlage, Empfehlung und Beschluss genau so, wie sie in den Daten stehen.";
const COUNCIL_YEARS_BACK = 3;

function turnCounter(ctx: HarnessContext): { calls: number } | undefined {
  if (!ctx.turn) return undefined;
  ctx.turn.stadtstackCalls ??= { calls: 0 };
  return ctx.turn.stadtstackCalls;
}

function agsOf(ctx: HarnessContext): string {
  const ags = ctx.tenant.ags;
  if (!ags) throw new Error("place tool without tenant ags");
  return ags;
}

function germanDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Runs the calls, emits one sources part, returns compact model output or a German failure text. */
async function run(
  ctx: HarnessContext, steps: { tool: string; args: Record<string, unknown>; ttlMs: number }[],
): Promise<unknown> {
  const turn = turnCounter(ctx);
  const results: StadtstackResult[] = [];
  for (const s of steps) results.push(await call(s.tool, { ags: agsOf(ctx), ...s.args }, { ttlMs: s.ttlMs, turn }));
  const ok = results.filter((r): r is Extract<StadtstackResult, { ok: true }> => r.ok);
  if (!ok.length) {
    const reason = (results[0] as { reason?: string } | undefined)?.reason;
    return reason === "busy" ? BUSY : reason === "turn_limit" ? TURN_LIMIT : UNAVAILABLE;
  }
  const seen = new Set<string>();
  const sources = ok.flatMap((r) => r.sources).filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true))).slice(0, 8);
  const part = stadtstackSourcesPart(sources);
  if (part) ctx.emitPart(part);
  const stale = ok.find((r) => r.stale);
  return {
    ...(stale ? { stand: `Stand: ${germanDate(stale.fetchedAt)}. Die Ortsdaten konnten nicht aktualisiert werden.` } : {}),
    hinweis: ok[0].preamble,
    daten: shapeOutput(ok.length === 1 ? ok[0].data : ok.map((r) => r.data), { maxChars: 3500 }),
  };
}

const hasPlace = (ctx: HarnessContext) => ctx.placeAgentsEnabled === true && Boolean(ctx.tenant.ags && ctx.tenant.coverage);
const councilOk = (ctx: HarnessContext) => hasPlace(ctx) && ctx.councilEnabled === true;

const empty = z.object({}).strict();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum als JJJJ-MM-TT");

const amtInput = z.object({ amt: z.enum(["buergermeister", "vorsitz", "amtsdirektor"]).optional() }).strict();
const vergleichInput = z.object({ indikatoren: z.array(z.string().min(1).max(80)).max(5).optional() }).strict();
const suchInput = z.object({ suchbegriff: z.string().min(2).max(80), von: isoDate.optional(), bis: isoDate.optional() }).strict();
const sitzungInput = z.object({ datum: isoDate.optional(), gremium: z.string().min(1).max(80).optional() }).strict();
const vorgangInput = z.object({ vorgang_id: z.string().min(1).max(80) }).strict();

const ortUeberblick: HarnessTool<z.infer<typeof empty>> = {
  name: "ort_ueberblick",
  pack: "roebel",
  risk: "read",
  description:
    "Überblick über den Heimatort aus amtlichen Quellen (Stadtstack): Einwohner, Fläche, Wahlergebnisse, Kennzahlen und Warnhinweise. Nenne die Quellen.",
  inputSchema: empty,
  summarize: (_i, ctx) => `Ortsdaten für ${ctx.tenant.name} abrufen`,
  available: hasPlace,
  execute: async (_i, ctx) => run(ctx, [
    { tool: "municipality_profile", args: {}, ttlMs: TTL.profile },
    { tool: "city_compass", args: { limit: 12 }, ttlMs: TTL.profile },
  ]),
};

const ortAmtstraeger: HarnessTool<z.infer<typeof amtInput>> = {
  name: "ort_amtstraeger",
  pack: "roebel",
  risk: "read",
  description:
    "Wer ein öffentliches Amt im Heimatort hat und wer es vorher hatte (Bürgermeister/in, Vorsitz der Vertretung, Amtsdirektor/in), mit Belegdatum. Sag dazu, wie alt der Beleg ist.",
  inputSchema: amtInput,
  summarize: (_i, ctx) => `Amtsträger in ${ctx.tenant.name} nachschlagen`,
  available: hasPlace,
  execute: async ({ amt }, ctx) => run(ctx, [{ tool: "office_holders", args: amt ? { office: amt } : {}, ttlMs: TTL.profile }]),
};

const ortVergleich: HarnessTool<z.infer<typeof vergleichInput>> = {
  name: "ort_vergleich",
  pack: "roebel",
  risk: "read",
  description:
    "Vergleichbare Orte zum Heimatort finden (nach Einwohnerzahl, optional nach genauen Kennzahl-IDs aus ort_ueberblick).",
  inputSchema: vergleichInput,
  summarize: (_i, ctx) => `Vergleichsorte für ${ctx.tenant.name} suchen`,
  available: hasPlace,
  execute: async ({ indikatoren }, ctx) =>
    run(ctx, [{ tool: "similar_places", args: { k: 5, ...(indikatoren?.length ? { features: indikatoren } : {}) }, ttlMs: TTL.profile }]),
};

const ortEnergie: HarnessTool<z.infer<typeof empty>> = {
  name: "ort_energie",
  pack: "roebel",
  risk: "read",
  description: "Erneuerbare Energie und Wärmeplanung im Heimatort: registrierte Anlagen nach Technik und Jahr, Stand der kommunalen Wärmeplanung.",
  inputSchema: empty,
  summarize: (_i, ctx) => `Energiedaten für ${ctx.tenant.name} abrufen`,
  available: (ctx) => hasPlace(ctx) && ctx.tenant.coverage?.energy === true,
  execute: async (_i, ctx) => run(ctx, [
    { tool: "energy_indicators", args: {}, ttlMs: TTL.profile },
    { tool: "heat_planning", args: {}, ttlMs: TTL.profile },
  ]),
};

const ratSuche: HarnessTool<z.infer<typeof suchInput>> = {
  name: "rat_suche",
  pack: "roebel",
  risk: "read",
  description:
    `Sucht in den Ratsunterlagen des Heimatorts (Vorlagen, Beschlüsse, Sitzungen) nach einem Stichwort, standardmäßig in den letzten ${COUNCIL_YEARS_BACK} Jahren. ${COUNCIL_NOTE}`,
  inputSchema: suchInput,
  summarize: ({ suchbegriff }, ctx) => `Ratsunterlagen in ${ctx.tenant.name} durchsuchen: „${suchbegriff}“`,
  available: (ctx) => councilOk(ctx) && ctx.tenant.coverage?.council === true,
  execute: async ({ suchbegriff, von, bis }, ctx) => {
    const now = new Date();
    const from = von ?? isoDay(new Date(Date.UTC(now.getUTCFullYear() - COUNCIL_YEARS_BACK, now.getUTCMonth(), now.getUTCDate())));
    const to = bis ?? isoDay(now);
    const out = await run(ctx, [{
      tool: "council_search",
      args: { query: suchbegriff, from, to, include_case_history: true, matches_limit: 8 },
      ttlMs: TTL.council,
    }]);
    if (typeof out !== "string" && JSON.stringify(out).includes('"matches":[]')) {
      return run(ctx, [{ tool: "search_passages", args: { question: suchbegriff, k: 6 }, ttlMs: TTL.council }]);
    }
    return out;
  },
};

const ratSitzungen: HarnessTool<z.infer<typeof sitzungInput>> = {
  name: "rat_sitzungen",
  pack: "roebel",
  risk: "read",
  description: `Sitzungen, Vorlagen und Bekanntmachungen der Vertretung im Heimatort, optional für ein Sitzungsdatum oder ein Gremium. ${COUNCIL_NOTE}`,
  inputSchema: sitzungInput,
  summarize: (_i, ctx) => `Ratssitzungen in ${ctx.tenant.name} nachschlagen`,
  available: (ctx) => councilOk(ctx) && ctx.tenant.coverage?.meetings === true,
  execute: async ({ datum, gremium }, ctx) => run(ctx, [{
    tool: "council_items",
    args: { limit: 10, ...(datum ? { meeting_date: datum } : {}), ...(gremium ? { body: gremium } : {}) },
    ttlMs: TTL.council,
  }]),
};

const ratVorgang: HarnessTool<z.infer<typeof vorgangInput>> = {
  name: "rat_vorgang",
  pack: "roebel",
  risk: "read",
  description: `Verlauf eines Ratsvorgangs Schritt für Schritt (Vorlage, Ausschuss, Beschluss) mit Datum. Die vorgang_id kommt aus rat_suche. ${COUNCIL_NOTE}`,
  inputSchema: vorgangInput,
  summarize: (_i, ctx) => `Ratsvorgang in ${ctx.tenant.name} nachverfolgen`,
  available: (ctx) => councilOk(ctx) && ctx.tenant.coverage?.cases === true,
  execute: async ({ vorgang_id }, ctx) => run(ctx, [{ tool: "case_history", args: { case: vorgang_id, steps_limit: 12 }, ttlMs: TTL.council }]),
};

export const PLACE_TOOLS: HarnessTool[] = [ortUeberblick, ortAmtstraeger, ortVergleich, ortEnergie, ratSuche, ratSitzungen, ratVorgang];

export function register(registry: ToolRegistry): void {
  for (const t of PLACE_TOOLS) registry.registerTool(t);
}
