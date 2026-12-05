// Ortis organiser profiles: auto-created from crawled events, run by an AI agent (Stine, Klaas, …) until the
// real organiser claims them via a link sent to the email published on their own website.
// Server: apps/web/src/app/api/organisers/{claim,agent-reply}. Spec:
// docs/superpowers/specs/2026-12-05-organiser-profiles-claim-design.md
import { supabase } from '@/lib/supabase';
import { getApiBaseUrl, ORGANISER_SCOPE, postSigned, type ApiResult, type SigningAccount } from '@/lib/signed-request';

const NAMES: Record<string, string> = {
  stine: 'Stine', klaas: 'Klaas', ida: 'Ida', otto: 'Otto', fritz: 'Fritz', mari: 'Mari', einar: 'Einar', lilo: 'Lilo', olli: 'Olli',
};
/** Characters spoken of with "sie" (for "kümmert sich" copy); the rest are "er". */
const FEMININE = new Set(['stine', 'ida', 'mari', 'lilo']);

export function agentOf(character: string | null | undefined) {
  const id = character && NAMES[character] ? character : 'stine';
  return {
    id,
    name: NAMES[id],
    feminine: FEMININE.has(id),
    imageUrl: `https://www.roebel.app/agents/${id}/card.png`,
  };
}

export const isUnclaimed = (account: { claim_status?: string | null } | null | undefined) =>
  account?.claim_status === 'unclaimed';

export function claimInfo(account: SigningAccount, accountId: string) {
  return postSigned<{ claimable: boolean; masked_email: string | null }>(
    '/api/organisers/claim', account, 'claim_info', { account_id: accountId }, ORGANISER_SCOPE,
  );
}

export function claimStart(account: SigningAccount, accountId: string): Promise<ApiResult<{ sent: boolean; masked_email: string }>> {
  return postSigned('/api/organisers/claim', account, 'claim_start', { account_id: accountId }, ORGANISER_SCOPE);
}

/** Ask the profile's agent to answer the newest message in a DM thread. Fire-and-forget. */
export function requestAgentReply(conversationId: string, accountId: string): void {
  fetch(`${getApiBaseUrl()}/api/organisers/agent-reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversation_id: conversationId, account_id: accountId }),
  }).catch((e) => console.warn('[organiser] agent reply request failed', e));
}

/** Number of questions the agent kept for the organiser (claim hook). */
export async function waitingQuestions(accountId: string): Promise<number> {
  const { data } = await supabase.rpc('account_waiting_questions' as any, { p_account_id: accountId } as any);
  return typeof data === 'number' ? data : 0;
}

/** Banner collage for profiles without a cover: the profile's own event images. */
export async function eventImagesOf(accountId: string): Promise<string[]> {
  const { data } = await supabase
    .from('events')
    .select('image_url')
    .eq('account_id', accountId)
    .not('image_url', 'is', null)
    .order('date', { ascending: false })
    .limit(6);
  return ((data ?? []) as Array<{ image_url: string | null }>).map((r) => r.image_url).filter((u): u is string => !!u);
}
