// Context builder (spec §5): the harness part of the system prompt —
// "Über den Menschen" (display name, citizen, orgs + roles), "Über <Tenant>"
// (grounding facts), "Was du dir gemerkt hast" (≤ 20 memories) and the
// tool-use policy text. House rules, bot instructions, Berlin time and files
// stay in prompts.ts. The wallet is never written into the prompt.
import { db } from "../store";
import type { ChatPart } from "../types";
import { CONTEXT_MEMORIES, memoriesForBot } from "./memory";
import type { MemoryItem } from "./memory";
import { personaSystemBlock } from "../persona/runtime";
import { getTenant, resolvePlaceTenant } from "./tenants";
import { isPlaceAgentsEnabled } from "./place-flags";
import type { HarnessContext, HarnessProfile, HarnessTurn, TenantConfig } from "./types";

const ORG_KIND_LABELS: Record<string, string> = {
  restaurant: "Gastronomie",
  unternehmen: "Unternehmen",
  verein: "Verein",
  stadt: "Stadt/Verwaltung",
  fraktion: "Fraktion",
  journalist: "Presse",
};

const ROLE_LABELS: Record<string, string> = { owner: "Inhaber/in", admin: "Admin", member: "Mitglied" };

/** Sent-in flyers/posters → extract the event and offer to publish it (approval card). */
export const FLYER_TEXT =
  "Flyer und Plakate:\n" +
  "- Schickt der Mensch ein Bild, prüf zuerst, ob es ein Flyer, Plakat oder eine Einladung zu einer Veranstaltung ist.\n" +
  "- Wenn ja: lies Titel, Datum, Uhrzeit, Ort, Veranstalter, Eintritt und die wichtigsten Infos heraus und fasse sie in 2–4 kurzen Zeilen zusammen. " +
  "Fehlt das Jahr, nimm das nächste passende Datum in der Zukunft.\n" +
  "- Empfiehl direkt, die Veranstaltung in die Röbel-App hochzuladen, und ruf das Werkzeug gleich auf (der Mensch bestätigt per Karte): " +
  "create_org_event, wenn er als Organisation unterwegs ist oder die Veranstaltung von einer Organisation ist, die er verwaltet; sonst submit_event. " +
  "Gib die Bild-URL des Flyers als imageUrl mit, damit er das Titelbild wird. Schreib die Beschreibung als ganze Sätze, nicht als Stichworte vom Flyer.\n" +
  "- Sind Datum oder Ort nicht lesbar oder die Veranstaltung schon vorbei, sag das und frag kurz nach (ask_options), statt zu raten.";

export const POLICY_TEXT =
  "Aktionen und Freigaben:\n" +
  "- Lesen und private Werkzeuge (Merken, Dateien, Auswahlkarten, Routinen) nutzt du selbstständig.\n" +
  "- Öffentliche Aktionen, Geld und externe Dienste brauchen eine Freigabe — schlag vor, der Mensch bestätigt. " +
  "Ruf das Werkzeug direkt auf; der Mensch sieht dann eine Freigabe-Karte. Frag nicht vorher zusätzlich im Text nach.\n" +
  "- Liefert ein Werkzeug status „awaiting_approval“, beende deine Antwort mit höchstens einem kurzen Satz und warte.\n" +
  "- Merk dir mit remember nur, was der Mensch selbst über sich gesagt hat und später hilft. Frag nicht nach sensiblen Daten.\n" +
  FLYER_TEXT;

export function orgKindLabel(kind: string): string {
  return ORG_KIND_LABELS[kind] ?? "Organisation";
}

/** "Über den Menschen" block; null profile → a neutral line. */
export function formatProfileBlock(profile: HarnessProfile | null): string {
  const lines = ["Über den Menschen:"];
  if (!profile) {
    lines.push("- Noch kein Profil in der Röbel-App bekannt.");
    return lines.join("\n");
  }
  const name = profile.displayName?.trim() || profile.username?.trim() || null;
  lines.push(name ? `- Name: ${name}` : "- Name: nicht angegeben (sprich ihn ohne Namen an)");
  if (profile.username?.trim() && profile.username.trim() !== name) lines.push(`- Benutzername: @${profile.username.trim()}`);
  lines.push(profile.isCitizen
    ? "- Verifizierte Bürgerin / verifizierter Bürger von Röbel (darf abstimmen)."
    : "- Nicht als Bürger/in verifiziert (Gast oder Besucher/in).");
  if (profile.orgs.length) {
    lines.push("- Organisationen:");
    for (const o of profile.orgs.slice(0, 10)) {
      lines.push(`  - ${o.name} (${orgKindLabel(o.kind)}, Rolle: ${ROLE_LABELS[o.role] ?? o.role})`);
    }
  }
  return lines.join("\n");
}

/**
 * "Gerade unterwegs als": the account the person has switched to in the app. Only
 * an org from their own profile counts (the id is client-sent, so it is matched,
 * never trusted); the model then fills the tools' `org` field with that name.
 */
export function formatActiveAccountBlock(profile: HarnessProfile | null, activeAccountId: string | null | undefined): string | null {
  if (!profile || !activeAccountId) return null;
  const org = profile.orgs.find((o) => o.id === activeAccountId);
  if (!org) {
    return "Der Mensch ist in der App gerade mit seinem persönlichen Konto unterwegs. Beiträge, Anzeigen und Berichte sind persönlich, außer er nennt eine Organisation.";
  }
  const manages = org.role === "owner" || org.role === "admin";
  return [
    `Der Mensch ist in der App gerade als Organisation „${org.name}“ unterwegs (Rolle: ${ROLE_LABELS[org.role] ?? org.role}).`,
    manages
      ? `Beiträge, Veranstaltungen, Anzeigen und Datenberichte sind standardmäßig für „${org.name}“: setze dafür immer org = "${org.name}" ` +
        "(create_feed_post, create_listing, create_org_event, account_report). Nur wenn er ausdrücklich „persönlich“ oder „privat“ sagt, ohne org."
      : `Er ist dort nur Mitglied und kann nicht im Namen von „${org.name}“ veröffentlichen; schlag das ggf. der Verwaltung vor.`,
  ].join("\n");
}

export function formatTenantBlock(tenant: TenantConfig): string {
  const intro = tenant.id !== "roebel" && tenant.assistantName
    ? `Du bist ${tenant.assistantName}, der KI-Assistent für ${tenant.name} in der Ortis-App. ` +
      "Du bist kein Angebot der Gemeindeverwaltung und gibst keine amtlichen Auskünfte. " +
      "Für Rat, Zahlen und Amtsträger nutzt du die Orts-Werkzeuge und nennst ihre Quellen. " +
      "Findest du nichts, sag das, statt zu raten.\n\n"
    : "";
  return intro + [`Über ${tenant.name} (${tenant.region}):`, ...tenant.facts.map((f) => `- ${f}`), `- Links in die App beginnen mit ${tenant.appOrigin}.`].join("\n");
}

export function formatMemoryBlock(memories: MemoryItem[]): string | null {
  if (!memories.length) return null;
  const lines = ["Was du dir gemerkt hast (id für forget):"];
  for (const m of memories.slice(0, CONTEXT_MEMORIES)) lines.push(`- ${m.fact} (id: ${m.id})`);
  return lines.join("\n");
}

/** The whole harness block appended to the system prompt. */
export function formatHarnessContext(input: {
  tenant: TenantConfig; profile: HarnessProfile | null; memories: MemoryItem[]; includePolicy?: boolean;
}): string {
  const blocks = [
    formatProfileBlock(input.profile),
    formatTenantBlock(input.tenant),
    formatMemoryBlock(input.memories),
    input.includePolicy === false ? null : POLICY_TEXT,
  ].filter((b): b is string => Boolean(b));
  return blocks.join("\n\n");
}

// ---- loaders ----------------------------------------------------------------------

interface UserRow { display_name: string | null; username: string | null; is_verified_citizen: boolean | null; tier: string | null }
interface OwnerRow {
  role: string;
  accounts: { id: string; name: string; account_type: string; sub_type: string | null }
    | { id: string; name: string; account_type: string; sub_type: string | null }[] | null;
}

/** Pure mapping from the users row + account_owners rows to the profile. */
export function toProfile(user: UserRow | null, owners: OwnerRow[]): HarnessProfile | null {
  const accounts = owners
    .map((o) => ({ role: o.role, acc: Array.isArray(o.accounts) ? o.accounts[0] : o.accounts }))
    .filter((x): x is { role: string; acc: NonNullable<typeof x.acc> } => Boolean(x.acc));
  if (!user && !accounts.length) return null;
  const personal = accounts.find((x) => x.acc.account_type === "personal")?.acc.name ?? null;
  return {
    displayName: user?.display_name?.trim() || personal?.trim() || null,
    username: user?.username?.trim() || null,
    // Column drift: tier='citizen' counts too (see project_citizen_verified_column_drift).
    isCitizen: Boolean(user?.is_verified_citizen) || user?.tier === "citizen",
    orgs: accounts
      .filter((x) => x.acc.account_type === "organisation")
      .map((x) => ({ id: x.acc.id, name: x.acc.name, role: x.role, kind: x.acc.sub_type ?? "organisation" })),
  };
}

export async function loadProfile(wallet: string): Promise<HarnessProfile | null> {
  try {
    const [userRes, ownerRes] = await Promise.all([
      db().from("users").select("display_name, username, is_verified_citizen, tier").ilike("wallet_address", wallet).limit(1).maybeSingle(),
      db().from("account_owners").select("role, accounts(id, name, account_type, sub_type)").ilike("wallet_address", wallet).limit(30),
    ]);
    if (userRes.error) console.error("[harness/context] users", userRes.error.message);
    if (ownerRes.error) console.error("[harness/context] account_owners", ownerRes.error.message);
    return toProfile((userRes.data as UserRow | null) ?? null, (ownerRes.data as OwnerRow[] | null) ?? []);
  } catch (err) {
    console.error("[harness/context] profile failed", err);
    return null;
  }
}

export async function loadMemories(wallet: string, botId: string): Promise<MemoryItem[]> {
  try {
    return await memoriesForBot(wallet, botId, CONTEXT_MEMORIES);
  } catch (err) {
    console.error("[harness/context] memories failed", err);
    return [];
  }
}

/**
 * Place tenant for the turn, or null when place_agents_enabled is off for the wallet (then the
 * turn is exactly as before: Röbel, no place tools). With the flag on and no AGS, Röbel gets the
 * place tools too (D3).
 */
async function placeTenantFor(
  wallet: string, placeAgs: string | null | undefined,
): Promise<{ tenant: TenantConfig; councilEnabled: boolean } | null> {
  try {
    const admin = db();
    const [enabled, council] = await Promise.all([
      isPlaceAgentsEnabled(admin, "place_agents_enabled", wallet),
      isPlaceAgentsEnabled(admin, "place_agents_council_enabled", wallet),
    ]);
    if (!enabled) return null;
    return { tenant: await resolvePlaceTenant(placeAgs), councilEnabled: council };
  } catch (err) {
    console.error("[harness/context] place tenant failed", err);
    return null;
  }
}

/** Builds the HarnessContext for a turn (profile loaded from the DB). */
export async function buildHarnessContext(input: {
  wallet: string; threadId: string; botId: string; taskId?: string | null;
  emitPart: (part: ChatPart) => void; turn?: HarnessTurn; tenantId?: string;
  profile?: HarnessProfile | null;
  /** Home-town AGS from the send body; only used when place_agents_enabled is on for the wallet. */
  placeAgs?: string | null;
}): Promise<HarnessContext> {
  const [profile, place] = await Promise.all([
    input.profile !== undefined ? Promise.resolve(input.profile) : loadProfile(input.wallet),
    placeTenantFor(input.wallet, input.placeAgs),
  ]);
  return {
    tenant: place?.tenant ?? getTenant(input.tenantId),
    councilEnabled: place?.councilEnabled ?? false,
    placeAgentsEnabled: place !== null,
    wallet: input.wallet.toLowerCase(),
    profile,
    threadId: input.threadId,
    botId: input.botId,
    taskId: input.taskId ?? null,
    emitPart: input.emitPart,
    turn: input.turn,
  };
}

/** Harness system block for a bot turn (memories only when the bot has the memory pack). */
export async function harnessSystemBlock(ctx: HarnessContext, opts: { withMemory: boolean }): Promise<string> {
  // The personal wiki (persona/runtime.ts) rides on the same switch as memory.
  const [memories, persona] = await Promise.all([
    opts.withMemory ? loadMemories(ctx.wallet, ctx.botId) : Promise.resolve([]),
    opts.withMemory ? personaSystemBlock(ctx.wallet) : Promise.resolve(null),
  ]);
  const base = formatHarnessContext({ tenant: ctx.tenant, profile: ctx.profile, memories });
  return persona ? `${base}\n\n${persona}` : base;
}
