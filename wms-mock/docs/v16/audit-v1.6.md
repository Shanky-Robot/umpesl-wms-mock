# Audit of the mock before BA prompt v1.6 (14-12-2026)

Batch 1 of BA build prompt v1.6 (§2). No code was changed for this audit. Base: `main` at commit 0d1e8a4 (mock after prompt v1.5).
Full tables: [audit-v1.6-appendix.md](audit-v1.6-appendix.md) (screen inventory and every PRD/SRS ID).

How it was measured:
- `scripts/gap-audit.ts`: requirement coverage (same data as `/__coverage`).
- `tests/scripts/smoke-v12.cjs`: all 294 screens as Super Admin. Result: **0 console errors, 0 dead clicks, 0 broken links, 0 sideways scroll**, 3 designed API refusals, sandboxed single file OK, phone tabs and table cards OK.
- `tests/scripts/audit-v16.cjs` (new): primary buttons per view, tables without a toolbar, date formats, forbidden command labels, icon buttons without a name, and role checks (VW and NRW, FE and Acknowledge, unmasked mobiles per role).
- `scripts/v16/audit-report.mjs` (new): writes the appendix.

## 1. Screen inventory (summary)

| | Count |
|---|---|
| Screens in the registry | 294 (271 from v1.2 + 23 added) |
| Removed by client decision D-60 (operator app, consumer app, portal) | 49 |
| Live screens | 245 |
| Interactive (React page on the mock API) | 153 |
| Static (v1.2 content or Module 2 engine page with the generic interaction layer) | 92 |
| Broken | 0 |

W-numbers: the v1.2 screen registry does not carry W-numbers. Batch 8 adds them to the registry from SRS v1.3 Table 37.

## 2. Requirement coverage

| Status | PRD v2.4.1 | SRS v1.3 |
|---|---|---|
| Interactive (incl. linked) | 239 | 177 |
| Static (incl. linked) | 35 | 23 |
| Removed by client decision D-60 | 13 | 10 |
| Phase 2 placeholder | 11 | 10 |
| Back-end only | 37 | 1 |
| Missing (MVP or EXP) | **0** | **0** |

MVP/EXP IDs that are only **Static** today (batch 5 makes them interactive): AR-01, AR-03, AR-04, CA-04, M1-07, M3-01, M3-02, M3-04, M3-08, M3-09, M3-11, M3-12, M3-18, M3-19, M4-07, M4-22, M7-07, TP-03, TP-32, TP-33, TP-35, TP-43, TP-46, TP-51, TP-52, SEC-09, AV-03.

IDs removed with the apps and portal (D-60): M1-03, M3-11 (consumer view), M8-08, M8-09, M8-14, TP-05, TP-26, TP-29, TP-30, TP-31, TP-44, AR-11 and the SRS rows for them. **v1.6 §7 asks for these apps again – see conflict C-1.**

The 98 PRD IDs with no wireframe in SRS Table 37: each already has a screen or a Back-end-only reason in the appendix; batch 8 adds the proposed W-placement to the registry.

## 3. Dead controls

None found by the crawl (up to 8 visible buttons per screen are clicked). Not covered by the crawl, checked by hand in batch 2: overflow menus, row icon buttons beyond the first 8, and drawer footers. One icon button without a name was found (M2 engine).

## 4. Inconsistencies

| Finding | Screens | Fix in batch |
|---|---|---|
| More than one primary button in a view | 15: M2-043, M2-046…049, M2-053, M2-059, M2-062, M2-067…069, M2-084, SHR-06, WEB-M3-04, WEB-M4-17 (mostly the page action repeated inside an open panel) | 2 |
| Table without a search/filter/export toolbar above it | 108 views (small detail tables included) | 2 (DataTable everywhere a table lists records; detail tables stay plain) |
| Dates with month names instead of DD-MM-YYYY | 10: WEB-M1-02, M1-13, M1-15, M3-10, M4-18, M5-01, M5-02, M5-03, M8-14, M8-15 | 2 |
| ISO dates (YYYY-MM-DD) on screen | 0 | – |
| No page title (h1) | 24 (sign-in, print and full-screen task pages, M2 engine pages) | 2 |
| Different button styles for the same action | Module 2 engine pages use the prototype's buttons; React pages use `ui-btn` / Medusa `Button` | 2 |
| Empty / loading / error / no-permission / stale states | Present on React pages through `useApi`, `Loading`, `ErrorBanner`; the standard error does not show `requestId` on every page | 2 |

## 5. Rule checks

| Rule | Result |
|---|---|
| SEC-01 no command buttons | **Pass**: no Start/Stop/Open/Close/Setpoint/Write/Reset PLC button on any screen |
| SEC-19 received values not edited | Pass on the screens crawled; batch 9 adds a dedicated test |
| AR-05 Viewer never sees NRW | **Pass** in data (handlers). The Viewer still sees the menu item "NRW overview" and a no-permission page; v1.6 §4.1 says the menu shows only items the role may open → batch 2 |
| AR-06 Field Engineer cannot acknowledge | Acknowledge is **hidden** for FE; v1.6 §3 asks for a **disabled** button with the tooltip "Field Engineers cannot acknowledge alarms (AR-06)" → batch 3 |
| AR-03 masking | Unmasked mobiles on Consumers: UA 25 (allowed); MG, DE, CR, VW 0. The mock also unmasks for a user with the personal-data grant (OP-52, Shanky 12-12-2026) – see conflict C-3 |
| AR-04 export | `DataTable` shows Export to every role that sees the table (no grant check); v1.6 wants it hidden without the grant → batch 3 |

## 6. Configuration gaps (v1.6 §6 and Appendix B)

Settings today: 43 items in 13 groups (General, Project, Access, Notifications, Monitoring and logging, Data, then one group per module).

| v1.6 asks for | Today | Gap |
|---|---|---|
| Settings hub: searchable card grid in 8 groups, last change and pending count per card | "Configuration home" page (`/settings`) | Rebuild as the hub (batch 4) |
| Default and source, Reset to default, View history, Submit for approval, ULB override chip on every setting | History buttons on many pages (v1.3); defaults shown on Thresholds; no Reset, no override chip | Shared `SettingRow` (batch 4) |
| Thresholds, units and rates: every Appendix B row, 11 groups, per-ULB override | Thresholds and rates page | Check every Appendix B row and add the missing ones; per-ULB override |
| Tank geometry (CA-13) | No screen of its own found (React pages); the Module 2 site wizard may hold part of it | Own screen with live checks and chart (batch 4) |
| Recommendation rules R1–R8 (W-36) | Rules page has alarm and loss rules | Add R1–R8 |
| Alarm rule editor: Test-run on last 7 days, deadband 0.5 %, on 30 s / off 60 s | Rules page; test-run not on every rule | Complete (batch 4) |
| Calculation reference (F-01…F-50) | Not present | New page (batch 8) |
| Configuration export / import with diff and "re-issue" credentials | Export page only | Add import with diff (batch 4) |
| PLC credentials: shown once, rotate with 90-day reminder, test push with 429 | Data sources pages (Module 2) | Add rotate reminder; check shown-once |
| Meter vendor adapters: test with sample payload | Meter vendors page | Add sample payload decode |
| Tariff with backdated re-bill preview | Billing pages | Preview of re-bill impact (batch 5) |
| Site templates (tubewell, OHT, CWR, CPP, AZP, BPS, WTP) | Sites wizard | Template library |
| System health with certificate expiry and P11 support grant | System health page | Add certificate expiry |

## 7. Conflicts with wms-mock/CLAUDE.md and earlier decisions (prompt §0.1: stop and ask)

| # | v1.6 says | Current mock / decision | Proposed handling |
|---|---|---|---|
| C-1 | §7 "Apps and portal": staff mobile app, consumer app, citizen portal in phone frames | Removed by client decision D-60 (14-12-2026) | **Decided by Shanky 14-12-2026: keep them removed.** Those IDs stay "Removed by client decision" on Coverage |
| C-2 | §0.2, §13: stage only, never commit | Shanky asked for pushes to GitHub (11-12 and 14-12-2026) | Default: one commit per batch with the §13 message, pushed to a separate branch `wms-mock-v1.6`; `main` unchanged until Shanky says merge |
| C-3 | §3 masking: full personal data only for SA and UA | Shanky's decision OP-52 (12-12-2026): other roles see full details only when granted on the user | Keep the decision; log as a disagreement |
| C-4 | §5.2 PA "everything inside own project"; P&ID builder listed under DE | Shanky's decision OP-17: PA builds and publishes diagrams | Same result; no change |
| C-5 | §4.1 sidebar order: Overview, SCADA, Meters & Billing, GIS & Model, Water Balance & NRW, Alarms, Assets & Work, Energy, Reports, Settings | D-49 (BA prompt v1.3) numbered module groups "1 · Consumers and meters"… | Follow v1.6 (newer BA prompt); log as D-100 |
| C-6 | §5.8 viewports 1440 / 1366 / 1024 + 10-inch / 390 | Viewport switcher 1440 / 1024 / 768 / 390 | Follow v1.6 |
| C-7 | Sources: SRS v1.3 | Shanky attached SRS v1.2 text with this prompt; the repo has v1.3 extracts (`docs/inputs/`) | Use v1.3 (the repo copy); v1.2 only where v1.3 is silent |
| C-8 | Approval expiry (PRD 15.2 fixed) | OP-14: 72 h default, custom duration or date | Keep the decision |

## 8. Batch plan (prompt §13) and files touched

| # | Batch | Main files | Est. files |
|---|---|---|---|
| 1 | Audit (this file) | docs/v16, tests/scripts/audit-v16.cjs, scripts/v16 | 4 |
| 2 | Shared components, page anatomy, button system, states | ui/kit.tsx, modules/shr/kit.tsx, shell/*, tokens.css, the 15 + 10 screens above | 40–60 |
| 3 | Data layer: `permissions.ts` matrix used by UI and MSW, standard errors with requestId, error injector, audit before/after, demo clock | mock/permissions.ts, msw/util.ts, handlers/*, DemoControls | 30–40 |
| 4 | Settings hub and configuration screens | modules/cfg/*, handlers/cfg.ts, seed/cfg.ts | 20–30 |
| 5 | Module screens (one commit per module) | modules/* for M1–M8 | 60–100 |
| 6 | Trends and three-graph electrical views (largely present since v1.2; align to v1.6 tables) | modules/graphs, ena | 8–12 |
| 7 | Responsive and accessibility (1366, 10-inch tablet, axe) | tokens.css, ui.css, shell | 10–15 |
| 8 | Registry with W-numbers, ReqChip, Coverage, Calculation reference | src/requirements/registry.ts, dev/CoveragePage | 8–12 |
| 9 | Tests (permission, read-only, received values, maker-checker, scope, formulas, settings, registry, axe, screenshots) | tests/scripts/checks-v16.cjs | 5–10 |
| 10 | Docs (CLAUDE.md, report-v1.6.md, DECISIONS) | docs, CLAUDE.md | 6 |
