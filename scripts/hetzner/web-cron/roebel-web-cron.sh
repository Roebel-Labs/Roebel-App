#!/usr/bin/env bash
# Call one former Vercel cron on https://www.roebel.app.
#
# systemd: roebel-web-cron@.service, instance name = the job id below.
# A second start while this job is running takes the lock and exits 0, so
# timers do not overlap and a long run is not a failed unit.
#
# Auth: every route except chain-listener requires
#   Authorization: Bearer $CRON_SECRET
# which is what Vercel Cron sent. chain-listener does not check the header;
# it is still sent. The secret is read from the environment
# (EnvironmentFile=/etc/roebel/web-cron.env, mode 600, root). It is written
# into a mode-600 curl config, not onto the process command line.
#
# Exit 0: HTTP 2xx, or this job was already running.
# Exit 1: missing config, curl error, timeout, or a non-2xx response.
# stdout/stderr go to journald (the unit does not set StandardOutput).

set -uo pipefail

BASE="${CRON_BASE_URL:-https://www.roebel.app}"
BASE="${BASE%/}"

usage() {
  echo "usage: roebel-web-cron.sh <job>" >&2
  echo "jobs: chat-tasks chat-persona chain-listener chat-routines vorhaben credentials-sync credentials-badges attester-tasks passkey-recovery-alerts event-requests dev-tickets-triage" >&2
  exit 1
}

[[ "${1:-}" ]] || usage
JOB="$1"

# job id, same as the systemd instance: method, path, curl --max-time.
# max-time is the route's maxDuration (or the Hobby default of 300s when the
# route does not set one) plus 15s for the connection.
case "$JOB" in
  chat-tasks)                METHOD=GET; PATH_=/api/chat/cron/tasks;              MAX_TIME=315 ;;
  chat-persona)              METHOD=GET; PATH_=/api/chat/cron/persona;            MAX_TIME=315 ;;
  chain-listener)            METHOD=GET; PATH_=/api/coordinator/chain-listener;   MAX_TIME=315 ;;
  chat-routines)             METHOD=GET; PATH_=/api/chat/cron/routines;           MAX_TIME=315 ;;
  vorhaben)                  METHOD=GET; PATH_=/api/cron/vorhaben;                MAX_TIME=75 ;;
  credentials-sync)          METHOD=GET; PATH_=/api/cron/credentials-sync;        MAX_TIME=75 ;;
  credentials-badges)        METHOD=GET; PATH_=/api/cron/credentials-badges;      MAX_TIME=75 ;;
  attester-tasks)            METHOD=GET; PATH_=/api/cron/attester-tasks;          MAX_TIME=75 ;;
  passkey-recovery-alerts)   METHOD=GET; PATH_=/api/passkey/recovery-alerts;      MAX_TIME=75 ;;
  event-requests)            METHOD=GET; PATH_=/api/cron/event-requests;          MAX_TIME=135 ;;
  dev-tickets-triage)        METHOD=GET; PATH_=/api/dev-tickets/triage;           MAX_TIME=75 ;;
  *) usage ;;
esac

if [[ -z "${CRON_SECRET:-}" ]]; then
  echo "roebel-web-cron: CRON_SECRET is empty (EnvironmentFile /etc/roebel/web-cron.env)" >&2
  exit 1
fi
case "$CRON_SECRET" in
  *\"*|*[$'\n\r\t ']*)
    echo "roebel-web-cron: CRON_SECRET contains whitespace or a double quote; refusing to write the curl config" >&2
    exit 1
    ;;
esac
case "$BASE" in
  https://*) ;;
  *)
    echo "roebel-web-cron: CRON_BASE_URL must be https" >&2
    exit 1
    ;;
esac

LOCK_DIR="${ROEBEL_CRON_LOCK_DIR:-/run/lock}"
mkdir -p "$LOCK_DIR"
exec 9>"${LOCK_DIR}/roebel-web-cron-${JOB}.lock"
if ! flock -n 9; then
  echo "roebel-web-cron: ${JOB} is already running; skipping"
  exit 0
fi

cfg=$(mktemp)
body=$(mktemp)
cleanup() { rm -f "$cfg" "$body"; }
trap cleanup EXIT
chmod 600 "$cfg"
printf 'header = "Authorization: Bearer %s"\n' "$CRON_SECRET" >"$cfg"
printf 'header = "Accept: application/json"\n' >>"$cfg"
printf 'header = "User-Agent: roebel-web-cron"\n' >>"$cfg"

url="${BASE}${PATH_}"
echo "roebel-web-cron: ${METHOD} ${url} (max-time ${MAX_TIME}s)"

http=$(
  curl --config "$cfg" \
    --silent --show-error \
    --connect-timeout 15 \
    --max-time "$MAX_TIME" \
    --request "$METHOD" \
    --output "$body" \
    --write-out '%{http_code}' \
    "$url"
) || curl_rc=$?
curl_rc=${curl_rc:-0}

# journald: status and a short body. Never the secret (it is only in the config file).
preview=$(head -c 2000 "$body" 2>/dev/null || true)
echo "roebel-web-cron: ${JOB} curl=${curl_rc} http=${http:-000}"
if [[ -n "$preview" ]]; then
  printf '%s\n' "$preview"
fi

if [[ "$curl_rc" -ne 0 ]]; then
  exit 1
fi
case "$http" in
  2??) exit 0 ;;
  *) exit 1 ;;
esac
