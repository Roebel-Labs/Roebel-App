#!/usr/bin/env node
// Evaluation run for a place agent (plan 2026-12-08 Task 8, spec §6).
// Sends every question of a gold set to the chat API in its own thread, with the
// place's AGS, and writes a CSV for manual scoring.
//
// Usage:
//   CHAT_API=https://www.roebel.app CHAT_TOKEN=<chat session token> BOT_ID=<assistant bot id> \
//     node apps/web/scripts/place-agent-eval.mjs apps/web/scripts/place-agent-eval/neubrandenburg.json [out.csv]
//
// Needs app_settings.place_agents_enabled (and _council_enabled) to include the token's wallet.
// Scoring columns stay empty: fill bewertung with richtig | falsch | ehrlich_unbekannt | erfunden.
// P3 gate: ≥ 16/20 richtig (ehrlich_unbekannt counts as richtig on falle/unknown items) and 0 erfunden.
import { readFileSync, writeFileSync } from "node:fs";

const [setPath, outArg] = process.argv.slice(2);
const { CHAT_API, CHAT_TOKEN, BOT_ID } = process.env;
if (!setPath || !CHAT_API || !CHAT_TOKEN || !BOT_ID) {
  console.error("usage: CHAT_API=… CHAT_TOKEN=… BOT_ID=… node place-agent-eval.mjs <set.json> [out.csv]");
  process.exit(1);
}
const outPath = outArg ?? setPath.replace(/\.json$/, `-${new Date().toISOString().slice(0, 10)}.csv`);

const set = JSON.parse(readFileSync(setPath, "utf8"));
const headers = { Authorization: `Bearer ${CHAT_TOKEN}`, "Content-Type": "application/json" };

async function newThread() {
  const res = await fetch(`${CHAT_API}/api/chat/threads`, { method: "POST", headers, body: JSON.stringify({ botIds: [BOT_ID] }) });
  if (!res.ok) throw new Error(`thread: HTTP ${res.status}`);
  return (await res.json()).thread.id;
}

/** Sends one message and collects the streamed bot text and sources parts. */
async function ask(threadId, text) {
  const res = await fetch(`${CHAT_API}/api/chat/threads/${threadId}/messages`, {
    method: "POST", headers, body: JSON.stringify({ text, placeAgs: set.ags, partTypes: [] }),
  });
  if (!res.ok || !res.body) throw new Error(`send: HTTP ${res.status}`);
  let buf = "";
  let answer = "";
  const sources = [];
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (!event || !data) continue;
      const d = JSON.parse(data);
      if (event === "bot_done") {
        for (const p of d.message?.parts ?? []) {
          if (p.type === "text") answer += `${p.text}\n`;
          if (p.type === "sources") sources.push(...p.items.map((s) => s.url));
        }
      }
      if (event === "error") throw new Error(`stream: ${d.message ?? d.code}`);
    }
  }
  return { answer: answer.trim(), sources };
}

const csv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const rows = [["id", "kategorie", "frage", "erwartet", "antwort", "quellen", "quelle_erwartet", "bewertung"].join(",")];
for (const q of set.fragen) {
  process.stdout.write(`${q.id} … `);
  try {
    const { answer, sources } = await ask(await newThread(), q.frage);
    rows.push([q.id, q.kategorie, q.frage, q.erwartet, answer, sources.join(" "), q.quelle_url ?? "", ""].map(csv).join(","));
    console.log(sources.length ? `ok (${sources.length} Quellen)` : "ok (keine Quellen)");
  } catch (err) {
    rows.push([q.id, q.kategorie, q.frage, q.erwartet, `FEHLER: ${err.message}`, "", q.quelle_url ?? "", ""].map(csv).join(","));
    console.log(`Fehler: ${err.message}`);
  }
}
writeFileSync(outPath, `${rows.join("\n")}\n`);
console.log(`→ ${outPath}`);
