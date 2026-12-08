// Agent loop for the chat suite (spec §3.6). Framework-agnostic: no next/*
// imports. Routes call runUserTurn / createThreadWithGreeting / runRoutine
// and serialize the emitted events (sse.ts).
import { randomUUID } from "node:crypto";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText, hasToolCall, stepCountIs, streamText } from "ai";
import type { ModelMessage, StopCondition, ToolSet, UserContent } from "ai";
import { resolveModelFor, platformCostMicros } from "./models";
import { calendarPromptBlock, formatEventWhen } from "./calendar";
import { buildSystemPrompt, fallbackGreeting, greetingInstruction } from "./prompts";
import { quotaState } from "./quota";
import { getProviderKey } from "./provider-keys";
import { nextRunAt, validateSchedule } from "./schedule";
import { sendChatPush } from "./push";
import { SplitStreamer, splitBubbles } from "./split";
import { attachMessage } from "./harness/audit";
import { describeApproval } from "./harness/approvals";
import { buildHarnessContext, formatActiveAccountBlock, harnessSystemBlock } from "./harness/context";
import { isAwaitingApproval, toolsFor } from "./harness/registry";
import { livePartKey, upsertLivePart } from "./harness/parts";
import type { HarnessProfile } from "./harness/types";
import * as store from "./store";
import type { BotRow, MessageRow } from "./store";
import type { CalendarContextEvent, ChatMessage, ChatPart, ChatStreamEvent, ChatThread, SendMessageInput } from "./types";

import { agentOverlay } from "./agent/profile";
import type { Channel } from "./agent/profile";
import { mailRoutineResult } from "./agent/mail";
export type Emit = (e: ChatStreamEvent) => void;

export const CONTEXT_MESSAGES = 30;
export const MAX_STEPS = 6;
export const MAX_BOTS_PER_TURN = 3;
const MAX_TEXT_CHARS = 8000;
const MAX_IMAGES = 4;

export class ChatInputError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

// ---- model context -------------------------------------------------------------

function describePartForModel(p: ChatPart): string | null {
  switch (p.type) {
    case "text": return p.text;
    case "options": {
      const opts = p.options.map((o) => `${o.key}) ${o.label}`).join(" · ");
      const sel = p.selected ? p.options.find((o) => o.key === p.selected)?.label ?? p.selected : null;
      return `(Auswahlkarte: ${p.question} — ${opts}${sel ? ` — gewählt: ${sel}` : p.dismissed ? " — verworfen" : ""})`;
    }
    case "file": return `(Datei: ${p.name}.${p.ext}, id ${p.fileId})`;
    case "image": return null;
    case "integration": return `(Integration: ${p.title} — ${p.status === "connected" ? "verbunden" : "noch nicht verbunden"})`;
    case "sources": return p.items.length ? `(Quellen: ${p.items.map((s) => s.url).join(", ")})` : null;
    case "calendar_event": {
      const state = p.status === "added" ? "im Kalender" : p.status === "dismissed" ? "verworfen" : "vorgeschlagen";
      return `(Terminvorschlag: ${p.title}, ${formatEventWhen(p.start, p.end)}${p.location ? `, ${p.location}` : ""} — ${state})`;
    }
    case "approval": return describeApproval(p);
    case "task": return `(Aufgabe: ${p.title} — ${p.status})`;
    case "generated_image": return describeGeneratedImage(p);
  }
}

/** Generated images stay addressable for later turns (imageUrl for posts/events, sourceImageUrl). */
export function describeGeneratedImage(p: Extract<ChatPart, { type: "generated_image" }>): string {
  const prompt = p.prompt.length > 160 ? `${p.prompt.slice(0, 159)}…` : p.prompt;
  if (p.status === "done" && p.url) return `(Erzeugtes Bild „${prompt}“ — Bild-URL: ${p.url})`;
  if (p.status === "failed") return `(Bild „${prompt}“ konnte nicht erzeugt werden${p.error ? `: ${p.error}` : ""})`;
  return `(Bild „${prompt}“ wird erzeugt …)`;
}

/**
 * Converts stored rows into model messages from the perspective of `botId`.
 * Own bot messages → assistant; the human and other bots → user (other bots
 * prefixed "[Name]: "). Only the most recent user message carries its images.
 */
export function rowsToModelMessages(
  rows: Pick<MessageRow, "id" | "role" | "bot_id" | "parts">[], botId: string, botNames: Map<string, string>,
  extraUserText?: string,
  opts: { imageUrls?: boolean } = {},
): ModelMessage[] {
  const lastUserIdx = rows.map((r) => r.role).lastIndexOf("user");
  const out: ModelMessage[] = [];
  rows.forEach((row, i) => {
    const parts = store.partsOf(row.parts);
    const text = parts.map(describePartForModel).filter((s): s is string => Boolean(s && s.trim())).join("\n\n");
    const images = parts.filter((p): p is Extract<ChatPart, { type: "image" }> => p.type === "image");
    if (row.role === "bot" && row.bot_id === botId) {
      if (text) out.push({ role: "assistant", content: text });
      return;
    }
    if (row.role === "bot") {
      const name = (row.bot_id && botNames.get(row.bot_id)) || "Bot";
      if (text) out.push({ role: "user", content: `[${name}]: ${text}` });
      return;
    }
    if (row.role === "system") {
      if (text) out.push({ role: "user", content: `(Hinweis: ${text})` });
      return;
    }
    const content: Exclude<UserContent, string> = [];
    // Bots with the images pack edit photos (sourceImageUrl); bots with actions attach them to
    // events/posts/listings (imageUrl, e.g. a sent-in flyer as the event picture): both need the URL.
    if (opts.imageUrls && images.length) {
      content.push({ type: "text", text: images.map((img) => `(Bild-URL: ${img.url})`).join("\n") });
    }
    if (i === lastUserIdx) {
      for (const img of images.slice(0, MAX_IMAGES)) {
        try { content.push({ type: "image", image: new URL(img.url) }); } catch { /* bad url */ }
      }
    } else if (images.length) {
      content.push({ type: "text", text: `(${images.length === 1 ? "ein Bild" : `${images.length} Bilder`} angehängt)` });
    }
    if (text) content.push({ type: "text", text });
    if (content.length) out.push({ role: "user", content });
  });
  if (extraUserText) out.push({ role: "user", content: extraUserText });
  // Anthropic requires the conversation to start with a user turn.
  if (!out.length || out[0].role !== "user") out.unshift({ role: "user", content: "(Chat gestartet)" });
  return out;
}

// ---- mentions ------------------------------------------------------------------

/** Which thread bots answer this turn (in thread order). */
export function pickResponders(
  bots: Pick<BotRow, "id" | "name">[], opts: { text: string; mentionBotIds?: string[]; replyToBotId?: string | null },
): string[] {
  const ids = new Set<string>();
  for (const id of opts.mentionBotIds ?? []) if (bots.some((b) => b.id === id)) ids.add(id);
  const lower = opts.text.toLowerCase();
  for (const b of bots) {
    if (lower.includes(`@${b.name.toLowerCase()}`)) ids.add(b.id);
  }
  if (!ids.size && opts.replyToBotId && bots.some((b) => b.id === opts.replyToBotId)) ids.add(opts.replyToBotId);
  if (!ids.size) for (const b of bots) ids.add(b.id);
  return bots.filter((b) => ids.has(b.id)).map((b) => b.id).slice(0, MAX_BOTS_PER_TURN);
}

// ---- one bot turn ----------------------------------------------------------------

interface BotTurnContext {
  wallet: string;
  threadId: string;
  bot: BotRow;
  threadBots: BotRow[];
  emit: Emit;
  hasImages?: boolean;
  extraUserText?: string;
  /** Device-calendar events sent by the app; null/undefined = no read access. */
  calendarContext?: CalendarContextEvent[] | null;
  /** Optional part types the client renders (send body partTypes). */
  partTypes?: string[] | null;
  /** Account the person is acting as in the app (send body activeAccountId). */
  activeAccountId?: string | null;
  /** Home-town AGS from the send body (place agent; ignored while place_agents_enabled is off). */
  placeAgs?: string | null;
  /** Scheduled routine run (no routine tools, no human watching). */
  routineRun?: boolean;
  /** Parts attached to the last bubble in addition to what tools emit (approval continuation). */
  initialParts?: ChatPart[];
  /** Pre-loaded profile (skips the DB read). */
  profile?: HarnessProfile | null;
  /** The turn arrived over SMS, WhatsApp or e-mail: plain answers, no cards. */
  channel?: Channel | null;
}

/** Stops the loop once a gated tool asked for approval: the human decides next. */
const stopOnApproval: StopCondition<ToolSet> = ({ steps }) =>
  (steps[steps.length - 1]?.toolResults ?? []).some((r) => isAwaitingApproval((r as { output?: unknown }).output));

interface BotTurnResult {
  messages: ChatMessage[];
  inputTokens: number;
  outputTokens: number;
}

function mergeSources(into: Map<string, string>, url: unknown, title: unknown) {
  if (typeof url !== "string" || !/^https?:\/\//.test(url) || into.has(url)) return;
  into.set(url, typeof title === "string" && title.trim() ? title.trim() : new URL(url).hostname);
}

async function runBotTurn(ctx: BotTurnContext): Promise<BotTurnResult> {
  const { wallet, threadId, bot, emit } = ctx;
  const route = ctx.hasImages && bot.model_route === "bot-fast" ? "vision" : bot.model_route;
  const resolved = await resolveModelFor(wallet, route);
  const enabled = new Set(bot.tools ?? []);
  const canSearch = enabled.has("web_search") && resolved.provider === "anthropic";

  const [rows, files] = await Promise.all([
    store.recentMessageRows(threadId, CONTEXT_MESSAGES),
    store.listThreadFiles(threadId),
  ]);
  const botNames = new Map(ctx.threadBots.map((b) => [b.id, b.name]));
  const messages = rowsToModelMessages(rows, bot.id, botNames, ctx.extraUserText, { imageUrls: enabled.has("images") || enabled.has("actions") });
  const overlay = await agentOverlay(wallet, bot, ctx.channel);
  const hasCalendar = enabled.has("calendar");

  // Non-text parts collected during the run; attached to the last bubble.
  const extraParts: ChatPart[] = [...(ctx.initialParts ?? [])];
  const sources = new Map<string, string>();
  // Live parts (generated images) already persisted with a bubble: later updates patch the stored row.
  const persistedLive = new Map<string, string>();
  const updatePart = (part: ChatPart) => {
    const key = livePartKey(part);
    const storedIn = key ? persistedLive.get(key) : undefined;
    if (storedIn && part.type === "generated_image") {
      const { type: _type, imageId, ...patch } = part;
      void store.patchStoredImagePart(storedIn, imageId, patch)
        .then((p) => { if (p) emit({ event: "part", data: { messageId: storedIn, part: p } }); })
        .catch((err) => console.error("[chat/runtime] patch image part failed", err));
      return;
    }
    upsertLivePart(extraParts, part);
    // Streamed now (the app updates it in place by imageId); persisted with the final bubble.
    emit({ event: "part", data: { messageId, part } });
  };

  const harness = await buildHarnessContext({
    wallet, threadId, botId: bot.id,
    emitPart: (part) => { extraParts.push(part); },
    profile: ctx.profile,
    placeAgs: ctx.placeAgs ?? null,
    turn: {
      calendarContext: ctx.calendarContext ?? null,
      partTypes: ctx.partTypes ?? null,
      activeAccountId: ctx.activeAccountId ?? null,
      routineRun: Boolean(ctx.routineRun),
      recentParts: rows.slice(-10).flatMap((r) => store.partsOf(r.parts)),
      emitted: extraParts,
      updatePart,
    },
  });
  const place = harness.tenant.id !== "roebel" ? { name: harness.tenant.name } : undefined;
  const baseSystem = buildSystemPrompt({
    botName: overlay.name,
    instructions: overlay.block ? `${bot.instructions.trim()}\n\n${overlay.block}` : bot.instructions,
    otherBots: ctx.threadBots.filter((b) => b.id !== bot.id).map((b) => b.name),
    files,
    now: new Date(),
    canSearch,
    place,
  });
  const harnessBlock = await harnessSystemBlock(harness, { withMemory: enabled.has("memory") });
  const activeBlock = formatActiveAccountBlock(harness.profile, ctx.activeAccountId);
  const system = [baseSystem, hasCalendar ? calendarPromptBlock(ctx.calendarContext) : null, harnessBlock, activeBlock]
    .filter(Boolean).join("\n\n");

  const tools: ToolSet = await toolsFor({ bot, ctx: harness });
  if (canSearch) {
    tools.web_search = anthropic.tools.webSearch_20250305({
      maxUses: 5,
      userLocation: place
        ? { type: "approximate", city: place.name, country: "DE", timezone: "Europe/Berlin" }
        : { type: "approximate", city: "Röbel/Müritz", region: "Mecklenburg-Vorpommern", country: "DE", timezone: "Europe/Berlin" },
    });
  }

  const result = streamText({
    model: resolved.model,
    system,
    messages,
    tools,
    stopWhen: [stepCountIs(MAX_STEPS), hasToolCall("ask_options"), stopOnApproval],
    maxOutputTokens: 4000,
  });

  const done: ChatMessage[] = [];
  let messageId = randomUUID();
  let bubbleText = "";
  let needsSeparator = false;
  let inputTokens = 0;
  let outputTokens = 0;
  let streamError: unknown = null;
  const splitter = new SplitStreamer();

  emit({ event: "bot_start", data: { botId: bot.id, messageId } });

  const persistBubble = async (final: boolean) => {
    const parts: ChatPart[] = [];
    const text = bubbleText.trim();
    if (text) parts.push({ type: "text", text });
    if (final) {
      if (sources.size) extraParts.push({ type: "sources", items: [...sources].map(([url, title]) => ({ url, title })) });
      for (const p of extraParts) {
        parts.push(p);
        emit({ event: "part", data: { messageId, part: p } });
      }
      if (!parts.length) {
        const fallback = streamError
          ? "Entschuldige, da ist gerade etwas schiefgelaufen. Magst du es noch einmal versuchen?"
          : "Hm, dazu fällt mir gerade nichts ein. Magst du es anders formulieren?";
        parts.push({ type: "text", text: fallback });
        emit({ event: "delta", data: { messageId, text: fallback } });
      }
    } else if (!parts.length) {
      return false;
    }
    const row = await store.insertMessage({ id: messageId, threadId, role: "bot", botId: bot.id, parts });
    for (const p of parts) {
      const key = p.type === "generated_image" ? livePartKey(p) : null;
      if (key) persistedLive.set(key, row.id);
    }
    if (final) {
      const actionIds = parts.flatMap((p) => (p.type === "approval" ? [p.actionId] : []));
      await attachMessage(actionIds, messageId);
    }
    const msg = await store.toMessage(row);
    done.push(msg);
    emit({ event: "bot_done", data: { message: msg } });
    return true;
  };

  const applySplit = async (events: ReturnType<SplitStreamer["push"]>) => {
    for (const ev of events) {
      if (ev.type === "text") {
        let t = ev.text;
        if (!bubbleText.trim()) t = t.replace(/^\s+/, "");
        if (!t) continue;
        bubbleText += t;
        emit({ event: "delta", data: { messageId, text: t } });
      } else if (await persistBubble(false)) {
        messageId = randomUUID();
        bubbleText = "";
        emit({ event: "bot_start", data: { botId: bot.id, messageId } });
      }
    }
  };

  try {
    for await (const part of result.fullStream) {
      switch (part.type) {
        case "text-delta": {
          let t = part.text;
          if (needsSeparator && t) { t = `\n\n${t}`; needsSeparator = false; }
          await applySplit(splitter.push(t));
          break;
        }
        case "finish-step":
          if (bubbleText.trim()) needsSeparator = true;
          break;
        case "source":
          if (part.sourceType === "url") mergeSources(sources, part.url, part.title);
          break;
        case "tool-result":
          if (part.toolName === "web_search" && Array.isArray(part.output)) {
            for (const r of part.output as { url?: unknown; title?: unknown }[]) mergeSources(sources, r?.url, r?.title);
          }
          break;
        case "finish":
          inputTokens = part.totalUsage.inputTokens ?? 0;
          outputTokens = part.totalUsage.outputTokens ?? 0;
          break;
        case "error":
          streamError = part.error;
          break;
      }
      if (streamError) break;
    }
  } catch (err) {
    streamError = err;
  }
  await applySplit(splitter.end());
  await persistBubble(true);

  await store.recordRun({
    wallet, threadId, botId: bot.id, route: resolved.route,
    inputTokens, outputTokens,
    costMicros: platformCostMicros(resolved, inputTokens, outputTokens), billedTo: resolved.billedTo,
    status: streamError ? "error" : "ok",
    error: streamError ? errorText(streamError) : null,
  });
  if (streamError) console.error("[chat/runtime] model stream failed", streamError);
  return { messages: done, inputTokens, outputTokens };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ---- user turn -------------------------------------------------------------------

export async function checkQuota(wallet: string) {
  const [tier, used, ownKey] = await Promise.all([
    store.getTier(wallet),
    store.usedTokensToday(wallet),
    getProviderKey(wallet, "anthropic").then((k) => !!k).catch(() => false),
  ]);
  const state = quotaState(used, tier);
  // The user's own key pays for model calls: the platform quota does not apply.
  return { tier, ...state, exceeded: ownKey ? false : state.exceeded, ownKey };
}

export const QUOTA_MESSAGE = "Dein Tageskontingent ist aufgebraucht. Mit Ultra geht's sofort weiter – oder morgen wieder kostenlos.";

/**
 * Runs one user turn: persists the user message, then each addressed bot
 * answers in turn. Emits the SSE events of spec §3.5. Throws ChatInputError
 * for invalid input BEFORE anything is emitted or persisted.
 */
export async function runUserTurn(opts: {
  wallet: string; thread: ChatThread; input: SendMessageInput; emit: Emit; channel?: Channel | null;
}): Promise<void> {
  const { wallet, thread, input, emit } = opts;
  const text = typeof input.text === "string" ? input.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  const imageUrls = (Array.isArray(input.imageUrls) ? input.imageUrls : [])
    .filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)).slice(0, MAX_IMAGES);

  const quota = await checkQuota(wallet);
  if (quota.exceeded) {
    await store.recordRun({ wallet, threadId: thread.id, botId: null, route: "-", inputTokens: 0, outputTokens: 0, costMicros: 0, status: "quota" });
    emit({ event: "error", data: { code: "quota", message: QUOTA_MESSAGE } });
    return;
  }

  // Option answer: mark the card, use the label as text when none given.
  let userText = text;
  if (input.optionAnswer) {
    const { messageId, key } = input.optionAnswer;
    const row = await store.getMessageRow(wallet, messageId);
    if (!row || row.thread_id !== thread.id) throw new ChatInputError("not_found", "Die Auswahlkarte wurde nicht gefunden.", 404);
    const parts = store.partsOf(row.parts);
    const idx = parts.findIndex((p) => p.type === "options");
    const card = idx >= 0 ? (parts[idx] as Extract<ChatPart, { type: "options" }>) : null;
    const option = card?.options.find((o) => o.key === key);
    if (!card || !option) throw new ChatInputError("bad_request", "Diese Option gibt es nicht.");
    parts[idx] = { ...card, selected: key, dismissed: false };
    await store.updateMessageParts(row.id, parts);
    if (!userText) userText = option.label;
  }
  if (!userText && !imageUrls.length) throw new ChatInputError("bad_request", "Die Nachricht ist leer.");

  let replyToId: string | null = null;
  let replyToBotId: string | null = null;
  if (input.replyToId) {
    const r = await store.getMessageRow(wallet, input.replyToId);
    if (r && r.thread_id === thread.id) { replyToId = r.id; replyToBotId = r.bot_id; }
  }

  const userParts: ChatPart[] = [
    ...imageUrls.map((url) => ({ type: "image", url }) as ChatPart),
    ...(userText ? [{ type: "text", text: userText } as ChatPart] : []),
  ];
  const userRow = await store.insertMessage({ threadId: thread.id, role: "user", parts: userParts, replyToId });
  const userMsg = await store.toMessage(userRow);
  await store.touchThread(thread.id, store.previewOfParts(userParts), userRow.created_at, { read: true });
  emit({ event: "user", data: { message: userMsg } });

  const threadBots = await store.getThreadBotRows(thread.id);
  const responders = pickResponders(threadBots, {
    text: userText, mentionBotIds: input.mentionBotIds, replyToBotId,
  });

  let last: ChatMessage | null = null;
  let spent = 0;
  for (const botId of responders) {
    const bot = threadBots.find((b) => b.id === botId)!;
    if (spent > 0 && quota.used + spent >= quota.limit) break;
    const res = await runBotTurn({
      wallet, threadId: thread.id, bot, threadBots, emit, hasImages: imageUrls.length > 0,
      calendarContext: input.calendarContext ?? null,
      partTypes: input.partTypes ?? null,
      activeAccountId: input.activeAccountId ?? null,
      placeAgs: input.placeAgs ?? null,
      channel: opts.channel ?? null,
    });
    spent += res.inputTokens + res.outputTokens;
    if (res.messages.length) last = res.messages[res.messages.length - 1];
  }
  if (last) await store.touchThread(thread.id, previewForThread(last, threadBots), last.createdAt);

  const fresh = await store.getThread(wallet, thread.id);
  if (fresh) emit({ event: "done", data: { thread: fresh } });
}

/**
 * Continues a thread after an approval decision (approve / reject / complete):
 * the bot of the action answers once with `note` as a hidden system hint.
 * Emits bot_start/delta/part/bot_done and finally done {thread}. No user message.
 */
export async function runContinuationTurn(opts: {
  wallet: string; thread: ChatThread; botId: string | null; note: string; emit: Emit; initialParts?: ChatPart[];
}): Promise<void> {
  const { wallet, thread, emit } = opts;
  const threadBots = await store.getThreadBotRows(thread.id);
  const bot = threadBots.find((b) => b.id === opts.botId) ?? threadBots[0];
  if (bot) {
    const quota = await checkQuota(wallet);
    if (quota.exceeded) {
      emit({ event: "error", data: { code: "quota", message: QUOTA_MESSAGE } });
      return;
    }
    const res = await runBotTurn({
      wallet, threadId: thread.id, bot, threadBots, emit,
      extraUserText: `(Systemhinweis, nicht vom Menschen geschrieben: ${opts.note})`,
      initialParts: opts.initialParts,
    });
    const last = res.messages[res.messages.length - 1];
    if (last) await store.touchThread(thread.id, previewForThread(last, threadBots), last.createdAt, { read: true });
  }
  const fresh = await store.getThread(wallet, thread.id);
  if (fresh) emit({ event: "done", data: { thread: fresh } });
}

function previewForThread(msg: ChatMessage, bots: BotRow[]): string {
  const preview = store.previewOfParts(msg.parts);
  if (bots.length > 1 && msg.botId) {
    const name = bots.find((b) => b.id === msg.botId)?.name;
    if (name) return `${name}: ${preview}`;
  }
  return preview;
}

// ---- thread create + greeting ------------------------------------------------------

export async function createThreadWithGreeting(wallet: string, botIds: string[]): Promise<{ thread: ChatThread; messages: ChatMessage[] }> {
  const unique = [...new Set(botIds.filter(store.isUuid))].slice(0, 8);
  if (!unique.length) throw new ChatInputError("bad_request", "Bitte wähle mindestens einen Bot.");
  const rows = await store.getUsableBotRows(wallet, unique);
  if (rows.length !== unique.length) throw new ChatInputError("not_found", "Mindestens ein Bot wurde nicht gefunden.", 404);
  const ordered = unique.map((id) => rows.find((r) => r.id === id)!);
  const thread = await store.createThread(wallet, ordered);

  const quota = await checkQuota(wallet);
  const isGroup = ordered.length > 1;
  const greeters = ordered.slice(0, 2);
  const messages: ChatMessage[] = [];
  for (const bot of greeters) {
    const bubbles = quota.exceeded ? [] : await generateGreeting(wallet, thread.id, bot, ordered, isGroup);
    const texts = bubbles.length ? bubbles : [fallbackGreeting(bot.name, bot.description)];
    for (const t of texts.slice(0, isGroup ? 1 : 2)) {
      const row = await store.insertMessage({ threadId: thread.id, role: "bot", botId: bot.id, parts: [{ type: "text", text: t }] });
      messages.push(await store.toMessage(row));
    }
  }
  const last = messages[messages.length - 1];
  if (last) {
    // Greetings count as read: the user is looking at them right now.
    await store.touchThread(thread.id, previewForThread(last, ordered), last.createdAt, { read: true });
  }
  const fresh = (await store.getThread(wallet, thread.id)) ?? thread;
  return { thread: fresh, messages };
}

async function generateGreeting(wallet: string, threadId: string, bot: BotRow, all: BotRow[], isGroup: boolean): Promise<string[]> {
  const resolved = await resolveModelFor(wallet, "bot-fast");
  try {
    const res = await generateText({
      model: resolved.model,
      system: buildSystemPrompt({
        botName: bot.name, instructions: bot.instructions,
        otherBots: all.filter((b) => b.id !== bot.id).map((b) => b.name),
        files: [], now: new Date(), canSearch: false,
      }),
      messages: [{ role: "user", content: greetingInstruction({ isGroup, otherBots: all.filter((b) => b.id !== bot.id).map((b) => b.name) }) }],
      maxOutputTokens: 300,
    });
    const inputTokens = res.totalUsage.inputTokens ?? 0;
    const outputTokens = res.totalUsage.outputTokens ?? 0;
    await store.recordRun({
      wallet, threadId, botId: bot.id, route: resolved.route, inputTokens, outputTokens,
      costMicros: platformCostMicros(resolved, inputTokens, outputTokens), billedTo: resolved.billedTo,
      status: "ok",
    });
    return splitBubbles(res.text, 2);
  } catch (err) {
    console.error("[chat/runtime] greeting failed", err);
    await store.recordRun({ wallet, threadId, botId: bot.id, route: resolved.route, inputTokens: 0, outputTokens: 0, costMicros: 0, status: "error", error: errorText(err) });
    return [];
  }
}

// ---- routines ------------------------------------------------------------------------

/** Stop claiming new routines after this long; the rest run on the next 5-minute tick. */
export const ROUTINE_BUDGET_MS = 200_000;

export interface RoutineReport { ran: number; skipped: number; quota: number; failed: number; pushed: number; deferred: number }

/**
 * Runs every due routine once (Vercel cron, every 5 min). Each routine is
 * claimed first (next_run_at moves forward, optimistic lock), so overlapping
 * ticks never double-post. Over quota → recorded as a 'quota' run and skipped.
 * After a post the thread owner gets a push that opens the thread.
 */
export async function runDueRoutines(now: Date = new Date()): Promise<RoutineReport> {
  const started = Date.now();
  const due = await store.dueRoutineRows(now);
  const report: RoutineReport = { ran: 0, skipped: 0, quota: 0, failed: 0, pushed: 0, deferred: 0 };
  for (const row of due) {
    if (Date.now() - started > ROUTINE_BUDGET_MS) { report.deferred++; continue; }
    const schedule = validateSchedule(row.schedule);
    const next = schedule ? nextRunAt(schedule, now).toISOString() : new Date(now.getTime() + 86_400_000).toISOString();
    if (!(await store.claimRoutine(row, next, now))) { report.skipped++; continue; }
    try {
      const thread = await store.getThread(row.owner_wallet, row.thread_id);
      const threadBots = thread ? await store.getThreadBotRows(thread.id) : [];
      const bot = threadBots.find((b) => b.id === row.bot_id) ?? (await store.getBotRow(row.bot_id));
      if (!thread || !bot || !schedule) { report.skipped++; continue; }
      const quota = await checkQuota(row.owner_wallet);
      if (quota.exceeded) {
        await store.recordRun({
          wallet: row.owner_wallet, threadId: thread.id, botId: bot.id, route: "routine",
          inputTokens: 0, outputTokens: 0, costMicros: 0, status: "quota", error: `routine ${row.id} skipped: quota`,
        });
        report.quota++;
        continue;
      }
      const res = await runBotTurn({
        wallet: row.owner_wallet, threadId: thread.id, bot, threadBots: threadBots.length ? threadBots : [bot],
        emit: () => {},
        routineRun: true,
        extraUserText: `(Automatische Routine „${row.title}“ – der Mensch hat das so geplant, er schreibt gerade nicht aktiv.) ${row.prompt}`,
      });
      const last = res.messages[res.messages.length - 1];
      if (last) {
        const preview = store.previewOfParts(last.parts);
        await store.touchThread(thread.id, previewForThread(last, threadBots), last.createdAt);
        const pushed = await sendChatPush({
          wallet: row.owner_wallet, threadId: thread.id, title: `${bot.name} · ${row.title}`, body: preview,
        });
        if (pushed) report.pushed++;
        // The same result by mail, when the person wants it (never fails the run).
        await mailRoutineResult(row.owner_wallet, row.title, res.messages).catch((err) => console.error("[chat/runtime] routine mail failed", err));
      }
      report.ran++;
    } catch (err) {
      console.error("[chat/runtime] routine failed", row.id, err);
      report.failed++;
    }
  }
  return report;
}
