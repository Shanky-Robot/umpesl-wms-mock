# PRD wireframes vs the mock (v1.7, 15-12-2026)

Shanky asked (15-12-2026) to build the dashboard like the PRD UI wireframe and to review the other wireframes, keeping it practical and actionable. Source: PRD v2.4.1 §16.3 (16.3.1–16.3.4 and W-01…W-55). Wireframes show layout and content, not visual design; the mock keeps the client's theme Option 1.

## Built to the wireframe in this round

| Wireframe | Mock screen | What changed |
|---|---|---|
| 16.3.1 Executive dashboard (M8-01) and W-33 energy tile | Executive dashboard (EXP) | Headline tiles (input, metered consumption, NRW with target / includes estimates / completeness, meters reporting, active alarms P1·P2·P3, open complaints, energy kWh/m³), NRW by ULB schematic map (dashed = meters not live), ULB ranking worst NRW first, NRW % this month vs target, top alarms. Viewer: NRW tile reads "Not available for your role" (AR-05). D-119. |
| 16.3.1, "a ULB Admin sees the same page for their own ULB" (M8-02) | ULB dashboard | Same layout per DMA: NRW map drawn from the delivered GIS DMA boundaries, DMA ranking, trend, top alarms. Default for Management, ULB Admin, Design Engineer, Project and Super Admin, then each role's actionable cards (D-116). Control Room and Field Engineer keep their operational layouts. D-119. |
| W-28 Alarm console | Alarms | Selecting a row opens a "Selected alarm" panel beside the list: rule, who was notified, tag trend around the alarm with the limit, comment, Acknowledge, Create work order, Close alarm. Phones keep opening the detail page. D-121. |
| W-30 Complaint list and SLA | Complaints | SLA used shown as a bar (green, amber at 75 %, red when over), "By type" table (open, past SLA, SLA hours) that filters the list. D-122. |
| W-17 Meter health | Meter health | Meters in scope and reporting tiles, meters reporting per day vs the 90 % completeness line, battery bars. D-123. |
| W-10 Thresholds (with Shanky's 15-12 decision) | Thresholds, Alarm rules, Users | SA, PA and UA change thresholds; DE sets instrument ranges; any other user given "settings access" on the Users page may change thresholds, ranges and alarm rules (audited). D-120. |

## Already close to the wireframe (checked)

| Wireframe | Mock screen | Note |
|---|---|---|
| W-24 DMA water balance | Water balance › IWA water balance | IWA boxes, NRW, real losses, completeness; sub-DMA balance on the dashboard. |
| W-01 Console shell | Shell | Scope drop-downs, search, freshness line, alarm bell. Monitoring-only note stays in Demo build info. |

## Not compared in detail this round

Every other wireframe (W-02…W-09, W-11…W-16, W-18…W-23, W-25…W-27, W-29, W-31, W-32, W-34…W-55) maps to at least one mock screen in `src/requirements/registry.json` (wireframes list). The consumer app, citizen portal and operator app wireframes (16.3.3, W-31, W-37, W-38, W-47) stay out per D-60.
