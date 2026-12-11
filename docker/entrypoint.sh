#!/bin/sh
set -e

echo "══════════════════════════════════════════════"
echo "  Cortex Base — Docker Entrypoint"
echo "══════════════════════════════════════════════"

# ── 1. Wait for Postgres ─────────────────────────────────────────────────────
echo "[entrypoint] Waiting for PostgreSQL..."
until pg_isready -h "${DB_HOST:-postgres}" -p "${DB_PORT:-5432}" -U "${DB_USER:-postgres}" -q; do
  sleep 1
done
echo "[entrypoint] PostgreSQL is ready."

# ── 2. Run Medusa database migrations ────────────────────────────────────────
echo "[entrypoint] Running Medusa database migrations..."
medusa db:migrate
echo "[entrypoint] Migrations complete."

# ── 3. Seed Cerbos policies (idempotent — safe to run every start) ───────────
if [ "${SEED_CERBOS:-true}" = "true" ]; then
  echo "[entrypoint] Waiting for Cerbos..."
  CERBOS_URL="${CERBOS_ENDPOINT:-http://cerbos:3592}"
  RETRIES=30
  until curl -sf "${CERBOS_URL}/_cerbos/health" > /dev/null 2>&1; do
    RETRIES=$((RETRIES - 1))
    if [ "$RETRIES" -le 0 ]; then
      # Loud on purpose: the app still starts, but with whatever policies
      # Cerbos held before this deploy — new or changed rules are NOT live.
      echo "[entrypoint] ERROR: Cerbos not reachable — policy seed SKIPPED. Policies may be stale; run 'medusa exec src/scripts/seed-cerbos-policies.ts' once Cerbos is up." >&2
      break
    fi
    sleep 1
  done

  if [ "$RETRIES" -gt 0 ]; then
    echo "[entrypoint] Seeding Cerbos policies..."
    if medusa exec src/scripts/seed-cerbos-policies.ts; then
      echo "[entrypoint] Cerbos policies seeded."
    else
      echo "[entrypoint] ERROR: Cerbos seed FAILED. Policies may be stale; run 'medusa exec src/scripts/seed-cerbos-policies.ts' manually." >&2
    fi
  fi
fi

# ── 4. Seed Super Admin role (idempotent — safe to run every start) ─────────
if [ "${SEED_SUPER_ADMIN:-true}" = "true" ]; then
  echo "[entrypoint] Seeding Super Admin role..."
  medusa exec src/scripts/seed-super-admin.ts || \
    echo "[entrypoint] WARNING: Super Admin seed failed. Run 'pnpm seed:super-admin' manually."
fi

# ── 5. Start Medusa ──────────────────────────────────────────────────────────
echo "[entrypoint] Starting Medusa server..."
exec "$@"
