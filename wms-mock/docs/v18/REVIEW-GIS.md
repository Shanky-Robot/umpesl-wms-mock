# v1.8 – GIS and hydraulic modelling prompt (M4-01..36): review against PRD v2.4.1

Prompt received 17-12-2026. Checked against PRD M4-01..M4-36, U-2, U-4, W-19..W-23, W-43..W-45, PRD 11 (G1–G7, H1–H9) and earlier decisions (OP-26: only the Jhansi model balances; D-60). Nearly all screens existed from step 5 and BA v1.3–v1.6.

| Item | PRD | Verdict | Result |
|---|---|---|---|
| GIS map with layers, DMA / Sub-DMA, valves, tanks, plants, SCADA points, basemap picker, attribute table | M4-01, M4-04, M4-36 | Valid | Done before (`/gis`). |
| Approved and actual (as-built) model as separate layers, one at a time, neither overwriting the other | M4-01, M4-25, 16.3.2 | Valid | **Added** "Network shown: Approved model / Actual (as-built)" toggle and the source banner "Source: GIS v7 · Model Approved v7 · Neither overwrites the other". Actual hides modelled values (D-135). |
| Flow unit m³/h by default, switch to L/s, L/min, ML/day | M4-18, H3 | Valid | Map showed L/s only. **Added** the unit selector (per user, kept in the browser) for pipe, pump and service-point flows (D-136). |
| Consumer-to-pipe link; pipe popup shows how many consumers it serves | M4-19 | Valid | Consumer popup was done. **Added** "Consumers served" on the pipe popup. |
| Map filters with saved filter sets | M4-08 | Valid | Filters were done. **Added** saved filter sets (save, apply, delete) (D-137). |
| Diameter styling; pressure filter, default range 0–70 m | M4-33 | Valid | Diameter styling done. Pressure filter was "at or below" only; **changed** to a 0–70 m range with quick picks. |
| Valve isolation trace: pick a valve, highlight, list and count affected connections; topology only, no command | M4-32, SEC-01 | Valid | Trace worked from a pipe with a count. **Added** start from a valve, the affected-connection list with CSV export and the badge "Topology trace only · No valve command" (D-138). |
| Upload wizard: G1–G7 for every file, H1–H9 for .inp, ID accept/reject, publish disabled until gates pass | M4-02, M4-03, 11.3, 16.3.x | Valid | Gates 1–7 were done. **Added** H1–H9 table for .inp, ID accept/reject step (Next disabled until every change is decided) (D-139). |
| No DXF import; missing .prj read as UTM 44N | M4-03, 5.3 #41 | Valid | **Added** the accepted-format note and a DXF sample that is rejected with the reason. UTM 44N → WGS 84 was already in Gate 2. |
| Latest 5 versions kept; 6th removes oldest unlocked; refused when all 5 are locked | M4-02 | Valid | Lock was done. **Added** the retention rule on model upload, audited (D-139). |
| 3D view in Phase 1, 3D simulation Phase 2 | M4-29 | Valid – label wrong | Map 3D existed but the elevation page said "3D view: Phase 2". **Fixed** the label. |
| Source-to-end trace, version comparison, validation, sensors and calibration (28 days of live data), EPS 6–48 h, heatmaps, recommendations | M4-10, M4-14..17, M4-24, M4-28, M4-30, M4-35 | Valid | Done before. Calibration uses 28 days (`mock/hyd.ts` cal.min_days). |
| Only Jhansi balances | OP-26 | Kept | Other towns still show their model note. |

Check: `tests/scripts/checks-v18.cjs` V18-08.
