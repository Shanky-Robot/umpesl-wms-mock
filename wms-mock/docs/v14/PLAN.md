# v1.4 plan – Hydraulic model workspace

BA prompt v1.4 (14-12-2026, Cidroy). Mock in `wms-mock/`. Git: stage only; never commit.

## What exists (v1.3)

| Area | Where | State |
|---|---|---|
| Hydraulic model screens | `src/wms/modules/hyd/Hyd.tsx` (WEB-M4-21 home, 22 runs, 23 elements, 07 validation, 08 compare, 11 run set-up, 13 recommendations, 14 calibration, ADD-06 settings) | Separate pages joined by a pill bar (`HydNav`). Home cards and element counts partly hard-coded (Jhansi 561 junctions, "0 pumps"), seed versions say Bareilly…Etawah "failed validation" although v1.3 solved all five. |
| Run | `ghm/EpsRun.tsx` drawer on WEB-M4-12 | Real epanet-js run on the main thread; hourly tank level, pressure, flow. |
| Engine | `epanet-js` 0.9.0 | **Default engine is EPANET 2.3.5** (checked: `Workspace.version` = 20305). The v1.3 notes say "EPANET 2.2"; that was wrong. |
| Model data | `ghm/data/<ulb>.model.json` (base / peak / 24 h EPS, hourly pressure and flow), `ghm/inp/models.ts` (8 delivered `.inp`, gzip + base64, PII lines dropped) | Geometry only through the GIS join (`ghm/data/<ulb>.json`). |
| Map | `ghm/GisMap.tsx` (MapLibre, Blob worker, no basemap, no glyphs, so no text labels anywhere) | |
| Model CRS | Every delivered `.inp` `[COORDINATES]` is EPSG:32644 metres (Jhansi x≈253 km, y≈2 819 km; same frame as the GIS). | |

## What I will build

| Batch | Content | Files |
|---|---|---|
| A | Full `.inp` reader shared by build and browser (`hyd/inp.ts`: every section, line numbers, errors with line); UTM 44N → WGS 84 (`hyd/geo.ts`); engine wrapper pinned to **EPANET 2.2** (`hyd/engine.ts`, `epanet-js/slim` + `epanet-js/engines/v2.2`); build scripts `scripts/v14/read-inp.mjs` (→ `hyd/data/<key>.inp.json`, `MODEL_GEOREF.md`), `scripts/v14/run-base.mjs` (24 h EPS + steady state per time step: demand, head, pressure, flow, velocity, headloss, status, setting, tank level / volume, pump energy, warnings → `hyd/data/<key>.base.json`), `scripts/v14/check-models.py` (EPyT, dev only → `MODEL_QA.md`, `hyd/data/qa.json`) | |
| B | Offline OpenStreetMap streets for the 5 towns (`scripts/v14/build-streets.mjs`, Overpass once at build time → `ghm/streets/<town>.json`); local glyph generation (`ghm/glyphs.ts`: SDF glyphs drawn in the browser, so the map can show street names with no font server); `ghm/streets.ts` adds the layer to any MapLibre map; Basemap picker: OSM streets (default) · streets from the mains · none · online OSM tiles (Proposed, off, Demo control). Used on Model map, GIS map and Digital Twin maps. | |
| C | `hyd/ModelMap.tsx` workspace (layer tree by EPANET element and valve type, EPANET-style symbols mid-link, colour by attribute or result with editable breaks, flow arrows, find, click / box / query select, measure, trace, dead ends / disconnected, zoom to extent, PNG and print), `hyd/Inspector.tsx` (every property with units, GIS attributes, results at step + run chart, pump operating point on curve, links, history, greyed Edit), `hyd/Tables.tsx` (per element type, column chooser, filter, CSV / Excel; patterns, curves, controls in plain English, options, energy, quality). Header strip + 6 tabs replace `HydNav` on every hydraulic page. | |
| D | `hyd/sim.worker.ts` (engine in a Web Worker, queue, progress %), run set-up form (version, 6–48 h, start IST, steps, multiplier, tank levels model / SCADA), mock API `POST /admin/wms/simulations` (simulation:run, 403 audited for Control Room), `PATCH` progress, `GET …/results` (results kept per run), time bar with play, summary, charts (up to 8, Model vs Live), recommendations (advice only), compare runs (Δ maps + table), exports (CSV, Excel, EPANET report, run `.inp`, printable report). | |
| E | Versions tab: upload `.inp` (file or bundled sample) checked locally (parse errors with line numbers, counts, units, disconnected nodes, zero lengths / diameters, missing patterns / curves, trial steady state), CRS choice, preview on the street map, GIS id mapping counts, submit for approval (202); version compare (side by side + difference map; added / removed / changed; result differences). Etawah pair shown as identical. | |
| F | 3D on the Model map (pitch, extruded tanks, coloured by result), Live badges and simulated vs live, Digital Twin "View in hydraulic model", GIS ↔ Model links keeping place and zoom (`?c=lon,lat,zoom`), performance (lazy per ULB, feature-state per time step), keyboard and table view, 768 px. | |
| G | `tests/scripts/checks-v14.cjs`, `docs/v14/CHANGES.md`, DECISIONS (D-63…), OPEN_POINTS (V14-Q1…Q6), DEMO_SCRIPT, AI_REVIEW_BRIEF, Notes panels, screenshots. | |

## Screens affected

WEB-M4-21 (becomes the workspace: header strip + **Model map** tab), WEB-M4-22, 23, 07, 08, 11, 12, 13, 14 (tabs instead of `HydNav`; deep links unchanged), WEB-M4-01 / 09 / 12 / 16 (street layer, "Show in hydraulic model"), WEB-DTW-02 / 07 / 09 / 12 (street layer, "View in hydraulic model").

## Phase rules kept

No network edit (M4-12), no what-if (M4-13), no quality run, no live calibration, no 3D simulation, no fire flow or pump optimisation: shown greyed "Not in Phase 1". Run set-up values (duration, steps, start, multiplier, initial tank levels) are not network edits. SEC-01: no command to any pump or valve; recommendations have no Apply.
