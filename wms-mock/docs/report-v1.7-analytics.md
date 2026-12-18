# Reports and Analytics – BA prompt v1.7, final report (18-12-2026)

Prompt: "UMPESL WMS clickable mock: Reports and Analytics module, build prompt v1.7" (Cidroy, relayed by Shanky on 18-12-2026).
Review against PRD v2.4.1 and earlier decisions: `docs/audit-v1.7-analytics.md`. Decisions: D-161…D-166 in `docs/DECISIONS.md`.
Note on names: the repository already had a "v1.7" (Shanky's feedback round of 15-12-2026, `docs/v17/`). This prompt's files use the suffix `-v1.7-analytics` or `an17`.

## 1. What was built

| Prompt § | What | Where |
|---|---|---|
| §2 | Audit: conflicts C1–C8, inventory, wrong visuals, role leaks (none found), coverage gaps, plan | `docs/audit-v1.7-analytics.md` |
| §3 | Menu: **Analytics** (Overview + 9 topic pages, greyed Phase 2 rows Control room view, AI executive summary, Economic level of leakage) and **Reports** (library, runs, builder, exports, energy/billing/water-quality dashboards). Global filter bar kept in the URL (ULB, area, period presets incl. custom, compare with previous / last year / target, granularity, volume unit) with **Share link** | `src/wms/spec/registry.ts`, `modules/an/viz.tsx` (`useFilters`, `FilterBar`) |
| §4 | Visual rules: one question per visual; status, sequential, diverging and fixed per-entity colours as tokens (light and dark); honesty markers Indicative (< 90 % completeness), Includes estimates, Not measurable (never 0), gaps as gaps, forecast band and MAPE, "not computed", flag-gated "Not yet available". Each panel: question title, unit, legend only with 2+ series, ⓘ formula, tooltip, target line, ⋯ menu (table view, CSV, PNG, copy link), Indian number format | `viz.tsx`, `tokens.css` (`--seq-*`, `--div-*`, `.an-*`) |
| §5 | Components: KpiTile, KpiRow, ChartPanel, MapPanel (legend, scale bar, north arrow, data date inside the SVG), AnalyticTable (rank, totals, data bars, status, sort, column chooser, CSV, sparkline column), Bullet, InsightStrip ("Rule-based, not AI"), EChart option builders (line, bar, stacked/100 %, waterfall, scatter with trend, heatmap, calendar, box) | `modules/an/viz.tsx`, `modules/an/MapPanel.tsx` |
| §6.1 | Overview (ADD-13): filters, insights, 8 KPI tiles with sparklines and deltas, NRW by ULB (sorted, target), DMA map with metric switch, 13-month NRW with last year and 15/10 % lines, supplied vs billed, ULB scorecard; the module sections of D-158 stay below | `modules/an/Overview.tsx`, `modules/dap/Analytics.tsx` |
| §6.3–6.14 | ADD-14 Water balance and NRW (balance, MNF, leak likelihood EXP, loss events), ADD-15 Supply and service levels, ADD-16 Network maps, ADD-17 Water quality, ADD-18 Energy (EXP), ADD-19 Billing, ADD-20 Service operations, ADD-21 Data quality, ADD-22 Forecast and anomalies | `modules/an/Pages.tsx`, `/analytics/*` |
| §7 | Report library with 12 templates (the prompt's 10 plus monthly NRW and water quality), **Open** → ADD-23 report document (cover strip with scope logo, sections from the analytics API, Generate PDF A4 portrait or landscape), Run now, Schedule. Scheduler (M8-10, EXP): WMS users only, pause/resume, "Sent reports (demo)" log. Builder (WEB-M8-11, EXP) in five steps with a live preview | `modules/an/ReportDoc.tsx`, `modules/an/Schedules.tsx`, `modules/dap/Reports.tsx`, `mock/seed/dap.ts`, `handlers/dap.ts` |
| §7 PDF | Portrait/landscape, cover strip with the CA-15 scope logo, "Data to" and masking note on every page, page numbers, long tables split over pages with the header repeated | `src/wms/lib/pdf.ts`, `ui/PdfButton.tsx` |
| §8 | 13 months of deterministic demo data with the stories (see D-161) | `mock/analytics.ts`, `mock/formulas.ts`, `handlers/analytics.ts` |
| §9 | Roles: Viewer never gets NRW (menu, page, API, report document); Supplier and Field engineer have no analytics; billing for SA, PA, UA, MG | `mock/access.ts`, `handlers/analytics.ts` |
| §11 | Tests (below) | `tests/scripts/formulas-v17.cjs`, `tests/scripts/checks-an17.cjs` |

## 2. Kept against the prompt (D-165)

- Commits per batch to `wms-mock-v1.7` and `main` (Shanky's instruction) instead of "stage only".
- Project Admin keeps personal data (OP-39/52) although §9 names SA and UA only.
- No axe-core (new dependency); the v1.6 accessibility smoke and `responsive-v16` remain the checks.
- AI summary (M8-11) stays Phase 2; insights are rule-based and say so.
- Module pages stay in their groups (D-49); the Analytics pages link to them.

## 3. Tests

| Script | Result (18-12-2026) |
|---|---|
| `formulas-v17.cjs` (no browser) | 18/18 – F-01, F-04, F-06, F-07, F-10, F-11, F-12, F-39, F-40, F-43, F-44, F-48, F-49, F-50 against the PRD worked examples, plus "not computed" cases |
| `checks-an17.cjs` | 11/11 – menu, overview and drill, honesty markers, share link, DMA drill, PDF (portrait, landscape, data date), roles (VW, FE, CR), EXP flags, scheduler, formulas, no page errors |
| `checks-v18.cjs` | 16/16 (V18-15 now reads the two menu groups) |
| `checks-v13.cjs` | 19/19 |
| `reqs-unit.cjs` | 10/10 |
| `step7b.cjs` | stops at its first dashboard step ("Open complaints" button removed in the v1.7 dashboards, before this prompt); its report-run steps checked by API: RPT-01 201, RPT-06 409 (placeholder) |
| `smoke-v12.cjs` | see CLAUDE.md §9 |

Screenshots at 1366, 1024 and 390 px: `docs/screens-v1.7/`.

## 4. Known differences and open points

- Analytics figures come from `mock/analytics.ts`; module pages still use their own seeds, so a module page and its Analytics page can show different numbers for the same DMA. Moving every module to the analytics generator is a larger change and was not asked.
- UPJN monthly and quarterly formats are not supplied: previews show a proposed layout, Run now is refused.
- Sending of scheduled reports is simulated; the sent log is built from the schedules and the demo clock.
- PDF text uses the standard Helvetica font (WinAnsi): ₹ prints as "Rs", ≥ as ">=".
