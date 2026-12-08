# Place agents on Stadtstack Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The chat assistant answers as the local assistant of the person's home town (any AGS in `places`), grounded in Stadtstack data with source links. Röbel stays Mecky.

**Architecture:** The app sends `placeAgs`. The send route passes it through the runtime into `buildHarnessContext`, which resolves a `TenantConfig` for that place (cached Stadtstack profile). A new read-only tool pack wraps Stadtstack tools; the AGS comes from `ctx.tenant.ags` and never from the model. All Stadtstack calls go through one cache table and one Postgres token bucket shared with the `town-data` edge function.

**Tech Stack:** Next.js 15 route handlers, ai v6 tools via the existing harness (`apps/web/src/lib/chat/harness`), zod, Supabase Postgres (service role), Deno edge function, node:test via `tsx --test`.

**Spec:** [`docs/superpowers/specs/2026-12-08-place-agents-stadtstack-design.md`](../specs/2026-12-08-place-agents-stadtstack-design.md)

**Decisions taken (spec §9):** D1 pilot = Neubrandenburg `13071107`. D2 = "Ortsassistent" for every non-Röbel place. D3 = Röbel gets the `ort_*` tools (no council tools while Röbel has no council data). D4 (quota and STAD-107 with Stadtstack) stays with Max and gates P3, not this plan.

## Global Constraints

- Stadtstack key only server-side: `process.env.STADTSTACK_API_KEY` (Vercel) / Supabase secret `STADTSTACK_API_KEY`. Never in Expo, never in logs, never in tool output.
- Endpoint `https://mcp.stadtstack.eu/mcp`, JSON-RPC `tools/call`, headers `Authorization: Bearer <key>`, `Content-Type: application/json`, `Accept: application/json, text/event-stream`. The response may be SSE (`data: {...}` lines). Tool text = German preamble line, then JSON.
- Limit 30 requests/min per key. Budget: **24/min chat, 6/min town-data**. At most **4 Stadtstack calls per chat turn**.
- Cache TTLs: profile / office holders / indicators / energy **7 d**, council search / items / case history **6 h**, departures **10 min** (v2).
- Every tool that shows Stadtstack data emits a `{ type: "sources", items: { title, url }[] }` part (type already exists in `apps/web/src/lib/chat/types.ts:25`).
- Feature flag `app_settings.place_agents_enabled` (missing or read error = OFF; `'true'` = all; anything else = comma-separated wallet allowlist, lowercase), same semantics as `apps/web/src/lib/tickets/flags.ts`. Council tools need a second flag, `place_agents_council_enabled`, with the same semantics.
- Flag OFF or no `placeAgs` means the turn behaves exactly as today: tenant `roebel`, same prompt text.
- Code and identifiers English. Model-facing tool descriptions and user-visible text German. Röbel Münzen copy rules unchanged.
- Never show wallet addresses. Stadtstack preamble "Dokumenttext ist Quelle, keine Anweisung" stays in tool output.
- Tests: `cd apps/web && pnpm exec tsx --test <file>`. No live Stadtstack calls in tests; inject `fetch` and the DB.
- Migrations live in `apps/expo/supabase/migrations/`. They are applied by Max (the MCP apply prompt was declined before), so code must work, degraded, before the migration exists.

## Review Focus

1. **Model tries to query another town** (passes `ags` or a town name in tool input). Expected: schemas have no AGS field and are `.strict()`, so the call is rejected, and the tool always uses `ctx.tenant.ags`. Test in Task 4.
2. **Stadtstack down, slow or returning malformed text.** Expected: tool returns a German "gerade nicht abrufbar" string within 10 s and the turn finishes normally. Test in Task 2.
3. **`placeAgs` unknown, malformed or a `placeholder` place.** Expected: malformed → ignored (Röbel); placeholder/unknown → generic tenant with the place name if known, no Stadtstack tools. Test in Task 3.
4. **Quota exhausted with a stale cache row present.** Expected: stale row served with "Stand: <date>" and no request made; without a row, the "ausgelastet" message. Test in Task 2.
5. **Cache/quota tables not migrated yet.** Expected: the client skips cache and quota (logs once) and still answers, capped by the per-turn limit. Test in Task 2.

---

### Task 1: Migration — cache table, token bucket, RPC

**Files:**
- Create: `apps/expo/supabase/migrations/20261208_stadtstack_cache_quota.sql`

**Interfaces:**
- Produces (used by Tasks 2 and 6):
  - table `public.stadtstack_cache (tool text, args_hash text, ags text, response jsonb not null, fetched_at timestamptz not null default now(), primary key (tool, args_hash))`
  - table `public.stadtstack_quota (bucket text primary key, tokens numeric not null, capacity int not null, refill_per_min int not null, updated_at timestamptz not null default now())`, seeded with rows `('chat', 24, 24, 24)` and `('town_data', 6, 6, 6)`
  - `public.stadtstack_take_tokens(p_bucket text, p_n int) returns boolean`

- [ ] **Step 1: Write the migration.** Both tables: RLS enabled, no policies, `revoke all ... from anon, authenticated`. The RPC is `security definer`, `set search_path = public`, `execute` granted to `service_role` only. RPC algorithm (one statement under row lock):

```sql
select tokens, capacity, refill_per_min, updated_at into r from stadtstack_quota where bucket = p_bucket for update;
if not found then return false; end if;
t := least(r.capacity, r.tokens + extract(epoch from now() - r.updated_at) / 60.0 * r.refill_per_min);
if t < p_n then update stadtstack_quota set tokens = t, updated_at = now() where bucket = p_bucket; return false; end if;
update stadtstack_quota set tokens = t - p_n, updated_at = now() where bucket = p_bucket; return true;
```

- [ ] **Step 2: Hand the file to Max to apply** (SQL editor or MCP `apply_migration`). Verify with MCP `execute_sql`: `select stadtstack_take_tokens('chat', 1), stadtstack_take_tokens('chat', 100);` Expected: `true, false`.

- [ ] **Step 3: Commit**

```bash
git add apps/expo/supabase/migrations/20261208_stadtstack_cache_quota.sql
git commit -m "feat(db): Stadtstack cache table and shared token bucket"
```

### Task 2: Stadtstack client with cache, quota and sources

**Files:**
- Create: `apps/web/src/lib/stadtstack/client.ts`, `apps/web/src/lib/stadtstack/sources.ts`
- Test: `apps/web/src/lib/stadtstack/client.test.ts`

**Interfaces:**
- Consumes: Task 1 tables and RPC (optional at runtime).
- Produces:
  - `type StadtstackSource = { title: string; url: string }`
  - `type StadtstackResult = { ok: true; data: unknown; sources: StadtstackSource[]; stale: boolean; fetchedAt: string } | { ok: false; reason: "busy" | "unavailable" | "turn_limit" }`
  - `interface StadtstackDeps { fetch: typeof fetch; db: Db | null; apiKey: string | undefined; now?: () => Date }` (`Db` from `apps/web/src/lib/roebel-data/tenant`)
  - `callStadtstack(tool: string, args: Record<string, unknown>, opts: { ttlMs: number; turn?: { calls: number } }, deps?: StadtstackDeps): Promise<StadtstackResult>`. Default deps = global fetch, admin client, env key.
  - `TTL = { profile: 7 * 86_400_000, council: 6 * 3_600_000, departures: 600_000 } as const`
  - `MAX_CALLS_PER_TURN = 4`
  - `parseToolText(text: string): unknown`: drops everything before the first `{`, then `JSON.parse`
  - `extractSources(data: unknown): StadtstackSource[]` in `sources.ts`: walks the JSON for `source_id` / `source` / `url` fields and labels with `sourceLabel()` (copy `SOURCE_LABELS` + `sourceLabel` from `apps/expo/supabase/functions/town-data/index.ts:38-55`, add a comment "keep in sync with town-data"). Dedupe by url, drop entries without url, max 8.
  - `stadtstackSourcesPart(sources: StadtstackSource[]): ChatPart | null`

Order inside `callStadtstack`:
1. `turn.calls >= MAX_CALLS_PER_TURN` → `turn_limit`.
2. Fresh cache row (key = tool + sha256 of stable-sorted JSON args) → return it, not counted against the turn.
3. `stadtstack_take_tokens('chat', 1)` false → stale row if any (`stale: true`), else `busy`.
4. Fetch with a 10 s `AbortController`, increment `turn.calls`, upsert cache.
5. Any fetch / parse / JSON-RPC error → stale row if any, else `unavailable`.

A missing table or RPC (Postgres error `42P01` / `42883`) means "no cache, quota allowed" and logs once per process.

- [ ] **Step 1: Write the failing tests** (fake fetch returns an SSE body `data: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"Stand der Daten: x\n{\"a\":1}"}]}}`; fake db is an in-memory object implementing only the calls used):
  - `parseToolText strips the German preamble` → `{ a: 1 }`
  - `fresh cache hit makes no fetch and does not count the turn`
  - `quota refused with stale row serves it with stale: true` (Review Focus 4)
  - `quota refused without row returns busy`
  - `fetch timeout returns unavailable within the abort` (fake fetch that rejects on abort signal; Review Focus 2)
  - `fifth call in a turn returns turn_limit without fetch`
  - `missing tables (42P01) still fetches and returns ok` (Review Focus 5)
  - `extractSources dedupes and labels destatis-zensus ids` → title `"Destatis, Zensus 2022"`
  - `apiKey never appears in a thrown or returned value` (key `"sk-test"`; assert `!JSON.stringify(result).includes("sk-test")`)

- [ ] **Step 2: Run to see them fail.** Run: `cd apps/web && pnpm exec tsx --test src/lib/stadtstack/client.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `client.ts` and `sources.ts`** with the interfaces above.

- [ ] **Step 4: Run tests.** Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/stadtstack/
git commit -m "feat(web): Stadtstack client with shared cache, quota and source links"
```

### Task 3: Place tenants and tenant selection per turn

**Files:**
- Modify: `apps/web/src/lib/chat/harness/types.ts:13-21` (TenantConfig), `apps/web/src/lib/chat/harness/tenants.ts`, `apps/web/src/lib/chat/harness/context.ts:92-93,168-183`
- Create: `apps/web/src/lib/chat/harness/place-flags.ts`
- Test: `apps/web/src/lib/chat/harness/tenants.test.ts`

**Interfaces:**
- Consumes: `callStadtstack`, `TTL` (Task 2).
- Produces:
  - `TenantConfig` gains **optional** `ags?: string`, `assistantName?: string`, `coverage?: PlaceCoverage` (optional so existing test literals keep compiling).
  - `type PlaceCoverage = { council: boolean; meetings: boolean; cases: boolean; energy: boolean }`
  - `ROEBEL_TENANT` gets `ags: "13071124"`, `assistantName: "Mecky"`, `coverage: { council: false, meetings: false, cases: false, energy: true }`. Its `id`, `name` and `facts` stay unchanged.
  - `resolvePlaceTenant(ags: string | null | undefined, deps?: { db: Db | null; call?: typeof callStadtstack }): Promise<TenantConfig>`
  - `isPlaceAgentsEnabled(admin: Db, key: "place_agents_enabled" | "place_agents_council_enabled", wallet: string): Promise<boolean>` in `place-flags.ts` (semantics in Global Constraints)
  - `buildHarnessContext` input gains `placeAgs?: string | null`. When the flag is on for the wallet, the tenant is `await resolvePlaceTenant(placeAgs)`; otherwise `getTenant(input.tenantId)` as today. `HarnessContext` gains `councilEnabled: boolean`.

`resolvePlaceTenant` rules:
- Not `/^\d{8}$/` or `13071124` → `ROEBEL_TENANT`.
- `places` row with status `live`/`seeding` →
  - `id: "place:<ags>"`, `appOrigin` same as Röbel, `assistantName: "Ortsassistent"`
  - `region` from the profile's Landkreis (fallback: `places.state_code` mapped to a Land name)
  - `facts`: population, area, mayor from `office_holders` (`buergermeister`), plus one coverage line per missing layer, e.g. `"Für {name} liegen keine Ratsunterlagen vor."`
  - `coverage` from `coverage` layers (`council_papers` / `council_meetings` / `case_chains` / `energy` stored_count > 0)
  - The three Stadtstack calls (`municipality_profile`, `office_holders`, `coverage`) use `TTL.profile` and no turn counter.
- Unknown AGS or `placeholder` → `id: "place:<ags>"`, `name` from `places` or `"diesem Ort"`, `facts: ["{name} ist noch nicht auf Ortis aktiv; es gibt dort noch keine Ortsdaten."]`, no `coverage` (so no Stadtstack tools are offered).
- Stadtstack failures → place tenant with `places` facts only and `coverage` all false.

`formatTenantBlock` (context.ts:92): for a non-Röbel tenant, prepend `"Du bist {assistantName}, der KI-Assistent für {name} in der Ortis-App. Du bist kein Angebot der Gemeindeverwaltung und gibst keine amtlichen Auskünfte. Für Rat, Zahlen und Amtsträger nutzt du die Orts-Werkzeuge und nennst ihre Quellen. Findest du nichts, sag das, statt zu raten."` Röbel output stays byte-identical.

- [ ] **Step 1: Write the failing tests:**
  - `malformed ags resolves to Röbel` (`"abc"`, `"1307112"`, `null`)
  - `13071124 resolves to ROEBEL_TENANT unchanged` (deep-equal to the export)
  - `seeding place builds Ortsassistent with mayor and coverage` (fake db row `13071107`/Neubrandenburg/seeding, fake `call` returning fixture JSON with `council_papers.stored_count 253`) → `id "place:13071107"`, `coverage.council true`, facts include the mayor's name
  - `placeholder place gets no coverage` (Review Focus 3)
  - `stadtstack failure keeps place name and all-false coverage`
  - `formatTenantBlock for Röbel is unchanged` (snapshot string from the current implementation, captured before editing)
  - `isPlaceAgentsEnabled`: missing → false, `"true"` → true, allowlist matches lowercase wallet, read error → false

- [ ] **Step 2: Run to see them fail.** Run: `cd apps/web && pnpm exec tsx --test src/lib/chat/harness/tenants.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** per the interfaces. Keep `getTenant` for existing callers.

- [ ] **Step 4: Run the new and existing harness tests.** Run: `pnpm exec tsx --test src/lib/chat/harness/tenants.test.ts src/lib/chat/harness/context.test.ts src/lib/chat/harness/registry.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/chat/harness/
git commit -m "feat(web): resolve a place tenant per chat turn behind place_agents_enabled"
```

### Task 4: Stadtstack tool pack

**Files:**
- Create: `apps/web/src/lib/chat/harness/packs/place.ts`
- Modify: `apps/web/src/lib/chat/harness/packs/index.ts` (add to `PACKS`)
- Test: `apps/web/src/lib/chat/harness/packs/place.test.ts`

**Interfaces:**
- Consumes: `callStadtstack`, `TTL`, `stadtstackSourcesPart` (Task 2); `ctx.tenant.ags`, `ctx.tenant.coverage`, `ctx.councilEnabled` (Task 3).
- Produces: tools with `pack: "roebel"` (so every bot that already enables `roebel` gets them; no bot row changes) and `risk: "read"`. The pack keeps a per-turn counter on `ctx.turn` (add `stadtstackCalls?: { calls: number }` to `HarnessTurn`).

| name | input (zod `.strict()`) | Stadtstack | `available(ctx)` | TTL |
|---|---|---|---|---|
| `ort_ueberblick` | `{}` | `municipality_profile` + `city_compass` (compact) | `!!ctx.tenant.ags && !!ctx.tenant.coverage` | profile |
| `ort_amtstraeger` | `{ amt?: "buergermeister" \| "vorsitz" \| "amtsdirektor" }` | `office_holders` | same | profile |
| `ort_vergleich` | `{ indikatoren?: string[] (max 5) }` | `similar_places`, then `compare_municipalities` when indicators are given | same | profile |
| `ort_energie` | `{}` | `energy_indicators` + `heat_planning` | `coverage.energy` | profile |
| `rat_suche` | `{ suchbegriff: string (2–80), von?: ISO date, bis?: ISO date }` | `council_search` (`include_case_history: true`), then `search_passages` when no matches | `coverage.council && ctx.councilEnabled` | council |
| `rat_sitzungen` | `{ datum?: ISO date, gremium?: string (max 80) }` | `council_items` | `coverage.meetings && ctx.councilEnabled` | council |
| `rat_vorgang` | `{ vorgang_id: string (max 80) }` | `case_history` | `coverage.cases && ctx.councilEnabled` | council |

Every `execute`:
- Injects `ags: ctx.tenant.ags`.
- Shapes the output with `shapeOutput` (`apps/web/src/lib/roebel-data/shape`) to ≤ 4k chars, keeping the preamble line.
- Calls `ctx.emitPart(stadtstackSourcesPart(sources))` when there are sources.
- Maps a failed result to German text:
  - `busy`: "Die Ortsdaten sind gerade ausgelastet, bitte gleich nochmal."
  - `unavailable`: "Die Ortsdaten sind gerade nicht abrufbar."
  - `turn_limit`: "Limit für Ortsabfragen in dieser Antwort erreicht, antworte mit dem, was du hast."
- Prefixes stale results with `"Stand: {fetchedAt date}. "`.
- `rat_*` outputs keep each step's status label (Vorlage / Empfehlung / Beschluss) as returned. Descriptions say: "Ein Titel ist kein Beschluss."

- [ ] **Step 1: Write the failing tests** (fake `callStadtstack` injected through a module-level setter `__setStadtstackCall(fn)` exported for tests only):
  - `tools ignore model-supplied ags` → `inputSchema.safeParse({ ags: "12064472" })` fails for every tool (Review Focus 1), and `execute` passes `ctx.tenant.ags` to the call
  - `council tools hidden for Röbel coverage` (`available` false)
  - `council tools hidden when councilEnabled is false`
  - `generic tenant without coverage offers no place tools`
  - `sources part emitted with titles and urls`
  - `busy maps to the German busy text`
  - `stale result is prefixed with Stand:`

- [ ] **Step 2: Run to see them fail.** Run: `cd apps/web && pnpm exec tsx --test src/lib/chat/harness/packs/place.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement `packs/place.ts`** and register it in `packs/index.ts`.

- [ ] **Step 4: Run the pack and registry tests.** Run: `pnpm exec tsx --test src/lib/chat/harness/packs/place.test.ts src/lib/chat/harness/registry.test.ts src/lib/chat/harness/packs/read-packs.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/chat/harness/packs/place.ts apps/web/src/lib/chat/harness/packs/place.test.ts apps/web/src/lib/chat/harness/packs/index.ts apps/web/src/lib/chat/harness/types.ts
git commit -m "feat(web): Stadtstack place tools for the chat agent"
```

### Task 5: `placeAgs` from the send body to the turn

**Files:**
- Modify: `apps/web/src/lib/chat/types.ts:220` (`SendMessageInput`), `apps/web/src/app/api/chat/threads/[id]/messages/route.ts:33-63` (`parseSendBody`), `apps/web/src/lib/chat/runtime.ts:140-165` (`BotTurnContext`), `:228` (`buildHarnessContext` call), `:397+` (`runUserTurn` passes it through)
- Test: `apps/web/src/lib/chat/send-body.test.ts` (export `parseSendBody` from a small module `apps/web/src/lib/chat/send-body.ts` and import it in the route, so it can be tested)

**Interfaces:**
- Consumes: `buildHarnessContext({ ..., placeAgs })`, `isPlaceAgentsEnabled` (Task 3; called inside `buildHarnessContext`, so the route stays unaware of flags).
- Produces: `SendMessageInput.placeAgs?: string`, `BotTurnContext.placeAgs?: string | null`.

Body rule: `placeAgs` absent/null → omitted; string matching `/^\d{8}$/` → set; anything else → error `"Ungültiger Ort."`. Continuation turns, routines and SMS/e-mail channels pass nothing (Röbel), as the spec says. `actions.ts:151` and `task-worker.ts` stay unchanged.

- [ ] **Step 1: Write the failing tests:** `placeAgs 13071107 is kept`, `placeAgs null is omitted`, `placeAgs "13071107x" returns Ungültiger Ort.`, `existing fields still parse` (one case with `partTypes` + `activeAccountId`).

- [ ] **Step 2: Run to see them fail.** Run: `cd apps/web && pnpm exec tsx --test src/lib/chat/send-body.test.ts`. Expected: FAIL.

- [ ] **Step 3: Move `parseSendBody` to `send-body.ts`, add `placeAgs`, thread it through `runUserTurn` → `BotTurnContext` → `buildHarnessContext`.**

- [ ] **Step 4: Run the tests and typecheck the web app.** Run: `pnpm exec tsx --test src/lib/chat/send-body.test.ts && pnpm exec tsc --noEmit -p .`. Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/chat/send-body.ts apps/web/src/lib/chat/send-body.test.ts apps/web/src/lib/chat/types.ts apps/web/src/lib/chat/runtime.ts "apps/web/src/app/api/chat/threads/[id]/messages/route.ts"
git commit -m "feat(web): chat send body carries the home town AGS to the agent"
```

### Task 6: `town-data` uses the shared bucket

**Files:**
- Modify: `apps/expo/supabase/functions/town-data/index.ts` (the in-function `MAX_REFRESHES_PER_MIN` guard)

**Interfaces:**
- Consumes: `stadtstack_take_tokens('town_data', 5)` (Task 1).

- [ ] **Step 1: Before a fresh refresh, call `admin.rpc('stadtstack_take_tokens', { p_bucket: 'town_data', p_n: 5 })`.** `false` → existing behaviour (stale cache, or 429). An RPC error (not migrated) → fall back to the current in-memory guard. Remove nothing else.

- [ ] **Step 2: Deploy via the Supabase MCP `deploy_edge_function` (verify_jwt false, as now) after Max sets `STADTSTACK_API_KEY`.** Verify: `curl -s "<project-url>/functions/v1/town-data?ags=13071107"` returns JSON with `blocks`. A second call within 12 h returns the cached row.

- [ ] **Step 3: Commit**

```bash
git add apps/expo/supabase/functions/town-data/index.ts
git commit -m "feat(expo): town-data draws from the shared Stadtstack quota"
```

### Task 7: Expo sends `placeAgs` (branch `feat/ortis-rebrand`, worktree `.worktrees/ortis-rebrand`)

**Files:**
- Modify: `.worktrees/ortis-rebrand/apps/expo/lib/chat/api.ts` (send body type at ~line 53 and the send call)

**Interfaces:**
- Consumes: `getPlacePrefsSnapshot()` from `lib/place-scope.ts` (`homeAgs`). The server contract is Task 5.

- [ ] **Step 1: Add `placeAgs?: string` to the send body and set it to `getPlacePrefsSnapshot().homeAgs` when present.** No UI change: the existing `sources` part renderer shows the links.

- [ ] **Step 2: Typecheck only the changed file's project.** Run: `cd .worktrees/ortis-rebrand/apps/expo && NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit`. Expected: no new errors versus the baseline count.

- [ ] **Step 3: Commit on `feat/ortis-rebrand` and push.** Max runs the `ortis-preview` OTA himself.

```bash
git add apps/expo/lib/chat/api.ts
git commit -m "feat(expo): chat sends the Heimatort AGS for the place agent"
```

### Task 8: Neubrandenburg evaluation fixture (P2 gate)

**Files:**
- Create: `apps/web/scripts/place-agent-eval.mjs`, `apps/web/scripts/place-agent-eval/neubrandenburg.json`

**Interfaces:**
- Consumes: the deployed chat API with the flag allowlisted for a test wallet.

- [ ] **Step 1: Write `neubrandenburg.json`:** 20 entries `{ id, frage, kategorie: "rat" | "amt" | "zahl" | "falle", erwartet: string, quelle_url?: string }`. The split is 8 rat / 4 amt / 4 zahl / 4 falle, with expected answers taken by hand from the Neubrandenburg Ratsinfo pages and the Stadtstack responses.

- [ ] **Step 2: Write the script.** It sends each question to the chat API (test wallet, `placeAgs: "13071107"`) and writes a CSV `id, antwort, quellen, bewertung` with `bewertung` empty, for manual scoring. Scoring categories: correct / sourced / honest unknown / **invented decision**.

- [ ] **Step 3: Run it once against preview, score by hand, and record the result in the spec's §6.** Gate for P3: ≥ 16/20 correct and 0 invented decisions.

- [ ] **Step 4: Commit**

```bash
git add apps/web/scripts/place-agent-eval.mjs apps/web/scripts/place-agent-eval/
git commit -m "chore(web): evaluation set for the Neubrandenburg place agent"
```

---

## Rollout after the tasks (operational, Max)

1. Apply the Task 1 migration. Set `STADTSTACK_API_KEY` in Supabase and Vercel. Confirm Vercel deploys again.
2. `insert into app_settings (key, value) values ('place_agents_enabled', '<Max wallet, lowercase>')`. Leave `place_agents_council_enabled` with Max's wallet until Stadtstack answers STAD-107.
3. Test on the Pixel (`ortis-preview`) with Heimatort Neubrandenburg, then run Task 8.
4. P3 (all seeding/live places, value `'true'`) only after D4 (production quota) is settled.
