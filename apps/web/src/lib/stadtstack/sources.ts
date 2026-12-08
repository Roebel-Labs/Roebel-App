// Source links for Stadtstack data. Stadtstack's condition: every place that shows
// their data shows the source links their answers include. Tools turn these into a
// `sources` chat part so the app renders them instead of the model copying URLs.
import type { ChatPart } from "../chat/types";

export type StadtstackSource = { title: string; url: string };

// Keep in sync with SOURCE_LABELS in apps/expo/supabase/functions/town-data/index.ts
// (Deno edge function, cannot import from the web app).
const SOURCE_LABELS: Record<string, string> = {
  "destatis-gv": "Destatis, Gemeindeverzeichnis",
  mastr: "Bundesnetzagentur, Marktstammdatenregister",
  "bbsr-inkar-2025": "BBSR, INKAR 2025",
  "bnetza-mobile-2026-06": "Bundesnetzagentur, Mobilfunk-Monitoring",
  "destatis-zensus-2022-housing": "Destatis, Zensus 2022",
  "destatis-zensus-2022-households": "Destatis, Zensus 2022",
};

export function sourceLabel(id: string | null | undefined): string {
  if (!id) return "Quelle";
  if (SOURCE_LABELS[id]) return SOURCE_LABELS[id];
  if (id.startsWith("destatis-zensus")) return "Destatis, Zensus 2022";
  if (id.startsWith("bbsr-inkar")) return "BBSR, INKAR";
  return id;
}

const MAX_SOURCES = 8;
const MAX_TITLE = 90;

function httpUrl(v: unknown): string | null {
  return typeof v === "string" && /^https?:\/\//i.test(v.trim()) ? v.trim() : null;
}

function clip(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > MAX_TITLE ? `${t.slice(0, MAX_TITLE - 1)}…` : t;
}

/**
 * Walks a Stadtstack response for source links: `{ source_id, source_url }` (indicators,
 * registers) and `{ title, url }` (council papers, evidence). Dedupe by url, max 8.
 */
export function extractSources(data: unknown): StadtstackSource[] {
  const out = new Map<string, string>();
  const visit = (v: unknown, depth: number): void => {
    if (out.size >= MAX_SOURCES || depth > 8 || v === null || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const item of v) visit(item, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const sourceUrl = httpUrl(o.source_url);
    if (sourceUrl && !out.has(sourceUrl)) {
      out.set(sourceUrl, sourceLabel(typeof o.source_id === "string" ? o.source_id : typeof o.source === "string" ? o.source : null));
    }
    const url = httpUrl(o.url);
    if (url && !out.has(url) && out.size < MAX_SOURCES) {
      const title = typeof o.title === "string" && o.title.trim() ? o.title : typeof o.label === "string" ? o.label : "Quelle";
      out.set(url, clip(title));
    }
    for (const [k, child] of Object.entries(o)) {
      if (k === "source_url" || k === "url") continue;
      visit(child, depth + 1);
    }
  };
  visit(data, 0);
  return [...out].slice(0, MAX_SOURCES).map(([url, title]) => ({ title, url }));
}

export function stadtstackSourcesPart(sources: StadtstackSource[]): ChatPart | null {
  if (!sources.length) return null;
  return { type: "sources", items: sources.map((s) => ({ title: s.title, url: s.url })) };
}
