# Prompt for Claude Code: apply the UI review decisions to the WMS mock

Prepared 13-12-2026 by Cidroy (BA). Paste everything below the line into Claude Code, opened at the repository root (`umpesl-wms-mock-main`). The mock is in `wms-mock/`.

---

You are continuing the UI/UX review of the UMPESL AMRUT 2.0 Water Management System (WMS) clickable mock (`wms-mock/`, Vite + React, dev server on http://localhost:5199/). The review report is `wms-mock/docs/ui-review/UI_REVIEW.md`. Read it first: the issue IDs (UI-xx), proposals (N1–N9) and questions (Q1–Q9) below refer to it.

The product owner has answered the open questions. Apply the decisions below, check each one in the running app, and update the report.

## 0. Rules

- **Sources of truth:** `wms-mock/inputs/` (PRD v2.4.1, SRS v1.3, UI Screens v1.2) and the decisions in this prompt. Where this prompt overrides a v1.2 name, record the deviation in `wms-mock/docs/DECISIONS.md` (next free D-number, "BA decision 13-12-2026") and in the Notes side panel of the affected screen.
- **Git:** follow `CLAUDE.md`. Stage only (`git add`); never run `git commit`. At the end, propose commit messages using the repo prefixes (`fix:`, `cr:`, `feat:`, `misc:`), one per logical change.
- **Do not hand-edit** `src/wms/spec/generated/m2engine.js`. Change `scripts/port-m2-engine.mjs` and re-run `node scripts/port-m2-engine.mjs`.
- **Keep the mock rules:** mock data only; read-only (SEC-01: no control commands); the Viewer never sees NRW; every value shows its data time in IST; EXP, Phase 2 and Proposed badges as today.
- **Demo data:** when you change seeds, bump the demo-data version so browsers that already hold the old data reseed (or make "Reset demo data" do it), and say which.
- **Same IDs, units and values everywhere** across pages after each change.
- Reuse the existing components (`DataTable`, `Page`, `TagChart`, `InstrumentGraphs`, kit CSS). Add no new libraries.

## 1. Menu renames: accept all recommendations (Q1, N1–N9)

| # | Change |
|---|---|
| N1 | Digital Twin › "Water quality view" → **"Water quality map"** (menu label, page title, twin tab and screen title of WEB-DTW-12) |
| N2 | Digital Twin › "Forecasts" → **"Demand forecast"** (menu label; the WEB-M5-14 page title is already "Demand forecast") |
| N3 | Digital Twin › "Profile view" → **"Pressure profile"** (menu label, page title, screen title of WEB-DTW-03) |
| N4 | Water Network › item "Water Network" → **"Network overview"** (menu label and page title of `/wms`) |
| N5 | Main-menu group "Water Network" → **"Water network"** |
| N6 | Settings: "Audit Trail" → **"Audit trail"**, "Field Access Log" → **"Field access log"**, "Field Definitions" → **"Field definitions"**, "Access Scope" → **"Access scope"**, "Monitoring & Logging" → **"Monitoring and logging"** |
| N7 | Settings › "Work-order types" → **"Work order types"** |
| N8 | **Remove** the in-page Digital Twin tab bar (`DtwNav` in `src/wms/modules/dtw/Dtw.tsx`); the left menu already lists every twin page. Keep the DTW module chip in the page header. |
| N9 | Meters and billing › "Billing": keep the menu label; change the page title from "Bills" to **"Billing – bills"** |

Apply each rename everywhere the name appears:

- the menu data (main and Settings);
- page titles, breadcrumbs and the Notes side panel;
- the screen index (`/__screens`), search palette (⌘K), flows and tours;
- the Coverage page;
- `mock/screens.json` / `screens-added.json` / `screens-overrides.json`: prefer the overrides file over editing the generated index;
- tests that assert labels.

Then grep for the old strings and fix any leftovers. Leave the other v1.2 page titles as they are (Q9 not decided).

## 2. Maintenance signals page: rebuild to spec (Q3 = yes, UI-13)

WEB-DTW-10 "Maintenance signals" (`/twin/maintenance`) must show what prompt v1.2 §10.3 defines, not the pipe leak-likelihood ranking.

- **Tab 1, "Predictive maintenance" (TP-54, EXP badge):** asset, signal, predicted issue, confidence, recommended check, due date, link to the asset card and "Raise work order" (EXP).
  - Use the existing `PREDICT` data in `mock/msw/handlers/acw.ts`, extended if needed.
  - When EXP features are off, show the standard EXP banner.
- **Tab 2, "Meter battery" (TP-21, MVP):** meters whose battery voltage trend predicts depletion. Show DevEUI, connection, DMA, battery V now, the trend and the predicted depletion date, with a link to the meter.
  - Use the battery voltage already in the meter payload or seed (`mock/seed/ami.ts`); add it to the seed if missing.
- **Tab 3, "Sensor calibration due" (TP-22, MVP):** use the existing calibration list in `mock/seed/ops.ts`: instrument, tag, site, last calibrated, due date and status (overdue / due in 30 days / OK), with links to the asset and the tag graph.
- **Leak likelihood:** remove the ranking from this page. Keep it as the leak-likelihood layer on Network state (TP-16, EXP). Add one line on this page linking to that layer.
- All three tabs follow the scope bar (ULB / DMA / Sub-DMA), have empty states, and export CSV through `DataTable`.
- Update the screen's Notes panel and requirement IDs (TP-54, TP-21, TP-22) and the Coverage mapping.

## 3. Data owners: one master list for tags and pumps, replaceable by upload (Q7, Q8)

### 3.1 A master register

Create one source in the mock data, for example `mock/master.ts`, that every page reads:

- **Tags:** tag ID, instrument type, unit, range, site, DMA, PLC, GIS asset, aliases.
- **Pumps:** master pump ID, ULB, site, asset ID, equipment ID, datasheet row, aliases.

Pages must stop hard-coding instrument and pump IDs. This includes:

- SCADA (also through `scripts/port-m2-engine.mjs` `TAGMETA`);
- the twin `SENSORS` list;
- alarms, alarm rules, assets, calibrations and work orders;
- energy, equipment and datasheets, pump operating points;
- dashboards and the search palette.

### 3.2 DMA-03 inlet meter = FIT 332 (for now)

- Replace FIT 330 with **FIT 332** as the DMA-03 inlet flow tag in the Digital Twin (`SENSORS` in `src/wms/modules/dtw/twin.ts`, Model health, Supply and demand, Network state, playback). Keep its model link `FCV&FM-03`.
- Keep `FCV 330` as the DMA-03 flow-control valve tag.
- Make sure the precomputed twin data (`src/wms/modules/dtw/data/twin.json`) and the live series resolve FIT 332. If `scripts/make-twin-data.mjs` keys series by tag, re-run it or add an alias in the master register rather than editing the JSON by hand.
- PIT 336 / PIT 339 (twin pressure sensors) stay as they are, but add them to the SCADA DMA-03 site tags so they exist on both sides. Record this in DECISIONS.

### 3.3 Master pump ID = the PMP-nn scheme (for now)

- `PMP-01 … PMP-13` stay as they are in the datasheet library (13 pumps, 12 ULBs).
- Give every other pump the next free number: the Jhansi pumps and the Energy page pumps P-1 TW-04, P-2 BPS-02, HSPS-1, HSPS-2, P-1 TW-09, P-2 TW-09, and Pump 001 at TW-3 Lahargird. Example: `PMP-14` = Pump 001 · TW-3 Lahargird.
- Show the master ID first everywhere a pump appears, with the local name after it, for example "PMP-14 · Pump 001 · TW-3 Lahargird". This covers:
  - Energy and the Executive dashboard energy tile;
  - Asset registry and asset card (keep `AST-PMP-…` as the asset record ID, shown as a secondary field);
  - electrical three-graph views (`EQ-…` becomes an alias);
  - pump operating points and equipment datasheets;
  - work orders and the PM plan;
  - the SCADA pump card.
- Jhansi pumps keep "Datasheet awaited" (no curve yet).

### 3.4 "New tag list can change this": upload flow

Extend the existing **Settings › SCADA set-up › Tags › Upload tag sheet** flow so an uploaded tag and pump list can re-map the master register:

1. Upload a .xlsx or .csv. Expected columns: tag ID, type, unit, range, site, DMA, PLC, GIS asset, role (for example "DMA inlet flow"), master pump ID, aliases.
2. Preview the changes:
   - "DMA-03 inlet flow: FIT 332 → <new tag>";
   - "Pump 001 · TW-3: PMP-14 → <new ID>";
   - new, changed and unmatched rows, and duplicate IDs flagged.
3. Submit goes through maker-checker (the existing 202 "awaiting approval" pattern).
4. On approval, the master register is updated, all pages show the new IDs, the old IDs stay as aliases so search still finds them, and an audit entry is written.
5. Provide a downloadable template with the current master list.
6. Add a demo control, **"Apply sample tag list v2"**, that runs the flow with a bundled sample file, so reviewers can watch IDs change. "Reset demo data" undoes it.

Received telemetry values are never edited (SEC-19): re-mapping changes IDs and labels only.

## 4. Network overview page: re-seed it (Q6 = yes, UI-17)

The page at `/wms` (renamed "Network overview" in N4) currently reads its own demo organisation ("Circle A / Circle B", 2 ULBs, 6 DMAs, 56 consumers, numbers like "JHS-C111"). Make it read the mock's organisation and consumer seed:

- the project's circles (Bundelkhand, Rohilkhand, …), ULBs (Jhansi, Lakhimpur, Bareilly, Farrukhabad, Etawah + onboarding ULBs), DMAs (Jhansi DMA-01 … DMA-15 with names) and sub-DMAs;
- counts that match the dashboards and the Consumers page (connections, meters, faulty meters);
- consumer numbers in the real format (`JHS/03/004512`).

Rules:

- It follows the project's level labels (M1-18): Purnia shows zones only.
- The scope bar selects the node in the tree, and clicking a tree node updates the scope bar.
- Its Consumers / Meters / Team tabs list the same records as the Consumers and Meters pages for that node, with personal data masked as there.

## 5. Scope bar: every page follows it (Q4, Q5 = yes, UI-15)

- **ULB dashboard** (`/dashboard`, M8-02):
  - With a DMA or Sub-DMA selected, every card shows that DMA's data: supply, NRW, alarms, complaints, tanks, inflow trend, NRW by Sub-DMA.
  - Cards that only exist at ULB level say "ULB-level figure" instead of silently showing another DMA.
  - The title reads "Jhansi · DMA-05 Sadar Bazar – dashboard". Custom dashboard cards (Edit dashboard) respect the scope too.
  - While here, fix UI-30: give each DMA its own inflow curve.
- **Work orders:**
  - Add `dma_id` (and `sub_dma_id` where known) to each work order, taken from its asset or pipe; corrective work orders created from a complaint, fault or loss event inherit its DMA.
  - The list and KPIs follow the scope bar (`scopeMatch`).
  - Check whether DB Baseline 1.3 `work_order` has a DMA field. If not, mark the field Proposed in the Notes panel and DECISIONS.
- **Executive dashboard (M8-01):** stays project or ULB level. Say so in its subtitle when a DMA is selected.
- **Digital Twin pages:** the network is the Jhansi pilot model. With a DMA selected, filter the tables and highlight that DMA on the maps; with another ULB, keep the existing "pilot ULB Jhansi only" banner.
- **Re-test the scope bar:** with DMA-05 selected, re-run the check from the review on every console list page (dashboard, alarms, complaints, service requests, work orders, assets, meters, billing, consumers, loss events, MNF, network overview, twin tables). Each must show only DMA-05 records or a clear "ULB-level" note.

## 6. Check your work

1. `npx tsc -p tsconfig.json --noEmit` and `npm run build` (in `wms-mock/`) pass.
2. Re-run the review crawl over all screens (`npm run smoke`, or the same checks with Playwright). Pass criteria: no console errors, no 404/403, no sideways scroll at 1280 / 1440 / 1920, no "NaN / undefined / Invalid Date", no table wider than its card on menu pages, and every screen ID still opens.
3. Repeat each decision's steps and take before/after screenshots into `docs/ui-review/screenshots/` (`<route>-<UI-id>-after.jpg`):
   - menu labels after the renames;
   - the Maintenance signals tabs;
   - FIT 332 on Model health and Network state;
   - PMP-14 on Energy, Assets and the pump card;
   - the tag-list upload preview and the result after "Apply sample tag list v2";
   - Network overview with the real organisation;
   - dashboard and work orders with DMA-05 selected.
4. Grep the code for the old names and IDs: "Water quality view", "Profile view", "Forecasts" (menu), "Audit Trail", "Monitoring & Logging", "Work-order types", "FIT 330" (as the inlet flow), "P-1 TW-04", "Circle A". Fix or justify every hit.

## 7. Update the report

In `wms-mock/docs/ui-review/UI_REVIEW.md`:

- Set the Status of UI-04, UI-13, UI-15, UI-17, UI-18, UI-19, UI-20, UI-22 and UI-30 to Fixed, or explain why not.
- Mark Q1, Q3–Q8 as answered, with the decision and date.
- Replace section 3 with the applied before → after table.
- Add a changelog entry listing every file touched.

Finish with a short summary:

- what changed;
- the files touched;
- anything you could not do and why;
- the proposed commit messages, staged but not committed.
