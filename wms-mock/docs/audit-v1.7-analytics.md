# Audit: Reports and Analytics (BA prompt "Reports and Analytics v1.7", 18-12-2026)

Scope: every dashboard, report, chart, map layer and analytic table in the mock on 18-12-2026 (commit 8a1265a), checked against the prompt's sections 4 and 9 and PRD v2.4.1 (8.5, 8.8, 8.11, 16.4). Note on names: this repository already has a "v1.7" (Shanky's feedback round of 15-12-2026, `docs/v17/`). The BA prompt's documents therefore go in `docs/v17-analytics/`; this audit keeps the file name the prompt asks for.

## 0. Conflicts with earlier rules and decisions (resolved before coding)

| # | Prompt says | Earlier rule or decision | What is done |
|---|---|---|---|
| C1 | Stage only, never commit | Shanky (14-12, D-104, and 18-12): commit each batch and push to the branch and main | Commits per batch, pushed to `wms-mock-v1.7` and `main` |
| C2 | Consumer data masked for all roles except SA and UA (AR-03) | Shanky 12-12 (OP-39, OP-52): PA has SA rights in its project and sees personal data; others only with the grant | Kept: SA, PA, UA and grant holders see consumer data |
| C3 | One Analytics group replaces scattered dashboard links | D-49 (v1.3): the menu follows the 8 proposal modules; module pages stay in their groups | Analytics group added with one topic page per menu row; module pages stay where they are and are linked from the topic pages |
| C4 | Add ECharts or Recharts if no chart library | ECharts 6 is already in the mock (TagChart, Electrical); small SVG charts in `shr/charts.tsx` | ECharts (SVG renderer) for heatmap, calendar, stacked/100 % bar, waterfall, scatter with trend, box plot; existing SVG line and bar charts kept. No new library |
| C5 | Map export to PDF/PNG with legend, scale bar, north arrow | The map in analytics is the schematic DMA map (SVG from the GIS delivery), not MapLibre | Map panel draws legend, scale bar, north arrow and date in the SVG, so PNG and the page PDF carry them |
| C6 | axe accessibility smoke test | No new libraries without agreement; axe-core is not installed | The existing accessibility smoke (tests-v16 T9: names, contrast, focus) runs on the new pages instead |
| C7 | "v1.6 Appendix D" 13 pumps | The 13 datasheet pumps PMP-01…PMP-13 in `mock/master.ts` | Used for the energy story |
| C8 | Phase badges: M8-03, M8-11, M5-09 Phase 2 | PRD 8.8 agrees (M8-03 control room view, M8-11 AI summary, M5-09 ELL) | Shown as greyed "Ph 2" menu items. ADD-13 wrongly claimed M8-03; corrected to M8-05, M8-07, TP-50 |

## 1. Inventory

State: **I** interactive (React, mock API), **S** static, **M** missing.

| Screen | Route | Requirements claimed | Visual today | State |
|---|---|---|---|---|
| WEB-M8-01 ULB dashboard | /dashboard | M8-02 TP-49 | KPI tiles, DMA NRW choropleth, ranked table, NRW line, alarm list, cards per role | I |
| WEB-M8-09 Executive dashboard | /dashboard/executive | M8-01 W-33 (EXP) | KPI tiles, ULB bubbles, ranked table, NRW line, supply hours lines | I |
| ADD-13 Analytics overview | /reports/analytics | M8-05 TP-50 | 8 sections of tiles, lines and bar lists, page directory, PDF | I |
| WEB-M5-01 NRW overview | /water-balance | M5-01 M5-07 M5-08 | ranked table, NRW by week line | I |
| WEB-M5-02 DMA water balance | /water-balance/web-m5-02 | M5-01 M5-02 M5-05 M5-06 W-24 | IWA boxes, flags | I |
| ADD-09 IWA water balance | /water-balance/iwa | F-01 F-08 | IWA table | I |
| WEB-M5-03 Sub-DMA balance | /water-balance/web-m5-03 | M5-03 | table | I |
| WEB-M5-04 MNF analysis | /water-balance/mnf | M5-04 W-25 | line, table | I |
| WEB-M5-05/06 Loss events | /water-balance/loss-events | TP-17 TP-18 | table, detail | I |
| WEB-M5-07 Supply-demand balance | /water-balance/web-m5-07 | TP-14 | bars | I |
| WEB-M5-13 Leak-likelihood heatmap | /water-balance/web-m5-13 | TP-16 W-26 (EXP) | map | I |
| WEB-M5-09 Emergency response view | /alarms/web-m5-09 | TP-19 | map, list | I |
| WEB-M5-10 Anomaly review | /alarms/web-m5-10 | TP-15 M6-11 | list, chart | I |
| WEB-M5-14 Demand forecast | /water-balance/web-m5-14 | TP-12 (EXP) | line with band | I |
| WEB-M5-15 Time-slider playback | /gis/web-m5-15 | TP-23 (EXP) | map with slider | I |
| WEB-M8-06 Water-quality compliance | /dashboard/web-m8-06 | TP-34 | tiles, chlorine line, table | I |
| M2-104 Water quality (live) | /scada/water-quality | TP-04 | M2 engine page | S |
| M2-102 Data quality | /scada/data-quality | M2-07 M8-04 | M2 engine page | S |
| WEB-EN-02…05 Energy | /energy … | EN-02…EN-09 (EXP) | tiles, bar list, line, pump table, curves | I |
| WEB-M8-12 Billing dashboard | /billing/web-m8-12 | M8-13 W-41 (EXP) | tiles, two bar lists | I |
| WEB-M8-03 Report library | /reports | M8-05 | table, KPIs, bar lists | I |
| WEB-M8-04 Report runs | /reports/web-m8-04 | M8-05 TP-50 | table, KPIs | I |
| WEB-M8-11 Report builder | /reports/web-m8-11 | M8-10 W-34 (EXP) | form | I |
| WEB-M8-05 Export centre | /exports | M8-07 TP-47 | table | I |
| WEB-M8-13…19 Report previews | /print/… | M8-05 TP-11 TP-34 EN-08 | A4 sheets | I |
| Service operations (complaint SLA, MTTR, WO performance) | – | F-44 F-45 M7-08 | – | **M** |
| Supply continuity and pressure compliance, LPCD | – | F-48 F-49 F-07 | – | **M** |
| Pressure and consumption heatmaps | – | TP-37 | – | **M** |
| Control room view, AI summary, ELL | – | M8-03 M8-11 M5-09 (Phase 2) | – | M (placeholder needed) |

## 2. Checks

| Check | Result |
|---|---|
| Data date shown | Dashboards yes (freshness line); module pages mostly in the subtitle; bar lists and charts have no own date (fail on WQ, energy, billing charts) |
| Unit shown | Yes on axes and tiles; bar lists put the unit in the title |
| Formula tooltip (ⓘ) | Only energy (F-36 tip) and the Calculation reference; **fail** on every NRW, supply, quality and service figure |
| Target or limit line | NRW lines and bars yes; chlorine yes; supply hours, pressure, LPCD, SLA **fail** (no figure or no line) |
| Indicative / estimate labelling | DMA map and ranking yes (hatched); daily NRW lines **fail**: no per-day indicative marking; estimates not marked on charts |
| Empty and no-permission states | Viewer NRW tiles replaced (D-122); billing for VW hidden; flags off show text; empty charts on Purnia show "no data" in some cards only |
| Export | CSV on tables; PDF of page since 18-12 (D-160); **fail**: no PNG of charts or maps, no "view as table" on bar lists |
| Responsive | responsive-v16 clean at 1440…390 |

**Wrong visual for the question (section 4.1):**
- Supply hours per day as a 7-point line (dashboard, analytics) – a calendar heatmap shows continuity better.
- Billed vs collected as two separate bar lists – should be bars and a line on one axis.
- Arrears ageing as a bar list without zones – needs a stacked bar by zone and age band.
- Complaints by category as plain bar – fine, but SLA % is missing altogether.
- Executive ULB view uses bubbles – a sorted bar with the target line is easier to compare.
- No scatter anywhere (pressure vs NRW, flow vs specific energy).
- No pie charts or dial gauges found (good).

**Role leaks:** none found. Viewer gets no NRW in UI or API (stripNrw, D-122); consumer data masked without the grant; Export and Download PDF hidden without the export right.

## 3. Requirement coverage gaps (before this prompt)

No visual yet: F-06 (NRW per connection/km), F-07 LPCD, F-09 ILI ("not computed" note), F-12/F-13 net night flow and leakage on charts, F-44 SLA % and MTTR, F-45 MTTD/MTTR, F-48 supply continuity heatmap, F-49 pressure compliance, TP-37 pressure/consumption heatmaps, M8-04 completeness calendar, M8-10 sent-report log, TP-51 map report, M8-03/M8-11/M5-09 Phase 2 placeholders.

## 4. Plan

1. Shared visuals in `src/wms/modules/an/` (KpiTile, ChartPanel with ⋯ menu, ECharts types, MapPanel, InsightStrip, FilterBar kept in the URL, RankList, AnalyticTable).
2. Deterministic analytics data in `mock/analytics.ts` (fixed seed, 13 months daily, 30 days hourly) served by `/admin/wms/analytics/*`, aggregates pre-computed.
3. Analytics group: Overview (ADD-13), Water balance and NRW, Supply and service levels, Network maps, Water quality, Energy, Billing, Service operations, Data quality, Forecast and anomalies (ADD-14…ADD-22); Reports group: library, runs, builder and scheduler, exports. Phase 2 placeholders greyed.
4. Report library with the 10 templates of section 7.1, scheduler log, PDF portrait/landscape with scope logo and "Data to" on each page.
5. Formula unit tests against PRD 16.4 worked examples, analytics checks, screenshots at 1366/1024/390.
