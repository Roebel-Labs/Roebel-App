// Stadtstack partner API client (server only). Spec:
// docs/superpowers/specs/2026-12-08-place-agents-stadtstack-design.md §3.4
//
// Rules from Stadtstack: the key (STADTSTACK_API_KEY) never leaves the server, and the
// key allows 30 requests/minute in total. Every call goes cache → shared token bucket
// (Postgres, also used by the town-data edge function) → MCP endpoint. Failures never
// throw: the caller gets a reason and turns it into a German sentence for the model.
import { createHash } from "node:crypto";
import type { Db } from "../roebel-data/tenant";
import { extractSources, type StadtstackSource } from "./sources";

export const STADTSTACK_MCP = "https://mcp.stadtstack.eu/mcp";
export const MAX_CALLS_PER_TURN = 4;
export const TTL = { profile: 7 * 86_400_000, council: 6 * 3_600_000, departures: 600_000 } as const;
const DEFAULT_TIMEOUT_MS = 10_000;

export type StadtstackResult =
  | { ok: true; data: unknown; preamble: string; sources: StadtstackSource[]; stale: boolean; fetchedAt: string }
  | { ok: false; reason: "busy" | "unavailable" | "turn_limit" };

export interface CacheRow {
  tool: string;
  argsHash: string;
  ags: string | null;
  response: { data: unknown; preamble: string };
  fetchedAt: string;
}

/** Storage the client needs; `supabaseStore` is the production implementation. */
export interface StadtstackStore {
  getCache(tool: string, argsHash: string): Promise<CacheRow | null>;
  putCache(row: CacheRow): Promise<void>;
  /** One token from the chat bucket; false = quota exhausted. */
  takeToken(): Promise<boolean>;
}

export interface StadtstackDeps {
  fetch: typeof fetch;
  store: StadtstackStore | null;
  apiKey: string | undefined;
  now?: () => Date;
}

const MISSING_CODES = new Set(["42P01", "42883", "PGRST202", "PGRST205"]);
let loggedMissing = false;

function isMissing(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && MISSING_CODES.has(code);
}

function logStoreError(op: string, err: unknown): void {
  if (isMissing(err)) {
    if (!loggedMissing) console.warn("[stadtstack] cache/quota tables missing; running without cache and quota");
    loggedMissing = true;
    return;
  }
  console.error(`[stadtstack] ${op} failed`, (err as Error)?.message ?? err);
}

function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

export function argsHash(args: Record<string, unknown>): string {
  return createHash("sha256").update(stableJson(args)).digest("hex");
}

/** Tool text = German preamble, then JSON. Throws when there is no JSON object. */
export function parseToolText(text: string): unknown {
  const i = text.indexOf("{");
  if (i < 0) throw new Error("no JSON in tool text");
  return JSON.parse(text.slice(i));
}

function preambleOf(text: string): string {
  const i = text.indexOf("{");
  return (i < 0 ? text : text.slice(0, i)).trim();
}

/** JSON-RPC response body may be plain JSON or SSE (`data: {...}` lines). */
function rpcMessage(body: string): Record<string, unknown> {
  const trimmed = body.trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  for (const line of trimmed.split("\n")) {
    const l = line.trim();
    if (l.startsWith("data:")) {
      const payload = l.slice(5).trim();
      if (payload.startsWith("{")) return JSON.parse(payload);
    }
  }
  throw new Error("no JSON-RPC message in response");
}

let rpcId = 0;

async function fetchTool(
  tool: string, args: Record<string, unknown>, deps: StadtstackDeps, timeoutMs: number,
): Promise<{ data: unknown; preamble: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await deps.fetch(STADTSTACK_MCP, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${deps.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: tool, arguments: args } }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const msg = rpcMessage(await res.text());
    if (msg.error) throw new Error("JSON-RPC error");
    const result = msg.result as { content?: { type?: string; text?: string }[]; isError?: boolean } | undefined;
    if (!result || result.isError) throw new Error("tool error");
    const text = (result.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    return { data: parseToolText(text), preamble: preambleOf(text) };
  } finally {
    clearTimeout(timer);
  }
}

function hit(row: CacheRow, stale: boolean): StadtstackResult {
  return {
    ok: true, data: row.response.data, preamble: row.response.preamble,
    sources: extractSources(row.response.data), stale, fetchedAt: row.fetchedAt,
  };
}

/** Production store over the service-role client (Task 1 tables + RPC). */
export function supabaseStore(db: Db): StadtstackStore {
  return {
    async getCache(tool, hash) {
      const { data, error } = await db.from("stadtstack_cache")
        .select("tool, args_hash, ags, response, fetched_at").eq("tool", tool).eq("args_hash", hash).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return { tool: data.tool, argsHash: data.args_hash, ags: data.ags, response: data.response, fetchedAt: data.fetched_at };
    },
    async putCache(row) {
      const { error } = await db.from("stadtstack_cache").upsert({
        tool: row.tool, args_hash: row.argsHash, ags: row.ags, response: row.response, fetched_at: row.fetchedAt,
      });
      if (error) throw error;
    },
    async takeToken() {
      const { data, error } = await db.rpc("stadtstack_take_tokens", { p_bucket: "chat", p_n: 1 });
      if (error) throw error;
      return data === true;
    },
  };
}

async function defaultDeps(): Promise<StadtstackDeps> {
  let store: StadtstackStore | null = null;
  try {
    const { createAdminClient } = await import("../supabase/admin");
    store = supabaseStore(createAdminClient());
  } catch (err) {
    console.error("[stadtstack] admin client unavailable", (err as Error)?.message ?? err);
  }
  return { fetch: globalThis.fetch.bind(globalThis), store, apiKey: process.env.STADTSTACK_API_KEY };
}

/**
 * One Stadtstack tool call: fresh cache → turn cap → token → fetch (10 s) → cache.
 * Quota or fetch failure serves a stale cache row when there is one.
 */
export async function callStadtstack(
  tool: string,
  args: Record<string, unknown>,
  opts: { ttlMs: number; turn?: { calls: number }; timeoutMs?: number },
  depsIn?: StadtstackDeps,
): Promise<StadtstackResult> {
  // Reserve the turn slot before any await: a model step runs its tool calls in parallel,
  // so a check after an await would let every parallel call pass at calls = 0.
  const turn = opts.turn;
  if (turn) {
    if (turn.calls >= MAX_CALLS_PER_TURN) return { ok: false, reason: "turn_limit" };
    turn.calls += 1;
  }
  const release = () => { if (turn) turn.calls -= 1; };

  const deps = depsIn ?? (await defaultDeps());
  const now = deps.now ?? (() => new Date());
  const hash = argsHash(args);
  const store = deps.store;

  let cached: CacheRow | null = null;
  if (store) {
    try { cached = await store.getCache(tool, hash); } catch (err) { logStoreError("cache read", err); }
  }
  if (cached && now().getTime() - new Date(cached.fetchedAt).getTime() < opts.ttlMs) {
    release(); // cache hits do not count against the turn
    return hit(cached, false);
  }

  if (!deps.apiKey) {
    console.error("[stadtstack] STADTSTACK_API_KEY not set");
    return cached ? hit(cached, true) : { ok: false, reason: "unavailable" };
  }

  if (store) {
    let allowed = true;
    try { allowed = await store.takeToken(); } catch (err) { logStoreError("quota", err); }
    if (!allowed) return cached ? hit(cached, true) : { ok: false, reason: "busy" };
  }

  let fresh: { data: unknown; preamble: string };
  try {
    fresh = await fetchTool(tool, args, deps, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  } catch (err) {
    const msg = String((err as Error)?.message ?? err).split(deps.apiKey).join("***");
    console.error(`[stadtstack] ${tool} failed: ${msg}`);
    return cached ? hit(cached, true) : { ok: false, reason: "unavailable" };
  }

  const row: CacheRow = {
    tool, argsHash: hash, ags: typeof args.ags === "string" ? args.ags : null,
    response: fresh, fetchedAt: now().toISOString(),
  };
  if (store) {
    try { await store.putCache(row); } catch (err) { logStoreError("cache write", err); }
  }
  return hit(row, false);
}
