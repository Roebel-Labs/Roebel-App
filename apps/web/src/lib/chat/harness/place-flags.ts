// app_settings gates for the place agents (spec §5). Same semantics as
// lib/tickets/flags.ts: missing key or read error = OFF, 'true' = everyone,
// any other value = comma-separated wallet allowlist (compared lowercase).
import type { Db } from "../../roebel-data/tenant";

export type PlaceFlagKey = "place_agents_enabled" | "place_agents_council_enabled";

// Read on every chat turn, so values are memoised per client for a minute.
const MEMO_MS = 60_000;
const memo = new WeakMap<object, Map<PlaceFlagKey, { at: number; value: string }>>();

async function readFlag(admin: Db, key: PlaceFlagKey): Promise<string | null> {
  const byKey = memo.get(admin) ?? new Map();
  const hit = byKey.get(key);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.value;
  const { data, error } = await admin.from("app_settings").select("value").eq("key", key).maybeSingle();
  if (error) {
    console.error(`[harness/place-flags] app_settings ${key} read failed`, error.message);
    return null;
  }
  const value = typeof data?.value === "string" ? data.value.trim() : "";
  byKey.set(key, { at: Date.now(), value });
  memo.set(admin, byKey);
  return value;
}

export async function isPlaceAgentsEnabled(admin: Db, key: PlaceFlagKey, wallet: string): Promise<boolean> {
  try {
    const value = await readFlag(admin, key);
    if (!value) return false;
    if (value === "true") return true;
    const me = wallet.toLowerCase();
    return value.split(",").some((w: string) => w.trim().toLowerCase() === me);
  } catch (err) {
    console.error(`[harness/place-flags] app_settings ${key} read threw`, err);
    return false;
  }
}
