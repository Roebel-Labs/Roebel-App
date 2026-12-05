import { test } from "node:test";
import assert from "node:assert/strict";

import Module from "node:module";
const originalLoad = (Module as unknown as { _load: (...a: unknown[]) => unknown })._load;
(Module as unknown as { _load: (...a: unknown[]) => unknown })._load = function (request: unknown, ...rest: unknown[]) {
  if (request === "server-only") return {};
  return originalLoad.call(this, request, ...rest);
};

test("normalizeTitle ignores case, accents and punctuation", async () => {
  const { normalizeTitle } = await import("./seed");
  assert.equal(normalizeTitle("Strausberger Weihnachtsmarkt!"), normalizeTitle("strausberger  WEIHNACHTSMARKT"));
  assert.equal(normalizeTitle("Café-Konzert"), "cafe konzert");
});

test("seededSlug is URL-safe and differs per source URL", async () => {
  const { seededSlug } = await import("./seed");
  const a = seededSlug("Büchen", "Straßensperrung Lauenburger Straße", "https://www.buechen.de/a");
  const b = seededSlug("Büchen", "Straßensperrung Lauenburger Straße", "https://www.buechen.de/b");
  assert.match(a, /^buechen-strassensperrung-lauenburger-strasse-[a-z0-9]+$/);
  assert.notEqual(a, b);
});

test("usableNews drops stale, future-dated and thin items and sorts newest first", async () => {
  const { usableNews } = await import("./seed");
  const base = { summary: "Die Stadt informiert über die neue Baustelle am Markt.", link: null, image: null };
  const out = usableNews([
    { ...base, title: "Alt", date: "2026-09-01" },
    { ...base, title: "Neues", date: "2026-12-02" },
    { ...base, title: "Mitte", date: "2026-11-20" },
    { ...base, title: "Ohne Datum", date: null },
    { ...base, title: "Zukunft", date: "2027-01-01" },
    { ...base, title: "Dünn", date: "2026-12-01", summary: "kurz" },
  ], "2026-12-03");
  assert.deepEqual(out.map((n) => n.title), ["Neues", "Mitte", "Ohne Datum", "Zukunft"]);
  assert.equal(out.find((n) => n.title === "Zukunft")?.date, null);
});

test("isSameSeededEvent matches organiser-prefixed titles but keeps different times apart", async () => {
  const { isSameSeededEvent } = await import("./seed");
  assert.equal(isSameSeededEvent({ title: "Karpfenessen" }, { title: "Landfrauenverein: Karpfenessen" }), true);
  assert.equal(isSameSeededEvent({ title: "Weihnachtsmarkt", time: "14:00" }, { title: "Gemeinde Büchen: Weihnachtsmarkt", time: "14:00:00" }), true);
  assert.equal(isSameSeededEvent({ title: "Jahreshauptversammlung", time: "19:00" }, { title: "BSSV: Jahreshauptversammlung", time: "20:00" }), false);
  assert.equal(isSameSeededEvent({ title: "Karpfenessen" }, { title: "Grünkohlessen" }), false);
});
