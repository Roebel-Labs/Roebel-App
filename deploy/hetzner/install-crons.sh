#!/usr/bin/env bash
# Install the daily web crons and the coordinator finalize timer.
# Idempotent. Run as root from a checkout of this repo:
#   sudo bash deploy/hetzner/install-crons.sh
#
# Copies runners to /usr/local/lib/roebel-hetzner/ (outside /opt/netizen,
# which `netizen up` rsyncs with --delete). Timers are enabled only after
# the matching secret is no longer the placeholder. ENABLE_DAILY_CRONS and
# ENABLE_COORDINATOR_CRON still default off, so an enabled timer exits 0
# without calling the route until the flag is flipped in the env file.

set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "install-crons.sh must run as root" >&2
  exit 1
fi

here=$(cd "$(dirname "$0")" && pwd)
install -d -m 755 /usr/local/lib/roebel-hetzner /etc/roebel
install -m 755 "$here/bin/roebel-daily-cron.sh" /usr/local/lib/roebel-hetzner/roebel-daily-cron.sh
install -m 755 "$here/bin/roebel-coordinator-cron.sh" /usr/local/lib/roebel-hetzner/roebel-coordinator-cron.sh

install -m 644 "$here/systemd/roebel-daily-cron@.service" /etc/systemd/system/roebel-daily-cron@.service
install -m 644 "$here/systemd/roebel-coordinator-cron.service" /etc/systemd/system/roebel-coordinator-cron.service
install -m 644 "$here/systemd/roebel-stack.service" /etc/systemd/system/roebel-stack.service
for timer in "$here"/systemd/roebel-daily-cron-*.timer "$here"/systemd/roebel-coordinator-cron.timer; do
  install -m 644 "$timer" "/etc/systemd/system/$(basename "$timer")"
done

write_env_if_missing() {
  local dest="$1" src="$2"
  if [[ ! -f "$dest" ]]; then
    install -m 600 "$src" "$dest"
    echo "Wrote $dest (mode 600). Edit it, then re-run install-crons.sh."
  fi
  chmod 600 "$dest"
  chown root:root "$dest"
}

write_env_if_missing /etc/roebel/daily-cron.env "$here/env/daily-cron.env.example"
write_env_if_missing /etc/roebel/coordinator-cron.env "$here/env/coordinator-cron.env.example"

systemctl daemon-reload

enable_if_ready() {
  local file="$1" key="$2" unit_glob="$3"
  local value
  value=$(sed -n "s/^${key}=//p" "$file" | head -n 1 || true)
  if [[ -z "$value" || "$value" == "replace-me" ]]; then
    echo "${key} in ${file} is still empty or 'replace-me'. ${unit_glob} not enabled."
    return 0
  fi
  local timer
  for timer in /etc/systemd/system/${unit_glob}; do
    systemctl enable --now "$(basename "$timer")"
  done
}

enable_if_ready /etc/roebel/daily-cron.env CRON_SECRET 'roebel-daily-cron-*.timer'
enable_if_ready /etc/roebel/coordinator-cron.env FINALIZE_TOKEN 'roebel-coordinator-cron.timer'

echo
echo "Timers (flags still gate the HTTP calls):"
systemctl list-timers 'roebel-daily-cron-*' 'roebel-coordinator-cron.timer' --no-pager || true
echo
echo "Stack unit is installed but not enabled. After /opt/roebel is the checkout:"
echo "  systemctl enable --now roebel-stack.service"
