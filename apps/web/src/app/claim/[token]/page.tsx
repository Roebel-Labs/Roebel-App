import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Confirmation link from the claim email (api/organisers/claim). Opening it as the organiser makes the
// claimant wallet the owner of the auto-created profile and ends the AI agent's care.
async function confirm(token: string): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { ok: false, message: "Dieser Link ist ungültig." };
  const admin = createAdminClient();
  const hash = createHash("sha256").update(token).digest("hex");
  const { data: claim } = await admin
    .from("account_claims")
    .select("id, account_id, claimant_wallet, status, expires_at")
    .eq("token_hash", hash)
    .maybeSingle();
  if (!claim) return { ok: false, message: "Dieser Link ist ungültig." };
  const { data: acc } = await admin.from("accounts").select("name, claim_status").eq("id", claim.account_id).maybeSingle();
  if (claim.status === "confirmed") return { ok: true, name: acc?.name ?? "Ihr Profil" };
  if (claim.status !== "pending" || new Date(claim.expires_at).getTime() < Date.now()) {
    return { ok: false, message: "Dieser Link ist abgelaufen. Bitte fordern Sie in der App einen neuen an." };
  }
  if (!acc || acc.claim_status !== "unclaimed") return { ok: false, message: "Dieses Profil wurde schon übernommen." };

  // Status flip first (guarded), then the owner row; roll back if the owner cannot be added.
  const { data: flipped } = await admin
    .from("accounts")
    .update({ claim_status: "claimed", updated_at: new Date().toISOString() })
    .eq("id", claim.account_id)
    .eq("claim_status", "unclaimed")
    .select("id");
  if (!flipped?.length) return { ok: false, message: "Dieses Profil wurde schon übernommen." };
  const { error } = await admin
    .from("account_owners")
    .upsert({ account_id: claim.account_id, wallet_address: claim.claimant_wallet, role: "owner" });
  if (error) {
    await admin.from("accounts").update({ claim_status: "unclaimed" }).eq("id", claim.account_id);
    return { ok: false, message: "Das hat leider nicht geklappt. Bitte versuchen Sie es später erneut." };
  }
  await admin.from("account_claims").update({ status: "confirmed", confirmed_at: new Date().toISOString() }).eq("id", claim.id);
  return { ok: true, name: acc.name };
}

export default async function ClaimPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await confirm(token);
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center gap-4 px-6 py-16 text-stone-800">
      {result.ok ? (
        <>
          <h1 className="text-2xl font-semibold">Geschafft: „{result.name}“ gehört jetzt Ihnen.</h1>
          <p className="text-stone-600">
            Öffnen Sie die Ortis-App. Unter Ihrem Konto finden Sie das Profil jetzt zum Bearbeiten: Veranstaltungen,
            Nachrichten und Einstellungen. Der KI-Assistent hat seine Aufgabe übergeben.
          </p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">Profil übernehmen</h1>
          <p className="text-stone-600">{result.message}</p>
        </>
      )}
    </main>
  );
}
