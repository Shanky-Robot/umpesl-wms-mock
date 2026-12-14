# Proposed commits – mock v1.2

The repository's CLAUDE.md says Claude stages files and the developer commits (DECISIONS D-01), so nothing has been committed. Branch `mock-v1.2` is unborn: everything not git-ignored is staged together.

If you want one commit per batch as prompt §0.4 asks, first commit the untouched v1.1 tree as a baseline, then commit the batches. The file lists below say which batch each file belongs to. To commit everything at once, use the "All batches" message.

## All batches (one commit)

```
feat: mock v1.2 – GIS/HYD/DTW split, Digital Twin and forecasting, instrument and electrical graphs, coverage

- Hydraulic model pages (WEB-M4-21/22/23) and interactive M4-07/08/11/13/14, ADD-06
- Digital Twin pages WEB-DTW-01…14, interactive Forecasts (WEB-M5-14) and Playback (WEB-M5-15), twin links
- Instrument graphs, electrical three graphs, alerts EN-04/EN-05/R3/M2-16, datasheet library (ADD-05)
- 10 static screens made interactive, pump run status (ADD-07), dashboard twin cards
- Responsive layout and viewport preview, Demo controls v1.2, /__coverage, v1.2 checks
- Gap audit, smoke and acceptance scripts; single-file build dist/UMPESL_WMS_Mock_v1.2.html

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

## Per batch

| Batch | Message | Main files |
|---|---|---|
| 0 | `misc: gap-audit script, prompt v1.2 feature list and stack notes` | scripts/gap-audit.ts, scripts/prompt-v12-items.json, docs/STACK_NOTES.md, docs/gap-before.csv, .gitignore |
| B | `feat: split M4 into GIS and Hydraulic model; HYD pages and settings` | mock/screens-added.json, mock/screens-overrides.json, src/wms/spec/registry.ts, src/wms/shell/Shell.tsx, mock/access.ts, mock/hyd.ts, src/wms/modules/hyd/Hyd.tsx |
| C | `feat: Digital Twin and Forecasting module with links from related pages` | scripts/make-twin-data.mjs, src/wms/modules/dtw/*, mock/v12.ts, mock/seed/ops.ts, mock/db.ts, aln/Alarms.tsx, wbn/Loss.tsx, wbn/Balance.tsx, acw/Assets.tsx, ghm/GisMap.tsx |
| D | `feat: instrument graphs, electrical three graphs and the datasheet library` | src/wms/modules/graphs/*, ena/Energy.tsx, aln/Alarms.tsx (electrical alerts) |
| E | `feat: make static GIS, water balance and admin screens interactive` | src/wms/modules/v12/Interactive.tsx, src/wms/modules/v12/PumpSchedule.tsx |
| F | `cr: twin and forecast cards in the dashboard catalogue` | src/wms/modules/dap/cards.tsx |
| G | `feat: responsive layout and viewport preview` | src/wms/v12.css, src/main.tsx, src/wms/shell/Shell.tsx, src/wms/modules/shr/kit.tsx, src/wms/dev/V12Controls.tsx |
| H | `misc: coverage page, v1.2 checks, smoke test and single-file build` | src/wms/dev/CoveragePage.tsx, ChecksPage.tsx, checks-v12.json, coverage.json, DemoControls.tsx, App.tsx, mock/req-screen-map.json, tests/scripts/smoke-v12.cjs, tests/scripts/checks-v12.cjs, scripts/copy-single-file.mjs, package.json, docs/*, CHANGELOG.md |
| fix | `fix: unique alarm IDs in the seed` | mock/seed/ops.ts, mock/db.ts |
