# WMS mock – role-by-role UX review (v1.7 input)

Date: 15-12-2026. Build reviewed: dev server on port 5199 (v1.6 branch state). Method: signed in as each demo role, ran each role's daily job in Playwright at 1440 × 900 and checked 390 × 844 for CR and FE. Screenshots are in `/tmp/review` (scratch, not in the repo). Read-only review: no file under the repo was changed.

Seed people's names are not repeated here. Roles are named by code.

Codes used below: **SA** Super Admin, **PA** Project Admin, **UA** ULB Admin, **DE** Design Engineer, **MG** Management, **CR** Control Room operator, **FE** Field Engineer, **VW** Viewer. "Owner note N" means one of the product owner's 8 first-impression notes.

---

## 0. Findings that affect every role (read first)

| # | What I saw | Where |
|---|---|---|
| A | **Every role except CR and VW gets the same 13-card ULB dashboard** (SIV, supply hours, alarms, NRW, complaints, forecast, DMAs reporting, inflow chart, NRW by Sub-DMA, tanks, alarm list, complaints by category, water quality). `ulbDefaults()` only has special cases for `VW` (drops NRW) and `CR`. FE, DE, MG, SA and PA all land on the same ULB operations page. | `src/wms/modules/dap/cards.tsx` `ulbDefaults()` |
| B | **The project header overlaps the platform logo for every role except SA.** The fixed project header has the class `sb-proj fixed`. `fixed` is also the Tailwind utility for `position: fixed`, so the header jumps to y = 0 on top of `.sb-brand` (UMPESL logo plus the "Demo build" badge). Measured: `.sb-proj` sits at top 0 for CR and at top 56 for SA. | `src/wms/shell/Shell.tsx` line 132 (`className="sb-proj fixed"`), `src/wms/ba.css:24` |
| C | **The phone dashboard keeps 4 columns at 390 px.** Card titles shrink to "Open a…", "SCADA…", "Tanks b…", and the tables are clipped. `DashEditor` has a `narrow` flag, but it is not set at phone width, and the inline `gridColumn: span N` beats any media query. | `src/wms/modules/dap/DashEditor.tsx` lines 71–74, `src/wms/ba.css:35` |
| D | **The same figure differs between pages.** The dashboard card "Open alarms P1 / P2 / P3" shows **4 · 7 · 2** (13). The Alarms console, at the same moment, shows **P1 open 2, P2 open 5, Acknowledged 3** (8 open + 3 acknowledged = 11). The executive table also says Jhansi has 13 open alarms. This breaks the "same IDs, units and values everywhere" rule (§5). | `GET /admin/wms/dashboard/ulb` `alarms_by_pri` vs `/alarms` KPIs |
| E | **The Roles and permissions matrix is wrong for aliased menu keys.** Inbox, Meter health, Installation mapping, Readings and exceptions, Site P&IDs, Alarm rules, Consumption monitoring, Tariffs, Maintenance plan and IWA water balance all show "—" for every role, SA included. Yet all of these pages open. The matrix reads `ACCESS[c][k]` and does not use `permissionsFor(c).menus[k]`, so `KEY_ALIAS` is ignored. | `src/wms/modules/uam/Roles.tsx:22` |
| F | **Requirement chips (`M6-02 M6-03 … W-28`, `TP-19`, `CA-14`) sit in every page header.** They are useful for the BA demo but are noise for operators. On the phone they take 2 rows before any data (the Alarms page at 390 px). | `src/wms/ui/ReqChips.tsx`, `Page` in `modules/shr/kit.tsx` |
| G | **Export is offered to roles without the export grant.** The Export button is on the dashboard for VW, FE, CR, DE and MG. As VW it shows the toast "Export ready · PDF downloaded … Written to the audit trail". `permissionsFor()` sets `can_export` only for SA, PA and UA (or with a grant). | `src/wms/modules/dap/Dashboards.tsx` `exportPdf` / `actions` |

---

## 1. Control Room operator (CR)

**Top tasks.** Watch P1/P2 alarms, acknowledge them within the escalation window, open the site in SCADA, check tank levels before supply hours, raise a work order or loss event, and hand over the shift.

**What works**
- The CR dashboard is the only role-specific default: Open alarms, SCADA live value, Tanks below L band, Complaints, Alarm list, Tank levels, Inflow.
- The Alarms console (`/alarms`) is good. It has P1/P2/Acknowledged/MTTA KPIs, state pills, priority filter, checkbox bulk "Acknowledge selected", "updated 18:30 IST · refreshes every 15 s", and an escalation level on each row.
- Alarm detail (`/alarms/web-m6-02?id=…`) has Acknowledge with an optional note, Close, Report fault, Raise work order, Replay this alarm and Show on twin. The timeline shows escalation to UA, and the rule card shows limits and the escalation chain.
- The SCADA site view (`/scada/sites/OHT2`) is clear. It says "Read-only", shows "PLC online · 3 pushes/s", gives instrument cards with age ("3 s ago") and has a legend. There are no control buttons, as SEC-01 requires.

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| `/dashboard` | The alarm count (4 · 7 · 2) does not match the console (2 P1 open, 5 P2 open, 3 acknowledged). | The operator cannot trust either number. | Make both read one source. Label the card "Open + acknowledged" or show only "Not acknowledged" (the number CR acts on). |
| `/dashboard` | "SCADA live value" is hard-wired to `PIT 301` (`cfg.tag` default). | One fixed tag is not what this operator watches. | Replace it with "Sites with stale or offline PLC" (count plus link), or a pinned-tags strip the operator picks. |
| `/dashboard` Tank levels | The 12 % row is plain black text with "⚠ below L". "L band" is not explained. | This is owner note 6: below the required level should read as red at a glance. | Colour the level cell and a mini bar by band (`--tag-red-*` below L, `--tag-orange-*` near L). Say "Below low level (20 %)" and give the threshold in a tooltip. |
| `/alarms` | The state chip "Open · L2" has no legend. | Operators will not know that L2 means escalated to the ULB Admin. | Write "Open · escalated to UA" or add a tooltip on L1/L2/L3. |
| `/alarms` "Acknowledge selected" | Bulk acknowledge runs at once with no note. The detail page asks for "Note (optional)". | The two paths are inconsistent, and the audit gets an empty reason. | Open the same note field (optional) in a small popover before a bulk acknowledge. |
| `/alarms/web-m6-02` | The breadcrumb reads "Alarms / Alarm detail and timeline (acknowledge, close) / ALM-…". There is a large empty "chart" box that only repeats the rule text. Two "Acknowledge" buttons are visible once the note opens. | The crumb is spec text, and the empty box wastes the first screen. | Rename the crumb to "Alarm" (via `screens-overrides.json`). Draw the tag trend around the alarm time in that box. Hide the header Acknowledge while the note row is open. |
| `/alarms/web-m6-02` "Close" | "Close" sits beside "Acknowledge" with the same style. | It reads as "close this page", but it closes the alarm. | Rename it "Close alarm" and ask for confirmation when the condition is still present. |
| `/inbox` | Clicking "P1 · DMA-03 pressure low" goes to `/alarms` (the list), not the alarm. The rows are not sorted (17:42, 16:20, 15:30, 09:30, 17:10, 13:30). CR gets "Approval needed · Alarm rule change" although CR cannot approve. | The click does not lead to the item, the order is confusing, and the notification leads nowhere. | Deep-link to `/alarms/web-m6-02?id=…`. Sort the rows newest first. Do not send approval notifications to roles without `can_approve`. |
| `/scada` | The page title is "Live SCADA" but the menu item and crumb say "SCADA viewer". The live badge has a blue dot. | The names differ, and the status colour is wrong (live should be green as on the site page). | Use one name. Use the green dot (`b-green`) for live. |
| Phone `/alarms` | Requirement chips, then 4 stacked KPI cards. The first alarm row is below the fold. | CR on a tablet or phone needs the list first. | On phones (< 600 px) put the KPIs in one row of compact counters and hide the requirement chips. |

**Dashboard cards (owner note 7)**

| Card | Actionable for CR? |
|---|---|
| Open alarms P1/P2/P3 | **Yes**, if it shows "not acknowledged" |
| Alarm list | **Yes**: add an inline Acknowledge |
| Tanks below L band / Tank levels | **Yes**, with status colours |
| SCADA live value (fixed PIT 301) | No. Replace with "Stale or offline sites" |
| Open complaints and SLA | Partly. Show only "unassigned" and "over SLA" |
| Inflow by DMA (full width) | No, as the first view. Keep it below the fold or behind "Trends" |

---

## 2. Field Engineer (FE)

**Top tasks.** See today's work orders and the complaints assigned to me, go to the location, record checklist, photos and GPS, update the complaint, and mark the job done for verification.

**What works**
- The Complaint detail (`/complaints/web-m7-04?id=…`) has "Update status", "Add update" and "Raise work order". Personal data is masked (`R**** S****`, `98xxxxxx21 (masked for your role)`, dotted address). The timeline is clear.
- The FE scope defaults to DMA-03, and the lists follow it.
- The FE view of `/complaints` explains the masking in a blue note.

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| `/work-orders/web-m7-11?id=WO-JHS-0031` | **The assignee cannot do anything on their own work order.** The checklist is Unicode text (`☑`, `☐`), not checkboxes. Evidence says "Before — · After —" with no upload. There is no "Start", "Add photo", "Mark done" or "Submit for verification". The only actions are "Verify and close" and "Reject", and those show only when `can_verify` is true. | This is the FE's core daily task, and it is a dead end. Since the operator app was removed (D-60), this page is the only place to do it. | Add the FE actions: tick checklist items (real `<input type=checkbox>`), add a before/after photo (mock file card), "Capture GPS" (mock), spares and time on site, then "Submit for verification". The UA "Verify and close" then has something to verify. |
| `/dashboard` | The FE gets the full ULB dashboard. Supply SIV, NRW 33.8 %, Demand forecast, "DMAs reporting 0 / 1 · 1 incomplete", Inflow, NRW by Sub-DMA and Water quality are not things this person can act on. There is **no card for "My work orders" or "Complaints assigned to me"**. | This is owner note 7. The FE has to go 2 menu levels deep (group "4 · Network, GIS and assets" › Work orders; group "7 · Citizen services" › Complaints). | Give the FE its own default: "My work orders (due today / overdue)", "Complaints assigned to me (SLA left)", "Alarms in my DMA", and "Tanks below low level in my DMA". |
| `/dashboard` | The card title "Demand forecast (…" is cut off by the "ULB-level figure" tag. | The title cannot be read. | Put the scope tag on its own line or as an icon with a tooltip. |
| `/work-orders` | There is no "Assigned to me" filter. Due shows "09-12" with no time and no overdue colour. "EXP" appears 3 times (title badge, chip and menu). | The FE cannot see what is late. | Add an "Assigned to me" pill (the FE default). Show the due time and mark overdue rows in red. Show the EXP badge once. |
| `/complaints/web-m7-04` | Photo and location use emojis (📷, 📍). The coordinates are not a link. | This is inconsistent with the Material Symbols set, and the FE cannot navigate to the site. | Use `<Icon name="photo_camera">` and `location_on`. Link the coordinates to `/gis?at=lat,lng`. |
| `/approvals` (menu Governance › Approvals) | It is always "Nothing is waiting for you." The FE can never approve. | The menu item shows something the role cannot act on. | Show only the "Mine" tab for roles without `can_approve`, or rename it "My requests". |
| Menu | FE sees "3 · Consumption and billing", "5 · Water balance and NRW", "Digital Twin" and "8 · Reports and analytics". | A long menu for a field job. | Collapse the menu for FE to "My work" (Work orders, Complaints, Service requests), Map, Assets and Inbox. |
| Phone `/work-orders/web-m7-11` | The 2-column layout stays at 390 px. The Evidence card wraps "Before — · After —" over 4 lines. | The FE works on a phone. | Stack `.g2` to 1 column below 600 px. |

**Dashboard cards (owner note 7)**

| Card | Actionable for FE? |
|---|---|
| Open complaints and SLA | Only if filtered to "assigned to me" |
| Open alarms / Alarm list | Partly: only the FE's DMA, view-only |
| Tank levels | Partly: only the FE's DMA |
| Supply SIV, Supply hours, NRW, Demand forecast, DMAs reporting, Inflow chart, NRW by Sub-DMA, Complaints by category, Water quality | **No** |
| *Missing:* My work orders, Complaints assigned to me | **Yes**: add both |

---

## 3. ULB Admin (UA)

**Top tasks.** Approve or reject changes (maker-checker), watch NRW by DMA and Sub-DMA, chase complaints over SLA, manage users (CR, FE and VW invites go to approval), and adjust the ULB's threshold overrides.

**What works**
- Approvals (`/approvals`) has a clear subtitle ("You can never approve your own change"). The drawer shows Field / Live value / Requested, "Comment (needed to reject)", and Close / Reject / Approve.
- NRW overview (`/water-balance`) shows ULB NRW, real losses, loss value in ₹ and "DMAs with complete data 2/3". The "Indicative 86 %" data badge is honest.
- Invite user limits the roles to CR, FE and VW, as the rule says.
- Thresholds (`/settings/thresholds`) shows PRD default / Project / Jhansi / In force / Who changes it, with "Use project value" and "Submit for approval". This is good maker-checker framing.

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| `/dashboard` | There is no "Approvals waiting for me" card. The UA learns about approvals only from the bell. | Approvals are the UA's most time-bound job (72 h expiry). | Add an "Approvals waiting (n) · oldest expires in X h" card for SA, PA and UA. |
| `/water-balance` | DMA names are doubled: "DMA-03 DMA-03" in the bars, the table and the buttons. The caption reads "Top 8 of 3". The bars above target are the same blue with hatching. On the dashboard the same 32.5 % is red. | The name is a bug, the wording is odd, and the status colour differs between pages. | Show the code once when code = name. Write "All 3 DMAs" when the count is ≤ 8 (`wbn/Balance.tsx:39`). Use `--tag-orange/red` for bars above target on every page. |
| `/water-balance` trend | The x-axis reads "w1 Nov … w3 … w5 … w2". DMA-01 has NRW "—" but trend "▼ falling". | The axis is confusing, and the trend is shown without data. | Use real week dates. Show "—" for the trend when NRW is not measurable. |
| `/settings/thresholds` | The table is cramped at 1440 px. "Who changes it" wraps per word (SA, / PA, / UA (own / ULB)). "Use project value" wraps by letter. The Jhansi input placeholder is cut to "project v". "pushes/s" breaks. | Hard to read, and this is a form people must get right. | Use a grouped list with one row per setting (name, in-force value, override input, then "who" as a small line), or hide "PRD default" and "Who" behind a row expander. |
| `/settings` (Configuration home) | 41 cards in one long grid. UA sees greyed "Projects and onboarding · Locked" and many "view only for you" cards. Sidebar: 13 groups, 7 of them numbered ("1 · Consumers and meters", "2 · SCADA set-up" …). | This is owner note 8. Too much to scan, and there are cards the role cannot use. | Show the categories first (General, Project, Access, Notifications, Monitoring, Data, then modules), with one category open at a time. Hide areas the role cannot open, or move them into a collapsed "View only" group. |
| `/approvals` drawer | Approve has no confirmation and no summary of the effect (e.g. "Rakesh will become CR in Jhansi"). | This is a sensitive change. | Add a one-line effect sentence above the buttons. |
| Every main page | "Add or upload" floats in the breadcrumb row (`shell/AdminAdd.tsx`). | It reads as page-specific, but it is global. | Move it to the top bar next to Search, or into the user menu. |

**Dashboard cards (owner note 7)**

| Card | Actionable for UA? |
|---|---|
| Open alarms (escalated to UA) | **Yes**: show "escalated to you" |
| Open complaints and SLA (over SLA) | **Yes** |
| NRW (7 days), NRW by Sub-DMA | **Yes**: link to Loss events / MNF |
| DMAs reporting (incomplete) | **Yes**: the next step is "Data quality" |
| Tanks below L | Yes (supply) |
| Water quality (turbidity above 1) | Yes, but the status is hard-coded (see cross-cutting) |
| Supply SIV, Supply hours, Demand forecast, Inflow chart | Context only. Make them smaller or put them below the fold |
| Complaints by category | No (every bar is 14: looks like placeholder data) |
| *Missing:* Approvals waiting | **Yes**: add it |

---

## 4. Design Engineer (DE)

**Top tasks.** Keep the GIS and hydraulic model current, run and compare model runs, check live vs model, triage data-quality flags, and maintain tags, sites and instrument ranges.

**What works**
- The GIS map (`/gis`) has layer counts with "Table" links, Source-to-end trace, Valve isolation, Simulation results, Pressure heatmap, "Show in hydraulic model" and "Open in Digital Twin". Map attribution is offline.
- The Hydraulic model has an EPANET run with playback, "Edit network · Not in Phase 1" greyed (read-only rule kept), and "Live SCADA values vs Model" overlay.
- Data quality (`/scada/data-quality`) has a clear subtitle about how flags affect the water balance, plus an Override action.
- Alarm rules: "New rule" opens a form that says "Saved as a draft; active after approval" (maker-checker).

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| `/settings/thresholds` | **403 · Access denied** for DE. Yet the same page lists "Instrument ranges · Who changes it: DE, SA". | The DE's threshold job is blocked, and the page contradicts itself. | Give DE `thresholds:E` limited to the instrument and pressure rows (others read-only), or move instrument ranges to `/settings/scada/instrument-types`. Update the "Who" column to match. |
| `/alarms/web-m6-03` | The menu matrix gives DE `alarms:V`, but the handler `can_edit` includes DE and "New rule" shows. | The Roles page and the behaviour disagree. | Pick one. Make DE `alarmrules:E` through an explicit key, not `KEY_ALIAS → alarms`. |
| `/hydraulic-model` | No page title (`h1` is empty). Map labels overlap ("Live 24.72 m · 18:30 IST / Model 34.5 m" stacked on each other). FIT 101 shows Live 103.3 L/s vs Model 4.7 L/s with no warning. | Headings matter for accessibility, the labels cannot be read, and the big gap gets no flag. | Add the `Page` title. Use label collision or show values only on hover/zoom ≥ 16. Mark mismatches > X % in orange with "Check calibration". |
| `/gis` | The right panel ("Click a pipe, valve, tank…") takes about 300 px while empty. | The map is small at 1440. | Collapse the panel until a feature is selected. |
| `/dashboard` | DE gets the full ULB ops dashboard. The "Model vs live" card (`twin_model_live`) and data-quality flags are **not** in the default. | This is owner note 7. | DE default: Model vs live, Open data-quality flags, DMAs reporting, Inflow by DMA, NRW by Sub-DMA, Last model run. |
| Menu | Items carry module-code badges ("GIS", "HYD", "DTW") next to the labels. | Noise. The group already names the module. | Drop the code badges from items (keep them in `/__coverage`). |

**Dashboard cards (owner note 7)**

| Card | Actionable for DE? |
|---|---|
| DMAs reporting (incomplete) | **Yes** (data quality) |
| Inflow by DMA, NRW by Sub-DMA | **Yes** (calibration, step test) |
| *Missing:* Model vs live, Open data-quality flags | **Yes**: add both |
| Alarms, Alarm list, Complaints, Complaints by category, Tanks, Supply hours, Forecast, Water quality | No |

---

## 5. Management (MG)

**Top tasks.** Look at project-wide KPIs (NRW vs target, supply hours, complaints over SLA, energy), compare ULBs, read monthly reports and the audit trail.

**What works**
- The Executive dashboard (`/dashboard/executive`) has the right content: water supplied, average supply hours, NRW (supply-weighted, Estimated), complaints over SLA, energy, data uptime, NRW by ULB vs 20 % target, and the ULB comparison table.
- Reports (`/reports`) is a clean list with schedule, latest date and status.
- The audit trail masks personal data for MG, with a note.

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| Sign-in landing | MG lands on `/dashboard` (Jhansi ULB operations), not on the executive dashboard. | Wrong first screen for the role. | Land MG on `/dashboard/executive` when EXP is on. Otherwise land on a ULB comparison. |
| `/dashboard/executive` "Supply hours by ULB (7 days)" | The legend lists 3 ULBs (Jhansi, Bareilly, Etawah), but the table has 5. All lines are the same blue (`--ch-1`). | This is owner note 5. Lines cannot be told apart, and 2 ULBs look missing. | Add a categorical palette `--ch-1…--ch-8` in `tokens.css` (light and dark) and pass a colour index from `LineChart` (`Series.color` is typed `1 | 2` today, `shr/charts.tsx:6`). Show all series in the legend. |
| `/dashboard/executive` NRW by ULB | Every bar is the same blue, with hatching above target. | The status is not shown in colour. | Bars above target in the warning colour, below target in the OK colour, and a target line. |
| `/dashboard/executive` | "Data up to 09-12-2026 18:30 IST" on all 9 cards. The Energy card has about 100 px of empty space. The sticky breadcrumb lets card text show through behind it when scrolling. | This is owner note 3. | Put one "Updated 3 min ago · Refresh now" line in the header, with the date on hover per card. Make the breadcrumb row's background opaque. |
| `/energy` | KPI buttons such as "WTP HSPS 0.34" are disabled for MG but styled as buttons. | They look clickable but do nothing. | Render them as plain stats for read-only roles. |

**Dashboard cards (owner note 7)**

| Card | Useful for MG? |
|---|---|
| NRW vs target, Supply hours, Complaints over SLA, Data uptime, NRW by ULB, ULB comparison | **Yes**: the KPIs to follow up |
| Energy | Yes (EXP) |
| ULB dashboard: Alarm list, Tank levels, DMAs reporting, Inflow chart, Forecast | **No** for MG |

---

## 6. Super Admin (SA) and Project Admin (PA)

**Top tasks.** Projects and go-live, users and invites, roles, feature toggles, approval rules, settings, and the audit trail.

**What works**
- Projects (`/settings/projects`) has a "Needs you" block with real items ("GIS layers failed a check · Review check", "… needs your approval · Review"). The status pills include counts. The table shows progress and the Project Admin per project.
- The Users list, Invite user and Bulk invite follow the Figma design.
- Feature toggles has "Emergency off". Approvals has a configurable default expiry (SA and PA).

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| Every page (SA) | The banner "UMPESL AMRUT 2.0 is UMPESL-run: you keep write access, and every change you make is notified…" sits on every page and cannot be dismissed. | It pushes content down 50 px everywhere and gets ignored. | Show it once per session, dismissible, then as a small "UMPESL-run" chip in the project switcher. |
| `/dashboard` (SA, PA) | SA and PA land on the Jhansi ULB operations dashboard. | Their daily job is projects, users and approvals. | Give SA and PA a project home with "Needs you" (from Projects), approvals waiting, go-live progress per ULB, data uptime and system health. FIGMA_DIFF lists "PA project home" as not built. |
| Sidebar top | Two logos: the UMPESL platform logo with "Demo build", then the project/ULB logo ("JHS" placeholder) with the project name. For non-SA roles they overlap (issue B). | This is owner note 1. | Keep one: the project/ULB logo with the project name. Move the platform logo to the sign-in page and the footer, and "Demo build" to the user menu or the top bar. |
| `/settings/roles` | The matrix is wrong for aliased keys (issue E). | An admin will believe roles have no access to Inbox, Site P&IDs, Alarm rules and so on. | Use `permissionsFor(c).menus[k]` in `Roles.tsx:22`. |
| `/settings` sidebar | The groups repeat the main-menu numbering ("1 · Consumers and meters", "2 · SCADA set-up", … "8 · Reports and energy"). The number 6 is missing in both menus because Digital Twin has no number. | This is owner note 2. The gap (5 → Digital Twin → 7) looks like a bug. | Remove all numbers in `spec/registry.ts` (`main` and `set` arrays and `V13_GROUP_CODE` keys). |
| `/settings/projects` (PA) | PA sees "All 1 · Live 1 · In set-up 0 · Drafts 0" pills, plus "Review". | A full pill set for one project is noise. | For PA with one project, go straight to the project home. |

**Dashboard cards (owner note 7)**

| Card | Actionable for SA/PA? |
|---|---|
| Data uptime, DMAs reporting | Yes (go-live and health) |
| *Missing:* Needs you, Approvals waiting, Go-live progress, System health | **Yes**: add them |
| All ULB operations cards (SIV, tanks, alarm list, inflow, forecast, NRW by Sub-DMA, complaints by category, WQ) | No. These belong to the UA, CR and DE |

---

## 7. Viewer (VW)

**Top tasks.** Read the ULB overview, the SCADA viewer, complaints (masked), meters and reports. No NRW, no changes.

**What works**
- NRW is removed from the dashboard and the executive view. The API returns `nrw: null, nrw_hidden: true`, and Loss events and MNF return 403 with clear messages. The rule is enforced in the handlers, not only hidden in the UI.
- Complaint detail and Bulk meter import say "View only …" in a banner. Consumer names, mobile numbers and addresses are masked.
- The menu hides group 3 (billing), group 5 (NRW) and Governance.

**Problems**

| Route | What I saw | Why it matters | Fix |
|---|---|---|---|
| `/dashboard` | Export → "Export ready · PDF downloaded … Written to the audit trail". Share link and "Edit dashboard · Proposed" are also offered. | The export grant rule (`can_export` false for VW). | Hide Export and Share for roles without `can_export`. Hide Edit dashboard for read-only roles, or allow only a personal layout. |
| `/meters` | "Bulk import" button → `/meters/web-m3-03` with "View only". | It invites an action and then refuses it. | Hide write entry points when the access level is V (the pattern exists: `data.can_edit`). |
| `/complaints/web-m7-04` | "Raise work order EXP" button shown to VW. | Same as above. | Hide it for VW and MG. |
| `/dashboard` | The alarm list shows P1/P2 rows the VW cannot act on. "Complaints by category" shows 5 identical bars (14 each). | Clutter, and data that looks fake. | VW default: Supply, Supply hours, Complaints open, Water quality, Forecast. Fix the seed so the category counts differ. |
| `/dashboard/executive`, `/settings`, `/settings/calculation-reference` | A direct URL gives a bare "403 · Access denied" with one button. | It works, but it is bare. | Add an icon, the page name and "Request access" (opens a mock request to the PA). The same pattern applies to DE thresholds. |
| `/meters` | The table cuts off "Last read" at 1440 px. The Vendor cell wraps "Ripple · R15-\nL". | Data is hidden. | Let the table scroll horizontally with a visible scrollbar, or drop low-value columns (DN, Installed) at < 1600 px. |

**Dashboard cards (owner note 7).** Nothing is actionable for VW by design. Show a 5-card read-only summary: Supply SIV, Supply hours, Open complaints, Water quality, Demand forecast. Drop Alarm list, DMAs reporting, Tank table and Complaints by category.

---

## 8. Cross-cutting issues

### Visual consistency with the tokens (v1.5)
- **Chart colours are outside the token layer.** `--ch-1` / `--ch-2` are defined in `src/wms/wms.css:70`, not in `theme/tokens.css`. Only 2 series colours exist. Multi-series charts (Inflow by DMA, Supply hours by ULB, Trends) draw every line in `--ch-1` blue (owner note 5). Add `--ch-1…--ch-8` (light = Figma-compatible categorical, dark = derived) to `tokens.css` and widen `Series.color` to `1…8`.
- **Status colours are not applied the same way everywhere.** NRW 32.5 % is red on the dashboard (`band-warn`), black in the NRW overview, and blue bars with hatching in both rankings. Tank 12 % is black on both dashboards. P1 is crimson; "New" complaint is red like a P1 alarm, while "Assigned" is blue and "In progress" orange. Define one status scale (ok / watch / warn / bad / info / neutral → `--tag-*`) and use it for values, chips and bars (owner note 6).
- **The live badge colour differs.** `/scada` "Live · updated 18:30:02 IST" has a blue dot. The dashboard "Live (SCADA)" and the site page "PLC online" are green.
- **Glyphs instead of icons:** `☑ ☐` (work-order checklist), `⚠` (tanks, water quality, energy), `▲ ▼` (trend), `📷 📍` (complaint), `⠿ ⚙ ×` (dashboard editor). Replace them with `<Icon>` from `src/wms/ui/Icon.tsx` (`check_box`, `warning`, `trending_up`, `photo_camera`, `location_on`, `drag_indicator`, `settings`, `close`), and add the missing `?raw` imports.
- **Menu:** "Alarm rules" has no icon while its siblings do. The group icons repeat (the gear icon for "5 · Water balance and NRW", "Digital Twin" and "8 · Reports"). Group labels are cut off at 240 px ("2 · Water sources and SCADA" overflows, `sb-grp`). Removing the numbers (owner note 2) fixes most of the cut-offs.
- **The class name `fixed` collides with Tailwind** (issue B). Check for other Tailwind utility names used as custom classes (`fixed`, `hidden`, `block`, `container`).

### Freshness and tags (owner notes 3 and 4)
- "Data up to dd-mm-yyyy hh:mm IST" appears on every card plus the page subtitle, and `Ctx.showDate` is always `true` (`DashEditor.tsx:44`). Add a header line "Updated 3 min ago · Refresh now". Per-card dates go into a tooltip on an info icon. Only cards whose data is older than the page (smart-meter batch, the 02:00 forecast) keep a visible "as of" line.
- Unexplained tags: `SCADA` (green), `Estimated` (purple), `Forecast` (purple), `Batch · not live (~12 h)`, `ULB-level figure`, `Proposed`, `EXP`, `Ph 2`, "Open" (a link that looks like a tag). Keep `Estimated` and `Batch` (they change how the number is read) with a tooltip. Drop `SCADA` and `Forecast` (the title already says so). Turn "Open" into a whole-card link with a chevron.

### Empty, loading and error states
- Loading = 3 skeleton bars (`shr/kit.tsx:70`). Good. Error = `ErrorBanner` with Request ID and Retry. Good.
- Empty states are plain text in the table ("Nothing is waiting for you.", "No data received yet."). Add the next step: on FE Approvals, "You have no requests · Raised changes appear here".
- The 403 page has no icon, no page name in the heading and no "Request access".
- The CR "Approval needed" notification has no matching approval (see the CR section).

### Wording
- Screen IDs leak into the UI: "SLA from settings (WEB-M7-08)" on `/complaints`, crumbs "Alarm detail and timeline (acknowledge, close)", "Work order detail and verification", "Complaint detail and timeline". Use plain names, and keep the IDs in the requirement chips only.
- "L band", "SIV", "MNF", "MAPE", "TP-49" in card titles ("Data uptime (TP-49)"). Spell them out or give a tooltip.
- "Top 8 of 3", "DMA-03 DMA-03", "1 of 1 pages".
- The "Demo build" badge and the "Proposed" tag on "Edit dashboard" appear on every role's main screen.

### Accessibility
- Main menu items are `div role="link"` with no `href` (`Shell.tsx:78`), so there is no middle-click, no "open in new tab" and no link semantics for screen readers. Use `<a href>` with `NavLink`.
- `/hydraulic-model` has no `h1`.
- The work-order checklist uses Unicode glyphs with no checkbox role or state.
- Dashboard tables (`table.t.sm`) on the phone clip their content with no scroll cue.

---

## 9. Prioritised improvements

Effort: S < ½ day, M 1–2 days, L > 2 days. Impact: H/M/L. "Owner" means one of the product owner's 8 notes. "New" means not in them.

| ID | Title | Roles | Effort | Impact | Likely file / component | Source |
|---|---|---|---|---|---|---|
| R-01 | Role-specific default dashboards (FE "My work", UA approvals, DE model and data quality, MG executive, SA/PA project home, VW 5-card summary) | all | M | H | `modules/dap/cards.tsx` `ulbDefaults()`, new cards `my_wo`, `my_cmp`, `approvals_waiting`, `dq_flags` | Owner 7 |
| R-02 | Field Engineer actions on the work order: tick checklist, photos, GPS, spares, "Submit for verification" | FE (UA verifies) | M | H | `modules/acw/Work.tsx` `WorkOrderDetail`, handler `mock/msw/handlers/*` work-orders | New |
| R-03 | Fix the project header overlapping the platform logo (class `fixed` = Tailwind `position:fixed`) and keep one logo | all except SA | S | H | `shell/Shell.tsx:104,132`, `ba.css:24`, `brand/Logo` | Owner 1 + new bug |
| R-04 | One alarm count everywhere (dashboard 4·7·2 vs console 2/5/3) | CR, UA, MG | S | H | `/admin/wms/dashboard/ulb` handler `alarms_by_pri`, `aln/Alarms.tsx` KPIs | New |
| R-05 | Phone dashboard: one column below 600 px (`narrow` not applied; inline `span` wins) | CR, FE, all on phone | S | H | `dap/DashEditor.tsx:71–74`, `ba.css:35` | New |
| R-06 | Remove numbers from menu and settings group names | all | S | M | `spec/registry.ts` `main`, `set`, `V13_GROUP_CODE` keys | Owner 2 |
| R-07 | Page-level freshness ("Updated N min ago · Refresh now"); per-card date on hover | all | M | M | `dap/DashEditor.tsx` (`Ctx.showDate`), `cards.tsx` `Foot` | Owner 3 |
| R-08 | Categorical series palette `--ch-1…8` in tokens; colour per DMA or ULB; full legend | MG, CR, DE, UA | S | M | `theme/tokens.css`, `wms.css:70–78`, `shr/charts.tsx` `Series.color` | Owner 5 |
| R-09 | One status-colour scale for values, bars and chips (tank below low level red, NRW above target, P1) | all | M | H | `ba.css:46` `band-*`, `cards.tsx` `tbl_tanks`, `wbn/Balance.tsx`, `shr/charts.tsx` `BarList` | Owner 6 |
| R-10 | Explain or drop card tags (keep Estimated and Batch with a tooltip; drop SCADA and Forecast; "Open" becomes a card link) | all | S | M | `cards.tsx` `Foot`, `Est`, `Batch` | Owner 4 |
| R-11 | Settings: categories first, one open at a time; hide areas the role cannot open | SA, PA, UA, DE | M | M | `cfg/Settings.tsx` (Configuration home), `shell/Shell.tsx` settings sidebar | Owner 8 |
| R-12 | Roles matrix uses `permissionsFor()` so aliased menu keys show the right access | SA, PA, UA | S | H | `uam/Roles.tsx:22` | New |
| R-13 | Hide Export, Share, Edit dashboard, Bulk import and Raise work order for roles without the grant or edit level | VW, MG, FE, CR, DE | S | H | `dap/Dashboards.tsx` actions, `ami` Meters page, `acw/Complaints.tsx` | New (product rule) |
| R-14 | DE access to thresholds (instrument and pressure rows) or move instrument ranges; align the "Who changes it" column | DE | S | M | `mock/access.ts` (DE `thresholds`), `/settings/thresholds` page | New |
| R-15 | Hide requirement chips by default (show in demo mode or `/__coverage`) | all | S | M | `ui/ReqChips.tsx`, `lib/ui-state.ts` flag | New |
| R-16 | Inbox rows deep-link to the item, sort newest first, no approval notifications to roles that cannot approve | CR, FE, all | S | M | `shell/InboxPage.tsx`, notification seed | New |
| R-17 | Alarm detail: plain crumb, a tag trend in place of the empty box, "Close alarm" wording, a note on bulk acknowledge, a legend for "L2" | CR | S | M | `aln/Alarms.tsx`, `mock/screens-overrides.json` | New |
| R-18 | Plain breadcrumbs and links instead of spec titles and screen IDs ("settings (WEB-M7-08)") | all | S | M | `mock/screens-overrides.json`, `acw/Complaints.tsx` | New |
| R-19 | NRW overview fixes: "DMA-03 DMA-03", "Top 8 of 3", trend without data, week axis | UA, MG, DE | S | M | `wbn/Balance.tsx:39` and table | New |
| R-20 | Thresholds table layout (wrapping per letter, truncated input) | SA, PA, UA | M | M | `/settings/thresholds` page (v16 settings hub) | New |
| R-21 | Replace emoji and Unicode glyphs with Material Symbols | all | S | L | `ui/Icon.tsx` map, `acw/Work.tsx`, `acw/Complaints.tsx`, `cards.tsx`, `DashEditor.tsx` | New |
| R-22 | Main-menu items as real links (`<a href>`); `h1` on Hydraulic model | all | S | M | `shell/Shell.tsx:78`, `hyd/ModelMap.tsx` | New |
| R-23 | SA banner "UMPESL-run…" dismissible, once per session; move "Add or upload" to the top bar | SA, PA, UA | S | L | `shell/Shell.tsx`, `shell/AdminAdd.tsx` | New |
| R-24 | Water-quality card and complaint-category seed: status from data, not hard-coded "OK / ⚠ above 1"; varied counts | UA, VW | S | L | `cards.tsx` `wq`, dashboard seed `complaints.by_category` | New |
| R-25 | Better 403 page (icon, page name, "Request access") | DE, VW, all | S | L | `shell/ErrorPages.tsx` | New |
