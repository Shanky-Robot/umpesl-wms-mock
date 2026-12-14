# Prompt for Claude Code: WMS mock v1.3 – menus by module, IWA water balance, SCADA viewer, real network data, audit trail, GIS and hydraulics in 2D and 3D

Prepared 13-12-2026 by Cidroy (BA, Sankarshan B). Paste everything below the line into Claude Code, opened at the repository root `umpesl-wms-mock-main/`. The mock is in `wms-mock/`.

Claude Code must be able to read these folders:

- `~/Documents/UMPESL/WMS` (the "WMS folder")
- `~/Downloads/Voltas-main`

---

You are improving the UMPESL AMRUT 2.0 Water Management System (WMS) Phase 1 clickable mock (`wms-mock/`, Vite + React 18 + TypeScript, mock API with MSW, dev server http://localhost:5199/). It is the reference for the client and the UI/UX designer. Every screen must look and behave like the real product, using mock data built from the real project files. Nothing is sent to a real system.

Go as deep as the sources allow. Where a source is missing, unclear or contradicts another, do not guess: write it down (section 11).

## 0. Read first, and the rules

### 0.1 Current state

Read these before changing anything:

1. `wms-mock/docs/AI_REVIEW_BRIEF.md`: how the mock is built, the rules it follows, the three rendering paths, the open items.
2. `wms-mock/docs/DECISIONS.md` (D-01 … D-48), `docs/OPEN_POINTS.md`, `docs/ui-review/UI_REVIEW.md` and `docs/ui-review/UI_REVIEW_DECISIONS_PROMPT.md` (BA decisions already taken: renames, FIT 332, the PMP-nn pump IDs, the master register, scope).
3. Root `CLAUDE.md` (repository rules).

Then start the dev server, sign in as `sa@demo.umpesl.in` (demo password and two-factor code on the sign-in page), and walk the current menus at http://localhost:5199/.

### 0.2 Sources of truth, in this order

| # | Source | Where |
|---|---|---|
| 1 | PRD v2.4.1: scope, modules (5.2 proposal modules; Section 8 requirement modules M1–M8, CA, EN, TP), phases, formulas F-01 … F-50, wireframes W-01 … W-55 | `wms-mock/inputs/PRD.txt` (also `WMS/01. UMPESL Data/10. PRD & SRS/`) |
| 2 | SRS v1.3: API shapes, messages, access matrix | `wms-mock/inputs/SRS.txt` |
| 3 | DB Baseline 1.3 | `wms-mock/inputs/db_baseline_1.3/` |
| 4 | **Real project data** | the WMS folder (section 0.3) |
| 5 | UI Screens v1.2 | `wms-mock/inputs/UI_Screens_v1.2.html` |
| 6 | Module 2 references | `UMPESL_WMS_M2_SCADA_Prototype.html` (drag-and-drop builder, image library, flows) and `UMPESL_WMS_M2_DWG_to_SCADA_Import_Mockup.html` (DWG import wizard), both already ported into `src/wms/spec/generated/` (see `scripts/extract-v12.mjs`, `scripts/port-m2-engine.mjs`). If the latest copies are not in `wms-mock/inputs/`, ask the user to put them there. |
| 7 | Voltas-main: proof of concept for GIS, hydraulics, 3D, SCADA viewer, mimic builder, GIS import | `~/Downloads/Voltas-main/frontend/src/` (components `MapWorkspace.js`, `Network3D.js`, `Basic3D.js`, `SiteTwin3D.js`, `ScadaViewer.js`, `MimicBuilder.js`, `PidSymbols.js`, `ModelLibrary.js`, `VersionCompare.js`, `GisImport.js`; lib `gisdecode.js`, `epanet.js`, `trace.js`, `terrain.js`, `pid.js`, `mimicbuild.js`, `xlsx.js`). MIT licence. Use it for look and behaviour, not as a source of requirements. |
| 8 | The current mock | |

### 0.3 Real project data to use (WMS folder, `01. UMPESL Data/`)

| Folder | Contents | Use |
|---|---|---|
| `9. Hydraulic Model from Source to Consumer/<ULB>/` | Per pilot ULB:<br>- GIS layers (shapefiles .shp/.dbf/.prj and GeoJSON, CRS **EPSG:32644, WGS 84 / UTM 44N**);<br>- EPANET models (.inp), Etawah also .rpt outputs.<br>Lakhimpur and Farrukhabad come in two versions: "APPROVED WITH 10% LENGTH" and "WITHOUT 10% LENGTH"; Etawah "Output with 10 %" / "Without 10%". | Networks, attributes, model versions (section 7) |
| `9. …/Boundary Data ZONE, DMA, SUB DMA/` | Zone, DMA and sub-DMA polygons for Bareilly, Lakhimpur, Farrukhabad | Hierarchy names and boundaries (section 3) |
| `5. P&IDs of NRW Project/` | **DWG files** (Jhansi WTP sheets 1–7 + legend, Bareilly, Lakhimpur, Etawah, Farrukhabad), approved P&ID PDFs per circle (Jhansi, Kanpur, Bareilly, Lucknow), `InputOutput List Jhansi.xlsx` | SCADA viewer, DWG import, site list (section 5) |
| `8. Tag List and API Document and MQTT Document/` | `Jhansi Tag List InputOutput List.xlsx`, `Farrukhabad_ETAWAH_Bareilly_Lakhimpur_Tag List.xlsx`, API guide | Tag master register (section 3.4) |
| `3. Data & Parameter Request Checklist/2. Tag Sheet.xlsx` | Project tag sheet (electrical tags) | Already used; keep |
| `10. Electrical Data NRW (Pumps)/` | Pump summary and per-ULB datasheets | Already used; ULB list cross-check |
| `11. Civil Structures Details NRW Project/` | One folder per ULB | ULB list cross-check |
| `12. Water Meter Data Format/` | Meter install format | Already used |

Also in the WMS folder:

- `02. WMS Modules/1. … 8. …`: the client's module folders (PRD 5.2 names);
- `UMPESL_WMS_v1.7_JIRA_Backlog.csv` and `UMPESL_WMS_PRD_v1.7_UIUX_Wireframes_Presentation.html`: older; context only, PRD v2.4.1 wins.

### 0.4 Rules (unchanged from the brief)

- **Mock only.** No real backend, devices, SMS or personal data.
- **Network data:** network geometry and engineering attributes from the files above may go into the mock.
- **Consumer points:** from the consumer layers keep only ID, DMA, sub-DMA, base flow and the linked pipe (`AL`); never import names, addresses or phone numbers.
- **Read-only (SEC-01):** no pump or valve commands anywhere.
- **Received values are never edited (SEC-19).**
- **Viewer:** never sees NRW, leak or loss data.
- **Data time:** every value shows its data time in IST.
- **Masking:** personal data is masked for roles without the grant.
- **Maker-checker:** for governed changes (202 → approval).
- **Phase badges:** MVP / EXP / Phase 2 ("Not in Phase 1") / Proposed. Anything not in PRD v2.4.1 is **Proposed** and recorded in DECISIONS (for example the DWG import, D-C7).
- **Open source only.**
  - Runtime: what is already installed (MapLibre GL, ECharts, @xyflow/react, Turf, @medusajs/ui).
  - `three` (MIT, used by Voltas-main) may be added **only** if MapLibre's own 3D (pitch, `fill-extrusion`, terrain) cannot do a view in section 7. Record it in `docs/LICENSES.md`.
  - Build-time tools may be anything open source (GDAL/ogr2ogr, LibreDWG, proj4, epanet-js, pdftocairo). Their output is committed, and the tools are **not** shipped.
  - No proprietary SDKs, API keys or online tiles.
- **Generated code:** never hand-edit `src/wms/spec/generated/*`. Change `scripts/port-m2-engine.mjs` or `scripts/extract-v12.mjs` and re-run them.
- **Demo data:** bump `SEED_VERSION` in `mock/db.ts` whenever seeds change.
- **Git (CLAUDE.md):**
  - Stage only, never commit.
  - At the end, propose commit messages with the repo prefixes (`feat:`, `cr:`, `fix:`, `misc:`).
  - One logical change per commit message.
- **Precedence of this prompt:** where it overrides an earlier BA decision or a v1.2 name, add a D-number in `docs/DECISIONS.md` ("BA prompt v1.3, 13-12-2026") and a line in the screen's Notes panel.

### 0.5 How to work

1. **Plan first.** Write `wms-mock/docs/v13/PLAN.md` containing:
   - the current menu, mapped to modules;
   - the target menu;
   - every screen moved, added, merged or retired;
   - the data you will derive from the WMS folder;
   - the batch order.

   Print a short summary, then carry on: the user may not be there to answer.
2. **Build in batches, in this order:**

   | Batch | Section |
   |---|---|
   | A | Hierarchy and names (3) |
   | B | Menus by module (2) |
   | C | IWA water balance (4) |
   | D | Audit trail (6) |
   | E | GIS and hydraulics (7) |
   | F | SCADA viewer, drag-and-drop and DWG (5) |
   | G | UX pass (8) |
   | H | Checks and report (9, 10) |

3. **After each batch:**
   - run `pnpm typecheck`, `pnpm build`, `pnpm smoke` and `node tests/scripts/checks-v12.cjs`;
   - fix what breaks;
   - stage the files.
4. **Take screenshots** at 1440×900 (and 390 px for anything responsive) into `wms-mock/docs/v13/screenshots/<batch>-<route>.jpg`.

## 1. What "done" looks like (summary)

- The menu follows the PRD modules, with no duplicate or orphan screens, and every screen reachable in at most 3 clicks.
- Circle, ULB, DMA and sub-DMA names and counts come from the real project files, and are the same on every page.
- A full IWA water balance (the standard 5-column box layout) exists per DMA, sub-DMA, ULB and project.
- The SCADA viewer goes ULB → site cards → site P&ID → instrument card smoothly. Users with the right role can rearrange the P&ID by drag-and-drop and import a P&ID from DWG.
- Every page with important changes shows who changed what and when, and the audit trail can be filtered down to any record.
- GIS and hydraulics show the real networks of the 5 pilot ULBs:
  - in 2D and 3D;
  - with every layer's attributes and fields;
  - with uploads of new GIS packages and hydraulic models that go through validation, field mapping, version compare and approval.

## 2. Navigation by module (rearrange, add, remove)

The client thinks in the **8 proposal modules of PRD 5.2**; the WMS folder `02. WMS Modules/` uses the same names. PRD 5.2 maps each proposal module to the Section 8 requirement modules:

| Proposal module (PRD 5.2) | Carried by (PRD) |
|---|---|
| 1. User Management, Consumer Registry & Smart Meter Integration | 8.1 M1, 8.3 M3, 7, TP-01 … TP-03 |
| 2. Water Source Management & SCADA/Sensor Integration | 8.2 M2, 8.6 M6, TP-04 |
| 3. Water Consumption Monitoring & Billing | 8.3 M3, 8.8 M8, TP-05 … TP-07 |
| 4. Distribution Network: GIS, Asset & Maintenance | 8.4 M4, 8.7 M7, TP-08 … TP-10 |
| 5. Forecasting, AI/IoT, Digital Twin & NRW | 8.5 M5, 8.6 M6, 8.9 |
| 6. Mobile Application (operator and consumer) | M8-08, M8-09, 8.7, TP-24 … TP-28 |
| 7. Citizen Portal & Operator Web Console | 8.1, 8.8, 8.9 |
| 8. Reporting, Analytics & Regulatory Compliance | 8.8 M8, 8.9 (and 8.11 Energy analytics) |

### 2.1 Target main menu (starting point: verify every placement against the PRD 5.2 tables)

| Group (shown label) | Items (in order) |
|---|---|
| **Home** | Dashboard (ULB) · Executive dashboard EXP · Inbox |
| **1 · Consumers and meters** | Consumers · Meters · Meter health (gateways, late data) · Installation mapping · Meter readings and exceptions |
| **2 · Water sources and SCADA** | SCADA viewer (ULB → sites → P&ID) · Sites · Trends · Water quality · Data quality · PLC health · Alarms · Alarm rules (link to Settings) |
| **3 · Consumption and billing** | Consumption monitoring · Billing (bills, cycles) · Tariffs (link to Settings) |
| **4 · Network: GIS, assets and maintenance** | Network overview · GIS map (2D / 3D) · Hydraulic model · Asset registry · Maintenance plan · Work orders EXP |
| **5 · Water balance, NRW and Digital Twin** | IWA water balance · NRW overview · MNF analysis · Loss events · then the Digital Twin pages, as renamed in the decisions prompt: Twin overview, Network state, Pressure profile, Playback, Model health, Demand forecast, Supply and demand, Tank outlook, Anomalies and bursts, Maintenance signals, Pump operating points, Water quality map, Scenarios (Phase 2) |
| **6 · Mobile apps** | Operator app (preview) · Consumer app (preview) |
| **7 · Citizen services** | Complaints · Service requests · Citizen portal (preview, EXP) |
| **8 · Reports and analytics** | Reports · Exports · Energy analytics EXP |
| **Governance** | Approvals · Audit trail |

Rules for the menu:

- Group the **Settings** menu the same way (one group per module, plus Platform: project, users and roles, access, notifications, data, monitoring and logging).
- Every screen ID in `mock/screens.json` and `screens-added.json` must have exactly one menu home or a parent page that opens it. Produce `docs/v13/MENU_MAP.md`: screen ID → module → menu place (or parent) → reason.
  - **Remove** duplicates, and items that only repeat another page.
  - **Merge** pages that show the same data under two names.
  - **Add** pages the PRD requires that have no screen yet.
  - Never delete a screen file: retired screens stay reachable from the screen index with a "Retired in v1.3" note.
- Keep module codes on items (UAM, STLM, AMI, GIS, HYD, DTW, WBN, ALN, ACW, DAP, ENA, CFG) and the phase badges.
- **Wording:** sentence case everywhere. Labels short enough not to wrap at 1440 px (UI-31). Page title = menu label (resolve UI-21).
- **Shell:**
  - The sidebar remembers which group is open.
  - Long groups scroll inside the sidebar.
  - The active item is always visible.
  - Breadcrumbs show Module › Page › Record.
  - ⌘K search finds every menu item by old and new names.
- Update the menu data in one place (`src/wms/spec/registry.ts` and its overrides), so the sidebar, Roles matrix, search, screen index, Coverage page and M2 engine agree.

## 3. Correct Circle, ULB, DMA and sub-DMA names (and everything that depends on them)

The seed (`mock/seed/org.ts`) has invented names and counts:

- circles Bundelkhand, Rohilkhand, Awadh, Doab;
- Jhansi with 15 DMAs named after localities ("DMA-03 Sipri Bazar" …);
- 6–8 DMAs for the other ULBs;
- expansion ULBs such as Mahoba, Orai, Mainpuri, Kannauj.

Replace them with what the project files say.

### 3.1 Circles and ULBs

- **4 circles** (the approved P&IDs are issued per circle): **Jhansi, Kanpur, Bareilly, Lucknow**.
- **17 ULBs** (PRD §1). Read the ULB list per circle from the approval letters in `5. P&IDs of NRW Project/*.pdf` (`pdftotext`), cross-checked with the ULB folders in `10. Electrical Data NRW (Pumps)/ULB Wise` and `11. Civil Structures Details NRW Project/`.
- **Likely grouping, to be confirmed from the letters:**
  - Jhansi circle: Jhansi, Lalitpur, Banda, Jalaun.
  - Kanpur circle: Kanpur, Farrukhabad, Etawah, Unnao.
  - Bareilly circle: Bareilly, Pilibhit, Shahjahanpur, Badaun.
  - Lucknow circle: Lucknow, Lakhimpur, Sitapur, Hardoi, Raebareli.
- Use the names as written in the official documents (for example "Raebareli" vs "Rae Bareli", "Badaun" vs "Budaun"). Record the source of each name.
- Pilot ULBs (MVP): Jhansi, Lakhimpur, Bareilly, Farrukhabad, Etawah. The other 12 are Phase 1 Expansion (onboarding status as today).
- The Purnia demo project (zones only) stays as the second-project example.

### 3.2 DMAs and sub-DMAs of the 5 pilot ULBs (from the GIS and boundary files)

Use the codes as delivered. The sources give **no locality names**, so show `DMA-01`, `Sub-DMA 1A` and so on, with no invented names. Keep a "display name" field in the seed that a Project Admin can fill in (M1-18 labels).

| ULB | DMAs | Sub-DMAs | Inlet / sub-inlet meters in the GIS | Other key elements |
|---|---|---|---|---|
| Jhansi | DMA-01, DMA-02, DMA-03 | 1A, 1B, 2A, 2B, 3A, 3B, 3C (`Jhansi_SUBDMA`, pipe field `SUB-DMA`) | PRD M5-03: sub-DMAs 2A, 2B, 3A, 3B, 3C metered at their inlets → 1A, 1B "not measurable" | Babina WTP-1, CWR, OHT; 5 FCV, 7 TCV, 3 PRV, 6 SCV, 25 isolation valves; 546 junctions, 689 pipes (all DI); 2,957 connections (DMA-02 984, DMA-03 1,214, **759 without a DMA**) |
| Bareilly | DMA-01, DMA-02 (one zone) | 1A, 1B, 1C, 2A, 2B | FCV-1 & FM-1, FCV-2 & FM-2 (DMA inlets); TCV-1 & FM-1A … TCV-5 & FM-2A (sub-DMA inlets) | Bareilly OHT; TW-1, TW-2; pumps PMP-1, PMP-8; 476 pipes, 370 junctions, 25 ISO valves, 2,981 consumers; 18 SCADA elements (BAAZP, BICPP, BIEMF, BIPT …) |
| Lakhimpur | DMA-01, DMA-02 | 1A, 1B, 1C, 1D, 2A, 2B, 2C | FCV-1, FCV-2, FCV-17, FCV-18; TCV & FM per sub-DMA in the GIS – **but PRD M5-03 says Lakhimpur sub-DMAs are unmetered** (conflict) | Lakhimpur OHT; TW-1, TW-2; PMP-1, PMP-2; 357 pipes, 280 junctions, 23 SV, 2,371 consumers; 42 SCADA elements |
| Farrukhabad | GIS: **DMA-01 only**, with sub-DMAs 1A–1D; boundary folder: **DMA-1 … DMA-4** (conflict; the boundary file "DMA BOUNDARY" holds sub-DMA layers) | 1A, 1B, 1C, 1D | FCV-1, 12, 13, 14; TCV-1 … 4 | Farrukhabad OHT; E-TW-1, E-TW-2, P-TW-3; PMP-1 … 3; 475 pipes, 396 junctions, 12 ISO, 2,033 consumers; 12 SCADA elements |
| Etawah | DMA-01 … DMA-04 | none ("NO SUB DMA") | 4 FCV | OHT (2,250 kL, 20 m); TW-1 … 3; 4 pumps; 336 pipes (DI-K7 / DI-K9), 260 junctions, 14 ISO, 1,159 consumers |

Verify every number by reading the files with a script (`scripts/v13/read-gis.mjs` or a Python helper). Do not copy this table blindly.

### 3.3 Re-seed

- Rebuild the org tree, consumers, meters, bills, complaints, alarms, work orders, dashboards, KPIs, water balance, twin and reports so that counts and IDs match section 3.2. For example, consumers per DMA and sub-DMA come from the consumer layers; meter counts are no larger than connections.
- Keep the demo story (the burst on 08-12-2026 02:40 IST in Jhansi DMA-03, the Bareilly forecast readiness and so on), moved onto the real DMAs.
- Re-key the Digital Twin data (`scripts/make-twin-data.mjs`, `src/wms/modules/dtw/data/twin.json`) to the real Jhansi model `Jhansi_SourceToEnd.inp`, now covering **all three** Jhansi DMAs (closes OP-25).
- Replace every leftover old name: grep for the old circle and locality names, "DMA-15", "Sub-DMA 03C Market" and so on. The scope picker, Network overview tree, breadcrumbs, filters, reports, exports and notifications all read the same seed.

### 3.4 Tags from the real tag lists

- Load the master register (`mock/master.ts`) from the two tag-list workbooks and the GIS "SCADA ELEMENTS" layers (`ELMTYPE`, `LABEL`; e.g. BIEMF-01A = Bareilly inlet electromagnetic flow meter, sub-DMA 1A). Use the existing tag-list importer (the "Upload tag sheet" flow and the "Apply sample tag list v2" demo control).
- Keep the earlier BA decisions as defaults where the lists are silent: DMA-03 inlet = FIT 332; pumps = PMP-nn. Show the mapping from demo tags to real tags in `docs/v13/TAG_MAP.md`.
- Sites per ULB (tubewells, OHT, CWR, WTP, DMA inlet and sub-DMA inlet chambers) come from the tag lists, I/O lists and approved P&IDs, not invented ones.

## 4. IWA water balance (missing: build it)

PRD M5-01 … M5-05, F-01 … F-08, F-13 and the PRD text at "16.3 W-… DMA balance": "The daily balance for a DMA is shown in the **IWA box layout** from system input volume to non-revenue water, with flags when estimates are included, when completeness is below the configured share (indicative) and when meters are still awaiting reading data."

Build a new page, **"IWA water balance"** (module 5, M5-01 / M5-05), plus a compact version of the same component on the DMA water balance screen and in the Leakage and NRW audit report (M8, "IWA method").

### 4.1 Layout: the standard IWA table, five columns, left to right

| System input volume | Authorised consumption / Water losses | Billed / Unbilled authorised; Apparent / Real losses | Components | Revenue water / NRW |
|---|---|---|---|---|
| SIV (produced or purchased) | Authorised consumption | Billed authorised consumption | Billed metered consumption · Billed unmetered consumption | **Revenue water** |
| | | Unbilled authorised consumption | Unbilled metered consumption · Unbilled unmetered consumption | **Non-revenue water (NRW)** |
| | Water losses | Apparent losses | Unauthorised consumption · Customer meter inaccuracies and data-handling errors | NRW |
| | | Real losses | Leakage on transmission and distribution mains · Leakage and overflows at storage tanks · Leakage on service connections up to the meter | NRW |

**Drawing:**

- Each box shows the volume (m³/day, or ML/day at ULB and project level), the % of SIV, and a data-quality chip.
- Colours follow the IWA convention: authorised and billed green, unbilled yellow, losses and NRW red. Text must still pass WCAG AA, and status is never shown by colour alone (TP-33).
- Build it with the existing components (CSS grid or SVG), with no image.

**Values:** compute every box with the PRD formulas.

- SIV (F-01, inlet totaliser difference).
- BAC = metered consumption of registered consumers (Phase 1 bills, M3-15).
- UAC (settings value).
- NRW = SIV − BAC.
- AL and RL split by F-08 (u_MU = 2% of metered consumption, u_UC = 0.25% of SIV; Settings › Water balance › IWA split).
- The ILI / UARL panel only where the IWA formula is valid ("outside IWA formula range" otherwise).

**Boxes the PRD does not split in Phase 1** (billed unmetered, unbilled metered vs unmetered, the three real-loss components):

- show a hatched, greyed box: "Not split in Phase 1 – included in <parent>";
- with a tooltip naming the PRD rule;
- never an invented number.

**Labels and flags:**

- "Estimate – Phase 1 assumptions (u_MU, u_UC)" on AL and RL;
- "Indicative" when completeness < 90% (F-04, M5-02);
- "Awaiting meter data";
- "Not measurable" for sub-DMAs without an inlet meter (M5-03, section 3.2);
- the cross-check against night-flow leakage (F-13, > 25% difference flagged).

### 4.2 Interaction

- Scope follows the scope bar (project → circle → ULB → DMA → sub-DMA); pick the day, or 7 days / 30 days / month (sum of daily balances).
- Clicking a box opens a side panel with:
  - the formula (F-number, worked with today's numbers);
  - the data used (inlet totaliser readings, meter reads with completeness, settings values with a link to Settings);
  - the calculation version (M5-01 keeps versions when late data arrives);
  - a link to the records behind it (meters, bills, loss events).
- **Views:** the box diagram; a stacked bar over time (M5-05); a table per DMA with SIV, BAC, UAC, AL, RL, NRW %, completeness and ILI.
- **Export:** CSV and Excel export, and a print / PDF view (A4 landscape).
- **Access:** the Viewer role does not see this page at all (no NRW); the menu item is hidden and a direct URL returns 403.
- **Demo data:** worked example F-01 / F-08 on one Jhansi DMA (SIV 1,046.0 m³, BAC 781.20 m³, UAC 4.00 m³ → AL 18.24 m³, RL 242.56 m³), so the numbers can be checked by hand.

## 5. SCADA viewer: navigation, drag-and-drop, DWG import

The SCADA pages are rendered by the ported Module 2 engine (`M2Screen.tsx` + `scripts/port-m2-engine.mjs`). Changes to engine pages go through the port script.

### 5.1 Navigation from cards to sites (improve)

- **ULB SCADA viewer (M2-19).**
  - The whole-ULB schematic (source → WTP / tubewells → CWR → OHT → DMA inlets → sub-DMA inlets) is built from the real sites of section 3.4.
  - It has zoom, pan, fit and a mini-map.
  - Each site is a node with its live status and 2–3 key values.
- **Site cards.** A grid with:
  - search (site name or tag);
  - filters (site type, status: alarm / stale / no data / OK, DMA);
  - sort (alarms first, as today);
  - a toggle between schematic and cards; the choice is remembered.
- **Site page.** Click a card or node, or press Enter on it, to open the site.
  - The P&ID shows live values and the instrument card (one panel at a time, as fixed in UI-01).
  - Breadcrumb: Circle › ULB › Site; site switcher (previous / next site, dropdown).
  - "Back to ULB viewer" returns to the same zoom and position.
  - Deep links (`/scada/sites/:id`) work.
  - "Open on GIS map" centres the map on the site; "Open trends" uses the site's tags.
- **Plants (Jhansi WTP, M2-20):** overview → area tabs taken from the real WTP sheets (Sheet-1 … Sheet-7 of the Jhansi WTP DWG/PDF, with their real area names) → pages of at most 150 values.
- **Keyboard:**
  - arrow keys move between cards;
  - Enter opens a card;
  - Escape closes panels;
  - focus is visible.

### 5.2 Drag-and-drop on the SCADA viewer (from the M2 prototype's builder)

- **Who and where:**
  - An **"Edit layout"** button on the ULB viewer and on each site P&ID, for roles with the P&ID builder permission (Design Engineer, Super Admin; check the SRS access matrix; Project Admin has no builder rights).
  - The button switches the same view into the builder. It does not navigate to Settings.
- **Builder** (as in `UMPESL_WMS_M2_SCADA_Prototype.html`):
  - the image library palette (instrument, water quality, equipment, valve, electrical, structure, panel, custom), dragged onto the canvas;
  - Select and Connect tools; pipe types (clear water, raw water, air, chemical, sludge) with their line styles;
  - snap to grid; delete; zoom;
  - bind tags (this site's tags only) with the live value beside the symbol;
  - "Add custom element" (PNG/SVG ≤ 1 MB, scripts stripped, CA-16);
  - "Save selection as component";
  - "Check" (unbound symbols, broken connectors);
  - "Preview live";
  - Save draft → Publish through maker-checker, with a version history and diff (what moved, was added or was rebound).
- **On the ULB viewer, drag-and-drop arranges the site nodes and their links;** the layout is saved per ULB.
- **Read-only stays read-only:** DO/AO signals can be registered but are never written (SEC-01), and no symbol gets a control action.
- **Undo / redo** (Ctrl+Z / Ctrl+Y), and a warning before leaving with unsaved changes.

### 5.3 DWG upload on the SCADA viewer (Proposed, D-C7)

- **Entry points:** "Import from DWG" on the ULB viewer, on a site P&ID ("Replace from DWG") and in Settings › SCADA set-up › Diagrams. All three open the wizard from `UMPESL_WMS_M2_DWG_to_SCADA_Import_Mockup.html`:
  1. Upload P&ID drawing.
  2. Sheets found in the file.
  3. Symbols and tags detected on a sheet.
  4. Match with the instrument and I/O list.
  5. Draft SCADA P&ID.
  6. Check and publish (maker-checker).
- **Make it real for the demo with the actual drawings:**
  - At **build time**, convert the DWG files in `5. P&IDs of NRW Project/DWG File for P&ID/` to SVG with open-source tools, for example LibreDWG `dwg2dxf` and then a DXF → SVG step; keep layers and text.
  - If a DWG version cannot be read, fall back to the approved P&ID PDFs (`pdftocairo -svg`).
  - Commit the SVGs (simplified, < 1 MB each) and a JSON of the detected text tags per sheet: text that matches the tag patterns in the tag lists, for example PIT, FIT, LIT, HLT, NTU, RCA and EMF labels.
  - In the browser, "uploading" one of these files runs the wizard on the precomputed results. Any other file shows "Mock: only the bundled sample drawings can be read" and a sample picker.
  - Matching step: show matched, unmatched and ambiguous tags against the master register (section 3.4), with manual matching.
- **Badge and safety:** mark the whole flow **Proposed** (not in PRD v2.4.1), and note that the real DWG parser is a build decision. Nothing is uploaded anywhere.

## 6. Audit trail on every page that changes something (M1-10, SEC-12)

The PRD requires a tamper-evident audit trail of every action, kept 5 years, downloadable.

### 6.1 One audit log in the mock

- Record every mock API mutation (POST, PUT, PATCH, DELETE) in the MSW layer, like cortex-base's global `auditMiddleware`, with:
  - time (IST);
  - user and role, acting-as (SUP grants), IP placeholder;
  - action, resource type and ID, scope path;
  - before → after diff (field-level);
  - maker and checker for governed changes;
  - request ID, result (status);
  - reason or comment where the form asks for one.
- Sensitive values are never logged (passwords, tokens; reuse the sanitizer idea of `src/lib/audit-sanitizer.ts`). Personal data in diffs is masked for roles without the grant.
- Also log: sign-in / sign-out / failed sign-in, unmasking personal data (it already writes an entry; keep it), exports and downloads, report shares, role and scope changes, feature-flag changes, imports (tags, GIS, model, DWG, meters), approvals and rejections.
- **Seed history:** 30 days of realistic changes by different demo users, consistent with the seed:
  - PA changed a tariff;
  - DE published P&ID v3;
  - UA edited a threshold;
  - CR acknowledged alarms;
  - SUP viewed data under a ticket;
  - SA changed a feature flag;
  - a maker-checker request rejected with a reason.
- **Tamper evidence:** each entry carries a hash of the previous one; the audit page shows "Chain verified".

### 6.2 On every page and record

- A **"History"** (activity) control in the page header of every page that has editable data or settings. It opens a side panel with:
  - the last changes to this page or record;
  - user, role, time;
  - what changed (before → after);
  - maker / checker;
  - a link "Open in audit trail" with the filter set to this resource.
- Record drawers (consumer, meter, asset, work order, alarm, complaint, tag, site, P&ID, GIS feature, model version, bill) get a **History** tab.
- Settings pages show "Last changed by … on …" under each governed value.

### 6.3 Governance › Audit trail page

- **Filters:** user, role, module, resource, action, date range, scope, "governed only".
- **Table:** row → diff view, with a timeline view for one record.
- **Export:** CSV / Excel with the 5-year retention note (AV-08).
- **Access:** follow the SRS (who may see the audit trail). The Viewer sees none; a ULB Admin sees their ULB only.

## 7. GIS and hydraulics: real networks, 2D and 3D, uploads, attributes

Use the real files of the 5 pilot ULBs (section 0.3) and Voltas-main for look and behaviour.

### 7.1 Data pipeline (build time)

- **Script `scripts/v13/build-gis.mjs`** (Node; GDAL / ogr2ogr or proj4 + a .dbf reader; dev-only tools):
  - reads each ULB's shapefiles / GeoJSON;
  - reprojects EPSG:32644 → EPSG:4326;
  - simplifies geometry for the browser (keep topology);
  - writes `src/wms/modules/ghm/data/<ulb>.<layer>.json`, lazy-loaded.
  - Keep **all engineering attributes**; drop personal fields (consumers: ID, DMA, sub-DMA, base flow, linked pipe `AL` only).
- **Field dictionary `src/wms/modules/ghm/fields.ts`:** for each source field:
  - the WMS field name and friendly label;
  - unit;
  - type;
  - whether it is a model result or an asset attribute;
  - the source spelling(s).

  Examples:
  - `D` → Diameter (mm);
  - `C` → Hazen-Williams C;
  - `HG`/`HGL` → Hydraulic grade (m);
  - `ELEV` → Ground elevation (m);
  - `INITQSTTNG` → Initial flow setting (FCV);
  - `OPERABLE?` → Operable;
  - `DMA_NO` / `DMA` → DMA;
  - `SUB_DMA_NO` / `SUB-DMA` / `SUB_DMA` → Sub-DMA;
  - `MLC` → Minor loss coefficient;
  - `PUMP_DEF` → Pump definition;
  - `ELMTYPE` → SCADA element type;
  - `AL` → Linked pipe.

  Different ULBs spell the same field differently; the dictionary unifies them.
- **Data-quality findings** shown in the validation report (WEB-M4-06 gates) and in `docs/v13/GIS_DATA_FINDINGS.md`:
  - Jhansi `Pipe.SUB_DMA` holds road types ("Interlocak Road", "Kachha Road") while `SUB-DMA` holds the sub-DMA.
  - 759 Jhansi connections have no DMA.
  - File names spell "BAREIILY".
  - Farrukhabad's "DMA BOUNDARY" file holds sub-DMA layers, and its DMA count disagrees (section 3.2).
  - Lakhimpur sub-DMA meters exist in the GIS while the PRD says unmetered.
  - Etawah has 25 pipes with no DMA.
  - Boundary polygons are CAD hatches without names.

  These are real findings: show them as the warnings a GIS upload would raise.
- **Models:** for each ULB, one hydraulic model version per delivered `.inp`:
  - Jhansi `Jhansi_SourceToEnd.inp`;
  - Bareilly `BAREILLY.inp`;
  - Lakhimpur `LAKHIMPUR.inp` × 2 ("with 10% length" / "without 10% length");
  - Farrukhabad × 2;
  - Etawah × 2 with the delivered `.rpt`.

  Run each once at build time with epanet-js (EPS where the file has patterns) and commit the results JSON. Show the two "10% length" variants as **two versions of the same model** for version compare (M4-15), with the meaning of "10% length" recorded as an open question.

### 7.2 GIS map, 2D (M4-01 … M4-09, M4-14, M4-16, M4-19 … M4-25, M4-30, M4-32 … M4-36)

- **One map workspace,** the same component on the GIS map, Network state and Hydraulic results (no duplicates).
- **Layer tree grouped by type:**
  - Boundaries: zone, DMA, sub-DMA;
  - Pipes: by diameter / material / DMA, with the M4-33 diameter styling;
  - Junctions;
  - Valves: FCV, TCV, PRV, isolation / SV, SCV, each with its symbol;
  - Tanks: OHT, CWR;
  - Sources: WTP, tubewells;
  - Pumps;
  - Consumers (clustered);
  - SCADA elements (live values where tagged);
  - Treatment plants.

  Each layer has visibility, opacity, label on/off, legend and feature count; layer dependency rules (M4-34).
- **Basemap:** offline style (as today) plus "no basemap". Approved vs actual layer (M4-25) as a toggle.
- **Feature inspector (click):**
  - every attribute from the field dictionary, with units;
  - linked records (asset card, consumers on this pipe M4-19, SCADA tag with live value and trend, alarms, work orders);
  - History tab (section 6);
  - copy coordinates;
  - "Show in 3D".
- **Attribute table per layer:** sortable, filterable, column chooser, export; bulk point updates through maker-checker (M4-22); asset ID protected (M4-21).
- **Tools:**
  - measure;
  - select by polygon;
  - source-to-end trace (M4-14);
  - valve isolation trace with affected consumers (M4-32);
  - filter by DMA and pressure (M4-33);
  - print / export map (M4-23);
  - DMA KPI badges (M5-01).
- **What-if valve switching** (as in Voltas-main) is **Phase 2** (M4-13): show the button greyed with "Not in Phase 1".

### 7.3 3D view (M4-29: 3D view in Phase 1, 3D simulation Phase 2)

- **Built-in:** a "2D / 3D" switch on the GIS map and Hydraulic results, using MapLibre pitch / bearing.
- **What is drawn in 3D:**
  - pipes drawn at depth below ground (from junction `ELEV` minus a cover depth setting; label it "assumed cover" where depth is not in the data);
  - tanks as extrusions from `BASEELEV` to `MAX_ELEV` with the current level;
  - tubewells and pumps as symbols;
  - DMA boundaries as translucent walls;
  - isolation valves highlighted;
  - ground surface from junction elevations (interpolated) with vertical exaggeration 1×–10×.
- **Elevation profile** along a selected pipe path.
- If MapLibre cannot draw underground pipes clearly, use `three` (see 0.4) as in Voltas-main `Network3D.js` / `Basic3D.js`.
- **Hydraulic colouring in 3D:** pressure, head, velocity, flow direction, from a selected model run (labelled **Model**, with model version and run ID).
- No 3D simulation (Phase 2): the 3D view only shows results of normal EPS runs.

### 7.4 Hydraulic model module (M4-02, M4-10, M4-15, M4-17, M4-24, M4-26 … M4-28, M4-31, M4-35)

- **Hydraulic model home** per ULB: approved model version, element counts from the real `.inp`, validation status, last run, last calibration.
- **Model elements browser:** junctions, reservoirs / tanks, pipes, pumps with curves, valves with settings, patterns, curves, controls, options; every field from the `.inp` sections; search; "Show on map".
- **Runs:** set up 6–48 h EPS → queued → running → done (precomputed), with:
  - results tables and time slider;
  - maps in 2D and 3D;
  - graphs per element;
  - simulated vs live where a SCADA tag is linked (M4-26 / M4-35);
  - rule-based recommendations (M4-27, advice only).
- **Version compare (M4-15):** with / without 10% length, side by side:
  - counts;
  - changed pipes (length, diameter), highlighted on the map;
  - result differences (pressure at key nodes).

### 7.5 Upload a new GIS package or hydraulic model (M4-02, M4-03, M4-30, gates)

One wizard for each:

1. **Upload:**
   - GIS: zipped shapefile set (.shp .shx .dbf .prj), GeoJSON or GeoPackage, one or many layers.
   - Model: `.inp`, optionally `.rpt`.
2. **Detect:**
   - layers, geometry type (point / line / polygon) and feature count;
   - CRS from `.prj` (EPSG:32644 offered by default for these ULBs);
   - fields with sample values.
3. **Map:**
   - each layer to a WMS layer type;
   - each source field to a WMS field (the field dictionary pre-fills, e.g. `SUB-DMA` → Sub-DMA);
   - units;
   - unmapped fields kept as "extra attributes".
4. **Validate** (Gates 1–7, WEB-M4-06):
   - topology (connected network, M4-17);
   - IDs unique and protected;
   - DMA / sub-DMA present;
   - diameters and lengths plausible;
   - CRS inside the ULB;
   - for models: the network runs.

   Show the real findings of 7.1 as warnings.
5. **Compare** with the current version: added, removed and changed features on the map and in a table.
6. **Submit for approval** (maker-checker), then the new version is active; old versions kept (retention rules); audit entries.

For the demo, the wizard accepts the real files from the WMS folder (bundled as samples) and runs on precomputed detection results. Other files show a polite "mock" message plus the sample picker.

Attributes and fields must be visible for **every** component type:

| Type | Components |
|---|---|
| Points | junctions, valves, tanks, pumps, tubewells, consumers, SCADA elements |
| Lines | pipes, rising mains |
| Polygons | zone, DMA, sub-DMA, ULB boundary |

Each type gets a dedicated **"Layers and fields"** page in Settings › GIS: layer list, field dictionary, which fields each role may edit.

## 8. UX pass across the whole mock

- **Consistency:** one page header pattern (title, module chip, phase badge, data time, History, primary action), one drawer pattern (one right panel at a time, Escape closes, focus moves in, tabs for Overview / Trend / Alarms / History), one table pattern (sticky header, wrap for long text, edge shadows, empty / loading / error states).
- **Units and labels:** from the field dictionary and the instrument definitions, everywhere.
- **Responsive:** 1280 / 1440 / 1920 desktop; tablet 768 for the SCADA viewer and GIS map; 390 px for the apps.
- **Accessibility:** WCAG 2.1 AA:
  - keyboard paths for the map, SCADA viewer and builder (with an alternative list view of what is on the canvas);
  - text alternatives for charts (a "Table" toggle);
  - contrast in both themes.
- **Close the open items** in `AI_REVIEW_BRIEF.md` §5 and `UI_REVIEW.md` (UI-21, UI-24 … UI-31) where this work touches them; answer the high-priority questions of the brief's §6 that this work affects (scope safety, rules enforced in handlers, seed consistency).
- **Demo controls:** add the new ones:
  - reset to real-data seed;
  - "Apply sample tag list v2" (keep);
  - "Run sample GIS upload", "Run sample model upload", "Run sample DWG import";
  - "Show 3D";
  - "Inject a late meter push" (to show the IWA indicative flag).

## 9. Checks

1. `pnpm typecheck`, `pnpm build`, `pnpm smoke` (all screens; 0 console / page errors, 0 dead clicks, 0 broken links, 0 sideways scroll at 1280 / 1440 / 1920) and `node tests/scripts/checks-v12.cjs`. Add checks for this work to `tests/scripts/checks-v13.cjs`:
   - every menu item opens its page and is active;
   - every screen has one menu home or parent;
   - Circle / ULB / DMA / sub-DMA names on 10 pages match the seed;
   - IWA boxes add up (SIV = AC + WL; NRW = SIV − BAC) for every DMA and day;
   - the Viewer gets 403 on the IWA page;
   - an audit entry appears after a change on each module, and History shows it;
   - the GIS layer count and feature counts match the source files;
   - 2D ↔ 3D switch works;
   - upload wizards reach "Submitted for approval";
   - the SCADA viewer goes ULB → card → site → instrument card → back with zoom kept;
   - the builder saves a draft and publishes through maker-checker;
   - no control action anywhere.
2. Recompute the gap audit (`node scripts/gap-audit.ts`): no MVP / EXP requirement "Not in mock".
3. Hand-check the F-01 / F-08 worked example on the IWA page.
4. Screenshots before / after for each section into `docs/v13/screenshots/`.

## 10. Report and hand-over

Write `wms-mock/docs/v13/CHANGES.md` with:

- the new menu (before → after table, with reasons);
- the screens added, moved, merged or retired;
- the data derived from the WMS folder and how (scripts, versions of the source files);
- section-by-section what was built, with screenshots;
- the checks run and their results;
- what you could not do, and why;
- the files touched;
- the proposed commit messages (staged, not committed).

Update `AI_REVIEW_BRIEF.md`, `DECISIONS.md`, `OPEN_POINTS.md`, `MOCK_DATA.md`, `DEMO_SCRIPT.md` (a new 20-minute client demo covering sections 2–7) and the Notes panels.

## 11. Open questions to record (do not guess; use the default given and flag it)

| # | Question | Default for the mock |
|---|---|---|
| V13-Q1 | Which ULBs belong to each circle (confirm from the approval letters)? | As read from the letters; otherwise the grouping in 3.1 marked "to confirm" |
| V13-Q2 | Farrukhabad: 1 DMA with 4 sub-DMAs (GIS) or 4 DMAs (boundary folder)? | GIS: DMA-01 with sub-DMAs 1A–1D |
| V13-Q3 | Lakhimpur sub-DMAs: metered (GIS has TCV & FM per sub-DMA) or unmetered (PRD M5-03)? | PRD: "not measurable", with a note that the GIS shows meters |
| V13-Q4 | Jhansi sub-DMAs 1A and 1B: is there an inlet meter? | PRD: not metered |
| V13-Q5 | What does "with / without 10% length" mean for the models? | Two versions of the same model; "with 10% length" = approved |
| V13-Q6 | Display names for DMAs and sub-DMAs (localities)? | Codes only until UMPESL provides names |
| V13-Q7 | The 759 Jhansi connections without a DMA: which DMA? | Shown as "DMA not assigned" and excluded from DMA balances, with a data-quality flag |
| V13-Q8 | DWG parsing in the real build (open-source library vs server-side conversion)? | Mock uses build-time converted drawings; Proposed |
| V13-Q9 | Pipe cover depth for the 3D view (not in the data) | Setting, default 1.0 m, labelled "assumed" |
