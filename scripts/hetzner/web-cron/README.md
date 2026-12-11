# Web crons on the Hetzner node

Eleven schedules used to live in `apps/web/vercel.json`. Hobby Vercel accounts
reject any cron that runs more than once per day, so those jobs now run here,
on the relay node (see `docs/STATE_OF_THE_NETIZEN_NODE.md`). The runner is installed to
`/usr/local/lib/roebel-web-cron/`, not under `/opt/netizen/roebel/`: `netizen up`
rsyncs that bundle dir with `--delete` and would erase it.
Daily and weekly crons stay on Vercel until the cutover in
[`docs/hetzner-deploy.md`](../../../docs/hetzner-deploy.md). The opt-in timers
for those schedules live in `deploy/hetzner/` and do nothing unless
`ENABLE_DAILY_CRONS=1`, so they cannot double-run beside Vercel.

Each timer starts `roebel-web-cron@<job>.service`, which runs
`roebel-web-cron.sh`. The script sends the method the route implements.
Ten routes require `Authorization: Bearer $CRON_SECRET` (what Vercel Cron
sent). `GET /api/coordinator/chain-listener` does not check the header; the
script sends it anyway and the route was left unchanged because a plain GET
already works.

The secret is read from `/etc/roebel/web-cron.env` (root, mode 600), not from
the compose `.env`. curl's `--max-time` is the route `maxDuration` plus 15
seconds (315s where the route uses the Hobby default of 300s). systemd
`TimeoutStartSec=330` is the backstop. A timer that elapses while its service
is still active does not start a second copy, and the script holds a
non-blocking `flock` and exits 0 if it loses it. stdout and stderr go to
journald (`SyslogIdentifier=roebel-web-cron`). Calendars are UTC, matching
Vercel.

| Timer instance | Was | OnCalendar (UTC) | Request |
|---|---|---|---|
| `chat-tasks` | `* * * * *` | `*-*-* *:*:00` | `GET /api/chat/cron/tasks` |
| `chat-persona` | `* * * * *` | `*-*-* *:*:00` | `GET /api/chat/cron/persona` |
| `chain-listener` | `*/5 * * * *` | `*-*-* *:0/5:00` | `GET /api/coordinator/chain-listener` (bearer not checked) |
| `chat-routines` | `*/5 * * * *` | `*-*-* *:0/5:00` | `GET /api/chat/cron/routines` |
| `vorhaben` | `*/5 * * * *` | `*-*-* *:0/5:00` | `GET /api/cron/vorhaben` |
| `credentials-sync` | `*/5 * * * *` | `*-*-* *:0/5:00` | `GET /api/cron/credentials-sync` |
| `credentials-badges` | `*/5 * * * *` | `*-*-* *:0/5:00` | `GET /api/cron/credentials-badges` |
| `attester-tasks` | `*/5 * * * *` | `*-*-* *:0/5:00` | `GET /api/cron/attester-tasks` |
| `passkey-recovery-alerts` | `*/10 * * * *` | `*-*-* *:0/10:00` | `GET /api/passkey/recovery-alerts` |
| `event-requests` | `10 * * * *` | `*-*-* *:10:00` | `GET /api/cron/event-requests` |
| `dev-tickets-triage` | `0 */6 * * *` | `*-*-* 00/6:00:00` | `GET /api/dev-tickets/triage` |

`passkey-recovery-alerts` returns HTTP 503 until `PASSKEY_EMAIL_ENABLED` or
`PASSKEY_PUSH_ALERTS_ENABLED` is `1` and `PASSKEY_EMAIL_STORE=supabase`. Until
then that unit fails on purpose. `systemctl disable --now
roebel-web-cron-passkey-recovery-alerts.timer` silences it.

## Install

On the node, as root, after this commit is on the machine (a checkout or a
copy of this directory):

```bash
sudo bash scripts/hetzner/web-cron/install.sh
# first run writes /etc/roebel/web-cron.env and stops
sudoedit /etc/roebel/web-cron.env    # set CRON_SECRET, mode stays 600
sudo bash scripts/hetzner/web-cron/install.sh
```

Enable the timers only after the production deployment that deletes these
crons from `vercel.json` is live. Enabling earlier runs each job twice
(Vercel and this node). Between that deployment and `enable --now`, the jobs
do not run.

## Verify

```bash
systemctl start roebel-web-cron@chain-listener.service
journalctl -u roebel-web-cron@chain-listener.service -n 40 --no-pager
systemctl list-timers 'roebel-web-cron-*' --no-pager
systemd-analyze calendar --iterations=3 '*-*-* *:0/5:00'
```

A healthy run logs `http=200`. `http=401` means `CRON_SECRET` does not match
Vercel production.

## Rollback

```bash
for unit in /etc/systemd/system/roebel-web-cron-*.timer; do
  systemctl disable --now "$(basename "$unit")"
done
rm -f /etc/systemd/system/roebel-web-cron@.service \
      /etc/systemd/system/roebel-web-cron-*.timer
systemctl daemon-reload
# optional: rm -rf /usr/local/lib/roebel-web-cron /etc/roebel/web-cron.env
```

Putting the sub-daily expressions back into `apps/web/vercel.json` fails the
next Hobby deploy. Leave them out unless the Vercel team is on Pro again.
