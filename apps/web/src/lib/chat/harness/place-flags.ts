// app_settings gates for the place agents (spec §5). Same semantics as
// lib/tickets/flags.ts: missing key or read error = OFF, 'true' = everyone,
// any other value = comma-separated wallet allowlist (compared lowercase).
import type { Db } from "../../roebel-data/tenant";

export type PlaceFlagKey = "place_agents_enabled" | "place_agents_council_enabled";

export async function isPlaceAgentsEnabled(admin: Db, key: PlaceFlagKey, wallet: string): Promise<boolean> {
  try {
    const { data, error } = await admin.from("app_settings").select("value").eq("key", key).maybeSingle();
    if (error) {
      console.error(`[harness/place-flags] app_settings ${key} read failed`, error.message);
      return false;
    }
    const value = typeof data?.value === "string" ? data.value.trim() : "";
    if (!value) return false;
    if (value === "true") return true;
    const me = wallet.toLowerCase();
    return value.split(",").some((w: string) => w.trim().toLowerCase() === me);
  } catch (err) {
    console.error(`[harness/place-flags] app_settings ${key} read threw`, err);
    return false;
  }
}
