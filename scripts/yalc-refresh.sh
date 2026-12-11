#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════════════════════
# yalc-refresh.sh — Apply latest yalc packages inside the running dev container
# and restart the Medusa dev server.
#
# Prerequisites:
#   1. Run ./scripts/yalc-push-all.sh first (updates .yalc/ on host)
#   2. Dev container must be running: docker compose --profile dev up
#
# What this does:
#   1. Overlays the package's built artifact + package.json from .yalc into
#      node_modules (preserves pnpm symlinks). Regular packages ship a
#      `dist/` directory; Medusa plugins (built via `medusa plugin:build`)
#      ship `.medusa/server/` instead. Both layouts are overlaid when
#      present, so the script handles packages and plugins uniformly.
#   2. Clears the Vite dependency cache
#   3. Restarts the dev container so changes take effect
# ══════════════════════════════════════════════════════════════════════════════
set -euo pipefail

CONTAINER="cortex-base-medusa-dev"

# ── Check container is running ────────────────────────────────────────────────
if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER}$"; then
  echo "ERROR: Container '$CONTAINER' is not running."
  echo "Start it with: docker compose --profile dev up -d"
  exit 1
fi

echo "══════════════════════════════════════════════"
echo "  Refreshing yalc packages in $CONTAINER"
echo "══════════════════════════════════════════════"

# ── Overlay yalc packages into node_modules ───────────────────────────────────
docker exec "$CONTAINER" sh -c '
  if [ -d /app/.yalc/@medusajs ]; then
    echo "[refresh] Overlaying @medusajs packages from .yalc..."
    for pkg_dir in /app/.yalc/@medusajs/*/; do
      if [ -d "$pkg_dir" ]; then
        pkg_name=$(basename "$pkg_dir")
        target="/app/node_modules/@medusajs/$pkg_name"
        if [ -d "$target" ]; then
          echo "[refresh]   @medusajs/$pkg_name"
          cp "$pkg_dir/package.json" "$target/package.json"
          find "$pkg_dir" -maxdepth 1 -name "*.js" -exec cp {} "$target/" \;
          # Regular packages ship dist/.
          if [ -d "$pkg_dir/dist" ]; then
            rm -rf "$target/dist"
            cp -r "$pkg_dir/dist" "$target/dist"
          fi
          # Medusa plugins ship .medusa/server/ via `medusa plugin:build`.
          if [ -d "$pkg_dir/.medusa" ]; then
            rm -rf "$target/.medusa"
            cp -r "$pkg_dir/.medusa" "$target/.medusa"
          fi
        else
          echo "[refresh]   @medusajs/$pkg_name (new)"
          cp -r "$pkg_dir" "$target"
        fi
      fi
    done
    echo "[refresh] Clearing Vite cache..."
    rm -rf /app/node_modules/.vite
    echo "[refresh] Done."
  else
    echo "[refresh] No .yalc/@medusajs directory found. Run yalc-push-all.sh first."
    exit 1
  fi
'

# ── Restart the container to pick up changes ──────────────────────────────────
echo ""
echo "Restarting $CONTAINER..."
docker restart "$CONTAINER"

echo ""
echo "══════════════════════════════════════════════"
echo "  Refresh complete!"
echo "══════════════════════════════════════════════"
echo ""
echo "The dev server is restarting. Watch logs with:"
echo "  docker compose --profile dev logs -f medusa-dev"
