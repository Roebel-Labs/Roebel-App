// Typed wrappers for the /api/chat/* endpoints (spec §3.5). Every call carries the chat session
// Bearer token; a 401 clears it, re-signs once and retries. JSON calls time out after 20 s because
// React Native's fetch never does on its own; the SSE send has no timeout (caller aborts).
import { getApiBaseUrl, type SigningAccount } from '@/lib/signed-request';
import { getPlacePrefsSnapshot } from '@/lib/place-prefs';
import { clearChatSession, ensureChatSession, ChatSessionError } from './session';
import { consumeSSEResponse, postSSE, type ChatStreamEvent } from './stream';
import type { BotAvatarSpec, CalendarContextEvent, ChatBot, ChatMessage, ChatThread } from './types';
import { inspirationQuery, type InspirationFeed } from './inspiration';
import type { TaskSnapshot } from './reducer';
import { normalizeAgentView, type AgentView } from './agents';
import { normalizeLibrary, type Library } from './library';
import {
  normalizeBriefing,
  normalizeStatus,
  suggestionSections,
  type Briefing,
  type PersonaStatus,
  type StartSuggestionResult,
  type SuggestionSection,
  type SuggestionsResponse,
} from './persona';

const JSON_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 90_000;

export type ChatTier = 'free' | 'plus' | 'ultra';

export interface ChatBootstrap {
  presets: ChatBot[];
  bots: ChatBot[];
  threads: ChatThread[];
  tier: ChatTier;
  quota: { used: number; limit: number };
}

export interface CreateBotInput {
  name: string;
  description?: string;
  instructions?: string;
  avatar: BotAvatarSpec;
}
export type UpdateBotInput = Partial<CreateBotInput>;

export interface SendMessageBody {
  text: string;
  imageUrls?: string[];
  replyToId?: string;
  mentionBotIds?: string[];
  optionAnswer?: { messageId: string; key: string };
  /** Upcoming device-calendar events for calendar bots; omitted without read access. */
  calendarContext?: CalendarContextEvent[];
  /** Optional part types this build renders; the server falls back to text for the rest. */
  partTypes?: string[];
  /** Account the app is switched to (personal or org) — agents publish in its name. */
  activeAccountId?: string;
  /** Heimatort AGS: the server answers as that place's assistant (behind place_agents_enabled). */
  placeAgs?: string;
}

export interface ChatFile {
  id: string;
  name: string;
  ext: string;
  size: number;
  content: string;
}

export interface UploadedImage {
  url: string;
  width: number;
  height: number;
}

export interface RoutineSchedule {
  kind: 'weekly' | 'daily';
  weekday?: number;
  hour: number;
  minute: number;
  tz: string;
}
export interface ChatRoutine {
  id: string;
  threadId: string;
  botId: string;
  title: string;
  schedule: RoutineSchedule;
  prompt: string;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
}

export class ChatApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 0) {
    super(message);
    this.name = 'ChatApiError';
    this.code = code;
    this.status = status;
  }
}

function toApiError(err: unknown): ChatApiError {
  if (err instanceof ChatApiError) return err;
  if (err instanceof ChatSessionError) return new ChatApiError(err.code, err.message, 401);
  if (err instanceof Error && err.name === 'AbortError') {
    return new ChatApiError('timeout', 'Der Server antwortet gerade nicht. Bitte versuche es erneut.');
  }
  return new ChatApiError('network', 'Keine Verbindung. Bitte prüfe dein Internet.');
}

async function errorFromResponse(res: { status: number; json: () => Promise<unknown> }): Promise<ChatApiError> {
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (body?.error?.message) return new ChatApiError(body.error.code ?? `http_${res.status}`, body.error.message, res.status);
  // Platform errors (Vercel 413 body limit, 502/504 timeouts) come as plain text, not our JSON shape.
  const fallback =
    res.status === 413
      ? 'Die Datei ist zu groß zum Hochladen.'
      : res.status === 504 || res.status === 502
        ? 'Der Server hat zu lange gebraucht. Bitte versuche es erneut.'
        : `Es ist ein Fehler aufgetreten (${res.status}).`;
  return new ChatApiError(body?.error?.code ?? `http_${res.status}`, fallback, res.status);
}

/** Runs `attempt(token)`; on 401 drops the stored session, re-signs once and retries. */
async function withAuth<R extends { status: number }>(
  account: SigningAccount,
  attempt: (token: string) => Promise<R>,
): Promise<R> {
  // background: API calls never raise a passkey prompt on their own (polls, focus refreshes);
  // only the explicit startSession signs (ChatContext).
  const token = await ensureChatSession(account, { background: true });
  const first = await attempt(token);
  if (first.status !== 401) return first;
  await clearChatSession(account.address);
  const fresh = await ensureChatSession(account, { force: true, background: true });
  return attempt(fresh);
}

async function request<T>(
  account: SigningAccount,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  opts?: { json?: unknown; form?: () => FormData; timeoutMs?: number },
): Promise<T> {
  try {
    const res = await withAuth(account, async (token) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? JSON_TIMEOUT_MS);
      try {
        const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
        let body: string | FormData | undefined;
        if (opts?.form) body = opts.form();
        else if (opts?.json !== undefined) {
          headers['Content-Type'] = 'application/json';
          body = JSON.stringify(opts.json);
        }
        const r = await fetch(`${getApiBaseUrl()}${path}`, { method, headers, body, signal: controller.signal });
        // Read the body inside the timeout window: a stalled body is a hang too.
        const text = await r.text();
        return { status: r.status, ok: r.ok, text };
      } finally {
        clearTimeout(timer);
      }
    });
    let parsed: unknown = null;
    try {
      parsed = res.text ? JSON.parse(res.text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) throw await errorFromResponse({ status: res.status, json: async () => parsed });
    return parsed as T;
  } catch (err) {
    throw toApiError(err);
  }
}

const enc = encodeURIComponent;

export function fetchBootstrap(account: SigningAccount): Promise<ChatBootstrap> {
  return request<ChatBootstrap>(account, 'GET', '/api/chat/bootstrap');
}

export async function createBot(account: SigningAccount, input: CreateBotInput): Promise<ChatBot> {
  return (await request<{ bot: ChatBot }>(account, 'POST', '/api/chat/bots', { json: input })).bot;
}

export async function updateBot(account: SigningAccount, id: string, patch: UpdateBotInput): Promise<ChatBot> {
  return (await request<{ bot: ChatBot }>(account, 'PATCH', `/api/chat/bots/${enc(id)}`, { json: patch })).bot;
}

export function createThread(
  account: SigningAccount,
  botIds: string[],
): Promise<{ thread: ChatThread; messages: ChatMessage[] }> {
  return request(account, 'POST', '/api/chat/threads', { json: { botIds } });
}

export function fetchMessages(
  account: SigningAccount,
  threadId: string,
  opts?: { before?: string; limit?: number },
): Promise<{ messages: ChatMessage[]; hasMore: boolean; thread?: ChatThread }> {
  const q: string[] = [`limit=${opts?.limit ?? 50}`];
  if (opts?.before) q.push(`before=${enc(opts.before)}`);
  return request(account, 'GET', `/api/chat/threads/${enc(threadId)}/messages?${q.join('&')}`);
}

export function markThreadRead(account: SigningAccount, threadId: string): Promise<{ ok: boolean; lastReadAt?: string }> {
  return request(account, 'POST', `/api/chat/threads/${enc(threadId)}/read`);
}

export async function reactToMessage(
  account: SigningAccount,
  messageId: string,
  emoji: string,
): Promise<Record<string, number>> {
  const res = await request<{ reactions: Record<string, number> }>(
    account,
    'POST',
    `/api/chat/messages/${enc(messageId)}/reactions`,
    { json: { emoji } },
  );
  return res.reactions;
}

export async function dismissOptions(account: SigningAccount, messageId: string): Promise<ChatMessage> {
  const res = await request<{ message: ChatMessage }>(
    account,
    'POST',
    `/api/chat/messages/${enc(messageId)}/dismiss-options`,
  );
  return res.message;
}

/** Sets the status of one part (calendar_event: proposed|added|dismissed · integration: pending|connected). */
export async function setMessagePartStatus(
  account: SigningAccount,
  messageId: string,
  index: number,
  status: string,
): Promise<ChatMessage> {
  const res = await request<{ message: ChatMessage }>(
    account,
    'PATCH',
    `/api/chat/messages/${enc(messageId)}/parts/${index}`,
    { json: { status } },
  );
  return res.message;
}

export async function fetchFile(account: SigningAccount, fileId: string): Promise<ChatFile> {
  return (await request<{ file: ChatFile }>(account, 'GET', `/api/chat/files/${enc(fileId)}`)).file;
}

function fileNameFromUri(uri: string, fallback: string): string {
  const last = uri.split('?')[0].split('/').pop();
  return last && last.includes('.') ? last : fallback;
}

function imageMimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

/** Multipart upload of a local image (≤ 10 MB server-side). Returns the stored, signed URL. */
export function uploadImage(account: SigningAccount, uri: string, mimeType?: string): Promise<UploadedImage> {
  const name = fileNameFromUri(uri, 'bild.jpg');
  const type = mimeType ?? imageMimeFromName(name);
  return request<UploadedImage>(account, 'POST', '/api/chat/uploads', {
    timeoutMs: UPLOAD_TIMEOUT_MS,
    form: () => {
      const form = new FormData();
      form.append('file', { uri, name, type } as unknown as Blob);
      return form;
    },
  });
}

/** Multipart upload of a local m4a recording; returns the transcript. */
export async function transcribeAudio(account: SigningAccount, uri: string): Promise<string> {
  const name = fileNameFromUri(uri, 'aufnahme.m4a');
  const res = await request<{ text: string }>(account, 'POST', '/api/chat/transcribe', {
    timeoutMs: UPLOAD_TIMEOUT_MS,
    form: () => {
      const form = new FormData();
      form.append('audio', { uri, name, type: 'audio/m4a' } as unknown as Blob);
      return form;
    },
  });
  return res.text ?? '';
}

export async function fetchRoutines(account: SigningAccount, threadId?: string): Promise<ChatRoutine[]> {
  const q = threadId ? `?threadId=${enc(threadId)}` : '';
  const res = await request<{ routines?: ChatRoutine[] }>(account, 'GET', `/api/chat/routines${q}`);
  return res.routines ?? [];
}

export type UpdateRoutineInput = Partial<Pick<ChatRoutine, 'enabled' | 'title' | 'prompt' | 'schedule'>>;

export async function updateRoutine(account: SigningAccount, id: string, patch: UpdateRoutineInput): Promise<ChatRoutine> {
  return (await request<{ routine: ChatRoutine }>(account, 'PATCH', `/api/chat/routines/${enc(id)}`, { json: patch })).routine;
}

export async function createRoutine(
  account: SigningAccount,
  input: Pick<ChatRoutine, 'threadId' | 'botId' | 'title' | 'schedule' | 'prompt'>,
): Promise<ChatRoutine> {
  return (await request<{ routine: ChatRoutine }>(account, 'POST', '/api/chat/routines', { json: input })).routine;
}

export function deleteRoutine(account: SigningAccount, id: string): Promise<{ ok: boolean }> {
  return request(account, 'DELETE', `/api/chat/routines/${enc(id)}`);
}

/**
 * Sends a message and streams the reply. Resolves when the stream ends. A stream that closes without
 * `done`/`error` is reported as a synthetic `error {code:'stream_closed'}` so the UI never hangs.
 * Aborting via `signal` resolves silently.
 */
export function sendThreadMessage(
  account: SigningAccount,
  threadId: string,
  body: SendMessageBody,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const homeAgs = getPlacePrefsSnapshot().homeAgs;
  const withPlace = !body.placeAgs && homeAgs && /^\d{8}$/.test(homeAgs) ? { ...body, placeAgs: homeAgs } : body;
  return streamPost(account, `/api/chat/threads/${enc(threadId)}/messages`, withPlace, onEvent, signal);
}

/** Shared SSE POST: same event types, same error mapping, same synthetic `stream_closed`. */
async function streamPost(
  account: SigningAccount,
  path: string,
  body: unknown,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const url = `${getApiBaseUrl()}${path}`;
  const payload = JSON.stringify(body ?? {});
  try {
    const res = await withAuth(account, (token) =>
      postSSE(url, { headers: { Authorization: `Bearer ${token}` }, body: payload, signal }),
    );
    if (!res.ok) {
      const err = await errorFromResponse(res);
      onEvent({ type: 'error', code: err.code, message: err.message });
      return;
    }
    const terminal = await consumeSSEResponse(res, onEvent);
    if (!terminal && !signal?.aborted) {
      onEvent({ type: 'error', code: 'stream_closed', message: 'Die Verbindung wurde unterbrochen.' });
    }
  } catch (err) {
    if (signal?.aborted) return;
    const apiErr = toApiError(err);
    onEvent({ type: 'error', code: apiErr.code, message: apiErr.message });
  }
}

// ─── Agent harness (spec 2026-09-26 §3.2) ────────────────────────────────────

/**
 * "Freigeben" on an approval card. Streams the continuation: the server executes the action,
 * updates the approval part and the bot finishes its turn with the result.
 */
export function approveAction(
  account: SigningAccount,
  actionId: string,
  body: { alwaysAllow?: boolean },
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamPost(account, `/api/chat/actions/${enc(actionId)}/approve`, body, onEvent, signal);
}

/** "Ablehnen": the bot acknowledges briefly (SSE). */
export function rejectAction(
  account: SigningAccount,
  actionId: string,
  body: { reason?: string },
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamPost(account, `/api/chat/actions/${enc(actionId)}/reject`, body, onEvent, signal);
}

/** Money actions: the device reports the signed transfer (or its failure) → SSE continuation. */
export function completeAction(
  account: SigningAccount,
  actionId: string,
  body: { txHash?: string; error?: string },
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return streamPost(account, `/api/chat/actions/${enc(actionId)}/complete`, body, onEvent, signal);
}

export interface ChatMemory {
  id: string;
  botId: string | null;
  fact: string;
  createdAt: string;
}

export async function fetchMemories(account: SigningAccount): Promise<ChatMemory[]> {
  const res = await request<{ memories?: ChatMemory[] }>(account, 'GET', '/api/chat/memory');
  return res?.memories ?? [];
}

export function deleteMemory(account: SigningAccount, id: string): Promise<{ ok: boolean }> {
  return request(account, 'DELETE', `/api/chat/memory/${enc(id)}`);
}

/** One gated tool the server may list next to the grants (label/risk for the switch row). */
export interface GrantableTool {
  tool: string;
  label: string;
  risk: 'public' | 'external';
}

export interface BotGrants {
  /** Always-allowed gated tools for this bot. */
  tools: string[];
  /** Grantable tools the server offers for this bot; absent → the app falls back to its own list. */
  available?: GrantableTool[];
}

export async function fetchBotGrants(account: SigningAccount, botId: string): Promise<BotGrants> {
  const res = await request<BotGrants | null>(account, 'GET', `/api/chat/bots/${enc(botId)}/grants`);
  return { tools: res?.tools ?? [], ...(res?.available ? { available: res.available } : {}) };
}

export async function putBotGrants(account: SigningAccount, botId: string, tools: string[]): Promise<string[]> {
  const res = await request<{ tools?: string[] } | null>(account, 'PUT', `/api/chat/bots/${enc(botId)}/grants`, {
    json: { tools },
  });
  return res?.tools ?? tools;
}

export type AgentActionStatus = 'pending' | 'approved' | 'rejected' | 'executed' | 'failed' | 'expired';

export interface AgentActionRecord {
  id: string;
  tool: string;
  risk: 'read' | 'private' | 'public' | 'money' | 'external';
  summary: string;
  status: AgentActionStatus;
  botId?: string | null;
  threadId?: string | null;
  error?: string | null;
  createdAt: string;
}

export async function fetchAgentActions(account: SigningAccount, limit = 50): Promise<AgentActionRecord[]> {
  const res = await request<{ actions?: AgentActionRecord[] }>(account, 'GET', `/api/chat/actions?limit=${limit}`);
  return res?.actions ?? [];
}

// ---- Connectors ("Verbindungen") ----------------------------------------------

export interface ChatConnector {
  id: string;
  kind: 'mcp' | 'google' | 'microsoft';
  name: string;
  url: string | null;
  status: 'active' | 'error' | 'disabled';
  toolCount: number;
  lastError: string | null;
}

export interface ChatConnectorList {
  connectors: ChatConnector[];
  /** False until the server has Google OAuth credentials ("Bald verfügbar"). */
  googleAvailable: boolean;
  /** False until the server has Microsoft OAuth credentials ("Bald verfügbar"). */
  microsoftAvailable: boolean;
}

export async function fetchConnectors(account: SigningAccount): Promise<ChatConnectorList> {
  const res = await request<Partial<ChatConnectorList> | null>(account, 'GET', '/api/chat/connectors');
  return {
    connectors: res?.connectors ?? [],
    googleAvailable: Boolean(res?.googleAvailable),
    microsoftAvailable: Boolean(res?.microsoftAvailable),
  };
}

export interface AddMcpConnectorInput {
  name: string;
  url: string;
  headers?: Record<string, string>;
}

export async function addMcpConnector(account: SigningAccount, input: AddMcpConnectorInput): Promise<ChatConnector> {
  // Connecting + listing tools can take a while on the server.
  const res = await request<{ connector: ChatConnector }>(account, 'POST', '/api/chat/connectors', {
    json: { kind: 'mcp', ...input },
    timeoutMs: 40_000,
  });
  return res.connector;
}

export function deleteConnector(account: SigningAccount, id: string): Promise<{ ok: boolean }> {
  return request(account, 'DELETE', `/api/chat/connectors?id=${enc(id)}`);
}

export async function refreshConnector(account: SigningAccount, id: string): Promise<ChatConnector> {
  const res = await request<{ connector: ChatConnector }>(account, 'POST', `/api/chat/connectors/${enc(id)}/refresh`, {
    timeoutMs: 40_000,
  });
  return res.connector;
}

/** Google consent URL; throws ChatApiError status 503 while Google is not set up on the server. */
export async function startGoogleConnect(account: SigningAccount, returnUrl: string): Promise<string> {
  const res = await request<{ url: string }>(account, 'GET', `/api/chat/connectors/google/start?return=${enc(returnUrl)}`);
  return res.url;
}

/** Microsoft sign-in URL; throws ChatApiError status 503 while Microsoft is not set up on the server. */
export async function startMicrosoftConnect(account: SigningAccount, returnUrl: string): Promise<string> {
  const res = await request<{ url: string }>(account, 'GET', `/api/chat/connectors/microsoft/start?return=${enc(returnUrl)}`);
  return res.url;
}

// ---- "Für dich" inspiration ----------------------------------------------------

export async function fetchInspiration(account: SigningAccount, audienceKey: string): Promise<InspirationFeed> {
  const res = await request<InspirationFeed | null>(account, 'GET', `/api/chat/inspiration${inspirationQuery(audienceKey)}`);
  return {
    audiences: res?.audiences ?? [],
    audienceKey: res?.audienceKey ?? 'me',
    tier: res?.tier ?? 'free',
    tasks: res?.tasks ?? [],
  };
}

export function dismissInspiration(account: SigningAccount, taskId: string): Promise<{ ok: boolean }> {
  return request(account, 'POST', '/api/chat/inspiration/dismiss', { json: { taskId } });
}

// ---- background tasks (agent harness wave 2) -------------------------------------

export async function fetchTask(account: SigningAccount, taskId: string): Promise<TaskSnapshot | null> {
  const res = await request<{ task?: TaskSnapshot } | null>(account, 'GET', `/api/chat/tasks/${enc(taskId)}`);
  return res?.task ?? null;
}

export async function cancelTask(account: SigningAccount, taskId: string): Promise<TaskSnapshot | null> {
  const res = await request<{ task?: TaskSnapshot } | null>(account, 'POST', `/api/chat/tasks/${enc(taskId)}/cancel`, {
    json: {},
  });
  return res?.task ?? null;
}

// ---- device pairing (Ortis Studio, spec 2026-11-12 §3.1) ---------------------------

export interface PairingLookup {
  code: string;
  deviceName: string;
  state: 'pending' | 'approved' | 'claimed' | 'expired';
}

/** Public lookup: which device asks to connect (shown before the user confirms). */
export async function lookupPairing(code: string): Promise<PairingLookup> {
  const res = await fetch(`${getApiBaseUrl()}/api/chat/pair/lookup?code=${enc(code)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw await errorFromResponse(res);
  return (await res.json()) as PairingLookup;
}

/** The signed-in user confirms the device with their chat session. */
export async function approvePairing(account: SigningAccount, code: string): Promise<{ ok: boolean; deviceName: string }> {
  return request(account, 'POST', '/api/chat/pair/approve', { json: { code } });
}

// ---- agent characters and multiple agents (STATE_OF_ORTIS_STUDIO §6a.3) --------------------------

function agentViewOrThrow(raw: Partial<AgentView> | null): AgentView {
  const view = normalizeAgentView(raw);
  if (!view) throw new ChatApiError('bad_response', 'Die Antwort des Servers war unvollständig.');
  return view;
}

/** The main assistant's profile plus the roster (`agents[]`). */
export async function fetchAgentView(account: SigningAccount): Promise<AgentView> {
  return agentViewOrThrow(await request<Partial<AgentView> | null>(account, 'GET', '/api/chat/agent'));
}

export interface AgentProfilePatch {
  /** null or an empty name restores the default name. */
  name?: string | null;
  personality?: string;
  customInstructions?: string;
  /** Makes this bot the main assistant; null goes back to the default assistant. */
  botId?: string | null;
}

/** Changes the main assistant (name, personality, own instructions) or switches which agent is the main one. */
export async function patchAgentProfile(account: SigningAccount, patch: AgentProfilePatch): Promise<AgentView> {
  return agentViewOrThrow(await request<Partial<AgentView> | null>(account, 'PATCH', '/api/chat/agent', { json: patch }));
}

export interface CreateAgentInput {
  character: string;
  name?: string;
  personality?: string;
  main?: boolean;
}

/** An own agent with an own picture (from uploadAgentPicture) instead of a character. */
export interface CreateOwnAgentInput {
  imageUrl: string;
  /** Required, ≤ 30. */
  name: string;
  /** What the agent is for, ≤ 120. */
  role?: string;
  /** How it should work, ≤ 4000. */
  instructions?: string;
  personality?: string;
  main?: boolean;
}

/** Uploaded agent picture (public URL, goes into imageUrl of create/patch). */
export interface UploadedAgentPicture {
  url: string;
  width: number;
  height: number;
}

/**
 * Uploads a local square JPEG as an agent picture (POST /api/chat/agent/avatar, JPEG/PNG/WebP ≤ 4 MB,
 * ≥ 96 px). Errors carry the server's German message.
 */
export async function uploadAgentPicture(account: SigningAccount, uri: string): Promise<UploadedAgentPicture> {
  const res = await request<Partial<UploadedAgentPicture> | null>(account, 'POST', '/api/chat/agent/avatar', {
    timeoutMs: UPLOAD_TIMEOUT_MS,
    form: () => {
      const form = new FormData();
      form.append('file', { uri, name: 'agent.jpg', type: 'image/jpeg' } as unknown as Blob);
      return form;
    },
  });
  if (!res || typeof res.url !== 'string' || !res.url) {
    throw new ChatApiError('bad_response', 'Das Bild konnte nicht hochgeladen werden. Bitte versuche es erneut.');
  }
  return { url: res.url, width: Number(res.width) || 0, height: Number(res.height) || 0 };
}

/** Creates an own agent with an own picture; `createdId` is the new bot. */
export async function createOwnAgent(
  account: SigningAccount,
  input: CreateOwnAgentInput,
): Promise<{ view: AgentView; createdId: string | null }> {
  const res = await request<(Partial<AgentView> & { createdId?: string }) | null>(account, 'POST', '/api/chat/agent/agents', {
    json: input,
  });
  return { view: agentViewOrThrow(res), createdId: typeof res?.createdId === 'string' ? res.createdId : null };
}

/** Takes on an illustrated character as an own agent; `createdId` is the new bot. */
export async function createCharacterAgent(
  account: SigningAccount,
  input: CreateAgentInput,
): Promise<{ view: AgentView; createdId: string | null }> {
  const res = await request<(Partial<AgentView> & { createdId?: string }) | null>(account, 'POST', '/api/chat/agent/agents', {
    json: input,
  });
  return { view: agentViewOrThrow(res), createdId: typeof res?.createdId === 'string' ? res.createdId : null };
}

export interface AgentPatch {
  name?: string;
  /** Switches to (or between) characters; an own picture goes. */
  character?: string;
  /** Switches to an own picture (from uploadAgentPicture); the character goes. */
  imageUrl?: string;
  /** What the agent is for (agents without a character only), ≤ 120. */
  role?: string;
  /** How it should work, ≤ 4000. */
  instructions?: string;
  personality?: string;
}

export async function patchCharacterAgent(account: SigningAccount, botId: string, patch: AgentPatch): Promise<AgentView> {
  return agentViewOrThrow(
    await request<Partial<AgentView> | null>(account, 'PATCH', `/api/chat/agent/agents/${enc(botId)}`, { json: patch }),
  );
}

/** Removes an own agent; the server moves its threads and routines to the default assistant first. */
export async function deleteCharacterAgent(account: SigningAccount, botId: string): Promise<AgentView> {
  return agentViewOrThrow(await request<Partial<AgentView> | null>(account, 'DELETE', `/api/chat/agent/agents/${enc(botId)}`));
}

// ---- "Dein Tag": briefing and suggestions from the personal wiki (§6a, §6a.4) ---------------------

export async function fetchBriefing(account: SigningAccount): Promise<Briefing> {
  return normalizeBriefing(await request<Partial<Briefing> | null>(account, 'GET', '/api/chat/persona/briefing'));
}

export async function fetchSuggestions(
  account: SigningAccount,
): Promise<{ sections: SuggestionSection[]; status: PersonaStatus }> {
  const res = await request<SuggestionsResponse | null>(account, 'GET', '/api/chat/persona/suggestions');
  return { sections: suggestionSections(res), status: normalizeStatus(res?.status) };
}

/** A task gets a fresh thread (the client sends `prompt` as the first message); a routine is created right away. */
export async function startSuggestion(account: SigningAccount, id: string): Promise<StartSuggestionResult> {
  const res = await request<Partial<StartSuggestionResult> | null>(account, 'POST', `/api/chat/persona/suggestions/${enc(id)}`, {
    json: { action: 'start' },
  });
  if (!res || typeof res.threadId !== 'string') throw new ChatApiError('bad_response', 'Die Antwort des Servers war unvollständig.');
  return { threadId: res.threadId, prompt: res.prompt ?? '', routine: res.routine ?? null };
}

export function dismissSuggestion(account: SigningAccount, id: string): Promise<{ ok: boolean }> {
  return request(account, 'POST', `/api/chat/persona/suggestions/${enc(id)}`, { json: { action: 'dismiss' } });
}

/** Starts the wiki build; a 409 (`busy`) means one is already running. */
export async function buildPersona(account: SigningAccount, mode: 'full' | 'refresh' = 'full'): Promise<PersonaStatus> {
  const res = await request<{ status?: Partial<PersonaStatus> } | null>(account, 'POST', '/api/chat/persona/build', {
    json: { mode },
    timeoutMs: 40_000,
  });
  return normalizeStatus(res?.status);
}

// ---- "Bibliothek": files and generated images across chats (§6a) ----------------------------------

export async function fetchLibrary(account: SigningAccount): Promise<Library> {
  return normalizeLibrary(await request<Partial<Library> | null>(account, 'GET', '/api/chat/library'));
}
