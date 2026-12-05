# Organiser profiles: AI-run until claimed (Ortis)

**Date:** 2026-12-05 · **Status:** approved by Max in chat ("A", "implement") · **Branches:** web on `main`, app on `feat/ortis-rebrand`

## Why

Ortis town agents crawl public events for pilot towns (Neubrandenburg, Büchen, Strausberg). The events show an
organiser name ("Theater und Orchester Neubrandenburg/Neustrelitz", "NABU Büchen") but no profile behind it, so they
feel scraped, not native. Max wants every organiser to have a real-feeling profile that an AI agent looks after until
the real organiser claims it. Claiming is meant to be **the biggest onboarding funnel for organisers**: they find a
populated profile with followers and waiting questions instead of an empty form. Later step (separate project): ticket
selling through Mollie for claimed organisers.

## Goals

- One profile per crawled organiser and place, created automatically, events linked to it.
- Profile picture = the organiser's real logo from their own website; banner = collage of their own event images
  (AI banner later, optional).
- The profile is visibly marked as auto-created and looked after by an AI agent with a human-sounding character name
  and character picture (Stine, Klaas, Ida, Otto, Fritz, Mari, Einar, Lilo, Olli — never Pilzi/Wolke/Lumi/Eiko, never
  "Ortis-Assistent"). One character per profile, fixed.
- People can write to the profile; the agent answers from known data (events, dates, prices, ticket links). Questions it
  cannot answer are kept for the organiser.
- "Bist du das? Profil übernehmen": the claimant gets a confirmation link at the email address the organiser publishes on
  its own website / Impressum (Max chose option A). Confirming makes them owner; the auto-created label and the agent
  disappear (owner can keep the agent as assistant later).

## Non-goals (this iteration)

- Ticket selling (next project, builds on Stripe Connect on main + Mollie M1 on `feat/mollie-m1`).
- Restaurants/places from mvp.de (fourth project, same pattern).
- Manual-review claim path (B) — only if email cannot be found; for now no email → no claim button, "Kontakt
  aufnehmen" hint instead.
- AI-generated banners.
- neubrandenburg.de calendar: it loads its dates by script (IKISS datepicker), the server HTML has none; needs a
  browser-rendered fetch. Deferred.

## Anti-goals

- Impersonation: nothing may look like the organisation itself speaks. The agent always speaks as itself
  ("Ich bin Stine und kümmere mich um dieses Profil, bis NABU Büchen es selbst übernimmt").
- Copying third-party texts or photos (standing rule "always legally safe"): facts only, own wording, source links;
  logo/images from the organiser's own site.
- Unclaimed profiles appearing in the live Röbel app (follow suggestions, org lists, map, DMs scoping).
- Sending email to anyone who did not ask: the claim email only goes out when a person presses "Profil übernehmen" in the
  app, to the address published by the organiser.

## Approaches (decided: A)

- **A — unclaimed profiles are normal `accounts` rows (chosen).** New `claim_status` on accounts; the agent is a
  `chat_bots` row. Claiming = status flip + owner membership, so events dashboard, analytics, map, tickets work at once.
  Risk: the live Röbel app lists accounts → central filter needed.
- B — separate shadow-organiser table converted on claim. Rejected: duplicate screens, data move on claim, less native.
- On-chain OrgRegistry (NSP-14) as the start: rejected, meant for verified organisations; claimed orgs can go there later.

## Design

**Data (one migration).** `accounts.claim_status text not null default 'claimed' check in ('claimed','unclaimed')`,
`accounts.agent_character text` (character id), `accounts.website_url text`, `accounts.claim_email text` (published
address, service-role only via a view/RLS — not exposed to clients), `accounts.source_url text`. Table `account_claims`
(id, account_id, claimant_wallet, email, token_hash, status pending/confirmed/expired, created_at, expires_at,
confirmed_at), service-role only. Table `account_agent_questions` (id, account_id, asker_wallet, question, answered bool,
created_at) for the "N Fragen warten" hook.

**Creation (web crawler).** After seeding events for a non-Röbel place: for each distinct `organizer` name that is not
the source itself, find-or-create an unclaimed org account in that place (match by normalised name + place_ags), random
character from the allowed list, set `events.account_id`. Enrichment (same run, time-boxed): find the organiser's own
website (event page links to a non-aggregator host, else skip), take logo (`apple-touch-icon` / `og:image` / largest
`icon`), Impressum/Kontakt email (`mailto:` or text on `/impressum`, `/kontakt`), address. Aggregators (mvp.de,
eventim, reservix, google) never count as the organiser's site.

**Röbel filter.** Every list/suggestion of org accounts used by the Röbel app excludes `claim_status = 'unclaimed'`
(exact places from the code survey). Unclaimed accounts are always non-Röbel place_ags anyway.

**Claim.** App: "Profil übernehmen" (signed-in) → `POST /api/claims/start` (signed wallet request, same scheme as tickets/
org-membership) → server creates `account_claims` row, emails a link `https://www.roebel.app/claim/<token>` to the
published address (masked in the app: "Wir schicken einen Link an i***@nabu-buechen.de"). Link page confirms → status
claimed, claimant becomes owner in the existing org membership table, agent off. Expiry 72 h, one pending claim per
account, rate limit per wallet.

**Agent.** The profile page shows the character card ("Stine kümmert sich um dieses Profil"). Messages to an unclaimed
profile go to the agent: answers come from the account's events and facts; unanswered questions are stored. Built on the
existing chat/agent infrastructure (details from the code survey).

**App (Ortis branch).** Org profile: banner (cover_url or collage of the account's event images), logo/initials,
auto-created label + agent card + claim button; event page organiser row links to the profile.

## Left to the builder

Exact org-membership table/roles, which chat rail the agent answers on, the email provider call, matching thresholds,
UI details within the Ortis design rules (no shadows, stone greys, one primary CTA).
