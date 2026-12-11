# syntax=docker/dockerfile:1
#
# Self-hosted image for apps/web. Vercel does not build this file.
# From the repository root:
#   docker build -f apps/web/Dockerfile -t roebel-web .
#
# NEXT_OUTPUT=standalone is set only in this image. A Vercel build leaves it
# unset, so next.config.mjs keeps the serverless output.
#
# The webpack compile needs about 4 GB of heap and has OOM'd an 8 GB machine
# before (see the comment in next.config.mjs). Give the builder 8 GB or more.

FROM node:20-bookworm-slim AS build

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@9.15.0 --activate

WORKDIR /app

COPY . .

ENV NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1 \
    CI=1

# Public client values are inlined by `next build`. Empty defaults let
# `docker build` run without secrets. A production image must pass the real
# NEXT_PUBLIC_* build-args (docs/hetzner-deploy.md). Server secrets stay
# runtime env, not build-args.
ARG NEXT_PUBLIC_SUPABASE_URL=
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=
ARG NEXT_PUBLIC_TEMPLATE_CLIENT_ID=
ARG NEXT_PUBLIC_GNOSIS_BUNDLER_URL=/api/bundler
ARG NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=
ARG NEXT_PUBLIC_SITE_URL=
ARG NEXT_PUBLIC_APP_ORIGIN=
ARG NEXT_PUBLIC_WEB_BASE_URL=
ARG NEXT_PUBLIC_BASE_URL=
ARG NEXT_PUBLIC_COORDINATOR_BASE_URL=
ARG NEXT_PUBLIC_WORKSPACE_BASE_URL=
ARG NEXT_PUBLIC_CHAT_BASE_URL=
ARG NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN=
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_TEMPLATE_CLIENT_ID=$NEXT_PUBLIC_TEMPLATE_CLIENT_ID \
    NEXT_PUBLIC_GNOSIS_BUNDLER_URL=$NEXT_PUBLIC_GNOSIS_BUNDLER_URL \
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_API_KEY \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_APP_ORIGIN=$NEXT_PUBLIC_APP_ORIGIN \
    NEXT_PUBLIC_WEB_BASE_URL=$NEXT_PUBLIC_WEB_BASE_URL \
    NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL \
    NEXT_PUBLIC_COORDINATOR_BASE_URL=$NEXT_PUBLIC_COORDINATOR_BASE_URL \
    NEXT_PUBLIC_WORKSPACE_BASE_URL=$NEXT_PUBLIC_WORKSPACE_BASE_URL \
    NEXT_PUBLIC_CHAT_BASE_URL=$NEXT_PUBLIC_CHAT_BASE_URL \
    NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN=$NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN

RUN pnpm install --frozen-lockfile --filter @roebel/web...
RUN pnpm --filter @roebel/web build \
    && if [ -f apps/web/.next/standalone/apps/web/server.js ]; then \
         echo "standalone layout: monorepo"; \
       elif [ -f apps/web/.next/standalone/server.js ]; then \
         echo "standalone layout: app"; \
       else \
         echo "standalone server.js missing" >&2; \
         find apps/web/.next -name server.js -o -name 'standalone' -type d | head -50; \
         exit 1; \
       fi

FROM node:20-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
# Both layouts: monorepo (apps/web/.next) and app-root (.next). The unused
# copy is a few extra megabytes and the entrypoint picks the server that exists.
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=nextjs:nodejs /app/apps/web/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=build --chown=nextjs:nodejs /app/apps/web/public ./public
COPY apps/web/docker-entrypoint.sh /entrypoint.sh
RUN chmod 755 /entrypoint.sh && chown nextjs:nodejs /entrypoint.sh

USER nextjs
EXPOSE 3000
ENTRYPOINT ["/entrypoint.sh"]
