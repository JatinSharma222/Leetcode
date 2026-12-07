# Production images. Targets:
#   app  backend, worker and migrations (the command is set in docker-compose.prod.yml)
#   web  Caddy with the built frontend
FROM oven/bun:1.3.11-slim AS manifests
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY apps/worker/package.json apps/worker/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY packages/typescript-config/package.json packages/typescript-config/

FROM manifests AS frontend
RUN bun install --frozen-lockfile --filter frontend
COPY packages/typescript-config packages/typescript-config
COPY apps/frontend apps/frontend
RUN cd apps/frontend && bun run build

FROM manifests AS app
# Prisma's migration engine needs OpenSSL
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# The worker starts sandboxes through the host's Docker daemon
COPY --from=docker:28-cli /usr/local/bin/docker /usr/local/bin/docker
# Dev dependencies are included because the Prisma CLI is one of them
RUN bun install --frozen-lockfile --filter backend --filter worker --filter @repo/db --filter @repo/shared \
  && rm -rf /root/.bun/install/cache
COPY packages packages
COPY apps/backend apps/backend
COPY apps/worker apps/worker
RUN cd packages/db && bunx --bun prisma generate
ENV NODE_ENV=production
# deploy.sh prunes old images by this label
LABEL judge.prune=true
USER bun

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=frontend /app/apps/frontend/dist /srv
LABEL judge.prune=true
