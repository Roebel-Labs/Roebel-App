// Server: unclaimed organiser profiles for crawled (seeded) events in Ortis pilot places.
// 1. linkSeededOrganisers: one accounts row per (place, organiser) with claim_status 'unclaimed', events linked.
// 2. enrichOrganisers: find the organiser's own website (web search), take the logo from it and the contact email
//    it publishes (Impressum/Kontakt) — the address a claim link may later be sent to.
// Legally safe (Max 2026-12-05): facts and links only; the logo is hot-linked from the organiser's own site.
import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { anthropic } from "@ai-sdk/anthropic";
import { tracked } from "@/lib/ai-usage/tracked";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isAggregatorHost,
  isRealOrganiser,
  logoCandidates,
  organiserKey,
  pickCharacter,
  pickPublishedEmail,
} from "./core";

const ROEBEL_AGS = "13071124";
const USER_AGENT = "RoebelAppEventFetcher/1.0 (+https://roebel.app)";

type Admin = ReturnType<typeof createAdminClient>;

export interface LinkRun {
  created: number;
  linked: number;
}

/** Find-or-create unclaimed organiser accounts for seeded events without an account, and link them. */
export async function linkSeededOrganisers(): Promise<LinkRun> {
  const admin = createAdminClient();
  const run: LinkRun = { created: 0, linked: 0 };
  const { data: sources } = await admin.from("event_sources").select("name");
  const sourceNames = ((sources ?? []) as Array<{ name: string }>).map((s) => s.name);

  const { data: events } = await admin
    .from("events")
    .select("id, organizer_name, place_ags, website_url")
    .eq("status", "seeded")
    .is("account_id", null)
    .neq("place_ags", ROEBEL_AGS)
    .limit(500);
  const rows = (events ?? []) as Array<{ id: string; organizer_name: string | null; place_ags: string; website_url: string | null }>;
  if (rows.length === 0) return run;

  // Existing organisation accounts in these places, by normalised name.
  const places = [...new Set(rows.map((r) => r.place_ags))];
  const { data: existing } = await admin
    .from("accounts")
    .select("id, name, place_ags")
    .eq("account_type", "organisation")
    .in("place_ags", places);
  const byKey = new Map<string, string>();
  for (const a of (existing ?? []) as Array<{ id: string; name: string; place_ags: string }>) {
    byKey.set(`${a.place_ags}|${organiserKey(a.name)}`, a.id);
  }

  for (const ev of rows) {
    if (!isRealOrganiser(ev.organizer_name, sourceNames)) continue;
    const name = ev.organizer_name!.trim();
    const key = `${ev.place_ags}|${organiserKey(name)}`;
    let accountId = byKey.get(key);
    if (!accountId) {
      const { data: created, error } = await admin
        .from("accounts")
        .insert({
          account_type: "organisation",
          name: name.slice(0, 120),
          place_ags: ev.place_ags,
          claim_status: "unclaimed",
          agent_character: pickCharacter(name),
          // Keep unclaimed profiles out of every Röbel list: no category, no follow suggestion, no map pin.
          sub_type: null,
          suggest_to_new_users: false,
          source_url: ev.website_url,
        })
        .select("id")
        .single();
      if (error || !created) {
        console.warn("[organisers] create failed", name, error?.message);
        continue;
      }
      accountId = (created as { id: string }).id;
      byKey.set(key, accountId);
      run.created++;
    }
    const { error } = await admin.from("events").update({ account_id: accountId }).eq("id", ev.id).is("account_id", null);
    if (!error) run.linked++;
  }
  return run;
}

async function fetchHtml(url: string): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
    return { html: (await res.text()).slice(0, 600_000), finalUrl: res.url };
  } catch {
    return null;
  }
}

async function imageOk(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "GET", headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(8_000) });
    const type = res.headers.get("content-type") ?? "";
    return res.ok && type.startsWith("image/");
  } catch {
    return false;
  }
}

const siteSchema = z.object({
  url: z.string().nullable().describe("Start-URL der eigenen Website oder null"),
  local: z.boolean().describe("true, wenn die Seite zu genau diesem Verein/Veranstalter vor Ort gehört (nicht nur ein Dachverband)"),
});

/**
 * The organiser's own website via web search. Clues: the place and where/what its events are. Aggregators never
 * count, and an umbrella organisation's national site does not count for a local branch.
 */
async function findWebsite(name: string, placeName: string, clues: string[]): Promise<string | null> {
  const { output } = await generateText({
    model: tracked(anthropic("claude-sonnet-5"), "organisers.website"),
    tools: { web_search: anthropic.tools.webSearch_20250305({ maxUses: 4 }) },
    output: Output.object({ schema: siteSchema }),
    maxOutputTokens: 1500,
    prompt: `Finde die offizielle eigene Website des Veranstalters „${name}“ aus ${placeName} (Deutschland).
Hinweise aus seinen Veranstaltungen: ${clues.join(" | ") || "keine"}

REGELN:
- Gesucht ist die Seite genau dieses Veranstalters vor Ort. Suche ruhig mit kürzeren Namen (z. B. „Theater Neubrandenburg“ statt des langen Namens) oder mit dem Veranstaltungsort.
- Gehört er zu einem Dachverband (Volkssolidarität, AWO, NABU, DRK, Feuerwehr …), zählt nur die Seite des Ortsvereins/der Ortsgruppe. Gibt es nur die bundesweite Seite: url = null.
- Keine Ticketportale, keine Veranstaltungskalender anderer, keine sozialen Netzwerke, keine Wikipedia, keine Branchenbücher.
- Nichts raten: Findest du sie nicht sicher, url = null.`,
  });
  if (!output?.url || !output.local) return null;
  try {
    const u = new URL(output.url);
    return isAggregatorHost(u.hostname) ? null : `${u.protocol}//${u.host}/`;
  } catch {
    return null;
  }
}

/** The homepage must name the organiser or the place, else the search picked something unrelated. Pure-ish. */
function pageMatches(html: string, name: string, placeName: string): boolean {
  const text = organiserKey(html.replace(/<[^>]+>/g, " ").slice(0, 400_000));
  const words = organiserKey(name).split(" ").filter((w) => w.length >= 5);
  const placeWord = organiserKey(placeName).split(" ")[0];
  return (placeWord.length >= 4 && text.includes(placeWord)) || words.some((w) => text.includes(w));
}

export interface EnrichRun {
  checked: number;
  withWebsite: number;
  withLogo: number;
  withEmail: number;
  stoppedBy: "done" | "time";
}

/** Website, logo and published contact email for unclaimed organisers not yet checked; time-boxed. */
export async function enrichOrganisers(opts: { deadlineMs: number; limit?: number }): Promise<EnrichRun> {
  const admin: Admin = createAdminClient();
  const run: EnrichRun = { checked: 0, withWebsite: 0, withLogo: 0, withEmail: 0, stoppedBy: "done" };
  const { data } = await admin
    .from("accounts")
    .select("id, name, place_ags, website_url")
    .eq("claim_status", "unclaimed")
    .is("enriched_at", null)
    .order("created_at", { ascending: true })
    .limit(opts.limit ?? 15);
  const accounts = (data ?? []) as Array<{ id: string; name: string; place_ags: string; website_url: string | null }>;
  if (accounts.length === 0) return run;
  const { data: places } = await admin.from("places").select("ags, name").in("ags", [...new Set(accounts.map((a) => a.place_ags))]);
  const placeName = new Map(((places ?? []) as Array<{ ags: string; name: string }>).map((p) => [p.ags, p.name]));

  for (const acc of accounts) {
    if (Date.now() > opts.deadlineMs - 20_000) {
      run.stoppedBy = "time";
      return run;
    }
    run.checked++;
    const update: Record<string, unknown> = { enriched_at: new Date().toISOString() };
    try {
      const place = placeName.get(acc.place_ags) ?? acc.place_ags;
      const { data: evs } = await admin
        .from("events")
        .select("title, location")
        .eq("account_id", acc.id)
        .order("date", { ascending: true })
        .limit(4);
      const clues = [...new Set(((evs ?? []) as Array<{ title: string; location: string | null }>).flatMap((e) => [e.location, e.title]))]
        .filter((c): c is string => !!c)
        .slice(0, 6);
      // A website set by hand (admin) wins over the search and skips the plausibility check.
      const manual = acc.website_url;
      const site = manual ?? (await findWebsite(acc.name, place, clues));
      const fetched = site ? await fetchHtml(site) : null;
      const home = fetched && (manual || pageMatches(fetched.html, acc.name, place)) ? fetched : null;
      if (site && home) {
        run.withWebsite++;
        update.website_url = site;
        for (const logo of logoCandidates(home.html, home.finalUrl).slice(0, 3)) {
          if (await imageOk(logo)) {
            update.avatar_url = logo;
            run.withLogo++;
            break;
          }
        }
        const host = new URL(home.finalUrl).hostname;
        let email = pickPublishedEmail(home.html, host);
        for (const path of ["impressum", "kontakt", "impressum/", "kontakt/"]) {
          if (email) break;
          const page = await fetchHtml(new URL(path, home.finalUrl).toString());
          if (page) email = pickPublishedEmail(page.html, host);
        }
        if (email) {
          await admin
            .from("account_claim_contacts")
            .upsert({ account_id: acc.id, email, source_url: site, found_at: new Date().toISOString() });
          run.withEmail++;
        }
      }
    } catch (err) {
      console.warn("[organisers] enrich failed", acc.name, err);
    }
    await admin.from("accounts").update(update).eq("id", acc.id);
  }
  return run;
}
