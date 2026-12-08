import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt, HOUSE_RULES } from "./prompts";

const base = { botName: "Mecky", instructions: "", otherBots: [], files: [], now: new Date("2026-12-08T12:00:00Z"), canSearch: false };

test("review #2: Röbel prompt unchanged without a place", () => {
  const p = buildSystemPrompt(base);
  assert.ok(p.includes(HOUSE_RULES));
  assert.ok(p.includes("Du bist Teil der Röbel-App (Röbel/Müritz)."));
});

test("review #2: a place prompt does not claim to be the Röbel app", () => {
  const p = buildSystemPrompt({ ...base, place: { name: "Neubrandenburg" } });
  assert.doesNotMatch(p, /Teil der Röbel-App/);
  assert.match(p, /bist du für Neubrandenburg zuständig, nicht für Röbel/);
  assert.match(p, /Ortis-App/);
  assert.match(p, /Neubrandenburg/);
});
