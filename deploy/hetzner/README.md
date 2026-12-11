# Hetzner

Caddy, the web image, and opt-in profiles for `roebel-id`, `ortis-id`, and
the MACI coordinator. Step-by-step setup, the cutover order, and the rollback
to Vercel and Fly are in [`docs/hetzner-deploy.md`](../../docs/hetzner-deploy.md).

`docker compose up -d` starts Caddy and web only. Identity and the coordinator
stay off until `--profile identity` or `--profile coordinator`.

Daily cron timers do nothing unless `ENABLE_DAILY_CRONS=1`. The coordinator
finalize timer does nothing unless `ENABLE_COORDINATOR_CRON=1`. Both default
off so they cannot run beside Vercel Cron or the GitHub Action.
