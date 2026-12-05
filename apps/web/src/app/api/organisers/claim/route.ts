import { NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifySignedRequest, failResponse, jsonOk, jsonFail } from "@/lib/signed-request/verify";
import { ORGANISER_SCOPE, type OrganiserAction } from "@/lib/signed-request/message";
import { sharedLimiters } from "@/lib/rate-limit/server";
import { MINUTE_MS, takeAll } from "@/lib/rate-limit";
import { maskEmail } from "@/lib/organisers/core";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const CLAIM_TTL_MS = 72 * 3600 * 1000;
const limiters = sharedLimiters([{ name: "organiser-claim-wallet", limit: 5, windowMs: 60 * MINUTE_MS }]);

// POST signed { action: claim_info | claim_start, payload: { account_id } }
// claim_info  → { claimable, masked_email } (whether a published address exists)
// claim_start → emails a confirmation link to the address the organiser publishes on its own site.
// Spec: docs/superpowers/specs/2026-12-05-organiser-profiles-claim-design.md
export async function POST(request: NextRequest) {
  const v = await verifySignedRequest<OrganiserAction>(await request.json().catch(() => null), {
    headers: request.headers,
    scope: ORGANISER_SCOPE,
    actions: ["claim_info", "claim_start"],
  });
  if (!v.ok) return failResponse(v);
  const accountId = String(v.payload.account_id ?? "");
  if (!UUID_RE.test(accountId)) return jsonFail(400, "BAD_REQUEST", "Ungültiges Profil");

  const admin = createAdminClient();
  const { data: acc } = await admin
    .from("accounts")
    .select("id, name, claim_status")
    .eq("id", accountId)
    .maybeSingle();
  if (!acc || acc.claim_status !== "unclaimed") return jsonFail(409, "NOT_CLAIMABLE", "Dieses Profil wurde schon übernommen.");
  const { data: contact } = await admin
    .from("account_claim_contacts")
    .select("email")
    .eq("account_id", accountId)
    .maybeSingle();

  if (v.action === "claim_info") {
    return jsonOk({ claimable: !!contact?.email, masked_email: contact?.email ? maskEmail(contact.email) : null });
  }

  if (!contact?.email) return jsonFail(409, "NO_CONTACT", "Für dieses Profil kennen wir keine veröffentlichte E-Mail-Adresse.");
  if (!(await takeAll(limiters, v.wallet))) return jsonFail(429, "RATE_LIMITED", "Zu viele Anfragen. Bitte später erneut.");
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return jsonFail(503, "MAIL_OFF", "E-Mail-Versand ist gerade nicht verfügbar.");

  // One open claim per profile: an older pending one expires.
  await admin.from("account_claims").update({ status: "expired" }).eq("account_id", accountId).eq("status", "pending");
  const token = randomBytes(24).toString("base64url");
  const { error } = await admin.from("account_claims").insert({
    account_id: accountId,
    claimant_wallet: v.wallet.toLowerCase(),
    email: contact.email,
    token_hash: createHash("sha256").update(token).digest("hex"),
    status: "pending",
    expires_at: new Date(Date.now() + CLAIM_TTL_MS).toISOString(),
  });
  if (error) return jsonFail(500, "DB_ERROR", "Anfrage konnte nicht gespeichert werden.");

  const link = `https://www.roebel.app/claim/${token}`;
  const { error: mailError } = await new Resend(apiKey).emails.send({
    from: "Ortis <konto@roebel.app>",
    replyTo: "support@roebel.app",
    to: contact.email,
    subject: `Profil „${acc.name}“ in der Ortis-App übernehmen`,
    text: [
      "Hallo,",
      "",
      `jemand möchte das Profil „${acc.name}“ in der Ortis-App übernehmen. Wir haben das Profil automatisch aus öffentlich angekündigten Veranstaltungen erstellt; bisher kümmert sich ein KI-Assistent darum.`,
      "",
      "Wenn Sie das waren (oder jemand aus Ihrem Team), bestätigen Sie hier:",
      link,
      "",
      "Danach verwalten Sie das Profil selbst: eigene Veranstaltungen, Nachrichten von Interessierten und später auch Ticketverkauf.",
      "",
      "Der Link gilt 72 Stunden. Waren Sie das nicht? Dann ignorieren Sie diese E-Mail einfach; es passiert nichts.",
      "",
      "Wir haben diese Adresse von Ihrer eigenen Website, weil sie dort als Kontakt veröffentlicht ist.",
      "",
      "Ihr Ortis-Team",
    ].join("\n"),
  });
  if (mailError) return jsonFail(502, "MAIL_FAILED", "Die E-Mail konnte nicht gesendet werden.");
  return jsonOk({ sent: true, masked_email: maskEmail(contact.email) });
}
