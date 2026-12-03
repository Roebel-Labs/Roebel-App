# Ortis rebrand + place onboarding (Expo) — spec & plan

Date: 2026-12-03 · Branch: `feat/ortis-rebrand` (worktree `.worktrees/ortis-rebrand`) · App: `apps/expo` only.
Decided with Max: own branch + own preview build (main / production stay Röbel until he merges);
keep bundle ID/package `com.maxbrych.roebelonchain`; tenancy = place selection saved to the profile
(content is NOT region-filtered yet); one builder, no per-task reviewer agents.

## Hard rules (do not break)

- NEVER change: bundle ID / package, signing, scheme order (`'roebel'` stays first — thirdweb
  `redirectUrl`), thirdweb `inAppWallet`/`smartAccount` config or clientId, SecureStore/AsyncStorage
  keys for sessions or cached users. A logout on update is unacceptable.
- Styling: `StyleSheet.create()` + `useTheme()`. NO NativeWind. Code identifiers English, UI German.
- Ortis UI rules: no drop shadows anywhere new (1px border instead), warm stone greys (never bluish
  slate), exactly ONE primary (black) CTA per screen.
- Never show wallet addresses. Röbel Münzen is not called a "Währung"/"CRC".
- Mid-iteration skip full `tsc`; run a targeted typecheck at the end (`reference_expo_tsc_oom`: use
  `NODE_OPTIONS=--max-old-space-size=8192`). Disk is tight (~6 GB free): check `df -h /` before big
  downloads/installs.
- Commit with pathspecs on `feat/ortis-rebrand` only (`git commit -- <paths>`), never a bare index
  commit. Push the branch. Do NOT run `eas build` / `eas update` — the orchestrator does that.

## 1. Rebrand Röbel → Ortis

1. `app.config.ts`: `name: 'Ortis'` (display name). Keep slug, scheme list, IDs. iOS
   `CFBundleDisplayName` follows `name`; check any `infoPlist` strings / permission texts that say
   "Röbel App" → "Ortis".
2. Icon = Ortis Studio mark (black mark on white). Source: `git show feat/ortis-studio-desktop:apps/studio/src/assets/logo.svg`
   (vector) and `.../apps/studio/build/icon.png` (1024). Generate with `sharp` (in the pnpm store):
   `assets/images/icon.png` (1024 opaque white bg, mark ~62 % width, iOS), `adaptive-icon.png`
   (black mark on transparent, inside the 66 % safe zone; adaptive `backgroundColor: '#FFFFFF'`),
   splash image (black mark, white background, light + dark variant if the splash config has one),
   `notification-icon.png` (white silhouette on transparent) + notification `color: '#000000'`,
   web favicon of the Expo app if present. `AnimatedSplash.tsx` must still line up with the native splash.
3. Alternate icons (`expo-alternate-app-icons`, `lib/chat-plus/app-icon.ts`, `APP_ICONS`): replace the 6
   Röbel variants with Ortis variants of the same mark, e.g. `default` (black on white), `nacht`
   (white on black), `stein` (black on stone #E7E5E4), `sand` (#EDE4D3), `wald` (white on #2F4A3A),
   `see` (white on #1F3B57), `abend` (white on #7A3E2B). Generate `<id>.png` (1024, opaque) and
   `<id>-fg.png` (adaptive fg) + update the adaptive background map in app.config.ts. Expose the picker
   not only in chat extras but also in **Profil → Darstellung → App-Symbol** (grid of icon tiles,
   current one ringed; "Nur in neueren App-Versionen" hint when `appIconsSupported` is false).
4. User-facing brand strings: "Röbel App", "Röbel-App", "RöbelApp", "die App Röbel" etc. → "Ortis".
   KEEP "Röbel" where it means the town/tenant (Röbel/Müritz, Röbel Münzen, "Machs in Röbel",
   Stadt Röbel, org names, place data). When unsure, leave it and list it in the report. No changes to
   URLs/domains (roebel.app links keep working) and no DB/table renames.

## 2. Primary colour → black

- `constants/theme.ts`: light `primary '#000000'`, `primaryForeground '#FFFFFF'`, `primaryLight` →
  stone `#F5F5F4`; dark `primary '#FFFFFF'`, `primaryForeground '#0C0A09'`, `primaryLight '#292524'`.
  Re-check any token derived from navy (links, tab active tint, focus, chips, toggles, badges) and
  set stone/black equivalents. Grey tokens: move bluish slate values to stone (`#78716C` muted,
  `#E7E5E4` border, `#F5F5F4` surface) if they are blue-tinted.
- `packages/design-tokens` only if Expo actually imports navy from there.
- ~67 files hardcode `#00498B` / navy variants (`#194383`, `#E4F2FF` …): replace with
  `colors.primary` / `colors.primaryLight` (or black where outside a themed component). Grep
  afterwards: zero navy hex left in `apps/expo/{app,components,constants,context,lib}` except
  intentional tenant artwork (document exceptions).

## 3. New welcome screen (`app/welcome/index.tsx`, logged-out variant + logged-in "Loslegen")

Layout like Max's reference (design 1), restyled for Ortis:
- Top ~58 % full-bleed photo `assets/images/onboarding/hero.jpg` (provided by the orchestrator,
  Sony-Alpha reportage style). Subtle bottom gradient for legibility (no shadow).
- Headline centred over the photo's lower part: **"Menschen lokal verbinden"** in
  `MonaSansSemiCondensed-Bold`, white, ~40–44 pt, tight leading, uppercase like the reference;
  underline sub-line "Sicher & vertrauenswürdig".
- Ortis mark in a 64 pt black circle (white mark) overlapping the photo edge.
- Below: "Registrieren" title, then the EXISTING auth options restyled (Google = outlined pill,
  e-mail = text link, passkey entry stays where the current logic puts it), "Schon dabei? Anmelden",
  terms/privacy line with underlined links. Keep all existing auth logic, gates
  (`isPasskeySurfaceAllowed`, `deferWelcomeWizard`) and "Erst mal umsehen" behaviour unchanged —
  restyle only. Entry animation: photo fades/scales 1.04→1, headline words rise + unblur in sequence.

## 4. Onboarding wizard (logged in) — creative, simple, UX first

Replaces the current `name` step and runs BEFORE the existing `role` / `citizen-data` / `follow` /
`consent` steps (keep those as they are; `role`/`citizen-data` only make sense for Röbel — show them
only when the chosen Heimatort is Röbel (AGS 13071131?) or keep current gating if simpler; document).
Shared shell: back circle button left, step dots or "Schritt n von m", "Weiter" = the single black CTA,
"Überspringen" as text where optional. Every animation in Reanimated 4 (UI thread), haptics
(`expo-haptics` selection) on snaps. Respect reduced-motion (`useReducedMotion`) → fades only.

New steps (files under `app/welcome/`, components under `components/onboarding/`):

1. **Name** (`name.tsx` rewrite) — no classic input box. A huge light-stone placeholder
   "Dein Name" (MonaSansSemiCondensed-Bold ~48 pt, `#D6D3D1`); tapping it turns it into an inline
   `TextInput` with the same typography, caret visible, typed letters fade+rise in; placeholder
   blurs out. Prefill from the existing profile. Apple users: keep the current skip rule.
2. **Geburtstag** (`birthday.tsx`) — design 5: left column "GEBOREN AM" label + stacked big
   month name / day / year where the active part is dark and the others light; right side a vertical
   wheel (Reanimated FlatList/ScrollView snap) whose off-centre items scale down, fade and blur
   (expo-blur or opacity+scale stack — must be smooth on Android). Tap month/day/year on the left to
   switch which wheel is active. "26 Jahre alt" counts up/down with animated numbers. Optional
   ("Überspringen"). Store only if the user confirms. Check whether `users` already has a birth-date
   column; else add `birth_date date` (see §6).
3. **Land** (`country.tsx`) — default **Deutschland** preselected; screen shows the design-2 wheel
   (flags as emoji in circles, centred item big + sharp, others smaller + blurred, arrow marker,
   bottom pill "Deutschland · Bundesländer: 16"). Only DE is active; AT/CH/others visible but greyed
   with "bald". Most users just tap Weiter.
4. **Bundesland** (`state.tsx`) — designs 3/4: country row ("Land · Deutschland", "Ändern" pill
   → back to step 3), label "BUNDESLAND", huge state name that cross-fades with blur when it changes,
   sub-line "Hauptstadt · n Gemeinden" where n animates as a counting number, and a horizontal arc
   carousel of circular landmark photos (centre one big + sharp with name, neighbours smaller, rotated
   along an arc, faded), a needle/dial line pointing at the centre and a ruler of ticks below that
   scrolls with the gesture. Snap per state, haptic tick per item. 16 photos in
   `assets/images/onboarding/states/<code>.jpg` (square, ~600 px, provided by the orchestrator;
   codes: bw by be bb hb hh he mv ni nw rp sl sn st sh th). Default selection: Mecklenburg-Vorpommern
   unless a cached coarse location says otherwise (never prompt for location here).
5. **Heimatort** (`hometown.tsx`) — design 6 search UX: search pill at top with live results;
   empty state shows "In deinem Bundesland" (largest Gemeinden of the chosen state) and "Beliebte Orte".
   Data: bundled `assets/data/gemeinden-de.json` — all German Gemeinden with
   `[ags, name, stateCode, lat, lng, population]` (compact arrays). Source: Destatis GV-ISys
   "Gemeindeverzeichnis – Auszug" (xlsx/csv, has coordinates + population; Datenlizenz Deutschland 2.0
   — add attribution in the app's Lizenzen/Impressum list and in `docs/`). Build it with a script in
   `apps/expo/scripts/build-gemeinden.mjs` (script committed, raw download NOT committed). Search:
   case/umlaut-insensitive (ä→a, ß→ss), prefix > word-prefix > substring, then by population; load the
   JSON lazily (`require` inside the screen). Highlight the matched letters.
6. **Mein Gebiet** (`region.tsx`) — design 6 map (`@rnmapbox/maps`, same style URL the app's map uses,
   light style): segmented "Umkreis | Zeichnen".
   - Umkreis: circle (turf-style polygon generated in JS, no new deps unless already present) around the
     Heimatort; bottom card "Dein Umkreis" with − / + round buttons and big animated km number
     (steps 5,10,15,20,30,50,75,100; default 15); camera fits the circle.
   - Zeichnen: map pan locks while drawing; finger draws a freehand line (screen points → coordinates
     via `getCoordinateFromView`, simplified with Douglas-Peucker, closed into a polygon) rendered as
     fill + outline in black/stone. Multiple areas: "Weiterer Bereich" pill; each area has a delete
     button (trash circle). An "×" floating button cancels the current stroke.
   - Then a summary card ("Mein Nachrichtengebiet: Umkreis 15 km / Auf der Karte gezeichnet (2 Bereiche)",
     "Hauptort: <name>" with pencil → hometown step) and CTA "Auswahl übernehmen".
7. **Interessen** (`interests.tsx`) — "Was interessiert dich?" grid of large toggle tiles mapped to the
   Erkunden blocks in `lib/explore-layout.ts` (`EXPLORE_BLOCKS`: events, Marktplatz, Mini-Apps,
   News, Mittagstisch …; read the registry, use each block's label/icon). ALL selected by default.
   Deselecting hides that block in the user's explore layout via the existing layout API
   (`explore.layout.v1`); `locked` blocks are shown as always-on and can't be toggled. Selected tile =
   black border + check; unselected = stone. Counter "8 von 9 ausgewählt" animates.

After the last new step, continue to the existing flow (role/citizen-data/follow/consent per the
current gating), then home. The wizard must be resumable: each step saves immediately.

## 5. Profile: change everything later

New screen `app/settings/place.tsx` (or under `account/`), linked from Profil/Einstellungen as
**"Mein Ort & Interessen"** (+ "Persönliche Daten" for name/birthday if not already editable):
rows for Name, Geburtstag, Land, Bundesland, Heimatort, Mein Gebiet, Interessen, App-Symbol — each
opens the same step component in an `editMode` (header "Fertig", no step dots, saves and goes back).
Reuse the step components; no duplicate implementations.

## 6. Data

- Supabase migration `supabase/migrations/<ts>_user_place_prefs.sql` (follow the location +
  naming of the latest migrations in the repo): table `user_place_prefs` (user id PK/FK matching how
  other per-user tables reference users — copy the RLS/ownership pattern of the most recent
  per-user table, e.g. follow graph / consent), columns `country text default 'DE'`,
  `state_code text`, `home_ags text`, `home_name text`, `home_lat double precision`,
  `home_lng double precision`, `region_mode text check (region_mode in ('radius','drawn'))`,
  `radius_km int`, `regions jsonb` (GeoJSON MultiPolygon or array of polygons), `interests text[]`,
  `updated_at timestamptz default now()`. Plus `birth_date date` on users if missing. Do NOT apply
  it — the orchestrator applies via the Supabase MCP. Also add the shape to the app's Supabase types
  if the app has generated types.
- Client: `lib/place-prefs.ts` (load/save, AsyncStorage mirror `place.prefs.v1` so it works offline
  and before the table exists — failures to write remotely must not block onboarding) + a small
  `usePlacePrefs()` hook.

## 7. Done =

- All steps navigable on device; targeted typecheck of touched files passes; `pnpm lint` in
  apps/expo has no new errors.
- `app.config.ts` evaluates (`npx expo config --type public | head`).
- Report back: files changed, any "Röbel" strings intentionally kept, navy exceptions, open
  questions, and anything that needs a native build vs OTA.
