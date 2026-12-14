# v1.4 – Hydraulic model workspace: changes

BA prompt v1.4, 14-12-2026 (Cidroy, BA Sankarshan B): [`UMPESL_WMS_Mock_v1.4_Hydraulic_Model_Prompt.md`](UMPESL_WMS_Mock_v1.4_Hydraulic_Model_Prompt.md).
Plan: [`PLAN.md`](PLAN.md). Decisions D-63 … D-74 ([`../DECISIONS.md`](../DECISIONS.md)); open questions V14-Q1 … Q6 ([`../OPEN_POINTS.md`](../OPEN_POINTS.md)).
Nothing is committed: everything is staged for the developer (CLAUDE.md).

## 1. What was built, per section

Screenshots are in [`screenshots/`](screenshots/) (made by `tests/scripts/shots-v14.cjs`, 1440 × 900 unless the name says 768 or 390).
There are no v1.3 screenshots of the hydraulic pages to use as "before": v1.3 only captured the GIS map (`../v13/screenshots/E-gis-*.jpg`), and the old hydraulic pages were replaced in place.

| § | What | Where | Screenshot |
|---|---|---|---|
| 1.2 | **One workspace with six tabs** (Model map, Elements, Simulations, Versions, Calibration, Recommendations) and a per-ULB header strip. Old screen IDs still open as deep links. | `hyd/Shell.tsx`, `Hyd.tsx`; [`MENU_MAP.md`](MENU_MAP.md) | G-model-map-* |
| 2 | **Data pipeline**: every section of all 8 delivered `.inp` files read with line numbers (`hyd/inp.ts`, shared by Node and the browser); coordinates projected from EPSG:32644; base 24 h EPS and steady state on EPANET 2.2; QA against EPyT. | `scripts/v14/*`, `hyd/data/*` | G-validation |
| 3 | **Offline street map** (OSM extract per town, ODbL) under the Model map and the GIS map; Basemap picker (Streets, Plain, Satellite Proposed / off, Online OSM Proposed / off). | `ghm/streets/*`, `ghm/streets.ts`, `ghm/BasemapPicker.tsx` | G-gis-streets |
| 4.1 | **Model map**: layer tree with valves split by type and EPANET symbols; colour nodes / links by attribute or by result with editable breaks (colour-blind-safe ramps with numbers); flow arrows; find; select by click, box, polygon or query; measure; trace up / downstream; dead ends and disconnected nodes; extent; PNG and print / PDF; 2D / 3D coloured by the result. | `hyd/ModelMap.tsx`, `modelGeo.ts`, `symbols.tsx` | G-model-map-*, G-run-on-map |
| 4.2 | **Inspector**: every `.inp` property with units, controls naming the element, GIS attributes; results at the time step with a chart; pump energy and the pump curve with its operating point; links to the GIS map, SCADA tag (Live), simulated vs live, asset card, datasheet; history. Edit is greyed (M4-12 not in Phase 1). | `hyd/Inspector.tsx` | G-inspector-pump-curve |
| 4.3 | **Tables** per element type with search, filter, "only selected", column chooser, sort, paging and CSV / Excel export (DE, PA, SA; audited). Read-only panels for patterns, curves, controls, rules, options, energy, quality ("not simulated in Phase 1"). | `hyd/Tables.tsx`, `Panels.tsx`, `exports.ts` | G-tables, G-elements |
| 5.1 | **EPANET 2.2 in the browser** (epanet-js with the 2.2 engine pinned) in a Web Worker with a queue, progress and Stop; the single-file build opened from disk falls back to the page thread. | `hyd/sim.worker.ts`, `simClient.ts`, `simLocal.ts`, `engine.ts` | – |
| 5.2 | **Run set-up** (M4-24): version, 6–48 h, start date and time (IST), hydraulic and report step, demand multiplier, tank levels Model (default) or Live (Jhansi). POST `/admin/wms/simulations` (202; 403 for roles without simulation:run, audited). | `hyd/SimPages.tsx`, `simRun.ts`, `mock/msw/handlers/sim.ts` | G-run-setup |
| 5.3 | **Results**: time bar with play; KPIs; series picker (Model vs Live); advice-only recommendations; warnings linking to elements; downloads (CSV, Excel, report, `.inp`, PDF); open on the map; compare two runs with a difference map. Results are kept in the browser (IndexedDB). | `hyd/SimPages.tsx`, `summary.ts`, `mock/simResults.ts` | G-run-results |
| 6 | **Versions**: version list; upload with a local check (parse errors with line numbers, counts, units / headloss, disconnected junctions, zero lengths / diameters, missing patterns / curves, trial steady-state run), CRS choice (EPSG:32644 or fit to the current model), street-map preview, GIS field mapping with matched / unmatched counts, submit through maker-checker (202); version compare side by side with section / attribute counts, changed elements, result differences and a difference map. The delivered files are offered as samples. | `hyd/Versions.tsx`, `scripts/v14/compare-versions.mjs`, `mock/msw/handlers/sim.ts` | G-version-compare, G-upload-check, G-etawah-note |
| 7 | **3D** coloured by the current result (3D simulation stays Phase 2); **Live** layer on the Model map (Jhansi sensors, Live vs Model with IST time); **Digital Twin** "View in hydraulic model" links; **recommendations** from a chosen run (accept / dismiss audited); calibration unchanged (maker-checker), continuous calibration greyed. | `hyd/ModelMap.tsx`, `dtw/Dtw.tsx`, `Hyd.tsx` | G-recommendations |
| 7 | **Performance**: models load lazily per ULB; results are feature-state on GeoJSON sources (no re-upload per step). Measured in the dev build at 1440 px: open 137–260 ms, time-step change 27 ms (targets < 2 s, < 100 ms). The page shows both numbers in the Model map bar. | `hyd/ModelMap.tsx` | – |
| 7 | **Accessibility / responsive**: keyboard on the time bar (range input), layer tree (checkboxes), tables and tabs; "Tables" is the table view of the map; at 768 px the panels stack above the map, no sideways page scroll. | `src/wms/v14.css` | G-768-model-map, G-390-model-map |

## 2. Data scripts (build time; outputs committed, tools not shipped)

Run from `wms-mock/` with the UMPESL data folder in place (`scripts/v14/sources.mjs` names the files):

```
node scripts/v14/read-inp.mjs          # .inp → hyd/data/<key>.inp.json, models.json, MODEL_GEOREF.md
node scripts/v14/run-base.mjs          # base 24 h EPS + steady state on EPANET 2.2 → hyd/data/<key>.base.json
python3 scripts/v14/check-models.py    # EPyT QA (needs a venv with epyt, pyproj) → hyd/data/qa.json, MODEL_QA.md
node scripts/v14/compare-versions.mjs  # version differences and the Etawah file check → hyd/data/version-diff.json
node scripts/v14/build-streets.mjs     # OSM street extract per town → ghm/streets/*.json
node scripts/v14/bundle-wasm.mjs       # EPANET 2.2 WebAssembly → hyd/engine22.wasm.ts (base64)
```

## 3. Georeferencing (V14-Q1)

All 8 files are in EPSG:32644, the same frame as the GIS: median offset 0 m, max 0.1 m, pyproj difference 0 mm ([`MODEL_GEOREF.md`](MODEL_GEOREF.md)). An upload can still be fitted to the current model (similarity fit in UTM metres; e.g. the Etawah with-10 % sample fits on 286 shared nodes).

## 4. Model QA

[`MODEL_QA.md`](MODEL_QA.md): all 8 models **pass**. EPyT can only load EPANET 2.3.5, so check 1 compares EPyT with epanet-js on 2.3.5 (max 0.0006 m head, 0.07 % flow, 0 values outside tolerance). Check 2 lists 2.2 vs 2.3.5 differences (up to 0.14 m pressure; 2.3 divides SI pressure by the specific gravity 0.998). The mock runs 2.2 (V14-Q6, D-63, D-64).

Version differences (`hyd/data/version-diff.json`): with vs without 10 % changes only pipe lengths – Lakhimpur 357 pipes (+9.64 %), Farrukhabad 475 (+9.59 %), Etawah 336 (+10.01 %); largest pressure change 0.10, 0.12 and 0.41 m. **Etawah (D-70):** the prompt says the two files are identical; they are not. `Etawah_ULB_10.inp` and `Etawah_ULB_without10%.inp` are the identical pair (134,871 bytes, SHA-1 191514bd77bf).

## 5. Street map source and licence

OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0, extracted once per town by `scripts/v14/build-streets.mjs` (720 KB for 5 towns). Labels are drawn in the browser (no font server); the Hindi toggle is greyed because the extract has no Hindi names. Online tiles are Proposed and off (V14-Q5). Attribution is on every map.

## 6. Dependencies

No new runtime package. epanet-js 0.9.0 (MIT) was already there; v1.4 uses its EPANET 2.2 engine. Build / test only: EPyT 2.3.5.4 (EUPL-1.2) and pyproj 3.6.1 (MIT) in a local venv, not shipped. `docs/LICENSES.md` updated.

## 7. Checks run

Run 14-12-2026 against the dev server (port 5199) and the built file:

| Check | Result |
|---|---|
| `pnpm typecheck` | pass |
| `pnpm build` | pass · `dist/UMPESL_WMS_Mock_v1.2.html` 26.8 MB |
| `pnpm smoke` | 294 screens · 0 console / page errors · 3 designed API refusals · 0 dead clicks · 0 broken links · 0 sideways scroll · sandbox ok (the first run found 1 dead click on WEB-M5-15 Playback – an alarm whose jump time equalled the opening time – fixed: the clicked alarm is now marked selected) |
| `node tests/scripts/checks-v13.cjs` | 19 / 19 pass |
| `node tests/scripts/checks-v14.cjs` | **11 / 11 pass**: H1 five models open with `.inp` counts · H2 street layer and attribution · H3 every property for each element type · H4 CSV and Excel export · H5 24 h run through the form completes, 10 random nodes within 0.01 m of the build-time results, time bar changes feature-state, step < 100 ms · H6 Control Room 403, audited · H7 bundled `.inp` reaches "Submitted for approval", broken `.inp` shows line 4 (202) and line 10 (203) errors · H8 compare shows Lakhimpur and Farrukhabad changes and the Etawah identity (D-70) · H9 no edit, what-if or control action enabled · H10 GIS ↔ Model map keep place and zoom · H0 no console errors |
| Single-file build from disk (headless Chromium) | GIS map simulation drawer solves 24 h; Model map and Versions open (runs use the page-thread fallback) |
| MODEL_QA.md | all 8 models pass |

Two fixes came out of the checks: the GIS map now keeps a `?c=` view instead of fitting the whole network on first load (H10), and seeded runs are solved automatically when chosen on the Model map.

## 8. What could not be done, and why

- **Online tiles and satellite** stay Proposed and off: no OSM-policy-compliant tile source or licence is agreed (V14-Q5), and no proprietary services may be used.
- **3D simulation, network editing (M4-12), what-if (M4-13), live calibration, fire flow, pump optimisation, water quality**: Phase 2 / not in Phase 1; shown greyed.
- **Live values** exist only for Jhansi and only 08-12-2026 06:00 to 10-12-2026 06:00 IST (the demo data); other ULBs have no mapped sensors (D-73).
- **Before screenshots** of the old hydraulic pages: none were taken in v1.3, and the pages were replaced in place.
- The single-file build (`dist/UMPESL_WMS_Mock_v1.2.html`) opened from disk cannot start the module worker (Chrome refuses a module worker from a `blob:null` URL), so runs there use the page thread and the page pauses for the length of a run (under a second for the delivered models). The EPANET 2.2 WebAssembly is therefore embedded twice (worker and fallback, about 0.35 MB each); the single file grew from 25.1 MB (v1.3) to 26.8 MB, mostly from the model data and street extract.
- The prompt's claim that the Etawah files are identical could not be kept: it is wrong (D-70).

## 9. Files touched

New: `src/wms/modules/hyd/{Shell,ModelMap,Inspector,Tables,Panels,SimPages,Versions}.tsx`, `hyd/{data,modelGeo,symbols,runs,exports,engine,engine22.wasm,geo,inp,view,sim.worker,simClient,simLocal,simRun,summary}.ts`, `hyd/data/*`, `src/wms/modules/ghm/{BasemapPicker.tsx,streets.ts,streets/*}`, `src/wms/v14.css`, `mock/msw/handlers/sim.ts`, `mock/simResults.ts`, `scripts/v14/*`, `tests/scripts/{checks-v14,shots-v14}.cjs`, `docs/v14/*`.

Changed: `src/wms/modules/hyd/Hyd.tsx`, `ghm/{GisMap,EpsRun}.tsx`, `dtw/{Dtw,TwinMap}.tsx`, `src/wms/spec/notes.ts`, `src/wms/dev/V12Controls.tsx`, `src/wms/v13.css`, `src/main.tsx`, `mock/{hyd,db,v12}.ts`, `mock/msw/handlers/index.ts`, `vite.config.ts`, `docs/{DECISIONS,OPEN_POINTS,DEMO_SCRIPT,AI_REVIEW_BRIEF,LICENSES}.md`.

## 10. Proposed commit messages (staged, not committed)

1. `feat: Hydraulic model workspace with EPANET .inp models on an offline street map`
   – data pipeline, Model map, inspector, tables, panels, header strip and tabs, offline OSM streets and basemap picker (§1–4).
2. `feat: Run EPANET 2.2 simulations in the browser with run set-up, results and run compare`
   – worker engine and queue, mock simulations API (403 audited), results, Model vs Live, recommendations from runs, GIS map drawer on the same engine (§5, §7).
3. `feat: Model versions with local .inp check, upload for approval and version compare`
   – Versions tab, upload with CRS / preview / GIS mapping, maker-checker, compare with difference map, Etawah finding (§6).
4. `misc: v1.4 checks, screenshots and documentation for the hydraulic model workspace`
   – checks-v14, shots-v14, CHANGES, MENU_MAP, MODEL_QA, MODEL_GEOREF, DECISIONS D-63–D-74, OPEN_POINTS V14-Q1–Q6, DEMO_SCRIPT, AI_REVIEW_BRIEF, LICENSES, Notes panels.
