# Report: BA build prompt v1.6 (14-12-2026)

Branch `wms-mock-v1.6` (from `main` 0d1e8a4). One commit per batch, as Shanky asked on 14-12-2026 (D-104). The prompt text is in [v16/UMPESL_WMS_Mock_v1.6_Build_Prompt.md](v16/UMPESL_WMS_Mock_v1.6_Build_Prompt.md), the audit in [v16/audit-v1.6.md](v16/audit-v1.6.md).

## 1. What changed, per batch

| # | Commit | What |
|---|---|---|
| 1 | b5bd25a | Audit of the v1.5 mock: screen inventory, requirement coverage, dead controls, rule checks, conflicts C-1…C-8, batch plan. |
| 2 | 18efc7f | Requirement chips and phase badge in every page header (`ui/ReqChips.tsx`), one primary button per view, DD-MM-YYYY everywhere. |
| 3 | 0f9ddd9 | `mock/permissions.ts` role matrix, export grant (AR-04), Field Engineer acknowledge disabled with the reason (AR-06), "inject error on next call" demo flag with request ID, `checks-v16.cjs`. D-100…D-105. |
| 4 | 9fbe9b0 | Settings hub (40 cards in 8 groups, search, locked cards, last change, pending count) and Thresholds with every PRD 15.2 default by group, PRD default column and Reset. Seed s15. |
| 5 | ff1329d, 0414a56, a3b2f2a, 875e963, 31b09e6 | The 33 console screens still on static v1.2 content rebuilt as React pages on the mock API (`modules/v16/Shared`, `Uam`, `Ami`, `GisOps`; handlers `v16uam`, `v16ami`, `v16ops` under `/admin/v16/*`). D-108. |
| 6 | 1b08a9d | Instrument graphs to the v1.6 table: tank bands and days-to-empty, dose per m³, HLT 0–20 m (D-106), graph export follows AR-04 (D-107). |
| 7 | c260fff | 1366 and 10-inch tablet views, 12 px text floor, 44 px touch targets under 1024 px, reduced motion, no sideways scroll on phones. SHR-13 (state patterns) and SHR-15 (layout and accessibility rules with a page checker) are working pages. `responsive-v16.cjs`. |
| 8 | 9030613 | Requirement registry `src/requirements/registry.json` (557 IDs, W-01…W-55, F-01…F-50, 22 defaults) from `scripts/build-requirements.mjs`; chips read it; Coverage page gets wireframes and reasons; new Settings › Calculation reference (ADD-12). D-109, D-110. |
| 9 | (this batch) | `tests/scripts/tests-v16.cjs` T1–T10; `operatingPoint()` for F-35; approval decisions audit before and after values; unnamed dialog close buttons named. D-111. |
| 10 | (this batch) | This report, `wms-mock/CLAUDE.md`, root `CLAUDE.md` (latest: v1.6). |

## 2. Coverage before and after

Counted by `scripts/gap-audit.ts` (same data as `/__coverage`). "Before" is the batch 1 audit of `main` 0d1e8a4.

| Status | PRD before | PRD after | SRS before | SRS after |
|---|---|---|---|---|
| Interactive (incl. linked) | 239 | **275** | 177 | **200** |
| Static (incl. linked) | 35 | **0** | 23 | **0** |
| Missing (not in mock) | 0 | 0 | 0 | 0 |
| Removed by client decision D-60 | 13 | 13 | 10 | 10 |
| Phase 2 placeholder | 11 | 11 | 10 | 10 |
| Back-end only | 37 | 37 | 1 | 1 |
| **Total** | 335 | **336** | 221 | 221 |

PRD total is 336 after TP-55 was added to the requirement list (D-110). Screens: 294 → 295 (ADD-12). Static console screens: 92 → 0.

## 3. Test results (14-12-2026)

| Check | Result |
|---|---|
| `npx tsc --noEmit` (strict) | pass |
| `tests-v16.cjs` (new): T1 permission matrix, T2 read-only guard on 226 console routes, T3 received values, T4 maker-checker with audit before/after, T5 scope by forced URL, T6 formulas F-34/35/36, T7 settings and Reset, T8 registry and Coverage totals, T9 accessibility smoke, T10 30 screenshots, T0 page errors | 11/11 |
| `reqs-unit.cjs` (new, no browser) | 10/10 |
| `checks-v16.cjs` | 14/14 |
| `responsive-v16.cjs`: 110 pages at 1440/1366/1024/768/390 | 0 sideways scroll, 0 text under 12 px, 0 small targets, 0 unnamed, 0 missing alt |
| `checks-v12` / `v13` / `v14` / `v15` | 20/20 · 19/19 · 11/11 · 14/14 |
| `step2.cjs` | pass |
| `smoke-v12.cjs` (295 screens) | 0 errors, 0 dead clicks, 0 broken links, 0 sideways scroll, 3 designed API refusals, sandboxed file OK |

## 4. Screenshots

`docs/screens-v1.6/<screen>-<width>.png`: dashboard, consumers, SCADA live, trends, alarms, IWA balance, GIS, Settings hub, Thresholds, Calculation reference, each at 1366, 1024 and 390 (written by `tests-v16.cjs` T10).

## 5. Proposed items (not in the PRD or SRS as built here)

- `/admin/v16/*` mock endpoints for the batch 5 screens: no SRS 6.3 path exists for them (D-108).
- Dose per m³ line on dosing-pump graphs (batch 6).
- Proposed wireframe placement for 48 PRD IDs that SRS Table 37 does not place (Coverage shows "W-nn (proposed)", D-110).
- Calculation reference as a Settings page, view only, Viewer excluded (D-109).
- Accessibility smoke with an in-page rule set instead of axe-core (no new library, D-111).

## 6. Conflicts resolved

| ID | Conflict | Resolution |
|---|---|---|
| C-1 / D-100 | §7 asks for the staff app, consumer app and portal | Kept removed (Shanky, 14-12-2026, D-60) |
| C-2 / D-104 | §13 says stage only | One commit per batch on `wms-mock-v1.6` (Shanky, 14-12-2026) |
| C-3 / D-101 | §3 clear personal data only for SA and UA | OP-52 kept: SA, PA, UA, others only with a grant |
| C-4 | PA and the P&ID builder | OP-17 kept: PA builds and publishes |
| C-5 / D-100 | Sidebar order | Follows v1.6 |
| C-6 | Viewports | 1440 / 1366 / 1024 / 10-inch / 768 / 390 |
| C-7 / D-105 | SRS v1.2 attached, repo holds v1.3 | v1.3 used |
| C-8 | Approval expiry | OP-14 kept: 72 h default, custom duration or date |
| D-106 | HLT range 2 PSI vs PRD 0–20 m | PRD wins |
| D-110 | TP-55 missing from the requirement list | Added |

## 7. Open questions

All open questions are in `docs/DECISIONS.md` › "Open questions for UMPESL" (1–16) and `docs/OPEN_POINTS.md`. New with v1.6:

1. Confirm the proposed W placement for the 48 PRD IDs without a wireframe (D-110), or give the intended W.
2. Confirm the Calculation reference roles (D-109): should the Viewer see the formulas without the NRW worked examples?
3. The dashboard's "Inflow by DMA" chart draws its three DMA lines in one colour; a categorical palette is not part of v1.6 and is left for a later prompt.
