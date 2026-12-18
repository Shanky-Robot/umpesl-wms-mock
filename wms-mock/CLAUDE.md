# CLAUDE.md – UMPESL WMS clickable mock (`wms-mock/`)

This file is the hand-over for anyone (human or Claude) continuing work on the mock. Read it fully before the next BA prompt. The repository root `CLAUDE.md` is for the **Cortex** backend (MedusaJS v2 + Cerbos); its git and commit rules apply here too, its module/Cerbos rules do not (the mock has no backend).

Status: 18-12-2026, after the **BA "Reports and Analytics" prompt v1.7** (report `docs/report-v1.7-analytics.md`). Branch `wms-mock-v1.7`; each push also goes to `main` (Shanky, 18-12-2026).

---

## 1. What the mock is

- A **front-end-only clickable demo** of the UMPESL AMRUT 2.0 Smart Water Management System, Phase 1: every role, realistic mock data, no real backend, devices, SMS or personal data.
- It is the **reference for the real build** on Cortex. Screens, roles, API shapes and data rules should carry over.
- Work arrives as numbered **BA prompts** from Cidroy (the BA). Each prompt has a plan, batches, checks and a hand-over (see §10 for the history).
- Source documents (in `inputs/`, git-ignored, may hold personal data – never copy personal data into the mock or docs):
  - PRD v2.4.1 (`inputs/PRD.txt`), SRS v1.3 (`inputs/SRS.txt`), UI Screens v1.2 (`inputs/UI_Screens_v1.2.html`, 271 screens), DB Baseline 1.3 (`inputs/db_baseline_1.3/`), tag sheet, electrical files, Figma exports (`inputs/figma/`).
  - **Precedence when they disagree: PRD → SRS → DB Baseline → v1.2 screens → current mock.** Every disagreement goes into `docs/DECISIONS.md`.
- Figma "WMS" file (v1.5 design source): internal. **Never put the Figma link or file key in client-facing material.** Never write a `FIGMA_TOKEN` into a file, log or commit. The MCP read limit (Starter/View seat) is hit after a few calls; the working source is the PDF export (§8).

## 2. Run and check

Package manager: pnpm through `npx -y pnpm@9.15.9` (no global pnpm). Node 20+.

```bash
cd wms-mock
npx -y pnpm@9.15.9 install
npx -y pnpm@9.15.9 dev            # http://localhost:5199 (vite.config.ts; host true)
npx tsc -p tsconfig.json --noEmit  # typecheck (strict)
npx -y pnpm@9.15.9 run build       # dist/ + dist-file/ + dist/UMPESL_WMS_Mock_v1.2.html (single offline file, ~28 MB)
node tests/scripts/smoke-v12.cjs   # crawl of all 294 screens (dev server must run)
```

- The dev server on **5199** is usually already running in the user's session – **do not stop it**; stop only processes you started. (`.claude/launch.json` says 5173 and is wrong for this app; it stays unstaged.)
- The single-file name is hard-coded as `UMPESL_WMS_Mock_v1.2.html` in `package.json` "build" and `scripts/copy-single-file.mjs`. Renaming to v1.4/v1.5 was offered; the user has not answered.
- Demo sign-in (seed only, `mock/seed/users.ts` `DEMO_PASSWORD`): password **`Demo@1234`**, two-factor **`123456`**. Users: `sa@` (SA, Ravi Sharma), `pa@` (PA), `pa.purnia@` (PA, 2nd project), `mg@`, `de@`, `ua.jhansi@`, `ua.bareilly@`, `cr.jhansi@`, `fe.jhansi@`, `vw@`, `sup@` – all `@demo.umpesl.in`; state demos `locked@`, `invite.expired@`, `suspended@`.
- Dev pages: `/__screens` (index), `/__coverage` (v1.6: wireframe column and filter, reasons for Back-end only and removed rows, formula links), `/__demo` (flags incl. "inject error on next call", reset), `/__checks`, `/__flows`, `/__ui` (v1.5 component gallery). Settings › Calculation reference (`/settings/calculation-reference`, ADD-12) lists F-01…F-50 and the PRD 15.2 defaults. **A new `/__x` dev route must also be added to `isAppPath()` in `src/main.tsx`**, or the router sends it to `/login`.

## 3. Stack

Vite 6, React 18.3, TypeScript strict, React Router 6, MSW 3 (service worker; fetch patch on `file://`/sandboxed iframe), `@medusajs/ui` 4.2.14 + Tailwind 3 with `@medusajs/ui-preset` (darkMode `class`), the v1.2 kit CSS, ECharts 6, MapLibre GL 6 (offline style, no Google/Bing/Mapbox tiles), @xyflow/react (P&ID builder), epanet-js 0.9.0 (in a Web Worker), date-fns-tz, zod, i18next (EN/HI). Fonts/icons (v1.5): `@fontsource/plus-jakarta-sans` (OFL), `@material-symbols/svg-400` (Apache-2.0). No lint setup (D-37). **No new libraries without agreement**; every addition goes into `docs/LICENSES.md` (open source only: OFL/MIT/Apache; GPL only where already agreed, e.g. LibreDWG D-59).

## 4. Code layout

```
wms-mock/
  CLAUDE.md                this file
  index.html               inline theme script (applies dark before first paint, v1.5)
  mock/
    db.ts                  in-memory DB in localStorage, SEED_VERSION ('s15'), SEED_CLOCK = 09-12-2026 18:30 IST, reset
    seed/*.ts              seeds per domain (org, users, consumers, ami, ops, cfg, acw, dap)
    master.ts              master register of tag and pump IDs (one source for every page)
    access.ts, permissions.ts   role × menu access levels (permissionsFor) and the v1.6 permission matrix (export grant, personal data, NRW)
    req-screen-map.json    cross-cutting requirement → demo screens; Back-end only list
    audit-trail.ts         wrapForAudit(): every mutating handler writes an audit row
    msw/util.ts            sendError, currentUser, scopeIds, inScope, masking helpers, paginate
    msw/handlers/*.ts      mock API per domain; governance.ts = maker-checker; uam.ts = invites/users; tenancy.ts = Projects/wizard
    screens.json, screens-added.json, screens-overrides.json   screen registry inputs
  src/
    main.tsx               CSS import order (tokens.css last), router choice, isAppPath()
    App.tsx                routes (auth, print, dev pages, console catch-all)
    wms/
      theme/tokens.css     v1.5 design tokens (light = Figma, dark = derived) + shell/page/table overrides
      ui/                  v1.5 shared components: Icon.tsx, kit.tsx, ui.css, Gallery.tsx (/__ui)
      auth/                Login.tsx (WEB-M1-01/03/04/25), SignUp.tsx (WEB-M1-02, WEB-M1-24), session.tsx
      shell/               Shell (sidebar, top bar, user menu, crumbs), ConsoleRoute, SoloRoute, ScopePicker, SearchPalette
      spec/                registry (SCREENS, screenFor, byId, pathOf, menuIndex), SpecScreen (v1.2 HTML), M2 engine host
        generated/         kit.css, m2engine.js, m2-data.json – GENERATED, NEVER HAND-EDIT
      modules/<code>/      React pages: uam, tenancy, ami, aln, acw, dap, dtw, ena, ghm, graphs, hyd, stlm, wbn, cfg, v12, v13, shr
      modules/registry.ts  REACT_SCREENS: screen ID → React page
      modules/v16/         v1.6 pages: Shared (SHR-*), Uam, Ami, GisOps, Sheets (SHR-13/15), CalcRef (ADD-12); handlers v16uam/v16ami/v16ops (/admin/v16/*, Proposed)
      ui/ReqChips.tsx      requirement chips + phase badge in every page header (titles from the registry)
      ui/a11yNames.ts      names unnamed icon close buttons in dialog headers (D-111)
    requirements/          registry.json (GENERATED by scripts/build-requirements.mjs: PRD+SRS IDs, W-01..W-55, F-01..F-50, PRD 15.2 defaults) + registry.ts helpers
      modules/shr/kit.tsx  Page, DataTable (search/filters/pills/export/pagination), Status, useApi, Loading, ErrorBanner
      lib/                 api.ts (api() + token), format.ts (IST dates, INR), ui-state.ts (theme etc.)
      dev/                 DemoControls, CoveragePage, ChecksPage, ScreensIndex
  scripts/                 extract-v12.mjs, port-m2-engine.mjs (regenerate generated/), gap-audit.ts, build-gis.mjs,
                           copy-single-file.mjs, v13/ v14/ data scripts, v15/check-contrast.mjs, v15/read-figma-pdf.py
  tests/scripts/           smoke, checks-v12…v15, step2…7c, decisions, shots-*, compare-v15, v13-lib.cjs (helpers)
  docs/                    DECISIONS, OPEN_POINTS, AI_REVIEW_BRIEF, CHECKS, LICENSES, MOCK_DATA, DEMO_SCRIPT, v13/ v14/ v15/
```

**How a screen renders:** the router finds the screen in `SCREENS` (`spec/registry.ts`). If `REACT_SCREENS[id]` exists, that React page renders (console screens in `ConsoleRoute`, sign-in/print in `SoloRoute`); else an M2 (SCADA) page renders through the generated engine; else the v1.2 HTML renders with a generic interaction layer. To rebuild a screen as React, add the component and map its ID in `modules/registry.ts` – **keep the screen ID and route** (`pathOf(byId.get(id))`). New screens go in `mock/screens-added.json`; title/breadcrumb renames in `screens-overrides.json`.

## 5. Rules the mock must keep (AI_REVIEW_BRIEF §4)

- **Read-only towards the network (SEC-01):** no control commands to pumps/valves anywhere; edit/what-if actions are greyed. Received values are never edited (SEC-19).
- **Viewer never sees NRW** (non-revenue water) or leak/loss data – enforced in handlers, not only hidden in UI.
- **Times in IST**, with the data time shown; smart-meter data is batch (~12 h), never "live".
- **Scope:** Circle › ULB › DMA › Sub-DMA (level names per project); no record outside the user's scope; ULB isolation by URL.
- **Personal data masked** for roles without the grant; unmasking writes an audit entry.
- **Maker-checker:** sensitive changes return **202** via `makerChecker()` and wait for a second person; side effects in `ON_APPROVE[kind]` / `ON_REJECT[kind]` (governance.ts). Self-approval is refused.
- **Phase badges** stay visible: EXP (Phase 1 Expansion), Phase 2 / "Not in Phase 1", Proposed.
- **Same IDs, units and values everywhere** (master register).
- **Restyle, don't remove:** no screen, route, feature, test ID or test may be lost. If a test must change for a new UI step, keep its coverage and note it in the version's CHANGES.md.
- Seeds: if a seed changes, **bump `SEED_VERSION`** in `mock/db.ts` (localStorage key includes it). Mock data only, no real personal data.

## 6. Mock API conventions

- Client: `api<T>(path, { method?, body?, auth? })` in `lib/api.ts`. A POST is the default when `body` is given. The reply gets `__status`. Errors are thrown as `{ code, message, requestId, details, status }`; field errors use `details.field`.
- Server: `sendError(code, message, details)` with codes `VALIDATION`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `UNAUTHENTICATED`; `currentUser(request)`; scope checks with `scopeIds`/`inScope`.
- `makerChecker(u, kind, title, entity, entity_id, scope_id, diff, payload?)` → 202 `{ approval_request: { id, status, entity_id }, message }`.
- Invites (v1.5): `POST /admin/invitations` `{email,name,mobile,role,scope[],valid_days}` and `POST /admin/invitations/bulk` `{rows[], valid_days, dry_run?}`; both use `inviteProblem()` in uam.ts. Codes: E-US-01 email, E-US-02 already a member, E-US-03 mobile digits, E-US-04 mobile used, E-US-05 role not allowed, E-RA-03 place outside scope. Only SA adds PA; UA invites only CR/FE/VW and goes to approval (user shows **Pending approval**).
- Roles: SA (Super/Platform Admin), PA, UA (ULB Admin), CR, DE, MG, VW, FE, SUP. 2FA required for SA, PA, UA, DE, MG, CR; not for FE, VW, Support.
- `POST /__mock/reset` restores seeds **and clears sessions** (sign in again afterwards).

## 7. Design system (v1.5) – how to style anything new

- **Tokens only.** Colours, radii, type and control heights come from CSS variables: the generated kit (`spec/generated/kit.css`, Medusa UI variables) overridden by `src/wms/theme/tokens.css` (loaded last). Light = Figma; **dark = derived** (Figma has no dark design, D-76). No hex colours in components (checks-v15 V13 scans the v1.5 files). New colours become tokens in both `:root` and `.dark`.
- Never edit `src/wms/spec/generated/*`; restyle it through `tokens.css` overrides or regenerate with `scripts/extract-v12.mjs` / `scripts/port-m2-engine.mjs`. The kit CSS is scoped `:is(.v12,[role=dialog],[role=alertdialog])`.
- Font: Plus Jakarta Sans (self-hosted, Latin subsets), body 14/20, titles 24/32 semibold −0.24 px. No runtime font calls (offline).
- Icons: `<Icon name="…" size={…} />` from `src/wms/ui/Icon.tsx` (Material Symbols outlined). Only listed icons are bundled: to add one, add the `?raw` import and the map entry. `expand_more` does not exist; use `keyboard_arrow_down`.
- Shared components (`src/wms/ui/kit.tsx`): `FocusPage` (full-screen task page), `Heading`, `Section`, `Field`, `TextInput`, `SelectInput`, `MobileInput`, `PasswordInput`, `TagInput` (with scope tree), `CodeInput`, `Note`, `Progress`, `FileCard`, `Dialog`, `SideDrawer`, `Switch`, `Segmented`, `AuthFrame`, `UiButton`, `Layer`. See them at `/__ui`.
- Overlays (FocusPage, wizard, Dialog, SideDrawer) render through `Layer` = portal on `<body>` wrapped in `.v12`; inside the shell, `position: fixed` lands off-screen. Scroll areas need `min-height: 0`.
- Gotchas: the old class `.pri` (priority chip, wms.css) collides – button variants are `ui-btn is-pri / is-sec / is-ghost / is-danger`. `.ph` page-header rules are scoped to `div.ph` (the top-bar search uses `span.ph`). Medusa `Heading` carries `!text-[18px]`; the title rule uses `!important`. Dark mode is the `dark` class on `<html>` (`lib/ui-state.ts`); the theme default is System; print is forced light.
- Pages: `Page` (title, sub, actions, optional `icon`) + `DataTable` (search pill, `filters` pills, table in a 12 px card, `rowClass`). Pill buttons on pages; 6 px rectangular buttons inside full-screen forms; 8 px in the wizard.
- Contrast: `node scripts/v15/check-contrast.mjs` must stay 30/30 (WCAG 4.5:1 text, 3:1 placeholder/muted).

### Analytics visuals (prompt v1.7, D-162)

- Build charts with `ChartPanel` + `EChart` and the option builders in `modules/an/viz.tsx`; maps with `MapPanel`; tables with `AnalyticTable`; tiles with `KpiTile` in a `KpiRow`. Each figure: a question as title, unit, ⓘ formula IDs, `dataTo`, honesty `marks` (indicative, estimates, forecast, not measurable).
- Colours by job: series `series(t, i)` in fixed order; fixed per entity `entityColor` (ULBs, loss categories, P1/P2/P3); sequential `--seq-0..4`; diverging `--div-lo/mid/hi` around a target; status `--tag-*-icon` with a text marker, never colour alone.
- "Not computed" and "Not measurable" are never drawn as 0; gaps stay gaps (`connectNulls` off). Insights are rule-based and say so.
- Filters live in the URL (`useFilters`), so every view has a share link.

## 8. Figma source (v1.5)

- PDF exports in `inputs/figma/` (git-ignored): "WMS (Copy) (1).pdf" = **A**, 103 pages, the current design and source of truth; "WMS (Copy).pdf" = B, older style, only for loading/error states.
- `scripts/v15/read-figma-pdf.py` (PyMuPDF, AGPL, dev tool only, never shipped) renders pages to `inputs/figma/out/A/pNNN.png` and text runs to `pNNN.json` (`{page,w,h,runs:[{t,f,s,c,b}]}`); montages in `out/A/half/`. Run it with a Python venv that has PyMuPDF, using `python -I`.
- Key pages in A: users p006/p010, invite p008, email p012, set password p014, 2FA p016, wizard p020–29/p34–36/p44, code input p042, link expired p048, join p049, PA home p053, projects p058–60, bulk invite p073–101. Specs: `docs/v15/figma/SPEC_INVITE.md`, `SPEC_ONBOARDING.md`.
- `tests/scripts/compare-v15.cjs` writes `docs/v15/compare/<screen-id>.png` (Figma left, mock right).

## 9. Tests

All Playwright scripts run against the dev server (`BASE=http://localhost:5199` default) and need nothing else:

| Script | Checks |
|---|---|
| `smoke-v12.cjs` | every screen: console/page errors, dead clicks, broken links, sideways scroll, sandbox and phone runs |
| `checks-v12.cjs` (20), `checks-v13.cjs` (19), `checks-v14.cjs` (11), `checks-v15.cjs` (14) | feature checks per BA prompt; results in `tests/out/`, `docs/CHECKS.md`, `src/wms/dev/checks-v12.json` |
| `step2.cjs` … `step7c.cjs` | earlier flow tests (step2 = Projects, wizard, go-live, invites, approvals, masking, 403s) |
| `checks-v16.cjs` (14) | v1.6 features V16-00…13 (chips, export, FE ack, errors, dates, settings hub, thresholds, batch 5 screens, graphs, states, registry) |
| `tests-v16.cjs` (11) | v1.6 §12: T1 permission matrix, T2 read-only guard (all console routes), T3 received values, T4 maker-checker + audit before/after, T5 scope, T6 F-34/35/36, T7 settings Reset, T8 registry/Coverage, T9 accessibility smoke, T10 screenshots → `docs/screens-v1.6/` (`SKIP=T2,T10` for a quick run) |
| `formulas-v17.cjs` (18) | no browser: Analytics formulas (`mock/formulas.ts`) against the PRD 16.4 worked examples |
| `checks-an17.cjs` (11) | Reports and Analytics v1.7: menu groups, overview, honesty markers, share link, drill, PDF portrait/landscape/data date, roles, EXP flags, scheduler |
| `reqs-unit.cjs` (10) | no browser: every screen requirement ID is in the registry, W/F/defaults complete, no MVP/EXP missing |
| `responsive-v16.cjs` | 110 pages × 1440/1366/1024/768/390: sideways scroll, text < 12 px, targets < 44 px, names, alt, reduced motion |
| `decisions.cjs` | API-level decision checks – **currently stops at its first call**: alarm rule `AR-JHS-P05` is no longer in the rule seed (pre-existing, not from v1.5) |
| `shots-v15.cjs` (`MODE=before|after`), `shots-v14.cjs`, `shots-ui-review.cjs` | screenshots into `docs/v1x/screenshots/` |

- Helpers `tests/scripts/v13-lib.cjs`: `open(w,h,role)` (signs in with the seed password and 2FA), `signIn`, `go`, `setScope`, `shot`, `apiGet`.
- Scripts outside `tests/scripts/` must require Playwright by absolute path: `require('<repo>/wms-mock/node_modules/@playwright/test')`. Put scratch scripts and screenshots in the session scratchpad, not in the repo.
- No element is a CSS container: `@container` rules never fire; use `@media` (v1.7).
- Gotchas: Playwright strict mode fails when text appears twice (scope locators, e.g. `.dt-card`); Escape closes full-screen pages (not while a popover/dialog is open); the 2FA field on sign-in (WEB-M1-25) is the single input the helper fills – keep it.
- Latest results (18-12-2026, BA Reports and Analytics prompt v1.7): tsc pass · formulas-v17 18/18 · checks-an17 11/11 · checks-v18 16/16 · v13 19/19 · reqs-unit 10/10 · step7b stops at a removed dashboard button (pre-existing; report runs checked by API).
- Results (18-12-2026, v1.8 reports and PDF): tsc pass · checks-v18 16/16 (V18-15 analytics, menu, PDF) · v13 19/19 · v16 14/14 · smoke 296 screens, 0 errors, 0 dead clicks, 0 broken, 0 sideways scroll, sandbox ok · PDF export checked in the file:// build.
- Results (18-12-2026, v1.8 GIS files): tsc pass · checks-v18 15/15 · v13 19/19 · v16 14/14 · v14 10/11 (H5 step-change timing 120 ms against 100 ms, timing only) · smoke 295 screens, 0 errors, 0 dead clicks, 0 broken, 0 sideways scroll, sandbox ok.
- Results (17-12-2026, v1.8): tsc pass · checks-v18 13/13 · v12 20/20 · v13 19/19 · v15 14/14 · v16 14/14 · step2 pass · ba 8/8 · tests-v16 (SKIP=T2,T10) 9/9 · smoke 295 screens, 0 errors, 0 dead clicks, 0 broken (one sideways scroll on WEB-M5-06 fixed after the run) · responsive-v16 132 pages (now incl. 1280×800) 0 sideways scroll, 0 small text after fix.
- Earlier results (14-12-2026, v1.6): tsc pass · tests-v16 11/11 · reqs-unit 10/10 · checks-v16 14/14 · checks-v12 20/20 · v13 19/19 · v14 11/11 · v15 14/14 · step2 pass · responsive-v16 110 pages all zero · smoke 295 screens, 0 errors, 0 dead clicks, 0 broken, 0 sideways scroll, 3 designed refusals.
- Regenerate coverage and registry after changing screens or requirement IDs: `node scripts/gap-audit.ts && node scripts/build-requirements.mjs [PRD text]` (formulas are kept when the PRD text is not given).
- Do not edit `src/` or `mock/` while a Playwright run is going: Vite reloads the page and the run fails with "Execution context was destroyed".

## 10. Version history (read the CHANGES of the latest versions first)

| Version | Prompt / date | What | Docs | Decisions |
|---|---|---|---|---|
| v1.1 | – | first clickable mock | `README.md`, `CHANGELOG.md` | – |
| v1.2 | BA prompt v1.2 | GIS/HYD/DTW split, Digital Twin, forecasts, graphs, electrical, coverage, single-file build, responsive | `docs/COMMITS.md`, `docs/GAP_REPORT.md` | D-01…D-37 |
| v1.2 UI review | 13-12-2026 | UI review decisions | `docs/ui-review/` | D-38…D-48 |
| v1.3 | 13-12-2026 | menu regrouping (D-49), GIS build, tag map, IWA water balance, history buttons | `docs/v13/` | D-49…D-58 |
| client requests | 14-12-2026 | SCADA rework, DWG import (D-59), EPANET in browser (D-60), operator/consumer apps and citizen portal removed (D-60), admin shortcuts | DECISIONS | D-59…D-62 |
| v1.4 | 14-12-2026 | Hydraulic model workspace: 5 ULB `.inp` models on an offline street map, EPANET 2.2 in a worker, runs, versions, compare | `docs/v14/` | D-63…D-74 |
| v1.6 | 14-12-2026 | All static screens interactive, settings hub with PRD 15.2 defaults, permission matrix, graphs per v1.6 table, 1366/tablet/phone + WCAG AA, requirement registry with W-numbers, Coverage, Calculation reference F-01..F-50, tests-v16. Branch `wms-mock-v1.6`, one commit per batch | `docs/v16/`, `docs/report-v1.6.md`, `docs/screens-v1.6/` | D-100…D-111 |
| v1.7 | 15-12-2026 | Shanky's feedback round: one logo, plain menu names, freshness line + Refresh now, Option 1 series colours, tank status, role-based actionable dashboards, settings hub accordion, role-play review fixes; PRD wireframe dashboards (16.3.1/W-33), W-28 alarm panel, W-30 SLA bars, W-17 meter health, settings access grant. Branch `wms-mock-v1.7` | `docs/v17/` (DASHBOARD_ROLES, role-review, WIREFRAME_REVIEW) | D-112…D-123 |
| v1.8 | 17-12-2026 | Shanky's seven prompts (shell/governance, SCADA, GIS + hydraulic, water balance/NRW/energy, AMI + billing, alarms/operations, master cross-check): status strip, role-matrix editing, approved/actual GIS toggle, flow units, upload H1–H9, live rules R1–R8, meter lifecycle, manual reading with photo, emergency map, Highlight EXP, UAT guide AC-01..35. Apps and portal stay removed (D-60). Branch `wms-mock-v1.7` | `docs/v18/` (REVIEW*.md) | D-124…D-152 |
| v1.8 GIS files | 18-12-2026 | From the Voltas-main importer: lock/unlock and delete (to the recycle bin) for GIS packages and models, the live version gives way to the previous one, whole-network removal (SA/PA), GIS validation report (Blockers/Defects/Queries/Advisories/Auto-fixed, CSV, layers and fields, correction choices), refused sample in the upload wizard, single-record attribute edit (never geometry). Code: mock/gisFiles.ts, handlers/gisFiles.ts, modules/ghm/GisFiles.tsx, data/gis-findings.json (scripts/v18/build-gis-findings.mjs) | `docs/v18/REVIEW-VOLTAS.md` | D-153…D-157 |
| v1.8 reports and PDF | 18-12-2026 | Analytics overview ADD-13 `/reports/analytics` (key numbers, graphs, CSV per module, page directory), Reports and analytics menu with every reporting/trend/dashboard page, KPIs and bar lists on Reports and Report runs, "Download PDF" on dashboards, report pages and printed sheets. Code: lib/pdf.ts (PDF writer, no library), ui/PdfButton.tsx, modules/dap/Analytics.tsx | DECISIONS | D-158…D-160 |
| Analytics v1.7 | 18-12-2026 | BA prompt "Reports and Analytics v1.7": Analytics group (Overview ADD-13 + ADD-14…22 under `/analytics/*`), Reports group, URL filter bar with share link, shared visuals (`modules/an/viz.tsx`, `MapPanel.tsx`), 13-month demo data (`mock/analytics.ts`, formulas `mock/formulas.ts`, API `/admin/wms/analytics/:topic`), 12 report templates, report document ADD-23 with PDF cover/portrait/split tables, scheduler M8-10, builder steps | `docs/audit-v1.7-analytics.md`, `docs/report-v1.7-analytics.md`, `docs/screens-v1.7/` | D-161…D-166 |
| v1.5 | 14-12-2026 | Figma design: tokens, font, icons, shared components, rebuilt Users / Invite / Bulk invite / sign-up / Projects / wizard / settings sidebar, theme before paint, `/__ui`, contrast | `docs/v15/` (PLAN, CHANGES, FIGMA_DIFF, FIGMA_VS_PRD) | D-75…D-90 |

Each BA prompt's own text is saved in its folder (e.g. `docs/v15/UMPESL_WMS_Mock_v1.5_Figma_Design_System_Prompt.md`).

## 11. Open items to carry forward

- **v1.6** (`docs/report-v1.6.md` §7): proposed W placement for 48 PRD IDs (D-110), Viewer and the Calculation reference (D-109), single-colour DMA lines on the dashboard inflow chart. `wms-mock-v1.6` is not merged into `main` yet.

- **v1.5 not built** (`docs/v15/FIGMA_DIFF.md`): Figma content of wizard steps 2–8 (zones table, Add zone drawer, import modal, logo source per level, toggles), dashboard, PA project home / first-visit welcome / go-live screens, six-box code on sign-in 2FA (WEB-M1-25), map and P&ID palettes into a `tokens.ts`, Frame 5 "Projects – WIP" (V15-Q5, not to be built).
- Open questions for UMPESL: `docs/DECISIONS.md` "Open questions", `docs/OPEN_POINTS.md` (V14-Q1…Q6), `docs/v15/FIGMA_VS_PRD.md` (Settings grouping, project value in exports, email wording, Figma BA questions 1–6), V15-Q1…Q5 in `docs/v15/PLAN.md`.
- `decisions.cjs` stale rule ID (§9). Build file name still v1.2 (§2).
- **Nothing committed yet.** Proposed messages are in `docs/COMMITS.md` (v1.2), `docs/v14/CHANGES.md` §10 (v1.4) and the v1.5 summary: Batch A `cr: Apply the Figma design tokens, Plus Jakarta Sans and page look in light and dark`, `fix: Restore the "View in twin" link on hydraulic runs and update the S1 check wording`, `misc: v1.5 plan, Figma notes, screenshots and decisions D-75 to D-83`; then `feat: Add bulk invite and the shared v1.5 components (Icon, full-screen pages, code input, /__ui gallery)`, `cr: Rebuild Users, Invite user, sign-up, Projects and the set-up wizard to the Figma design; theme defaults to System`, `misc: v1.5 checks, contrast script, Figma comparisons, screenshots and decisions D-84 to D-90`.

## 12. Way of working for the next BA prompt

1. Save the prompt in `docs/v1x/`, write `docs/v1x/PLAN.md` (inventory, batches, open questions with defaults), and keep a task list.
2. Build in batches; after each: typecheck, smoke, all `checks-v1*` and the new `checks-v1x.cjs`.
3. Record **every deviation** in `docs/DECISIONS.md` under a section "<topic> (BA prompt v1.x, DD-MM-YYYY)", numbering on from the last D-number (next: **D-167**). Open questions go to `docs/OPEN_POINTS.md` / DECISIONS.
4. Hand-over: `docs/v1x/CHANGES.md` (what changed, tests changed, check results, not done), update `docs/AI_REVIEW_BRIEF.md` (status line, decision range, latest results), `docs/LICENSES.md` for any new package, `docs/CHECKS.md`, and **this file** (§9 results, §10 history, §11 open items).
5. Git: **stage only (`git add`), never commit**, unless Shanky asks for commits (v1.6: one commit per batch on a branch, D-104); propose messages with `feat:`, `cr:`, `fix:`, `hotfix:`, `misc:` or `BREAKING CHANGE:` (pick by user-visible effect; split mixed changes). Never stage `.claude/launch.json`, `inputs/`, `tests/out/` or secrets.
6. Writing style for docs and UI text: plain, short sentences; dates as DD-MM-YYYY; times in IST.
