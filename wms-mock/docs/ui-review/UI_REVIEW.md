# UI review – UMPESL WMS Phase 1 clickable mock

13-12-2026 · reviewer: Claude (for Cidroy BA) · mock at `wms-mock/` (Vite + React, served on port 5199)

**Sources of truth used** (in `wms-mock/inputs/`): PRD v2.4.1 (`PRD.txt`), SRS v1.3 (`SRS.txt`), UI Screens v1.2 (`UI_Screens_v1.2.html`, generated into `mock/screens.json`), and the BA build prompt v1.2 for the GIS / HYD / Digital Twin additions (`mock/screens-added.json`). Where these disagree or are silent, the point is listed under **Open questions** and was not guessed.

**How the review was done**

- Signed in as Super Admin (demo seed) and opened all **292** registered screens (271 from UI Screens v1.2 + 21 added) in Chromium at **1440×900**. Every page was checked for console errors, 404/403, sideways scroll, truncated text, empty tables, tables wider than their card and stray open dialogs.
- Every main-menu and Settings item was clicked; the active state of the left menu and the page title were recorded.
- The 83 menu pages were also captured at **1920×1080** and **1280×800**.
- The scope bar (Circle / ULB / DMA / Sub-DMA) was changed and carried across 13 pages to see which pages actually filter.
- Each known issue was reproduced by its exact steps, before and after the fix.

Screenshots: `screenshots/<route>-<issue>-before|after.jpg` and, for every menu page, `screenshots/pages/{1280,1440,1920}/<route>.jpg`. The page sets are about 14 MB and are for review only; they can be removed before merging.

---

## 1. Route and navigation map

### 1.1 Summary

| Check | Result |
|---|---|
| Screens in the index (UI Screens v1.2 + added) | 292 (226 console, 20 operator app, 18 consumer app, 11 portal, 10 printed, 7 sign-in) |
| Screens that open without 404 / 403 / console error | 292 / 292 (before and after the fixes) |
| Main-menu items | 37, in 9 groups (Overview, Water Network, Digital Twin, SCADA, Meters and billing, Operations, Water balance, Insight, Governance) |
| Settings items | 46 with a route + 3 Phase 2 placeholders with no route (Field Definitions, Access Scope, Field Access Log), in 16 groups |
| Menu item with no route | Only the 3 Phase 2 placeholders above (intended: greyed "Ph 2") |
| Route with no menu item | 209 – detail pages, wizards, page states, app/portal/print screens reached from a parent page (intended) |
| Pages in UI Screens v1.2 missing from the mock | None (all 271 screen IDs open) |
| Pages in prompt v1.2 missing | None (WEB-M4-21..23, WEB-DTW-01..03, 05, 07..14 present; DTW-04/06 keep their v1.2 IDs WEB-M5-15 / WEB-M5-14 by design) |
| Active state of the left menu | Correct on every menu page, including the two "one screen, two menu places" cases (`?tab=inp`, `?tab=cal`) |
| Sideways scroll at 1280 / 1440 / 1920 | None |

### 1.2 Main menu (current)

| Group | Item → route | Page title shown | Note |
|---|---|---|---|
| Overview | Dashboard → `/dashboard` | Jhansi – ULB dashboard | |
| Overview | Executive dashboard EXP → `/dashboard/executive` | Executive dashboard | |
| Water Network | Water Network → `/wms` | Water Network | Group and item have the same name (UI-04) |
| Water Network | Map (GIS) → `/gis` | GIS map | |
| Water Network | Hydraulic model → `/hydraulic-model` | Hydraulic model (EPANET) | |
| Water Network | Consumers → `/consumers` | Consumers | |
| Digital Twin | Twin overview EXP → `/twin` | Digital Twin | |
| Digital Twin | Network state → `/twin/network` | Network state | |
| Digital Twin | Profile view → `/twin/profile` | Profile view (was "Pressure profile") | UI-21 |
| Digital Twin | Playback EXP → `/gis/web-m5-15` | Time-slider playback | Route sits under `/gis` (v1.2 ID kept) |
| Digital Twin | Model health → `/twin/model-health` | Model health | |
| Digital Twin | Forecasts EXP → `/water-balance/web-m5-14` | Demand forecast | Route under `/water-balance` (v1.2 ID kept); UI-04 |
| Digital Twin | Supply and demand → `/twin/supply-demand` | Supply and demand | |
| Digital Twin | Tank outlook → `/twin/tanks` | Tank outlook | |
| Digital Twin | Anomalies and bursts → `/twin/anomalies` | Anomalies and bursts (was "Anomalies") | UI-21 |
| Digital Twin | Maintenance signals → `/twin/maintenance` | Maintenance signals (was "Maintenance outlook") | UI-13 |
| Digital Twin | Pump operating points EXP → `/twin/pumps` | Pump operating points | |
| Digital Twin | Water quality view → `/twin/water-quality` | Water quality view (was "Water quality") | UI-04 |
| Digital Twin | Scenarios (Phase 2) → `/twin/scenarios` | Scenarios | |
| SCADA | Live SCADA → `/scada` · Trends → `/scada/trends` · Data quality · Water quality → `/scada/water-quality` · PLC health | as label | "Water quality" duplicates the twin item (UI-04) |
| Meters and billing | Meters → `/meters` · Billing → `/billing` | Meters · **Bills** | UI-21 |
| Operations | Alarms · Complaints · Service requests · Asset registry · Work orders EXP | **Alarm console** · Complaints · … | UI-21 |
| Water balance | Water balance / NRW · MNF analysis · Loss events | **NRW overview – Jhansi** · **Minimum night flow – DMA-03** · Loss events | UI-21 |
| Insight | Reports · Exports · Energy EXP | Reports · **Export centre** · Energy and efficiency | UI-21 |
| Governance | Approvals | **Approval inbox** | UI-21 |

### 1.3 Settings menu (current)

General (6) · Project (6) · Access (7 + 2 Ph 2) · Notifications (3) · SCADA set-up (7) · Meters and billing (2) · GIS (2) · Hydraulic model (3) · Digital Twin (1) · Energy (1) · Operations (2) · Monitoring & Logging (4 + 1 Ph 2) · Citizen portal (1) · Data (2). All items open the page their label names. Capitalisation issues are in UI-22.

### 1.4 Intended (v1.2 + prompt v1.2) vs current

The current structure matches UI Screens v1.2 (8 main groups, 11 Settings groups) plus the prompt v1.2 changes (Digital Twin group, GIS / Hydraulic model / Digital Twin / Energy / Data Settings groups). The prompt marks these menu changes **Proposed**, so they still need BA sign-off. Section 3 lists the renames I propose; **none of them has been applied**.

---

## 2. Issue table

Severity: **P1** blocker · **P2** major · **P3** minor. Category: Layout · Interaction · Data · Naming · Nav · Accessibility.

| ID | Page / route | Category | Sev | Description | Screenshot | Doc reference | Fix | Status |
|---|---|---|---|---|---|---|---|---|
| UI-01 | Live SCADA site P&ID `/scada/sites/TW3` | Layout / Interaction | P1 | Clicking an instrument (e.g. FIT 302) opened the global **Tag graph** drawer *and* the P&ID's instrument card on top of it. The graph was hidden behind the card and could not be read or closed cleanly. Cause: the live value inside the P&ID symbol carries `data-tag`, so the global drawer listener fired as well as the symbol's own `data-open="element"`. | `scada-sites-TW3-UI-01-before.jpg`, `…-UI-01-05-after.jpg` | M2-05, W-14, SRS-M2-006 | One right-hand panel at a time. The global drawer ignores clicks inside an element that opens its own card. The card's **Open full graphs** closes the card and then opens the drawer; **Open in Trends** closes it and opens Trends with the tag pre-selected. | Fixed |
| UI-02 | Same | Data | P1 | The instrument card was hard-wired to PIT 301 for every tag: FIT 302 (flow) showed Range "0–60 m", GIS asset "VLV-JHS-1182 / PIT 301", PLC "PLC-1 (RTU 1)" and the linked alarm "Pressure low < 14 m". | `scada-sites-TW3-UI-01-before.jpg`, `…-UI-02-after.jpg` | M2-17 (tag-to-GIS mapping), SCADA set-up › Tags | The card is built from the clicked tag: site and PLC from the site record, unit, **Range (tag registry)** with the same values as Settings › SCADA set-up › Tags (FIT 302 0–600 m³/h), GIS asset from the tag-to-GIS mapping ("Not mapped yet" where the mapping has no row) and the tag's own alarms ("No alarms on this tag in the last 24 h"). The card now has **Overview / Trend / Alarms** tabs. | Fixed |
| UI-03 | Same | Data | P2 | The card's mini chart had a fixed 0–25 y-axis (a sine around 18) whatever the tag, so FIT 302 at 419 m³/h sat far above its own chart. | `…-UI-01-before.jpg`, `…-UI-03-after.jpg` | M2-06, W-15 | The Trend tab draws the last 24 h hourly from the **same deterministic series as the full tag graphs**, with an auto-scaled axis and the tag's unit. The alarm marker is drawn only when the tag has an alarm. | Fixed |
| UI-04 | Menu | Naming / Nav | P2 | Duplicate or near-duplicate names:<br>- "Water quality view" (Digital Twin) vs "Water quality" (SCADA);<br>- "Water Network" is both a group and an item in that group;<br>- "Trends" (SCADA) vs "Profile view" / "Forecasts" (Digital Twin) is unclear: Profile view is a pressure-along-a-path chart, Forecasts is the demand forecast. | `pages/1440/*.jpg` | UI Screens v1.2 menu; prompt v1.2 §10.3; TP-12 | BA decision 13-12-2026 (N1–N7): Water quality map, Demand forecast, Pressure profile, Network overview in the group Water network. Menu data in `src/wms/spec/registry.ts`; titles, breadcrumbs, Notes, search and tests follow. See `menu-UI-04-22-after.jpg`. | Fixed |
| UI-05 | Tag graph drawer (any live value) | Layout | P2 | The three graphs were squeezed side by side into a 720 px drawer, so titles ran together ("1 · LiveLive…", "FIT 302 · I…", "Source: ta…"). The chart styles (kind chips, legend, footer) did not load because the drawer renders in a portal outside the shell's style scope. | `scada-sites-TW3-UI-01-before.jpg`, `…-UI-01-05-after.jpg` | M2-06, W-15 | In the drawer the graphs show one at a time with **Live / Simulated / Datasheet** tabs at full width. The drawer body has its own style scope, and the title now includes the instrument label. | Fixed |
| UI-06 | Any graph set at ≤ 767 px (Trends, site pages, drawer) | Layout / Interaction | P2 | The Live / Simulated / Datasheet tabs did nothing on narrow screens, and all three graphs stayed visible. The instrument graphs wrote `data-graph="1/2/3"`, but the CSS (and the electrical graphs) use `live/sim/ds`. | `scada-trends-390-UI-06-after.jpg` | Prompt v1.2 §11 (390 px: stacked, swipeable tabs) | Attribute values aligned to `live/sim/ds`. | Fixed |
| UI-07 | Profile view `/twin/profile` | Data | P1 | The chart was empty: "0 nodes on the path". The path search could not cross any valve, because the delivered network models valves as split nodes (e.g. `2379-A` / `2379-B`); only 4 nodes were reachable from the OHT. | `twin-profile-UI-07-before.jpg` / `-after.jpg` | WEB-DTW-03 (Proposed), M4-24 | The two halves of each valve are joined with a zero-length link, so the shortest path from the OHT to J-451 now has 19 nodes. Two labels that overlapped or were clipped at the right edge were moved. | Fixed |
| UI-08 | Alarms, Alarm rules, Asset registry, Calibration list, Inbox, Water-quality report | Data | P2 | The same instrument numbers named different places:<br>- PIT 301 / FIT 302 are TW-3 Lahargird tags on SCADA, but alarms, rules, assets and calibrations used **PIT 301 / FIT 301 at "DMA-03 inlet"**. FIT 301 does not exist on SCADA, whose DMA-03 inlet tags are PIT 331 / FIT 332.<br>- Pump 001 was at "TW-3 **Sipri**" (asset registry, water-quality report) vs "TW-3 **Lahargird**" everywhere else.<br>- LIT 701 was at "CWR Lahargird" (calibration list) vs OHT-7 on SCADA. | `alarms-UI-08-before.jpg`, `assets-UI-08-before.jpg` | M2-17; prompt v1.2 §2 ("same instrument IDs everywhere") | Seeds aligned:<br>- DMA-03 inlet uses **PIT 331 / FIT 332** in alarms ALM-JHS-2301/2305/2288, rules AR-JHS-014/BURST03, assets AST-FM-0301/AST-PT-0301, the calibration list, the PM plan and inbox notice NTF-1;<br>- Pump 001 is at **TW-3 Lahargird**;<br>- LIT 701 is at **OHT-7 Civil Lines**.<br>Browsers that already hold demo data need **Demo controls › Reset demo data**. | Fixed |
| UI-09 | Meters, Anomalies and bursts, and other wide tables | Layout | P2 | At 1440 px the last column was pushed out of the card: Meters' **Status** column was cut ("Not repor…") and the Anomalies **Replay / Alarm** links were clipped ("Rep… Alar…"). There was no sign that the table scrolls. | `meters-UI-09-before/after.jpg`, `twin-anomalies-UI-09-before/after.jpg` | Prompt v1.2 §11 (tables scroll inside their own container) | Long text columns can wrap (`wrap` option on DataTable columns: Meters vendor and consumer; Anomalies detail, state and actions). Cell padding is 10 px. Every table shows edge shadows when more columns sit to the left or right. Re-crawl: 0 of the menu-page tables are wider than their card; 3 deep pages still scroll with the shadow (API docs, model version comparison, simulation runs). | Fixed |
| UI-10 | Anomalies and bursts | Layout | P3 | Merged into UI-09 (actions column clipped). | | | | Fixed |
| UI-11 | Water quality view `/twin/water-quality` | Naming / Data | P3 | Four charts had no title, so it was unclear which analyser or site each showed. | `twin-water-quality-UI-11-before/after.jpg` | WEB-DTW-12 | Each card now shows the tag, instrument label, site, "last 24 h" and a Live legend chip. The Scenarios card for water age now says "Not in PRD v2.4.1" (prompt v1.2 §10.6). | Fixed |
| UI-12 | Pump operating points `/twin/pumps` | Data / Interaction | P2 | The scope bar was ignored: with ULB = Jhansi the page listed all 13 pumps of 12 other ULBs, each with a "live" operating point, although Jhansi has no pump datasheet and the other ULBs are not live. | `twin-pumps-UI-12-before/after.jpg` | CA-04, AR-01; EN-09; prompt v1.2 §8.5 ("Datasheet awaited") | The list is filtered to the selected ULB. For Jhansi the page says "Datasheet awaited … no operating point to show", with a **Show pumps of all ULBs** button and a way back. | Fixed |
| UI-13 | Maintenance signals `/twin/maintenance` | Naming / Data | P2 | The menu said "Maintenance signals" but the page title said "Maintenance outlook". The page shows a pipe leak-likelihood ranking (TP-16), while prompt v1.2 defines WEB-DTW-10 as predictive maintenance (TP-54, EXP), meter battery depletion (TP-21) and sensor calibration due (TP-22). | `twin-maintenance-UI-13.jpg` | Prompt v1.2 §10.3 WEB-DTW-10; TP-16, TP-21, TP-22, TP-54 | BA decision 13-12-2026 (Q3): three tabs, Predictive maintenance (TP-54, EXP), Meter battery (TP-21), Sensor calibration due (TP-22), each scope-filtered with CSV export and empty states. Leak ranking removed; one line links to the leak layer on Network state (TP-16). See `twin-maintenance-UI-13-after-{predict,battery,cal}.jpg`. | Fixed |
| UI-14 | All Module 2 (SCADA) pages | Data | P2 | "Today" times on the ported Module 2 pages were about 10:42 (Water quality "Data time 10:42", PLC health "Last push 10:42:07", Data quality "since 10:12", tag registry "412 · 10:42"), while the "Live · updated" chip and the rest of the mock say **18:30 IST** (mock clock 09-12-2026 18:30). | `scada-water-quality-UI-14-before/after.jpg`, `scada-plc-health-UI-14-after.jpg` | Prompt v1.2 §2 (every value shows its data time) | `scripts/port-m2-engine.mjs` moves every "today" time by the same offset (+7 h 48 min), so relative ages stay true. Earlier dates are unchanged. | Fixed |
| UI-15 | Scope bar (Circle / ULB / DMA / Sub-DMA) | Interaction / Data | P2 | The scope bar carries over between pages, but several pages ignored the DMA. With DMA-05 selected:<br>- Meters, Complaints, Alarms, Loss events and Consumers filtered correctly;<br>- **Billing, Service requests and Asset registry** still showed all of Jhansi;<br>- the **ULB dashboard** cards stayed on DMA-03 content;<br>- **Work orders** records have no DMA;<br>- the Digital Twin pages are the Jhansi pilot network. | – | CA-04, AR-01 | BA decision 13-12-2026 (Q4, Q5): ULB dashboard cards follow the DMA / Sub-DMA or say "ULB-level figure"; custom cards pass the DMA; work orders carry the DMA from `work_order.scope_path` (DB Baseline 1.3) and the list follows the scope; executive dashboard says it stays project/ULB level; twin tables filter and the map outlines the DMA. See `dashboard-UI-15-30-after-dma05.jpg`, `work-orders-UI-15-after-dma05.jpg`, `dashboard-executive-UI-15-after-dma05.jpg`, `twin-network-UI-15-after-dma03.jpg`. | Fixed |
| UI-16 | Module 2 overlays (instrument card, pump card, wizards) | Accessibility | P2 | Escape did not close the instrument card or other Module 2 overlays. The close "×" was a span (no keyboard access), and focus stayed on the page behind. | – | Prompt v1.2 §11 (WCAG 2.1 AA) | Escape closes the overlay. "×" is a focusable button labelled Close, opened with Enter or Space. The overlay gets `role="dialog"` and `aria-modal`, and focus moves to Close when it opens. | Fixed |
| UI-17 | Water Network `/wms` | Data | P2 | This page (the cortex-base admin page port) shows a different organisation from the rest of the mock: "Circle A / Circle B", 2 ULBs, 6 DMAs, 56 consumers, consumer numbers "JHS-C111". The scope bar, Consumers page (4,812 connections, "JHS/03/004512") and dashboards use Bundelkhand / Rohilkhand, 15 DMAs in Jhansi and the real-format numbers. | `wms-UI-17.jpg` | M1-01, M1-18 (one label set per project) | BA decision 13-12-2026 (Q6): React page from the mock organisation (Bundelkhand / Rohilkhand, Jhansi DMA-01…15 with names, sub-DMAs), counts from the consumer and meter seed (4,812 connections, `JHS/05/007781` format); tree and scope bar in sync both ways; Consumers / Meters / Team tabs with the same masking. See `wms-UI-17-after.jpg`, `wms-UI-17-after-dma05.jpg`. | Fixed |
| UI-18 | Digital Twin vs SCADA | Data | P2 | DMA-03 has two "inlet flow" tags: **FIT 332** (SCADA, alarms, assets) and **FIT 330** (twin sensors, Model health, the FCV&FM-03 link). The twin pressure tags PIT 336 / PIT 339 do not exist on the SCADA pages. | – | M4-35, M2-17 | BA decision 13-12-2026 (Q7): FIT 332 is the DMA-03 inlet flow everywhere (FIT 330 kept as an alias; link FCV&FM-03; FCV 330 stays the valve). PIT 336 / PIT 339 added to the SCADA DMA-03 site; twin and SCADA read one series. Master register `mock/master.ts`; tag-sheet upload with preview and maker-checker. See `twin-model-health-UI-18-after.jpg`, `settings-scada-tags-upload-UI-18-after.jpg`, `twin-model-health-UI-18-after-sample-v2.jpg`. | Fixed |
| UI-19 | Energy, Asset registry, Pump operating points, Equipment datasheets | Data / Naming | P2 | One pump has a different ID on every page: "P-1 TW-04" / "HSPS-1" (Energy), "AST-PMP-0001 · Pump 001" (Asset registry), "PMP-01 … PMP-13" by ULB (datasheets and operating points), "EQ-JHS-PMP-03" (electrical graphs). | – | M7-01 asset ID; EN-09 | BA decision 13-12-2026 (Q8): master pump ID first everywhere ("PMP-14 · Pump 001 · TW-3 Lahargird"): Energy and the executive energy tile, Asset registry and card (AST-PMP as asset record), electrical graphs (EQ-… alias), operating points, datasheets, work orders and PM plan, SCADA pump card, search. See `energy-UI-19-after.jpg`, `assets-UI-19-after.jpg`, `assets-card-UI-19-after.jpg`, `scada-sites-TW3-pump-UI-19-after.jpg`. | Fixed |
| UI-20 | All Digital Twin pages | Nav / Naming | P3 | Each twin page has an in-page tab bar that repeats the sidebar but with other names ("Overview", "Tanks", "Anomalies") and only 9 of the 12 pages. | `settings-hydraulic-model-UI-20.jpg` (twin page with tab bar) | Prompt v1.2 §10.3 | BA decision 13-12-2026 (N8): tab bar removed; the DTW chip stays in the page header. | Fixed |
| UI-21 | Several pages | Naming | P3 | The page title did not match the menu label. Fixed:<br>- Anomalies → Anomalies and bursts;<br>- Maintenance outlook → Maintenance signals;<br>- Pressure profile → Profile view;<br>- Water quality (twin) → Water quality view.<br>Still different: Billing → "Bills"; Alarms → "Alarm console"; Exports → "Export centre"; Approvals → "Approval inbox"; Water balance / NRW → "NRW overview – Jhansi"; MNF analysis → "Minimum night flow – DMA-03"; Twin overview → "Digital Twin". | – | UI Screens v1.2 screen titles | Fixed in v1.3 (D-58): on a menu item's own page the title is the menu label; extra words (ULB, DMA) move into the subtitle. | Fixed |
| UI-22 | Menus | Naming | P3 | Mixed capitalisation:<br>- "Water Network" vs "Water balance", "Meters and billing";<br>- Settings: "Audit Trail", "Field Access Log", "Field Definitions", "Access Scope", "Monitoring & Logging" vs sentence case elsewhere;<br>- "Work-order types" (menu) vs "Work order types" (title). | – | v1.2 menu uses these exact strings | BA decision 13-12-2026 (N5–N7): Water network; Audit trail, Field access log, Field definitions, Access scope, Monitoring and logging; Work order types. See `settings-menu-UI-22-after.jpg`. | Fixed |
| UI-23 | All instrument graphs | Layout | P3 | Reference-line labels ("21 m terminal-pressure target", IS 10500 lines) were drawn at the line end, outside the plot, and were clipped. | – | | Labels drawn inside the plot at the end of the line. | Fixed |
| UI-24 | Forecasts `/water-balance/web-m5-14` | Data | P3 | The chart footer says "Hourly aggregates" under daily bars, because the label comes from the 30-day window, not the series. | `pages/1440/water-balance-web-m5-14.jpg` | TP-12 | Fixed in v1.3 (D-58): the forecast chart says "Daily values (one bar per day)". | Fixed |
| UI-25 | Executive dashboard | Data | P3 | Energy "today 43.3 MWh" against Energy page "month to date 1.12 GWh" (9 days × 43 MWh ≈ 0.39 GWh); the energy card is mostly empty space. | `pages/1440/dashboard-executive.jpg` | EN-01 | Fixed in v1.3 (D-58): month to date is the sum of the daily series (0.36 GWh); the executive tile says "all pilot ULBs". | Fixed |
| UI-26 | Network state `/twin/network` | Data | P3 | The "Sensors at 18:30" table mixes m and m³/h with no unit column. | `pages/1440/twin-network.jpg` | | Fixed in v1.3 (D-58): unit column added. | Fixed |
| UI-27 | Settings › Access review | Data / Naming | P3 | Scopes read "Zone 1 Central / Zone 2 North" in the UMP project, whose level label is Circle (zones belong to the Purnia demo project). | `pages/1440/settings-access-review.jpg` | M1-18 | Fixed in v1.3 (D-58): only the current project's accounts are listed. | Fixed |
| UI-28 | Approvals | Data | P3 | "Default expiry: 72 h", but pending requests expire 14 days after they were submitted. | `pages/1440/approvals.jpg` | CA-11 | Fixed in v1.3 (D-58): requests with a longer expiry are marked "custom" and say who set it. | Fixed |
| UI-29 | Screen index deep links | Nav | P3 | APP-CN-04 … APP-CN-17 all render APP-CN-02 (the consumer app needs an OTP sign-in first), and WEB-M3-09 renders WEB-M3-01. A reviewer clicking those IDs lands on another screen. | – | UI Screens v1.2 index | Not changed (sign-in gate by design). Proposal: let the index open these with a demo consumer session. | Open |
| UI-30 | ULB dashboard | Data | P3 | "Inflow by DMA today" draws DMA-09, DMA-04 and DMA-03 as three almost identical curves. | `dashboard-UI-31.jpg` | M8-02 | BA decision 13-12-2026: each DMA has its own supply window (peak hour and width from the DMA), so the curves differ in shape, not only scale. See `dashboard-UI-30-after.jpg`. | Fixed |
| UI-31 | Sidebar | Layout | P3 | "Executive dashboard EXP" and "Pump operating points EXP" wrap onto two lines at 1440 px. | `pages/1440/dashboard.jpg` | | Closed by v1.3 (D-49): new menu, no label wraps at 1440 or 1280 px. | Fixed |
| UI-32 | Shell | Naming | P3 | The badges (EXP, Ph 2 / Not in Phase 1, Proposed, Demo build, Read-only, module codes) were not explained in one place. | `dashboard-help-UI-33-after.jpg` | Prompt v1.2 §2 | A **Badges** legend is added to the Help (?) popover. | Fixed |

**Counts:** 31 distinct issues (UI-10 merged into UI-09). **P1: 3** – 3 fixed. **P2: 14** – 14 fixed (6 by the BA decisions of 13-12-2026). **P3: 14** (plus UI-10, merged) – 6 fixed (UI-20, UI-22, UI-30 by the BA decisions), 1 partly fixed (UI-21: titles that keep the v1.2 wording wait for Q9), 7 open (minor data or copy, listed for later).

---

## 3. Navigation and renames applied (BA decision 13-12-2026)

| # | Before | After (applied) | Where it shows |
|---|---|---|---|
| N1 | Digital Twin › Water quality view | **Water quality map** (WEB-DTW-12) | Menu, page title, screen index, Notes, search |
| N2 | Digital Twin › Forecasts | **Demand forecast** | Menu, links on the twin pages and the forecast card |
| N3 | Digital Twin › Profile view | **Pressure profile** (WEB-DTW-03) | Menu, page title, screen index |
| N4 | Water Network › Water Network (item, `/wms`) | **Network overview** | Menu, page title, breadcrumb (M2-034) |
| N5 | Group Water Network | **Water network** | Main menu, breadcrumbs of every page in the group |
| N6 | Settings › Audit Trail, Field Access Log, Field Definitions, Access Scope, Monitoring & Logging | **Audit trail, Field access log, Field definitions, Access scope, Monitoring and logging** | Settings menu, breadcrumbs, Roles matrix, Phase 2 menu list |
| N7 | Settings › Work-order types | **Work order types** | Settings menu, breadcrumb |
| N8 | Digital Twin in-page tab bar (9 links) | **Removed**; the DTW chip stays in each page header | All twin pages |
| N9 | Billing page title "Bills" | **Billing – bills** | Page title (menu label "Billing" unchanged) |

Other v1.2 titles that differ from their menu label (Alarm console, Export centre, Approval inbox, NRW overview, Minimum night flow) are unchanged: Q9 is not decided.

---

## 4. Open questions

| # | Question | Why it matters | Source of the conflict |
|---|---|---|---|
| Q1 | Approve the renames N1–N9? **Answered 13-12-2026 (BA):** yes, N1–N9 applied (section 3). | Menu wording is BA-owned; nothing was renamed. | v1.2 menu vs prompt v1.2 vs consistency |
| Q2 | Should the Help popover's badge legend also be a page in the screen index? | The legend is currently only in the Help popover. | Prompt v1.2 §2 is silent on where badges are explained |
| Q3 | WEB-DTW-10 "Maintenance signals": replace the leak-likelihood ranking with predictive maintenance (TP-54), meter battery depletion (TP-21) and calibration due (TP-22) as the prompt says, or keep leak likelihood here (it is also a Network state layer)? **Answered 13-12-2026 (BA):** replace. Predictive maintenance, meter battery and calibration due; leak likelihood stays a Network state layer (D-40). | Scope of the page | Prompt v1.2 §10.3 vs current page |
| Q4 | Should the ULB dashboard cards follow the DMA / Sub-DMA in the scope bar (they now always show DMA-03), or is the dashboard always ULB-level? **Answered 13-12-2026 (BA):** follow the DMA / Sub-DMA; cards without a DMA split say "ULB-level figure"; the executive dashboard stays project/ULB level (D-46). | CA-04 says the scope bar filters; M8-02 defines a ULB dashboard. | PRD silent on dashboard behaviour below ULB |
| Q5 | Work orders have no DMA. Should they take the DMA of their asset or pipe so the scope bar can filter them? **Answered 13-12-2026 (BA):** take the DMA from the asset, pipe or source. DB Baseline 1.3 `work_order` has no `dma_id` but has `scope_path` (tenant/ulb/dma/sub_dma), so it is in the baseline, not Proposed (D-47). | Scope filtering of EXP work orders | DB 1.3 `work_order` has no `dma_id` (check) |
| Q6 | The Water Network page (`/wms`, cortex-base admin port) uses a separate demo organisation (Circle A/B, 2 ULBs, 56 consumers). Re-seed it from the mock's organisation, or label it as the cortex-base module preview? **Answered 13-12-2026 (BA):** re-seed from the mock organisation (D-45). | It contradicts every other page. | Mock built from two code bases |
| Q7 | Which tag is the DMA-03 inlet meter: FIT 332 (SCADA) or FIT 330 (twin, FCV&FM-03)? Should PIT 336 / PIT 339 appear on the SCADA DMA-03 page? **Answered 13-12-2026 (BA):** FIT 332; FIT 330 becomes an alias; PIT 336 / PIT 339 added to SCADA DMA-03; one master register with a tag-sheet upload (D-41, D-42, D-44). | Same meter, two IDs. | M2 kit vs twin sensor list |
| Q8 | What is the master pump ID: asset ID (AST-PMP-…), the site pump name (Pump 001), or datasheet row (PMP-01)? **Answered 13-12-2026 (BA):** master pump ID PMP-nn (PMP-01…13 kept, others next free number), shown first; asset ID and equipment ID secondary (D-43). | Pumps cannot be followed across Energy, Assets and the twin. | No rule in PRD/SRS; M7-01 defines asset IDs |
| Q9 | Page titles that differ from their menu label but match the v1.2 screen title (Alarm console, Export centre, Approval inbox, NRW overview, Minimum night flow, Bills): keep the v1.2 titles? | Copy consistency | v1.2 screen titles vs menu labels |

---

## 5. Checks run

### After the BA decisions (13-12-2026)

| Check | Result |
|---|---|
| `tsc -p tsconfig.json --noEmit` | Pass |
| `npm run build` (dist and single-file build) | Pass |
| `npm run smoke` (BASE = local dev server) | 292 screens · 0 console or page errors · 3 API refusals (the designed ones, D-34) · 0 dead clicks · 0 broken links · 0 sideways scroll · sandboxed iframe 14 pages, 0 errors |
| Changed pages at 1280 / 1440 / 1920, scope Jhansi and Jhansi · DMA-05 (20 routes × 6) | 0 sideways scroll, 0 NaN / undefined / Invalid Date, 0 console errors or 4xx. One table wider than its card (NRW by Sub-DMA, long "not measurable" reason) was found and fixed |
| `tests/scripts/checks-v12.cjs` | 20 / 20 pass (twin check now uses the sidebar) |
| `node scripts/gap-audit.ts` | 556 IDs, 0 MVP/EXP "Not in mock", features 43 / 43; TP-16 → WEB-M5-13, WEB-DTW-02; TP-21/22/54 → WEB-DTW-10 |
| Scope bar DMA-05 on list pages | Work orders, dashboard, Network overview follow; twin pages show the "outside the model" note (DMA-05 is not in JHS v3); executive dashboard says it stays ULB level |
| Sample tag list v2 | FIT 332 → FIT 3321 on Model health and the SCADA card; PMP-14 → PMP-JHS-001 on the pump card and Energy; Reset demo data restores v1 |
| Grep for old strings | See below |

**Old-string grep (src, mock, tests, scripts):**

- "Water quality view", "Profile view", "Forecasts" (menu): no hits.
- "Audit Trail", "Monitoring & Logging", "Work-order types", "Water Network": only in the generated menu data `src/wms/spec/generated/m2-data.json`, `mock/screens.json` and the prototype source `proto.js.txt`, all generated or source copies. They are renamed at runtime (`MENU_*_RENAME` in `registry.ts`, `screens-overrides.json`), and the rename maps themselves.
- "FIT 330": only as the alias of FIT 332 (`mock/master.ts`), in comments and Notes that record the decision, and in the twin's alias lookup. FCV 330 (the valve) is unchanged.
- "P-1 TW-04": internal key of the energy seed and Energy equipment list, shown as "PMP-15 · P-1 TW-04 · TW-04 Gwalior Rd" through the register; the register's own local name.
- "Circle A": only in `proto.js.txt` (the prototype's old Water Network page), which no longer renders: M2-034 is now the React Network overview.

### First review pass

| Check | Result |
|---|---|
| Re-crawl of all 292 screens at 1440×900 after the fixes | 0 console errors, 0 page errors, 0 × 404 / 403, 0 sideways scroll, 0 "NaN / undefined / Invalid Date" texts, 0 broken images |
| UI-01/02/03/05 steps (Live SCADA › TW-3 Lahargird › FIT 302 › tabs › Open full graphs › Escape) | One panel at a time; FIT 302 card shows 0–600 m³/h, its own GIS and alarm data; Trend axis 200–450 m³/h; drawer opens after the card closes; Escape closes both; focus goes to Close |
| UI-07 Profile view | 19 nodes on the path OHT → J-451, model line and PIT 339 live point drawn |
| UI-06 at 390 px | Only the selected graph shows (`live`) |
| Scope bar, DMA-05 | Billing, Service requests and Asset registry now filter |
| `tsc -p tsconfig.json` (wms-mock) | Pass |
| `vite build` (wms-mock) | Pass |
| Lint | `wms-mock` has no lint script; the root `pnpm lint` covers `src/` and `integration-tests/` of cortex-base only, which were not touched |
| Existing `npm run smoke` | Not run (needs the cached Playwright Chromium on your machine); the crawl above covers the same checks except dead clicks |

---

## 6. Changelog (files touched)

### Changelog – BA decisions applied (13-12-2026)

| File | Change |
|---|---|
| `src/wms/spec/registry.ts`, `mock/access.ts` | Menu renames N1–N7 (group and item maps applied to `NAVMAIN` / `NAVSET`); Phase 2 menu list in sentence case |
| `mock/screens-added.json`, `mock/screens-overrides.json` | Screen titles, breadcrumbs, purpose and next-screen text use the new names; M2-034 title |
| `src/wms/modules/dtw/Dtw.tsx`, `src/wms/v12.css` | `DtwNav` removed, DTW chip in headers (N8); new titles; Maintenance signals rewritten (3 tabs); sensor tags from the register; twin tables filter to the scope-bar DMA with a note for DMAs outside the model; leak layer opens from `?layer=leak` |
| `src/wms/modules/dtw/TwinMap.tsx` | `highlightDma`: outline and shade the scope-bar DMA |
| `src/wms/modules/dtw/twin.ts`, `src/wms/modules/graphs/instruments.ts` | Sensors resolve IDs through the register; FIT 332 replaces FIT 330; `twinLive` so SCADA and twin read one series for PIT 336/339 and FIT 332 |
| `mock/master.ts` (new) | Master register of tags and pumps; aliases; re-map, CSV template, sample tag list v2, sheet preview |
| `mock/msw/handlers/master.ts` (new), `mock/msw/handlers/index.ts` | `GET /admin/wms/master`, `POST /admin/wms/master/tag-sheet` (maker-checker, 202), `POST /__mock/sample-tag-list`; approval re-maps and writes an audit entry |
| `src/wms/modules/stlm/TagSheet.tsx` (new), `src/wms/spec/M2Screen.tsx` | Upload tag sheet drawer (.xlsx/.csv, preview, submit); engine hooks `tagMeta`, `pumpTitle`, `reading`, `afterRender` (ID re-map in engine pages) |
| `scripts/port-m2-engine.mjs`, `src/wms/spec/generated/m2engine.js` | Instrument card metadata and pump card title from the register; PIT 336 / PIT 339 on the DMA-03 site (generated file re-built by the script, not hand-edited) |
| `mock/seed/ops.ts` | Calibration seed and water-balance inlet tags from the register (DMA-01 FIT 210, DMA-02 FIT 220, DMA-03 FIT 332) |
| `mock/seed/acw.ts` | Work orders get `dma_id` / `sub_dma_id` (from `work_order.scope_path`) via `woDma`; assets AST-PMP-0002…0006 seeded |
| `mock/msw/handlers/acw.ts` | Maintenance-signals API; predictive rows by master pump ID; assets show master pump IDs and current tag IDs; work orders carry asset label and DMA, follow the scope; PM plan titles |
| `mock/msw/handlers/ops.ts` | Alarms and rules show current tag IDs |
| `mock/msw/handlers/dap.ts`, `src/wms/modules/dap/Dashboards.tsx`, `src/wms/modules/dap/DashEditor.tsx`, `src/wms/modules/dap/cards.tsx` | ULB dashboard follows the DMA / Sub-DMA, "ULB-level figure" badge, DMA title; per-DMA inflow curves (UI-30); executive subtitle; executive energy tile names the largest pumps; energy pumps by master ID |
| `mock/msw/handlers/dash.ts` | Custom cards: complaints, alarms and balance follow the DMA; SCADA, meters and energy flagged ULB-level |
| `mock/msw/handlers/uam.ts`, `src/wms/modules/uam/NetworkOverview.tsx` (new), `src/wms/modules/registry.ts` | Network overview API and React page for M2-034 |
| `src/wms/modules/acw/Work.tsx`, `src/wms/modules/acw/Assets.tsx` | DMA and asset-label columns, scope subtitle; asset card title by master pump ID |
| `src/wms/modules/ena/Energy.tsx`, `src/wms/modules/graphs/Electrical.tsx`, `src/wms/modules/graphs/Datasheets.tsx` | Pumps by master ID first; EQ-… shown as alias; Jhansi master pumps listed as "Datasheet awaited" |
| `mock/msw/handlers/search.ts`, `src/wms/shell/SearchPalette.tsx` | ⌘K finds tags and pumps by current ID or alias |
| `src/wms/dev/DemoControls.tsx` | "Apply sample tag list v2" and preview link |
| `src/wms/modules/ami/Meters.tsx` | `?eui=` opens the meter (links from the battery tab) |
| `src/wms/modules/ami/Billing.tsx`, `src/wms/modules/v12/Interactive.tsx` | Title "Billing – bills" (N9); link text "Demand forecast" |
| `src/wms/modules/shr/kit.tsx` | `scopeName()` helper |
| `src/wms/spec/notes.ts` | Notes for every affected screen (D-38…D-48) |
| `mock/db.ts` | `SEED_VERSION` s11 → s12 |
| `docs/DECISIONS.md` | D-38 … D-48 and open question 7 |
| `tests/scripts/checks-v12.cjs` | Twin check uses the sidebar instead of the removed tab bar |
| `tests/scripts/shots-ui-review.cjs` (new) | Takes the "after" screenshots below |
| `docs/ui-review/screenshots/*-after*.jpg` | 23 new screenshots (menu, maintenance tabs, FIT 332, PMP-14, upload preview, sample v2 result, Network overview, DMA-05 dashboard and work orders, twin DMA highlight) |
| `docs/ui-review/UI_REVIEW.md` | Statuses, section 3, answered questions, this changelog |

### Changelog – first review pass

| File | Change |
|---|---|
| `scripts/port-m2-engine.mjs` | Tag-aware instrument card with Overview / Trend / Alarms tabs and per-tag metadata (UI-01, UI-02); mini chart from the shared series (UI-03); "today" times moved to the mock clock (UI-14) |
| `src/wms/spec/generated/m2engine.js` | Regenerated by the script above (not hand-edited) |
| `src/wms/spec/M2Screen.tsx` | `series` hook; card → full graphs or Trends without stacking; Escape, focus and keyboard close for engine overlays (UI-01, UI-03, UI-16) |
| `src/wms/modules/graphs/InstrumentGraphs.tsx` | Drawer ignores clicks handled by a card; one-graph-at-a-time drawer mode with its own style scope; `data-graph` values fixed (UI-01, UI-05, UI-06) |
| `src/wms/modules/graphs/TagChart.tsx` | Reference-line labels inside the plot (UI-23) |
| `src/wms/v12.css` | Drawer layout, wrapping table cells, table edge shadows, cell padding, badge legend styles (UI-05, UI-09, UI-32) |
| `src/wms/modules/shr/kit.tsx` | `wrap` option on DataTable columns (UI-09) |
| `src/wms/modules/dtw/Dtw.tsx` | Valve halves joined in the profile path; label placement; twin tab labels and page titles; water-quality card titles; pump list follows the ULB scope (UI-07, UI-11, UI-12, UI-13, UI-20, UI-21) |
| `src/wms/modules/ami/Meters.tsx` | Wrapping columns (UI-09) |
| `src/wms/modules/ami/Billing.tsx`, `mock/msw/handlers/ami.ts` | Bills follow the DMA / Sub-DMA scope (UI-15) |
| `src/wms/modules/acw/Assets.tsx` | Scope DMA is the default for the page's DMA filter (UI-15) |
| `src/wms/modules/acw/Complaints.tsx`, `mock/msw/handlers/acw.ts` | Service requests follow the scope (via the connection's DMA); PM plan tag name (UI-15, UI-08) |
| `mock/seed/ops.ts`, `mock/seed/acw.ts`, `mock/seed/dap.ts`, `mock/db.ts` | Instrument and site names aligned with SCADA (UI-08) |
| `src/wms/shell/Shell.tsx` | Badge legend in the Help popover (UI-32) |
| `docs/ui-review/` | This report and screenshots |

Nothing was committed. The changes are staged for your review, with these proposed commit messages (repo convention):

- `fix: one right-hand panel on the SCADA P&ID; instrument card shows the clicked tag's own data and trend`
- `fix: profile path crosses valves; wide tables keep their last column visible; scope bar filters billing, service requests and assets`
- `fix: consistent instrument IDs and Module 2 times; keyboard close for Module 2 overlays`
- `misc: UI review report and screenshots`
