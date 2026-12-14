# WMS mock v1.3 – plan

BA prompt v1.3 (Cidroy, 13-12-2026). Working plan; updated as batches land. Decisions that override v1.2 or earlier BA decisions get a D-number in `docs/DECISIONS.md` ("BA prompt v1.3, 13-12-2026").

## 1. Current menu mapped to modules (before)

Main menu (38 items, 9 groups) – module per PRD 5.2 proposal module (P1 … P8):

| Group (now) | Item | Screen | P-module |
|---|---|---|---|
| Overview | Dashboard · Executive dashboard EXP | WEB-M8-01 · WEB-M8-09 | P8 (home) |
| Water network | Network overview · Map (GIS) · Hydraulic model · Consumers | M2-034 · WEB-M4-01 · WEB-M4-21 · WEB-M1-35 | P4 · P4 · P4 · **P1** (misplaced) |
| Digital Twin | 13 twin pages (Twin overview … Scenarios) incl. Playback (WEB-M5-15) and Demand forecast (WEB-M5-14) | WEB-DTW-01 … 13 | P5 |
| SCADA | Live SCADA · Trends · Data quality · Water quality · PLC health | M2-089 · M2-100 · M2-102 · M2-104 · M2-086 | P2 |
| Meters and billing | Meters · Billing | WEB-M3-01 · WEB-M3-14 | P1 · P3 (mixed) |
| Operations | Alarms · Complaints · Service requests · Asset registry · Work orders EXP | WEB-M6-01 · WEB-M7-03 · WEB-M7-06 · WEB-M7-01 · WEB-M7-10 | P2 · P7 · P7 · P4 · P4 (mixed) |
| Water balance | Water balance / NRW · MNF analysis · Loss events | WEB-M5-01 · WEB-M5-04 · WEB-M5-05 | P5 |
| Insight | Reports · Exports · Energy EXP | WEB-M8-03 · WEB-M8-05 · WEB-EN-02 | P8 |
| Governance | Approvals | WEB-M1-17 | Platform |

Settings (50 items, 16 groups): General, Project, Access, Notifications, SCADA set-up, Meters and billing, GIS, Hydraulic model, Digital Twin, Energy, Operations, Monitoring and logging, Citizen portal, Data. Duplicated homes: WEB-M4-05 (GIS packages and Hydraulic models), ADD-06 (Simulation defaults and Calibration settings). Audit trail sits in Settings › Monitoring although it is Governance (M1-10).

Screens without a menu item of their own (28, all opened from a parent): site live views M2-092…096 (from SCADA viewer), plant pages M2-097…099, site detail tabs M2-054…057 (from Settings › Sites), DWG wizard M2-070…075 and P&ID builder M2-076…085 (from Settings › Diagrams).

## 2. Target menu (after)

| Group | Items (key → screen) |
|---|---|
| Home | Dashboard (WEB-M8-01) · Executive dashboard EXP (WEB-M8-09) · Inbox (/inbox) |
| 1 · Consumers and meters | Consumers (WEB-M1-35) · Meters (WEB-M3-01) · Meter health (WEB-M3-07) · Installation mapping (WEB-M3-04) · Readings and exceptions (WEB-M3-08) |
| 2 · Water sources and SCADA | SCADA viewer (M2-089) · Sites (new site-card page) · Trends (M2-100) · Water quality (M2-104) · Data quality (M2-102) · PLC health (M2-086) · Alarms (WEB-M6-01) · Alarm rules (WEB-M6-03) |
| 3 · Consumption and billing | Consumption monitoring (WEB-M3-11) · Billing (WEB-M3-14) · Tariffs (WEB-M3-12) |
| 4 · Network, GIS and assets | Network overview (M2-034) · GIS map (WEB-M4-01, 2D / 3D) · Hydraulic model (WEB-M4-21) · Asset registry (WEB-M7-01) · Maintenance plan EXP (WEB-M7-13) · Work orders EXP (WEB-M7-10) |
| 5 · Water balance, NRW and twin | IWA water balance (new) · NRW overview (WEB-M5-01) · MNF analysis · Loss events · the 13 Digital Twin pages (names per D-38) |
| 6 · Mobile apps | Operator app (preview) · Consumer app (preview) |
| 7 · Citizen services | Complaints · Service requests · Citizen portal EXP (preview) |
| 8 · Reports and analytics | Reports · Exports · Energy analytics EXP |
| Governance | Approvals · Audit trail (moved from Settings) |

Settings: Platform groups (General, Project, Access, Notifications, Monitoring and logging, Data) then one group per module (1 Consumers and meters · 2 SCADA set-up · 3 Billing · 4 GIS and hydraulic model · 5 Water balance and twin · 7 Citizen services and maintenance · 8 Reports and energy). WEB-M4-05 and ADD-06 get one item each.

Labels are kept short enough not to wrap at 1440 px (group labels shown with the number, e.g. "4 · Network, GIS and assets"); page title = menu label (UI-21). Full list per screen: `docs/v13/MENU_MAP.md`.

## 3. Screens added, merged, retired

- **Added:** IWA water balance (M5-01/M5-05), Sites (site cards, M2-19 cards view), Audit trail moved to Governance (same screen WEB-M1-20), Settings › GIS › Layers and fields, Settings › Water balance › IWA split, GIS / model upload wizards (on WEB-M4-05), SCADA builder mode on the viewer and site P&ID, DWG import from the viewer.
- **Merged:** GIS packages + Hydraulic models (.inp) → "GIS and model uploads" (WEB-M4-05); Simulation defaults + Calibration settings → "Hydraulic model settings" (ADD-06).
- **Retired:** none deleted; any screen without a home is marked "Retired in v1.3" in the screen index.

## 4. Data derived from the WMS folder

- Circles / ULBs: approval letters (`5. P&IDs of NRW Project/*.pdf`), folders `10.` and `11.` → `docs/v13/data/org-sources.json` (script `scripts/v13/read-org.py`).
- DMAs, sub-DMAs, connections, network counts, fields: GIS layers and boundary files (`9. …`) → `docs/v13/data/gis-inventory.json` (`scripts/v13/read-gis.py`), then browser layers via `scripts/v13/build-gis.py`.
- Hydraulic models: each delivered `.inp` (7 versions) → element counts, version diffs, precomputed EPS results (epanet-js at build time).
- Tags and sites: the two tag-list workbooks + Jhansi I/O list + GIS "SCADA ELEMENTS" → `docs/v13/data/tags.json` → `mock/master.ts`; mapping in `docs/v13/TAG_MAP.md`.
- P&IDs: DWG / approved PDFs → SVG + detected tags (build time, if a converter is available; else the PDFs).
- Build-time tools: a scratch Python venv (pyshp, pyproj, shapely, openpyxl, pypdf); nothing shipped.

## 5. Batch order

A hierarchy and names → B menus → C IWA water balance → D audit trail → E GIS and hydraulics → F SCADA viewer, builder, DWG → G UX pass → H checks and report. After each batch: typecheck, build, smoke, checks-v12 (and checks-v13), screenshots to `docs/v13/screenshots/`, stage.
