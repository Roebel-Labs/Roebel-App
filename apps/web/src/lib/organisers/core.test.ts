import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isAggregatorHost, isRealOrganiser, logoCandidates, maskEmail, organiserKey, pickCharacter, pickPublishedEmail,
  ORGANISER_AGENT_CHARACTERS,
} from "./core";

test("organiserKey drops legal forms and punctuation", () => {
  assert.equal(organiserKey("NABU Büchen e.V."), organiserKey("nabu büchen"));
  assert.equal(organiserKey("Theater und Orchester Neubrandenburg/Neustrelitz"), "theater und orchester neubrandenburg neustrelitz");
});

test("pickCharacter is stable and never a forbidden name", () => {
  assert.equal(pickCharacter("NABU Büchen"), pickCharacter("NABU Büchen"));
  for (const n of ["a", "b", "Landfrauenverein", "Priesterkate", "Colosseum"]) {
    assert.ok((ORGANISER_AGENT_CHARACTERS as readonly string[]).includes(pickCharacter(n)));
    assert.ok(!["pilzi", "wolke", "lumi", "eiko"].includes(pickCharacter(n)));
  }
});

test("isRealOrganiser rejects source names and placeholders", () => {
  const sources = ["Neubrandenburg · Veranstaltungen (mvp.de)"];
  assert.equal(isRealOrganiser("Neubrandenburg · Veranstaltungen (mvp.de)", sources), false);
  assert.equal(isRealOrganiser("", sources), false);
  assert.equal(isRealOrganiser("Colosseum Neubrandenburg", sources), true);
});

test("isAggregatorHost", () => {
  assert.equal(isAggregatorHost("www.mvp.de"), true);
  assert.equal(isAggregatorHost("c3.mmcdn.de"), true);
  assert.equal(isAggregatorHost("tog.de"), false);
});

test("pickPublishedEmail prefers the site's own info address and decodes [at]", () => {
  const html = `Kontakt: info[at]nabu-buechen.de oder max@gmail.com; webmaster@wixpress.com`;
  assert.equal(pickPublishedEmail(html, "www.nabu-buechen.de"), "info@nabu-buechen.de");
  assert.equal(pickPublishedEmail("nothing here", "x.de"), null);
  assert.equal(maskEmail("info@nabu-buechen.de"), "i***@nabu-buechen.de");
});

test("logoCandidates ranks apple-touch-icon first and resolves relative URLs", () => {
  const html = `<link rel="icon" sizes="32x32" href="/f32.png"><link rel="apple-touch-icon" sizes="180x180" href="/touch.png">
    <meta property="og:image" content="https://tog.de/logo-big.png">`;
  const c = logoCandidates(html, "https://tog.de/");
  assert.equal(c[0], "https://tog.de/touch.png");
  assert.ok(c.includes("https://tog.de/logo-big.png"));
});
