#!/usr/bin/env bash
# POST /finalize-pending on the coordinator. Replaces
# .github/workflows/coordinator-cron.yml once that workflow is disabled.
#
# Does nothing unless ENABLE_COORDINATOR_CRON=1. While the GitHub Action
# still posts to roebel-maci-coordinator.fly.dev, leave the flag unset or
# both sides scan the same polls.
#
# The token is the same value as Fly's FINALIZE_TOKEN / the Actions secret
# COORDINATOR_FINALIZE_TOKEN. It is written to a mode-600 curl config, not
# the command line.

set -uo pipefail

URL="${COORDINATOR_CRON_URL:-http://127.0.0.1:8080/finalize-pending}"

if [[ "${ENABLE_COORDINATOR_CRON:-}" != "1" ]]; then
  echo "roebel-coordinator-cron: ENABLE_COORDINATOR_CRON is not 1; skipping (GitHub Actions still owns this schedule)"
  exit 0
fi

if [[ -z "${FINALIZE_TOKEN:-}" ]]; then
  echo "roebel-coordinator-cron: FINALIZE_TOKEN is empty" >&2
  exit 1
fi
case "$FINALIZE_TOKEN" in
  *\"*|*[$'\n\r\t ']*)
    echo "roebel-coordinator-cron: FINALIZE_TOKEN contains whitespace or a double quote; refusing" >&2
    exit 1
    ;;
esac
case "$URL" in
  http://127.0.0.1/*|http://127.0.0.1:*/*|http://localhost/*|http://localhost:*/*|https://*) ;;
  *)
    echo "roebel-coordinator-cron: COORDINATOR_CRON_URL must be https or loopback http" >&2
    exit 1
    ;;
esac

LOCK_DIR="${ROEBEL_CRON_LOCK_DIR:-/run/lock}"
mkdir -p "$LOCK_DIR"
exec 9>"${LOCK_DIR}/roebel-coordinator-cron.lock"
if ! flock -n 9; then
  echo "roebel-coordinator-cron: already running; skipping"
  exit 0
fi

cfg=$(mktemp)
body=$(mktemp)
cleanup() { rm -f "$cfg" "$body"; }
trap cleanup EXIT
chmod 600 "$cfg"
printf 'header = "X-Finalize-Token: %s"\n' "$FINALIZE_TOKEN" >"$cfg"
printf 'header = "Accept: application/json"\n' >>"$cfg"
printf 'header = "User-Agent: roebel-coordinator-cron"\n' >>"$cfg"

echo "roebel-coordinator-cron: POST ${URL%%\?*} (max-time 90s)"

http=$(
  curl --config "$cfg" \
    --silent --show-error \
    --connect-timeout 15 \
    --max-time 90 \
    --retry 3 --retry-all-errors --retry-delay 10 \
    --request POST \
    --output "$body" \
    --write-out '%{http_code}' \
    "$URL"
) || curl_rc=$?
curl_rc=${curl_rc:-0}

preview=$(head -c 2000 "$body" 2>/dev/null || true)
echo "roebel-coordinator-cron: curl=${curl_rc} http=${http:-000}"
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
