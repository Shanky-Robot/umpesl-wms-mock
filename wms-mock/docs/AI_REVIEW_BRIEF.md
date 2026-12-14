# Review brief: UMPESL WMS Phase 1 clickable mock

You are reviewing a front-end-only clickable mock of a Smart Water Management System (WMS) for UMPESL, an Indian water-utility contractor. Please read this brief and the files it points to, then give **concrete, prioritised feedback**: what is wrong or risky, what to improve, and what you would do first. Where you can, name the file and the change.

Status as of 14-12-2026 (after BA prompt v1.5, Figma design in light and dark): branch `mock-v1.2`, nothing committed yet (everything is staged for the developer's review).

---

## 1. What the mock is for

- A **clickable demo** of all Phase 1 screens for the client and the build team: every role, realistic mock data, no real backend, devices, SMS or personal data.
- It is the **reference for the real build**, which will run on the Cortex platform (MedusaJS v2 + Cerbos, see the repository's root `CLAUDE.md`). Screens, roles, API shapes and data rules in the mock should carry over.
- It is reviewed by a BA (Cidroy) against three source documents in `wms-mock/inputs/`:
  - PRD v2.4.1 (`PRD.txt`) – requirements and phases (MVP, Phase 1 Expansion "EXP", Phase 2)
  - SRS v1.3 (`SRS.txt`) – API shapes, messages, acceptance tests
  - UI Screens v1.2 (`UI_Screens_v1.2.html`) – look and content of 271 screens
  - DB Baseline 1.3 (`inputs/db_baseline_1.3/`) – data model and data dictionary
- Order of precedence when they disagree: PRD → SRS → DB Baseline → v1.2 screens → current mock. Every disagreement is written down (see §5).

## 2. Stack and how to run it

| Item | Choice |
|---|---|
| App | `wms-mock/` – standalone Vite 6 + React 18 + TypeScript (strict) inside the cortex-base repo |
| UI kit | public `@medusajs/ui` 4.2.14 (the real build uses a private fork) + the v1.2 kit CSS (`src/wms/*.css`) + Tailwind 3 |
| Mock API | MSW 3 in the browser (service worker; an in-page fetch patch when opened from `file://` or a sandboxed iframe) |
| Mock data | Deterministic seed (`@faker-js/faker` with fixed seeds) in an in-memory DB persisted to `localStorage`; "Reset demo data" restores it. Seed version `s12` (`mock/db.ts`) |
| Charts / maps / diagrams | ECharts 6, MapLibre GL 6 (offline style), @xyflow/react (P&ID builder), epanet-js (hydraulic model, dev only) |
| Build output | `dist/` static site and `dist/UMPESL_WMS_Mock_v1.2.html`, a single 13 MB HTML file that works offline |

```bash
cd wms-mock
pnpm install        # or npm install
pnpm dev            # http://localhost:5199
pnpm typecheck      # tsc strict, no emit
pnpm build          # dist/ + single-file build
pnpm smoke          # Playwright crawl of every screen (needs the dev server running)
node tests/scripts/checks-v12.cjs   # 20 feature checks
node scripts/gap-audit.ts           # requirement coverage -> docs/gap.csv, src/wms/dev/coverage.json
```

Demo sign-in (mock seed only): `sa@demo.umpesl.in` / `Demo@1234`, two-factor `123456`. All demo users are listed on the sign-in page and in `README.md`.

Useful in-app pages: `/__screens` (index of all screens), `/__coverage` (requirement coverage), `/__demo` (demo controls, feature flags, reset), the **Notes** button in the top bar (per-screen source disagreements and decisions).

## 3. Layout of the code

```
wms-mock/
  inputs/                  source documents (read-only; may hold personal data – never copy it into the mock)
  mock/
    db.ts                  in-memory DB, persist/reset, SEED_VERSION, mock clock (09-12-2026 18:30 IST)
    seed/*.ts              seed data per domain (org, users, consumers, meters, alarms, work orders, energy …)
    master.ts              master register of tag and pump IDs (one source for every page)
    msw/handlers/*.ts      mock API per domain; maker-checker in governance.ts; scope helpers in ../util.ts
    screens.json           271 screens generated from UI Screens v1.2
    screens-added.json     21 screens added by later BA prompts (GIS, hydraulic model, Digital Twin)
    screens-overrides.json BA-decided title / breadcrumb changes, merged over the generated file
  src/wms/
    shell/                 sidebar, top bar, scope picker (Circle / ULB / DMA / Sub-DMA), search (⌘K)
    spec/                  screen registry, menu data, Notes, the ported "M2" SCADA prototype engine
      generated/           m2engine.js and m2-data.json – generated, never hand-edited
    modules/<code>/        React pages per module (uam, ami, ops/aln, acw, dap, ena, dtw, hyd, ghm, graphs …)
    modules/registry.ts    REACT_SCREENS: screen ID -> React page (183 of 292 screens)
    modules/shr/kit.tsx    shared Page, DataTable, Kpi, useApi, scope hooks
    dev/                   demo controls, coverage page, checks page
  scripts/                 extract-v12.mjs, port-m2-engine.mjs (builds the generated engine), gap-audit.ts
  tests/scripts/           smoke-v12.cjs, checks-v12.cjs, screenshot scripts
  docs/                    see §5
```

How a screen renders: the router finds the screen in `SCREENS`; if `REACT_SCREENS` has it, the React page renders; otherwise, if it is a Module 2 (SCADA) page, the generated M2 engine renders it inside `M2Screen.tsx`; otherwise the v1.2 HTML renders inside the shell with a generic interaction layer.

## 4. Rules the mock follows (please check them)

- **Read-only towards the network** (SEC-01): no control commands to pumps or valves anywhere.
- **Received values are never edited** (SEC-19); re-mapping changes IDs and labels only. Gaps are shown, never filled.
- **The Viewer role never sees NRW** (non-revenue water) or leak / loss data.
- **Every value shows its data time in IST**; smart-meter data is labelled batch (about 12 h old), never live.
- **Scope**: the scope bar (Circle › ULB › DMA › Sub-DMA, level names per project) filters lists, maps and KPIs; users never see records outside their scope; ULB isolation by URL is enforced.
- **Personal data is masked** for roles without the grant; viewing unmasked data writes an audit entry.
- **Maker-checker**: sensitive changes return 202 and wait for a second person (`makerChecker()` / `ON_APPROVE`).
- **Phase badges**: EXP (Phase 1 Expansion), Phase 2 / "Not in Phase 1", and **Proposed** (not in the baseline; needs a change request) stay visible.
- **Same IDs, units and values on every page** (the master register exists for this).
- **No new libraries** unless agreed; e.g. the .xlsx tag-sheet reader is hand-written using `DecompressionStream`.
- Git: stage only, never commit; commit prefixes `feat:`, `cr:`, `fix:`, `hotfix:`, `misc:`, `BREAKING CHANGE:`.

## 5. Where the decisions and known gaps are

| File | What |
|---|---|
| `docs/DECISIONS.md` | D-01 … D-90: every deviation from the sources and why (latest: BA prompt v1.5 Figma design, 14-12-2026, D-75 … D-90) |
| `docs/OPEN_POINTS.md` | OP-01 … : conflicts between PRD, SRS, DB and v1.2, and mock assumptions |
| `docs/ui-review/UI_REVIEW.md` | UI review: 31 issues (UI-01 … UI-32), renames, answered questions, checks, screenshots |
| `docs/GAP_REPORT.md`, `docs/gap.csv` | 556 requirement IDs against the mock (0 MVP/EXP IDs "Not in mock") |
| `docs/CHECKS.md` | latest automated check results |
| `docs/v15/CHANGES.md` | v1.5 report: Figma tokens and font, shared components in `src/wms/ui/`, rebuilt Users, Invite, Bulk invite, sign-up, Projects and wizard screens, theme before first paint, `/__ui`, contrast script, checks-v15; gaps in `docs/v15/FIGMA_DIFF.md` |
| `docs/v14/CHANGES.md` | v1.4 report: Hydraulic model workspace (EPANET `.inp` on an offline street map, EPANET 2.2 in the browser, versions, upload, compare), data scripts, model QA, checks-v14 |
| `docs/v14/MODEL_QA.md`, `docs/v14/MODEL_GEOREF.md`, `docs/v14/MENU_MAP.md` | model cross-check (EPyT vs epanet-js), coordinates vs GIS, the menu merge |
| `docs/v13/CHANGES.md` | v1.3 report: menu before → after, screens, data, checks (checks-v13 13/13), what could not be done |
| `docs/MOCK_DATA.md`, `docs/DEMO_SCRIPT.md` | seed contents and a demo walk-through |
| `src/wms/spec/notes.ts` | the per-screen Notes shown in the app |

Latest check results (14-12-2026, after v1.5 Figma design): `tsc` pass · build pass (28.4 MB) · smoke 294 screens, 0 console/page errors, 0 dead clicks, 0 broken links, 0 hscroll · checks-v12 20/20 · checks-v13 19/19 · checks-v14 11/11 · checks-v15 14/14 · contrast 30/30.

Known open items:

- UI-29: deep links go through sign-in (by design).
- M2 engine pages still show prototype site names (fix belongs in `scripts/port-m2-engine.mjs`, not in `spec/generated/*`).
- OP-71: who may edit SCADA layouts (PRD §5 vs OP-17); the mock follows OP-17 (DE edits, PA / SA publish).
- V13-F1 … F4 questions for UMPESL (DECISIONS.md), incl. sheet 6 of the WTP P&ID without an I/O list.
- V14-Q1 … Q6 (OPEN_POINTS.md) and D-70: the Etawah files are not as the v1.4 prompt describes.
- Please review `src/wms/ui/` (v1.5 shared components, tokens only) and the rebuilt `uam/Invite.tsx`, `uam/BulkInvite.tsx`, `auth/SignUp.tsx`, `tenancy/Onboarding.tsx`; the dark set is derived (no dark design in Figma).
- Please review `src/wms/modules/hyd/` (v1.4): the Web Worker engine (`sim.worker.ts`, `simClient.ts`, `engine.ts`), the parser (`inp.ts`), the run summary rules (`summary.ts`) and the Model map (`ModelMap.tsx`).
- DWG reading is Proposed; the import reads the PDF text layer.
- No lint setup in `wms-mock` (D-37); `tsc` strict and the smoke crawl are the static and runtime checks.

## 6. What I would like feedback on

Please answer each, briefly, with a priority (High / Medium / Low).

**A. Fitness as a reference for the real build**
1. Will the mock's API shapes (`mock/msw/handlers/*.ts`) and data model carry over cleanly to MedusaJS v2 modules with Cerbos policies (see root `CLAUDE.md`)? Where would they clash (e.g. maker-checker, field-level masking, scope paths)?
2. Is the scope model (`scopeIds`, `scopeMatch` in `mock/msw/util.ts`, `scope_path` in DB Baseline 1.3) consistent and safe? Any way to see data outside one's scope?
3. Are the rules in §4 actually enforced in the handlers, not only hidden in the UI? Spot-check Viewer / NRW, masking, ULB isolation.

**B. Code quality and maintainability**
4. Many files use very long single-line JSX and handler code (about 250 lines over 400 characters). Is it worth reformatting (and adding Prettier / ESLint), and how without breaking the BA's diffs?
5. Three rendering paths exist (React pages, the generated M2 engine, generic v1.2 HTML). Is that sustainable? What would you migrate next?
6. Is the generated-code workflow (`scripts/port-m2-engine.mjs` → `src/wms/spec/generated/m2engine.js`) safe and clear enough?
7. Is the master register (`mock/master.ts`) the right shape for tags and pumps? Anything missing for the real tag-sheet import (validation, versioning, rollback)?

**C. Data and consistency**
8. Do the seeds tell one consistent story across pages (counts, IDs, dates on the mock clock)? Point to any number that disagrees between two pages.
9. Is `localStorage` persistence with a seed version a good approach for a demo used by several reviewers? Risks?

**D. UX and accessibility**
10. Menu structure and naming after the renames (`src/wms/spec/registry.ts`): anything still confusing?
11. WCAG 2.1 AA: keyboard use, focus, contrast, table semantics, charts without text alternatives.
12. Narrow screens (tables at 390 px). The operator app, consumer app and citizen portal were removed by client decision (D-60).
12a. DWG import (`/settings/scada/diagrams/import-dwg?sample=1`, D-59): is reading the DWG in the browser with LibreDWG (GPL-3.0) a sound approach, and is the text scrub (e-mail, phone, drafter initials) enough?
12b. In-browser EPANET runs (Simulation results → Run simulation, D-60): correct use of epanet-js, and anything that would differ from the desktop EPANET 2.2?

**E. Testing and delivery**
13. Are the checks (tsc, smoke crawl, checks-v12, gap audit) enough? What is the most valuable test to add?
14. The single-file build is 18.7 MB (GIS data in v1.3; the DWG reader adds about 2.7 MB and the EPANET engine and models about 1.2 MB, D-59/D-60). Does that matter for how it is shared (email, sandboxed iframe), and how would you shrink it?
15. Anything in the setup that is a security or privacy risk even for a mock (demo credentials, inputs folder, personal data in seeds)?

**F. Anything else** you would change first.

## 7. How to answer

- Start with the **top 5 changes** you recommend, in order.
- Then one section per letter above. For each point: finding, why it matters, suggested change, file(s).
- Say what you **did not check** or could not run.
- Do not rewrite large parts of the code in the answer; short snippets are fine.
- Treat the source documents as authoritative; if you think a source is wrong, say so separately rather than changing the mock to match your view.
