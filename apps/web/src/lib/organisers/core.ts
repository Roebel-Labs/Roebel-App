// Organiser profiles for Ortis town agents: pure helpers (no server-only imports, so node:test can load them).
// Spec: docs/superpowers/specs/2026-12-05-organiser-profiles-claim-design.md

/** Agent characters with human-sounding names (Max: never Pilzi/Wolke/Lumi/Eiko, never "Ortis-Assistent"). */
export const ORGANISER_AGENT_CHARACTERS = ["stine", "klaas", "ida", "otto", "fritz", "mari", "einar", "lilo", "olli"] as const;
export type OrganiserAgentCharacter = (typeof ORGANISER_AGENT_CHARACTERS)[number];

const NAMES: Record<OrganiserAgentCharacter, string> = {
  stine: "Stine", klaas: "Klaas", ida: "Ida", otto: "Otto", fritz: "Fritz", mari: "Mari", einar: "Einar", lilo: "Lilo", olli: "Olli",
};
export const characterName = (id: string | null | undefined): string =>
  (id && NAMES[id as OrganiserAgentCharacter]) || "Stine";

/** Stable pick per organiser name, so a re-created profile keeps its character. Pure. */
export function pickCharacter(seed: string): OrganiserAgentCharacter {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return ORGANISER_AGENT_CHARACTERS[(h >>> 0) % ORGANISER_AGENT_CHARACTERS.length];
}

/** "Theater und Orchester Neubrandenburg/Neustrelitz " → "theater und orchester neubrandenburg neustrelitz". Pure. */
export function organiserKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(e\s?\.?\s?v\.?|ev|ggmbh|gmbh|gbr|ug)\b/g, " ")
    .replace(/[^a-z0-9ß]+/g, " ")
    .trim();
}

/** Hosts that sell or list events for others — never an organiser's own website. */
const AGGREGATOR_HOSTS = [
  "mvp.de", "m-vp.de", "mmcdn.de", "eventim.de", "eventim.com", "reservix.de", "reservix.com", "ticketmaster.de",
  "facebook.com", "instagram.com", "google.com", "google.de", "youtube.com", "wikipedia.org", "tripadvisor.de",
  "meinestadt.de", "regioactive.de", "eventbrite.de", "eventbrite.com", "roebel.app", "ortis.app",
];
export function isAggregatorHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, "");
  return AGGREGATOR_HOSTS.some((a) => h === a || h.endsWith(`.${a}`));
}

/**
 * Is this organiser text a real organiser (vs. the source page's own name or a placeholder)? Pure.
 * The crawler falls back to the source name ("Neubrandenburg · Veranstaltungen (mvp.de)") when the page names none.
 */
export function isRealOrganiser(name: string | null | undefined, sourceNames: string[]): boolean {
  const n = (name ?? "").trim();
  if (n.length < 3 || n.length > 120) return false;
  if (n.includes(" · ") || /\(mvp\.de\)|veranstaltungskalender/i.test(n)) return false;
  return !sourceNames.some((s) => organiserKey(s) === organiserKey(n));
}

/** "info@nabu-buechen.de" → "i***@nabu-buechen.de". Pure. */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  return `${user.slice(0, 1)}***@${domain}`;
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const IGNORED_EMAIL = /(example|domain|sentry|wixpress|noreply|no-reply|datenschutz@.*(bund|dsb))/i;

/**
 * Best contact email published on the organiser's own pages: prefer an address on the site's own domain,
 * then info@/kontakt@/post@. Pure.
 */
export function pickPublishedEmail(html: string, siteHost: string): string | null {
  const decoded = html.replace(/&#64;|&commat;|\[at\]|\(at\)/gi, "@").replace(/&#46;|\[dot\]|\(dot\)/gi, ".");
  const found = [...new Set((decoded.match(EMAIL_RE) ?? []).map((e) => e.toLowerCase().replace(/\.$/, "")))]
    .filter((e) => !IGNORED_EMAIL.test(e) && !/\.(png|jpe?g|gif|webp|svg)$/.test(e));
  if (found.length === 0) return null;
  const base = siteHost.toLowerCase().replace(/^www\./, "");
  const own = found.filter((e) => e.endsWith(`@${base}`) || e.split("@")[1].endsWith(`.${base}`));
  const pool = own.length ? own : found;
  const preferred = pool.find((e) => /^(info|kontakt|post|mail|office|hallo|hello)@/.test(e));
  return preferred ?? pool[0];
}

/** Logo candidates from a homepage, best first (apple-touch-icon, large icons, og:image). Pure. */
export function logoCandidates(html: string, pageUrl: string): string[] {
  const out: Array<{ url: string; score: number }> = [];
  const abs = (u: string) => {
    try { return new URL(u.replace(/&amp;/g, "&"), pageUrl).toString(); } catch { return null; }
  };
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = /rel=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? "";
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || !rel.includes("icon")) continue;
    const size = Number(/sizes=["'](\d+)x\d+["']/i.exec(tag)?.[1] ?? 0);
    const url = abs(href);
    if (!url || /\.ico(\?|$)/i.test(url)) continue;
    out.push({ url, score: rel.includes("apple-touch") ? 1000 + size : size });
  }
  const og = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
  const ogUrl = og ? abs(og) : null;
  if (ogUrl && /logo/i.test(ogUrl)) out.push({ url: ogUrl, score: 500 });
  const logoImg = /<img\b[^>]*src=["']([^"']*logo[^"']*\.(?:png|svg|jpe?g|webp)[^"']*)["']/i.exec(html)?.[1];
  const logoUrl = logoImg ? abs(logoImg) : null;
  if (logoUrl) out.push({ url: logoUrl, score: 400 });
  return [...new Set(out.sort((a, b) => b.score - a.score).map((c) => c.url))];
}
