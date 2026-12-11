#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# yalc-push-all.sh — Build and copy @medusajs packages from the local medusa
# monorepo into this project's .yalc/ directory.
#
# Run from: cortex-base/ directory
# After:    Run ./scripts/yalc-refresh.sh to apply inside a running container,
#           OR restart: docker compose --profile dev restart medusa-dev
#
# NOTE: This script does NOT modify package.json. It simply copies built
#       packages into .yalc/ — the container startup applies them.
# ══════════════════════════════════════════════════════════════════════════════
set -euo pipefail

# ── Windows Git Bash: make node/yarn resolvable ───────────────────────────────
# yarn is a Windows binary (yarn.CMD); invoke it via cmd.exe so PATH resolution
# works correctly even when running inside Git Bash on Windows.
if command -v cmd.exe &>/dev/null; then
  yarn() { cmd.exe /c yarn "$@"; }
  export -f yarn
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
MEDUSA_DIR="$(cd "$PROJECT_DIR/../cortex-core" && pwd)"

# Map of short-name → source directory (relative to medusa monorepo root)
declare -A PACKAGES=(
  ["authz"]="packages/authz"
  ["dashboard"]="packages/admin/dashboard"
  ["admin-shared"]="packages/admin/admin-shared"
  ["admin-sdk"]="packages/admin/admin-sdk"
  ["admin-vite-plugin"]="packages/admin/admin-vite-plugin"
  ["better-auth"]="packages/plugins/better-auth"
  ["cli"]="packages/cli/medusa-cli"
  ["document-vault"]="packages/modules/document-vault"
  ["framework"]="packages/core/framework"
  ["medusa"]="packages/medusa"
  ["types"]="packages/core/types"
  ["utils"]="packages/core/utils"
  ["icons"]="packages/design-system/icons"
  ["ui"]="packages/design-system/ui"
  ["test-utils"]="packages/medusa-test-utils"
  ["draft-order"]="packages/plugins/draft-order"
  ["notifications"]="packages/plugins/notifications"
  ["notification-novu"]="packages/modules/providers/notification-novu"
  ["notification-registry"]="packages/modules/notification-registry"
  ["notification-user-state"]="packages/modules/notification-user-state"
  ["notification-saved-view"]="packages/modules/notification-saved-view"
  ["uam"]="packages/modules/uam"
  ["nerve"]="packages/modules/nerve"
)

# Per-package override for the "build output" directory that copy_package
# checks for presence before tarring. Medusa plugins (built with
# `medusa plugin:build`) emit to `.medusa/server/` rather than `dist/`.
declare -A BUILD_OUT=(
  ["better-auth"]=".medusa/server"
  ["notifications"]=".medusa/server"
)

# ── Parse args ────────────────────────────────────────────────────────────────
BUILD=true
SPECIFIC_PKG=""

usage() {
  echo "Usage: $0 [OPTIONS] [package-short-name]"
  echo ""
  echo "Options:"
  echo "  --no-build     Skip building (copy already-built dist/ only)"
  echo "  --list         List available packages and exit"
  echo "  -h, --help     Show this help"
  echo ""
  echo "Examples:"
  echo "  $0                      # Build + push ALL packages"
  echo "  $0 dashboard            # Build + push only @medusajs/dashboard"
  echo "  $0 --no-build dashboard # Push dashboard without rebuilding"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-build) BUILD=false; shift ;;
    --list)
      echo "Available packages:"
      for pkg in "${!PACKAGES[@]}"; do
        echo "  $pkg → ${PACKAGES[$pkg]}"
      done | sort
      exit 0
      ;;
    -h|--help) usage; exit 0 ;;
    @medusajs/*) SPECIFIC_PKG="${1#@medusajs/}"; shift ;;
    *) SPECIFIC_PKG="$1"; shift ;;
  esac
done

# ── Validate ──────────────────────────────────────────────────────────────────
if [ ! -d "$MEDUSA_DIR" ]; then
  echo "ERROR: Medusa monorepo not found at $MEDUSA_DIR"
  exit 1
fi

if [ -n "$SPECIFIC_PKG" ] && [ -z "${PACKAGES[$SPECIFIC_PKG]:-}" ]; then
  echo "ERROR: Unknown package '$SPECIFIC_PKG'. Run $0 --list to see available packages."
  exit 1
fi

# ── Build ─────────────────────────────────────────────────────────────────────
if [ "$BUILD" = true ]; then
  if [ -n "$SPECIFIC_PKG" ]; then
    echo "══════════════════════════════════════════════"
    echo "  Building @medusajs/$SPECIFIC_PKG"
    echo "══════════════════════════════════════════════"
    cd "$MEDUSA_DIR"
    yarn turbo run build --filter=@medusajs/$SPECIFIC_PKG
  else
    echo "══════════════════════════════════════════════"
    echo "  Building ALL packages (this may take a few minutes)"
    echo "══════════════════════════════════════════════"
    cd "$MEDUSA_DIR"
    yarn build
  fi
fi

# ── Copy built packages into .yalc/ ──────────────────────────────────────────
echo ""
echo "══════════════════════════════════════════════"
echo "  Copying packages to .yalc/"
echo "══════════════════════════════════════════════"

YALC_DIR="$PROJECT_DIR/.yalc/@medusajs"
mkdir -p "$YALC_DIR"

copy_package() {
  local name="$1"
  local dir="$2"
  local src="$MEDUSA_DIR/$dir"
  local dest="$YALC_DIR/$name"
  local out_dir="${BUILD_OUT[$name]:-dist}"

  if [ ! -d "$src/$out_dir" ]; then
    echo "  SKIP  $name — no $out_dir/ (build first)"
    return 1
  fi

  echo "  COPY  @medusajs/$name"
  rm -rf "$dest"

  # Copy everything except node_modules, top-level src, and test dirs.
  # Using tar to exclude dirs portably (no rsync on Windows Git Bash).
  # NOTE: `./src` is anchored to the tar root so we don't accidentally drop
  # nested `src/` dirs inside a plugin's built output (e.g. plugins emit
  # `.medusa/server/src/` which IS the shipped artifact).
  cd "$src"
  tar cf - \
    --exclude='node_modules' \
    --exclude='./src' \
    --exclude='__tests__' \
    --exclude='__mocks__' \
    --exclude='__fixtures__' \
    --exclude='.turbo' \
    . | (mkdir -p "$dest" && cd "$dest" && tar xf -)

  return 0
}

PUSHED=0
FAILED=0

if [ -n "$SPECIFIC_PKG" ]; then
  if copy_package "$SPECIFIC_PKG" "${PACKAGES[$SPECIFIC_PKG]}"; then
    PUSHED=$((PUSHED + 1))
  else
    FAILED=$((FAILED + 1))
  fi
else
  for pkg in "${!PACKAGES[@]}"; do
    if copy_package "$pkg" "${PACKAGES[$pkg]}"; then
      PUSHED=$((PUSHED + 1))
    else
      FAILED=$((FAILED + 1))
    fi
  done
fi

echo ""
echo "══════════════════════════════════════════════"
echo "  Done! Copied $PUSHED packages ($FAILED skipped)"
echo "══════════════════════════════════════════════"
echo ""
echo "Packages in .yalc/:"
ls -1 "$YALC_DIR" 2>/dev/null | sed 's/^/  @medusajs\//'
echo ""
echo "Next steps:"
echo "  • If dev container is running:  ./scripts/yalc-refresh.sh"
echo "  • If starting fresh:            docker compose --profile dev restart medusa-dev"
