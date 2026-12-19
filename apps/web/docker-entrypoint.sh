#!/bin/sh
# Next standalone lays server.js out in one of two places depending on
# outputFileTracingRoot. Prefer the monorepo path (tracing root = repo root).
set -e
if [ -f /app/apps/web/server.js ]; then
  exec node /app/apps/web/server.js
fi
if [ -f /app/server.js ]; then
  exec node /app/server.js
fi
echo "roebel-web: standalone server.js not found under /app" >&2
exit 1
