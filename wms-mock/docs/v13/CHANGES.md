# WMS mock v1.3 – changes

BA prompt v1.3 (Cidroy, Sankarshan B, 13-12-2026). Decisions D-49 onwards in `docs/DECISIONS.md`. Plan: `PLAN.md`. Everything is staged, nothing committed.

## Sources read

| Source | Script | Output |
|---|---|---|
| GIS layers and `.inp` models of the 5 pilot ULBs, boundary folder (`9. Hydraulic Model from Source to Consumer/`) | `scripts/v13/read-gis.py` | `data/gis-inventory.json`, `GIS_DATA_FINDINGS.md` (73 findings) |
| Approval letters per circle (`5. P&IDs of NRW Project/`, scanned – read page by page), folders 10 and 11 | `scripts/v13/read-org.py` | `data/org-sources.json` |
| Tag lists (`8. Tag List …/`, two workbooks) and the Jhansi I/O list | `scripts/v13/read-tags.py`, `scripts/v13/build-master.py`, `scripts/v13/tag-map.py` | `data/tags.json`, `mock/data/tag-list.json`, `TAG_MAP.md`, `data/SOURCES_ORG_TAGS.md` |

Build-time tools: a scratch Python venv (pyshp, pyproj, shapely, openpyxl, pypdf). Nothing of it ships. Consumer layers: only counts per DMA / sub-DMA; consumer numbers are listed by field name only.

## Batch A – real hierarchy (§3)

- 4 circles and 17 ULBs from the letters (D-50); 5 pilot ULBs with the GIS DMA and sub-DMA codes; codes only, `display_name` for later.
- Jhansi consumers 2,957 as in the GIS (759 "DMA not assigned"); DMA-01 balance "Awaiting meter data".
- All seeds, handlers and pages remapped from the invented 15 DMAs (`scripts/v13/remap-dmas.py`); locality names removed from DMA labels; burst story unchanged.
- Master register holds all 915 delivered tag-list rows (D-51); FIT 332 kept, FIT 103 alias; ID clashes listed.
- `SEED_VERSION` s13.

## Batch B – menus by module (§2)

- Main menu by the 8 proposal modules; Settings by Platform + module (D-49). 11 new items, 2 merges, Audit trail to Governance, Mobile apps page.
- No label wraps at 1280 / 1440; groups remembered; active item scrolled into view; breadcrumb Module › Page › Sub-page › Record; ⌘K finds old names.
- `MENU_MAP.md`: 293 screens → 111 menu items, 181 parent pages, 1 shell, 0 retired.

## Batch C – IWA water balance (§4)

- `mock/iwa.ts` (F-01, F-08, F-13, ILI validity), `/admin/wms/iwa`, page "IWA water balance" (boxes, over time, table; side panel; CSV / Excel / PDF), compact card.
- Worked example (Jhansi DMA-02, 07-12-2026): SIV 1,046.00, BAC 781.20, UAC 4.00 → apparent losses 18.24, real losses 242.56, NRW 264.80 (25.32 %).
- Menu: Main menu › 5 · Water balance and NRW › IWA water balance (ADD-09, `/water-balance/iwa`). Viewer: no menu item, 403 page, 403 API (checked).
- DMA balance (WEB-M5-02) shows the compact IWA card from the same calculation instead of its own 4-row sketch.
- Boxes not split in Phase 1 are hatched: "Not split in Phase 1 – included in <parent>". Flags carry an icon and a word, not only a colour.
- ILI shows "Not valid" with the reason for every pilot DMA (< 3,000 connections).
- Jhansi DMA-01: "Awaiting meter data" (its connections are not yet assigned to the DMA in the GIS, V13-Q7).
- Jhansi DMA inlet meters are now the delivered FIT 101 and FIT 102; the v1.2 mock IDs FIT 210, 220, 501 and 701 are kept as aliases. FIT 332 stays the DMA-03 master ID.
- Invented site names (Civil Lines, Sipri, CPP-07) are replaced with names from the tag lists or marked "(demo site)".
- Seed s13c.
- Screenshots: C-iwa-boxes, C-iwa-side-panel, C-iwa-over-time, C-iwa-table-week, C-dma-balance-compact, C-iwa-390.

## Batch D – audit trail (§6)

- `mock/audit-trail.ts` (sanitise, mask, hash chain, wrapper for every mutation) and `mock/msw/handlers/audit.ts` (list with filters, verify, client events).
- Governance › Audit trail (WEB-M1-20): filters for user, role, type, ULB, result and dates; "Chain verified" with "Verify again"; entry drawer with Details, Changes and Timeline tabs; CSV and Excel export, which is itself logged.
- History button on every console page the user can edit; "Last changed by" on settings pages.
- Checked: Viewer 403; ULB Admin sees Jhansi only; Control Room sees masked data ("98•••••221"); the chain still verifies after a new entry.
- Seed s13d. Screenshots: D-audit-trail, D-audit-entry-changes, D-audit-entry-timeline, D-history-drawer.

## Batch E – GIS and hydraulics, 2D and 3D (§7)

- Data: `scripts/v13/build-gis.py` and `scripts/v13/run-models.mjs` write `src/wms/modules/ghm/data/<ulb>.json`, `<ulb>[.without10].model.json`, `index.json`, `version-compare.json` and `jhansi-id-map.json`. Notes are in `docs/v13/GIS_BUILD_NOTES.md`.
- All 8 models solve. Bareilly, Lakhimpur and Farrukhabad give EPANET warning 5 ("valves cannot deliver enough flow") at the pump-discharge FCVs; this is shown on the model.
- Jhansi re-keyed to `Jhansi_SourceToEnd.inp`: 689 pipes, 591 nodes, 2 tanks, 3 pumps, 15 control valves. All twin sensor nodes kept their IDs.
- Farrukhabad: the boundary folder's "DMA-1..4" polygons are the GIS sub-DMAs 1A–1D (V13-Q2 confirmed by the consumer counts).
- GIS map:
  - layer tree with counts and per-layer attribute tables
  - pump and SCADA element inspector
  - cover depth "1.0 m (assumed)"
  - Show 3D
  - online tiles removed
- Model version comparison: "With vs without 10 % pipe length" for Lakhimpur, Farrukhabad and Etawah (Etawah's two files are identical).
- Settings › GIS layers: field dictionary per layer with the raw field name in each ULB delivery.
- Screenshots: E-gis-jhansi, E-gis-lakhimpur, E-gis-attribute-table, E-gis-3d, E-model-length-compare, E-settings-gis-layers-fields.

## Batch F – SCADA viewer, builder and drawings (§5)

- WTP drawings (ADD-10, `/scada/wtp-drawings`): 7 tabs, one per approved Jhansi P&ID sheet. Each tab shows the sheet image (about 140 KB) and its tags from the delivered I/O lists. Sheet 6 has no I/O list (V13-F4).
- Builder (`stlm/PidBuilder.tsx`):
  - redo
  - Versions drawer: maker and checker per version; restore a version as a new draft
  - "Check and submit" for a Design Engineer → approval request; PA or SA approves → published
  - PA publishes but cannot edit (OP-17, OP-71)
- Import drawing wizard (`v13/ImportWizard.tsx`): file (PDF, or DWG marked Proposed) → sheet → tag match against the register → symbols added to the draft.
- Server: `/admin/wms/scada-pages/:id/restore`; diagram `versions` and `pending`; approval kind `diagram_publish`.
- Not done: the M2 engine pages (ULB schematic, site cards) come from `spec/generated/*`. They still carry prototype site names such as "BPS-2 Sipri" and "OHT-7 Civil Lines", and the rules forbid hand-editing those files. Changing `scripts/port-m2-engine.mjs` to map site names through the master register is a follow-up.
- Screenshots: F-wtp-drawings-sheet7, F-wtp-drawings-sheet6, F-builder-versions, F-import-dwg-proposed, F-import-match-tags, F-upload-model-gates, F-builder-de-submitted, F-builder-versions-after-approval.

## Batch G – UX pass and demo controls (§8)

- UI-21:
  - closed for menu pages (title = menu label, extra words in the subtitle)
  - UI-24, UI-25, UI-26, UI-27, UI-28 fixed
  - UI-31 closed by the new menu
  - UI-29 stays open (sign-in gate by design)
- Upload wizard for GIS packages and models (`v13/UploadWizard.tsx`): file → gates 1–7 from the real build → changes → "Submitted for approval".
- Demo controls (`/__demo`, card "v1.3 walkthrough"): run sample GIS upload, model upload and DWG import; Show 3D; inject or remove a late meter push.
- Screenshot: G-iwa-late-push.

## Batch H – checks and report (§9, §10)

- New `tests/scripts/checks-v13.cjs` (13 checks, results in `tests/out/checks-v13.json`): **13/13 pass**.

  | Check | What it covers |
  |---|---|
  | C1 | Every main-menu item opens its page and lights its own item (52 items) |
  | C2 | Every screen has one home: 295 screens = 113 menu items + 181 opened from a parent + 1 shell + 0 retired (`MENU_MAP.md`) |
  | C3 | Circle / ULB / DMA names on 10 pages match the seed |
  | C4 | IWA identities (SIV = AC + WL, NRW = SIV − BAC, WL = AL + RL) hold for every DMA and day; the worked example gives AL 18.24 and RL 242.56 |
  | C5 | A Viewer gets 403 for the IWA page and API and for the audit API, and sees no IWA menu item |
  | C6 | An audit entry appears after a change, History lists it, and the chain verifies |
  | C7 | GIS counts match the source build (Jhansi 689 pipes, 591 nodes, 2,957 points); consumer points carry no personal fields |
  | C8 | The 2D ↔ 3D switch works |
  | C9 | The GIS and model upload wizards reach "Submitted for approval" |
  | C10 | SCADA viewer: ULB → site → back |
  | C11 | Builder maker-checker: DE saves and submits (202), PA approves, published = draft, PA cannot edit (403) |
  | C12 | No pump or valve command anywhere in `src` (SEC-01) |
  | C0 | No console or page errors (expected 401 / 403 refusals excluded) |

- Found and fixed by C1:
  - Opening `/inbox` directly (reload or deep link) went to the sign-in page, because `main.tsx` did not list it as an app path.
  - Pages that are themselves menu items now light their own item, not the parent page they open from (Meter health, Alarm rules and 6 others).
- Gap audit (`npm run gap-audit`): 556 IDs · features 43/43 · **MVP/EXP not in mock 0** · dead clicks 0.
- Final runs: tsc pass · build pass (single file 15.8 MB) · smoke 295 screens, 0 errors, 0 dead clicks, 0 broken, 0 sideways scroll · checks-v12 20/20 · checks-v13 13/13.

### Not done in v1.3

- The M2 engine pages (ULB schematic, site cards, P&ID viewer) still show prototype site names such as "BPS-2 Sipri" and "OHT-7 Civil Lines". They come from `spec/generated/*`, which may not be hand-edited; the fix belongs in `scripts/port-m2-engine.mjs`.
- Reading DWG files is Proposed (V13-Q8). The import reads the tags from the PDF text layer.
- `three.js` was not needed: MapLibre fill-extrusion covers the 3D view.
- Instrument card → back with zoom kept is checked by hand only (the M2 viewer keeps its zoom in the engine state); C10 covers ULB → site → back.
- 768 px layouts for the SCADA viewer and GIS map were checked by eye, not in the automated checks.

### Proposed commit messages (stage only; the developer commits)

1. `feat: menu grouped by the eight PRD modules with breadcrumbs and mobile app previews` (Batch A+B)
2. `feat: real circles, ULBs, DMAs and tag list from the UMPESL data` (Batch A+B data)
3. `feat: IWA water balance page with flags, views and exports` (Batch C)
4. `feat: audit trail with hash chain, diffs, masking and History on editable pages` (Batch D)
5. `feat: GIS workspace and hydraulic models rebuilt from the WMS delivery with 3D view` (Batch E)
6. `feat: SCADA layout versions, maker-checker publish, drawing import and WTP drawings` (Batch F)
7. `cr: v1.3 UX pass and demo controls` (Batch G)
8. `fix: inbox deep link and active menu item for pages that are menu items` (Batch H)
9. `misc: v1.3 checks, demo script and report` (Batch H)

Everything is staged together. Splitting into these commits needs `git add -p` by file group (see the file lists per batch above).


## SCADA rework, EPANET and removals (client request 14-12-2026)

Decisions D-59 and D-60; open points OP-72 … OP-75 (OP-02 closed). References: `UMPESL_WMS_M2_DWG_to_SCADA_Import_Mockup.html`, `UMPESL_WMS_M2_SCADA_Prototype.html`, ThingsBoard SCADA and awtscada (ideas only, no code), epanetjs.com and OpenWaterAnalytics/EPANET.

- **DWG import (Proposed · Phase 1 Expansion)** – `src/wms/modules/v13/dwg/` (`dwg.ts` reader and pipeline, `DwgImport.tsx`, `PidCanvas.tsx`, `Diagrams.tsx`); screens M2-070 … M2-075. LibreDWG WebAssembly vendored by `scripts/v13/vendor-libredwg.mjs`; Etawah sample from `scripts/v13/build-dwg-sample.mjs`. New API: `GET/POST /admin/wms/scada-pages`, `GET /admin/wms/scada-pages/:id/live`; diagrams carry `ulb_id`, `source`, `underlay`, `paths`, `dwg_import`; single diagrams are scope-checked.
- **Diagrams library** (M2-065) is now a React page: source badge, status, edit, view live.
- **Builder** (M2-076 … 085): any diagram id, drawing underlay and DWG pipes, pipe medium, symbol size, ULB tag register for imported diagrams, Diagram JSON drawer, "Import from DWG"; the PDF import wizard is removed.
- **Site P&IDs** (ADD-11, `/scada/site-pids`) replaces WTP drawings in the main menu.
- **EPANET in the browser** – `src/wms/modules/ghm/EpsRun.tsx` on Simulation results (WEB-M4-12, SRS-M4-024); models from `scripts/v13/bundle-inp.mjs`. `epanet-js` moved from dev to runtime dependencies.
- **Removed** – WTP drawings (ADD-10), Mobile apps (ADD-08), operator app, consumer app, citizen portal, portal content (WEB-M8-07), M2-101; `src/wms/mobile/`, `src/wms/portal/`, `tests/scripts/step8.cjs`. Flow tours for consumer, field and portal removed; new tour "DWG drawing to SCADA P&ID".
- **Checks** – `checks-v13` C13 (DWG import), C14 (Site P&IDs), C15 (EPANET run, CR refused), C16 (removals). Gap audit status "Removed by client decision (D-60)".

## Admin shortcuts and GIS update (client request 14-12-2026)

Decisions D-61 and D-62.

- **Add or upload (D-61)**: `src/wms/shell/AdminAdd.tsx`, in the breadcrumb row of every main-menu page, for Super Admin, Project Admin and ULB Admin only. It opens the Settings page or dialog that owns the page's data, for example on the GIS map: GIS package upload, GIS layer styles, `.inp` upload, tag-to-GIS mapping. Entries are filtered by the role's edit rights.
- **GIS map (D-62, behaviour from Voltas-main)**: new left-panel tabs Layers, Style, Filter and Checks; "Print map"; Source-to-end trace with Downstream / Upstream / Path to source; service connections layer; flow arrows in Simulation results and Pressure heatmap; clickable DMAs; hover tips; material classes normalised ("DI K7" = "DI-K7" = "DI K-7"). The logic is in `ghm/gisTools.ts` (pure functions) and the panels are in `ghm/GisPanels.tsx`.
- **Data check findings (Jhansi)**: 54 dead ends without demand, 25 service points far from the main or with a guessed link, 17 nodes outside the zone boundary. No duplicates, broken links or islands in any of the 5 towns.
- **Checks**: `checks-v13` C17 (admin shortcuts) and C18 (GIS tools). `step5.cjs` now expects 689 Jhansi pipes (the v1.3 data); the old count of 663 was out of date.
