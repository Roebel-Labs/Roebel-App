import { test } from "node:test";
import assert from "node:assert/strict";
import { ROEBEL_TENANT, resolvePlaceTenant, type PlaceRow } from "./tenants";
import { formatTenantBlock } from "./context";
import { isPlaceAgentsEnabled } from "./place-flags";
import type { StadtstackResult } from "../../stadtstack/client";

const NB: PlaceRow = { ags: "13071107", name: "Neubrandenburg", state_code: "mv", status: "seeding" };

function ok(data: unknown): StadtstackResult {
  return { ok: true, data, preamble: "Stand der Daten: x.", sources: [], stale: false, fetchedAt: "2026-12-08T00:00:00Z" };
}

const FIXTURES: Record<string, unknown> = {
  municipality_profile: {
    municipality: { ags: "13071107", name: "Neubrandenburg, Vier-Tore-Stadt", district_name: "Mecklenburgische Seenplatte", state: "Mecklenburg-Vorpommern", population: 59494, area_km2: 86.12 },
  },
  office_holders: {
    offices: {
      vorsitz: { office: "Vorsitz der Gemeinde-/Stadtvertretung", current: { name: "Thomas Gesswein" }, stand: "Stand: Beleg vom 2024-11-20", stale: true },
      buergermeister: { office: "Bürgermeister/in", current: null },
    },
  },
  coverage: {
    layers: {
      council_papers: { status: "available", stored_count: 253 },
      council_meetings: { status: "available", stored_count: 132 },
      case_chains: { status: "available", stored_count: 92 },
      energy: { status: "available", stored_count: 73 },
    },
  },
};

const call = (async (tool: string) => ok(FIXTURES[tool])) as never;
const failingCall = (async () => ({ ok: false, reason: "unavailable" })) as never;

test("malformed ags resolves to Röbel", async () => {
  for (const ags of ["abc", "1307112", null, undefined, "130711070"]) {
    assert.equal(await resolvePlaceTenant(ags, { loadPlace: async () => NB, call }), ROEBEL_TENANT);
  }
});

test("13071124 resolves to ROEBEL_TENANT unchanged", async () => {
  const t = await resolvePlaceTenant("13071124", { loadPlace: async () => null, call });
  assert.equal(t, ROEBEL_TENANT);
  assert.equal(t.id, "roebel");
  assert.equal(t.assistantName, "Mecky");
  assert.deepEqual(t.coverage, { council: false, meetings: false, cases: false, energy: true });
});

test("seeding place builds Ortsassistent with office holders and coverage", async () => {
  const t = await resolvePlaceTenant("13071107", { loadPlace: async () => NB, call });
  assert.equal(t.id, "place:13071107");
  assert.equal(t.ags, "13071107");
  assert.equal(t.name, "Neubrandenburg");
  assert.equal(t.assistantName, "Ortsassistent");
  assert.equal(t.region, "Mecklenburgische Seenplatte");
  assert.deepEqual(t.coverage, { council: true, meetings: true, cases: true, energy: true });
  const facts = t.facts.join("\n");
  assert.match(facts, /59\.494 Einwohner/);
  assert.match(facts, /Thomas Gesswein/);
  assert.match(facts, /Beleg vom 2024-11-20/);
  assert.doesNotMatch(facts, /Bürgermeister\/in:/);
});

test("place without council data says so in facts", async () => {
  const noCouncil = (async (tool: string) =>
    tool === "coverage" ? ok({ layers: { council_papers: { stored_count: 0 }, energy: { stored_count: 3 } } }) : ok(FIXTURES[tool])) as never;
  const t = await resolvePlaceTenant("13071107", { loadPlace: async () => NB, call: noCouncil });
  assert.equal(t.coverage?.council, false);
  assert.ok(t.facts.some((f) => f === "Für Neubrandenburg liegen keine Ratsunterlagen vor."));
});

test("placeholder place gets no coverage", async () => {
  const t = await resolvePlaceTenant("01001000", { loadPlace: async () => ({ ...NB, ags: "01001000", name: "Flensburg", status: "placeholder" }), call });
  assert.equal(t.id, "place:01001000");
  assert.equal(t.name, "Flensburg");
  assert.equal(t.coverage, undefined);
  assert.deepEqual(t.facts, ["Flensburg ist noch nicht auf Ortis aktiv; es gibt dort noch keine Ortsdaten."]);
});

test("unknown place gets generic tenant", async () => {
  const t = await resolvePlaceTenant("09162000", { loadPlace: async () => null, call });
  assert.equal(t.name, "diesem Ort");
  assert.equal(t.coverage, undefined);
});

test("stadtstack failure keeps place name and all-false coverage", async () => {
  const t = await resolvePlaceTenant("13071107", { loadPlace: async () => NB, call: failingCall });
  assert.equal(t.name, "Neubrandenburg");
  assert.equal(t.region, "Mecklenburg-Vorpommern");
  assert.deepEqual(t.coverage, { council: false, meetings: false, cases: false, energy: false });
});

test("place lookup failure falls back to generic tenant", async () => {
  const t = await resolvePlaceTenant("13071107", { loadPlace: async () => { throw new Error("db down"); }, call });
  assert.equal(t.id, "place:13071107");
  assert.equal(t.coverage, undefined);
});

const ROEBEL_BLOCK_BEFORE = [
  "Über Röbel/Müritz (Mecklenburgische Seenplatte):",
  ...ROEBEL_TENANT.facts.map((f) => `- ${f}`),
  "- Links in die App beginnen mit https://www.roebel.app.",
].join("\n");

test("formatTenantBlock for Röbel is unchanged", () => {
  assert.equal(formatTenantBlock(ROEBEL_TENANT), ROEBEL_BLOCK_BEFORE);
});

test("formatTenantBlock for a place starts with the Ortsassistent disclaimer", async () => {
  const t = await resolvePlaceTenant("13071107", { loadPlace: async () => NB, call });
  const block = formatTenantBlock(t);
  assert.ok(block.startsWith("Du bist Ortsassistent, der KI-Assistent für Neubrandenburg in der Ortis-App. Du bist kein Angebot der Gemeindeverwaltung"));
  assert.match(block, /Über Neubrandenburg \(Mecklenburgische Seenplatte\):/);
});

function flagDb(value: string | null, fail = false) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => (fail ? { data: null, error: { message: "boom" } } : { data: value === null ? null : { value }, error: null }),
        }),
      }),
    }),
  } as never;
}

test("isPlaceAgentsEnabled: missing, true, allowlist, read error", async () => {
  assert.equal(await isPlaceAgentsEnabled(flagDb(null), "place_agents_enabled", "0xabc"), false);
  assert.equal(await isPlaceAgentsEnabled(flagDb("true"), "place_agents_enabled", "0xabc"), true);
  assert.equal(await isPlaceAgentsEnabled(flagDb(" 0xDEF , 0xABC "), "place_agents_enabled", "0xAbC"), true);
  assert.equal(await isPlaceAgentsEnabled(flagDb("0xdef"), "place_agents_enabled", "0xabc"), false);
  assert.equal(await isPlaceAgentsEnabled(flagDb("true", true), "place_agents_enabled", "0xabc"), false);
});
