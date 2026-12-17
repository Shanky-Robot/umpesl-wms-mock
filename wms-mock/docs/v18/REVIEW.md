# v1.8 – Console shell and governance prompt: review against PRD v2.4.1

Prompt received 17-12-2026 (relayed from Shanky): "Refactor the global console shell and governance flows … to match PRD v2.4.1 (W-01, W-02, W-04, W-06, W-48 to W-51)". Each item was checked against the PRD text and the earlier decisions (D-60, OP-39, OP-52, D-112, D-115, D-120). Branch `wms-mock-v1.7`, decisions D-124 to D-131.

Legend: **Done before** = already in the mock; **Added** = built in this round; **Kept as decided** = the prompt differs from an earlier decision, which stays.

## 1. Header and scope bar (W-01, CA-04, M1-01, M1-18, CA-15, TP-32, SEC-01)

| Item | PRD | Verdict | Result |
|---|---|---|---|
| Cascading Project → Circle → ULB → DMA → Sub-DMA; picking a parent resets the children | W-01, CA-04 | Valid | Done before for Circle to Sub-DMA. **Added** Project as the first segment (D-125). |
| Two demo projects: UMPESL AMRUT 2.0 (5 pilot ULBs, 5 levels) and Purnia (7 zones) | M1-01, 16.2.35 | Valid | Done before. The UMPESL project also lists 12 Expansion ULBs as "onboarding" (D-50). |
| Purnia: "ULB" relabelled "Zone"; Circle, DMA, Sub-DMA hidden | M1-01, M1-18 | Valid | Done before (labels per project; menus, scope bar, breadcrumbs). |
| Logo per level with fallback | CA-15 | Valid | Done before (one scope logo, D-112). Wizard step 4 now sets it per level (D-130). |
| Global search across sites, tags, assets, masked consumers, alarms, tickets | TP-32 | Valid | Done before for sites, tags, pumps, consumers (masked), meters, alarms, complaints. **Added** assets and work orders (D-131). |
| Data-age badge, SCADA live vs meter data | W-01, M8-12 | Valid | **Added** in the status strip: green "SCADA live" (orange when older than 5 min) and a dashed "Meters up to …" badge (D-124). |
| Alarm bell with P1/P2/P3 counts | W-01 | Valid | **Added**: open, unacknowledged alarms in the user's scope; opens the alarm list. The notifications bell stays. |
| Persistent "Phase 1 · Monitoring only · No field control" badge | W-01, SEC-01 | Valid | **Added** back (v1.7 had folded it into Demo build info). D-124. |

## 2. Persona switcher and enforcement (AR-01 to AR-12)

| Item | PRD | Verdict | Result |
|---|---|---|---|
| Switch between SA, PA, MG, DE, UA (Jhansi), CR, FE, VW | – | Valid | Done before: user menu › Switch role (demo); also UA Bareilly, PA Purnia and Support. |
| Viewer: NRW replaced with "Not available for your role (AR-05)", no Export | AR-05 | Valid | Done before (enforced in the mock API too). Text now names AR-05. |
| Mask name, mobile, address for everyone except SA and UA | AR-03, M1-11 | Valid per PRD, **kept as decided** | Shanky's 12-12 decision gives the Project Admin the same access inside its project, so PA also sees personal data (D-126). Others need the personal-data grant (OP-52). |
| Aadhaar last 4 only | AR-10, M3-20 | Partly valid | The WMS never asks for Aadhaar; only the meter installation sheet carries it and only the last 4 digits are kept, masked. Done before there; no Aadhaar field added elsewhere (D-127). |
| Field Engineer: alarms view-only | AR-06 | Valid | Done before (Acknowledge and Close disabled, API refuses). |
| Super Admin on a live client-owned project: read-only banner until the PA grants 2 h / 24 h / custom / until revoked with a reason; countdown; revoke | M1-16, AR-12, W-51 | Valid | Done before: banner, API refusal of every write, grant form, revoke, audit. **Added** the live countdown (D-129). The grant is given by the Project Admin (switch to "PA · Purnia"), as W-51 says. |

## 3. Onboarding wizard and maker-checker (W-48 to W-50, W-02, W-04, CA-06, CA-11)

| Item | PRD | Verdict | Result |
|---|---|---|---|
| Resumable 9-step wizard; project value for Super Admin only | M1-17 | Valid | Done before. |
| Step 2 levels and EN/HI labels | W-48, M1-18 | Valid | Done before. **Added** the header / breadcrumb / report-title preview. |
| Step 3 hierarchy with a per-local-body "Data live" wave toggle | W-49, M1-19 | Valid | **Added** for zones-only projects (where local bodies are the top level). |
| Step 4 logos | W-49, CA-15 | Valid | **Changed** from client/operator logos to one logo per level. |
| Steps 5, 6, 8, 9 (users, data gate files, SCADA pages, review and go-live with ownership mode) | M1-17 | Valid | Done before. |
| Step 7 data sources and test push | W-50, M2-21 | Valid | **Added** the test push (accepted and rejected readings, stamped source). |
| Approval inbox with before/after, no self-approval | W-04, M1-12 | Valid | Done before. |
| Role-permission matrix edits always need a second approver (locked row) | CA-06, CA-11 | Valid | The locked "Always" row was done before, but the matrix could not be edited. **Added** matrix editing with reason, locked cells and maker-checker (D-128). Other actions keep "none by default" (W-04). |
| Use Medusa UI primitives | – | Already so | The mock is built on @medusajs/ui with the v1.5 tokens; nothing to change. |
| "Refactor" the shell | – | Done in place | Following the mock rule "restyle, don't remove": no screen, route or test ID was lost. |

## Checks

`tests/scripts/checks-v18.cjs`: V18-01 shell, V18-02 Purnia levels, V18-03 grant countdown and revoke, V18-04 matrix maker-checker and locked cells, V18-05 wizard, V18-06 Viewer and Field Engineer, V18-00 no page errors.
