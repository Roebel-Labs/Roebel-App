import { NextResponse } from "next/server";
import { passkeyEmailEnabled, passkeyEmailStore, passkeyMailer } from "@/lib/passkey/email-runtime";
import { createGnosisRecoveryLogReader, runRecoveryAlerts } from "@/lib/passkey/recovery-alerts";
import { createSupabaseAlertPush } from "@/lib/passkey/alert-push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * PREVIEW-ONLY recovery alert sender (Vercel-cron style, CRON_SECRET bearer like the other crons).
 * Scans the Candide SocialRecoveryModule for RecoveryExecuted since the stored cursor and alerts
 * each recovered wallet: email to its verified warning address (PASSKEY_EMAIL_ENABLED=1) and push
 * to its registered devices (PASSKEY_PUSH_ALERTS_ENABLED=1). Idempotent per (wallet, recovery
 * nonce, channel).
 *
 * Every 10 minutes the Hetzner timer (`scripts/hetzner/web-cron/`) sends GET.
 * Not in vercel.json: Hobby rejects a schedule that runs more than once a day.
 * It stays a no-op (503) until one of the two channel flags and
 * PASSKEY_EMAIL_STORE=supabase are set (the cursor and the sent-alert claims
 * must survive between runs; the in-memory store is refused).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const emailOn = passkeyEmailEnabled();
  const pushOn = process.env.PASSKEY_PUSH_ALERTS_ENABLED === "1";
  if (!emailOn && !pushOn) return NextResponse.json({ error: "disabled" }, { status: 503 });
  if (process.env.PASSKEY_EMAIL_STORE !== "supabase") {
    return NextResponse.json({ error: "store_not_persistent" }, { status: 503 });
  }
  try {
    const result = await runRecoveryAlerts({
      reader: createGnosisRecoveryLogReader(),
      store: passkeyEmailStore(),
      mailer: emailOn ? passkeyMailer() : undefined,
      push: pushOn ? createSupabaseAlertPush(createAdminClient()) : undefined,
      nowSec: () => Math.floor(Date.now() / 1000),
    });
    return NextResponse.json({ ok: result.failed === 0, ...result }, { status: result.failed === 0 ? 200 : 502 });
  } catch (e) {
    console.error("[passkey-recovery-alerts] run failed:", e instanceof Error ? e.name : typeof e);
    return NextResponse.json({ error: "run_failed" }, { status: 503 });
  }
}
