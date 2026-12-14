# UMPESL WMS clickable mock (`wms-mock/`): build prompt v1.6

**Functional, accurate and cleaner mock. All PRD v2.4.1 and SRS v1.3 points and parameters, with configuration screens and options.**

| | |
|---|---|
| Version | 1.6, 14-12-2026 |
| Prepared by | Cidroy (Senior Technical BA) |
| Follows | Prompt v1.5 (Figma design, 14-12-2026), recorded in `wms-mock/CLAUDE.md` |
| Use | Paste everything under **PROMPT** into Claude Code, opened at the root of `umpesl-cortex-base`. Attach or place the source files in section 1 where the agent can read them. |
| Target | `wms-mock/` only: Vite + React + MSW, front end only, no backend. The Cortex MedusaJS / Cerbos code under `src/` is **not** changed by this prompt. |

---

## PROMPT

You are working in the `umpesl-cortex-base` repository, on the front-end-only clickable mock in `wms-mock/`. The mock is the reference that the real WMS build on Cortex follows. So every screen, button, field, default value, rule and message in it must match PRD v2.4.1 and SRS v1.3. Where they say nothing, it must be clearly labelled **Proposed**.

This prompt has three goals:
1. **Accurate:** the mock covers every PRD and SRS requirement and parameter, mapped and shown.
2. **Functional:** buttons, forms, filters, approvals and configuration work against the mock data layer and change what the user sees.
3. **Cleaner:** one consistent page anatomy, button hierarchy and component set across all screens.

### 0. Read first, and how to work

1. Read `CLAUDE.md` at the repo root. Then read **`wms-mock/CLAUDE.md` in full** (run and check commands, demo sign-in, code layout, mock rules, v1.5 design tokens, Figma handling, tests, version history, open items, per-prompt way of working). If anything in this prompt conflicts with `wms-mock/CLAUDE.md`, stop and list the conflict in your plan before you change code.
2. **Git rules (repo CLAUDE.md, highest priority):**
   - Never run `git commit`. Only stage (`git add`) and give the proposed commit message for the developer to review.
   - Every proposed message starts with one of `BREAKING CHANGE:`, `feat:`, `cr:`, `fix:`, `hotfix:` or `misc:`. Do not use synonyms.
   - Pick the prefix by the user-visible effect. If a batch spans categories, split it into separate staged commits (section 13).
3. The Cerbos / MedusaJS module rules do not apply to the mock. The mock must still **behave** like the real platform:
   - It shows what Cerbos would allow, as a UX hint. The permission matrix in section 5.2 is the mock's stand-in for Cerbos.
   - It uses the standard error shape `{code, message, requestId, details}` (section 5.5).
   - It writes audit entries for every change (section 5.6).
4. **Plan before coding.**
   - Run the audit in section 2 and show the gap report and a batch plan.
   - Then build batch by batch, in the order of section 13.
   - After each batch, run the checks from `wms-mock/CLAUDE.md` (type-check, lint, tests, build).
   - Report pass or fail, stage the files and give the commit message.
5. Do not delete screens or features from v1.0–v1.5 unless this prompt says so. Restyle and rewire them instead. Keep screen IDs stable. Where an old ID must change, keep a redirect.
6. Use the v1.5 design tokens and Figma-derived components. Do not introduce a second component library. SRS decision 15 approves "UI Option 1 (default Medusa.js admin UI)", so page anatomy, tables, drawers and forms must stay close to the Medusa admin patterns the real build will use (section 4).

### 1. Sources, and which one wins

| # | Source | Use it for |
|---|---|---|
| 1 | `UMPESL_WMS_PRD_v2.4.1` (PRD + RFQ compare) | Requirements, acceptance criteria, phases, 15.2 defaults, 16.3 wireframes W-01..W-55, 16.4 formulas F-01..F-50 with worked examples |
| 2 | `UMPESL_WMS_SRS_v1.3_Clean` | Screen catalogue (6.1, Table 37), API conventions and error codes (6.2), endpoint catalogue (6.3), module behaviour (5.1–5.11), access rules (2.4), confirmed decisions (1.8), traceability (9.1) |
| 3 | DB Baseline 1.3 | Field names, enums, status values, units |
| 4 | Data files in `WMS/01. UMPESL Data`: I/O lists (Jhansi; Bareilly, Lakhimpur, Farrukhabad, Etawah), project tag sheet, `Summary_ULB_Pump_Details_NRW_Electrical.xlsx` and the electrical datasheets | Demo tag names, instrument ranges, pump ratings and curves, equipment ratings |
| 5 | v1.5 Figma design (tokens, components) and the Module 2 final UI | Visual design |
| 6 | Prompts v1.0–v1.5 and the current mock | Starting point |

**Precedence:**
- If two sources disagree, use the order above.
- **Phase badges follow the PRD.** SRS v1.3 still counts only 5 Expansion rows, while PRD v2.4.1 has 29.
- Record every conflict you resolve in the Notes panel of the screen and in the final report.

### 2. Step 1: audit the current mock (no code changes yet)

Produce `wms-mock/docs/audit-v1.6.md` with:
1. **Screen inventory:**
   - every route or screen ID, its title, module, the W-number it implements, and the role(s) that see it;
   - its state: Interactive (actions change data), Static (looks right, buttons do nothing) or Broken.
2. **Requirement coverage:**
   - every ID in Appendix A, with the screen(s) that show it;
   - its status: Interactive / Static / Missing / Phase 2 placeholder / Backend-only.
   - 98 IDs have no wireframe in SRS Table 37 (marked "—"). Propose a screen for each, or mark it Backend-only with a reason.
3. **Dead controls:** every button, link, menu item, tab or toggle that does nothing, opens the wrong place, or has no disabled reason.
4. **Inconsistencies:**
   - different button styles for the same action;
   - more than one primary button in a view;
   - tables without the standard toolbar;
   - missing empty, loading or error states;
   - dates not in DD-MM-YYYY;
   - times not in IST;
   - units missing.
5. **Rule violations:** any control that writes to a PLC, SCADA or meter; any edit of a received value; the Viewer seeing NRW; unmasked personal data for roles other than SA and UA.
6. **Configuration gaps:** compare the Settings area with section 6 and Appendix B. List every missing setting, option, default or "who can change" rule.

End the audit with the batch plan (section 13) and an estimate of files touched per batch. Then continue to the build without waiting, unless you found a conflict under 0.1; in that case stop and ask.

### 3. Product rules the mock must show on every screen

| Rule | What the mock does |
|---|---|
| SEC-01, SEC-02, decision 5 | **Read-only.** No start, stop, open, close, setpoint, reset or write button for any pump, valve, PLC or meter. AO/DO channels are listed for the P&ID only, with a "Phase 2 – not written in Phase 1" tag. M2-10 and M3-13 appear only as greyed Phase 2 placeholders. |
| SEC-19, AR-12 | **Received values are never edited.** Telemetry and meter reads show no edit action. Corrections go through the exception queue (TP-06, W-18) as a separate manual or estimated value with its own flag. The original stays visible. |
| AR-01, AR-02, CA-04 | **Scope.** Every list, map, chart, export and report is filtered by the scope selector (Project → Zone/Circle → ULB → DMA → Sub-DMA). Unused levels are hidden (M1-01). Level labels come from the project's labels (M1-18) in English and Hindi. A temporary cross-ULB grant shows a banner with its end date. |
| AR-03, M1-11, SEC-13 | **Masking.** Consumer name, mobile, address and identity fields are shown in full only to SA and UA. Everyone else sees masked values (`98•••••210`). No Aadhaar field is ever asked for. Only the last 4 digits are kept if one is imported (AR-10, decision 16). |
| AR-04, M8-07 | **Export.** Allowed for SA and UA by default. SA can grant it to other roles. Export buttons are hidden for roles without the grant. Every export writes an audit entry and carries the masking note. |
| AR-05, M5-07 | **Viewer never sees NRW** volumes, percentages or loss cost. Tiles are removed, not blurred. Direct links show "Not available for your role". |
| AR-06, M6-03 | **Field Engineer** sees alarms but has no Acknowledge or Close. Show the button disabled, with the tooltip "Field Engineers cannot acknowledge alarms (AR-06)". |
| AR-07, M1-09 | **Soft delete:** "Delete" moves an item to a Recycle bin. Only SA can restore. Items in use can only be retired (CA-03, CA-16). |
| AR-09, CA-11, M1-12 | **Maker-checker:** an action on the maker-checker list returns "Sent for approval" (202), shows a pending badge, and appears in the Approval inbox (W-04). Role-permission changes (CA-06) always need a second approver. Nothing else does by default. |
| M1-16 | **Super Admin write access after go-live** follows the project's ownership mode. In client-owned mode, a time-bound grant comes from the Project Admin (2 h, 24 h, chosen end time, or until revoked). Show a countdown banner. |
| Data date | Every figure shows its data date or time. Consumer data is never labelled real-time (SRS 6.1). Stale tags (3 missed intervals) are greyed with their last-received time. |
| Formats | Dates DD-MM-YYYY. Times in IST, 24 h. Indian digit grouping (1,23,456). Units on every value (flow default m³/h, per-user selectable; M4-18). Staff console is English in Phase 1 (M8-12 Hindi is Phase 2). Consumer app and portal are English and Hindi. |
| Phase badges | MVP (no badge), **EXP** (Phase 1 Expansion), **Phase 2** (greyed, not clickable beyond a description) and **Proposed** (not in PRD or SRS; needs a change request). |
| MFA (decision 6) | TOTP step at sign-in for SA, PA, UA, DE, MG and CR. |

### 4. Cleaner UI: one page anatomy, one button system

**4.1 Shell (W-01).**
- **Left sidebar** grouped by module, in this order: Overview, SCADA, Meters & Billing, GIS & Model, Water Balance & NRW, Alarms, Assets & Work, Energy, Reports, Settings. It shows only the items the role may open.
- **Top bar:**
  - scope selector;
  - global search (TP-32: sites, tags, assets, consumers by masked ID, alarms, work orders);
  - alarm bell with the P1 count;
  - approvals inbox count;
  - help;
  - user menu (role, scope, language for the apps, sign out).
- **Logo:** the logo of the current scope (CA-15).
- **Demo bar:** a thin "Demo" strip with the role switcher, scope, demo clock and scenario injectors (section 5.8). It is visible only in demo mode and never mixes with product UI.

**4.2 Page anatomy.** Every page uses the same blocks, top to bottom:
1. **Breadcrumb**, following the scope.
2. **Page header:**
   - title;
   - one-line description;
   - requirement chips (for example `M2-06`, `W-15`) that link to the Coverage page;
   - phase badge;
   - **actions on the right:** at most one primary button, up to two secondary, the rest in a "⋯" overflow menu.
3. **Filter and toolbar row:** search, filters (scope-aware), saved views, date range when relevant, column chooser, density, Export (if allowed), Refresh with "last updated hh:mm:ss IST".
4. **Content:** cards, table, map or chart.
5. **Detail and create/edit** open in a **right-side drawer** (480–720 px). Full pages are only for wizards, map views, P&ID and plant SCADA pages.
6. **Notes panel** (collapsible, demo only): sources, decisions, Proposed items for this screen.

**4.3 Button system.** Use these variants only, from the v1.5 tokens:

| Variant | Use | Examples |
|---|---|---|
| Primary (filled) | The one main action of the view or drawer | Save, Create site, Run simulation, Generate bills, Submit for approval |
| Secondary (outline) | Other frequent actions | Export, Test-run rule, Preview, Validate, Add another |
| Ghost / link | Low-emphasis and navigation | Cancel, View history, Open in map |
| Danger (red outline; filled only inside the confirm dialog) | Delete, retire, revoke, reject | Retire type, Revoke grant, Reject change |
| Icon button | Table rows, cards and toolbars, always with a tooltip and an aria-label | Edit, Open drawer, Copy, Download |

Button rules:
- **Labels:** verb + object, sentence case ("Upload model", not "Submit").
- **Disabled buttons** always show why (tooltip with the rule ID: role, phase, feature flag CA-07, readiness check, maker-checker pending).
- **Destructive and irreversible actions** use a confirm dialog that names the object and its consequence. Retiring or revoking requires typing the name for high-impact items (roles, ULB, model activation).
- **Long-running actions** (upload, validate model, run simulation, generate bills, export) show progress and then a toast, and a link to the result or log.
- **Forms:**
  - Save/Cancel in a sticky footer.
  - Unsaved-changes guard.
  - Inline validation on blur, with the SRS message text where one exists.
  - Required fields marked.
  - Each setting shows its default and source (CA-14).

**4.4 Components to standardise.** Make one shared component for each and replace one-off copies:
- `PageHeader`
- `FilterBar`
- `DataTable`: sort, sticky header, column chooser, row selection with a bulk-action bar, cursor pagination "Load more" (limit ≤ 200), row-click drawer.
- `Drawer`, `ConfirmDialog`, `Wizard` (stepper with step validation)
- `StatusBadge`: one colour map for status values from DB Baseline 1.3. Alarm priorities P0–P3 always use the same colours and also an icon or shape, never colour alone.
- `KpiTile`: value, unit, data date, delta vs target, sparkline, link.
- `ChartPanel` (section 8), `EmptyState`, `ErrorState` (shows the `requestId`), `Skeleton`, `Toast`
- `PhaseBadge`, `ReqChip`, `MaskedValue`, `ScopeBanner`, `ApprovalPendingBadge`, `AuditHistoryTab`

Every entity drawer has the tabs Details · Activity (audit, before/after) · Related.

**4.5 States.** Every list, chart and tile has loading (skeleton), empty ("No data received yet" for a configured tag with no data, M2-15), error (standard error with `requestId` and Retry), no-permission ("Not available for your role") and stale states.

### 5. Make it functional: the mock data layer

**5.1 Data and persistence.**
- Extend the MSW handlers so that every create, update, retire, approve, reject, upload and run changes the seed data.
- Persist changes per browser in IndexedDB or localStorage (wrapped in try/catch).
- Add "Reset demo data" in the Demo bar.

Seed data:
- **Projects:** UMPESL (Circles → ULBs: Jhansi as pilot, plus the expansion ULBs) and Purnia (zones only, stored as local bodies, M1-01).
- **Tags:** from the I/O lists and the tag sheet (`PMP_RUN_FBK_380`, `EMF_1_380`, `LVL_1_380`, `VOLTAGE_380`, ...).
- **Pumps:** the 13 pumps from the electrical summary (Appendix D).
- **Consumers and meters:** masked consumers and meters from three vendors (Ripple, Xylem, Baylan).
- **Model versions:** for Jhansi.
- **Alarms, complaints and work orders:** across all statuses.

**5.2 Roles and the permission matrix (stand-in for Cerbos).**
- Put one `permissions.ts` matrix (role × resource × action, plus field-level read/mask/hidden) in the mock. Use it in two places:
  1. to hide or disable UI;
  2. inside the MSW handlers, which return 403 FORBIDDEN, so a forced call also fails.
- The Role-permission matrix editor (W-02) edits this same matrix through maker-checker.
- **Default roles:**

| Role | Can do (defaults) |
|---|---|
| SA | Everything on the platform; create projects (M1-17), ULBs, users, roles, PLC credentials. Write access after go-live per M1-16 |
| PA | Everything inside own project; copy setup; grant SA write access |
| MG | Read-only across all ULBs of the project; can be a maker-checker approver; export only if granted |
| DE | GIS, model, tags, instruments, site wizard, P&ID builder, calibration across ULBs; no user admin |
| UA | Own ULB: users, consumers (unmasked), tariff, billing, complaints, templates, thresholds (own ULB), export |
| CR | Live views, acknowledge and close alarms, create complaints for consumers, view work orders |
| FE | Assigned DMAs: view alarms (no ack), work orders on mobile, fault reports, manual reads with photo |
| VW | Read-only dashboards and maps; no NRW, no export, masked data |

**5.3 Workflows that must run end to end in the mock** (each with its states, buttons and audit entries):
1. **Project onboarding wizard** (W-48..W-50): details and level names → hierarchy and logos → data sources and test push → go live per ULB (waves, M1-19).
2. **User invite:** invite → email preview → set password → MFA enrol → first sign-in. Plus lockout after 5 failures for 15 minutes, and unlock.
3. **Site configuration wizard** (CA-12): template → instruments by count → tag mapping → ranges and alarm limits → tank geometry (CA-13 check) → pumps → readiness → Go live.
4. **PLC source:**
   - register → issue credential (shown once, then masked) → rotate;
   - allowed origin; source type Direct PLC / Town SCADA; rate limit 3/s;
   - "Send test push" → the ingestion log shows the accepted payload or the error code.
5. **Model:** upload `.inp` → validation report (Section 11.3 checks) → compare with the active version → Activate (confirm) → run EPS → simulated vs live.
6. **Alarm:** rule (test-run on recent data) → alarm raised → notify → acknowledge (CR) → escalate after 3 h if P1 is not acknowledged → close with note.
7. **Complaint → work order (EXP):** complaint → work order → field execution on mobile with GPS and photo (mandatory, M7-06) → closure → SLA status.
8. **Billing:** tariff → billing cycle → generate bills (estimated where reads are missing, F-05) → manual payment entry (maker-checker if on the list) → backdated tariff re-bill → notifications.
9. **Meter exception:** reading flagged → exception queue → accept, estimate or manual value with reason (original kept) → approval if configured.
10. **Configuration export and import** (CA-11): export the file without secrets → import to a demo "target" project → credentials marked "re-issue required".

**5.4 Demo clock and live feed.**
- A simulated clock drives tag values at the configured intervals. Analogue values arrive every push; digital values on change, with a 60 s heartbeat (AV-08).
- The feed can pause per PLC to show "PLC offline" after 5 minutes (M2-16) and stale data after 3 missed intervals.
- Refresh at most 1 Hz.

**5.5 Errors.** MSW returns the SRS 6.2 shapes and codes:
- 400 VALIDATION, with `details` per field;
- 401, 403 FORBIDDEN;
- 404;
- 409 CONFLICT (stale version or duplicate; show "This item changed since you opened it – reload");
- 423 LOCKED (account lockout, or item pending approval);
- 429 RATE_LIMITED (test push);
- 500 INTERNAL_ERROR.

Each error carries a `requestId` that the UI shows. Add a Demo bar toggle "Inject error on next call".

**5.6 Audit.**
- Every change writes `{who, role, scope, action, entity, before, after, time IST, requestId}`.
- **Settings › Audit trail** lists, filters and exports these (SEC-12, M1-10). Entries are immutable: no edit or delete in the UI.
- Entity drawers show the same entries in their Activity tab.

**5.7 Notifications.**
- An in-app notification centre.
- Email and SMS previews in a "Sent messages (demo)" log, rendered from the templates in CA-02.
- SMS shows "SMS provider not configured" until the feature flag is on (W-37).

**5.8 Demo controls.** Keep the v1.1–v1.5 controls and make sure these exist:
- role and scope switcher;
- ULB data-live flag;
- viewport (Desktop 1440 / Laptop 1366 / Tablet 1024 and 10-inch / Phone 390);
- calculated expected values (Proposed);
- efficiency flag per ULB;
- electrical faults (PF 0.88, 12% current unbalance, pump at 60% of rated flow, PLC stopped);
- burst scenario (0.35 m pressure drop with a flow rise → P1 within 5 min);
- tank draining (days-to-empty below 24 h);
- meter down for more than 24 h;
- inject API error;
- reset demo data;
- open Coverage page.

### 6. Configuration and administration: the Settings hub (CA-01..CA-17, PRD 8.10, 15.2)

UMPESL runs the WMS through configuration, not code (S55, S81). Build **Settings** as a hub page:
- a searchable card grid grouped into **Organisation**, **Access & security**, **Data sources**, **Network & model**, **Operations rules**, **Billing**, **Communication**, **Data & audit**;
- each card shows its last change (who, when) and a pending-approval count.

Every settings screen must follow these rules:
- It shows **who can change it** and is read-only for everyone else.
- It shows each value's **default and source** (PRD 15.2 / tender / S-reference).
- It has **Reset to default**, **View history** (before/after) and, where on the maker-checker list, **Submit for approval** in place of Save.
- Settings are **scoped:** project level, with override per ULB where the PRD allows. Overridden values show an "Overrides project default" chip with a link to the parent value.

| Screen (W) | Req | Controls, options and buttons | Who changes |
|---|---|---|---|
| Project onboarding (W-48, W-49, W-50) | M1-17, M1-18, M1-19, CA-15, M2-21 | Wizard with steps Details (name, code, ownership mode UMPESL-run / client-owned, optional project value visible to SA only) → Level names (EN/HI per level; toggle optional levels Zone/Circle, DMA, Sub-DMA) → Hierarchy (tree add, rename, disable; zones-only mode) → Logos → Data sources (PLC logins, vendor keys, Send test push) → Go live per ULB. Buttons: Save draft, Back, Next, Go live (confirm) | SA |
| Hierarchy editor (W-09) | M1-01, CA-04 | Tree with Add child, Rename, Disable/Enable, Move (no drag), labels in EN/HI, unused levels hidden | SA, PA |
| UI text and labels (W-07) | CA-01 | Table of key → EN / HI text per project; filter by screen; inline edit; Preview on screen; changes live without a release | SA |
| Notification templates (W-07, W-29) | CA-02, M6-09 | Per event × channel (email, push, in-app, SMS when on); placeholder picker; Preview with sample data; Send test; Activate version | SA, UA (own ULB) |
| Lookup lists (W-08) | CA-03 | Lists: complaint types, work-order types and evidence rules, asset classes, pipe materials, units; reorder, active flag; Retire (not delete when in use) | SA, UA |
| Login and session policy (W-05) | CA-05, M1-02, TP-03 | Login method per group (email + password; phone + OTP once SMS is on), password rules, lockout (5 / 15 min), session timeout per role, IP allow-list, MFA roles (TOTP) | SA |
| Role-permission matrix (W-02) | CA-06, M1-04 | Grid role × feature × action, plus field-level Read / Masked / Hidden; Clone role; Compare roles; change → **always** Submit for approval; guard: cannot widen beyond scope rules | SA (PA in own project) |
| Users (W-03) | M1-05, M1-06, M1-09, M1-13 | Invite user, Resend invite, Change role or scope, Temporary cross-ULB access (end date required), Lock/Unlock, Deactivate, Recycle bin (SA restore), Access review reminders (monthly / quarterly / half-yearly / yearly) | SA, UA (own ULB) |
| Maker-checker rules and Approval inbox (W-04) | CA-11, M1-12, AR-09 | Choose change types that need a second approver (meter override, meter reassignment, alarm-limit change, role change, user creation, ...); role-permission row fixed on; inbox with Approve / Reject (reason required) / View diff; maker cannot approve own change | SA, UA, MG |
| Super Admin write access (W-51) | M1-16, AR-12, SEC-19 | Ownership mode; Grant write access (2 h, 24 h, end time, until revoked); Revoke; banner with countdown; history | PA |
| Feature flags (W-06) | CA-07, M5-10 | One row per optional feature (forecast TP-12, efficiency analytics, condition scoring TP-08, SMS channel, consumer OTP, citizen portal TP-29, ML anomaly M6-11) per scope; switch is enabled only when the readiness check passes; "Why off?" shows the failing check (for example "90 days of clean daily flow: 41/90") | SA, PA |
| Thresholds, units and rates (W-10) | CA-14, CA-08 | Every 15.2 default (Appendix B) in groups: Pressure, Water quality, Tanks, Night flow, Bursts and surges, Alarm timing, Meters and estimation, Energy, NRW, Work orders, Ingestion; per ULB override; unit pickers; ₹/kWh tariff | SA, PA, UA (own ULB) |
| PLC / SCADA sources and credentials (W-11, W-42) | CA-09, M2-01, M2-16, M2-21, SEC-05, SEC-17 | Register PLC/RTU (RTU number from P&ID), source type, ULB, allowed origin, rate limit, push interval note; Issue credential (shown once, Copy), Rotate (90-day reminder), Disable; Send test push; health table (last push, lag, offline after 5 min) | SA, PA |
| Tag master and mapping; tag sheet upload (W-12, W-52) | M2-02, CA-16, M2-17 | Upload I/O list (xlsx/csv) → column mapping → preview with row errors → Import; per tag: PLC, channel AI/AO/DI/DO, unit, range, scaling, storage mode, asset link; AO/DO marked "not written in Phase 1" | DE, SA |
| Instrument and equipment types (CA-16) | CA-16 | Add type: name, icon (SVG/PNG upload with preview), unit, range, signal type; appears in P&ID palette, site wizard and tag registry; Retire when in use | SA |
| Equipment datasheets (Settings › Energy) | EN-09, M5-10, CA-16 | Rated values and curve points per equipment item, source file and page, "3-point fit" flag; seeded per Appendix D | DE, SA |
| Site templates and Site wizard (CA-12) | CA-12, M2-11 | Template library (tubewell, OHT, CWR, CPP, AZP, BPS, WTP); Create site from template; wizard steps with readiness checklist; Go live disabled until mandatory steps pass | DE, SA |
| Tank geometry (CA-13) | CA-13 | Tank type, capacity, staging, diameter, levels, or upload level–volume table; live check "volume rises with level" and "capacity within 2%"; chart preview | DE |
| Meter vendor adapters (W-16) | CA-10, M3-01, M3-08, M3-09, TP-53 | Per vendor: field mapping, volume unit, decimal scaling, battery range, alert polarity, API key (Create, Rotate), fallback REST pull schedule; Test with sample payload (shows decoded rows) | SA |
| Alarm rule editor (W-27) | CA-08, M6-01, M6-05 | Condition builder (tag or derived value, operator, limit, deadband 0.5%, on-delay 30 s, off-delay 60 s), priority P0–P3, notify matrix; **Test-run on last 7 days** (shows how many alarms it would have raised); versions | DE, UA |
| Escalation and notification matrix (W-29) | M6-09, M6-10 | Priority × role × channel × delay (P1 unacknowledged escalates after 3 h); quiet hours; Preview chain | SA, UA |
| Recommendation rules R1–R8 (W-36) | CA-08, M4-27 | Per rule: enable, thresholds, test-run, version | DE |
| GIS layer style (W-19) | M4-05, M4-06, M4-33 | Legend colours per attribute, diameter styling, pressure filter, basemap choice | DE |
| Hydraulic model configuration (CA-17) | CA-17, M4-02, M4-24 | Model versions per ULB (Upload, Validate, Compare, Activate), run settings (duration 6–48 h, time step, demand and pump patterns), element–asset–tag links | DE |
| Tariff and billing cycles (W-39) | M3-14, M3-15, M3-18 | Slabs by category, fixed charges, effective dates, backdated change → Preview re-bill impact → Apply | UA |
| Logo per level (CA-15) | CA-15 | Upload per platform / project / circle / ULB; "Use parent logo" toggle; preview on sign-in, header, report and bill | SA, PA |
| Consumer fields (TP-35) | TP-35 | Add custom field (type, required, visible to roles), order | SA, UA |
| Configuration export / import (CA-11) | CA-11 | Export whole config (no secrets) → file; Import → diff preview → Apply; credentials flagged "re-issue" | SA |
| Audit trail | M1-10, SEC-12 | Filters (who, entity, action, date, scope), before/after diff, Export Excel/CSV; immutable | SA, UA (own ULB) |
| System health (support view) | AV-05, AV-06, NFR | Ingestion lag, failed jobs, connector health, certificate expiry; demo values; P11 support grant shown as time-bound | SA |

### 7. Screens by module: make every W-screen complete

For each screen below:
- apply section 4;
- wire the listed actions (section 5);
- show all fields and parameters named in its requirements (Appendix A and the PRD text);
- add the requirement chips.

Where a wireframe already exists in the mock, restyle and complete it; do not rebuild it from scratch.

- **M1 Access:**
  - W-01 shell;
  - W-02 roles;
  - W-03 users;
  - W-04 approvals;
  - W-05 sign-in, including staff email + password, consumer OTP (mobile + OTP 5 min, resend after 30 s, language choice) and the MFA step;
  - W-48..W-51.
  - Consumer master upload (M1-07) with validation report; consumer profile (M1-08) with masking.
- **M2 SCADA:**
  - W-11, W-12, W-42, W-43, W-52;
  - W-13 live site mimics (tank level with volume and days-to-empty TP-13, pump run and schedule TP-40, unexpected valve position TP-39, FCV position M4-28);
  - W-14 pump card (section 8.3);
  - W-15 trends, ingestion log (raw payload M2-12 with accepted/rejected and reason) and data-quality board (M8-04);
  - W-53/W-54 WTP SCADA plant overview and area pages (read-only);
  - M2-18 P&ID builder (palette from CA-16, place, connect, bind tag, Publish version; view-only on phones);
  - M2-19 ULB SCADA Viewer;
  - time-slider playback (TP-23, EXP).
- **M3 Meters and billing:**
  - W-16 vendor adapters;
  - W-17 meter health (battery prediction TP-21, status lifecycle TP-36, meter down for more than 24 h);
  - W-18 exception queue;
  - W-39 tariff;
  - W-40 bills and manual payments;
  - W-41 billing dashboard (EXP);
  - W-47 consumer bills;
  - W-55 meter installation mapping upload;
  - meter inventory register (TP-01), reassignment (TP-02, maker-checker if on the list), bulk import (TP-46), consumer CSV download (TP-44).
- **M4 GIS and model:**
  - map with layers, legend, filters, attribute table, click-through (M4-01..09);
  - W-19..W-23 (simulation run, trace, 3D/elevation with the 3D simulation as Phase 2, validation report);
  - W-43, W-44 valve isolation trace, W-45 pressure sensors and calibration;
  - model version compare (M4-15), approved vs actual layers (M4-25), layer dependency rules (M4-34), treatment plants on the map (M4-36), bulk point updates (M4-22);
  - export GIS/model (M4-23) and map PDF (TP-10);
  - OGC publishing settings (TP-09).
  - No network editing (M4-12 Phase 2).
- **M5 Water balance:**
  - W-24 DMA balance (IWA split M5-05, completeness 90% → "indicative" M5-02, loss cost M5-06, target 20% with 15% and 10% references M5-08);
  - W-25 MNF (02:00–04:00 IST);
  - W-26 leak heatmap (EXP);
  - supply–demand view (TP-14), loss events and volume lost (TP-17, TP-18), water audit report (TP-11).
  - Hidden from VW.
- **M6 Alarms:**
  - W-27, W-28 console (filters by priority, state, scope; Acknowledge with note; Close; bulk ack for CR; linked trend), W-29;
  - emergency response view (TP-19);
  - W-46 anomaly review (statistical MVP TP-15; ML EXP M6-11).
- **M7 Assets and work:**
  - W-30 complaints and SLA;
  - W-31 work order on mobile (offline capture M7-07, GPS and photo);
  - W-32 assets, PM calendar and spares (EXP);
  - asset-to-tag link (M7-02), calibration-due alerts (TP-22), predictive maintenance (TP-54, EXP).
- **M8 Dashboards, reports and apps:**
  - W-33 executive (EXP) and ULB dashboard (M8-02), with uptime and supply tiles (TP-49) and share link (TP-52);
  - W-34 report builder and scheduler (UPJN reports M8-05, scheduled email M8-10 EXP, PDF TP-50, full data export per ULB TP-47);
  - W-35 energy;
  - W-36 recommendations;
  - water-quality compliance (TP-34) and source water quality (TP-04);
  - pressure and consumption heatmaps (TP-37).
- **Apps and portal:**
  - staff mobile app (M8-08, TP-24..26);
  - consumer app W-37/W-47 (EN/HI; daily usage M3-11; high-use alert M3-12; benchmarking TP-05; service requests TP-27; outage notices TP-28);
  - citizen portal W-38 (EXP: TP-29..31).
  - Render the apps in phone frames at 390 px.
- **Open APIs (TP-07, TP-45, TP-48, M2-14):**
  - a read-only "API documentation" page listing the versioned endpoints of SRS 6.3, with change history;
  - the sandbox file for vendors (TP-53).

### 8. Trends and graphs for every instrument

**8.1 Where graphs appear.** Graphs appear on four surfaces:
- the tag drawer (opened from any live value);
- the site and plant pages;
- the asset or equipment card;
- the Trends workspace (M2-06, W-15).

**8.2 Rules for every graph (M2-06, W-15).**
- **Range:** any tag over 1 day to 1 year. Presets: 1 h, 6 h, 24 h, 7 d, 30 d, 90 d, 1 y, custom.
- **Aggregation tiers:** raw up to 6 h, 1-min to 48 h, 15-min to 30 days, hourly beyond. Show the tier in the footer, with min–max envelopes when aggregated.
- **Speed:** 30 days hourly loads in under 3 s.
- **Gaps:** shaded, never zero or interpolated. Late values marked; stale values greyed.
- **Quality and units:** quality flag on every point (good, suspect, bad, late, estimate, manual); unit on the axis.
- **Multiple tags:** up to 8 tags, at most 2 y-axes, a fixed colour per tag.
- **Overlays:** limits and alarm events, target lines (21 m terminal pressure, IS 10500), 30-day baseline band (M2-13).
- **Tools:** period compare; min/max/avg/last in the legend; cursor read-out; zoom and pan.
- **Export:** CSV/Excel export of what is plotted (audited, AR-04).
- **Unit selector** per user.

**8.3 Graph set per instrument.** Ranges from the I/O lists; HLT 0–20 m per PRD 15.2.

| Instrument | Graph 1: live | Graph 2: simulated / model | Graph 3: datasheet / range | Extras |
|---|---|---|---|---|
| FIT flow (m³/h) + totaliser | Line; daily volume bars | Model pipe flow (M4-35, M4-26) | Meter range and accuracy band | MNF window; reverse totaliser flagged |
| PIT pressure (bar / m, 0–10 bar) | Line | Model node pressure | Range band | 21 m target at CPP/AZP; burst rule markers |
| RLT tank level (m, %, volume) | Line + volume | EPS tank level (M4-24) | Range band | LL 10 / L 20 / H 90 / HH 100% bands; days-to-empty |
| HLT well level (m) | Line | "Not available – wells not in the model" | 0–20 m | Drawdown while pumping |
| NTU, RCA, PHA | Line | Not available | Range band | IS 10500 limits (0.2–1.0 mg/L; P2 above 1, P1 above 5 NTU; 6.5–8.5) |
| CDS dosing (LPH) | Line, flow on second axis | Not available | 0–10 LPH | Dose per m³ (Proposed) |
| Valves, FCV (DI) | State timeline | Model valve status | — | Open/close counts |
| Pumps (DI) | Run timeline + run-hour bars | EPS pump schedule | — | Starts per day |

**8.4 Electrical equipment: three graphs per item (EN-09, M2-13, W-14, W-35).**
- **The three graphs:** Live, Simulated and Datasheet, side by side, with an **Overlay** switch and the deviation % between them.
- **Source link** under each: tag IDs, model version and run, or datasheet file and page.
- **Missing data:** a missing graph shows "Not available", never an empty frame.
- **Equipment covered:** pump sets (submersible and VT), VFD, soft starter, multifunction meter / LT / PCC / MCC panel, APFC, transformer 11/0.415 kV, servo stabiliser, DG set with AMF, HT panel.

| Item | Live | Simulated |
|---|---|---|
| Pumps | V, I, Hz, kW (F-36; PF 0.85 marked "estimate" when not sent), PF, kWh (EN-01), run status, run hours, flow and head from the linked FIT/PIT | Model pump curve and simulated operating point (M4-26) |
| Non-pump items | Their available tags | **Not available** by default (EN-09). Demo switch "Calculated expected values (Proposed)" draws a calculated curve labelled *Calculated, not simulated*. |

- **Datasheet curves:** built from shut-off, duty and maximum-discharge points (F-34: H = H₀ − bQ²; F-35 efficiency with BEP at the duty point). Mark the live operating point and shade the 75–120% operating band.
- **Alerts on the graphs and in the alarm console:**
  - EN-04: efficiency below 75%, or flow outside 75–120%, for more than 30 min.
  - EN-05: PF below 0.95, or unbalance above 2% V / 10% I, for more than 15 min.
  - R3 and R4.
- **Derived values:** EN-02 specific energy with its 30-day baseline (Etawah reference 0.16–0.17 kWh/m³), EN-06 cost per kL and EN-07 loss against design. Each has an ⓘ formula tooltip with the PRD 16.4 worked example (F-36 Etawah: V 412/415/409, I 26.8/27.9/27.5, PF 0.86 → 16.815 kW).

### 9. Responsive and accessible

SRS 6.1 requires the console to be usable at **1366×768** and on a **10-inch tablet** (TP-43), and WCAG 2.1 AA (TP-33). Test at 1440, 1366, 1024, 768 and 390 px. Nothing scrolls sideways except tables and wide charts, inside their own container.

| Element | ≥ 1280 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Sidebar | Expanded | Expanded | 56 px icon rail, overlay on open | Drawer from hamburger |
| Scope selector | Inline | Inline | "Scope" button opening a sheet | Sheet |
| KPI tiles | 4–6 per row | 3 | 2 | 1 (swipe strip) |
| Tables | All columns | Low-priority columns behind "Columns" | Sticky first column | Rows become cards with a "More" drawer |
| Drawers | 480–720 px | Same | Full width | Full screen, sticky footer |
| Three-graph panel | Side by side | Side by side | 2 + 1 | Swipeable tabs Live / Simulated / Datasheet |
| Map | Map + panel | Panel overlay | Bottom sheet | Full screen + bottom sheet |
| P&ID / plant pages | Fit | Zoom buttons | Pinch, pan | View-only; editing shows "Use a desktop" |
| Forms | 2 columns | 2 columns | 1 column | 1 column, sticky actions |

Other rules:
- Touch targets at least 44 px under 1024.
- Visible focus ring; full keyboard paths for tables, drawers, dialogs and wizards.
- aria-labels on icon buttons.
- Status never shown by colour alone.
- Contrast AA in both themes.
- `prefers-reduced-motion` respected.
- No text smaller than 12 px.
- A4 print styles for reports, bills and audit exports.

### 10. Traceability: requirement registry and Coverage page

1. **Registry.** Add `wms-mock/src/requirements/registry.ts` (or JSON) generated from Appendix A. Each entry has: ID, title, phase, module, wireframe(s), screens (route IDs), status, notes. Also add the SRS v1.3 `SRS-*` IDs where a screen implements them, plus formulas F-01..F-50 and the Appendix B defaults.
2. **ReqChip.** Each screen declares the IDs it implements; `ReqChip` reads from the registry. A unit test fails if a screen references an unknown ID.
3. **Coverage page** (Demo bar › Coverage):
   - filters by module, phase and status;
   - totals;
   - link to each screen;
   - list of "Missing" and "Backend-only" items with reasons.
   - **Target:** no MVP or EXP ID is "Missing". Phase 2 IDs have a greyed placeholder. NFR, SEC and AV items are either shown (Security, Audit, System health, sign-in) or marked Backend-only with the SRS reference.
4. **Formulas page** (Settings › Calculation reference): F-01..F-50 with inputs, settings used, worked example and the screens that use them.

### 11. Data accuracy: values that must be exact

- Defaults: all of Appendix B, with the same values and units.
- Pump datasheet library: Appendix D, exactly as given.
- Alarm priorities P0–P3 and their response targets (P0 30-minute response, AV-07).
- Status enums, field names and units from DB Baseline 1.3. Any invented field is marked Proposed.
- Message texts: use the SRS wording where it gives one (lockout, OTP, readiness, maker-checker, stale, no data).
- Endpoints shown in the API documentation page: SRS 6.3, with "exists" vs "Proposed" as in the SRS.

### 12. Tests and checks

Use the test stack named in `wms-mock/CLAUDE.md`. Add or extend tests for:
1. **Permission matrix:** VW never receives NRW fields (UI and MSW); FE cannot acknowledge; export hidden without the grant; masking for every role except SA and UA.
2. **Read-only guard:** a test that scans the rendered routes for forbidden command labels (Start, Stop, Open valve, Close valve, Setpoint, Write, Reset PLC) outside Phase 2 placeholders.
3. **Received values:** no edit action on telemetry or meter-read rows.
4. **Maker-checker:** a role-permission change creates a pending approval; the maker cannot approve it; approval applies the change and writes audit before and after values.
5. **Scope:** a UA in Jhansi gets 403 or empty results for another ULB by forced URL.
6. **Formulas:** F-34, F-35 and F-36 reproduce the PRD worked examples (Etawah: b = 0.18367; 16.78 L/s at 56.27 m, η 73.94%; 16.815 kW).
7. **Settings:** every Appendix B row exists with its default; Reset to default works.
8. **Registry:** every screen's IDs exist; Coverage totals match.
9. **Accessibility smoke test** (axe or similar) on the shell, a table page, a drawer, a wizard and a chart page.
10. **Responsive:** screenshots at 1366, 1024 and 390 for 10 key screens, saved to `wms-mock/docs/screens-v1.6/`.

### 13. Delivery order, staging and commit messages

Work in these batches. After each one: run the checks, stage the files with `git add`, and give a commit message. **Never run `git commit`.**

| # | Batch | Suggested message |
|---|---|---|
| 1 | Audit report and batch plan | `misc: add v1.6 mock audit and requirement gap report` |
| 2 | Shared components, page anatomy, button system, states | `misc: standardise wms-mock page header, buttons, tables and states` |
| 3 | Data layer: persistence, permission matrix, errors, audit, demo clock | `feat: make wms-mock actions persist with role permissions, audit and standard errors` |
| 4 | Settings hub and all configuration screens (section 6) | `feat: add wms-mock settings hub with PRD 15.2 defaults and CA-01..CA-17 screens` |
| 5 | Module screens completed (section 7), one commit per module if large | `feat: complete wms-mock <module> screens against PRD v2.4.1` |
| 6 | Trends and electrical three-graph views | `feat: add instrument-wise trends and live/simulated/datasheet equipment graphs` |
| 7 | Responsive and accessibility fixes | `fix: make wms-mock usable at 1366, tablet and phone widths with WCAG AA` |
| 8 | Registry, Coverage page, formulas page | `feat: add requirement registry and coverage page to wms-mock` |
| 9 | Tests | `misc: add permission, read-only, formula and coverage tests to wms-mock` |
| 10 | Docs: `wms-mock/CLAUDE.md` and version history | `misc: update wms-mock CLAUDE.md for prompt v1.6` |

If a batch only fixes broken behaviour, use `fix:`. If it changes an agreed screen's behaviour, use `cr:`.

### 14. Final report and docs

1. Write `wms-mock/docs/report-v1.6.md`:
   - what changed per batch;
   - the Coverage totals (Interactive, Static, Missing, Phase 2, Backend-only) before and after;
   - test results;
   - screenshots;
   - every Proposed item;
   - every conflict resolved;
   - open questions.
2. Update **`wms-mock/CLAUDE.md`**:
   - latest prompt v1.6;
   - new components and where they live;
   - the permission matrix file;
   - the registry;
   - demo controls;
   - new checks;
   - open items.
3. Update the `wms-mock/` note in the root `CLAUDE.md` from "latest: v1.5" to "latest: v1.6".
4. List all staged files and the proposed commit messages in order.

---

## For the BA: points to decide (not part of the prompt)

1. **Simulated graph for non-pump equipment:** EN-09 has no simulation for these items, so the prompt shows "Not available" with a Proposed calculated curve behind a demo switch. A change request is needed if UMPESL wants it in the product.
2. **Phase counts:** SRS v1.3 Table 8 counts 5 Expansion rows, while PRD v2.4.1 has 29 EXP rows. The prompt follows the PRD for badges. The SRS should be realigned.
3. **No wireframe for 98 IDs:** these PRD IDs have no W-screen in SRS Table 37. The audit will propose screens; review its list before batch 5.
4. **UI Option 1 vs Figma v1.5:** decision 15 approves the default Medusa admin UI. The prompt keeps the v1.5 Figma tokens but asks for Medusa-style page anatomy. Confirm this is acceptable to UMPESL.
5. **Electrical data gaps** (from the 12-12-2026 review, still open):
   - no data for Jhansi, Hardoi, Raebareli, Unnao, Badaun;
   - Farrukhabad head mismatch;
   - misfiled Lalitpur sheet in the Banda folder;
   - scanned datasheets;
   - no per-phase V/I, kW or PF tags.
   - PRD 15.2 gives the HLT range as 0–20 m, against "2 PSI" in the I/O lists: confirm at commissioning.

---

## Appendix A: PRD v2.4.1 requirement checklist (271 IDs)

Phase: MVP = P1 (Pilot); EXP = P1 (Expansion); Phase 2 = greyed placeholder. Wireframe from SRS v1.3 Table 37; "—" means no wireframe, so the audit must place it.

### M1 User and access management (19)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M1-01 | Scope hierarchy with optional levels | MVP | W-01, W-09, W-48, W-49 |
| M1-02 | Staff login | MVP | W-05, W-06 |
| M1-03 | Consumer login | MVP | W-05, W-37 |
| M1-04 | Roles | MVP | W-01, W-02, W-04 |
| M1-05 | User management | MVP | W-03 |
| M1-06 | Temporary cross-ULB access | MVP | W-03 |
| M1-07 | Consumer master upload | MVP | — |
| M1-08 | Consumer profile | MVP | — |
| M1-09 | Soft delete and recovery | MVP | W-03 |
| M1-10 | Audit trail | MVP | W-02, W-03, W-04 |
| M1-11 | Personal-data masking | MVP | W-40, W-55 |
| M1-12 | Maker-checker | MVP | W-02, W-04, W-18, W-55 |
| M1-13 | Access review | MVP | — |
| M1-14 | Future project setup | MVP (platform) | — |
| M1-15 | Biometric and corporate SSO | Phase 2 | — |
| M1-16 | Super Admin write access after go-live (ownership mode) | MVP | W-51 |
| M1-17 | Project onboarding wizard | MVP | W-48, W-49 |
| M1-18 | Level labels per project | MVP | W-48 |
| M1-19 | Project and local-body go-live status | MVP | W-49 |

### M2 SCADA ingestion and live monitoring (20)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M2-01 | Town SCADA connector | MVP | W-11, W-50 |
| M2-02 | Tag registry | MVP | W-12, W-52 |
| M2-03 | Timestamp integrity | MVP | — |
| M2-04 | Buffer and replay | MVP | W-15 |
| M2-05 | Live site view | MVP | W-13 |
| M2-06 | Trends | MVP | W-15 |
| M2-07 | Data quality flags | MVP | W-12, W-13, W-15, W-18 |
| M2-09 | WTP, STP and ETP live view (read-only) | MVP | W-53 |
| M2-10 | Remote pump and valve control | Phase 2 | — |
| M2-11 | Configurable sites, equipment and sensors | MVP | W-12, W-13 |
| M2-12 | Raw payload log and ingestion report | MVP | W-15 |
| M2-13 | Pump electrical monitoring and rolling baselines | MVP | W-14, W-35, W-36 |
| M2-14 | Versioned ingestion API contract | MVP | — |
| M2-15 | Configured instrument with no data | MVP | W-42 |
| M2-16 | PLC registry and PLC health | MVP | W-11, W-42, W-50 |
| M2-17 | Tag-to-GIS asset mapping | MVP | W-12, W-42, W-43 |
| M2-18 | P&ID builder for PLC/SCADA views | MVP | W-54 |
| M2-19 | ULB SCADA Viewer (full ULB P&ID view) | MVP | — |
| M2-20 | Sectioned plant SCADA view | MVP | W-53, W-54 |
| M2-21 | Data-source logins and keys | MVP | W-50 |

### M3 Smart meters and basic billing (20)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M3-01 | Ripple adapter | MVP | W-16 |
| M3-02 | Frame decoding | MVP | W-16 |
| M3-03 | Duplicate and late handling | MVP | W-16 |
| M3-04 | Gap fill from meter buffer | MVP | — |
| M3-05 | Meter events | MVP | W-17 |
| M3-06 | Meter health | MVP | W-16, W-17 |
| M3-07 | Tamper detection | MVP if flag | W-17 |
| M3-08 | Xylem adapter | MVP | W-16 |
| M3-09 | Baylan adapter | MVP | W-16 |
| M3-10 | Estimated consumption | MVP | W-18, W-24, W-33 |
| M3-11 | Consumer daily usage | MVP | — |
| M3-12 | High-consumption alert | MVP | — |
| M3-13 | Prepaid and remote valve | Phase 2 | — |
| M3-14 | Tariff configuration | MVP | W-39 |
| M3-15 | Bill generation | MVP | W-39 |
| M3-16 | Estimated bill | MVP | W-39, W-47 |
| M3-17 | Manual payment tracking | MVP | W-40 |
| M3-18 | Backdated tariff adjustment and re-billing | MVP | W-39 |
| M3-19 | Bill notifications | MVP | W-47 |
| M3-20 | Meter installation mapping | MVP | W-55 |

### M4 GIS and hydraulic model (36)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M4-01 | Hydraulic model as an overlay on the GIS map | MVP | W-22 |
| M4-02 | .inp upload and versions | MVP | W-23 |
| M4-03 | GIS layer upload | MVP | — |
| M4-04 | Topology kept as delivered | MVP | — |
| M4-05 | Configurable legend colours | MVP | W-10, W-19 |
| M4-06 | Basemap | MVP | W-19 |
| M4-07 | Attribute table | MVP | — |
| M4-08 | Map filters | MVP | W-19 |
| M4-09 | Click-through | MVP | — |
| M4-10 | Theoretical vs real-world model validation | MVP | W-21, W-23 |
| M4-11 | Alarm limits from field data | MVP (later) | W-27 |
| M4-12 | Network editing in WMS | Phase 2 | — |
| M4-13 | Digital Twin: scenario simulation and live calibration | Phase 2 | W-20 |
| M4-14 | Source-to-end tracing | MVP | W-21, W-44 |
| M4-15 | Model version comparison | MVP | — |
| M4-16 | Unified monitoring | MVP | W-21 |
| M4-17 | Network connection verification | MVP | W-21, W-23 |
| M4-18 | Flow unit display | MVP | W-08, W-10 |
| M4-19 | Consumer-to-pipe link | MVP | W-21, W-44 |
| M4-20 | Sensor tab | MVP | W-21 |
| M4-21 | Asset ID protection | MVP | W-09, W-43 |
| M4-22 | Bulk point updates | MVP | — |
| M4-23 | GIS and model export | MVP | — |
| M4-24 | Extended-period simulation | MVP | W-20, W-23 |
| M4-25 | Approved and actual model layers | MVP | W-22 |
| M4-26 | Simulated versus live comparison | MVP | W-20, W-23, W-36, W-45 |
| M4-27 | Basic operating recommendations | MVP | W-20, W-35, W-36 |
| M4-28 | Flow control valve position | MVP | W-13 |
| M4-29 | 3D / elevation view | MVP; 3D sim Phase 2 | W-06, W-22 |
| M4-30 | New assets from file uploads | MVP | — |
| M4-31 | Pilot model calibration | MVP | W-45 |
| M4-32 | Valve isolation trace | MVP | W-44 |
| M4-33 | Diameter styling and pressure filter | MVP | W-45 |
| M4-34 | Layer dependency rules | MVP | — |
| M4-35 | Pressure sensor layer and model vs live | MVP | W-45 |
| M4-36 | Treatment plants on the GIS map | MVP | — |

### M5 Water balance and NRW (10)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M5-01 | Daily DMA balance | MVP | W-18, W-24 |
| M5-02 | Completeness rule | MVP | W-10, W-17, W-24, W-33 |
| M5-03 | Sub-DMA balance | MVP | W-09, W-24, W-25 |
| M5-04 | Minimum Night Flow (MNF) | MVP | W-10, W-25, W-26 |
| M5-05 | IWA component split | MVP | W-24 |
| M5-06 | Loss cost | MVP | W-10, W-24 |
| M5-07 | Role restriction | MVP | W-02, W-24, W-33 |
| M5-08 | Target tracking | MVP | W-10, W-24, W-33 |
| M5-09 | Economic level of leakage and pressure optimisation | Phase 2 | — |
| M5-10 | Data-gated analytics behind feature flags | MVP | W-06, W-14, W-22, W-35 |

### M6 Alarms and notifications (11)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M6-01 | Threshold rules | MVP | W-27 |
| M6-02 | Priorities | MVP | W-08, W-27, W-28, W-29 |
| M6-03 | Acknowledge and close | MVP | W-28 |
| M6-04 | Stale and loss-of-data alarms | MVP | W-27, W-28 |
| M6-05 | Deadband and delay | MVP | W-10, W-12, W-27 |
| M6-06 | Tank and pressure alarms | MVP | W-10, W-27, W-28 |
| M6-07 | Burst indication | MVP | W-10, W-26, W-27, W-28 |
| M6-08 | Meter event alarms | MVP | W-17 |
| M6-09 | Notifications | MVP | W-07, W-27, W-28, W-29 |
| M6-10 | Escalation | MVP | W-10, W-28, W-29 |
| M6-11 | AI anomaly detection | EXP | W-46 |

### M7 Assets, complaints and work orders (11)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M7-01 | Asset registry | MVP | W-32 |
| M7-02 | Asset-to-tag link | MVP | W-12, W-32 |
| M7-03 | Consumer complaint | MVP | W-08, W-30, W-37, W-38 |
| M7-04 | Staff complaint entry | MVP | W-30 |
| M7-05 | Work order creation | EXP | W-26, W-28, W-30, W-31 |
| M7-06 | Field execution | EXP | W-31 |
| M7-07 | Offline capture | MVP | W-31 |
| M7-08 | Service levels | MVP | W-08, W-30 |
| M7-09 | Preventive maintenance | EXP | W-32 |
| M7-10 | Inventory and spares | EXP | W-32 |
| M7-11 | PM tool link | Phase 2 | — |

### M8 Dashboards, reports and apps (13)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| M8-01 | Executive dashboard | EXP | W-33 |
| M8-02 | ULB dashboard | MVP | W-33 |
| M8-03 | Control room view | Phase 2 | — |
| M8-04 | Data-quality board | MVP | W-15 |
| M8-05 | UPJN reports | MVP | W-34 |
| M8-07 | Exports | MVP | W-34 |
| M8-08 | Staff mobile app | MVP | W-31 |
| M8-09 | Consumer app | MVP | W-37 |
| M8-10 | Scheduled report email | EXP | W-07, W-29, W-34 |
| M8-11 | AI executive summary | Phase 2 | — |
| M8-12 | Staff console in Hindi | Phase 2 | W-01, W-07, W-08 |
| M8-13 | Billing dashboard | EXP | W-41 |
| M8-14 | Consumer bill view and billing history | MVP | W-40, W-47 |

### TP Technical Proposal additions (55)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| TP-01 | Meter inventory register | MVP | W-17 |
| TP-02 | Meter reassignment | MVP | W-55 |
| TP-03 | Session and IP access rules | MVP | W-05 |
| TP-04 | Source water-quality display and alerts | MVP | W-38 |
| TP-05 | Consumer benchmarking | MVP | — |
| TP-06 | Reading validation exception queue | MVP | W-18 |
| TP-07 | Open APIs | MVP | — |
| TP-08 | Asset condition scoring | EXP | W-06, W-32 |
| TP-09 | OGC layer publishing | MVP | — |
| TP-10 | Map and GIS report export to PDF | MVP | — |
| TP-11 | Periodic water audit report | MVP | W-24, W-34 |
| TP-12 | Demand forecast (Prophet + ARIMA) | EXP | W-06, W-46 |
| TP-13 | Days-to-empty for tanks | MVP | W-13, W-36 |
| TP-14 | Supply-demand balance view | MVP | — |
| TP-15 | Statistical anomaly detection | MVP | W-25, W-46 |
| TP-16 | Leak likelihood heatmap | EXP | W-25, W-26 |
| TP-17 | Loss event categorisation | MVP | W-26 |
| TP-18 | Volume lost per event | MVP | — |
| TP-19 | Emergency response view | MVP | W-28 |
| TP-20 | Pump efficiency and energy dashboard | EXP | W-06, W-14, W-35, W-36 |
| TP-21 | Meter battery depletion prediction | MVP | W-17 |
| TP-22 | Sensor calibration due alerts | MVP | — |
| TP-23 | Time-slider playback | EXP | W-15 |
| TP-24 | Manual meter reading with photo | MVP | W-18 |
| TP-25 | Field fault reporting | MVP | W-30, W-31 |
| TP-26 | Sensor status list on mobile | MVP | W-31 |
| TP-27 | Consumer service requests | MVP | W-30, W-37 |
| TP-28 | Planned outage notifications | MVP | W-07, W-38, W-44 |
| TP-29 | Citizen portal | EXP | W-06, W-38 |
| TP-30 | Outage board and announcements | EXP | W-06, W-38 |
| TP-31 | Public water-quality dashboard | EXP | W-06, W-38 |
| TP-32 | Global search | MVP | W-01 |
| TP-33 | WCAG 2.1 AA accessibility | MVP | W-01, W-38 |
| TP-34 | Water-quality compliance dashboard | MVP | — |
| TP-35 | Configurable consumer fields | MVP | — |
| TP-36 | Meter status lifecycle | MVP | W-17 |
| TP-37 | Pressure and consumption heatmaps | MVP | — |
| TP-38 | Days-to-empty alarm | MVP | W-13, W-27 |
| TP-39 | Unexpected valve position alert | MVP | W-13 |
| TP-40 | Pump run status and schedule view | MVP | W-13, W-14, W-20 |
| TP-41 | Spare low-stock alert | EXP | W-32 |
| TP-42 | Asset maintenance history | EXP | W-31, W-32 |
| TP-43 | Responsive tablet layout | MVP | W-01 |
| TP-44 | Consumer CSV download | MVP | — |
| TP-45 | API documentation and versioning | MVP | — |
| TP-46 | Bulk meter import | MVP | W-16 |
| TP-47 | Full data export per ULB | MVP | W-34 |
| TP-48 | Direct sensor push API | MVP | — |
| TP-49 | Uptime and supply tiles | MVP | W-33 |
| TP-50 | PDF export | MVP | W-15, W-33, W-34 |
| TP-51 | GIS visual report | EXP | — |
| TP-52 | Dashboard share link | MVP | W-33 |
| TP-53 | Vendor sandbox and simulation file | MVP | W-16 |
| TP-54 | Predictive maintenance alerts | EXP | — |
| TP-55 | Expansion ULB onboarding | EXP | — |

### CA Configuration and administration (17)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| CA-01 | UI text and labels | MVP | W-01, W-07, W-34, W-37 |
| CA-02 | Notification templates | MVP | W-07, W-29, W-37 |
| CA-03 | Lookup lists | MVP | W-08 |
| CA-04 | Cascading scope drop-downs | MVP | W-01, W-09 |
| CA-05 | Login and session policy | MVP | W-05, W-37 |
| CA-06 | Role-permission matrix editor | MVP | W-02, W-03 |
| CA-07 | Feature flags with data readiness | MVP | W-06, W-33, W-37, W-46 |
| CA-08 | Rules engines | MVP | W-10, W-27, W-29 |
| CA-09 | PLC/SCADA source configuration | MVP | W-11, W-12, W-50 |
| CA-10 | Meter vendor adapter | MVP | W-16, W-50 |
| CA-11 | Configuration audit, maker-checker and export | MVP | W-02, W-03, W-04, W-06, W-07, W-08, W-09, W-10, W-12, W-16, W-27 |
| CA-12 | Guided site configuration wizard | MVP | — |
| CA-13 | Tank geometry and level–volume form | MVP | — |
| CA-14 | Thresholds, units and rates settings | MVP | W-10, W-19 |
| CA-15 | Logo per level | MVP | W-48, W-49 |
| CA-16 | Instrument and equipment types | MVP | W-52 |
| CA-17 | Hydraulic model configuration | MVP | — |

### EN Energy analytics (9)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| EN-01 | Electrical telemetry and calculated kWh | MVP | W-14, W-35 |
| EN-02 | Specific energy | EXP | W-33, W-35, W-36 |
| EN-03 | Wire-to-water efficiency and operating point | EXP | W-14, W-35, W-36 |
| EN-04 | Efficiency degradation and operating band | EXP | — |
| EN-05 | Power factor and unbalance | EXP | — |
| EN-06 | Energy cost per kL | EXP | — |
| EN-07 | Energy loss against design and trend charts | EXP | W-33, W-35 |
| EN-08 | Energy audit report | EXP | W-34, W-35 |
| EN-09 | Performance comparison graphs for energy equipment | EXP | — |

### AR Access rules (12)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| AR-01 | ULB isolation: every query, map tile, export and report is filtered server-side by project_id and ulb_id. A… | MVP | — |
| AR-02 | Temporary cross-ULB access is granted only by the Super Admin, with an end date, and is audited | MVP | — |
| AR-03 | Consumer personal data (name, mobile, address, identity fields) is visible only to Super Admin and ULB Admin | MVP | — |
| AR-04 | Export is available to Super Admin and ULB Admin by default; Super Admin may grant it to other roles | MVP | — |
| AR-05 | Viewer never sees NRW volumes, percentages or loss cost | MVP | — |
| AR-06 | Field Engineer views alarms but does not acknowledge or close them | MVP | — |
| AR-07 | Deletes are soft and logged; only Super Admin recovers | MVP | — |
| AR-08 | Access review is done by Super Admin and ULB Admin; the WMS reminds them at the interval they set: monthly,… | MVP | — |
| AR-09 | Bulk updates need no second approver by default. Super Admin, ULB Admin and Management users can require a… | MVP | — |
| AR-10 | The WMS does not ask for Aadhaar, voter ID or ration card numbers or documents. If such fields arrive in a… | MVP | — |
| AR-11 | Consumer sees only connections whose mobile number in the master matches the OTP-verified number | MVP | — |
| AR-12 | After a project goes live, Super Admin write access on it follows the project's ownership mode: kept, with… | MVP | W-51 |

### SEC Security (19)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| SEC-01 | Read-only Phase 1: no write path to any PLC, SCADA or meter; command API not deployed | MVP | W-52, W-53, W-54 |
| SEC-02 | No inbound port into the OT network and no connection from the WMS to any PLC, SCADA or meter. Telemetry and… | MVP | — |
| SEC-03 | TLS 1.2 or higher for every API (HTTPS); plaintext refused; PLCs, SCADA and meter vendors call the Data… | MVP | — |
| SEC-04 | Rate limiting at the ingestion endpoint for every source, and allow-listing of source addresses where the… | MVP | — |
| SEC-05 | Unique credentials per PLC/RTU and per meter vendor, held in AWS Secrets Manager (S76), rotated every 90… | MVP | — |
| SEC-06 | Source and receipt timestamps both stored | MVP | — |
| SEC-07 | WMS stays outside the SCADA control zone and must not lower the IEC 62443 SL2 posture | MVP | — |
| SEC-08 | Any future command path (Phase 2) needs maker-checker approval with step-up OTP and must respect the site… | MVP | — |
| SEC-09 | Staff are invited by email by Super Admin and sign in with email + password; once an SMS provider is… | MVP | — |
| SEC-10 | Tenant and ULB isolation enforced server-side | MVP | — |
| SEC-11 | Encryption at rest for databases, object storage and streams, with keys held in AWS KMS (S76) | MVP | — |
| SEC-12 | Tamper-evident audit, 5 years, Excel and CSV export | MVP | — |
| SEC-13 | Personal data minimised, encrypted, visible to P1 and P5 only; identity numbers not requested and, where… | MVP | — |
| SEC-14 | WAF (Web Application Firewall), OWASP Top 10 defences, third-party penetration test before go-live | MVP | — |
| SEC-15 | Versioned backups with object lock; restore rehearsed in UAT | MVP | — |
| SEC-16 | Data residency in India | MVP | — |
| SEC-17 | Ingestion source allow-list: each PLC/SCADA source and meter vendor posts only to its own endpoint with its… | MVP | — |
| SEC-18 | No public tunnel carries real site data. Public tunnels are allowed only for local developer trials with… | MVP | — |
| SEC-19 | No user, including Super Admin, and no configuration can change or delete a received value: PLC and SCADA… | MVP | W-51 |

### NFR Non-functional (10)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| NFR-01 | Sustained ingestion | MVP (NFR) | — |
| NFR-02 | Burst ingestion without loss | MVP (NFR) | — |
| NFR-03 | SCADA tags per ULB | MVP (NFR) | — |
| NFR-04 | Meters per ULB | MVP (NFR) | — |
| NFR-05 | Consumer app users | MVP (NFR) | — |
| NFR-06 | Concurrent staff sessions | MVP (NFR) | — |
| NFR-07 | Dashboard load | MVP (NFR) | — |
| NFR-08 | SCADA display latency | MVP (NFR) | — |
| NFR-09 | Map refresh | MVP (NFR) | — |
| NFR-10 | Meter data freshness | MVP (NFR) | — |

### AV Availability and retention (9)

| ID | Requirement | Phase | Wireframe |
|---|---|---|---|
| AV-01 | RPO (Recovery Point Objective) 5 minutes or less | MVP | — |
| AV-02 | RTO (Recovery Time Objective) 1 hour or less for one zone; 4 hours or less for full platform | MVP | — |
| AV-03 | Availability target 99.5% monthly for web and apps, excluding agreed maintenance | MVP | — |
| AV-04 | No telemetry loss during a WMS outage: the PLC/SCADA API resends missed values with their original timestamps… | MVP | — |
| AV-05 | Metrics, logs and traces for every service; dashboard of connector health, ingestion lag and queue depth | MVP | — |
| AV-06 | Alerting to the support team on ingestion lag, failed jobs and certificate expiry | MVP | — |
| AV-07 | P0 features for O&M (Operations and Maintenance): live SCADA monitoring, critical burst and pressure alarm… | MVP | — |
| AV-08 | Retention for telemetry, meter reads, alarms and registry records: 5 years online. Analogue values are stored… | MVP | — |
| AV-09 | Disaster recovery: a warm standby of the platform in AWS ap-south-2 Hyderabad (EKS, TimescaleDB standby, RDS… | MVP | — |

## Appendix B: PRD 15.2 configurable defaults (seed every one in Settings)

| Setting | Default | Basis |
|---|---|---|
| Terminal (service) pressure at CPP/AZP | 21 m (editable) | Tender S23 p.408; CPHEEO 17–21 m |
| Per-capita supply norm | 150 lpcd + 15% UFW | Tender |
| PLC offline time (no push) | 5 minutes per PLC (editable) | M2-16; S83 |
| Push rate limit per login | 3 pushes a second (editable by Super Admin) | M2-01, M2-21; S53, S83 |
| Super Admin write-access grant | 2 hours, 24 hours, chosen end time or until revoked | M1-16; S87 |
| Digital tag storage | On change, with a 60-second heartbeat; analogue tags every value | AV-08; S87 |
| NRW target | 20%; 15% and 10% shown as references | CPHEEO, AMRUT 2.0 |
| Peak factor | 3 | Tender |
| Residual chlorine, turbidity, pH | 0.2–1.0 mg/L; P2 above 1 NTU, P1 above 5 NTU; 6.5–8.5 | IS 10500 as cited in the tender |
| Water-quality sampling schedule | Tender frequency | Tender |
| Night-flow window | 02:00–04:00 IST | S64 |
| Burst rule | Pressure drop of 0.5 psi (about 0.35 m) with a flow rise; P1 alert within 5 minutes | S47, S64 |
| Flow surge | Above 150% of the same-hour 7-day baseline | Default |
| Tank level bands | 0–100% in 10% steps; LL 10%, L 20%, H 90%, HH 100% | S64; default steps |
| Deadband, on-delay, off-delay | 0.5% of span, 30 s, 60 s | S64 |
| Tank mass-balance tolerance | 5% per hour | S64 |
| Stale data | 3 missed expected intervals | Default |
| Days-to-empty alert (TP-38) | Below 24 hours | S60; default |
| Unacknowledged P1 escalation | After 3 hours | Default |
| Missing-read estimate (F-05) | Same meter, average daily consumption over the previous 90 days | S54; default method |
| Consumer high-use alert | Above 1.5 × own 30-day average; zero read for more than 2 days | S66, S10 |
| Meter down | No data for more than 24 hours | S10, S14 |
| Login lockout | 5 failed attempts, then 15 minutes | Default (CA-05) |
| Power factor alert (EN-05) | Below 0.95 | CPHEEO §5.24.2 |
| Pump efficiency alert (EN-04) | Below 75% | Tender p.357 |
| Pump operating band (EN-04) | Outside 75–120% of rated flow | Tender p.306 |
| Specific-energy baseline (EN-02) | Rolling 30 days; Etawah model reference 0.16–0.17 kWh/m³ | S57 |
| Recommendation rules | R1 to R8 as in 8.4.1 | S60; default |
| Instrument ranges | Per tag from the I/O lists; HLT 0–20 m; confirmed at commissioning | S53, S64 |
| Reported Hazen-Williams C | From each uploaded model; CPHEEO and tender values shown for comparison | S20, S24, S23 |
| Work-order GPS and photo | Mandatory for every type; Super Admin may set an exemption per type, none by default (M7-06) | S54 |
| NRW day completeness (M5-02) | 90% of meters reporting all hourly values; below it the day is "indicative" | F-04 (Cidroy default; share set in the WMS, S48) |
| P0 feature list | Live SCADA monitoring, critical burst and pressure alarm routing, daily operational and NRW reports; 30-minute response | S48 |
| Work-order repair SLA (P1 burst) | 24 hours, configurable per type | S02 |
| O&M reporting period | 24 months (tender) unless UMPESL confirms 60 | S23, S64 |
| Demand forecast switch-on (TP-12) | Per ULB when 90 days of clean daily flow exist for that DMA | Default (CA-07) |

## Appendix C: Wireframe catalogue W-01..W-55 (SRS v1.3 Table 37)

| ID | Screen | Requirements |
|---|---|---|
| W-01 | Console shell | CA-01, CA-04, M1-01, M1-04, M8-12, TP-32, TP-33, TP-43 |
| W-02 | Role-permission matrix editor | CA-06, CA-11, M1-04, M1-10, M1-12, M5-07 |
| W-03 | User invite and management | CA-06, CA-11, M1-05, M1-06, M1-09, M1-10 |
| W-04 | Maker-checker rule configuration and approval inbox | CA-11, M1-04, M1-10, M1-12 |
| W-05 | Login and session policy | CA-05, M1-02, M1-03, TP-03 |
| W-06 | Feature-flag console | CA-07, CA-11, M1-02, M4-29, M5-10, TP-08, TP-12, TP-20, TP-29, TP-30, TP-31 |
| W-07 | Editable text and templates | CA-01, CA-02, CA-11, M6-09, M8-10, M8-12, TP-28 |
| W-08 | Lookup list manager | CA-03, CA-11, M4-18, M6-02, M7-03, M7-08, M8-12 |
| W-09 | Hierarchy editor | CA-04, CA-11, M1-01, M4-21, M5-03 |
| W-10 | Thresholds and units settings | CA-08, CA-11, CA-14, M4-05, M4-18, M5-02, M5-04, M5-06, M5-08, M6-05, M6-06, M6-07, M6-10 |
| W-11 | PLC/SCADA connector and API credentials | CA-09, M2-01, M2-16 |
| W-12 | Tag master and mapping | CA-09, CA-11, M2-02, M2-07, M2-11, M2-17, M6-05, M7-02 |
| W-13 | Live site mimics | M2-05, M2-07, M2-11, M4-28, TP-13, TP-38, TP-39, TP-40 |
| W-14 | Pump card | EN-01, EN-03, M2-13, M5-10, TP-20, TP-40 |
| W-15 | Trends, ingestion log and data-quality board | M2-04, M2-06, M2-07, M2-12, M8-04, TP-23, TP-50 |
| W-16 | Meter vendor adapter configuration | CA-10, CA-11, M3-01, M3-02, M3-03, M3-06, M3-08, M3-09, TP-46, TP-53 |
| W-17 | Meter health | M3-05, M3-06, M3-07, M5-02, M6-08, TP-01, TP-21, TP-36 |
| W-18 | Reading exception queue and manual override | M1-12, M2-07, M3-10, M5-01, TP-06, TP-24 |
| W-19 | GIS layer style settings | CA-14, M4-05, M4-06, M4-08 |
| W-20 | Simulation run | M4-13, M4-24, M4-26, M4-27, TP-40 |
| W-21 | Source-to-end trace | M4-10, M4-14, M4-16, M4-17, M4-19, M4-20 |
| W-22 | 3D / elevation view | M4-01, M4-25, M4-29, M5-10 |
| W-23 | Model validation report | M4-02, M4-10, M4-17, M4-24, M4-26 |
| W-24 | DMA water balance | M3-10, M5-01, M5-02, M5-03, M5-05, M5-06, M5-07, M5-08, TP-11 |
| W-25 | MNF analysis | M5-03, M5-04, TP-15, TP-16 |
| W-26 | Leak-likelihood heatmap | M5-04, M6-07, M7-05, TP-16, TP-17 |
| W-27 | Alarm rule editor | CA-08, CA-11, M4-11, M6-01, M6-02, M6-04, M6-05, M6-06, M6-07, M6-09, TP-38 |
| W-28 | Alarm console | M6-02, M6-03, M6-04, M6-06, M6-07, M6-09, M6-10, M7-05, TP-19 |
| W-29 | Escalation and notification matrix | CA-02, CA-08, M6-02, M6-09, M6-10, M8-10 |
| W-30 | Complaint list and SLA | M7-03, M7-04, M7-05, M7-08, TP-25, TP-27 |
| W-31 | Work order on mobile | M7-05, M7-06, M7-07, M8-08, TP-25, TP-26, TP-42 |
| W-32 | Asset registry, PM calendar and spares | M7-01, M7-02, M7-09, M7-10, TP-08, TP-41, TP-42 |
| W-33 | Executive dashboard with energy tile | CA-07, EN-02, EN-07, M3-10, M5-02, M5-07, M5-08, M8-01, M8-02, TP-49, TP-50, TP-52 |
| W-34 | Report builder and scheduler | CA-01, EN-08, M8-05, M8-07, M8-10, TP-11, TP-47, TP-50 |
| W-35 | Energy and efficiency dashboard | EN-01, EN-02, EN-03, EN-07, EN-08, M2-13, M4-27, M5-10, TP-20 |
| W-36 | Recommendations panel | EN-02, EN-03, M2-13, M4-26, M4-27, TP-13, TP-20 |
| W-37 | Consumer app before the SMS provider is configured | CA-01, CA-02, CA-05, CA-07, M1-03, M7-03, M8-09, TP-27 |
| W-38 | Citizen portal home, outage board and public water quality | M7-03, TP-04, TP-28, TP-29, TP-30, TP-31, TP-33 |
| W-39 | Tariff configuration and billing cycles | M3-14, M3-15, M3-16, M3-18 |
| W-40 | Bill and manual payment entry | M1-11, M3-17, M8-14 |
| W-41 | Billing dashboard | M8-13 |
| W-42 | PLC registry and PLC health | M2-15, M2-16, M2-17 |
| W-43 | Tag-to-GIS asset mapping | M2-17, M4-21 |
| W-44 | Valve isolation trace | M4-14, M4-19, M4-32, TP-28 |
| W-45 | Pressure sensors and pilot model calibration | M4-26, M4-31, M4-33, M4-35 |
| W-46 | Anomaly review: statistical and ML | CA-07, M6-11, TP-12, TP-15 |
| W-47 | Consumer app: bills and billing history | M3-16, M3-19, M8-14 |
| W-48 | Project onboarding: details and level names | M1-01, M1-17, M1-18, CA-15 |
| W-49 | Project onboarding: hierarchy and logos | M1-01, M1-17, M1-19, CA-15 |
| W-50 | Project onboarding: data sources and test push | M2-01, M2-16, M2-21, CA-09, CA-10 |
| W-51 | Super Admin write access after go-live | M1-16, AR-12, SEC-19 |
| W-52 | Instruments and tag sheet upload | M2-02, CA-16, SEC-01 |
| W-53 | WTP SCADA view: plant overview | M2-09, M2-20, SEC-01 |
| W-54 | WTP SCADA view: area page | M2-18, M2-20, SEC-01 |
| W-55 | Meter installation mapping upload | M3-20, TP-02, M1-11, M1-12 |

## Appendix D: Equipment datasheet library seed (received 12-12-2026)

| ULB | Type | kW | Duty LPM | Head m | Max LPM | Shut-off m | Motor η % | Pump η % |
|---|---|---|---|---|---|---|---|---|
| Farrukhabad | Submersible | 18.5 | 1,000 | 65 | 1,300 | 122 | 83 | 74 |
| Etawah | Submersible | 15 | 980 | 59 | 1,300 | 108 | 83 | 74 |
| Kanpur | VT | 18.5 | 2,100 | 35 | 4,440 | 38.46 | 92.6 | 75.14 |
| Bareilly | Submersible | 26 | 2,100 | 51 | 2,700 | 79 | 82.6 | 74 |
| Pilibhit | Submersible | 18.5 | 1,700 | 43 | 2,100 | 91 | 83 | 69 |
| Shahjahanpur | Submersible | 18.5 | 1,500 | 54 | 2,000 | 96 | 80.5 | 76 |
| Lakhimpur | Submersible | 15 | 1,230 | 54.1 | 1,700 | 81 | 84 | 77 |
| Sitapur | Submersible | 15 | 1,120 | 54 | 1,700 | 81 | 84 | 77 |
| Jalaun | Submersible | 11 | 1,000 | 40 | 1,300 | 67 | 84 | 75.5 |
| Jalaun | VT | 30 | 2,800 | 42 | 4,500 | 51.07 | 93.6 | 80.74 |
| Banda | VT | 18.5 | 1,850 | 38 | 2,583 | 52.57 | 92.6 | 76.23 |
| Lalitpur | VT | 15 | 1,400 | 40 | 2,050 | 48.61 | 92.1 | 73.3 |
| Lucknow | VT | 18.5 | 1,560 | 44 | 2,667 | 54.58 | 92.6 | 76 |

Other equipment ratings to seed (from the text-layer datasheets):
- **Transformer:** Banda and Kanpur 100 kVA, 11/0.415 kV Dyn, HV 5.25 A / LV 133.34 A, losses 475 W at 50% and 1,650 W at 100% load, reactance 4.37%, taps +7.5% to −15% in 2.5% steps, EEL-1.
- **Servo stabiliser:** 40/50/60 kVA, input 230–450 V, output 415 V ± 1%, PF above 0.95.
- **DG sets:** 7.5/10/15 kVA single-phase, 1500 rpm, PF 0.8, tank 50–80 L.
- **AMF panel:** 82.5–100 kVA DG, 415 V, CT 200/5, RS-485 and CAN controller.
- **Banda PCC/MCC:** 18.5 kW soft-starter feeders; APFC 50 kVAr in 2, 3 and 5 kVAr steps; multifunction meter.
- **Motor sheets:** Farrukhabad 41.7 A, PF 0.75, overall η 61.4%; Etawah power absorbed 12.5 kW; 2,900 rpm, 415 V (+6 / −15%), class F, IP68.
- **No electrical data:** Jhansi, Hardoi, Raebareli, Unnao, Badaun. Show "Datasheet awaited".