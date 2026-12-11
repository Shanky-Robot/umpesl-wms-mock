#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════════
# Cortex Base — full-stack deploy (app + supporting services)
# ═══════════════════════════════════════════════════════════════════════════════
# Brings up the Medusa app PLUS its dependencies on the EC2:
#   postgres (pgvector), redis, cerbos, nerve, db-backup,
#   novu (mongodb/redis/api/worker/ws/dashboard)
# OMITTED on purpose: mailhog, ai-service (no published image), dev/test services.
#
# The app itself still deploys via blue-green `docker run` (keeps health-gate +
# rollback). The dependencies come up via an EMBEDDED compose file written below,
# attached to the same `prism-network` so the app reaches them by name.
#
# ─── READ BEFORE FIRST RUN ─────────────────────────────────────────────────────
#  1. CAPACITY: this starts ~10 containers incl. MongoDB + 4 Novu Node services.
#     Budget ~8 GB RAM / 50 GB+ disk. The original 4 GB / 19 GB box is NOT enough
#     and WILL OOM / fill the disk. Right-size the instance first.
#  2. LIVE DATA IS SAFE BY DESIGN: PG_VOLUME / REDIS_VOLUME are declared `external`,
#     so compose REUSES them and never creates/wipes. If a name is wrong compose
#     ERRORS (it won't silently start an empty DB). Confirm the names below with
#     `docker volume ls` on the box before first run.
#  3. FIRST-RUN CUTOVER: any pre-existing ad-hoc containers (postgres/redis/cerbos
#     created by `docker run`, not compose) are removed so compose can manage them.
#     Their DATA survives in the external volumes. Expect a brief DB blip once.
#  4. NOVU SETUP (one-time): after first boot, open novu-dashboard (:4000), create
#     the admin user, copy App ID + Secret Key into ~/.env as NOVU_APP_ID /
#     NOVU_SECRET_KEY, set NOTIFICATIONS_ENABLED=true, then re-run this script.
#  5. NERVE (AI doc service) is included (image 210181/nerve-headless:cortex-nerve).
#     It needs ANTHROPIC_API_KEY / OPENAI_API_KEY / SUPABASE_* in ~/.env to do real
#     work, and its RAG tables won't auto-create without the migration files
#     mounted (non-fatal; the API still starts). See the `nerve` service note.
#
# Usage:  ./deploy.sh [version]            (default: latest)
# Env:    PG_VOLUME, REDIS_VOLUME          (override live data volume names)
#         DEPLOY_ABORT_PCT                 (disk % that aborts before pull; def 90)
#         SKIP_DEPS=true                   (deploy only the app, skip the stack)
# ═══════════════════════════════════════════════════════════════════════════════
set -euo pipefail

# ── Config ─────────────────────────────────────────────────────────────────────
VERSION="${1:-latest}"
IMG="210181/cortex-base:${VERSION}"
NAME="cortex-base"
NETWORK="prism-network"
ABORT_PCT="${DEPLOY_ABORT_PCT:-90}"

# Live data volumes to REUSE (external → never wiped). CONFIRM these match the box.
export PG_VOLUME="${PG_VOLUME:-cortex_postgres16_data}"
export REDIS_VOLUME="${REDIS_VOLUME:-redis_data}"

# Paths the embedded compose mounts/uses (written by this script).
export CERBOS_CFG_DIR="${HOME}/cerbos-config"
DEPS_FILE="${HOME}/cortex-deps.compose.yml"
ENV_FILE="${HOME}/.env"

show_disk() { df -h / | awk 'NR==1 || $NF=="/"'; }

# Ensure the shared network exists (app + deps all live here).
docker network inspect "$NETWORK" >/dev/null 2>&1 || docker network create "$NETWORK"

# ── 0. Reclaim disk BEFORE pulling ─────────────────────────────────────────────
echo "Disk before prune:"; show_disk
echo "Pruning reclaimable Docker data (stopped containers, unused images, build cache)..."
docker container prune -f  >/dev/null 2>&1 || true
docker image     prune -af >/dev/null 2>&1 || true
docker builder   prune -af >/dev/null 2>&1 || true
echo "Disk after prune:"; show_disk

USE_PCT="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
if [ "${USE_PCT:-100}" -ge "$ABORT_PCT" ]; then
  echo "ERROR: root volume still ${USE_PCT}% full after prune (threshold ${ABORT_PCT}%) — aborting before pull." >&2
  exit 1
fi

# ── 1. Supporting services (postgres, redis, cerbos, novu, db-backup) ───────────
if [ "${SKIP_DEPS:-false}" != "true" ]; then

  # 1a. Cerbos PDP config (idempotent write)
  mkdir -p "$CERBOS_CFG_DIR"
  cat > "${CERBOS_CFG_DIR}/cerbos.yaml" <<'CERBOSCFG'
server:
  httpListenAddr: ":3592"
  grpcListenAddr: ":3593"
  adminAPI:
    enabled: true
    adminCredentials:
      username: "${CERBOS_ADMIN_USER}"
      passwordHash: "${CERBOS_ADMIN_PASSWORD_HASH}"
storage:
  driver: postgres
  postgres:
    url: "${CERBOS_DB_URL}"
audit:
  enabled: true
  backend: local
  local:
    storagePath: /data/audit
    retentionPeriod: 720h
engine:
  defaultPolicyVersion: "default"
CERBOSCFG

  # 1b. Embedded compose for the dependency stack.
  #     Quoted heredoc → docker compose does the ${VAR} interpolation (from ~/.env
  #     and the exported vars above), NOT the shell.
  cat > "$DEPS_FILE" <<'DEPS'
name: cortex-base

networks:
  prism-network:
    external: true

volumes:
  postgres_data:
    external: true
    name: ${PG_VOLUME}
  redis_data:
    external: true
    name: ${REDIS_VOLUME}
  cerbos_audit:
  novu_mongodb:
  nerve_uploads:
  nerve_data:

services:
  postgres:
    # pgvector superset of PG16 — needed for Nerve's RAG `CREATE EXTENSION vector`
    # migrations. Same major version, so the existing postgres_data volume is reused.
    image: pgvector/pgvector:pg16
    container_name: cortex-base-postgres
    networks: [prism-network]
    environment:
      POSTGRES_USER: ${DB_USER:-postgres}
      POSTGRES_PASSWORD: ${DB_PASSWORD:-Prism12345}
      POSTGRES_DB: ${DB_NAME:-prism}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER:-postgres} -d ${DB_NAME:-prism}"]
      interval: 5s
      timeout: 5s
      retries: 10
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    container_name: cortex-base-redis
    networks: [prism-network]
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  cerbos:
    image: ghcr.io/cerbos/cerbos:0.51.0
    container_name: cortex-base-cerbos
    networks: [prism-network]
    working_dir: /data
    volumes:
      - ${CERBOS_CFG_DIR}:/data/config:ro
      - cerbos_audit:/data/audit
    environment:
      CERBOS_DB_URL: "${CERBOS_DB_URL:-postgres://postgres:Prism12345@cortex-base-postgres:5432/prism?sslmode=disable&search_path=cerbos}"
      CERBOS_ADMIN_USER: ${CERBOS_ADMIN_USER:-cerbos}
      CERBOS_ADMIN_PASSWORD_HASH: ${CERBOS_ADMIN_PASSWORD_HASH:-JDJiJDEwJDc2bzB2dTRxTHBGS1hDZlI3SE0wMy5wSmlVdTlVOFlnN2I2OUxDTkpRZklFSldtTTN0WERP}
    command: ["server", "--config=/data/config/cerbos.yaml"]
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "/cerbos", "healthcheck", "--config=/data/config/cerbos.yaml"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

  db-backup:
    image: prodrigestivill/postgres-backup-local:16-alpine
    container_name: cortex-base-db-backup
    networks: [prism-network]
    environment:
      POSTGRES_HOST: cortex-base-postgres
      POSTGRES_PORT: 5432
      POSTGRES_DB: ${DB_NAME:-prism}
      POSTGRES_USER: ${DB_USER:-postgres}
      POSTGRES_PASSWORD: ${DB_PASSWORD:-Prism12345}
      POSTGRES_EXTRA_OPTS: "--schema=public --schema=cerbos --no-owner --clean --if-exists"
      SCHEDULE: "0 */6 * * *"
      BACKUP_KEEP_DAYS: 7
      BACKUP_KEEP_WEEKS: 4
      BACKUP_KEEP_MONTHS: 6
      TZ: ${TZ:-Asia/Kolkata}
    volumes:
      - ./backups:/backups
    depends_on:
      postgres:
        condition: service_healthy
    restart: unless-stopped

  # ── Novu (self-hosted notifications) ──────────────────────────────────────────
  novu-mongodb:
    image: mongo:8.0.17
    container_name: novu-mongodb
    networks: [prism-network]
    restart: unless-stopped
    environment:
      MONGO_INITDB_ROOT_USERNAME: ${NOVU_MONGO_USER:-root}
      MONGO_INITDB_ROOT_PASSWORD: ${NOVU_MONGO_PASSWORD:-secret}
    volumes:
      - novu_mongodb:/data/db
    healthcheck:
      test: ["CMD", "mongosh", "--quiet", "--username", "${NOVU_MONGO_USER:-root}", "--password", "${NOVU_MONGO_PASSWORD:-secret}", "--eval", "db.adminCommand('ping').ok"]
      interval: 20s
      timeout: 5s
      retries: 5
      start_period: 20s

  novu-redis:
    image: redis:alpine
    container_name: novu-redis
    networks: [prism-network]
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  novu-api:
    image: ghcr.io/novuhq/novu/api:3.15.0
    container_name: novu-api
    networks: [prism-network]
    restart: unless-stopped
    depends_on:
      novu-mongodb:
        condition: service_healthy
      novu-redis:
        condition: service_healthy
    environment: &novu-env
      NODE_ENV: local
      PORT: 3000
      API_ROOT_URL: http://novu-api:3000
      MONGO_URL: mongodb://${NOVU_MONGO_USER:-root}:${NOVU_MONGO_PASSWORD:-secret}@novu-mongodb:27017/novu-db?authSource=admin
      MONGO_MIN_POOL_SIZE: 5
      MONGO_MAX_POOL_SIZE: 10
      MONGO_AUTO_CREATE_INDEXES: "true"
      REDIS_HOST: novu-redis
      REDIS_PORT: 6379
      REDIS_DB_INDEX: 2
      REDIS_CACHE_SERVICE_PORT: 6379
      S3_BUCKET_NAME: novu-local
      S3_REGION: us-east-1
      AWS_ACCESS_KEY_ID: test
      AWS_SECRET_ACCESS_KEY: test
      JWT_SECRET: ${NOVU_JWT_SECRET:-37620ad4d3bce31614556a54f0a6561436d9de27faab2701bc053599da3654a6}
      STORE_ENCRYPTION_KEY: ${NOVU_STORE_ENCRYPTION_KEY:-7ecf1aa52e0bc7d5a332d4ed97f5a7aa}
      NOVU_SECRET_KEY: ${NOVU_INTERNAL_SECRET:-2c8800203526e2ed09b8360ae9a5055a87a34a343b48eaa849b9ac69f337e7e8}
      IS_API_RATE_LIMITING_ENABLED: "false"
      IS_V2_ENABLED: "true"
      IS_SELF_HOSTED: "true"
    healthcheck:
      test: ["CMD-SHELL", "wget --no-verbose --tries=1 --spider http://localhost:3000/v1/health-check || exit 1"]
      interval: 20s
      timeout: 10s
      retries: 3
      start_period: 40s

  novu-worker:
    image: ghcr.io/novuhq/novu/worker:3.15.0
    container_name: novu-worker
    networks: [prism-network]
    restart: unless-stopped
    depends_on:
      novu-mongodb:
        condition: service_healthy
      novu-redis:
        condition: service_healthy
    environment:
      <<: *novu-env
      PORT: 3004

  novu-ws:
    image: ghcr.io/novuhq/novu/ws:3.15.0
    container_name: novu-ws
    networks: [prism-network]
    restart: unless-stopped
    depends_on:
      novu-mongodb:
        condition: service_healthy
      novu-redis:
        condition: service_healthy
    environment:
      <<: *novu-env
      PORT: 3002

  novu-dashboard:
    image: ghcr.io/novuhq/novu/dashboard:3.15.0
    container_name: novu-dashboard
    networks: [prism-network]
    restart: unless-stopped
    depends_on:
      novu-api:
        condition: service_healthy
    environment:
      VITE_API_HOSTNAME: ${NOVU_API_PUBLIC_URL:-http://localhost:3000}
      VITE_WEBSOCKET_HOSTNAME: ${NOVU_WS_PUBLIC_URL:-http://localhost:3002}

  # ── Nerve (headless AI document service / Mastra) ─────────────────────────────
  # @medusajs/nerve talks to this at NERVE_URL. Needs ANTHROPIC_API_KEY /
  # OPENAI_API_KEY / SUPABASE_* in ~/.env to actually do document AI.
  # NOTE: this image ships WITHOUT its db/migrations SQL, so Nerve's own RAG
  # tables aren't auto-created (non-fatal — the API still starts; logs "relation
  # nerve_dynamic_tools does not exist"). To enable RAG fully, the migration
  # files must be mounted at /app/db/migrations (not possible from a deploy.sh
  # alone — needs the repo files on the box).
  nerve:
    image: 210181/nerve-headless:cortex-nerve
    container_name: cortex-base-nerve
    networks: [prism-network]
    extra_hosts:
      - "host.docker.internal:host-gateway"
    environment:
      PORT: 4111
      DATABASE_URL: "postgresql://${DB_USER:-postgres}:${DB_PASSWORD:-Prism12345}@postgres:5432/${DB_NAME:-prism}?sslmode=disable"
      # Inbound API auth: bootstrap admin key. A request with
      # `Authorization: Bearer <this>` gets admin — the app authenticates to
      # Nerve with it. Without this the deployed Nerve rejects every key (401).
      NERVE_ADMIN_KEY: ${NERVE_ADMIN_KEY:-}
      MODEL_PROVIDER: ${NERVE_MODEL_PROVIDER:-anthropic}
      ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY:-}
      DOCUMENT_MODEL_ID: ${NERVE_DOCUMENT_MODEL_ID:-claude-opus-4-20250514}
      RAG_MODEL_ID: ${NERVE_RAG_MODEL_ID:-claude-sonnet-4-20250514}
      EMBEDDING_PROVIDER: ${NERVE_EMBEDDING_PROVIDER:-openai}
      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
      EMBEDDING_MODEL_ID: ${NERVE_EMBEDDING_MODEL_ID:-}
      SUPABASE_URL: ${SUPABASE_URL:-}
      SUPABASE_ANON_KEY: ${SUPABASE_ANON_KEY:-}
      UPLOADS_DIR: /app/uploads
      MASTRA_DB_PATH: file:/app/data/mastra.db
    volumes:
      - nerve_uploads:/app/uploads
      - nerve_data:/app/data
    depends_on:
      postgres:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:4111/').then(() => process.exit(0)).catch(() => process.exit(1))"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 20s
    restart: unless-stopped
DEPS

  # 1c. First-run cutover: remove any pre-existing ad-hoc containers that share a
  #     name with a compose-managed service but are NOT part of this compose
  #     project (so compose can take them over). Data lives in external volumes.
  for c in cortex-base-postgres cortex-base-redis cortex-base-cerbos cortex-base-db-backup; do
    if docker inspect "$c" >/dev/null 2>&1; then
      proj="$(docker inspect -f '{{ index .Config.Labels "com.docker.compose.project" }}' "$c" 2>/dev/null || true)"
      if [ "$proj" != "cortex-base" ]; then
        echo "Adopting pre-existing '$c' into compose (data preserved in volume)..."
        docker rm -f "$c" >/dev/null 2>&1 || true
      fi
    fi
  done

  echo "Starting dependency stack (postgres, redis, cerbos, novu, db-backup)..."
  ( cd "$HOME" && docker compose -f "$DEPS_FILE" --env-file "$ENV_FILE" up -d )

  # Wait for the app's hard dependencies (postgres + cerbos) to be healthy.
  echo "Waiting for postgres + cerbos to be healthy..."
  for _ in $(seq 1 40); do
    pg="$(docker inspect -f '{{.State.Health.Status}}' cortex-base-postgres 2>/dev/null || echo none)"
    cb="$(docker inspect -f '{{.State.Health.Status}}' cortex-base-cerbos   2>/dev/null || echo none)"
    [ "$pg" = "healthy" ] && [ "$cb" = "healthy" ] && { echo "deps healthy."; break; }
    sleep 3
  done
fi

# ── 2. App (blue-green with health gate + rollback) ─────────────────────────────
echo "Deploying ${IMG}..."
docker pull "$IMG"

docker rename "$NAME" "${NAME}-old" 2>/dev/null || true
docker stop   "${NAME}-old"         2>/dev/null || true

docker run -d \
  --name "$NAME" \
  --network "$NETWORK" \
  -p 9000:9000 \
  --env-file "$ENV_FILE" \
  --restart unless-stopped \
  "$IMG"

echo "Waiting for /health (up to ~150s)..."
healthy=0
for _ in $(seq 1 30); do
  if curl -sf http://localhost:9000/health > /dev/null 2>&1; then healthy=1; break; fi
  sleep 5
done

if [ "$healthy" = "1" ]; then
  echo "Healthy — promoting ${VERSION}."
  docker rm "${NAME}-old" 2>/dev/null || true
  docker image prune -af >/dev/null 2>&1 || true
  echo "Deployment complete."
  show_disk
else
  echo "UNHEALTHY — rolling back to previous container."
  docker stop "$NAME" 2>/dev/null || true
  docker rm   "$NAME" 2>/dev/null || true
  if docker rename "${NAME}-old" "$NAME" 2>/dev/null; then
    docker start "$NAME"
    echo "Rolled back."
  else
    echo "No previous container to roll back to — manual intervention required."
  fi
  exit 1
fi
