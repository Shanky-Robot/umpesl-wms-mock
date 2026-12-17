# v1.8 – Alarms, operations and consumer/citizen previews prompt: review against PRD v2.4.1

Prompt received 17-12-2026 (M6, M7, TP-19, TP-25..31, U-3, W-27..32, W-37, W-38, W-47). Shanky decided 17-12-2026 (card): the consumer app, citizen portal and field mobile preview stay removed (D-60). Only the console parts were reviewed and built.

| Item | PRD | Verdict | Result |
|---|---|---|---|
| Alarm console: P1/P2/P3, Open → Escalated → Acknowledged (comment; SA/UA/CR) → Cleared → Closed (blocked while the condition persists), grouped meter events, Create work order | M6-02, M6-03, M6-08, W-28 | Valid | Done before (aln/Alarms.tsx, escalation matrix, V18-06 checks FE view-only). |
| Non-blocking toasts for new alarms | W-28 | Valid | **Added**: the status strip shows a toast when a new alarm appears in scope (P1 red, P2/P3 amber) with an Open action (D-148). |
| Rule editor: LL/L/H/HH tank bands, CPP limits, deadband, on/off delays, test run on recent data | M6-01, M6-05, W-27, CA-08 | Valid | Done before. |
| Emergency view: critical alarms, affected map area, open work orders, assigned staff | TP-19 | Valid | Alarms, timeline and complaints were there. **Added** the affected-DMA map and the open work orders with assignees (Expansion; banner when off) (D-149). |
| Complaint queue with SLA time left, staff phone intake, convert to work order | M7-04, M7-08, W-30 | Valid | Done before (SLA bar with "h left", staff entry, Raise work order). |
| Asset registry, PM calendar (annual pump field test default), history, spares with low stock (Expansion) | M7-09, M7-10, W-32 | Valid | Done before. **Added** the annual pump field test to the PM plan. |
| Field Engineer 360×800 work-order frame (offline queue, GPS + photo gate) | W-31, M7-07 | **Not built (D-60)** | Shanky kept the apps removed. The console work-order page already blocks closing without photo and GPS evidence. |
| Consumer app preview (EN/HI, OTP, usage, bills, complaints) | U-3, W-37, W-47 | **Not built (D-60)** | Kept removed. |
| Citizen portal preview (outage board, water quality, OTP bills) | W-38, TP-29..31 | **Not built (D-60)** | Kept removed. |

Check: `tests/scripts/checks-v18.cjs` V18-11.
