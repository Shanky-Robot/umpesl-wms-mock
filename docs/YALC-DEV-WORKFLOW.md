# Yalc-Style Dev Overlay (cortex-base)

> Folder layout: `cortex-base/` (this project) + `cortex-core/` (the
> forked Medusa monorepo) sit side-by-side under `cidtek-medusa/`.

How this repo iterates on the **forked Medusa monorepo** without publishing
to Verdaccio for every change.

The moving parts already live in the repo:

- [`docker-compose.yml`](../docker-compose.yml) — bind-mounts `./.yalc` and
  auto-applies the overlay on every container start
- [`scripts/yalc-push-all.sh`](../scripts/yalc-push-all.sh) — build + stage
  packages from the fork into `.yalc/`
- [`scripts/yalc-refresh.sh`](../scripts/yalc-refresh.sh) — apply a fresh
  push into the running container and restart it

---

## 0. Quick start (new dev, from zero)

Five one-time steps to get the workflow running:

1. **Clone the fork** next to `cortex-base/`:
   ```bash
   git clone <medusa-fork-url> ../cortex-core
   ```
2. **Install fork deps** (so `yarn build` works):
   ```bash
   (cd ../cortex-core && yarn install)
   ```
3. **Copy the env template**:
   ```bash
   cp .env.template .env
   ```
4. **Build the prod image once** — it seeds the dev container's
   `node_modules/` via a named volume on first run:
   ```bash
   docker compose --profile prod build medusa
   ```
5. **Start the dev profile**:
   ```bash
   docker compose --profile dev up -d
   ```

That's the entire setup. Everything else (`.yalc/` gitignore, bind mount,
startup overlay) is already wired in the repo.

**Day-to-day, only three steps repeat:**

```bash
# 1. edit source in ../cortex-core/packages/<pkg>/src/…
# 2. stage the build
bash scripts/yalc-push-all.sh ui
# 3. apply into the running container
bash scripts/yalc-refresh.sh
# 4. hard-refresh the browser (Ctrl+Shift+R)
```

The rest of this doc explains what each piece does and how to debug when
a change doesn't show up.

---

## 1. The three stages

```
┌──────────────────────────────────────────────────────────────────────┐
│  HOST                                                                 │
│                                                                       │
│   ../cortex-core/packages/…                cortex-base/                     │
│   ├── src/                            ├── package.json  (unchanged —  │
│   └── dist/  ◄── yarn build           │   points at Verdaccio vers.)  │
│       │                               ├── .yalc/@medusajs/<pkg>/      │
│       └── yalc-push-all.sh ──────────►│       (dist + package.json)   │
│                                       └── docker-compose.yml          │
└─────────────────────────────────────────┬─────────────────────────────┘
                                          │
         (A) on `up` / `restart` the compose `command:` auto-runs
         (B) `yalc-refresh.sh` forces it while the container is up
                                          │
                                          ▼
┌──────────────────────────────────────────────────────────────────────┐
│  CONTAINER  cortex-base-medusa-dev                                      │
│                                                                       │
│   /app/.yalc/@medusajs/<pkg>/   ◄── bind-mounted ro from host         │
│   /app/node_modules/@medusajs/<pkg>/                                  │
│     ├── dist/         ◄── replaced by overlay                         │
│     └── package.json  ◄── replaced by overlay                         │
│   /app/node_modules/.vite/      ◄── wiped by overlay                  │
└──────────────────────────────────────────────────────────────────────┘
```

**What runs automatically (zero manual action):**

Every time `medusa-dev` starts — whether from `up`, `restart`, or a crash
— the compose `command:` in [`docker-compose.yml`](../docker-compose.yml)
loops over `/app/.yalc/@medusajs/*/` and copies each `dist/` + `package.json`
on top of the installed package in `/app/node_modules/@medusajs/<pkg>/`,
then wipes `/app/node_modules/.vite`. If `.yalc/` is empty, it's a no-op.

**What you run manually:**

- `scripts/yalc-push-all.sh` — because building the fork and writing into
  `.yalc/` has to happen **on the host** (the fork source isn't mounted
  inside `medusa-dev`).
- `scripts/yalc-refresh.sh` — because a fresh `.yalc/` doesn't trigger the
  compose `command:` by itself; you need a container restart (or the
  refresh script, which wraps that).

`package.json` is never edited — CI and prod still install from Verdaccio.
`.yalc/` is gitignored.

---

## 2. Prerequisites

- Forked `medusa` monorepo cloned as a sibling of this repo at
  `../cortex-core/`, with `yarn install` run inside it
- Docker Desktop 4+ and the repo's dev profile running
  (`docker compose --profile dev up`)
- Git Bash / WSL / macOS / Linux bash — the scripts are bash

No yalc install required. The scripts use plain `tar` + `cp`.

---

## 3. One-time setup

Already wired in this repo:

- `.yalc/` is gitignored
- [`docker-compose.yml`](../docker-compose.yml) mounts `./.yalc:/app/.yalc:ro`
  and runs the overlay in its `command:` block
- Service **`medusa-dev`**, container **`cortex-base-medusa-dev`** — both
  scripts assume these names

Setup is: **clone `../cortex-core/`, start the dev profile, and you're done.**

---

## 4. Daily iteration loop

### 4.1. Edit → push

```bash
# In the fork — edit src/ as usual
cd ../cortex-core/packages/design-system/ui

# From cortex-base/ — rebuilds the single package + stages into .yalc/
bash scripts/yalc-push-all.sh ui
```

Short names recognised by the script (use `--list` to print the table):
`ui`, `dashboard`, `admin-shared`, `admin-sdk`, `admin-vite-plugin`, `cli`,
`framework`, `medusa`, `types`, `icons`, `test-utils`, `draft-order`.

Running without an argument rebuilds every package — slow; stick to a
single short name in daily work.

Flags:

- `--no-build <pkg>` — skip `yarn build`, just re-copy an existing `dist/`
- `--list` — print the short-name → path table

### 4.2. Get it into the running container

Pick whichever fits the moment:

| Situation | Command |
|---|---|
| Container already running, want changes now | `bash scripts/yalc-refresh.sh` |
| Container not yet running | `docker compose --profile dev up -d` |
| Want a plain restart | `docker compose --profile dev restart medusa-dev` |

All three routes end up running the compose `command:` overlay — the only
difference is `yalc-refresh.sh` additionally pre-applies the overlay via
`docker exec` before restarting, which gives you a log line confirming the
copy even before the container comes back up.

Watch logs:

```bash
docker compose --profile dev logs -f medusa-dev
```

You'll see `[dev] @medusajs/<pkg> (overlay)` lines from the compose
`command:` and `[refresh] @medusajs/<pkg>` lines from `yalc-refresh.sh`.

### 4.3. Hard-refresh the browser

Ctrl+Shift+R (Windows/Linux) or Cmd+Shift+R (macOS). If stale behaviour
persists: DevTools → Network → tick **Disable cache** → reload.

### 4.4. One-liner for rapid iteration

```bash
bash scripts/yalc-push-all.sh ui && bash scripts/yalc-refresh.sh
```

---

## 5. Host-side overlay (fixes IDE red squiggles)

Your editor reads types from the **host's** `node_modules/`. Both the
compose `command:` and `yalc-refresh.sh` only write **inside the
container**, so after adding a new export to the fork the app runs fine
but the IDE shows "Module has no exported member 'X'".

Mirror the staged build into the host's `node_modules/` once per push:

```bash
pkg=ui                                                # adjust per package
rm -rf node_modules/@medusajs/$pkg/dist
cp -r .yalc/@medusajs/$pkg/dist node_modules/@medusajs/$pkg/dist
cp .yalc/@medusajs/$pkg/package.json node_modules/@medusajs/$pkg/package.json
```

A subsequent `pnpm install` will restore the Verdaccio copy — that's fine,
re-run the above when you resume iterating.

---

## 6. Verification & diagnostics

Three spot checks if a change isn't showing up:

**6.1. The fork produced the build you expect:**

```bash
grep -l 'mySymbol' ../cortex-core/packages/design-system/ui/dist/**/*.js | head
```

**6.2. Staging copied it through:**

```bash
grep -l 'mySymbol' .yalc/@medusajs/ui/dist/**/*.js | head
```

**6.3. The container has it after refresh:**

```bash
docker exec cortex-base-medusa-dev \
  grep -rl 'mySymbol' /app/node_modules/@medusajs/ui/dist | head
```

- 6.1 empty → fork didn't build the symbol; fix the source.
- 6.2 empty but 6.1 has it → rerun `bash scripts/yalc-push-all.sh <pkg>`.
- 6.3 empty but 6.2 has it → rerun `bash scripts/yalc-refresh.sh`.

**Installed version at runtime:**

```bash
docker exec cortex-base-medusa-dev \
  node -e "console.log(require('@medusajs/ui/package.json').version)"
```

---

## 7. Common pitfalls

### 7.1. Editing `src/` inside `.yalc/` has no effect

The staged tree only contains `dist/` + metadata — `yalc-push-all.sh` tar
excludes `src/`, `node_modules/`, `__tests__/`, `__mocks__/`,
`__fixtures__/`, and `.turbo/`. Edits belong in the real fork; the push
script is how they reach `.yalc/`.

### 7.2. Refresh fails: "Container 'cortex-base-medusa-dev' is not running"

Start the dev profile first: `docker compose --profile dev up -d`. On
first start Docker seeds `dev_node_modules` from the prod image's
`node_modules/`, so you need the prod image built at least once:
`docker compose --profile prod build medusa`.

### 7.3. Vite serves stale code

Both the compose `command:` and `yalc-refresh.sh` wipe
`/app/node_modules/.vite`. If stale code persists, hard-refresh the
browser (§4.3) and confirm the container actually restarted — `docker ps`
should show a recent `Up` time for `cortex-base-medusa-dev`.

### 7.4. `pnpm install` wipes the host-side overlay

The installer restores the Verdaccio-resolved version over §5's host
overlay. Expected — re-run §5 when you resume iterating.

### 7.5. New transitive dependency added in the fork

If the fork adds a new runtime dep the consumer doesn't have, the overlay
copies `dist/` but the import fails because `/app/node_modules/<newdep>/`
doesn't exist. Add the dep to `cortex-base/package.json` and `pnpm install`,
or publish a new version to Verdaccio.

### 7.6. Staged output missing `dist/`

`yalc-push-all.sh` skips packages whose `$src/dist/` doesn't exist. Make
sure the build step in the fork succeeded — the script echoes
`SKIP  <pkg> — no dist/ (build first)`.

### 7.7. Prod profile shares port 9000

Dev and prod both bind `9000:9000`. Stop one before starting the other:
`docker compose --profile prod down` before `--profile dev up`, and vice
versa.

### 7.8. The overlay does not leak into prod

Only the `medusa-dev` service has the overlay `command:` and the `.yalc/`
mount. The prod service (`medusa`) has no knowledge of either. `.yalc/` is
gitignored, so it never ends up in images built from the repo.

---

## 8. Package map

Script: [`scripts/yalc-push-all.sh`](../scripts/yalc-push-all.sh) (the
`PACKAGES` associative array near the top).
Fork path (host, relative to this repo): `../cortex-core/`.

| Short name | Full npm name | Path inside fork | Active changes? |
|---|---|---|---|
| `ui` | `@medusajs/ui` | `packages/design-system/ui` | **heavy** — see below |
| `dashboard` | `@medusajs/dashboard` | `packages/admin/dashboard` | sidebar configuration provider — see below |
| `admin-shared` | `@medusajs/admin-shared` | `packages/admin/admin-shared` | not modified |
| `admin-sdk` | `@medusajs/admin-sdk` | `packages/admin/admin-sdk` | not modified |
| `admin-vite-plugin` | `@medusajs/admin-vite-plugin` | `packages/admin/admin-vite-plugin` | not modified |
| `cli` | `@medusajs/cli` | `packages/cli/medusa-cli` | not modified |
| `framework` | `@medusajs/framework` | `packages/core/framework` | not modified |
| `medusa` | `@medusajs/medusa` | `packages/medusa` | not modified |
| `types` | `@medusajs/types` | `packages/core/types` | not modified |
| `icons` | `@medusajs/icons` | `packages/design-system/icons` | not modified |
| `test-utils` | `@medusajs/test-utils` | `packages/medusa-test-utils` | not modified |
| `draft-order` | `@medusajs/draft-order` | `packages/plugins/draft-order` | not modified |

**Only two fork packages have real customisations today** — `@medusajs/ui`
and `@medusajs/dashboard`. The rest are wired for staging so you can
hot-swap them if needed, but nothing has been changed inside them.

### What's in `@medusajs/ui`

Progressive-enhancement changes, all gated by feature flags so removing
the fork degrades to stock Medusa with no app-code changes:

- **Feature-flag registry** — `setFeatureFlags`, `isFeatureEnabled`,
  `getFeatureFlags` (`src/utils/feature-flags.ts`)
- **`Table` dispatcher** — plain `<table>` by default; AG Grid when
  `enhancedTable` is on (`src/components/table/table.tsx` +
  `table-enhanced.tsx`)
- **`DataTable.Toolbar` optional props** — `filterDefinitions`,
  `groupByDefinitions`, `searchField`, `searchPlaceholder`, `savedViewsKey`,
  `toolbarActions`, `csvExport`, `disableCsvExport`; activated when
  `advancedToolbar` is on
  (`src/blocks/data-table/components/data-table-toolbar.tsx`)
- **`DataTable.Pagination` rows-per-page selector** — gated by
  `enhancedPagination`
  (`src/blocks/data-table/components/data-table-pagination.tsx`)
- **Advanced filter toolbar internals** — `+ Add Filter` dropdown,
  filter chips, filter popovers with 5 filter types + date presets, saved
  views, share-view dialog, built-in CSV export, Group By aggregation
  (`src/blocks/data-grid/*` — marked `@internal`, not for consumer imports)
- **Enhancement context** — lets the enhanced toolbar, table, and
  pagination share state without consumer plumbing
  (`src/blocks/data-table/context/data-table-enhancement-context.tsx`)

Consumer activation lives in
[`src/admin/feature-flags.ts`](../src/admin/feature-flags.ts) and is
triggered by
[`src/admin/widgets/feature-flags-init.tsx`](../src/admin/widgets/feature-flags-init.tsx).
Deleting that widget file is the supported path back to stock UI.

### What's in `@medusajs/dashboard`

- `src/lib/sidebar/merge-config.ts` — merges consumer-supplied sidebar
  config with the dashboard's built-in module list, including the
  `allModules` escape hatch used by `isModuleVisible()`
- `src/providers/sidebar-config-provider/*` — React context that reads
  `window.__MEDUSA_SIDEBAR_CONFIG__` at boot and exposes hide/show,
  ordering, and category-grouping helpers to the shell
- See [SIDEBAR-CONFIG.md](SIDEBAR-CONFIG.md) for the consumer-facing API

### Typical daily-work subset

```bash
bash scripts/yalc-push-all.sh ui          # most common
bash scripts/yalc-push-all.sh dashboard   # sidebar / shell work
bash scripts/yalc-push-all.sh             # everything (rare; slow)
bash scripts/yalc-push-all.sh --list      # print the short-name table
```

---

## 9. Summary

- **`package.json` stays pinned to Verdaccio versions** — never edit it to
  point at `.yalc/`.
- **`scripts/yalc-push-all.sh <pkg>`** (manual, host) — builds the fork
  package and stages `dist/` + `package.json` into `.yalc/`.
- **Container startup** (automatic) — the compose `command:` for
  `medusa-dev` copies `.yalc/@medusajs/*/dist/` + `package.json` into
  `/app/node_modules/@medusajs/*/` and wipes `/app/node_modules/.vite`.
- **`scripts/yalc-refresh.sh`** (manual, host) — applies a fresh push to
  the already-running container and restarts it.
- **Host-side overlay** (§5) fixes IDE red squiggles; `pnpm install`
  reverts it.
- **Hard-refresh the browser** after every overlay.
