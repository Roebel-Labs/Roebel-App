// Validates the POST /api/chat/threads/:id/messages body (moved out of the route so it is testable).
import * as store from "./store";
import { sanitizeCalendarContext } from "./calendar";
import type { SendMessageInput } from "./types";

/** Returns the parsed input, or a German error message for a 400. */
export function parseSendBody(body: Record<string, unknown>): SendMessageInput | string {
  const input: SendMessageInput = { text: typeof body.text === "string" ? body.text : "" };
  if (body.imageUrls !== undefined) {
    if (!Array.isArray(body.imageUrls) || !body.imageUrls.every((u) => typeof u === "string")) return "Ungültige Bilder.";
    input.imageUrls = body.imageUrls as string[];
  }
  if (body.replyToId !== undefined && body.replyToId !== null) {
    if (!store.isUuid(body.replyToId)) return "Ungültige Antwort-Referenz.";
    input.replyToId = body.replyToId;
  }
  if (body.mentionBotIds !== undefined) {
    if (!Array.isArray(body.mentionBotIds) || !body.mentionBotIds.every(store.isUuid)) return "Ungültige Erwähnung.";
    input.mentionBotIds = body.mentionBotIds as string[];
  }
  if (body.optionAnswer !== undefined && body.optionAnswer !== null) {
    const oa = body.optionAnswer as Record<string, unknown>;
    if (!oa || !store.isUuid(oa.messageId) || typeof oa.key !== "string") return "Ungültige Auswahl.";
    input.optionAnswer = { messageId: oa.messageId, key: oa.key };
  }
  const calendar = sanitizeCalendarContext(body.calendarContext);
  if (calendar === "invalid") return "Ungültiger Kalender.";
  if (calendar) input.calendarContext = calendar;
  if (body.activeAccountId !== undefined && body.activeAccountId !== null) {
    if (!store.isUuid(body.activeAccountId)) return "Ungültiges Konto.";
    input.activeAccountId = body.activeAccountId as string;
  }
  if (Array.isArray(body.partTypes)) {
    input.partTypes = body.partTypes.filter((t): t is string => typeof t === "string" && /^[a-z_]{1,40}$/.test(t)).slice(0, 20);
  }
  if (body.placeAgs !== undefined && body.placeAgs !== null) {
    if (typeof body.placeAgs !== "string" || !/^\d{8}$/.test(body.placeAgs)) return "Ungültiger Ort.";
    input.placeAgs = body.placeAgs;
  }
  return input;
}
