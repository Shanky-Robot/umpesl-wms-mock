# Stack notes – UMPESL WMS Phase 1 clickable mock

_Step 1 (discovery), 11-12-2026._

## What the two repos are

### cortex-base (main codebase)
- **MedusaJS v2 backend + admin** (`medusa develop`), Cidroy's "Cortex" platform. TypeScript, pnpm 9, Node ≥ 20.
- Admin UI = **modified `@medusajs/dashboard` 2.1303.35** + **`@medusajs/ui` 4.104.31** (a fork), React 18.3, react-router-dom 6, react-i18next, `@tanstack/react-query`, AG Grid Community 35, react-hook-form + zod.
- Admin extensions live in `src/admin/` (routes, widgets, `sidebar-config.ts`, `i18n/`). WMS work already exists there: `src/admin/routes/wms/page.tsx` (Water Network), `src/admin/lib/wms.ts` (NodeKind circle | ulb | dma | sub_dma, `GET /admin/me/tenant`), `src/admin/components/wms/*` (ProjectSwitcher, AreaPicker, WmsGrid…).
- Auth: Better Auth (`@cortex/better-auth`), Cerbos policies (TypeScript), `@cortex/uam`, `@cortex/tenancy`, Novu notifications.
- **Blocker for running the real admin here:** `.npmrc` pins `@medusajs/*` and `@cortex/*` to a private Verdaccio (`15.207.217.83:4873`), which is not reachable from the build machine, and the admin needs Postgres, Redis and Cerbos at run time. A static, no-server mock cannot run inside `medusa develop`.

### Voltas-main (POC for GIS and hydraulics)
- Node/Express + PostgreSQL/PostGIS + GeoServer backend; **no-build browser frontend** (`frontend/`, ES modules, React from an import map).
- GIS: MapLibre GL (primary), Leaflet (fallback), SVG map (offline fallback); `epanet-js` for runs; 3-D scene (three.js).
- Data: `data/gis-delivered/<town>.js` – the five pilot towns' networks (nodes, pipes, consumers, valves, isolation sets, DMA boundaries), delta-encoded; decoder in `frontend/src/lib/gisdecode.js`. MIT licence.

## Where the mock lives

`cortex-base/wms-mock/` – a **standalone Vite + React 18 + TypeScript app inside the repo**, using the **public `@medusajs/ui` 4.2.14** (last React-18 line; same components and tokens as the fork) and `@medusajs/ui-preset` with Tailwind 3. It does not touch the Medusa backend or the forked dashboard, so it builds anywhere and ships as a static site.

The page shell follows the **v1.2 Module 2 Final UI kit** (dashboard-fork sidebar 220 px, Project switcher, Inbox, 8 main menu groups, 11 Settings groups, top bar with Circle · ULB · DMA scope selector). The kit CSS (Design System v1.0 tokens, light + dark) is extracted from the v1.2 HTML and scoped under `.v12`, so it does not leak into Medusa UI components (drawers, dropdowns, toasts, tooltips), which render with the same token names.

```
wms-mock/
  src/wms/shell/        app shell: sidebar menus, scope picker, ⌘K search, inbox, user menu, idle warning, 403/404
  src/wms/auth/         session, sign-in (password → 2FA, phone OTP, forgot password), demo user table
  src/wms/spec/         screen registry; v1.2 content renderer + interaction layer; Module 2 engine (ported prototype)
  src/wms/modules/      data-driven React re-implementations per module code (UAM, STLM, AMI, GHM, …) – grows per increment
  src/wms/dev/          /__screens, /__flows (flow runner + driver.js tours), /__demo (demo controls)
  mock/seed/            deterministic seed (org hierarchy, users, …)
  mock/msw/handlers/    mock API at SRS v1.3 paths (/admin/*, /auth/*, /consumer/v1/*, …)
  mock/screens.json     271-screen index generated from v1.2
  scripts/              extract-v12.mjs (v1.2 → screens.json, content, kit CSS), port-m2-engine.mjs
  docs/                 this file, OPEN_POINTS, LICENSES, MOCK_DATA, DEMO_SCRIPT, inputs/
```

## How screens are built

1. **Generated index** – `scripts/extract-v12.mjs` reads the structured data embedded in `UMPESL_WMS_Phase1_UI_Screens_All_v1.2.html` (`__SCR__` 202 screens, `__ORDER__` 271 entries incl. 69 Module 2 page states, `__META__` routes/APIs/components, menus, icons, instrument images) and writes `mock/screens.json` plus the content and kit CSS.
2. **Every screen renders on day one** from its v1.2 content (same titles, fields, columns, sample values, buttons) inside the React shell, with an interaction layer: tabs, pills, switches, editable fields, row → detail drawer, export → CSV download, governed saves → maker-checker 202, next/continue → the v1.2 "Next" screen, EXP gating, view-only refusal.
3. **Module 2** page states are rendered by the v1.2 Module 2 prototype engine, ported to an ES-module factory (live ticker, P&ID viewer, builder with drag/connect/bind, DWG wizard, overlays).
4. **Increments replace screens with data-driven React pages** (MSW + seed + `@medusajs/ui`), listed as "React (data-driven)" in `/__screens`.

## Run

```bash
cd wms-mock && pnpm install
pnpm dev          # http://localhost:5199  (or from cortex-base root: pnpm dev:mock)
pnpm build        # static build in wms-mock/dist (or: pnpm build:mock)
```
`dist/` works from any static host (service worker) and from `file://` / sandboxed iframes (in-page fetch mock + hash or memory router). For a sub-path host set `VITE_BASENAME=/sub/path` at build time.

## What is ported from Voltas-main
- The delivered **Jhansi network** (pipes, valves, tanks, DMA boundaries, consumers) via its decoder, converted to GeoJSON at build time (step 5).
- MapLibre map patterns: offline-first basemap tiers ("no basemap" is a first-class choice), layer legend, feature panel, trace highlighting, run playback.
- epanet-js is **not** run; EPS results are precomputed JSON (brief rule).
