#!/usr/bin/env bash
# Install the web-cron units on the Hetzner node. Idempotent.
# Run as root, from this directory or via an absolute path:
#   sudo bash scripts/hetzner/web-cron/install.sh
#
# Copies the runner to /usr/local/lib/roebel-web-cron/ (outside the netizen
# bundle dir: `netizen up` rsyncs /opt/netizen/roebel/ with --delete and would
# erase it), the units to
# /etc/systemd/system/, and creates /etc/roebel/web-cron.env (mode 600)
# from the example only when that file does not exist yet.
# Timers are enabled only after CRON_SECRET is not the placeholder.

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "install.sh must run as root" >&2
  exit 1
fi

here=$(cd "$(dirname "$0")" && pwd)
install -d -m 755 /usr/local/lib/roebel-web-cron
install -m 755 "$here/roebel-web-cron.sh" /usr/local/lib/roebel-web-cron/roebel-web-cron.sh
install -d -m 755 /etc/roebel
install -m 644 "$here/systemd/roebel-web-cron@.service" /etc/systemd/system/roebel-web-cron@.service
for timer in "$here"/systemd/roebel-web-cron-*.timer; do
  install -m 644 "$timer" "/etc/systemd/system/$(basename "$timer")"
done

if [[ ! -f /etc/roebel/web-cron.env ]]; then
  install -m 600 "$here/web-cron.env.example" /etc/roebel/web-cron.env
  echo "Wrote /etc/roebel/web-cron.env (mode 600) from the example."
  echo "Set CRON_SECRET to the Vercel production value, then re-run install.sh."
  exit 0
fi
chmod 600 /etc/roebel/web-cron.env
chown root:root /etc/roebel/web-cron.env

secret=$(sed -n 's/^CRON_SECRET=//p' /etc/roebel/web-cron.env | head -n 1 || true)
if [[ -z "$secret" || "$secret" == "replace-me" ]]; then
  echo "CRON_SECRET in /etc/roebel/web-cron.env is still empty or 'replace-me'." >&2
  echo "Units are installed. Timers were not enabled." >&2
  exit 1
fi

systemctl daemon-reload
for timer in "$here"/systemd/roebel-web-cron-*.timer; do
  systemctl enable --now "$(basename "$timer")"
done
systemctl list-timers 'roebel-web-cron-*' --no-pager
