# UMPESL WMS · Phase 1 clickable mock

Front-end-only, clickable mock of the UMPESL Smart Water Management System, Phase 1: all **271 screens** of *Phase 1 UI screens v1.2*, every role, mock data. **Demo build – no real backend, devices, SMS or personal data.**

```bash
pnpm install
pnpm dev          # http://localhost:5199
pnpm build:mock   # dist/ (static site for any host) + dist-file/index.html (one file, opens from file:// and in sandboxed iframes)
pnpm typecheck
```
From the cortex-base root: `pnpm dev:mock` / `pnpm build:mock`. After the first load everything runs offline: the mock API runs in the browser (MSW service worker, or an in-page fetch patch on file:// and in sandboxed iframes), map data and hydraulic results are precomputed JSON.

## Channels
| Path | What |
|---|---|
| `/` | Staff console (sign in at `/login`) |
| `/m/operator` | Operator app for FE / CR / UA / MG (phone frame; offline queue and sync) |
| `/m/consumer` | Consumer app, Hindi and English, mobile + OTP |
| `/portal` | Citizen portal (Phase 1 Expansion; opens per ULB when Expansion is on) |
| `/print/*` | Report previews RPT-01..07 and the bilingual bill (Print / Save as PDF) |

## Build state
158 of 276 screens (271 from v1.2 plus ADD-01, 02, 04, 05, 06) run as data-driven React pages on the mock API (`src/wms/modules/registry.ts`); the others render their v1.2 content inside the shell with a generic interaction layer, and every screen is reachable from `/__screens`. Phase marking: MVP screens are plain, Expansion actions carry a clickable **EXP** badge, Phase 2 items are disabled with "Not in Phase 1", DWG import is "Proposed". State is kept in memory + localStorage with a deterministic seed; **Reset demo data** is in `/__demo`.

## Demo users
Password `Demo@1234` · two-factor `123456` · consumer OTP `123456` (also listed on the sign-in page).

| Role | Log-in | Scope |
|---|---|---|
| SA Super Admin | sa@demo.umpesl.in | All projects (platform); Project switcher |
| PA Project Admin | pa@demo.umpesl.in | Project UMP (UMPESL-run) |
| PA Project Admin (2nd project) | pa.purnia@demo.umpesl.in | Project Purnia (client-owned, zones only) |
| MG Management | mg@demo.umpesl.in | All ULBs, read-only |
| DE Design Engineer | de@demo.umpesl.in | Jhansi, Lakhimpur |
| UA ULB Admin | ua.jhansi@demo.umpesl.in | Jhansi |
| CR Control Room | cr.jhansi@demo.umpesl.in | Jhansi |
| FE Field Engineer | fe.jhansi@demo.umpesl.in | Jhansi · DMA-03 (no 2FA) |
| VW Viewer | vw@demo.umpesl.in | Jhansi (no NRW, no 2FA) |
| SUP Cidroy support | sup@demo.umpesl.in | Jhansi, ticket SUP-1042, 4 h |
| UA (2nd ULB) | ua.bareilly@demo.umpesl.in | Bareilly (isolation) |
| CO Consumer | mobile 98765 43221 / 94150 22107 (preview) | Consumer app |

Demo-only states: `locked@…`, `invite.expired@…`, `suspended@…`, `sup.expired@…` (all `@demo.umpesl.in`).

## BA build prompt v1.0 (12-12-2026)
- Projects: UMP (UMPESL-run; Jhansi, Lakhimpur, Bareilly, Farrukhabad, Etawah) and Purnia (client-owned, 7 zones, no Circle/DMA/Sub-DMA); Mirzapur (setup) and Lucknow (draft) for the wizard. SA switches projects in the sidebar; PA sees a fixed name.
- Ownership: SA writes on a client-owned live project are refused until the PA grants time-bound access; on UMPESL-run projects they go through with a "Project Admin notified" toast, notification and audit entry.
- Level labels per project (Settings › Hierarchy levels), logos per level with inheritance (Settings › Project › Logos), local-body data-live flag and go-live checklist, data retention page.
- Dashboards (Executive, ULB, operator-app home): edit mode, card catalogue, custom data card, saved layouts, role default through approval, share link (Proposed).
- Notes button in the top bar: screen ID, phase, menu place, roles, access grid, requirements and the source disagreements for that screen.
- Sub-DMA is a level of its own (PRD W-01, W-09): scope bar Project ▸ Circle ▸ ULB ▸ DMA ▸ Sub-DMA, list filters and columns, hierarchy editor with sub-DMA codes, inlet meters and GIS boundaries; optional per project.
- M2 SCADA hand-off v1.1: S2 screen IDs and access rows in the Notes panel; access by screen in `mock/access.ts`.
- Personal data: roles other than SA/PA/UA see full consumer details only when granted on the user (OP-52).
- `/__checks`: the §9 acceptance checks from the last run of `tests/scripts/ba.cjs` (8 of 8 pass) and every disagreement.

## BA build prompt v1.1 (14-12-2026)

- **Instrument graphs (§8.1–8.2):** click any live value (site and plant pages, tag lists) to open the tag drawer with Live, Simulated and Datasheet graphs; the same panel sits under each site page, in the asset card (Graphs tab) and in Trends (M2-100: up to 8 tags, side by side or overlay with at most 2 axes). Presets 1 h to 1 y, custom dates, raw / 1-min / 15-min / hourly with a min–max envelope, gaps shaded, late and stale data marked, manual readings, week compare, zoom, unit selector, CSV and Excel export (audited).
- **Electrical equipment (§8.3–8.4):** Energy › Equipment performance (WEB-EN-05) lists pumps, transformers, servo stabilisers, DG sets, APFC, VFD and meters for Etawah, Farrukhabad, Bareilly, Lakhimpur and Jhansi, each with three graphs, an overlay with deviation %, source links and "Not available" boxes. Etawah pump shows F-36 = 16.815 kW and the F-34/F-35 curves.
- **Datasheets (ADD-05)** at Settings › Energy › Equipment datasheets: the 13 pump rows, motor data, editable curves (audited), efficiency flag per ULB, "Datasheet awaited" for 5 ULBs. **Parameters (ADD-06)** at Settings › General › Parameters: PRD 15.2 defaults and F-01..F-50 settings.
- **Responsive (§9):** 1440 / 1280 / 1024 / 768 / 390 px through container queries; rail sidebar on tablet, drawer and scope sheet on phone, tables as cards, three graphs as tabs, 44 px targets, reduced motion, A4 print. Demo controls › Viewport frames the console at a chosen width.
- **Coverage (§10):** `/__coverage` lists every PRD and SRS ID with its screens and status (generated by `scripts/build-coverage.mjs` into `src/wms/spec/generated/reqs.json`).
- **Demo controls (§11):** calculated expected values (Proposed), efficiency flag per ULB, four Etawah electrical faults with "Advance demo clock 30 min", viewport switcher, Coverage link.
- **Checks (§12):** `node tests/scripts/ba.cjs` runs checks 1–14 and writes `/__checks`. Disagreements: OP-71..85 in `docs/OPEN_POINTS.md` and each screen's Notes.

## Reviewer aids
- `/__screens` – all 271 screens with ID, module, channel, phase, roles, requirements, route and build state.
- `/__flows` – 14 main flows as step lists with a flow runner; guided tours (driver.js) for 9 of them.
- `/__demo` – switch project, ownership mode, PA grants SA 24 h, EXP features on/off (project), ULB data-live per ULB, reset dashboard layouts; force states (stale tag, PLC offline, pressure-low, burst, gateway down, late meter data), page states, offline, SMS flag, clock offset, theme, language, reset, permissions viewer.
- User menu › **Switch role** and **Show screen IDs**.

## Tests
```bash
CHROME_PATH=/usr/bin/google-chrome pnpm test:e2e    # or run `npx playwright install chromium` once and leave CHROME_PATH out
```
`tests/e2e/acceptance.spec.ts` covers the brief's acceptance points (271 screens, no console errors, Bareilly → Jhansi 403, Viewer without NRW, no SCADA control buttons, offline sync, Hindi consumer app, demo controls, tours, sandboxed iframe; the last one needs `pnpm build:mock` first). `tests/e2e/scripts.spec.ts` runs the deeper check scripts in `tests/scripts/` (crawl of all 271 screens plus one script per build step; see `tests/scripts/README.md`). The full run takes about 15 minutes.

Docs: `docs/DEMO_SCRIPT.md` (15-minute demo), `docs/OPEN_POINTS.md` (inconsistencies and mock assumptions), `docs/STACK_NOTES.md`, `docs/MOCK_DATA.md`, `docs/LICENSES.md`.
