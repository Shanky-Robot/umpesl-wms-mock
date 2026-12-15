# Dashboard cards by role (v1.7, D-116 and D-119)

Feedback 15-12 item 7: every card on the ULB dashboard was reviewed and marked actionable or not for each role. A card is actionable when the role can do something about what it shows. Default layouts start from the PRD 16.3.1 wireframe for MG, UA, DE, PA and SA (D-119) and then add the cards each role acts on; CR and FE keep operational layouts. Source: `ACTIONABLE` in src/wms/modules/dap/cards.tsx.

| Card | SA | PA | UA | CR | FE | DE | MG | VW | Why it is actionable |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|---|
| Alarms to acknowledge | Yes | Yes | Yes | Yes | Yes |  |  |  | Unacknowledged alarms need acknowledging or a work order |
| Alarm list |  |  | Yes | Yes |  |  |  |  | Each row opens the alarm to acknowledge it |
| Tanks below L band |  |  | Yes | Yes | Yes |  |  |  | A tank below its low band needs inflow checked or refilling planned |
| Tank levels |  |  | Yes | Yes |  | Yes |  |  | Tanks below their bands are red and listed first |
| Open complaints and SLA |  |  | Yes |  | Yes |  | Yes |  | Complaints over SLA need escalation or assignment |
| NRW (7 days) |  | Yes | Yes |  |  | Yes | Yes |  | NRW above target starts a DMA investigation |
| NRW by Sub-DMA |  |  | Yes |  |  | Yes |  |  | Sub-DMAs above target are where leak detection goes next |
| NRW by DMA (bar ranking) |  |  |  |  |  | Yes | Yes |  | Ranks DMAs for leak detection |
| DMAs reporting |  |  | Yes |  |  | Yes |  |  | Incomplete DMAs need meter or inlet data chased |
| Data uptime (TP-49) | Yes | Yes |  | Yes |  | Yes |  |  | Low data uptime means sites are offline or tags misconfigured |
| Approvals waiting for you | Yes | Yes | Yes |  |  |  |  |  | Changes waiting for a second person |
| My work orders |  |  |  |  | Yes |  |  |  | Work orders assigned to me, overdue first |
| Complaints assigned to me |  |  |  |  | Yes |  |  |  | Complaints assigned to me |
| Model vs live |  |  |  |  |  | Yes |  |  | Low agreement means the model needs recalibration |
| Meter completeness |  |  | Yes |  |  | Yes |  |  | Meters not reporting need the vendor or a field visit |
| Water quality (WTP outlet) |  |  | Yes | Yes |  |  |  |  | An out-of-limit value needs dosing checked |
| Recent activity | Yes | Yes |  |  |  |  |  |  | Who changed what, for follow-up |
| Headline figures | Yes | Yes | Yes |  |  | Yes | Yes |  | Each headline figure opens the page where it is acted on (PRD 16.3.1) |
| NRW by DMA (map) |  |  | Yes |  |  | Yes | Yes |  | Shows where losses are highest; a DMA opens its water balance |
| DMA ranking (worst NRW first) |  |  | Yes |  |  | Yes | Yes |  | Worst NRW first: where leak detection and meter checks go next |
| NRW % this month |  |  | Yes |  |  |  | Yes |  | Shows whether NRW is moving towards the target this month |
| Top alarms | Yes | Yes | Yes |  |  |  | Yes |  | The most urgent open alarms, each opens the alarm |
| Supply hours |  |  | Yes |  |  |  | Yes |  | Hours of supply below the service level need follow-up with the ULB |
| Demand forecast (tomorrow) |  |  | Yes | Yes |  |  |  |  | Tomorrow's demand sets pumping hours and tanker plans |
| Supply hours, last 7 days (trend) |  |  |  |  |  |  | Yes |  | Shows which ULBs or DMAs miss the hours-of-supply target |

Other cards (supply, consumption, network state, notes and the remaining charts) are information only. They stay in the card catalogue, where the actionable ones carry an "Actionable for you" chip.

The Viewer (VW) has no actionable card. Its default shows the headline figures (NRW replaced by "Not available for your role"), the DMA ranking without NRW, top alarms, supply hours and water quality.
