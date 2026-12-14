# Prompt for Claude Code: WMS mock v1.4 – Hydraulic model workspace (EPANET .inp, street map, simulation)

Prepared 14-12-2026 by Cidroy (BA, Sankarshan B). Paste everything below the line into Claude Code, opened at the repository root `umpesl-wms-mock-main/`. The mock is in `wms-mock/`.

Claude Code also needs read access to `~/Documents/UMPESL/WMS` (the "WMS folder") and `~/Downloads/Voltas-main`.

---

You are building the **Hydraulic model workspace** of the UMPESL AMRUT 2.0 Water Management System (WMS) clickable mock (`wms-mock/`, Vite + React 18 + TypeScript, MSW mock API, http://localhost:5199/).

It must feel like the GIS module, but it is built from the **EPANET `.inp` hydraulic models** and is for **pipe-network hydraulic simulation**. The model is drawn on a **street map**, with every EPANET element and setting visible, and it runs real EPANET simulations in the browser.

## 0. Read first, and the rules

### 0.1 Current state

- `wms-mock/docs/v13/CHANGES.md`: what v1.3 built. Especially:
  - Batch E (GIS and models);
  - "SCADA rework, EPANET and removals" (D-59, D-60: `epanet-js` is now a runtime dependency; `src/wms/modules/ghm/EpsRun.tsx` runs EPANET on the Simulation results page).
- `wms-mock/docs/v13/GIS_BUILD_NOTES.md`: how the `.inp` and GIS data were joined, and the model choices (V13-Q5 "with 10 % length" = approved; Etawah's duplicate file; Jhansi `Jhansi_SourceToEnd.inp`; id map).
- `wms-mock/docs/AI_REVIEW_BRIEF.md` (rules), `docs/DECISIONS.md`, `docs/OPEN_POINTS.md`, root `CLAUDE.md`.
- **Code you will extend, not duplicate:**
  - `src/wms/modules/hyd/Hyd.tsx`;
  - `src/wms/modules/ghm/` (`GisMap.tsx`, `GisPanels.tsx`, `gisTools.ts`, `fields.ts`, `EpsRun.tsx`, `inp/models.ts`, `data/*.model.json`);
  - `scripts/v13/run-models.mjs`, `scripts/v13/bundle-inp.mjs`, `scripts/v13/build-gis.py`.

Start the dev server, sign in as `sa@demo.umpesl.in` (demo password and two-factor code on the sign-in page), and walk Main menu › 4 · Network › GIS map and Hydraulic model before changing anything.

### 0.2 Sources, in this order

| # | Source | Use |
|---|---|---|
| 1 | PRD v2.4.1 (`wms-mock/inputs/PRD.txt`) | Scope and phases (section 1.1 below) |
| 2 | SRS v1.3 (`inputs/SRS.txt`) | `SRS-M4-0xx` behaviour, `POST /admin/wms/simulations`, `GET /admin/wms/simulations/{id}/results`, permissions (`simulation:run`, `calibration:run/approve`), messages |
| 3 | DB Baseline 1.3 | `gis_model`, `simulation_run`, `calibration_run` and related fields |
| 4 | The delivered models | WMS folder `01. UMPESL Data/9. Hydraulic Model from Source to Consumer/<ULB>/…/*.inp` (and Etawah `.rpt`). Already bundled by `scripts/v13/bundle-inp.mjs`; re-read the originals. |
| 5 | **epanet-js** – https://github.com/epanet-js/epanet-js-toolkit | The browser engine (npm `epanet-js`, MIT; OWA-EPANET 2.2 compiled to WebAssembly). Classes `Workspace` and `Project`; methods named like the EPANET toolkit (`open`, `solveH`, `openH` / `initH` / `runH` / `nextH`, `getNodeValue`, `getLinkValue`, `getCount` …). Full API: https://toolkit.epanetjs.com. It is pre-1.0, so pin the installed version. |
| 6 | **EPyT** – https://github.com/OpenWaterAnalytics/EPyT | Python EPANET toolkit (`pip install epyt`, EUPL-1.2). Use it **only at build / test time**, to cross-check epanet-js results and read the models independently. Never ship it. |
| 7 | Voltas-main (`frontend/src/`) | Look and behaviour only (MIT): `components/MapWorkspace.js`, `ModelLibrary.js`, `ModelPreview.js`, `VersionCompare.js`, `RunPlay.js`, `Network3D.js`, `BasemapPicker.js`; `lib/epanet.js`, `hydraulics.js`, `runplay.js`, `flowlayer.js`, `pumpcurve.js`, `townroads.js`, `maptheme.js` |
| 8 | Current mock | |

### 0.3 Rules

- **Mock rules** from `AI_REVIEW_BRIEF.md` §4 stay:
  - SEC-01: read-only towards the network; no commands to pumps or valves.
  - Every model value is labelled **Model** (with model version and run ID), never mixed with Live.
  - The Viewer never sees NRW.
  - Every value shows its data time in IST.
  - Phase badges are kept.
- **Open source only:**
  - Runtime: `epanet-js` and the libraries already installed (MapLibre GL, ECharts, Turf, @medusajs/ui).
  - New runtime packages are allowed only if listed in `docs/LICENSES.md` with a reason, and must be open-source (MIT / BSD / Apache). Example: `pmtiles` (BSD-3) if you choose vector tiles for the street map.
  - Build-time tools may be anything open source (GDAL, osmium, Python with EPyT, pyproj); outputs are committed, the tools are not shipped.
  - No proprietary map services, SDKs or API keys.
  - **No Google Street View or Google / Bing / Mapbox tiles.** "Street view" here means a **street map** layer.
- **Git:** follow `CLAUDE.md`. Stage only, never commit; at the end propose commit messages with the repo prefixes (`feat:`, `cr:`, `fix:`, `misc:`).
- **Decisions:** add a D-number in `docs/DECISIONS.md` ("BA prompt v1.4, 14-12-2026") for every deviation from the sources or from v1.3, and a Notes-panel line on the affected screen.
- **Demo data:** bump `SEED_VERSION` in `mock/db.ts` if seeds change.

### 0.4 How to work

1. Write `wms-mock/docs/v14/PLAN.md`:
   - what exists;
   - what you will build;
   - the screens affected;
   - the data scripts;
   - the batch order.

   Print a short summary, then carry on.
2. **Batches, in this order:**

   | Batch | Content | Section |
   |---|---|---|
   | A | Model data pipeline and EPyT cross-check | 2 |
   | B | Street map layer | 3 |
   | C | Workspace and inspector | 4 |
   | D | Simulation in the browser | 5 |
   | E | Upload, versions and compare | 6 |
   | F | 3D, live link and polish | 7 |
   | G | Checks and report | 8, 9 |

3. **After each batch:** `pnpm typecheck`, `pnpm build`, `pnpm smoke`, `node tests/scripts/checks-v13.cjs`. Fix breaks, stage the files, and take screenshots (1440×900; 390 px for responsive checks) into `docs/v14/screenshots/`.

## 1. Scope and where it lives

### 1.1 Phase rules (PRD v2.4.1, section 8.4 M4)

| In Phase 1 – build it | Not in Phase 1 – show greyed, "Not in Phase 1" |
|---|---|
| `.inp` model upload and versions (M4-02); validation (M4-10); version comparison (M4-15); network connection check (M4-17) | Network editing (M4-12) |
| 6–48 h extended-period simulation, EPS (M4-24) | User-defined what-if scenarios: closing valves, pump trips, bursts (M4-13; 5.3 #10, #59) |
| Simulated vs live (M4-26, M4-35); recommendations, advice only (M4-27); FCV position (M4-28) | Live / continuous calibration (5.3 #10) |
| Pilot calibration against recorded data (M4-31) | 3D simulation (M4-29 note; 5.3 #28) |
| 3D / elevation **view** (M4-29) | Fire-flow analysis (5.3 #20), pump optimisation (5.3 #9) |
| Model overlaid on the GIS map, approved vs actual (M4-01, M4-25) | Water quality simulation (water age, chlorine decay): **not in PRD v2.4.1** |

**Run set-up values are not network edits** and may be changed per run, within M4-24 and the SRS:

- duration;
- hydraulic and pattern time steps;
- start time;
- global demand multiplier;
- which demand pattern set;
- initial tank levels (model default or the latest SCADA level).

Anything that changes pipes, nodes, valve settings or pump status is Phase 2.

### 1.2 Place in the menu

Main menu › **4 · Network: GIS, assets and maintenance › Hydraulic model** becomes one workspace with tabs:

| Tab | Contains (existing screen IDs keep working as deep links) |
|---|---|
| **Model map** (default) | New: the map workspace (sections 3, 4) |
| Elements | WEB-M4-23 Model elements, extended to every `.inp` section |
| Simulations | WEB-M4-11 run set-up, WEB-M4-22 runs, WEB-M4-12 results (with `EpsRun.tsx`) |
| Versions | WEB-M4-05 (`.inp` tab), WEB-M4-07 validation, WEB-M4-08 version compare |
| Calibration | WEB-M4-14 pressure sensors and pilot calibration |
| Recommendations | WEB-M4-13 |

- The workspace home (WEB-M4-21) becomes the per-ULB header strip:
  - approved version and date;
  - element counts;
  - units;
  - headloss formula;
  - last run;
  - last calibration;
  - validation status;
  - ULB switcher for the 5 pilot ULBs.
- Record the tab merge in `docs/v13/MENU_MAP.md` (or a v14 copy). Do not delete screen files.
- Keep a **"Show on GIS map"** link both ways: GIS map ↔ Model map, same place and zoom.

## 2. Model data pipeline (build time)

### 2.1 Read every `.inp` completely

Write `scripts/v14/read-inp.mjs`, a text parser plus epanet-js. For each delivered model (Jhansi, Bareilly, Lakhimpur × 2, Farrukhabad × 2, Etawah × 2, as chosen in GIS_BUILD_NOTES), extract **every section**, not only geometry:

- **Network:** `[JUNCTIONS] [RESERVOIRS] [TANKS] [PIPES] [PUMPS] [VALVES]` and `[TAGS]`.
- **Demands and status:** `[DEMANDS] [STATUS] [EMITTERS]`.
- **Time series and curves:** `[PATTERNS] [CURVES]` (pump head, efficiency, volume, headloss curves).
- **Operations:** `[CONTROLS] [RULES] [ENERGY]`.
- **Quality:** `[QUALITY] [SOURCES] [REACTIONS] [MIXING]` (read and shown; quality is not run).
- **Settings:** `[TIMES] [REPORT] [OPTIONS]` (flow units, headloss formula, demand model, trials, accuracy, demand multiplier, pattern default).
- **Drawing:** `[COORDINATES] [VERTICES] [LABELS] [BACKDROP] [TITLE]`.

Keep the original text order so the model can be re-exported unchanged.

### 2.2 Coordinates and the street map

- Detect the CRS of `[COORDINATES]`. The delivery GIS is EPSG:32644 (WGS 84 / UTM 44N); `.inp` files may be in the same metres or in an arbitrary drawing frame.
  - If the coordinates match the GIS (compare with the GIS layers of the same ULB), reproject to EPSG:4326.
  - If they are a local frame, fit a transform from nodes that exist in both (`jhansi-id-map.json` and the GIS junction IDs), report the residual error, and use it.
- Write the method and accuracy per ULB to `docs/v14/MODEL_GEOREF.md`. Nodes without a GIS match carry `gis: false` (as in v1.3).
- Pipe vertices come from `[VERTICES]`; draw straight lines where there are none.

### 2.3 Outputs

Write per model and version to `src/wms/modules/hyd/data/<ulb>[.<variant>].inp.json`, lazy-loaded:

- elements with all attributes;
- topology;
- patterns, curves, controls, options;
- the WGS 84 geometry;
- the units.

Keep the original `.inp` text in a bundle the browser can hand to epanet-js (extend `bundle-inp.mjs`).

### 2.4 Base results

Extend `run-models.mjs`: for each model, run a **24 h EPS** with the file's own patterns (and steady state at average demand) with epanet-js, and write per time step:

- nodes: demand, head, pressure;
- links: flow, velocity, headloss, status, setting;
- tanks: level and volume;
- pumps: energy (EPANET energy report: kWh, average kW, efficiency, cost if a price is set).

Also include the EPANET warnings from the report file. These precomputed runs make the page fast before any browser run.

### 2.5 Cross-check with EPyT (QA, not shipped)

`scripts/v14/check-models.py` (Python venv with `epyt`, `pyproj`; note EPyT's licence EUPL-1.2 in `docs/LICENSES.md` as a dev tool):

- Open each `.inp` with EPyT; compare element counts, options and units with the epanet-js reading.
- Run the same 24 h EPS with EPyT (`getComputedHydraulicTimeSeries` or `runHydraulicAnalysis` / `nextHydraulicAnalysisStep`). Compare pressures, heads and flows at every node and link and time step with the epanet-js results.
  - Tolerance: 0.01 m head, 0.1 % flow.
  - Investigate any difference (engine version 2.2 vs 2.3, options).
- Write `docs/v14/MODEL_QA.md`:
  - per model: counts, warnings, unbalanced or negative-pressure time steps, disconnected nodes, the max difference epanet-js vs EPyT;
  - pass / fail.
- These findings also feed the validation report (WEB-M4-07) shown in the app, labelled with their source.

If EPyT cannot be installed, say so in the report and compare against the `.rpt` file where one exists (Etawah).

## 3. Street map layer

The model must be drawn on a **street map** so users can see which street a pipe runs in. v1.3 removed online tiles to keep the mock offline, so provide streets **bundled with the mock**.

### 3.1 Default: offline OpenStreetMap streets for the 5 pilot towns

`scripts/v14/build-streets.(mjs|py)`:

1. Get OpenStreetMap data for each pilot ULB's model extent plus a 500 m margin. Use an Overpass query or a Geofabrik Uttar Pradesh extract cut with osmium, run once at build time.
2. Keep:
   - roads with class and name (`highway`, `name`, `name:hi`);
   - railways;
   - water bodies and rivers;
   - parks / landuse outlines;
   - building outlines (optional, simplified);
   - place names and important POIs (schools, hospitals, temples, markets) as reference labels only.
3. Simplify, and write either:
   - per-town GeoJSON (≤ 3–5 MB each, lazy-loaded); or
   - one PMTiles archive (then add `pmtiles`, BSD-3, and register its protocol with MapLibre).
4. Style it as a light street map (a dark variant for the dark theme): road widths and colours by class, road names along the line, Hindi / English name toggle, labels at sensible zooms.
5. **Attribution:** "© OpenStreetMap contributors (ODbL)" on the map and in `docs/LICENSES.md`.

### 3.2 Other basemap choices (Basemap picker, as in Voltas-main `BasemapPicker.js`)

- Street map (offline, default).
- Streets derived from the mains (Voltas-main `townroads.js`) as a fallback where OSM coverage is thin.
- No basemap.
- **Online OpenStreetMap tiles:** optional, **off by default**, behind a Demo-control switch labelled "Proposed – uses the internet". Follow the OSM tile usage policy (attribution, no bulk download). Record it as a D-decision.

### 3.3 Same layer on the GIS map

Use the same street layer on the GIS map and the Digital Twin maps, so all maps match.

## 4. Model map workspace (like the GIS module, for the hydraulic model)

### 4.1 Map and layers

- One MapLibre workspace, reused from `GisMap.tsx` (no second map engine).
- **Layer tree, by EPANET element type** (each with a count, symbol, visibility, labels on/off and opacity):
  - junctions;
  - reservoirs;
  - tanks;
  - pipes;
  - pumps;
  - valves by type: PRV, PSV, PBV, FCV, TCV, GPV;
  - map labels from `[LABELS]`;
  - plus the GIS overlays (DMA / sub-DMA boundaries, SCADA elements) when chosen.
- **Symbols as in EPANET:** tank and reservoir symbols, pump and valve symbols placed mid-link and rotated along the pipe, check valves (CV pipes) marked, closed links dashed.
- **Colour and size by an attribute or result** (legend with editable class breaks, as EPANET's map legend). Choose from:
  - nodes: elevation, base demand, demand, head, pressure;
  - links: diameter, length, roughness, flow, velocity, unit headloss, status.
- **Flow-direction arrows** from a selected time step (the arrow density follows the zoom), labelled Model.
- **Find:** a node or link by ID, a tag from `[TAGS]`, or a nearby street name.
- **Select:**
  - click;
  - box / polygon select;
  - select by query (for example "pipes with velocity > 2 m/s at 07:00", "nodes with pressure < 7 m at any time").

  The selection shows in the tables (4.3).
- **Tools:**
  - measure;
  - **connectivity trace** from a node (upstream / downstream at a time step, from flow directions);
  - highlight disconnected parts and dead ends;
  - "zoom to extent";
  - print / export the map view (PNG / PDF, with legend, scale bar, north arrow, model version, run and time).

### 4.2 Element inspector (click any element)

- **Every `.inp` property for that element type, with units from `[OPTIONS]`:**
  - Junction: ID, elevation, base demand(s) with pattern(s), emitter coefficient, initial quality, tag.
  - Pipe: ID, start / end node, length, diameter, roughness (C, or ε, by headloss formula), minor loss, initial status, check valve.
  - Pump: curve or power, speed, pattern, efficiency curve, energy price.
  - Valve: type, diameter, setting, minor loss, fixed status.
  - Tank: elevation, initial / min / max level, diameter, minimum volume, volume curve, mixing model.
  - Reservoir: head and pattern.

  Fields with no value show "–".
- **GIS attributes** for the same element, where joined (material, road type, DMA, sub-DMA, GIS ID), from `fields.ts`.
- **Results** at the selected time step, plus a small time-series chart for the whole run, for example:
  - pressure, head and demand for a node;
  - flow, velocity, headloss and status for a link;
  - level and volume for a tank;
  - flow, head, power and efficiency for a pump, with its operating point on the pump curve.
- **Links:**
  - "Show on GIS map";
  - linked SCADA tag and live value (M4-35, labelled Live);
  - simulated vs live chart (M4-26);
  - asset card where one exists;
  - pump datasheet curve (Energy).
- **History tab** (audit trail of model versions and runs touching this element).
- **No edit controls.** Show a greyed "Edit network – Not in Phase 1 (M4-12)".

### 4.3 Tables (like the GIS attribute tables)

- One table per element type, with every property and the result columns for the selected time step. Sortable, filterable, column chooser, search, CSV / Excel export.
- Selecting a row selects and zooms on the map; selecting on the map filters the table.
- **Read-only panels for the rest of the model:**
  - **Patterns:** chart per pattern, multipliers per period, where used.
  - **Curves:** pump head curves with the fitted equation, efficiency and volume curves, chart plus points.
  - **Controls and Rules:** list in plain English, for example "Link PMP-1 OPEN IF Tank T-2 BELOW 1.5 m".
  - **Options and Times:** units, headloss formula, demand model, accuracy, trials, durations.
  - **Energy:** price, pattern, demand charge.
  - **Quality** settings, marked "Shown for reference – water quality is not simulated in Phase 1".

## 5. Simulation in the browser (epanet-js)

### 5.1 Engine

- Run epanet-js in a **Web Worker**, so the page never freezes. One run at a time per browser tab; show a queue if the user starts another.
- **Load:** write the selected model version's `.inp` text to the epanet-js `Workspace`, `open` it, apply the run set-up via toolkit setters only (duration, hydraulic step, pattern step, start time, global demand multiplier, initial tank levels), then step through the hydraulic simulation (`openH` / `initH` / `runH` / `nextH`). Collect results at every reporting step.
- Read the report text for warnings and errors and show them as EPANET does ("WARNING: negative pressures at 07:00 hrs" and so on), with the affected elements clickable.
- **Mock flow kept:** "Run simulation" creates a `simulation_run` record through the mock API (`POST /admin/wms/simulations`, permission `simulation:run`, audited). Status goes queued → running (real progress %) → done or failed. The results are stored with the run (`GET …/results`) so others can open the same run.
  - **Control Room cannot run** (v1.3 check C15); keep it.

### 5.2 Run set-up form (M4-24)

- Model version (approved by default; others marked "not approved").
- Duration: 6–48 h.
- Start date and time (IST).
- Hydraulic step and report step.
- Demand multiplier.
- Initial tank levels: model / latest SCADA level, using the master register tag for the tank (labelled Live, with data time).
- A note of what will be run.

Validate ranges with the SRS messages.

### 5.3 Results

- **Time bar** with play / pause, speed and step. The map colours, flow arrows, tables and inspector all follow the time step (as in Voltas-main `RunPlay.js`).
- **Summary:**
  - min / max pressure and where;
  - nodes below the service-pressure target (21 m; the setting from PRD 15.2, if defined);
  - pipes above the velocity limit;
  - tank levels over time;
  - pump run hours and energy.
- **Charts:** any selected nodes and links over time, up to 8 on one chart (reuse `TagChart`), with Model vs Live overlay where a tag exists.
- **Recommendations (M4-27):** advice only, each linked to the elements involved; no "Apply" button.
- **Compare two runs, or a run against another model version:**
  - difference maps (Δ pressure, Δ flow);
  - a table of the biggest changes.
- **Export:**
  - results CSV / Excel (node and link time series);
  - the EPANET text report;
  - the `.inp` of the run (the model plus the run set-up only, unchanged network);
  - a printable run report (PDF: set-up, summary, maps at key hours, warnings).

## 6. Upload, versions and compare (M4-02, M4-10, M4-15, M4-17)

- **Upload a new `.inp`** in the existing wizard (Versions tab).
  - Because epanet-js runs in the browser, **really open and check the uploaded file locally** (nothing leaves the browser):
    - parse errors with the line number;
    - counts;
    - units and headloss formula;
    - disconnected nodes;
    - zero-length or zero-diameter pipes;
    - missing patterns or curves;
    - a trial steady-state run with warnings.
  - Ask for the coordinate system (default EPSG:32644, or "fit to the current model") and show the model over the street map before saving.
  - **Field mapping** to GIS IDs (the id map from v1.3) with matched / unmatched counts.
- **Then submit for approval** (maker-checker, 202). The approved version becomes active; old versions are kept; audit entries are written.
- **Version compare:**
  - side by side and as a difference map;
  - elements added / removed / changed (length, diameter, roughness, elevation, demand), with a table and map highlights;
  - result differences at key nodes (same run set-up for both).
  - The "with / without 10 % length" pairs are the first examples (Etawah's two files are identical; say so on screen).
- **Real samples:** the delivered `.inp` files of the 5 ULBs are bundled as samples in the upload picker, so the demo can show a full upload.

## 7. 3D, live link and polish

- **3D:** reuse the v1.3 3D view (MapLibre pitch, tanks extruded, pipes below ground at the assumed cover depth). Colour pipes and nodes by the current result and time step. 3D **simulation** stays Phase 2 (only results of normal EPS runs are shown).
- **Live link** (M4-26, M4-35, M4-31):
  - model nodes and pipes with a SCADA tag show a Live badge;
  - "Simulated vs live" opens the chart;
  - calibration uses the recorded live data, through maker-checker.
- **Digital Twin:**
  - Network state, Model health and Pressure profile read the same run results and the same street map;
  - "View in hydraulic model" links open the workspace at the same element and time.
- **Performance:**
  - lazy-load per ULB;
  - pipes and nodes as GeoJSON sources with feature-state for results (no re-upload per time step);
  - workers for the engine and for big tables.

  Target: open a ULB model in < 2 s and change time step in < 100 ms at 1440 px on a normal laptop.
- **Accessibility:**
  - keyboard for the time bar, layer tree, tables and inspector;
  - a "Table view" alternative for map content;
  - colour ramps that are colour-blind safe and also shown as numbers.
- **Responsive:** desktop 1280–1920; the map and inspector usable at 768 px.

## 8. Checks

1. `pnpm typecheck`, `pnpm build`, `pnpm smoke` (all screens; 0 console / page errors, 0 dead clicks, 0 broken links, 0 sideways scroll at 1280 / 1440 / 1920), `node tests/scripts/checks-v13.cjs`.
2. **New `tests/scripts/checks-v14.cjs`** must confirm that:
   - each of the 5 ULB models opens on the street map, and the element counts equal the `.inp`;
   - the street layer and its attribution show;
   - clicking each element type shows every property;
   - the tables export;
   - a 24 h run in the browser completes; its pressures at 10 random nodes equal the build-time results within tolerance; the time bar changes the map colours;
   - the Control Room is refused (403) and the refusal is audited;
   - uploading a bundled `.inp` reaches "Submitted for approval", and a broken `.inp` shows the line-numbered error;
   - version compare shows changes for Lakhimpur and Farrukhabad, and "identical" for Etawah;
   - no edit, what-if or control action is enabled anywhere;
   - GIS map ↔ Model map links keep the place and zoom.
3. `docs/v14/MODEL_QA.md` (EPyT vs epanet-js) passes for every model, or each difference is explained.
4. Before / after screenshots into `docs/v14/screenshots/`.

## 9. Report and hand-over

Write `wms-mock/docs/v14/CHANGES.md` with:

- what was built, per section, with screenshots;
- the data scripts and how to re-run them;
- the georeferencing results;
- the model QA results;
- the street-map source and licence;
- the new dependencies (if any) and why;
- the checks run;
- what you could not do and why;
- the files touched;
- the proposed commit messages (staged, not committed).

Update `AI_REVIEW_BRIEF.md`, `DECISIONS.md`, `OPEN_POINTS.md`, `DEMO_SCRIPT.md` (a 10-minute hydraulic-model demo: open Jhansi on the street map → inspect a pump and its curve → run 24 h → play the day → compare with live → compare model versions → upload a sample `.inp`) and the Notes panels.

## 10. Open questions to record (use the default, flag it, do not guess)

| # | Question | Default for the mock |
|---|---|---|
| V14-Q1 | Coordinate system of each `.inp` (same as the GIS or a local drawing frame)? | Detected per model; fitted to the GIS where needed, with the error reported |
| V14-Q2 | Service-pressure target and velocity limit for the run summary | 21 m terminal pressure (as used elsewhere in the mock); velocity 2 m/s, marked "assumed" unless PRD 15.2 gives one |
| V14-Q3 | Should a run start from the latest SCADA tank levels by default? | No: model levels by default, SCADA as an option |
| V14-Q4 | May users download the `.inp` and results (data-sharing rules)? | Yes, for Design Engineer, Project Admin and Super Admin; audited |
| V14-Q5 | Online OpenStreetMap tiles in the real product (needs internet and an OSM-policy-compliant tile source)? | Offline street map in the mock; online tiles Proposed, off |
| V14-Q6 | EPANET engine version for the real build (2.2 as in epanet-js default, or 2.3)? | 2.2, matching the delivered models' tool; differences listed in MODEL_QA.md |
