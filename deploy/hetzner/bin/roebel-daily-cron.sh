#!/usr/bin/env bash
# Call one daily/weekly web cron that still lives in apps/web/vercel.json.
#
# Does nothing unless ENABLE_DAILY_CRONS=1. Leave that unset while Vercel Cron
# still invokes the same routes, or each job runs twice against the same
# Supabase. Exit 0 when skipped so a timer armed before cutover is not a
# failed unit.
#
# Default target is the web container on this host (127.0.0.1:3000), not
# https://www.roebel.app, so a premature enable cannot hit the Vercel
# deployment as well as the local one.
#
# Auth: Authorization: Bearer $CRON_SECRET, same header Vercel Cron sends.
# The secret is written into a mode-600 curl config, not onto the command line.

set -uo pipefail

BASE="${CRON_BASE_URL:-http://127.0.0.1:3000}"
BASE="${BASE%/}"

usage() {
  echo "usage: roebel-daily-cron.sh <job>" >&2
  echo "jobs: mini-apps-reindex mecky story-outreach foerder-outreach store-metrics app-update-draft newsletter-draft event-radio workspace-sessions-gc event-sources" >&2
  exit 1
}

[[ "${1:-}" ]] || usage
JOB="$1"

# max-time is the route maxDuration plus 15s. Schedules match vercel.json (UTC).
case "$JOB" in
  mini-apps-reindex)     METHOD=GET; PATH_=/api/cron/mini-apps-reindex;     MAX_TIME=315 ;;
  mecky)                 METHOD=GET; PATH_=/api/cron/mecky;                 MAX_TIME=75 ;;
  story-outreach)        METHOD=GET; PATH_=/api/cron/story-outreach;        MAX_TIME=75 ;;
  foerder-outreach)      METHOD=GET; PATH_=/api/cron/foerder-outreach;      MAX_TIME=75 ;;
  store-metrics)         METHOD=GET; PATH_=/api/cron/store-metrics;         MAX_TIME=75 ;;
  app-update-draft)      METHOD=GET; PATH_=/api/cron/app-update-draft;      MAX_TIME=315 ;;
  newsletter-draft)      METHOD=GET; PATH_=/api/cron/newsletter-draft;      MAX_TIME=315 ;;
  event-radio)           METHOD=GET; PATH_=/api/cron/event-radio;           MAX_TIME=315 ;;
  workspace-sessions-gc) METHOD=GET; PATH_=/api/cron/workspace-sessions-gc; MAX_TIME=45 ;;
  event-sources)         METHOD=GET; PATH_=/api/cron/event-sources;         MAX_TIME=315 ;;
  *) usage ;;
esac

if [[ "${ENABLE_DAILY_CRONS:-}" != "1" ]]; then
  echo "roebel-daily-cron: ENABLE_DAILY_CRONS is not 1; skipping ${JOB} (Vercel Cron still owns this schedule)"
  exit 0
fi

if [[ -z "${CRON_SECRET:-}" ]]; then
  echo "roebel-daily-cron: CRON_SECRET is empty" >&2
  exit 1
fi
case "$CRON_SECRET" in
  *\"*|*[$'\n\r\t ']*)
    echo "roebel-daily-cron: CRON_SECRET contains whitespace or a double quote; refusing to write the curl config" >&2
    exit 1
    ;;
esac
case "$BASE" in
  http://127.0.0.1|http://127.0.0.1:*|http://localhost|http://localhost:*|https://*) ;;
  *)
    echo "roebel-daily-cron: CRON_BASE_URL must be https or http://127.0.0.1 or http://localhost" >&2
    exit 1
    ;;
esac

LOCK_DIR="${ROEBEL_CRON_LOCK_DIR:-/run/lock}"
mkdir -p "$LOCK_DIR"
exec 9>"${LOCK_DIR}/roebel-daily-cron-${JOB}.lock"
if ! flock -n 9; then
  echo "roebel-daily-cron: ${JOB} is already running; skipping"
  exit 0
fi

cfg=$(mktemp)
body=$(mktemp)
cleanup() { rm -f "$cfg" "$body"; }
trap cleanup EXIT
chmod 600 "$cfg"
printf 'header = "Authorization: Bearer %s"\n' "$CRON_SECRET" >"$cfg"
printf 'header = "Accept: application/json"\n' >>"$cfg"
printf 'header = "User-Agent: roebel-daily-cron"\n' >>"$cfg"

url="${BASE}${PATH_}"
echo "roebel-daily-cron: ${METHOD} ${url} (max-time ${MAX_TIME}s)"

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

preview=$(head -c 2000 "$body" 2>/dev/null || true)
echo "roebel-daily-cron: ${JOB} curl=${curl_rc} http=${http:-000}"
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
