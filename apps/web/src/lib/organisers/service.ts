// Server: unclaimed organiser profiles for crawled (seeded) events in Ortis pilot places.
// 1. linkSeededOrganisers: one accounts row per (place, organiser) with claim_status 'unclaimed', events linked.
// 2. enrichOrganisers: find the organiser's own website (web search), take the logo from it and the contact email
//    it publishes (Impressum/Kontakt) — the address a claim link may later be sent to.
// Legally safe (Max 2026-12-05): facts and links only; the logo is hot-linked from the organiser's own site.
import "server-only";
import { generateText } from "ai";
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

/** The organiser's own website via web search; aggregators never count. */
async function findWebsite(name: string, placeName: string): Promise<string | null> {
  const { text } = await generateText({
    model: tracked(anthropic("claude-haiku-4-5"), "organisers.website"),
    tools: { web_search: anthropic.tools.webSearch_20250305({ maxUses: 2 }) },
    maxOutputTokens: 400,
    prompt: `Finde die offizielle eigene Website von "${name}" (Veranstalter in oder bei ${placeName}, Deutschland).
Keine Ticketportale, keine Veranstaltungskalender anderer, keine sozialen Netzwerke, keine Wikipedia.
Antworte NUR mit der Start-URL (https://…) oder dem Wort KEINE.`,
  });
  const url = /https?:\/\/[^\s"'<>)]+/i.exec(text)?.[0];
  if (!url) return null;
  try {
    const u = new URL(url);
    return isAggregatorHost(u.hostname) ? null : `${u.protocol}//${u.host}/`;
  } catch {
    return null;
  }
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
    .select("id, name, place_ags")
    .eq("claim_status", "unclaimed")
    .is("enriched_at", null)
    .order("created_at", { ascending: true })
    .limit(opts.limit ?? 15);
  const accounts = (data ?? []) as Array<{ id: string; name: string; place_ags: string }>;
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
      const site = await findWebsite(acc.name, placeName.get(acc.place_ags) ?? acc.place_ags);
      const home = site ? await fetchHtml(site) : null;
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
