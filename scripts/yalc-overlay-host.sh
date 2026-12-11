#!/usr/bin/env bash
#
# Apply the .yalc package overrides into the HOST node_modules.
#
# The dev container does this on every boot (see the `medusa-dev` command in
# docker-compose.yml). When Medusa runs on the host instead — for instant hot
# reload — nothing performs that step, so `node_modules` keeps whatever
# `pnpm install` resolved from Verdaccio and local builds of the fork packages
# (dashboard, admin-shared, plugins, …) are silently ignored.
#
# Only `dist/`, `.medusa/`, `package.json` and any root-level `*.js` are copied,
# mirroring the container: each package's own nested `node_modules` is left
# alone so pnpm's symlink graph stays intact.
#
# Usage:
#   ./scripts/yalc-overlay-host.sh            # overlay everything in .yalc
#   ./scripts/yalc-overlay-host.sh dashboard  # overlay only matching packages
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
YALC_DIR="$ROOT/.yalc"
MODULES_DIR="$ROOT/node_modules"
FILTER="${1:-}"

if [ ! -d "$YALC_DIR" ]; then
  echo "[yalc-overlay] no .yalc directory at $YALC_DIR — nothing to do."
  exit 0
fi
if [ ! -d "$MODULES_DIR" ]; then
  echo "[yalc-overlay] no node_modules at $MODULES_DIR — run 'pnpm install' first." >&2
  exit 1
fi

applied=0
skipped=0

# Packages declared in package.json as `file:.yalc/<pkg>` are symlinked by pnpm
# straight at the .yalc directory — they already ARE the local build, and
# copying onto them is a copy-onto-itself (which aborts the run). Resolve the
# list from package.json rather than probing the filesystem: Windows junctions
# do not resolve reliably through `pwd -P` under git-bash.
FILE_LINKED="$(cd "$ROOT" && node -e "
try {
  const p = require('./package.json');
  const d = { ...(p.dependencies || {}), ...(p.devDependencies || {}) };
  console.log(
    Object.entries(d)
      .filter(([, v]) => String(v).startsWith('file:.yalc/'))
      .map(([k]) => k)
      .join(' ')
  );
} catch { console.log(''); }
" 2>/dev/null || true)"

for scope_dir in "$YALC_DIR"/@*/; do
  [ -d "$scope_dir" ] || continue
  scope="$(basename "$scope_dir")"

  for pkg_dir in "$scope_dir"*/; do
    [ -d "$pkg_dir" ] || continue
    pkg_name="$(basename "$pkg_dir")"

    if [ -n "$FILTER" ] && [[ "$pkg_name" != *"$FILTER"* ]]; then
      continue
    fi

    target="$MODULES_DIR/$scope/$pkg_name"

    if [ ! -f "$pkg_dir/package.json" ]; then
      echo "  $scope/$pkg_name (skip — no package.json)"
      skipped=$((skipped + 1))
      continue
    fi

    # Regular packages ship dist/; Medusa plugins (medusa plugin:build) ship
    # .medusa/server instead. Skip only when NEITHER is present.
    if [ ! -d "$pkg_dir/dist" ] && [ ! -d "$pkg_dir/.medusa" ]; then
      echo "  $scope/$pkg_name (skip — no dist/ or .medusa/)"
      skipped=$((skipped + 1))
      continue
    fi

    if [[ " $FILE_LINKED " == *" $scope/$pkg_name "* ]]; then
      echo "  $scope/$pkg_name (skip — file:.yalc dep, already live)"
      skipped=$((skipped + 1))
      continue
    fi

    if [ -d "$target" ]; then
      if [ -d "$pkg_dir/dist" ]; then
        rm -rf "$target/dist"
        cp -r "$pkg_dir/dist" "$target/dist"
      fi
      if [ -d "$pkg_dir/.medusa" ]; then
        rm -rf "$target/.medusa"
        cp -r "$pkg_dir/.medusa" "$target/.medusa"
      fi
      cp "$pkg_dir/package.json" "$target/package.json"
      find "$pkg_dir" -maxdepth 1 -name '*.js' -exec cp {} "$target/" \; 2>/dev/null || true
      echo "  $scope/$pkg_name (overlay)"
    else
      mkdir -p "$MODULES_DIR/$scope"
      cp -r "$pkg_dir" "$target"
      echo "  $scope/$pkg_name (new — full copy)"
    fi
    applied=$((applied + 1))
  done
done

# Vite pre-bundles @medusajs/dashboard into node_modules/.vite/deps and that
# cache survives a dev-server restart, so a freshly overlaid dashboard would
# otherwise keep serving the stale chunk.
if [ -d "$MODULES_DIR/.vite" ]; then
  rm -rf "$MODULES_DIR/.vite"
  echo "[yalc-overlay] cleared node_modules/.vite (stale Vite dep cache)"
fi

echo "[yalc-overlay] applied $applied package(s), skipped $skipped."
