# Hetzner deploy (web, then Fly)

The public site stays on Vercel until DNS moves. Fly stays the live host for
`roebel-id`, `ortis-id`, and the MACI coordinator until the cutover below.
Every Hetzner behavior in this repo is opt-in:

| Switch | Where | Off (Vercel / Fly, today) | On (this VPS) |
|---|---|---|---|
| `NEXT_OUTPUT=standalone` | set only inside `apps/web/Dockerfile` | Next serverless output | standalone Node server |
| `VERCEL` | set by Vercel, never here | Web Analytics script renders | script is omitted |
| `APP_ENV=production` | `env/web.env` | ignored while any `VERCEL*` var is set | mini-app subdomain publish, same as `VERCEL_ENV=production` |
| `SITE_URL` | `env/web.env` | ignored on Vercel | public origin for links |
| `ENABLE_DAILY_CRONS=1` | `/etc/roebel/daily-cron.env` | timer exits 0, no HTTP call | local crons replace Vercel Cron |
| `ENABLE_COORDINATOR_CRON=1` | `/etc/roebel/coordinator-cron.env` | timer exits 0 | local finalize replaces the GitHub Action |
| compose profile `identity` | `docker compose --profile identity` | not started | `roebel-id` and `ortis-id` |
| compose profile `coordinator` | `docker compose --profile coordinator` | not started | coordinator container |

No secret belongs in git. Env files under `deploy/hetzner/env/*.env` are
gitignored. The `*.env.example` files are placeholders.

Supabase stays where it is. This runbook does not move the database.

## What already runs on Hetzner

Sub-daily web crons (every minute, every 5 minutes, hourly) already run on
the relay node via `scripts/hetzner/web-cron/`. They call
`https://www.roebel.app`. After the web DNS cutover those calls land here
without a second copy, because those schedules were removed from
`apps/web/vercel.json` (Hobby cannot run them). Do not add them again.

The schedules still in `apps/web/vercel.json` are the daily and weekly ones
this directory's timers take over, and only after `ENABLE_DAILY_CRONS=1`.

## 1. Box

One VPS in Falkenstein, Nuremberg, or Helsinki. The coordinator proof step
peaks around 3 GB (`apps/coordinator/fly.toml` asks for 4 GB). The Next
production compile has OOM-killed an 8 GB builder; runtime is smaller, but
the box should have 16 GB if a tally and the site run together. Disk: the
coordinator image downloads about 1.5 GB of zkeys, plus the web image and
Caddy.

Put the git checkout at `/opt/roebel` (not under `/opt/netizen/roebel`, which
`netizen up` rsyncs with `--delete`).

```bash
sudo mkdir -p /opt/roebel
sudo chown "$USER" /opt/roebel
git clone https://github.com/Roebel-Labs/Roebel-App.git /opt/roebel
cd /opt/roebel/deploy/hetzner
```

Open 22, 80, and 443 on the Hetzner firewall. Do not publish 3000 or 8080.
Compose binds those to `127.0.0.1` only.

## 2. Web image

`NEXT_PUBLIC_*` values are inlined at `next build`. An image built without
them boots and then the browser has no Supabase URL. Two ways to bake them,
neither stores the values in git:

- On the VPS, export them in the shell (or in `deploy/hetzner/.env`, which
  git already ignores) and `docker compose build web`.
- Or set the same names as GitHub Actions **variables** (they are public in
  the client bundle) so `.github/workflows/docker-web.yml` bakes them into
  `ghcr.io/roebel-labs/roebel-app/web`. An image built before those
  variables exist is not a production image.

Server secrets (`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `SESSION_SECRET`,
…) stay runtime-only. Copy the Vercel production env into
`deploy/hetzner/env/web.env` and add the Hetzner keys from
`env/web.env.example`:

```bash
cp env/web.env.example env/web.env
chmod 600 env/web.env
# fill env/web.env from the Vercel project. Do not commit it.
```

Pull or build, then start Caddy and web. `WEB_HOSTS` must be a name whose
DNS already points at this box. Leave it as `localhost` until a staging name
does.

```bash
# staging name, A record already on this VPS
echo 'WEB_HOSTS=stage.roebel.app' >> .env
echo 'ACME_EMAIL=support@roebel.app' >> .env

docker compose pull web || docker compose build web
docker compose up -d
curl -fsS http://127.0.0.1:3000/ >/dev/null
```

`docker compose up` without `--profile` does not build or start identity or
the coordinator.

Boot persistence, after the checkout is at `/opt/roebel`:

```bash
sudo cp systemd/roebel-stack.service /etc/systemd/system/
sudo systemctl enable --now roebel-stack.service
```

The unit runs `docker compose up -d --no-build`. Build or pull before enabling it.

## 3. Daily crons

Timers match `apps/web/vercel.json` and run in UTC:

| Timer | Vercel schedule | Path |
|---|---|---|
| `mini-apps-reindex` | `0 5 * * *` | `GET /api/cron/mini-apps-reindex` |
| `mecky` | `0 6 * * *` | `GET /api/cron/mecky` |
| `store-metrics` | `0 7 * * *` | `GET /api/cron/store-metrics` |
| `story-outreach` | `0 8 * * *` | `GET /api/cron/story-outreach` |
| `foerder-outreach` | `0 9 * * *` | `GET /api/cron/foerder-outreach` |
| `event-radio` | `0 4 * * *` | `GET /api/cron/event-radio` |
| `event-sources` | `30 4 * * *` | `GET /api/cron/event-sources` |
| `workspace-sessions-gc` | `0 3 * * *` | `GET /api/cron/workspace-sessions-gc` |
| `app-update-draft` | `0 5 * * 4` | `GET /api/cron/app-update-draft` |
| `newsletter-draft` | `0 6 * * 5` | `GET /api/cron/newsletter-draft` |

```bash
sudo bash install-crons.sh
sudoedit /etc/roebel/daily-cron.env   # CRON_SECRET = Vercel production value
sudo bash install-crons.sh            # enables timers once the secret is real
```

`ENABLE_DAILY_CRONS` stays `0`. Each timer fires and the script exits 0
without an HTTP call. Vercel Cron keeps owning the schedule.

Vercel Cron calls the Vercel deployment directly. Moving DNS does **not**
stop it. Both sides write to the same Supabase. Turn the local flag on only
after Vercel crons are gone (remove the `crons` array in a later change and
deploy that to Vercel, or pause the Vercel project).

```bash
# /etc/roebel/daily-cron.env
ENABLE_DAILY_CRONS=1
sudo systemctl start roebel-daily-cron@mecky.service
sudo journalctl -u roebel-daily-cron@mecky.service -n 40 --no-pager
```

A healthy line is `http=200`. `http=401` means `CRON_SECRET` does not match
the web container.

## 4. Identity (`roebel-id`, `ortis-id`)

Same Dockerfile as Fly (`apps/roebel-id/Dockerfile`), two containers, two
env files. Do not reuse JWKS or `COOKIE_KEYS` across the two. Copy the Fly
secrets; the procedure in `apps/roebel-id/README.md` still describes what
each variable means.

```bash
cp env/roebel-id.env.example env/roebel-id.env
cp env/ortis-id.env.example env/ortis-id.env
chmod 600 env/roebel-id.env env/ortis-id.env
# paste the Fly secrets. Do not commit the files.

docker compose --profile identity build
docker compose --profile identity up -d
docker compose exec roebel-id node -e "fetch('http://127.0.0.1:3010/healthz').then(r=>process.exit(r.ok?0:1))"
docker compose exec ortis-id node -e "fetch('http://127.0.0.1:3010/healthz').then(r=>process.exit(r.ok?0:1))"
```

Leave Fly running. DNS for `id.roebel.app` and `id.ortis.app` stays on Fly
until the cutover. `fly.toml` and `fly.ortis.toml` are not deleted by this
change.

## 5. Coordinator

`apps/coordinator/Dockerfile` is the Fly image, including the zkey download.
The first `docker compose --profile coordinator build` is large and slow.
Copy Fly secrets into `env/coordinator.env`. Leave `COORDINATOR_PRIV` unset
(Shamir; see `docs/MACI_SHAMIR_OPERATIONS.md`).

```bash
cp env/coordinator.env.example env/coordinator.env
chmod 600 env/coordinator.env
docker compose --profile coordinator up -d --build
curl -fsS http://127.0.0.1:8080/healthz
```

The finalize timer is installed by `install-crons.sh`. It posts to
`127.0.0.1:8080` and does nothing until `ENABLE_COORDINATOR_CRON=1`.
Until then, `.github/workflows/coordinator-cron.yml` keeps waking
`https://roebel-maci-coordinator.fly.dev/finalize-pending` every 15 minutes.
`scan-and-finalize.js` is idempotent, but do not run both on purpose.

Attester browsers submit shares to `COORDINATOR_BASE_URL` in
`apps/web/src/lib/maci-config.ts`, which is the Fly host unless the web
image was built with `NEXT_PUBLIC_COORDINATOR_BASE_URL`. Server-side proxies
(`/api/coordinator/status`, `/api/coordinator/sessions`) read
`COORDINATOR_BASE_URL` at request time (`http://coordinator:8080` in
`env/web.env`). Set that only once the coordinator container is the one
that should open sessions. Leave the public build arg unset until
`coordinator.roebel.app` points here, or browsers will post shares at a name
that does not answer.

Proof files live in the `coordinator_proofs` volume, mounted at `/app/proofs`,
same path as the Fly volume.

## 6. Cutover

Do this in order. Stop if a check fails; the rollback section is the reverse.

1. Staging hostname points at the VPS. `https://<staging>` serves the site,
   a logged-in page that needs Supabase works, and Vercel still serves
   `www.roebel.app`.
2. Build a web image whose `NEXT_PUBLIC_*` match production. Confirm the
   browser bundle contains the Supabase URL (view source / a network call),
   not an empty string.
3. Remove Vercel Cron or pause the Vercel project, then set
   `ENABLE_DAILY_CRONS=1` and run one timer by hand (`http=200`).
4. Move `www.roebel.app` and `roebel.app` A/AAAA (or CNAME) to the VPS.
   Caddy obtains the certificate once the name points here. Set
   `WEB_HOSTS=www.roebel.app, roebel.app` if you are still on the default
   Caddyfile.
5. Watch Vercel runtime for a few minutes. It should go quiet. The
   sub-daily timers in `scripts/hetzner/web-cron/` now hit this box via
   `https://www.roebel.app`.
6. Identity: `docker compose --profile identity up -d`, then
   `CADDYFILE=./Caddyfile.services` in `.env`, `docker compose up -d`,
   then move `id.roebel.app` and `id.ortis.app` off Fly. Check
   `https://id.roebel.app/healthz`, `https://id.ortis.app/healthz`, and one
   real login on each issuer. Fly apps stay up but receive no traffic.
7. Coordinator: container healthy on `127.0.0.1:8080`. Point
   `coordinator.roebel.app` at the VPS (it is in `Caddyfile.services`).
   Rebuild the web image with
   `NEXT_PUBLIC_COORDINATOR_BASE_URL=https://coordinator.roebel.app` and
   set `COORDINATOR_BASE_URL=http://coordinator:8080` in `env/web.env`.
   Disable `.github/workflows/coordinator-cron.yml` (Actions → disable
   workflow), then `ENABLE_COORDINATOR_CRON=1`. Open one tally session and
   confirm a share submission reaches the new host before draining Fly.
8. Mini-app wildcard `*.roebel.site` stays on Vercel until Caddy has a
   DNS-01 module for that zone. `APP_ENV=production` makes publish emit
   `https://<slug>.roebel.site` the way `VERCEL_ENV=production` does today,
   so do not set it until those names resolve to this box (or keep the
   wildcard on Vercel and proxy it).

## 7. Rollback to Vercel and Fly

1. Point `www.roebel.app` and `roebel.app` back at Vercel. Certificates
   there are unchanged.
2. Set `ENABLE_DAILY_CRONS=0`. Restore the `crons` array if it was removed,
   and unpause the Vercel project. Vercel Cron is the owner again.
3. Point `id.roebel.app`, `id.ortis.app`, and `coordinator.roebel.app` back
   at Fly. Fly configs were not deleted, and the machines were left running.
4. Set `ENABLE_COORDINATOR_CRON=0` and re-enable the GitHub Action.
5. Redeploy the previous web image (or the Vercel deployment) so browsers
   submit shares to `https://roebel-maci-coordinator.fly.dev` again.
   Unset `COORDINATOR_BASE_URL` on the Vercel project if it was added; it
   is not set there today.
6. `docker compose --profile identity --profile coordinator stop` if the
   box should stop answering on those names. Leaving the containers stopped
   is enough; do not delete the proof volume until a tally on Fly has
   succeeded.

`fly.toml`, `fly.ortis.toml`, and `apps/coordinator/fly.toml` remain the
source for a `fly deploy` from those directories.

## 8. Verify the Vercel path did not move

- `next.config.mjs` sets `output: "standalone"` and `outputFileTracingRoot`
  only when `NEXT_OUTPUT=standalone`. Vercel does not set that variable.
  `apps/web/tests/hetzner-hosting.test.ts` imports the config both ways.
- `VercelAnalytics` renders `@vercel/analytics` only when `VERCEL` is set.
  Vercel sets it to `1`. Speed Insights is not a dependency of this app.
- `after()` from `next/server` replaces `@vercel/functions` `waitUntil` in
  the mini-app generate route. On Vercel, `after()` is implemented with
  `waitUntil`. The anthropic proxy already used `after()`.
- `resolveSiteOrigin` on any process with `VERCEL`, `VERCEL_ENV`, or
  `VERCEL_URL` set returns `NEXT_PUBLIC_SITE_URL` or
  `https://www.roebel.app`, and ignores `SITE_URL` and `APP_ENV`.
- `apps/web/vercel.json` crons are unchanged.

## Cost notes (figures that are already in the repo)

This PR does not pick a Hetzner SKU. Numbers below are copied from existing
docs, not a new quote.

| Item | Source | Figure |
|---|---|---|
| Coordinator machine left running on Fly | `apps/coordinator/fly.toml` | about $15/mo (the comment that rejected auto-stop) |
| One app box in the sovereign sketch | `docs/superpowers/specs/2026-07-25-hetzner-sovereign-infra-migration-design.md` §10 | about €50–100/mo |
| That sketch plus a GPU box and storage | same section | about €300–350/mo |

The GPU line is out of scope: Supabase, model hosting, and the GPU box do
not move here. `roebel-id` and `ortis-id` are each `min_machines_running = 1`
on Fly; the repo does not record their monthly price.

## Risks

- Building the web image needs several gigabytes of RAM. The same compile
  has been OOM-killed on Vercel's 8 GB builder. `docker-web.yml` uses
  `ubuntu-latest` (7 GB). If that job dies at the webpack step, rerun it
  on a larger runner or build on the VPS.
- An image pushed before the GitHub `NEXT_PUBLIC_*` variables are set is
  not a production image. Check the bundle before DNS moves.
- `output: "standalone"` traces `canvaskit.wasm` and the card-design fonts
  via `outputFileTracingIncludes`. If credential card rendering 500s on the
  VPS, those files did not land in the standalone trace. Vercel tracing is
  unchanged because `outputFileTracingRoot` is set only in the standalone
  branch.
- Wildcard `*.roebel.site` is not in the Caddyfile.
- The coordinator and a busy Next process share one kernel. A tally is the
  moment to watch memory.
- CI on `main` already fails in `@roebel/expo` lint (latest run
  [48522614540](https://github.com/Roebel-Labs/Roebel-App/actions/runs/48522614540),
  `react-hooks/static-components` in `CurrentWeatherCard.tsx`, 842 errors).
  That failure is older than this change.
