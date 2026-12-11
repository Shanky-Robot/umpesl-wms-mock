# syntax=docker/dockerfile:1
FROM node:20-alpine AS builder

# Build dependencies for native modules (sharp, etc.)
RUN apk add --no-cache python3 make g++ && corepack enable

WORKDIR /app

# Copy package files first (for layer caching)
COPY package.json pnpm-lock.yaml ./
COPY .npmrc ./

# NOTE: no `COPY .yalc` here. `@cortex/better-auth` and
# `@medusajs/notifications` are pinned to published Verdaccio versions, so the
# install resolves entirely from the registry. `.yalc/` is gitignored, so a
# COPY would hard-fail a clean checkout with `"/.yalc": not found` — which is
# exactly what broke the build-image job. The yalc overlay is a dev-time
# concern applied at container runtime via the compose bind mount, never baked
# into an image.

RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Copy source code and build
COPY . .

ARG DATABASE_URL=postgres://build:build@localhost:5432/build
ARG STORE_CORS=http://localhost:8000
ARG ADMIN_CORS=http://localhost:9000
ARG AUTH_CORS=http://localhost:9000

ENV DATABASE_URL=$DATABASE_URL
ENV STORE_CORS=$STORE_CORS
ENV ADMIN_CORS=$ADMIN_CORS
ENV AUTH_CORS=$AUTH_CORS

RUN pnpm build

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM node:20-alpine

# psql for DB health checks in entrypoint; curl for Cerbos health check
RUN apk add --no-cache postgresql-client curl

WORKDIR /app

# Copy built application and dependencies
COPY --from=builder /app/.medusa ./.medusa
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/medusa-config.ts ./
COPY --from=builder /app/tsconfig.json ./
COPY --from=builder /app/src ./src

# medusa start looks for the admin build at ./public/admin/ (ADMIN_RELATIVE_OUTPUT_DIR)
# but medusa build outputs it to .medusa/server/public/admin/ — symlink to bridge the gap
RUN mkdir -p /app/public && ln -s /app/.medusa/server/public/admin /app/public/admin

# Add node_modules/.bin to PATH so medusa CLI is available
ENV PATH="/app/node_modules/.bin:$PATH"

# Entrypoint handles migrations + optional seeding before start
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 9000

ENTRYPOINT ["/entrypoint.sh"]
CMD ["medusa", "start"]
