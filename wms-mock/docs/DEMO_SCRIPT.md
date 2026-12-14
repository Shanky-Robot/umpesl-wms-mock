# Hydraulic model · 10-minute demo (BA prompt v1.4, 14-12-2026)

Sign in as `de@demo.umpesl.in` (Design Engineer: may run simulations, upload models and download). Password `Demo@1234`, two-factor `123456`. Reset demo data in `/__demo` first (seed s14a).

| Time | Who | Where | What to show | What to say |
|---|---|---|---|---|
| 0:00 | DE | Network › Hydraulic model (`/hydraulic-model`) | Jhansi opens on the offline street map. Header strip: approved v3 `Jhansi_SourceToEnd.inp`, 588 junctions · 689 pipes, L/s and Hazen-Williams, last run, validation "Passed". Six tabs. | "This is the delivered EPANET model, drawn on OpenStreetMap streets that ship with the mock – no internet, no map keys." |
| 1:00 | DE | Model map › Layers, Style | Valves split by type with EPANET symbols; colour pipes by diameter, then nodes by pressure (Base run); edit a break. | "Every layer and colour rule works like the GIS map. The colours always have numbers next to them." |
| 2:00 | DE | Find `PMP-2` → inspector | Properties (every `.inp` field with units), Results at the time step, the pump curve with the operating point; the Links tab (Show on GIS map, SCADA tag where mapped, asset card). | "Click any element and you see all of it. Edit is greyed: network editing is not in Phase 1." |
| 3:00 | DE | Simulations › Run set-up | 24 h from 09-12-2026 06:00, 15 min steps, demand × 1.0, model tank levels → Run. Watch the queue and progress. | "EPANET 2.2 runs right here in the browser, in a background worker. The Control Room cannot start a run – the server refuses and logs it." |
| 4:30 | DE | Runs → the new run | KPIs (lowest pressure, junctions below 21 m "assumed", velocity, tank range, pump energy), warnings with element links. Press Play on the time bar; open on the map and drag the time step. | "The day plays on the map; colours change per step without reloading the network." |
| 6:00 | DE | Results › series | Pick PIT 216 and LIT 101: Model (labelled with version and run ID) against Live (IST data time). | "Model and Live are never mixed: each line says where it comes from." |
| 7:00 | DE | Versions tab (`?town=lakhimpur`) | Compare v1 without 10 % with v2 with 10 %: 357 pipe lengths changed, +9.6 % length, difference map of pressure. Switch to Etawah: the note on the identical files. | "The prompt said Etawah's two files were identical. They are not; the identical pair is a third file. We recorded it." |
| 8:30 | DE | Versions › Upload | Pick the sample `LAKHIMPUR.inp` (the approved with-10 % file): no errors, counts, units, trial steady state, CRS EPSG:32644, preview on streets, GIS match → Submit for approval (APR-…). | "A new model is checked in the browser, then a second person approves it before it replaces the approved version." |
| 9:30 | DE | Recommendations | Advice from the run (pressure, tank, energy); Accept or Dismiss is audited; no Apply button. | "Advice only. The WMS never sends a command to a pump or valve." |

---

# UMPESL WMS Phase 1 mock · 20-minute client demo (v1.3)

Demo build: all data is mock data. Password `Demo@1234`, two-factor `123456`. Before you start: open `/__demo`, press **Reset demo data** (the real-data seed s13: real circles, ULBs, DMAs and connections), keep SMS off. Use a 1440 × 900 window. Times are a guide. Covers v1.3 sections 2–7.

| Time | Who | Where | What to show | What to say |
|---|---|---|---|---|
| 0:00 | SA | `/login` → Dashboard | Sign in as `sa@demo.umpesl.in`. Open the sidebar groups 1–8, Home and Governance; hover a group for its module code. Press ⌘K and type "Live SCADA". | "The menu follows the eight PRD modules. Old names still work in search: Live SCADA is now SCADA viewer." |
| 1:30 | SA | Scope bar | Circle Jhansi → ULB Jhansi → DMA-03 → Sub-DMA 3A. Breadcrumb at the top of every page. | "These are the real circles from the approval letters and the real DMAs and sub-DMAs from the GIS. DMAs are shown by code until UMPESL names them." |
| 3:00 | SA | `/meters` → Jhansi | 2,957 connections; filter "DMA not assigned" (759). | "The numbers match the GIS service points. 759 connections have no DMA yet, so they are shown and left out of balances." |
| 4:00 | DE | `/water-balance/iwa` | Jhansi DMA-02, 07-12-2026: the IWA boxes. Click Real losses for the side panel. Switch to Over time and Table; export Excel. | "SIV 1,046, billed 781.2, unbilled 4: apparent losses 18.24, real losses 242.56. Hatched boxes are not split in Phase 1. ILI says Not valid, with the reason." |
| 6:00 | DE | `/__demo` → Inject a late meter push | The page reloads on DMA-02 07-12 flagged Indicative, v2. Remove it again. | "Late reads recompute the balance and flag it; nothing is ever silently changed." |
| 7:00 | VW | `/water-balance/iwa` | Sign in as `vw@demo.umpesl.in`: no menu item, 403. | "Viewers never see NRW or loss figures, in the UI or the API." |
| 7:30 | SA | `/gis` (Jhansi) | Layer tree with counts; open the Pipes table, filter P-118, click it; the inspector shows cover depth "assumed". | "The network comes straight from the WMS GIS delivery: 689 pipes on Jhansi_SourceToEnd.inp, all three DMAs." |
| 9:00 | SA | `/gis/web-m4-12` → Show 3D | Simulation results, then 3D: DMAs extruded by modelled pressure, tanks by height. | "Open-source 3D in the same map, offline, no tiles from the internet." |
| 10:00 | DE | `/gis/web-m4-08` | With vs without 10 % pipe length (Lakhimpur): total length, top pipes, pressure change. | "UMPESL approved the with-10 % models; every model was solved when the mock was built." |
| 11:00 | DE | `/__demo` → Run sample model upload | Wizard: ULB → gates 1–7 (Bareilly shows the EPANET warning) → changes → Submitted for approval. | "Every upload passes the intake gates and needs a second person." |
| 12:30 | CR | `/scada` → DMA-03 inlet | ULB schematic → site → back. | "Read-only monitoring: there is no start, stop or setpoint anywhere." |
| 13:00 | SA | `/settings/scada/diagrams/import-dwg?sample=1` | DWG import (Proposed): Etawah drawing → sheet → 133 items found → match with the tag register (87 matched, 14 only in drawing) → build with "Preview live" → Save as draft. The builder opens with the drawing underlay; change a pipe medium, resize a symbol, open Diagram JSON. Check and publish. | "The drawing becomes a live P&ID in minutes; the DWG import is Proposed for Phase 1 Expansion." |
| 14:30 | CR | `/scada/site-pids` | Pick the Etawah P&ID: live values every 3 s, underlay on and off, click a PIT for the read-only card. | "Every published P&ID, drawn or imported, is viewed here." |
| 15:00 | DE | `/gis/web-m4-12` → Run simulation | Jhansi, delivered model, 48 h → Run: tank level, lowest-pressure node and highest-flow pipe over time; drag the time step. | "EPANET 2.2 runs in your browser, hydraulics only. Water quality and scenarios are not in Phase 1." |
| 16:00 | DE → PA | `/settings/scada/diagrams/D-TW3/edit`, then `/approvals` | As DE edit the TW-3 diagram, Check and submit; sign in as `pa@demo.umpesl.in`, approve; reopen the builder: Published, new version in Versions. | "A Design Engineer edits and submits; Project Admin publishes but does not edit layouts (open point OP-71)." |
| 17:00 | SA | `/governance/audit-trail` | "Chain verified"; filter Type = diagram; open the approve entry: Details, Changes, Timeline. Export CSV. | "Every change is logged with who, role, scope, before and after, maker and checker, and chained so nothing can be removed unnoticed. The export itself is logged." |
| 18:30 | UA | `/settings/thresholds` | History button and "Last changed by". Sign in as `ua.jhansi@…`: the audit trail shows Jhansi only. | "History is on every page you can edit." |
| 19:30 | – | – | Recap: menu by module, real data, IWA, audit, GIS and 3D, DWG to SCADA P&ID, browser EPANET runs. | "Open points are listed in OPEN_POINTS.md, including V13-F1 to F4." |

---

## Earlier 15-minute demo script (v1.2)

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
| 11:00 | CR | `/complaints/web-m7-09` (Field faults) | Open a seeded field fault; link it to the alarm; raise a work order (EXP). | "Field reports and alarms meet in one place. (The operator and consumer apps and the citizen portal were removed by client decision, D-60.)" |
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
