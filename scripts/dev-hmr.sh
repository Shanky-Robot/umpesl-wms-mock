#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# dev-hmr.sh — One-shot fast dev loop for cortex-core dashboard edits.
#
# Boots:
#   1. `yarn workspace @medusajs/dashboard dev:watch` in the cortex-core repo
#      (tsup --watch) so dashboard source edits rebuild into dist/ in ~150-400 ms.
#   2. The compose dev stack with `compose.dev.override.yml` overlaid so the
#      dashboard dist bind-mount + HMR port + polling env vars are active.
#   3. Streams `medusa-dev` logs to this terminal.
#
# Engine/server edits still use the existing yalc cycle:
#   yarn build && bash scripts/yalc-refresh.sh
#
# Plugin (auth-better-auth-admin) edits use Medusa's official plugin watcher:
#   yarn medusa plugin:develop      # run from cortex-core
#
# Args:
#   --dry-run    Print the steps that would run + exit 0. Used by the spec.
#
# Env:
#   MEDUSA_DIR                  Path to the cortex-core repo (default ../cortex-core)
#   MEDUSA_DEV_HMR_HOST_PORT    Host port for Vite HMR ws (default 24678)
# ══════════════════════════════════════════════════════════════════════════════
set -euo pipefail

# ── Windows Git Bash: make yarn resolvable (mirrors yalc-push-all.sh) ─────────
if command -v cmd.exe &>/dev/null; then
  yarn() { cmd.exe /c yarn "$@"; }
  export -f yarn
fi

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help)
      sed -n '2,25p' "$0"
      exit 0
      ;;
    *)
      echo "dev-hmr.sh: unknown arg '$arg'" >&2
      exit 2
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
MEDUSA_DIR_DEFAULT="$PROJECT_DIR/../cortex-core"
MEDUSA_DIR_RAW="${MEDUSA_DIR:-$MEDUSA_DIR_DEFAULT}"

# Resolve to absolute path if it exists; otherwise keep raw for error messages.
if [ -d "$MEDUSA_DIR_RAW" ]; then
  MEDUSA_DIR="$(cd "$MEDUSA_DIR_RAW" && pwd)"
else
  MEDUSA_DIR="$MEDUSA_DIR_RAW"
fi

COMPOSE_FILE="docker-compose.yml"
OVERRIDE_FILE="compose.dev.override.yml"
DASHBOARD_PKG_JSON="$MEDUSA_DIR/packages/admin/dashboard/package.json"
DASHBOARD_LOG="$PROJECT_DIR/.dev-hmr.dashboard.log"
HMR_HOST_PORT="${MEDUSA_DEV_HMR_HOST_PORT:-24678}"

COMPOSE_UP_CMD="docker compose -f $COMPOSE_FILE -f $OVERRIDE_FILE --profile dev up -d"
COMPOSE_DOWN_CMD="docker compose -f $COMPOSE_FILE -f $OVERRIDE_FILE --profile dev down"
COMPOSE_LOGS_CMD="docker compose -f $COMPOSE_FILE -f $OVERRIDE_FILE logs -f medusa-dev"
DASHBOARD_CMD="yarn workspace @medusajs/dashboard dev:watch"

# ── Pre-flight checks ─────────────────────────────────────────────────────────
preflight() {
  local fail=0

  if [ ! -f "$DASHBOARD_PKG_JSON" ]; then
    echo "ERROR: cortex-core dashboard not found at $DASHBOARD_PKG_JSON" >&2
    echo "       Set MEDUSA_DIR to the cortex-core repo root." >&2
    fail=1
  else
    if ! grep -q '"dev:watch"' "$DASHBOARD_PKG_JSON"; then
      echo "ERROR: 'dev:watch' script missing in $DASHBOARD_PKG_JSON" >&2
      echo "       Phase 10.5 T6 must land in cortex-core first." >&2
      fail=1
    fi
  fi

  if ! docker compose version >/dev/null 2>&1; then
    echo "ERROR: 'docker compose' not available. Install Docker Desktop / compose-v2." >&2
    fail=1
  fi

  if [ ! -f "$PROJECT_DIR/$COMPOSE_FILE" ]; then
    echo "ERROR: $COMPOSE_FILE not found in $PROJECT_DIR" >&2
    fail=1
  fi

  if [ ! -f "$PROJECT_DIR/$OVERRIDE_FILE" ]; then
    echo "ERROR: $OVERRIDE_FILE not found in $PROJECT_DIR" >&2
    fail=1
  fi

  [ "$fail" -eq 0 ]
}

print_banner() {
  cat <<BANNER
══════════════════════════════════════════════════════════════════════════════
  pnpm dev — cortex-base fast dev loop
══════════════════════════════════════════════════════════════════════════════
→ http://localhost:9000/app
  dashboard watch  : $DASHBOARD_LOG
  plugin dev path  : run \`yarn medusa plugin:develop\` in cortex-core (see docs)
  engine/server    : edit + \`yarn build\` + \`bash scripts/yalc-refresh.sh\` (existing flow)

  MEDUSA_DIR              = $MEDUSA_DIR
  HMR host port           = $HMR_HOST_PORT
  compose                 = -f $COMPOSE_FILE -f $OVERRIDE_FILE
══════════════════════════════════════════════════════════════════════════════
BANNER
}

# ── Dry-run path ──────────────────────────────────────────────────────────────
if [ "$DRY_RUN" -eq 1 ]; then
  echo "[dry-run] Steps that would run (no side effects):"
  echo "[dry-run]   1. pre-flight: assert $DASHBOARD_PKG_JSON exists + has 'dev:watch'"
  echo "[dry-run]   2. pre-flight: assert 'docker compose version' works"
  echo "[dry-run]   3. dashboard watch (background, logs → $DASHBOARD_LOG):"
  echo "[dry-run]        cd $MEDUSA_DIR && $DASHBOARD_CMD"
  echo "[dry-run]   4. docker compose up:"
  echo "[dry-run]        $COMPOSE_UP_CMD"
  echo "[dry-run]   5. stream logs:"
  echo "[dry-run]        $COMPOSE_LOGS_CMD"
  echo "[dry-run]   6. on Ctrl-C: kill dashboard watcher PID + run:"
  echo "[dry-run]        $COMPOSE_DOWN_CMD"
  echo ""
  print_banner
  exit 0
fi

# ── Real run ──────────────────────────────────────────────────────────────────
preflight

DASHBOARD_PID=""

cleanup() {
  local exit_code=$?
  echo ""
  echo "[dev-hmr] Shutting down..."
  if [ -n "$DASHBOARD_PID" ] && kill -0 "$DASHBOARD_PID" 2>/dev/null; then
    echo "[dev-hmr]   stopping dashboard watcher (PID $DASHBOARD_PID)"
    kill "$DASHBOARD_PID" 2>/dev/null || true
    wait "$DASHBOARD_PID" 2>/dev/null || true
  fi
  echo "[dev-hmr]   stopping docker stack"
  ( cd "$PROJECT_DIR" && $COMPOSE_DOWN_CMD ) || true
  echo "[dev-hmr] Clean shutdown complete."
  exit "$exit_code"
}
trap cleanup INT TERM EXIT

echo "[dev-hmr] Starting dashboard watcher (logs → $DASHBOARD_LOG)..."
: > "$DASHBOARD_LOG"
(
  cd "$MEDUSA_DIR"
  $DASHBOARD_CMD
) >> "$DASHBOARD_LOG" 2>&1 &
DASHBOARD_PID=$!
echo "[dev-hmr]   dashboard watcher PID = $DASHBOARD_PID"

echo "[dev-hmr] Starting docker compose stack..."
( cd "$PROJECT_DIR" && $COMPOSE_UP_CMD )

print_banner

echo "[dev-hmr] Streaming medusa-dev logs (Ctrl-C to stop everything)..."
( cd "$PROJECT_DIR" && $COMPOSE_LOGS_CMD )
