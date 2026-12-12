# UMPESL WMS Phase 1 mock · 15-minute demo script

Demo build: all data is mock data. Password `Demo@1234`, two-factor `123456`, consumer OTP `123456`.
Before you start: open `/__demo`, press **Reset demo data**, keep SMS off and EXP features on for UMP. Use a 1280 × 800 window or larger. Times are a guide.

| Time | Who | Where | What to show | What to say |
|---|---|---|---|---|
| 0:00 | – | `/__screens` | The index of all 271 screens, filters by module, channel and phase. | "Every screen of the v1.2 set is here and clickable. Green rows run on mock data; the rest show their v1.2 content." |
| 1:00 | SA | `/login` | Sign in as `sa@demo.umpesl.in`, two-factor `123456`. Point at the demo log-in table. | "Two-factor for admin and control roles. The demo accounts are marked Demo build." |
| 1:30 | SA | Dashboard → user menu | Scope bar Project → Circle → ULB → DMA; switch Jhansi ↔ Lakhimpur. Turn on **Show screen IDs**. | "Every list, map and KPI follows the scope. Screen IDs tie the mock to the spec." |
| 2:30 | CR | `/scada` → TW-3 | Switch role to `cr.jhansi@…`. Live site cards, then TW-3 P&ID with live values and the pump card. | "Values update from the simulator. There is no start, stop or set-point button anywhere: the WMS only reads (SEC-01)." |
| 3:30 | CR | `/__demo` → Showcase › Stale data | Force stale PIT 301 and open TW-3. | "Stale values grey out with their age; colour is never the only signal." |
| 4:00 | CR | `/alarms` | P1 pressure-low at DMA-03: open, acknowledge with a comment; show escalation timeline and the AR-06 note. | "Control room acknowledges; field engineers can see but not acknowledge." |
| 5:00 | DE / UA | `/water-balance` → DMA-03 | NRW by DMA, the incomplete-data star, MNF and the burst loss event. | "Water balance per DMA and sub-DMA with data completeness. Viewers never see NRW." |
| 6:00 | DE | `/gis` | Network layers for Jhansi, trace upstream, isolate a valve, modelled pressure. | "Map and hydraulic results are open-source and precomputed, so they work offline." |
| 7:00 | UA → SA | `/__demo` → Showcase › Maker-checker | As UA change the NRW target on Thresholds, submit; as SA approve in Approvals (expiry 72 h by default). | "Sensitive changes need a second person; nobody approves their own change." |
| 8:00 | UA | `/billing/web-m3-13` (Billing cycles) | Billing cycle: held bills, issue; open a bill and the bilingual PDF (`/print/web-m3-15`). | "Estimated bills are marked. Payment is at the counter; there is no online payment in Phase 1." |
| 9:00 | FE | `/m/operator` | Sign in as `fe.jhansi@…`. Home → assigned complaint CMP-JHS-0821 → start work. | "The field app shows only DMA-03 and only the engineer's own tasks." |
| 10:00 | FE | Operator › More › Offline queue | **Simulate no network**, report a fault with a photo, resolve the complaint, then reconnect and **Sync now**. | "Offline work is kept on the phone with a device ID and sent once: no duplicates." |
| 11:00 | CR | `/complaints/web-m7-09` (Field faults) | The synced fault appears; link it to the alarm; raise a work order (EXP). | "Field reports reach the control room the moment the phone syncs." |
| 12:00 | Consumer | `/m/consumer` | Choose हिन्दी; mobile 98765 43221 → preview mode shows OTP 123456; home with "data up to" date; usage vs similar homes; raise a leakage complaint (photo required). | "Hindi first. Use is shown with its data date and never called live." |
| 13:00 | Public | `/portal` | Outage board, approved water-quality values vs IS 10500, track complaint by ID (no names). Switch city to Farrukhabad: portal not open (ULB not data-live). | "The portal is a Phase 1 Expansion item and opens per ULB." |
| 14:00 | UA (Bareilly) | Switch role `ua.bareilly@…` | Open `/complaints?id=CMP-JHS-0821` → 403. | "ULB data is isolated." |
| 14:30 | MG | `/reports` → RPT-02 preview | Report preview and Print / Save as PDF; RPT-06 marked placeholder. | "Reports print from the same data. The UPJN format is awaited (open point)." |
| 15:00 | – | `docs/OPEN_POINTS.md` | Close on the open points list. | "Every inconsistency we found is written down, not silently resolved." |

## Add-on: platform and projects (5 minutes, BA build prompt v1.0)

| Time | Who | Where | What to show | What to say |
|---|---|---|---|---|
| +0:00 | SA | Sidebar › Project switcher | UMP (Live, UMPESL-run), Purnia (Live, Client-owned), Mirzapur (Setup), Lucknow (Draft). Switch to Purnia. | "Only the platform Super Admin sees every project. Switching reloads labels, menu, logos and data." |
| +0:45 | SA | Purnia dashboard, alarms | Scope bar shows Zone only; Purnia alarms only; the read-only banner. Try a settings save: refused. | "Purnia is client-owned: the Super Admin reads but cannot change anything without a grant." |
| +1:30 | PA Purnia | `pa.purnia@…` › Settings › Project access | Grant Super Admin 24 h with a reason; back as SA the save goes through, the PA gets a notification. | "Grants are time-bound and audited." |
| +2:30 | SA | Switch to UMP › any settings save | Toast "Project Admin notified". | "On UMPESL-run projects the Super Admin can act, and the Project Admin is always told." |
| +3:00 | UA | ULB dashboard › Edit | Add a card, resize, drag, add a custom data card, save, reload; Reset to role default. | "Each user can shape their dashboard; the role default goes through approval." |
| +4:00 | Any | Top bar › Notes; `/__checks` | Notes panel with roles, access grid and source disagreements; the acceptance checks page. | "Every disagreement between PRD, SRS, DB and the screens is listed on the screen it affects." |

## If something goes wrong
- Data looks odd after earlier clicking: `/__demo` → **Reset demo data**.
- Stuck signed in as the wrong role: user menu → **Switch role**, or `/__demo` Showcase buttons.
- Presenting without internet: open `UMPESL_WMS_mock_open_me.html` from the zip (single file, works from file:// and inside sandboxed frames).
