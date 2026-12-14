# Audit v1.6 – appendices (generated)

## Appendix 1 – Screen inventory

State: **Interactive** = React page on the mock API; **Static** = v1.2 content or M2 engine page with the generic interaction layer; **Removed (D-60)** = operator app, consumer app, portal. Checks columns come from `tests/scripts/audit-v16.cjs` (SA, 1440 px).

| ID | Title | Module | Roles | Requirements | State | Primary buttons | Tables without toolbar | Month-name dates |
|---|---|---|---|---|---|---|---|---|
| WEB-M1-01 | Sign-in | UAM | Everyone; staff SA–VW, SUP | M1-02 SEC-09 CA-05 TP-03 | Static | 1 | 1 | 0 |
| WEB-M1-02 | Set password (invitation / expired) | UAM | Invitees; staff | M1-02 CA-05 | Interactive | 0 | 0 | 1 |
| WEB-M1-03 | Forgot password and reset | UAM | Everyone; SA, PA, UA reset | M1-02 | Static | 1 | 0 | 0 |
| WEB-M1-04 | Phone OTP sign-in (SMS flag) | UAM | All staff when SMS on | M1-02 SEC-09 | Static | 1 | 0 | 0 |
| WEB-M1-24 | Set up two-factor | UAM | SA, PA, UA, DE, MG, CR | M1-02 | Interactive | 0 | 0 | 0 |
| WEB-M1-25 | Two-factor code | UAM | SA, PA, UA, DE, MG, CR | M1-02 | Static | 1 | 0 | 0 |
| SHR-01 | Staff sign-in, two-factor, phone OTP, set/forgot password (link set) | UAM | All staff | M1-02 SEC-09 CA-05 | Static | 1 | 0 | 0 |
| WEB-M1-05 | Console shell: Project switcher, scope bar, user menu | UAM | All staff | M1-01 M1-16 M1-18 CA-04 CA-05 TP-03 | Static | 0 | 0 | 0 |
| SHR-02 | Console shell and navigation (role-based menu, scope picker, Project switcher) | SHR | All staff | W-01 CA-01 CA-04 M1-01 | Static | 0 | 0 | 0 |
| SHR-09 | Session timeout and idle warning | SHR | All staff | CA-05 TP-03 | Static | 1 | 0 | 0 |
| WEB-M1-11 | My profile | UAM | All staff | M1-02 | Interactive | 1 | 1 | 0 |
| SHR-03 | Cascading scope picker (Project → Circle → ULB → DMA → Sub-DMA) | SHR | All staff | CA-04 AR-01 | Static | 1 | 0 | 0 |
| WEB-M1-06 | Projects | UAM | SA all; PA own | M1-14 M1-16 M1-17 M1-19 CA-15 | Interactive | 1 | 0 | 0 |
| WEB-M1-26 | Onboarding 1: Project details | UAM | SA | M1-14 M1-17 CA-15 | Interactive | 0 | 0 | 0 |
| WEB-M1-27 | Onboarding 2: Levels and labels | UAM | SA | M1-17 M1-18 | Interactive | 0 | 1 | 0 |
| WEB-M1-28 | Onboarding 3: Hierarchy | UAM | SA | M1-01 M1-17 | Interactive | 0 | 0 | 0 |
| WEB-M1-29 | Onboarding 4: Logos | UAM | SA | M1-17 CA-15 | Interactive | 0 | 0 | 0 |
| WEB-M1-30 | Onboarding 5: Users and roles | UAM | SA | M1-05 M1-17 | Interactive | 0 | 1 | 0 |
| WEB-M1-31 | Onboarding 6–8: Files, data sources, SCADA pages | UAM | SA | M1-17 | Interactive | 0 | 1 | 0 |
| WEB-M1-07 | Hierarchy and levels | UAM | SA, PA edit; MG, DE, CR view; UA own ULB | M1-01 M1-17 M1-19 | Interactive | 1 | 1 | 0 |
| WEB-M1-08 | Users | UAM | SA, PA; UA own ULB | M1-02 M1-05 | Interactive | 1 | 0 | 0 |
| WEB-M1-09 | Invite user (single and bulk) | UAM | SA, PA; UA (CR, FE, VW own ULB) | M1-02 M1-05 M1-17 | Interactive | 1 | 0 | 0 |
| WEB-M1-10 | User detail and actions | UAM | SA, PA; UA limited | M1-02 M1-05 M1-06 M1-09 CA-05 | Interactive | 1 | 0 | 0 |
| WEB-M1-12 | Roles and permission matrix | UAM | SA, PA | M1-04 CA-06 CA-11 | Interactive | 0 | 1 | 0 |
| WEB-M1-13 | Custom role editor | UAM | SA, PA | CA-06 | Static | 1 | 1 | 1 |
| WEB-M1-16 | Approval rules (maker-checker) | UAM | SA, PA, MG; UA own ULB | M1-12 CA-11 | Static | 0 | 1 | 0 |
| WEB-M1-18 | Login and session policy | UAM | SA, PA; UA views own IP rules | CA-05 TP-03 | Static | 1 | 1 | 0 |
| WEB-M1-14 | Feature toggles and emergency off | UAM | SA, PA | CA-07 M5-10 | Static | 0 | 1 | 0 |
| WEB-CA-05 | Feature flags and data readiness | CFG | SA edit; PA view | CA-07 M5-10 W-06 | Interactive | 0 | 1 | 0 |
| WEB-M1-15 | Temporary access to another ULB | UAM | SA, PA (OQ-06) | M1-06 | Static | 1 | 3 | 5 |
| WEB-M1-37 | Consumer fields | UAM | SA | M1-07 TP-35 | Static | 1 | 1 | 0 |
| WEB-M1-34 | Consumer master upload (KYC boundary note per D-U4) | UAM | SA, PA, UA own ULB | M1-07 TP-35 AR-10 | Static | 1 | 1 | 0 |
| WEB-M1-35 | Consumer profile (masking) | UAM | Staff in scope; personal data SA, PA, UA; tariff group SA | M1-08 M1-11 | Interactive | 0 | 0 | 0 |
| M2-034 | Water Network (existing, reference shell) | STLM | All WMS roles (own scope) | M1-01 | Interactive | 0 | 1 | 0 |
| WEB-CA-01 | Configuration home (all settings by area, who can change) | CFG | SA, PA, UA (own) |  | Interactive | 0 | 0 | 0 |
| WEB-CA-02 | UI text and labels (EN/HI) | CFG | SA edit; PA own | CA-01 W-07 | Interactive | 1 | 0 | 0 |
| WEB-CA-03 | Notification templates (SMS DLT ID, email, push) | CFG | SA, PA; UA own ULB | CA-02 W-07 | Interactive | 0 | 1 | 0 |
| WEB-CA-04 | Lookup lists | CFG | SA edit; UA view | CA-03 W-08 | Interactive | 1 | 1 | 0 |
| WEB-CA-06 | Rules engines (validation, recommendation, calculation rules) | CFG | SA, DE, UA | CA-08 | Interactive | 1 | 1 | 0 |
| WEB-CA-07 | Thresholds, units and rates (incl. NRW target, loss-cost rate, estimation method, energy tariff ₹/kWh) | CFG | SA project; UA own ULB | CA-14 M5-06 M5-08 M3-10 W-10 | Interactive | 1 | 1 | 0 |
| WEB-CA-08 | Configuration export/import and change history (maker-checker via S-16/S-17) | CFG | SA, PA | CA-11 | Interactive | 1 | 1 | 0 |
| M2-042 | Instrument types | STLM | SA (add, retire); DE view | CA-16 M2-11 | Static | 1 | 1 | 0 |
| M2-043 | Add instrument type | STLM | SA (add, retire); DE view | CA-16 M2-11 | Static | 2 | 2 | 0 |
| M2-044 | Data sources – logins | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 1 | 1 | 0 |
| M2-045 | Data sources – meter vendor keys | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 1 | 1 | 0 |
| M2-046 | Create login | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 2 | 1 | 0 |
| M2-047 | Password shown once | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 2 | 1 | 0 |
| M2-048 | Test push | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 2 | 2 | 0 |
| M2-049 | Login detail | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 2 | 1 | 0 |
| M2-050 | Disable login | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 1 | 1 | 0 |
| M2-051 | API docs | STLM | SA, PA, DE | M2-14 TP-45 TP-53 | Static | 0 | 1 | 0 |
| M2-052 | Sites | STLM | SA, PA, DE create; UA own ULB; CR view | M2-11 M2-09 CA-12 | Static | 1 | 1 | 0 |
| M2-053 | Add site (wizard) | STLM | SA, PA, DE create; UA own ULB; CR view | M2-11 M2-09 CA-12 | Static | 2 | 1 | 0 |
| M2-054 | Site detail – PLC panels | STLM | SA, PA, DE edit; UA own ULB | M2-11 M2-16 CA-13 | Static | 0 | 1 | 0 |
| M2-055 | Site detail – PLC detail | STLM | SA, PA, DE edit; UA own ULB | M2-11 M2-16 CA-13 | Static | 1 | 1 | 0 |
| M2-056 | Site detail – Instruments | STLM | SA, PA, DE edit; UA own ULB | M2-11 M2-16 CA-13 | Static | 0 | 1 | 0 |
| M2-057 | Site detail – Tank | STLM | SA, PA, DE edit; UA own ULB | M2-11 M2-16 CA-13 | Static | 0 | 0 | 0 |
| M2-058 | Tags – registry | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 1 | 1 | 0 |
| M2-059 | Tags – edit | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 2 | 1 | 0 |
| M2-060 | Tags – retire | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 1 | 1 | 0 |
| M2-061 | Tags – upload tag sheet | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 1 | 1 | 0 |
| M2-062 | Tags – create from template | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 2 | 2 | 0 |
| M2-063 | Tags – correction queue | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 1 | 1 | 0 |
| M2-064 | Tags – GIS mapping | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 1 | 1 | 0 |
| M2-065 | Diagrams | STLM | SA, DE publish; PA, UA, CR view | M2-18 M2-19 M2-20 M1-10 M1-14 | Interactive | 1 | 0 | 0 |
| M2-066 | Diagrams – templates | STLM | SA, DE publish; PA, UA, CR view | M2-18 M2-19 M2-20 M1-10 M1-14 | Static | 1 | 1 | 0 |
| M2-067 | Copy template to another site with re-binding | STLM | SA, DE publish; PA, UA, CR view | M2-18 M2-19 M2-20 M1-10 M1-14 | Static | 2 | 2 | 0 |
| M2-068 | Diagram versions and compare | STLM | SA, DE publish; PA, UA, CR view | M2-18 M2-19 M2-20 M1-10 M1-14 | Static | 2 | 2 | 0 |
| M2-069 | Export diagram | STLM | SA, DE publish; PA, UA, CR view | M2-18 M2-19 M2-20 M1-10 M1-14 | Static | 2 | 2 | 0 |
| M2-070 | Import from DWG – step 1 · Files | STLM | SA, DE | M2-18 (extends) M2-02 | Interactive | 0 | 0 | 0 |
| M2-071 | Import from DWG – step 2 · Sheet | STLM | SA, DE | M2-18 (extends) M2-02 | Interactive | 0 | 0 | 0 |
| M2-072 | Import from DWG – step 3 · Symbols | STLM | SA, DE | M2-18 (extends) M2-02 | Interactive | 0 | 0 | 0 |
| M2-073 | Import from DWG – step 4 · Tags | STLM | SA, DE | M2-18 (extends) M2-02 | Interactive | 0 | 0 | 0 |
| M2-074 | Import from DWG – step 5 · Layout and pages | STLM | SA, DE | M2-18 (extends) M2-02 | Interactive | 0 | 0 | 0 |
| M2-075 | Import from DWG – step 6 · Result | STLM | SA, DE | M2-18 (extends) M2-02 | Interactive | 0 | 0 | 0 |
| M2-076 | P&ID builder – site P&ID, live preview | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-077 | P&ID builder – attributes | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-078 | P&ID builder – dragging an instrument (ghost, snap guide) | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-079 | P&ID builder – connect mode, pipe properties | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-080 | P&ID builder – add custom element | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-081 | P&ID builder – custom element: create tags from its template | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-082 | P&ID builder – save selection as a component | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-083 | P&ID builder – check and publish | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-084 | P&ID builder – plant pages | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Static | 2 | 1 | 0 |
| M2-085 | P&ID builder – ULB layout | STLM | SA, DE | M2-18 M2-19 M2-20 CA-16 M1-10 | Interactive | 0 | 0 | 0 |
| M2-086 | PLC health | STLM | SA, PA, DE, UA, CR | M2-01 M2-16 | Static | 0 | 1 | 0 |
| M2-087 | Ingestion log | STLM | SA, PA, DE, UA | M2-03 M2-04 M2-12 | Static | 0 | 1 | 0 |
| M2-088 | Ingestion log – push detail | STLM | SA, PA, DE, UA | M2-03 M2-04 M2-12 | Static | 0 | 2 | 0 |
| M2-089 | Live SCADA – ULB SCADA Viewer | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-05 M2-09 M2-15 M2-16 M2-19 M2-20 M2-03 | Static | 0 | 0 | 0 |
| M2-090 | Live SCADA – Site cards | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-05 M2-09 M2-15 M2-16 M2-19 M2-20 M2-03 | Static | 0 | 0 | 0 |
| M2-091 | Live SCADA – Plants | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-05 M2-09 M2-15 M2-16 M2-19 M2-20 M2-03 | Static | 0 | 0 | 0 |
| M2-092 | Site live view – normal | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-03 M2-05 M2-06 M2-07 M2-13 M2-15 M2-16 M2-18 SEC-01 | Static | 0 | 0 | 0 |
| M2-093 | Site live view – element card | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-03 M2-05 M2-06 M2-07 M2-13 M2-15 M2-16 M2-18 SEC-01 | Static | 0 | 0 | 0 |
| M2-094 | Site live view – pump card (electrical) | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-03 M2-05 M2-06 M2-07 M2-13 M2-15 M2-16 M2-18 SEC-01 | Static | 0 | 0 | 0 |
| M2-095 | Site live view – alarm P1, stale, no data, bad quality | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-03 M2-05 M2-06 M2-07 M2-13 M2-15 M2-16 M2-18 SEC-01 | Static | 0 | 0 | 0 |
| M2-096 | Site live view – PLC not sending | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-03 M2-05 M2-06 M2-07 M2-13 M2-15 M2-16 M2-18 SEC-01 | Static | 0 | 0 | 0 |
| M2-097 | Plant overview – area cards (WEB-M2-12) | STLM | SA, PA, MG, DE, UA, CR, VW | M2-09 M2-20 NFR-07 | Static | 0 | 0 | 0 |
| M2-098 | Plant area page – RSF-ABC filter beds (WEB-M2-13) | STLM | SA, PA, MG, DE, UA, CR, VW | M2-09 M2-20 NFR-07 | Static | 0 | 0 | 0 |
| M2-099 | Plant area page – filtration summary (WEB-M2-13) | STLM | SA, PA, MG, DE, UA, CR, VW | M2-09 M2-20 NFR-07 | Static | 0 | 1 | 0 |
| M2-100 | Trends | STLM | SA, PA, MG, DE, UA, CR, FE, VW | M2-04 M2-06 | Interactive | 0 | 0 | 0 |
| M2-101 | Operator app – tag trend (APP-OP-07, separate app) | STLM | SA, PA, MG, DE, UA, CR, FE, VW | M2-04 M2-06 | Static | 0 | 0 | 0 |
| M2-102 | Data quality | STLM | Read: all; override: SA, DE, UA | M2-07 M8-04 | Static | 0 | 1 | 0 |
| M2-103 | Data quality – override | STLM | Read: all; override: SA, DE, UA | M2-07 M8-04 | Static | 1 | 1 | 0 |
| M2-104 | Water quality | STLM | SA, PA, MG, DE, UA, CR, VW | TP-04 | Static | 0 | 1 | 0 |
| M2-105 | Ingestion settings | STLM | SA | M2-01 M2-05 M2-12 M2-14 M2-15 M2-16 AV-08 | Static | 1 | 0 | 0 |
| WEB-M3-06 | Meter vendor adapters list and adapter configuration (Ripple, Xylem, Baylan) | AMI | SA edit; DE view | CA-10 M3-01 M3-02 M3-08 M3-09 W-16 | Static | 1 | 2 | 0 |
| WEB-M3-03 | Bulk meter import | AMI | SA, UA | TP-46 | Static | 1 | 1 | 0 |
| WEB-M3-04 | Meter installation mapping upload | AMI | SA, UA | M3-20 TP-02 W-55 AR-10 | Interactive | 2 | 0 | 0 |
| WEB-M3-01 | Meter inventory register (status chips) | AMI | SA, UA, DE, CR view | TP-01 TP-36 | Interactive | 0 | 0 | 0 |
| WEB-M4-05 | Uploads and versions (.inp and GIS packages) | GHM | DE, SA | M4-02 M4-03 M4-04 M4-30 | Interactive | 1 | 1 | 0 |
| WEB-M4-06 | Data intake gate results (Gate 1–7, PRD 11) | GHM | DE, SA | M4-02 M4-03 | Interactive | 0 | 1 | 0 |
| WEB-M4-02 | Layer style and dependency settings | GHM | SA, DE | M4-05 M4-33 M4-34 W-19 CA-14 | Interactive | 0 | 0 | 0 |
| WEB-M4-07 | Model validation report (theoretical vs real world, connectivity) | GHM | DE, SA; UA, MG view | M4-10 M4-17 W-23 | Interactive | 0 | 0 | 0 |
| WEB-M4-08 | Model version comparison (approved vs actual layers) | GHM | DE | M4-15 M4-25 | Interactive | 0 | 0 | 0 |
| WEB-M4-11 | Simulation run set-up (6–48 h) and model run settings | GHM | DE, SA run; others view saved | M4-24 CA-17 W-20 | Interactive | 1 | 0 | 0 |
| WEB-M4-14 | Pressure sensors and pilot model calibration | GHM | DE | M4-31 M4-35 W-45 | Interactive | 1 | 0 | 0 |
| WEB-M6-03 | Alarm rule list | ALN | SA, DE, UA edit; CR view | M6-01 CA-08 W-27 | Interactive | 1 | 0 | 0 |
| WEB-M6-04 | Alarm rule editor (threshold, deadband, delay, tank, burst, meter-event, days-to-empty, valve position) | ALN | SA, DE, UA (maker) | M6-01 M6-05 M6-06 M6-07 M6-08 TP-38 TP-39 | Interactive | 0 | 0 | 0 |
| WEB-M6-05 | Escalation and notification matrix | ALN | SA edits all; UA own ULB; CR views (W-29) | M6-09 M6-10 W-29 | Interactive | 1 | 0 | 0 |
| WEB-M7-08 | SLA settings per complaint type | ACW | SA, UA | M7-08 | Interactive | 1 | 1 | 0 |
| WEB-M3-18 | Bill notification settings | AMI | SA, UA | M3-19 CA-02 | Static | 1 | 1 | 0 |
| SHR-08 | "Submitted for approval" state and pending-change banner (maker-checker) | SHR | All staff | M1-12 CA-11 | Static | 0 | 0 | 0 |
| WEB-M1-17 | Approval inbox | UAM | Named approvers | M1-04 M1-12 CA-06 CA-11 | Interactive | 0 | 0 | 0 |
| WEB-M1-32 | Onboarding 9: Review and go-live | UAM | SA | M1-16 M1-17 M1-19 | Interactive | 0 | 1 | 0 |
| WEB-M1-33 | Project access (ownership mode, SA grants) | UAM | PA grants; SA views | M1-16 AR-12 W-51 | Interactive | 0 | 1 | 0 |
| WEB-M8-10 | System health | DAP | SA, SUP | AV-05 AV-06 | Interactive | 0 | 1 | 0 |
| WEB-M8-01 | ULB dashboard (sites, DMAs, alarms, uptime/supply tiles) | DAP | UA, CR, FE, VW (SRS); MG, DE view; VW without NRW | M8-02 TP-49 | Interactive | 0 | 3 | 0 |
| WEB-M6-01 | Alarm console | ALN | SA, UA, CR act; MG, DE, FE, VW view | M6-02 M6-03 M6-04 M6-06 M6-07 M6-10 TP-19 W-28 | Interactive | 0 | 0 | 0 |
| WEB-M6-02 | Alarm detail and timeline (acknowledge, close) | ALN | same (FE no acknowledge, AR-06) | M6-03 WF-14 | Interactive | 1 | 0 | 0 |
| SHR-05 | Notification centre (in-app bell list) | SHR | All staff | M6-09 | Static | 0 | 1 | 0 |
| SHR-04 | Global search results (screen, site, tag, consumer, meter, complaint ID) | SHR | All staff (results scope-filtered, personal data masked per AR-03) | TP-32 AR-01 AR-03 | Static | 0 | 3 | 0 |
| WEB-M6-06 | Sensor calibration due list | ALN | DE, UA | TP-22 | Interactive | 0 | 1 | 0 |
| WEB-M6-07 | Notification delivery log | ALN | SA, UA | M6-09 | Interactive | 0 | 0 | 0 |
| WEB-M4-01 | GIS map (basemap, layers, filters, legend, treatment plants, unified monitoring) | GHM | All staff in scope | M4-01 M4-05 M4-06 M4-08 M4-16 M4-18 M4-33 M4-36 | Interactive | 0 | 0 | 0 |
| WEB-M4-04 | Feature detail panel (click-through, sensor tab, consumer-to-pipe) | GHM | All staff | M4-09 M4-19 M4-20 M4-21 | Interactive | 0 | 0 | 0 |
| WEB-M4-03 | Attribute table and bulk point updates | GHM | DE edit; others view | M4-07 M4-22 | Static | 1 | 1 | 0 |
| WEB-M4-09 | Source-to-end trace | GHM | staff in scope | M4-14 W-21 | Interactive | 1 | 0 | 0 |
| WEB-M4-10 | Valve isolation trace | GHM | DE, UA, CR | M4-32 W-44 | Interactive | 1 | 0 | 0 |
| WEB-M4-12 | Simulation results and simulated-vs-live comparison | GHM | DE, UA, CR, MG | M4-26 M4-35 | Interactive | 0 | 0 | 0 |
| WEB-M4-13 | Recommendations panel | GHM | SA, DE, UA, CR act; MG view (W-36) | M4-27 W-36 | Interactive | 0 | 0 | 0 |
| WEB-M4-16 | Pressure and consumption heatmaps | GHM | staff in scope | TP-37 | Interactive | 0 | 0 | 0 |
| WEB-M4-20 | 3D / elevation view (ground and underground elevations, isolation valves; no 3D simulation) | GHM | SA, MG, DE, UA, CR, FE, VW (W-22) | M4-29 W-22 | Static | 0 | 0 | 0 |
| WEB-M4-17 | GIS and model export; OGC layer publishing | GHM | Roles with export right (AR-04: SA, UA by default); DE, SA publish OGC | M4-23 TP-09 TP-10 | Interactive | 3 | 0 | 0 |
| WEB-M5-01 | NRW overview (DMA ranking vs target) | WBN | SA, MG, DE, UA, CR, FE (VW: hidden) | M5-01 M5-07 M5-08 | Interactive | 0 | 0 | 1 |
| WEB-M5-02 | DMA water balance (IWA box layout, flags) | WBN | same | M5-01 M5-02 M5-05 M5-06 W-24 | Interactive | 0 | 0 | 2 |
| WEB-M5-03 | Sub-DMA balance | WBN | same | M5-03 | Interactive | 0 | 0 | 1 |
| WEB-M5-04 | MNF analysis | WBN | same (VW sees flows only) | M5-04 W-25 | Interactive | 0 | 0 | 0 |
| WEB-M5-05 | Loss events list | WBN | UA, CR, DE | TP-17 TP-18 | Interactive | 1 | 0 | 0 |
| WEB-M5-06 | Loss event detail (category, volume lost, repair link EXP-only) | WBN | UA, CR, DE | TP-17 TP-18 | Interactive | 1 | 0 | 0 |
| WEB-M5-07 | Supply-demand balance view | WBN | UA, MG, CR | TP-14 | Interactive | 0 | 0 | 0 |
| WEB-M5-08 | Tank days-to-empty view | WBN | CR, DE, UA | TP-13 | Interactive | 0 | 1 | 0 |
| WEB-M5-09 | Emergency response view (open WOs EXP-only) | WBN | CR, UA, MG | TP-19 | Static | 0 | 0 | 0 |
| WEB-M5-10 | Anomaly review: statistical (MVP) and ML tab (EXP, M6-11) | WBN | CR act; DE review | TP-15 M6-11 W-46 | Interactive | 0 | 1 | 0 |
| WEB-M5-11 | Periodic water audit report | WBN | UA, MG, SA | TP-11 | Static | 1 | 1 | 0 |
| WEB-M3-07 | Meter health dashboard (incl. gateway status: Off or silent → down) | AMI | SA, DE, UA, CR | M3-05 M3-06 M3-07 TP-21 W-17 | Interactive | 0 | 0 | 0 |
| WEB-M3-02 | Meter detail (status history, connection, events, battery forecast) | AMI | same | TP-36 TP-21 M3-05 M3-07 | Interactive | 0 | 0 | 0 |
| WEB-M3-08 | Reading exception queue | AMI | UA, CR | TP-06 M3-03 W-18 | Interactive | 0 | 0 | 0 |
| WEB-M3-09 | Manual reading entry and override (photo, GPS, approval) | AMI | UA, FE entry; approver | TP-24 M3-10 W-18 | Interactive | 0 | 0 | 0 |
| WEB-M3-10 | Gap fill and estimated consumption review | AMI | UA, DE | M3-04 M3-10 | Static | 0 | 1 | 1 |
| WEB-M3-05 | Meter reassignment / replacement (closing and opening read) | AMI | UA (maker), approver | TP-02 M1-12 | Static | 1 | 1 | 0 |
| WEB-M3-11 | Consumer usage view (staff side) and high-use alerts | AMI | SA, UA (personal data); CR, DE masked | M3-11 M3-12 | Static | 0 | 1 | 0 |
| WEB-M7-03 | Complaint list and SLA | ACW | SA, UA full; CR, FE edit assigned; MG, VW view (W-30) | M7-03 M7-04 M7-08 W-30 | Interactive | 1 | 0 | 0 |
| WEB-M7-04 | Complaint detail and timeline | ACW | same | M7-03 M7-08 WF-15 | Interactive | 0 | 0 | 0 |
| WEB-M7-05 | New complaint (staff phone/walk-in entry) | ACW | CR, UA | M7-04 | Interactive | 1 | 0 | 0 |
| WEB-M7-06 | Consumer service requests | ACW | UA, CR | TP-27 | Interactive | 0 | 0 | 0 |
| WEB-M7-07 | Planned outage notices | ACW | UA (publish), CR | TP-28 | Interactive | 1 | 1 | 0 |
| WEB-M7-09 | Field fault intake (from app) | ACW | CR, UA | TP-25 | Interactive | 0 | 1 | 0 |
| WEB-M7-01 | Asset registry | ACW | SA, DE, UA edit; others view | M7-01 W-32 | Interactive | 1 | 0 | 0 |
| WEB-M7-02 | Asset detail (tags; condition and history are EXP parts) | ACW | same | M7-02 TP-08 TP-42 | Interactive | 0 | 0 | 0 |
| APP-OP-01 | Sign-in and two-factor (app variant of S-01/S-25) | DAP | FE, CR, UA, MG (SRS 2.5) | M1-02 M8-08 | Removed (D-60) | – | – | – |
| APP-OP-02 | Home (my scope, open alarms, my tasks, sync status) | DAP | same | M8-08 | Removed (D-60) | – | – | – |
| APP-OP-03 | Alarm list | DAP | CR act; FE view only | M6-02 M6-03 | Removed (D-60) | – | – | – |
| APP-OP-04 | Alarm detail (acknowledge with comment – CR only) | DAP | CR; FE view (AR-06) | M6-03 | Removed (D-60) | – | – | – |
| APP-OP-05 | Site list and search | DAP | staff in scope | M8-08 | Removed (D-60) | – | – | – |
| APP-OP-06 | Site live view and P&ID view (read-only) | DAP | same | M2-05 M2-19 | Removed (D-60) | – | – | – |
| APP-OP-07 | Tag trend | DAP | same | M2-06 | Removed (D-60) | – | – | – |
| APP-OP-08 | Sensor status list | DAP | FE, CR | TP-26 | Removed (D-60) | – | – | – |
| APP-OP-09 | Field fault report (location, photo, asset) | DAP | FE, CR | TP-25 | Removed (D-60) | – | – | – |
| APP-OP-10 | Assigned complaints list | DAP | FE, CR | M7-03 M7-04 | Removed (D-60) | – | – | – |
| APP-OP-11 | Complaint update (status, note, photo) | DAP | FE, CR | M7-03 M7-08 | Removed (D-60) | – | – | – |
| APP-OP-12 | Manual meter reading with photo and GPS | DAP | FE | TP-24 | Removed (D-60) | – | – | – |
| APP-OP-13 | Manual payment record (field) | DAP | FE | M3-17 W-40 | Removed (D-60) | – | – | – |
| APP-OP-14 | Offline queue and sync status | DAP | FE | M7-07 | Removed (D-60) | – | – | – |
| APP-OP-15 | Map (lite GIS, my area) | DAP | FE, CR | M8-08 M4-01 | Removed (D-60) | – | – | – |
| APP-OP-16 | Notifications | DAP | all app users | M6-09 | Removed (D-60) | – | – | – |
| APP-OP-17 | Profile and settings | DAP | all app users | M1-02 | Removed (D-60) | – | – | – |
| APP-CN-01 | Welcome and language choice | DAP | CO | M8-09 CA-01 | Removed (D-60) | – | – | – |
| APP-CN-02 | Mobile + OTP sign-in (REUSE S-23) | DAP | CO | M1-03 AR-11 | Removed (D-60) | – | – | – |
| APP-CN-03 | Preview mode before SMS provider is live | DAP | CO | M1-03 CA-07 W-37 | Removed (D-60) | – | – | – |
| APP-CN-04 | My connections (switch connection) | DAP | CO | M1-03 M8-09 AR-11 | Removed (D-60) | – | – | – |
| APP-CN-05 | Home: today's/yesterday's use with data date (never "live") | DAP | CO | M3-11 M8-09 | Removed (D-60) | – | – | – |
| APP-CN-06 | Usage detail and comparison with similar homes | DAP | CO | M3-11 TP-05 | Removed (D-60) | – | – | – |
| APP-CN-07 | High-use alert detail | DAP | CO | M3-12 | Removed (D-60) | – | – | – |
| APP-CN-08 | Bills list and billing history | DAP | CO | M8-14 W-47 | Removed (D-60) | – | – | – |
| APP-CN-09 | Bill detail and PDF (estimated marked) | DAP | CO | M8-14 M3-16 | Removed (D-60) | – | – | – |
| APP-CN-10 | Payment status (pay at ULB counter; no online payment) | DAP | CO | M3-17 | Removed (D-60) | – | – | – |
| APP-CN-11 | Raise complaint (category, photo, location) | DAP | CO | M7-03 | Removed (D-60) | – | – | – |
| APP-CN-12 | Track complaint (timeline) | DAP | CO | M7-03 WF-15 | Removed (D-60) | – | – | – |
| APP-CN-13 | Service requests | DAP | CO | TP-27 | Removed (D-60) | – | – | – |
| APP-CN-14 | Supply timings and outage alerts | DAP | CO | TP-28 | Removed (D-60) | – | – | – |
| APP-CN-15 | Notifications inbox | DAP | CO | M3-19 M6-09 | Removed (D-60) | – | – | – |
| APP-CN-16 | Download my usage (CSV) | DAP | CO | TP-44 | Removed (D-60) | – | – | – |
| APP-CN-17 | Profile, language and notification preferences | DAP | CO | M8-09 | Removed (D-60) | – | – | – |
| APP-CN-18 | Help and contact ULB | DAP | CO |  | Removed (D-60) | – | – | – |
| WEB-M3-12 | Tariff list and tariff configuration (slabs, categories) | AMI | UA (maker), approver | M3-14 W-39 | Interactive | 1 | 0 | 0 |
| WEB-M3-17 | Backdated tariff adjustment and re-billing | AMI | UA (maker), approver | M3-18 | Static | 1 | 1 | 0 |
| WEB-M3-13 | Billing cycles and bill run | AMI | UA edits own ULB; SA approves (W-39) | M3-15 W-39 | Interactive | 1 | 1 | 0 |
| WEB-M3-14 | Bill list and bill detail (estimated bills marked) | AMI | UA, SA | M3-15 M3-16 | Interactive | 0 | 0 | 0 |
| WEB-M3-15 | Bill template / PDF preview | AMI | UA, SA | M3-15 | Interactive | 0 | 2 | 0 |
| WEB-M3-16 | Manual payment entry | AMI | UA, FE record (W-40); SA | M3-17 W-40 | Interactive | 0 | 0 | 0 |
| WEB-M8-03 | Report library (WMS O&M templates; UPJN when supplied) | DAP | UA, SA, MG | M8-05 | Interactive | 0 | 0 | 0 |
| WEB-M8-04 | Report run history and downloads | DAP | UA, SA, MG | M8-05 TP-50 | Interactive | 0 | 0 | 0 |
| WEB-M8-13 | Report preview: RPT-01 Daily supply and operations | DAP | UA, SA, MG | M8-05 | Interactive | 0 | 1 | 0 |
| WEB-M8-14 | Report preview: RPT-02 Monthly NRW / water balance | DAP | UA, SA, MG | M8-05 M5-01 | Interactive | 0 | 1 | 1 |
| WEB-M8-15 | Report preview: RPT-03 Periodic water audit (TP-11) | DAP | UA, SA, MG | TP-11 | Interactive | 0 | 2 | 1 |
| WEB-M8-16 | Report preview: RPT-04 Complaints and SLA | DAP | UA, SA, MG | M8-05 M7-08 | Interactive | 0 | 1 | 0 |
| WEB-M8-17 | Report preview: RPT-05 Water quality (IS 10500) | DAP | UA, SA, MG | TP-34 M8-05 | Interactive | 0 | 1 | 0 |
| WEB-M8-18 | Report preview: RPT-06 Monthly progress / quarterly performance (UPJN-style placeholder) | DAP | UA, SA, MG | M8-05 | Interactive | 0 | 1 | 0 |
| WEB-M8-05 | Export centre (exports, full ULB export) | DAP | Export right (AR-04); full ULB export SA only (TP-47) | M8-07 TP-47 | Interactive | 1 | 1 | 0 |
| SHR-06 | Export dialog (format, filters, masking notice, audit note) | SHR | Roles with export right | M8-07 AR-04 TP-50 | Static | 2 | 1 | 0 |
| SHR-07 | Dashboard share-link dialog | SHR | Staff | TP-52 | Static | 1 | 0 | 0 |
| WEB-M8-06 | Water-quality compliance dashboard | DAP | UA, MG, CR, DE | TP-34 | Interactive | 0 | 1 | 0 |
| WEB-M8-08 | Open API clients and call log | DAP | SA | TP-07 | Interactive | 1 | 2 | 0 |
| WEB-M1-20 | Audit trail (view and export) | UAM | All staff own scope; export SA, PA, UA | M1-10 | Interactive | 0 | 0 | 0 |
| WEB-M1-19 | Access review | UAM | SA, PA; UA own ULB | M1-05 M1-13 | Interactive | 0 | 0 | 0 |
| WEB-M1-21 | Support access grants | UAM | SA approves; SUP requests | M1-10 | Interactive | 1 | 1 | 0 |
| WEB-M1-36 | Recycle bin | UAM | SA; PA own | M1-09 | Interactive | 0 | 1 | 0 |
| WEB-M8-09 | Executive dashboard (with energy tile) | DAP | SA, MG all ULBs; UA own; DE, CR view; VW without NRW (W-33) | M8-01 W-33 | Interactive | 0 | 1 | 0 |
| WEB-M8-12 | Billing dashboard | DAP | SA, MG, UA | M8-13 W-41 | Interactive | 0 | 0 | 0 |
| WEB-M8-11 | Report builder and scheduler (email) | DAP | SA, UA | M8-10 W-34 | Interactive | 1 | 0 | 0 |
| WEB-M8-19 | Report preview: RPT-07 Energy audit (EN-08) | DAP | UA, SA, MG | EN-08 | Interactive | 0 | 1 | 0 |
| WEB-EN-02 | Energy and efficiency dashboard (incl. cost per kL) | ENA | SA, MG, DE, UA, CR | TP-20 EN-02 EN-05 EN-06 W-35 | Interactive | 0 | 1 | 0 |
| WEB-EN-03 | Pump energy detail (operating point, wire-to-water, degradation band) | ENA | DE, UA | EN-03 EN-04 | Interactive | 0 | 0 | 0 |
| WEB-EN-04 | Energy loss vs design and trend charts | ENA | DE, UA, MG | EN-07 | Interactive | 0 | 1 | 0 |
| WEB-EN-05 | Equipment performance comparison | ENA | DE, MG | EN-09 | Interactive | 0 | 0 | 0 |
| WEB-M4-18 | GIS visual report | GHM | DE, UA, MG | TP-51 | Static | 1 | 0 | 1 |
| WEB-M5-13 | Leak-likelihood heatmap | WBN | SA, MG, DE, UA, CR | TP-16 W-26 | Interactive | 0 | 0 | 0 |
| WEB-M5-14 | Demand forecast (Prophet + ARIMA) | WBN | UA, MG, DE | TP-12 | Interactive | 0 | 0 | 0 |
| WEB-M5-15 | Time-slider playback | WBN | staff in scope | TP-23 | Interactive | 1 | 0 | 0 |
| WEB-M7-10 | Work order list | ACW | SA, UA, CR; FE own | M7-05 | Interactive | 1 | 0 | 0 |
| WEB-M7-11 | Work order detail and verification | ACW | UA, CR verify | M7-05 M7-06 | Interactive | 1 | 0 | 0 |
| WEB-M7-12 | Checklist and evidence rules per WO type | ACW | SA | M7-06 | Interactive | 0 | 1 | 0 |
| WEB-M7-13 | Preventive maintenance calendar | ACW | DE, UA | M7-09 | Interactive | 0 | 0 | 0 |
| WEB-M7-14 | Spares and stock (low-stock alerts) | ACW | UA | M7-10 TP-41 | Interactive | 0 | 1 | 0 |
| WEB-M7-15 | Predictive maintenance alerts | ACW | DE, UA | TP-54 | Interactive | 0 | 1 | 0 |
| APP-OP-18 | Work order list | DAP | FE (assigned) | M7-05 | Removed (D-60) | – | – | – |
| APP-OP-19 | Work order detail | DAP | FE | M7-05 M7-06 | Removed (D-60) | – | – | – |
| APP-OP-20 | Work order execution: checklist, GPS, before/after photos, spares, complete | DAP | FE | M7-06 W-31 | Removed (D-60) | – | – | – |
| WEB-M8-07 | Portal content manager (announcements, approved quality values) | DAP | UA | TP-30 TP-31 W-38 | Static | 1 | 1 | 0 |
| PTL-01 | Home and ULB choice | DAP | PUB; CO after OTP | TP-29 W-38 | Removed (D-60) | – | – | – |
| PTL-02 | Outage board and announcements | DAP | PUB; CO after OTP | TP-30 | Removed (D-60) | – | – | – |
| PTL-03 | Supply timings | DAP | PUB; CO after OTP | TP-29 | Removed (D-60) | – | – | – |
| PTL-04 | Public water quality (approved values vs IS 10500, last updated) | DAP | PUB; CO after OTP | TP-31 | Removed (D-60) | – | – | – |
| PTL-05 | Lodge a complaint (signed in by default) | DAP | PUB; CO after OTP | TP-29 M7-03 WF-15 | Removed (D-60) | – | – | – |
| PTL-06 | Track complaint by ID | DAP | PUB; CO after OTP | TP-29 WF-15 | Removed (D-60) | – | – | – |
| PTL-07 | Mobile OTP sign-in (preview until SMS live) | DAP | PUB; CO after OTP | TP-29 M1-03 | Removed (D-60) | – | – | – |
| PTL-08 | My consumption | DAP | PUB; CO after OTP | TP-29 M3-11 TP-44 | Removed (D-60) | – | – | – |
| PTL-09 | Billing history and bill PDF | DAP | PUB; CO after OTP | M8-14 | Removed (D-60) | – | – | – |
| PTL-10 | Information pages (about, how to apply, FAQs, contact) | DAP | PUB; CO after OTP | TP-29 | Removed (D-60) | – | – | – |
| PTL-11 | Accessibility statement and privacy notice | DAP | PUB; CO after OTP | TP-33 | Removed (D-60) | – | – | – |
| WEB-M1-39 | Expansion ULB onboarding status (per ULB: Section 11 gate, data-live flag) | UAM | SA; PA view | TP-55 M1-19 | Static | 0 | 1 | 0 |
| SHR-10 | No permission (403) | SHR | All | AR-01 | Static | 0 | 0 | 0 |
| SHR-11 | Page not found (404) | SHR | All |  | Static | 0 | 0 | 0 |
| SHR-12 | Service unavailable / maintenance (5xx) | SHR | All | AV-03 | Static | 0 | 0 | 0 |
| SHR-13 | State patterns: empty, loading, error, stale data (greyed + data date), no data, offline | SHR | All channels | M2-07 M2-15 M7-07 | Static | 1 | 0 | 0 |
| SHR-14 | Help link pattern | SHR | All staff |  | Static | 0 | 1 | 0 |
| SHR-15 | Accessibility and tablet layout rules sheet | SHR | All | TP-33 TP-43 | Static | 0 | 0 | 0 |
| M2-268 | State – loading | STLM | SA, PA, MG, DE, UA, CR, FE, VW | M2-04 M2-06 | Static | 0 | 0 | 0 |
| M2-269 | State – empty | STLM | SA, PA, DE edit; UA own ULB; CR view | M2-02 M2-07 M2-17 CA-16 SEC-01 | Static | 0 | 0 | 0 |
| M2-270 | State – error | STLM | SA, PA, MG, DE, UA, CR, FE (own scope), VW | M2-05 M2-09 M2-15 M2-16 M2-19 M2-20 M2-03 | Static | 0 | 0 | 0 |
| M2-271 | State – no permission | STLM | SA, PA manage; DE, UA view (no secrets) | M2-01 M2-12 M2-21 CA-09 CA-10 | Static | 0 | 0 | 0 |
| ADD-01 | Logos per level | CFG | SA all levels; PA own project and its ULBs; UA view | CA-15 M1-17 | Interactive | 0 | 1 | 0 |
| ADD-02 | Local bodies: data-live flag and go-live checklist | UAM | SA, PA switch; MG, UA view | M1-19 14.6 | Interactive | 0 | 1 | 0 |
| ADD-04 | Data retention | CFG | SA, PA, UA, SUP view | AV-08 M1-10 SEC-12 | Interactive | 0 | 1 | 0 |
| WEB-M4-21 | Hydraulic model home | HYD | DE, SA, PA; UA, MG, CR view | M4-02 M4-10 M4-24 M4-31 | Interactive | 0 | 0 | 0 |
| WEB-M4-22 | Simulation runs | HYD | DE, SA run; UA, MG, CR view | M4-24 M1-10 SRS-M4-024 | Interactive | 1 | 0 | 0 |
| WEB-M4-23 | Model elements (read-only) | HYD | DE, SA, PA; UA, MG, CR view | M4-24 M4-28 TP-13 | Interactive | 0 | 0 | 0 |
| WEB-DTW-01 | Twin overview | DTW | SA, PA project-wide; MG, DE, UA, CR in scope; VW without NRW | M4-16 M4-26 M4-31 TP-12 TP-49 M5-10 | Interactive | 0 | 0 | 0 |
| WEB-DTW-02 | Network state | DTW | All staff in scope (VW: no NRW, leak-likelihood or loss layers) | M4-01 M4-16 M4-24 M4-26 M4-35 TP-37 TP-16 TP-42 M4-36 | Interactive | 0 | 0 | 0 |
| WEB-DTW-03 | Pressure profile | DTW | DE, SA, PA; UA, CR view | M4-29 M4-24 | Interactive | 0 | 0 | 0 |
| WEB-DTW-05 | Model health | DTW | DE, SA, PA; UA, MG, CR view | M4-26 M4-35 M4-10 M4-31 | Interactive | 0 | 0 | 0 |
| WEB-DTW-07 | Supply and demand outlook | DTW | SA, PA, MG, DE, UA, CR | TP-14 TP-12 | Interactive | 0 | 0 | 0 |
| WEB-DTW-08 | Tank outlook | DTW | SA, PA, MG, DE, UA, CR; VW view | TP-13 TP-38 M4-24 | Interactive | 0 | 0 | 0 |
| WEB-DTW-09 | Anomalies and bursts | DTW | SA, PA, MG, DE, UA, CR (VW: hidden) | TP-15 M6-07 M6-11 TP-17 TP-18 | Interactive | 0 | 0 | 0 |
| WEB-DTW-10 | Maintenance signals | DTW | SA, PA, MG, DE, UA, CR | TP-54 TP-21 TP-22 | Interactive | 0 | 1 | 0 |
| WEB-DTW-11 | Pump operating points | DTW | SA, PA, MG, DE, UA, CR | EN-09 TP-20 M4-26 | Interactive | 0 | 0 | 0 |
| WEB-DTW-12 | Water quality map | DTW | All staff in scope | TP-04 TP-34 M2-09 RPT-05 | Interactive | 0 | 0 | 0 |
| WEB-DTW-13 | Scenarios (Phase 2 roadmap) | DTW | All staff in scope | M4-13 | Interactive | 0 | 0 | 0 |
| WEB-DTW-14 | Twin settings | DTW | SA, PA edit; DE, UA view | CA-07 M5-10 M4-05 | Interactive | 0 | 0 | 0 |
| ADD-05 | Equipment datasheets | ENA | SA, PA, DE edit curves (audited); UA, MG view | CA-16 M5-10 EN-03 EN-09 | Interactive | 0 | 4 | 0 |
| ADD-06 | Hydraulic model settings | HYD | DE, SA edit; UA view | M4-24 M4-31 CA-17 | Interactive | 1 | 0 | 0 |
| ADD-07 | Pump run status and schedule | STLM | All staff in scope (view only) | TP-40 M2-13 | Interactive | 0 | 1 | 0 |
| ADD-09 | IWA water balance | WBN | SA, PA, UA, DE, CR, MG (view); Viewer: no access | M5-01 M5-05 F-01 F-08 F-13 | Interactive | 0 | 0 | 0 |
| ADD-11 | Site P&IDs | STLM | All staff roles with SCADA viewer access (view only) | M2-018 M2-020 SEC-01 SEC-19 | Interactive | 0 | 0 | 0 |

## Appendix 2 – Requirement coverage (PRD v2.4.1 and SRS v1.3)

From `scripts/gap-audit.ts` (same data as `/__coverage`).

| ID | Source | Module | Phase | Status | Screens | Title |
|---|---|---|---|---|---|---|
| AR-01 | PRD | UAM | MVP | Static | SHR-03 SHR-04 SHR-10 | ULB isolation: every query, map tile, export and report is filtered server-side by project |
| AR-02 | PRD | UAM | MVP | Linked (static) | WEB-M1-15 | Temporary cross-ULB access is granted only by the Super Admin, with an end date, and is au |
| AR-03 | PRD | UAM | MVP | Static | SHR-04 | Consumer personal data (name, mobile, address, identity fields) is visible only to Super A |
| AR-04 | PRD | UAM | MVP | Static | SHR-06 | Export is available to Super Admin and ULB Admin by default; Super Admin may grant it to o |
| AR-05 | PRD | UAM | MVP | Linked (interactive) | WEB-M5-01 WEB-DTW-02 | Viewer never sees NRW volumes, percentages or loss cost |
| AR-06 | PRD | UAM | MVP | Linked (interactive) | WEB-M6-02 | Field Engineer views alarms but does not acknowledge or close them |
| AR-07 | PRD | UAM | MVP | Linked (interactive) | WEB-M1-36 | Deletes are soft and logged; only Super Admin recovers |
| AR-08 | PRD | UAM | MVP | Linked (interactive) | WEB-M1-19 | Access review is done by Super Admin and ULB Admin; the WMS reminds them at the interval t |
| AR-09 | PRD | UAM | MVP | Linked (static) | WEB-M4-03 | Bulk updates need no second approver by default. Super Admin, ULB Admin and Management use |
| AR-10 | PRD | UAM | MVP | Interactive | WEB-M1-34 WEB-M3-04 | The WMS does not ask for Aadhaar, voter ID or ration card numbers or documents. If such fi |
| AR-11 | PRD | UAM | MVP | Removed by client decision (D-60) |  | Consumer sees only connections whose mobile number in the master matches the OTP-verified  |
| AR-12 | PRD | UAM | MVP | Interactive | WEB-M1-33 | After a project goes live, Super Admin write access on it follows the project's ownership  |
| TP-39 | PRD | ALN | MVP | Interactive | WEB-M6-04 | Historical sensor data API and 24-hour replay |
| M4-16 | PRD | GIS | MVP | Interactive | WEB-M4-01 WEB-DTW-01 WEB-DTW-02 | Pump scheduling view |
| M4-06 | PRD | GIS | MVP | Interactive | WEB-M4-01 | SHP and GeoJSON import through the upload wizard |
| M8-08 | PRD | DAP | MVP | Removed by client decision (D-60) |  | Operator login with role scope |
| M1-02 | PRD | UAM | MVP | Interactive | WEB-M1-01 WEB-M1-02 WEB-M1-03 WEB-M1-04 WEB-M1-24 WEB-M1-25 SHR-01 WEB-M1-11 WEB-M1-08 WEB-M1-09 WEB-M1-10 | Live map on mobile |
| M8-09 | PRD | DAP | MVP | Removed by client decision (D-60) |  | Service requests including billing dispute and new connection enquiry |
| TP-05 | PRD | TP | MVP | Removed by client decision (D-60) |  | Complaint tracking with expected resolution date |
| M1-10 | PRD | UAM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 WEB-M1-20 WEB-M1-21 ADD-04 WEB-M4-22 | System health monitor |
| M8-07 | PRD | DAP | EXP | Interactive | WEB-M8-05 SHR-06 | GIS visual reports |
| TP-52 | PRD | SHR | MVP | Static | SHR-07 | Uptime and supply tiles, PDF export and full data export per ULB |
| SEC-08 | PRD | SEC | Phase 2 | Phase 2 placeholder (none) |  | 7 |
| M2-20 | PRD | STLM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-089 M2-090 M2-091 M2-097 M2-098 M2-099 M2-270 | Sectioned plant SCADA view |
| M1-17 | PRD | UAM | MVP | Interactive | WEB-M1-06 WEB-M1-26 WEB-M1-27 WEB-M1-28 WEB-M1-29 WEB-M1-30 WEB-M1-31 WEB-M1-07 WEB-M1-09 WEB-M1-32 ADD-01 | Project onboarding wizard |
| M1-19 | PRD | UAM | MVP | Interactive | WEB-M1-06 WEB-M1-07 WEB-M1-32 WEB-M1-39 ADD-02 | Project and local-body go-live status |
| M3-20 | PRD | AMI | MVP | Interactive | WEB-M3-04 | Meter installation mapping |
| M3-02 | PRD | AMI | MVP | Static | WEB-M3-06 | Frame decoding |
| CA-15 | PRD | CFG | MVP | Interactive | WEB-M1-06 WEB-M1-26 WEB-M1-29 ADD-01 | Logo per level |
| EN-09 | PRD | ENA | EXP | Interactive | WEB-EN-05 WEB-DTW-11 ADD-05 | Performance comparison graphs for energy equipment |
| M6-05 | PRD | ALN | MVP | Interactive | WEB-M6-04 | Deadband and delay |
| M7-07 | PRD | ACW | MVP | Static | SHR-13 | Offline capture |
| TP-04 | PRD | STLM | MVP | Interactive | M2-104 WEB-DTW-12 | Source water-quality display and alerts |
| M2-11 | PRD | STLM | MVP | Interactive | M2-042 M2-043 M2-052 M2-053 M2-054 M2-055 M2-056 M2-057 | Configurable sites, equipment and sensors |
| TP-46 | PRD | AMI | MVP | Static | WEB-M3-03 | Bulk meter import |
| M5-01 | PRD | WBN | MVP | Interactive | WEB-M5-01 WEB-M5-02 WEB-M8-14 ADD-09 | Daily DMA balance |
| M4-29 | PRD | GIS | MVP | Interactive | WEB-M4-20 WEB-DTW-03 | 3D / elevation view |
| M2-09 | PRD | STLM | MVP | Interactive | M2-052 M2-053 M2-089 M2-090 M2-091 M2-097 M2-098 M2-099 M2-270 WEB-DTW-12 | WTP, STP and ETP live view (read-only) |
| M7-09 | PRD | ACW | EXP | Interactive | WEB-M7-13 | Preventive maintenance |
| M8-10 | PRD | DAP | EXP | Interactive | WEB-M8-11 | Scheduled report email |
| TP-53 | PRD | STLM | MVP | Interactive | M2-051 | Vendor sandbox and simulation file |
| M1-01 | PRD | UAM | MVP | Interactive | WEB-M1-05 SHR-02 WEB-M1-28 WEB-M1-07 M2-034 | Scope hierarchy with optional levels |
| M1-03 | PRD | UAM | MVP | Removed by client decision (D-60) |  | Consumer login |
| M1-04 | PRD | UAM | MVP | Interactive | WEB-M1-12 WEB-M1-17 | Roles |
| M1-05 | PRD | UAM | MVP | Interactive | WEB-M1-30 WEB-M1-08 WEB-M1-09 WEB-M1-10 WEB-M1-19 | User management |
| M1-06 | PRD | UAM | MVP | Interactive | WEB-M1-10 WEB-M1-15 | Temporary cross-ULB access |
| M1-07 | PRD | UAM | MVP | Static | WEB-M1-37 WEB-M1-34 | Consumer master upload |
| M1-08 | PRD | UAM | MVP | Interactive | WEB-M1-35 | Consumer profile |
| M1-09 | PRD | UAM | MVP | Interactive | WEB-M1-10 WEB-M1-36 | Soft delete and recovery |
| M1-11 | PRD | UAM | MVP | Interactive | WEB-M1-35 | Personal-data masking |
| M1-12 | PRD | UAM | MVP | Interactive | WEB-M1-16 SHR-08 WEB-M1-17 WEB-M3-05 | Maker-checker |
| M1-13 | PRD | UAM | MVP | Interactive | WEB-M1-19 | Access review |
| M1-14 | PRD | UAM | MVP | Interactive | WEB-M1-06 WEB-M1-26 M2-065 M2-066 M2-067 M2-068 M2-069 | Future project setup |
| M1-15 | PRD | UAM | Phase 2 | Phase 2 placeholder (none) |  | Biometric and corporate SSO |
| M1-16 | PRD | UAM | MVP | Interactive | WEB-M1-05 WEB-M1-06 WEB-M1-32 WEB-M1-33 | Super Admin write access after go-live (ownership mode) |
| M1-18 | PRD | UAM | MVP | Interactive | WEB-M1-05 WEB-M1-27 | Level labels per project |
| M2-01 | PRD | STLM | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-086 M2-105 M2-271 | Town SCADA connector |
| M2-02 | PRD | STLM | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-070 M2-071 M2-072 M2-073 M2-074 M2-075 M2-269 | Tag registry |
| M2-03 | PRD | STLM | MVP | Interactive | M2-087 M2-088 M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-270 | Timestamp integrity |
| M2-04 | PRD | STLM | MVP | Interactive | M2-087 M2-088 M2-100 M2-268 | Buffer and replay |
| M2-05 | PRD | STLM | MVP | Interactive | M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-105 M2-270 | Live site view |
| M2-06 | PRD | STLM | MVP | Interactive | M2-092 M2-093 M2-094 M2-095 M2-096 M2-100 M2-268 | Trends |
| M2-07 | PRD | STLM | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-092 M2-093 M2-094 M2-095 M2-096 M2-102 M2-103 SHR-13 M2-269 | Data quality flags |
| M2-10 | PRD | STLM | Phase 2 | Phase 2 placeholder (none) |  | Remote pump and valve control |
| M2-12 | PRD | STLM | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-087 M2-088 M2-105 M2-271 | Raw payload log and ingestion report |
| M2-13 | PRD | STLM | MVP | Interactive | M2-092 M2-093 M2-094 M2-095 M2-096 ADD-07 | Pump electrical monitoring and rolling baselines |
| M2-14 | PRD | STLM | MVP | Interactive | M2-051 M2-105 | Versioned ingestion API contract |
| M2-15 | PRD | STLM | MVP | Interactive | M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-105 SHR-13 M2-270 | Configured instrument with no data |
| M2-16 | PRD | STLM | MVP | Interactive | M2-054 M2-055 M2-056 M2-057 M2-086 M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-105 M2-270 | PLC registry and PLC health |
| M2-17 | PRD | STLM | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-269 | Tag-to-GIS asset mapping |
| M2-18 | PRD | STLM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-070 M2-071 M2-072 M2-073 M2-074 M2-075 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-092 M2-093 M2-094 M2-095 M2-096 | P&ID builder for PLC/SCADA views |
| M2-19 | PRD | STLM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-089 M2-090 M2-091 M2-270 | ULB SCADA Viewer (full ULB P&ID view) |
| M2-21 | PRD | STLM | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-271 | Data-source logins and keys |
| M3-01 | PRD | AMI | MVP | Static | WEB-M3-06 | Ripple adapter |
| M3-03 | PRD | AMI | MVP | Interactive | WEB-M3-08 | Duplicate and late handling |
| M3-04 | PRD | AMI | MVP | Static | WEB-M3-10 | Gap fill from meter buffer |
| M3-05 | PRD | AMI | MVP | Interactive | WEB-M3-07 WEB-M3-02 | Meter events |
| M3-06 | PRD | AMI | MVP | Interactive | WEB-M3-07 | Meter health |
| M3-07 | PRD | AMI | MVP | Interactive | WEB-M3-07 WEB-M3-02 | Tamper detection |
| M3-08 | PRD | AMI | MVP | Static | WEB-M3-06 | Xylem adapter |
| M3-09 | PRD | AMI | MVP | Static | WEB-M3-06 | Baylan adapter |
| M3-10 | PRD | AMI | MVP | Interactive | WEB-CA-07 WEB-M3-09 WEB-M3-10 | Estimated consumption |
| M3-11 | PRD | AMI | MVP | Static | WEB-M3-11 | Consumer daily usage |
| M3-12 | PRD | AMI | MVP | Static | WEB-M3-11 | High-consumption alert |
| M3-13 | PRD | AMI | Phase 2 | Phase 2 placeholder (none) |  | Prepaid and remote valve |
| M3-14 | PRD | AMI | MVP | Interactive | WEB-M3-12 | Tariff configuration |
| M3-15 | PRD | AMI | MVP | Interactive | WEB-M3-13 WEB-M3-14 WEB-M3-15 | Bill generation |
| M3-16 | PRD | AMI | MVP | Interactive | WEB-M3-14 | Estimated bill |
| M3-17 | PRD | AMI | MVP | Interactive | WEB-M3-16 | Manual payment tracking |
| M3-18 | PRD | AMI | MVP | Static | WEB-M3-17 | Backdated tariff adjustment and re-billing |
| M3-19 | PRD | AMI | MVP | Static | WEB-M3-18 | Bill notifications |
| M4-01 | PRD | GIS + HYD | MVP | Interactive | WEB-M4-01 WEB-DTW-02 | Hydraulic model as an overlay on the GIS map |
| M4-02 | PRD | HYD | MVP | Interactive | WEB-M4-05 WEB-M4-06 WEB-M4-21 | .inp upload and versions |
| M4-03 | PRD | GIS | MVP | Interactive | WEB-M4-05 WEB-M4-06 | GIS layer upload |
| M4-04 | PRD | GIS | MVP | Interactive | WEB-M4-05 | Topology kept as delivered |
| M4-05 | PRD | GIS | MVP | Interactive | WEB-M4-02 WEB-M4-01 WEB-DTW-14 | Configurable legend colours |
| M4-07 | PRD | GIS | MVP | Static | WEB-M4-03 | Attribute table |
| M4-08 | PRD | GIS | MVP | Interactive | WEB-M4-01 | Map filters |
| M4-09 | PRD | GIS | MVP | Interactive | WEB-M4-04 | Click-through |
| M4-10 | PRD | HYD | MVP | Interactive | WEB-M4-07 WEB-M4-21 WEB-DTW-05 | Theoretical vs real-world model validation |
| M4-11 | PRD | HYD | MVP (later) | Interactive | WEB-M4-14 | Alarm limits from field data |
| M4-12 | PRD | GIS | Phase 2 | Phase 2 placeholder (none) |  | Network editing in WMS |
| M4-13 | PRD | DTW | Phase 2 | Phase 2 placeholder | WEB-DTW-13 | Digital Twin: scenario simulation and live calibration |
| M4-14 | PRD | GIS | MVP | Interactive | WEB-M4-09 | Source-to-end tracing |
| M4-15 | PRD | HYD | MVP | Interactive | WEB-M4-08 | Model version comparison |
| M4-17 | PRD | HYD | MVP | Interactive | WEB-M4-07 | Network connection verification |
| M4-18 | PRD | GIS | MVP | Interactive | WEB-M4-01 | Flow unit display |
| M4-19 | PRD | GIS | MVP | Interactive | WEB-M4-04 | Consumer-to-pipe link |
| M4-20 | PRD | GIS | MVP | Interactive | WEB-M4-04 | Sensor tab |
| M4-21 | PRD | GIS | MVP | Interactive | WEB-M4-04 | Asset ID protection |
| M4-22 | PRD | GIS | MVP | Static | WEB-M4-03 | Bulk point updates |
| M4-23 | PRD | GIS | MVP | Interactive | WEB-M4-17 | GIS and model export |
| M4-24 | PRD | HYD | MVP | Interactive | WEB-M4-11 WEB-M4-21 WEB-M4-22 WEB-M4-23 WEB-DTW-02 WEB-DTW-03 WEB-DTW-08 ADD-06 | Extended-period simulation |
| M4-25 | PRD | GIS | MVP | Interactive | WEB-M4-08 | Approved and actual model layers |
| M4-26 | PRD | HYD | MVP | Interactive | WEB-M4-12 WEB-DTW-01 WEB-DTW-02 WEB-DTW-05 WEB-DTW-11 | Simulated versus live comparison |
| M4-27 | PRD | HYD | MVP | Interactive | WEB-M4-13 | Basic operating recommendations |
| M4-28 | PRD | HYD | MVP | Interactive | WEB-M4-23 | Flow control valve position |
| M4-30 | PRD | GIS | MVP | Interactive | WEB-M4-05 | New assets from file uploads |
| M4-31 | PRD | HYD | MVP | Interactive | WEB-M4-14 WEB-M4-21 WEB-DTW-01 WEB-DTW-05 ADD-06 | Pilot model calibration |
| M4-32 | PRD | GIS | MVP | Interactive | WEB-M4-10 | Valve isolation trace |
| M4-33 | PRD | GIS | MVP | Interactive | WEB-M4-02 WEB-M4-01 | Diameter styling and pressure filter |
| M4-34 | PRD | GIS | MVP | Interactive | WEB-M4-02 | Layer dependency rules |
| M4-35 | PRD | HYD | MVP | Interactive | WEB-M4-14 WEB-M4-12 WEB-DTW-02 WEB-DTW-05 | Pressure sensor layer and model vs live |
| M4-36 | PRD | GIS | MVP | Interactive | WEB-M4-01 WEB-DTW-02 | Treatment plants on the GIS map |
| M5-02 | PRD | WBN | MVP | Interactive | WEB-M5-02 | Completeness rule |
| M5-03 | PRD | WBN | MVP | Interactive | WEB-M5-03 | Sub-DMA balance |
| M5-04 | PRD | WBN | MVP | Interactive | WEB-M5-04 | Minimum Night Flow (MNF) |
| M5-05 | PRD | WBN | MVP | Interactive | WEB-M5-02 ADD-09 | IWA component split |
| M5-06 | PRD | WBN | MVP | Interactive | WEB-CA-07 WEB-M5-02 | Loss cost |
| M5-07 | PRD | WBN | MVP | Interactive | WEB-M5-01 | Role restriction |
| M5-08 | PRD | WBN | MVP | Interactive | WEB-CA-07 WEB-M5-01 | Target tracking |
| M5-09 | PRD | WBN | Phase 2 | Phase 2 placeholder (none) |  | Economic level of leakage and pressure optimisation |
| M5-10 | PRD | WBN | MVP | Interactive | WEB-M1-14 WEB-CA-05 WEB-DTW-01 WEB-DTW-14 ADD-05 | Data-gated analytics behind feature flags |
| M6-01 | PRD | ALN | MVP | Interactive | WEB-M6-03 WEB-M6-04 | Threshold rules |
| M6-02 | PRD | ALN | MVP | Interactive | WEB-M6-01 | Priorities |
| M6-03 | PRD | ALN | MVP | Interactive | WEB-M6-01 WEB-M6-02 | Acknowledge and close |
| M6-04 | PRD | ALN | MVP | Interactive | WEB-M6-01 | Stale and loss-of-data alarms |
| M6-06 | PRD | ALN | MVP | Interactive | WEB-M6-04 WEB-M6-01 | Tank and pressure alarms |
| M6-07 | PRD | ALN | MVP | Interactive | WEB-M6-04 WEB-M6-01 WEB-DTW-09 | Burst indication |
| M6-08 | PRD | ALN | MVP | Interactive | WEB-M6-04 | Meter event alarms |
| M6-09 | PRD | ALN | MVP | Interactive | WEB-M6-05 SHR-05 WEB-M6-07 | Notifications |
| M6-10 | PRD | ALN | MVP | Interactive | WEB-M6-05 WEB-M6-01 | Escalation |
| M6-11 | PRD | ALN | EXP | Interactive | WEB-M5-10 WEB-DTW-09 | AI anomaly detection |
| M7-01 | PRD | ACW | MVP | Interactive | WEB-M7-01 | Asset registry |
| M7-02 | PRD | ACW | MVP | Interactive | WEB-M7-02 | Asset-to-tag link |
| M7-03 | PRD | ACW | MVP | Interactive | WEB-M7-03 WEB-M7-04 | Consumer complaint |
| M7-04 | PRD | ACW | MVP | Interactive | WEB-M7-03 WEB-M7-05 | Staff complaint entry |
| M7-05 | PRD | ACW | EXP | Interactive | WEB-M7-10 WEB-M7-11 | Work order creation |
| M7-06 | PRD | ACW | EXP | Interactive | WEB-M7-11 WEB-M7-12 | Field execution |
| M7-08 | PRD | ACW | MVP | Interactive | WEB-M7-08 WEB-M7-03 WEB-M7-04 WEB-M8-16 | Service levels |
| M7-10 | PRD | ACW | EXP | Interactive | WEB-M7-14 | Inventory and spares |
| M7-11 | PRD | ACW | Phase 2 | Phase 2 placeholder (none) |  | PM tool link |
| M8-01 | PRD | DAP | EXP | Interactive | WEB-M8-09 | Executive dashboard |
| M8-02 | PRD | DAP | MVP | Interactive | WEB-M8-01 | ULB dashboard |
| M8-03 | PRD | DAP | Phase 2 | Phase 2 placeholder (none) |  | Control room view |
| M8-04 | PRD | DAP | MVP | Interactive | M2-102 M2-103 | Data-quality board |
| M8-05 | PRD | DAP | MVP | Interactive | WEB-M8-03 WEB-M8-04 WEB-M8-13 WEB-M8-14 WEB-M8-16 WEB-M8-17 WEB-M8-18 | UPJN reports |
| M8-11 | PRD | DAP | Phase 2 | Phase 2 placeholder (none) |  | AI executive summary |
| M8-12 | PRD | DAP | Phase 2 | Phase 2 placeholder (none) |  | Staff console in Hindi |
| M8-13 | PRD | DAP | EXP | Interactive | WEB-M8-12 | Billing dashboard |
| M8-14 | PRD | DAP | MVP | Removed by client decision (D-60) |  | Consumer bill view and billing history |
| TP-01 | PRD | AMI | MVP | Interactive | WEB-M3-01 | Meter inventory register |
| TP-02 | PRD | AMI | MVP | Interactive | WEB-M3-04 WEB-M3-05 | Meter reassignment |
| TP-03 | PRD | UAM | MVP | Static | WEB-M1-01 WEB-M1-05 SHR-09 WEB-M1-18 | Session and IP access rules |
| TP-06 | PRD | AMI | MVP | Interactive | WEB-M3-08 | Reading validation exception queue |
| TP-07 | PRD | DAP | MVP | Interactive | WEB-M8-08 | Open APIs |
| TP-08 | PRD | ACW | EXP | Interactive | WEB-M7-02 | Asset condition scoring |
| TP-09 | PRD | GIS | MVP | Interactive | WEB-M4-17 | OGC layer publishing |
| TP-10 | PRD | GIS | MVP | Interactive | WEB-M4-17 | Map and GIS report export to PDF |
| TP-11 | PRD | WBN | MVP | Interactive | WEB-M5-11 WEB-M8-15 | Periodic water audit report |
| TP-12 | PRD | DTW | EXP | Interactive | WEB-M5-14 WEB-DTW-01 WEB-DTW-07 | Demand forecast (Prophet + ARIMA) |
| TP-13 | PRD | WBN | MVP | Interactive | WEB-M5-08 WEB-M4-23 WEB-DTW-08 | Days-to-empty for tanks |
| TP-14 | PRD | WBN | MVP | Interactive | WEB-M5-07 WEB-DTW-07 | Supply-demand balance view |
| TP-15 | PRD | WBN | MVP | Interactive | WEB-M5-10 WEB-DTW-09 | Statistical anomaly detection |
| TP-16 | PRD | WBN | EXP | Interactive | WEB-M5-13 WEB-DTW-02 | Leak likelihood heatmap |
| TP-17 | PRD | WBN | MVP | Interactive | WEB-M5-05 WEB-M5-06 WEB-DTW-09 | Loss event categorisation |
| TP-18 | PRD | WBN | MVP | Interactive | WEB-M5-05 WEB-M5-06 WEB-DTW-09 | Volume lost per event |
| TP-19 | PRD | ALN | MVP | Interactive | WEB-M6-01 WEB-M5-09 | Emergency response view |
| TP-20 | PRD | ENA | EXP | Interactive | WEB-EN-02 WEB-DTW-11 | Pump efficiency and energy dashboard |
| TP-21 | PRD | AMI | MVP | Interactive | WEB-M3-07 WEB-M3-02 WEB-DTW-10 | Meter battery depletion prediction |
| TP-22 | PRD | ALN | MVP | Interactive | WEB-M6-06 WEB-DTW-10 | Sensor calibration due alerts |
| TP-23 | PRD | DTW | EXP | Interactive | WEB-M5-15 | Time-slider playback |
| TP-24 | PRD | AMI | MVP | Interactive | WEB-M3-09 | Manual meter reading with photo |
| TP-25 | PRD | ACW | MVP | Interactive | WEB-M7-09 | Field fault reporting |
| TP-26 | PRD | TP | MVP | Removed by client decision (D-60) |  | Sensor status list on mobile |
| TP-27 | PRD | ACW | MVP | Interactive | WEB-M7-06 | Consumer service requests |
| TP-28 | PRD | ACW | MVP | Interactive | WEB-M7-07 | Planned outage notifications |
| TP-29 | PRD | TP | EXP | Removed by client decision (D-60) |  | Citizen portal |
| TP-30 | PRD | TP | EXP | Removed by client decision (D-60) |  | Outage board and announcements |
| TP-31 | PRD | TP | EXP | Removed by client decision (D-60) |  | Public water-quality dashboard |
| TP-32 | PRD | SHR | MVP | Static | SHR-04 | Global search |
| TP-33 | PRD | SHR | MVP | Static | SHR-15 | WCAG 2.1 AA accessibility |
| TP-34 | PRD | DAP | MVP | Interactive | WEB-M8-17 WEB-M8-06 WEB-DTW-12 | Water-quality compliance dashboard |
| TP-35 | PRD | UAM | MVP | Static | WEB-M1-37 WEB-M1-34 | Configurable consumer fields |
| TP-36 | PRD | AMI | MVP | Interactive | WEB-M3-01 WEB-M3-02 | Meter status lifecycle |
| TP-37 | PRD | GIS | MVP | Interactive | WEB-M4-16 WEB-DTW-02 | Pressure and consumption heatmaps |
| TP-38 | PRD | ALN | MVP | Interactive | WEB-M6-04 WEB-DTW-08 | Days-to-empty alarm |
| TP-40 | PRD | STLM | MVP | Interactive | ADD-07 | Pump run status and schedule view |
| TP-41 | PRD | ACW | EXP | Interactive | WEB-M7-14 | Spare low-stock alert |
| TP-42 | PRD | ACW | EXP | Interactive | WEB-M7-02 WEB-DTW-02 | Asset maintenance history |
| TP-43 | PRD | SHR | MVP | Static | SHR-15 | Responsive tablet layout |
| TP-44 | PRD | TP | MVP | Removed by client decision (D-60) |  | Consumer CSV download |
| TP-45 | PRD | STLM | MVP | Interactive | M2-051 | API documentation and versioning |
| TP-47 | PRD | DAP | MVP | Interactive | WEB-M8-05 | Full data export per ULB |
| TP-48 | PRD | TP | MVP | Back-end only |  | Direct sensor push API |
| TP-49 | PRD | DAP | MVP | Interactive | WEB-M8-01 WEB-DTW-01 | Uptime and supply tiles |
| TP-50 | PRD | DAP | MVP | Interactive | WEB-M8-04 SHR-06 | PDF export |
| TP-51 | PRD | GIS | EXP | Static | WEB-M4-18 | GIS visual report |
| TP-54 | PRD | ACW | EXP | Interactive | WEB-M7-15 WEB-DTW-10 | Predictive maintenance alerts |
| CA-01 | PRD | CFG | MVP | Interactive | SHR-02 WEB-CA-02 | UI text and labels |
| CA-02 | PRD | CFG | MVP | Interactive | WEB-CA-03 WEB-M3-18 | Notification templates |
| CA-03 | PRD | CFG | MVP | Interactive | WEB-CA-04 | Lookup lists |
| CA-04 | PRD | CFG | MVP | Static | WEB-M1-05 SHR-02 SHR-03 | Cascading scope drop-downs |
| CA-05 | PRD | CFG | MVP | Interactive | WEB-M1-01 WEB-M1-02 SHR-01 WEB-M1-05 SHR-09 WEB-M1-10 WEB-M1-18 | Login and session policy |
| CA-06 | PRD | CFG | MVP | Interactive | WEB-M1-12 WEB-M1-13 WEB-M1-17 | Role-permission matrix editor |
| CA-07 | PRD | CFG | MVP | Interactive | WEB-M1-14 WEB-CA-05 WEB-DTW-14 | Feature flags with data readiness |
| CA-08 | PRD | CFG | MVP | Interactive | WEB-CA-06 WEB-M6-03 | Rules engines |
| CA-09 | PRD | CFG | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-271 | PLC/SCADA source configuration |
| CA-10 | PRD | CFG | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 WEB-M3-06 M2-271 | Meter vendor adapter |
| CA-11 | PRD | CFG | MVP | Interactive | WEB-M1-12 WEB-M1-16 WEB-CA-08 SHR-08 WEB-M1-17 | Configuration audit, maker-checker and export |
| CA-12 | PRD | CFG | MVP | Interactive | M2-052 M2-053 | Guided site configuration wizard |
| CA-13 | PRD | CFG | MVP | Interactive | M2-054 M2-055 M2-056 M2-057 | Tank geometry and level–volume form |
| CA-14 | PRD | CFG | MVP | Interactive | WEB-CA-07 WEB-M4-02 | Thresholds, units and rates settings |
| CA-16 | PRD | CFG | MVP | Interactive | M2-042 M2-043 M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-269 ADD-05 | Instrument and equipment types |
| CA-17 | PRD | CFG | MVP | Interactive | WEB-M4-11 ADD-06 | Hydraulic model configuration |
| EN-01 | PRD | ENA | MVP | Linked (interactive) | WEB-EN-05 ADD-05 | Electrical telemetry and calculated kWh |
| EN-02 | PRD | ENA | EXP | Interactive | WEB-EN-02 | Specific energy |
| EN-03 | PRD | ENA | EXP | Interactive | WEB-EN-03 ADD-05 | Wire-to-water efficiency and operating point |
| EN-04 | PRD | ENA | EXP | Interactive | WEB-EN-03 | Efficiency degradation and operating band |
| EN-05 | PRD | ENA | EXP | Interactive | WEB-EN-02 | Power factor and unbalance |
| EN-06 | PRD | ENA | EXP | Interactive | WEB-EN-02 | Energy cost per kL |
| EN-07 | PRD | ENA | EXP | Interactive | WEB-EN-04 | Energy loss against design and trend charts |
| EN-08 | PRD | ENA | EXP | Interactive | WEB-M8-19 | Energy audit report |
| WF-01 | PRD | WF | MVP | Linked (static) | WEB-M1-01 SHR-01 | Staff login |
| WF-02 | PRD | WF | MVP | Removed by client decision (D-60) |  | Consumer login |
| WF-03 | PRD | WF | MVP | Linked (interactive) | WEB-M1-08 | Create staff user |
| WF-04 | PRD | WF | MVP | Linked (static) | WEB-M1-15 | Temporary cross-ULB access |
| WF-05 | PRD | WF | MVP | Linked (static) | WEB-M1-34 | Consumer master upload |
| WF-06 | PRD | WF | MVP | Linked (interactive) | WEB-M1-36 | Soft delete and recovery |
| WF-07 | PRD | WF | MVP | Linked (interactive) | M2-044 M2-046 M2-053 | SCADA connector onboarding (PLC or SCADA API source) |
| WF-08 | PRD | WF | MVP | Linked (interactive) | M2-087 M2-088 M2-096 WEB-M5-15 | SCADA ingestion and outage replay |
| WF-09 | PRD | WF | MVP | Linked (interactive) | WEB-M3-01 WEB-M3-06 | Smart meter ingestion (Ripple, Xylem or Baylan) |
| WF-10 | PRD | WF | MVP | Linked (interactive) | WEB-M3-07 | Meter not reporting |
| WF-11 | PRD | WF | MVP | Linked (interactive) | WEB-M4-05 WEB-M4-06 | GIS layer upload |
| WF-12 | PRD | WF | MVP | Linked (interactive) | WEB-M4-05 WEB-M4-07 WEB-M4-22 | EPANET model upload |
| WF-13 | PRD | WF | MVP | Linked (interactive) | WEB-M5-02 | Daily DMA balance |
| WF-14 | PRD | WF | MVP | Interactive | WEB-M6-02 | Alarm lifecycle |
| WF-15 | PRD | WF | MVP | Interactive | WEB-M7-04 | Consumer complaint to closure |
| WF-16 | PRD | WF | MVP | Linked (interactive) | WEB-M6-02 WEB-M7-10 | Alarm to field work order |
| WF-17 | PRD | WF | MVP | Linked (interactive) | WEB-M8-03 WEB-M8-05 | Report and export |
| WF-18 | PRD | WF | MVP | Linked (interactive) | WEB-M1-20 WEB-M1-19 | Audit and access review |
| WF-19 | PRD | WF | MVP | Linked (interactive) | M2-053 | Guided site configuration |
| WF-20 | PRD | WF | MVP | Linked (interactive) | WEB-CA-07 WEB-M1-17 | Configuration change with approval |
| WF-21 | PRD | WF | MVP | Linked (interactive) | WEB-M7-09 WEB-M7-10 | Field fault to work order |
| WF-22 | PRD | WF | MVP | Linked (interactive) | WEB-M8-19 | Monthly energy audit report |
| WF-23 | PRD | WF | MVP | Linked (interactive) | M2-076 | P&ID builder |
| WF-24 | PRD | WF | MVP | Linked (interactive) | WEB-M3-13 WEB-M3-14 | Monthly billing cycle |
| WF-25 | PRD | WF | MVP | Linked (interactive) | WEB-M3-16 | Record a manual payment |
| WF-26 | PRD | WF | MVP | Linked (interactive) | WEB-M4-04 | Tag-to-GIS mapping upload |
| WF-27 | PRD | WF | MVP | Linked (interactive) | WEB-M1-33 | Super Admin write access after go-live |
| WF-28 | PRD | WF | MVP | Linked (interactive) | WEB-M1-26 WEB-M1-32 | Project onboarding |
| WF-29 | PRD | WF | MVP | Linked (interactive) | M2-044 M2-053 M2-086 | Connect a new PLC or town SCADA source |
| WF-30 | PRD | WF | MVP | Linked (interactive) | WEB-M3-04 | Meter installation mapping |
| NFR-01 | PRD | NFR | MVP | Back-end only |  | Sustained ingestion |
| NFR-02 | PRD | NFR | MVP | Back-end only |  | Burst ingestion without loss |
| NFR-03 | PRD | NFR | MVP | Back-end only |  | SCADA tags per ULB |
| NFR-04 | PRD | NFR | MVP | Back-end only |  | Meters per ULB |
| NFR-05 | PRD | NFR | MVP | Back-end only |  | Consumer app users |
| NFR-06 | PRD | NFR | MVP | Back-end only |  | Concurrent staff sessions |
| NFR-07 | PRD | NFR | MVP | Interactive | M2-097 M2-098 M2-099 | Dashboard load |
| NFR-08 | PRD | NFR | MVP | Back-end only |  | SCADA display latency |
| NFR-09 | PRD | NFR | MVP | Back-end only |  | Map refresh |
| NFR-10 | PRD | NFR | MVP | Back-end only |  | Meter data freshness |
| SEC-01 | PRD | SEC | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-092 M2-093 M2-094 M2-095 M2-096 M2-269 ADD-11 | Read-only Phase 1: no write path to any PLC, SCADA or meter; command API not deployed |
| SEC-02 | PRD | SEC | MVP | Back-end only |  | No inbound port into the OT network and no connection from the WMS to any PLC, SCADA or me |
| SEC-03 | PRD | SEC | MVP | Back-end only |  | TLS 1.2 or higher for every API (HTTPS); plaintext refused; PLCs, SCADA and meter vendors  |
| SEC-04 | PRD | SEC | MVP | Back-end only |  | Rate limiting at the ingestion endpoint for every source, and allow-listing of source addr |
| SEC-05 | PRD | SEC | MVP | Back-end only |  | Unique credentials per PLC/RTU and per meter vendor, held in AWS Secrets Manager (S76), ro |
| SEC-06 | PRD | SEC | MVP | Linked (interactive) | M2-088 | Source and receipt timestamps both stored |
| SEC-07 | PRD | SEC | MVP | Back-end only |  | WMS stays outside the SCADA control zone and must not lower the IEC 62443 SL2 posture |
| SEC-09 | PRD | SEC | MVP | Static | WEB-M1-01 WEB-M1-04 SHR-01 | Staff are invited by email by Super Admin and sign in with email + password; once an SMS p |
| SEC-10 | PRD | SEC | MVP | Back-end only |  | Tenant and ULB isolation enforced server-side |
| SEC-11 | PRD | SEC | MVP | Back-end only |  | Encryption at rest for databases, object storage and streams, with keys held in AWS KMS (S |
| SEC-12 | PRD | SEC | MVP | Interactive | ADD-04 | Tamper-evident audit, 5 years, Excel and CSV export |
| SEC-13 | PRD | SEC | MVP | Back-end only |  | Personal data minimised, encrypted, visible to P1 and P5 only; identity numbers not reques |
| SEC-14 | PRD | SEC | MVP | Back-end only |  | WAF (Web Application Firewall), OWASP Top 10 defences, third-party penetration test before |
| SEC-15 | PRD | SEC | MVP | Back-end only |  | Versioned backups with object lock; restore rehearsed in UAT |
| SEC-16 | PRD | SEC | MVP | Back-end only |  | Data residency in India |
| SEC-17 | PRD | SEC | MVP | Back-end only |  | Ingestion source allow-list: each PLC/SCADA source and meter vendor posts only to its own  |
| SEC-18 | PRD | SEC | MVP | Back-end only |  | No public tunnel carries real site data. Public tunnels are allowed only for local develop |
| SEC-19 | PRD | SEC | MVP | Interactive | ADD-11 | No user, including Super Admin, and no configuration can change or delete a received value |
| AV-01 | PRD | NFR | MVP | Back-end only |  | RPO (Recovery Point Objective) 5 minutes or less |
| AV-02 | PRD | NFR | MVP | Back-end only |  | RTO (Recovery Time Objective) 1 hour or less for one zone; 4 hours or less for full platfo |
| AV-03 | PRD | NFR | MVP | Static | SHR-12 | Availability target 99.5% monthly for web and apps, excluding agreed maintenance |
| AV-04 | PRD | NFR | MVP | Back-end only |  | No telemetry loss during a WMS outage: the PLC/SCADA API resends missed values with their  |
| AV-05 | PRD | NFR | MVP | Interactive | WEB-M8-10 | Metrics, logs and traces for every service; dashboard of connector health, ingestion lag a |
| AV-06 | PRD | NFR | MVP | Interactive | WEB-M8-10 | Alerting to the support team on ingestion lag, failed jobs and certificate expiry |
| AV-07 | PRD | NFR | MVP | Back-end only |  | P0 features for O&M (Operations and Maintenance): live SCADA monitoring, critical burst an |
| AV-08 | PRD | NFR | MVP | Interactive | M2-105 ADD-04 | Retention for telemetry, meter reads, alarms and registry records: 5 years online. Analogu |
| AV-09 | PRD | NFR | MVP | Back-end only |  | Disaster recovery: a warm standby of the platform in AWS ap-south-2 Hyderabad (EKS, Timesc |
| AC-01 | PRD | AC | MVP | Linked (static) | SHR-03 | ULB isolation  |
| AC-02 | PRD | AC | MVP | Linked (static) | WEB-M1-15 | Temporary cross-ULB access expiry  |
| AC-03 | PRD | AC | MVP | Linked (interactive) | WEB-M5-01 | Viewer and NRW  |
| AC-04 | PRD | AC | MVP | Linked (interactive) | WEB-M1-35 | Personal-data masking  |
| AC-05 | PRD | AC | MVP | Back-end only |  | Consumer data freshness  |
| AC-06 | PRD | AC | MVP | Back-end only |  | Duplicate meter packet  |
| AC-07 | PRD | AC | MVP | Linked (interactive) | WEB-M4-13 | Read-only SCADA  |
| AC-08 | PRD | AC | MVP | Linked (interactive) | WEB-M4-06 | File acceptance gate  |
| AC-09 | PRD | AC | MVP | Linked (interactive) | WEB-M4-08 WEB-M4-05 | Model versions  |
| AC-10 | PRD | AC | MVP | Linked (interactive) | WEB-M5-03 | Sub-DMA without inlet meter  |
| AC-11 | PRD | AC | MVP | Removed by client decision (D-60) |  | Consumer login  |
| AC-12 | PRD | AC | MVP | Linked (interactive) | WEB-M1-36 | Soft delete  |
| AC-13 | PRD | AC | MVP | Linked (interactive) | WEB-CA-01 | Configuration without code change  |
| AC-14 | PRD | AC | MVP | Linked (interactive) | WEB-M1-17 | Maker-checker  |
| AC-15 | PRD | AC | MVP | Linked (interactive) | WEB-M5-14 WEB-DTW-14 | Forecast switch-on  |
| AC-16 | PRD | AC | MVP | Back-end only |  | Configured instrument with no data  |
| AC-17 | PRD | AC | MVP | Linked (interactive) | WEB-M4-13 WEB-DTW-13 | No command path in Phase 1  |
| AC-18 | PRD | AC | MVP | Linked (interactive) | WEB-EN-02 | Specific energy  |
| AC-19 | PRD | AC | MVP | Linked (interactive) | WEB-M6-01 | Power factor alert  |
| AC-20 | PRD | AC | MVP | Linked (interactive) | WEB-DTW-08 WEB-M5-08 | Days-to-empty  |
| AC-21 | PRD | AC | MVP | Linked (interactive) | WEB-M7-09 | Field fault creates a work order  |
| AC-22 | PRD | AC | MVP | Linked (static) | WEB-M1-04 | Staff login before an SMS provider  |
| AC-23 | PRD | AC | MVP | Back-end only |  | Ingestion allow-list  |
| AC-24 | PRD | AC | MVP | Back-end only |  | Full data export  |
| AC-25 | PRD | AC | MVP | Back-end only |  | Push for another PLC’s tag Given a valid credential of Bareilly PLC A |
| AC-26 | PRD | AC | MVP | Linked (interactive) | WEB-M1-33 | Super Admin write access after go-live Given a live client-owned project with no active gr |
| AC-27 | PRD | AC | MVP | Linked (interactive) | WEB-M4-06 | GIS layer in UTM Zone 45N Given a GIS layer whose .prj names WGS 84 / UTM Zone 45N |
| AC-28 | PRD | AC | MVP | Linked (interactive) | WEB-M3-14 | Estimated bill Given a consumer with no valid reading in the cycle and monthly consumption |
| AC-29 | PRD | AC | MVP | Linked (interactive) | WEB-M1-26 | Zones-only project Given Super Admin onboarding the Purnia project with 7 zones and no ULB |
| AC-30 | PRD | AC | MVP | Back-end only |  | Source stamping Given a login registered as Town SCADA |
| AC-31 | PRD | AC | MVP | Back-end only |  | Meter batch with missing hours Given a Ripple item with First_Reading_Date_Time 00:00, Las |
| AC-32 | PRD | AC | MVP | Back-end only |  | Received value cannot be edited Given Super Admin on a UMPESL-run project and a stored tot |
| AC-33 | PRD | AC | MVP | Linked (interactive) | M2-046 | PLC login shown once Given Project Admin creating the login JHS-TW3-RTU1 |
| AC-34 | PRD | AC | MVP | Linked (interactive) | WEB-M3-04 | Meter installation row rejected Given an installation sheet row with DevEUI "00956906000aa |
| AC-35 | PRD | AC | MVP | Linked (interactive) | WEB-M6-01 M2-096 | PLC not sending Given PLC JHS-SDMA2A-RTU1 with the default PLC offline time of 5 minutes |
| SRS-M1-001 | SRS | UAM | MVP | Interactive | WEB-M1-05 SHR-02 WEB-M1-28 WEB-M1-07 M2-034 | Scope hierarchy with optional levels |
| SRS-M1-002 | SRS | UAM | MVP | Interactive | WEB-M1-01 WEB-M1-02 WEB-M1-03 WEB-M1-04 WEB-M1-24 WEB-M1-25 SHR-01 WEB-M1-11 WEB-M1-08 WEB-M1-09 WEB-M1-10 | Staff login |
| SRS-M1-003 | SRS | UAM | MVP | Removed by client decision (D-60) |  | Consumer login |
| SRS-M1-004 | SRS | UAM | MVP | Interactive | WEB-M1-12 WEB-M1-17 | Roles |
| SRS-M1-005 | SRS | UAM | MVP | Interactive | WEB-M1-30 WEB-M1-08 WEB-M1-09 WEB-M1-10 WEB-M1-19 | User management |
| SRS-M1-006 | SRS | UAM | MVP | Interactive | WEB-M1-10 WEB-M1-15 | Temporary cross-ULB access |
| SRS-M1-007 | SRS | UAM | MVP | Static | WEB-M1-37 WEB-M1-34 | Consumer master upload |
| SRS-M1-008 | SRS | UAM | MVP | Interactive | WEB-M1-35 | Consumer profile |
| SRS-M1-009 | SRS | UAM | MVP | Interactive | WEB-M1-10 WEB-M1-36 | Soft delete and recovery |
| SRS-M1-010 | SRS | UAM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 WEB-M1-20 WEB-M1-21 ADD-04 WEB-M4-22 | Audit trail |
| SRS-M1-011 | SRS | UAM | MVP | Interactive | WEB-M1-35 | Personal-data masking |
| SRS-M1-012 | SRS | UAM | MVP | Interactive | WEB-M1-16 SHR-08 WEB-M1-17 WEB-M3-05 | Maker-checker |
| SRS-M1-013 | SRS | UAM | MVP | Interactive | WEB-M1-19 | Access review |
| SRS-M1-014 | SRS | UAM | MVP | Interactive | WEB-M1-06 WEB-M1-26 M2-065 M2-066 M2-067 M2-068 M2-069 | Future project setup |
| SRS-M1-015 | SRS | UAM | Phase 2 | Phase 2 placeholder (none) |  | Biometric and corporate SSO |
| SRS-M1-016 | SRS | UAM | MVP | Interactive | WEB-M1-05 WEB-M1-06 WEB-M1-32 WEB-M1-33 | Super Admin write access after go-live (ownership mode) |
| SRS-M1-017 | SRS | UAM | MVP | Interactive | WEB-M1-06 WEB-M1-26 WEB-M1-27 WEB-M1-28 WEB-M1-29 WEB-M1-30 WEB-M1-31 WEB-M1-07 WEB-M1-09 WEB-M1-32 ADD-01 | Project onboarding wizard |
| SRS-M1-018 | SRS | UAM | MVP | Interactive | WEB-M1-05 WEB-M1-27 | Level labels per project |
| SRS-M1-019 | SRS | UAM | MVP | Interactive | WEB-M1-06 WEB-M1-07 WEB-M1-32 WEB-M1-39 ADD-02 | Project and local-body go-live status |
| SRS-TP-003 | SRS | UAM | MVP | Static | WEB-M1-01 WEB-M1-05 SHR-09 WEB-M1-18 | Session and IP access rules |
| SRS-TP-035 | SRS | UAM | MVP | Static | WEB-M1-37 WEB-M1-34 | Configurable consumer fields |
| SRS-M2-001 | SRS | STLM | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-086 M2-105 M2-271 | Town SCADA connector |
| SRS-M2-002 | SRS | STLM | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-070 M2-071 M2-072 M2-073 M2-074 M2-075 M2-269 | Tag registry |
| SRS-M2-003 | SRS | STLM | MVP | Interactive | M2-087 M2-088 M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-270 | Timestamp integrity |
| SRS-M2-004 | SRS | STLM | MVP | Interactive | M2-087 M2-088 M2-100 M2-268 | Buffer and replay |
| SRS-M2-005 | SRS | STLM | MVP | Interactive | M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-105 M2-270 | Live site view |
| SRS-M2-006 | SRS | STLM | MVP | Interactive | M2-092 M2-093 M2-094 M2-095 M2-096 M2-100 M2-268 | Trends |
| SRS-M2-007 | SRS | STLM | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-092 M2-093 M2-094 M2-095 M2-096 M2-102 M2-103 SHR-13 M2-269 | Data quality flags |
| SRS-M2-009 | SRS | STLM | MVP | Interactive | M2-052 M2-053 M2-089 M2-090 M2-091 M2-097 M2-098 M2-099 M2-270 WEB-DTW-12 | WTP, STP and ETP live view (read-only) |
| SRS-M2-010 | SRS | STLM | Phase 2 | Phase 2 placeholder (none) |  | Remote pump and valve control |
| SRS-M2-011 | SRS | STLM | MVP | Interactive | M2-042 M2-043 M2-052 M2-053 M2-054 M2-055 M2-056 M2-057 | Configurable sites, equipment and sensors |
| SRS-M2-012 | SRS | STLM | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-087 M2-088 M2-105 M2-271 | Raw payload log and ingestion report |
| SRS-M2-013 | SRS | STLM | MVP | Interactive | M2-092 M2-093 M2-094 M2-095 M2-096 ADD-07 | Pump electrical monitoring and rolling baselines |
| SRS-M2-014 | SRS | STLM | MVP | Interactive | M2-051 M2-105 | Versioned ingestion API contract |
| SRS-M2-015 | SRS | STLM | MVP | Interactive | M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-105 SHR-13 M2-270 | Configured instrument with no data |
| SRS-M2-016 | SRS | STLM | MVP | Interactive | M2-054 M2-055 M2-056 M2-057 M2-086 M2-089 M2-090 M2-091 M2-092 M2-093 M2-094 M2-095 M2-096 M2-105 M2-270 | PLC registry and PLC health |
| SRS-M2-017 | SRS | STLM | MVP | Interactive | M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-269 | Tag-to-GIS asset mapping |
| SRS-M2-018 | SRS | STLM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-070 M2-071 M2-072 M2-073 M2-074 M2-075 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-092 M2-093 M2-094 M2-095 M2-096 | P&ID builder for PLC/SCADA views |
| SRS-M2-019 | SRS | STLM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-089 M2-090 M2-091 M2-270 | ULB SCADA Viewer (full ULB P&ID view) |
| SRS-M2-020 | SRS | STLM | MVP | Interactive | M2-065 M2-066 M2-067 M2-068 M2-069 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-089 M2-090 M2-091 M2-097 M2-098 M2-099 M2-270 | Sectioned plant SCADA view |
| SRS-M2-021 | SRS | STLM | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-271 | Data-source logins and keys |
| SRS-TP-004 | SRS | STLM | MVP | Interactive | M2-104 WEB-DTW-12 | Source water-quality display and alerts |
| SRS-TP-040 | SRS | STLM | MVP | Interactive | ADD-07 | Pump run status and schedule view |
| SRS-TP-045 | SRS | STLM | MVP | Interactive | M2-051 | API documentation and versioning |
| SRS-TP-048 | SRS | TP | MVP | Back-end only |  | Direct sensor push API |
| SRS-TP-053 | SRS | STLM | MVP | Interactive | M2-051 | Vendor sandbox and simulation file |
| SRS-M3-001 | SRS | AMI | MVP | Static | WEB-M3-06 | Ripple adapter |
| SRS-M3-002 | SRS | AMI | MVP | Static | WEB-M3-06 | Frame decoding |
| SRS-M3-003 | SRS | AMI | MVP | Interactive | WEB-M3-08 | Duplicate and late handling |
| SRS-M3-004 | SRS | AMI | MVP | Static | WEB-M3-10 | Gap fill from meter buffer |
| SRS-M3-005 | SRS | AMI | MVP | Interactive | WEB-M3-07 WEB-M3-02 | Meter events |
| SRS-M3-006 | SRS | AMI | MVP | Interactive | WEB-M3-07 | Meter health |
| SRS-M3-007 | SRS | AMI | MVP | Interactive | WEB-M3-07 WEB-M3-02 | Tamper detection |
| SRS-M3-008 | SRS | AMI | MVP | Static | WEB-M3-06 | Xylem adapter |
| SRS-M3-009 | SRS | AMI | MVP | Static | WEB-M3-06 | Baylan adapter |
| SRS-M3-010 | SRS | AMI | MVP | Interactive | WEB-CA-07 WEB-M3-09 WEB-M3-10 | Estimated consumption |
| SRS-M3-011 | SRS | AMI | MVP | Static | WEB-M3-11 | Consumer daily usage |
| SRS-M3-012 | SRS | AMI | MVP | Static | WEB-M3-11 | High-consumption alert |
| SRS-M3-013 | SRS | AMI | Phase 2 | Phase 2 placeholder (none) |  | Prepaid and remote valve |
| SRS-M3-014 | SRS | AMI | MVP | Interactive | WEB-M3-12 | Tariff configuration |
| SRS-M3-015 | SRS | AMI | MVP | Interactive | WEB-M3-13 WEB-M3-14 WEB-M3-15 | Bill generation |
| SRS-M3-016 | SRS | AMI | MVP | Interactive | WEB-M3-14 | Estimated bill |
| SRS-M3-017 | SRS | AMI | MVP | Interactive | WEB-M3-16 | Manual payment tracking |
| SRS-M3-018 | SRS | AMI | MVP | Static | WEB-M3-17 | Backdated tariff adjustment and re-billing |
| SRS-M3-019 | SRS | AMI | MVP | Static | WEB-M3-18 | Bill notifications |
| SRS-M3-020 | SRS | AMI | MVP | Interactive | WEB-M3-04 | Meter installation mapping |
| SRS-TP-001 | SRS | AMI | MVP | Interactive | WEB-M3-01 | Meter inventory register |
| SRS-TP-002 | SRS | AMI | MVP | Interactive | WEB-M3-04 WEB-M3-05 | Meter reassignment |
| SRS-TP-006 | SRS | AMI | MVP | Interactive | WEB-M3-08 | Reading validation exception queue |
| SRS-TP-021 | SRS | AMI | MVP | Interactive | WEB-M3-07 WEB-M3-02 WEB-DTW-10 | Meter battery depletion prediction |
| SRS-TP-024 | SRS | AMI | MVP | Interactive | WEB-M3-09 | Manual meter reading with photo |
| SRS-TP-036 | SRS | AMI | MVP | Interactive | WEB-M3-01 WEB-M3-02 | Meter status lifecycle |
| SRS-TP-046 | SRS | AMI | MVP | Static | WEB-M3-03 | Bulk meter import |
| SRS-M4-001 | SRS | GIS + HYD | MVP | Interactive | WEB-M4-01 WEB-DTW-02 | Hydraulic model as an overlay on the GIS map |
| SRS-M4-002 | SRS | HYD | MVP | Interactive | WEB-M4-05 WEB-M4-06 WEB-M4-21 | .inp upload and versions |
| SRS-M4-003 | SRS | GIS | MVP | Interactive | WEB-M4-05 WEB-M4-06 | GIS layer upload |
| SRS-M4-004 | SRS | GIS | MVP | Interactive | WEB-M4-05 | Topology kept as delivered |
| SRS-M4-005 | SRS | GIS | MVP | Interactive | WEB-M4-02 WEB-M4-01 WEB-DTW-14 | Configurable legend colours |
| SRS-M4-006 | SRS | GIS | MVP | Interactive | WEB-M4-01 | Basemap |
| SRS-M4-007 | SRS | GIS | MVP | Static | WEB-M4-03 | Attribute table |
| SRS-M4-008 | SRS | GIS | MVP | Interactive | WEB-M4-01 | Map filters |
| SRS-M4-009 | SRS | GIS | MVP | Interactive | WEB-M4-04 | Click-through |
| SRS-M4-010 | SRS | HYD | MVP | Interactive | WEB-M4-07 WEB-M4-21 WEB-DTW-05 | Theoretical vs real-world model validation |
| SRS-M4-011 | SRS | HYD | MVP | Interactive | WEB-M4-14 | Alarm limits from field data |
| SRS-M4-012 | SRS | GIS | Phase 2 | Phase 2 placeholder (none) |  | Network editing in WMS |
| SRS-M4-013 | SRS | DTW | Phase 2 | Phase 2 placeholder | WEB-DTW-13 | Digital Twin: scenario simulation and live calibration |
| SRS-M4-014 | SRS | GIS | MVP | Interactive | WEB-M4-09 | Source-to-end tracing |
| SRS-M4-015 | SRS | HYD | MVP | Interactive | WEB-M4-08 | Model version comparison |
| SRS-M4-016 | SRS | GIS | MVP | Interactive | WEB-M4-01 WEB-DTW-01 WEB-DTW-02 | Unified monitoring |
| SRS-M4-017 | SRS | HYD | MVP | Interactive | WEB-M4-07 | Network connection verification |
| SRS-M4-018 | SRS | GIS | MVP | Interactive | WEB-M4-01 | Flow unit display |
| SRS-M4-019 | SRS | GIS | MVP | Interactive | WEB-M4-04 | Consumer-to-pipe link |
| SRS-M4-020 | SRS | GIS | MVP | Interactive | WEB-M4-04 | Sensor tab |
| SRS-M4-021 | SRS | GIS | MVP | Interactive | WEB-M4-04 | Asset ID protection |
| SRS-M4-022 | SRS | GIS | MVP | Static | WEB-M4-03 | Bulk point updates |
| SRS-M4-023 | SRS | GIS | MVP | Interactive | WEB-M4-17 | GIS and model export |
| SRS-M4-024 | SRS | HYD | MVP | Interactive | WEB-M4-22 | Extended-period simulation |
| SRS-M4-025 | SRS | GIS | MVP | Interactive | WEB-M4-08 | Approved and actual model layers |
| SRS-M4-026 | SRS | HYD | MVP | Interactive | WEB-M4-12 WEB-DTW-01 WEB-DTW-02 WEB-DTW-05 WEB-DTW-11 | Simulated versus live comparison |
| SRS-M4-027 | SRS | HYD | MVP | Interactive | WEB-M4-13 | Basic operating recommendations |
| SRS-M4-028 | SRS | HYD | MVP | Interactive | WEB-M4-23 | Flow control valve position |
| SRS-M4-029 | SRS | GIS | MVP | Interactive | WEB-M4-20 WEB-DTW-03 | 3D / elevation view |
| SRS-M4-030 | SRS | GIS | MVP | Interactive | WEB-M4-05 | New assets from file uploads |
| SRS-M4-031 | SRS | HYD | MVP | Interactive | WEB-M4-14 WEB-M4-21 WEB-DTW-01 WEB-DTW-05 ADD-06 | Pilot model calibration |
| SRS-M4-032 | SRS | GIS | MVP | Interactive | WEB-M4-10 | Valve isolation trace |
| SRS-M4-033 | SRS | GIS | MVP | Interactive | WEB-M4-02 WEB-M4-01 | Diameter styling and pressure filter |
| SRS-M4-034 | SRS | GIS | MVP | Interactive | WEB-M4-02 | Layer dependency rules |
| SRS-M4-035 | SRS | HYD | MVP | Interactive | WEB-M4-14 WEB-M4-12 WEB-DTW-02 WEB-DTW-05 | Pressure sensor layer and model vs live |
| SRS-M4-036 | SRS | GIS | MVP | Interactive | WEB-M4-01 WEB-DTW-02 | Treatment plants on the GIS map |
| SRS-TP-009 | SRS | GIS | MVP | Interactive | WEB-M4-17 | OGC layer publishing |
| SRS-TP-010 | SRS | GIS | MVP | Interactive | WEB-M4-17 | Map and GIS report export to PDF |
| SRS-TP-037 | SRS | GIS | MVP | Interactive | WEB-M4-16 WEB-DTW-02 | Pressure and consumption heatmaps |
| SRS-TP-051 | SRS | GIS | MVP | Static | WEB-M4-18 | GIS visual report |
| SRS-M5-001 | SRS | WBN | MVP | Interactive | WEB-M5-01 WEB-M5-02 WEB-M8-14 ADD-09 | Daily DMA balance |
| SRS-M5-002 | SRS | WBN | MVP | Interactive | WEB-M5-02 | Completeness rule |
| SRS-M5-003 | SRS | WBN | MVP | Interactive | WEB-M5-03 | Sub-DMA balance |
| SRS-M5-004 | SRS | WBN | MVP | Interactive | WEB-M5-04 | Minimum Night Flow (MNF) |
| SRS-M5-005 | SRS | WBN | MVP | Interactive | WEB-M5-02 ADD-09 | IWA component split |
| SRS-M5-006 | SRS | WBN | MVP | Interactive | WEB-CA-07 WEB-M5-02 | Loss cost |
| SRS-M5-007 | SRS | WBN | MVP | Interactive | WEB-M5-01 | Role restriction |
| SRS-M5-008 | SRS | WBN | MVP | Interactive | WEB-CA-07 WEB-M5-01 | Target tracking |
| SRS-M5-009 | SRS | WBN | Phase 2 | Phase 2 placeholder (none) |  | Economic level of leakage and pressure optimisation |
| SRS-M5-010 | SRS | WBN | MVP | Interactive | WEB-M1-14 WEB-CA-05 WEB-DTW-01 WEB-DTW-14 ADD-05 | Data-gated analytics behind feature flags |
| SRS-TP-011 | SRS | WBN | MVP | Interactive | WEB-M5-11 WEB-M8-15 | Periodic water audit report |
| SRS-TP-012 | SRS | DTW | MVP | Interactive | WEB-M5-14 WEB-DTW-01 WEB-DTW-07 | Demand forecast (Prophet + ARIMA) |
| SRS-TP-013 | SRS | WBN | MVP | Interactive | WEB-M5-08 WEB-M4-23 WEB-DTW-08 | Days-to-empty for tanks |
| SRS-TP-014 | SRS | WBN | MVP | Interactive | WEB-M5-07 WEB-DTW-07 | Supply-demand balance view |
| SRS-TP-015 | SRS | WBN | MVP | Interactive | WEB-M5-10 WEB-DTW-09 | Statistical anomaly detection |
| SRS-TP-016 | SRS | WBN | MVP | Interactive | WEB-M5-13 WEB-DTW-02 | Leak likelihood heatmap |
| SRS-TP-017 | SRS | WBN | MVP | Interactive | WEB-M5-05 WEB-M5-06 WEB-DTW-09 | Loss event categorisation |
| SRS-TP-018 | SRS | WBN | MVP | Interactive | WEB-M5-05 WEB-M5-06 WEB-DTW-09 | Volume lost per event |
| SRS-TP-019 | SRS | ALN | MVP | Interactive | WEB-M6-01 WEB-M5-09 | Emergency response view |
| SRS-TP-023 | SRS | DTW | MVP | Interactive | WEB-M5-15 | Time-slider playback |
| SRS-M6-001 | SRS | ALN | MVP | Interactive | WEB-M6-03 WEB-M6-04 | Threshold rules |
| SRS-M6-002 | SRS | ALN | MVP | Interactive | WEB-M6-01 | Priorities |
| SRS-M6-003 | SRS | ALN | MVP | Interactive | WEB-M6-01 WEB-M6-02 | Acknowledge and close |
| SRS-M6-004 | SRS | ALN | MVP | Interactive | WEB-M6-01 | Stale and loss-of-data alarms |
| SRS-M6-005 | SRS | ALN | MVP | Interactive | WEB-M6-04 | Deadband and delay |
| SRS-M6-006 | SRS | ALN | MVP | Interactive | WEB-M6-04 WEB-M6-01 | Tank and pressure alarms |
| SRS-M6-007 | SRS | ALN | MVP | Interactive | WEB-M6-04 WEB-M6-01 WEB-DTW-09 | Burst indication |
| SRS-M6-008 | SRS | ALN | MVP | Interactive | WEB-M6-04 | Meter event alarms |
| SRS-M6-009 | SRS | ALN | MVP | Interactive | WEB-M6-05 SHR-05 WEB-M6-07 | Notifications |
| SRS-M6-010 | SRS | ALN | MVP | Interactive | WEB-M6-05 WEB-M6-01 | Escalation |
| SRS-M6-011 | SRS | ALN | MVP | Interactive | WEB-M5-10 WEB-DTW-09 | AI anomaly detection |
| SRS-TP-022 | SRS | ALN | MVP | Interactive | WEB-M6-06 WEB-DTW-10 | Sensor calibration due alerts |
| SRS-TP-038 | SRS | ALN | MVP | Interactive | WEB-M6-04 WEB-DTW-08 | Days-to-empty alarm |
| SRS-TP-039 | SRS | ALN | MVP | Interactive | WEB-M6-04 | Unexpected valve position alert |
| SRS-M7-001 | SRS | ACW | MVP | Interactive | WEB-M7-01 | Asset registry |
| SRS-M7-002 | SRS | ACW | MVP | Interactive | WEB-M7-02 | Asset-to-tag link |
| SRS-M7-003 | SRS | ACW | MVP | Interactive | WEB-M7-03 WEB-M7-04 | Consumer complaint |
| SRS-M7-004 | SRS | ACW | MVP | Interactive | WEB-M7-03 WEB-M7-05 | Staff complaint entry |
| SRS-M7-005 | SRS | ACW | MVP | Interactive | WEB-M7-10 WEB-M7-11 | Work order creation |
| SRS-M7-006 | SRS | ACW | MVP | Interactive | WEB-M7-11 WEB-M7-12 | Field execution |
| SRS-M7-007 | SRS | ACW | MVP | Static | SHR-13 | Offline capture |
| SRS-M7-008 | SRS | ACW | MVP | Interactive | WEB-M7-08 WEB-M7-03 WEB-M7-04 WEB-M8-16 | Service levels |
| SRS-M7-009 | SRS | ACW | MVP | Interactive | WEB-M7-13 | Preventive maintenance |
| SRS-M7-010 | SRS | ACW | MVP | Interactive | WEB-M7-14 | Inventory and spares |
| SRS-M7-011 | SRS | ACW | Phase 2 | Phase 2 placeholder (none) |  | PM tool link |
| SRS-TP-008 | SRS | ACW | MVP | Interactive | WEB-M7-02 | Asset condition scoring |
| SRS-TP-025 | SRS | ACW | MVP | Interactive | WEB-M7-09 | Field fault reporting |
| SRS-TP-026 | SRS | TP | MVP | Removed by client decision (D-60) |  | Sensor status list on mobile |
| SRS-TP-027 | SRS | ACW | MVP | Interactive | WEB-M7-06 | Consumer service requests |
| SRS-TP-028 | SRS | ACW | MVP | Interactive | WEB-M7-07 | Planned outage notifications |
| SRS-TP-041 | SRS | ACW | MVP | Interactive | WEB-M7-14 | Spare low-stock alert |
| SRS-TP-042 | SRS | ACW | MVP | Interactive | WEB-M7-02 WEB-DTW-02 | Asset maintenance history |
| SRS-TP-054 | SRS | ACW | MVP | Interactive | WEB-M7-15 WEB-DTW-10 | Predictive maintenance alerts |
| SRS-M8-001 | SRS | DAP | MVP | Interactive | WEB-M8-09 | Executive dashboard |
| SRS-M8-002 | SRS | DAP | MVP | Interactive | WEB-M8-01 | ULB dashboard |
| SRS-M8-003 | SRS | DAP | Phase 2 | Phase 2 placeholder (none) |  | Control room view |
| SRS-M8-004 | SRS | DAP | MVP | Interactive | M2-102 M2-103 | Data-quality board |
| SRS-M8-005 | SRS | DAP | MVP | Interactive | WEB-M8-03 WEB-M8-04 WEB-M8-13 WEB-M8-14 WEB-M8-16 WEB-M8-17 WEB-M8-18 | UPJN reports |
| SRS-M8-007 | SRS | DAP | MVP | Interactive | WEB-M8-05 SHR-06 | Exports |
| SRS-M8-008 | SRS | DAP | MVP | Removed by client decision (D-60) |  | Staff mobile app |
| SRS-M8-009 | SRS | DAP | MVP | Removed by client decision (D-60) |  | Consumer app |
| SRS-M8-010 | SRS | DAP | MVP | Interactive | WEB-M8-11 | Scheduled report email |
| SRS-M8-011 | SRS | DAP | Phase 2 | Phase 2 placeholder (none) |  | AI executive summary |
| SRS-M8-012 | SRS | DAP | Phase 2 | Phase 2 placeholder (none) |  | Staff console in Hindi |
| SRS-M8-013 | SRS | DAP | MVP | Interactive | WEB-M8-12 | Billing dashboard |
| SRS-M8-014 | SRS | DAP | MVP | Removed by client decision (D-60) |  | Consumer bill view and billing history |
| SRS-TP-005 | SRS | TP | MVP | Removed by client decision (D-60) |  | Consumer benchmarking |
| SRS-TP-007 | SRS | DAP | MVP | Interactive | WEB-M8-08 | Open APIs |
| SRS-TP-029 | SRS | TP | MVP | Removed by client decision (D-60) |  | Citizen portal |
| SRS-TP-030 | SRS | TP | MVP | Removed by client decision (D-60) |  | Outage board and announcements |
| SRS-TP-031 | SRS | TP | MVP | Removed by client decision (D-60) |  | Public water-quality dashboard |
| SRS-TP-034 | SRS | DAP | MVP | Interactive | WEB-M8-17 WEB-M8-06 WEB-DTW-12 | Water-quality compliance dashboard |
| SRS-TP-044 | SRS | TP | MVP | Removed by client decision (D-60) |  | Consumer CSV download |
| SRS-TP-047 | SRS | DAP | MVP | Interactive | WEB-M8-05 | Full data export per ULB |
| SRS-TP-049 | SRS | DAP | MVP | Interactive | WEB-M8-01 WEB-DTW-01 | Uptime and supply tiles |
| SRS-TP-050 | SRS | DAP | MVP | Interactive | WEB-M8-04 SHR-06 | PDF export |
| SRS-TP-052 | SRS | SHR | MVP | Static | SHR-07 | Dashboard share link |
| SRS-CA-001 | SRS | CFG | MVP | Interactive | SHR-02 WEB-CA-02 | UI text and labels |
| SRS-CA-002 | SRS | CFG | MVP | Interactive | WEB-CA-03 WEB-M3-18 | Notification templates |
| SRS-CA-003 | SRS | CFG | MVP | Interactive | WEB-CA-04 | Lookup lists |
| SRS-CA-004 | SRS | CFG | MVP | Static | WEB-M1-05 SHR-02 SHR-03 | Cascading scope drop-downs |
| SRS-CA-005 | SRS | CFG | MVP | Interactive | WEB-M1-01 WEB-M1-02 SHR-01 WEB-M1-05 SHR-09 WEB-M1-10 WEB-M1-18 | Login and session policy |
| SRS-CA-006 | SRS | CFG | MVP | Interactive | WEB-M1-12 WEB-M1-13 WEB-M1-17 | Role-permission matrix editor |
| SRS-CA-007 | SRS | CFG | MVP | Interactive | WEB-M1-14 WEB-CA-05 WEB-DTW-14 | Feature flags with data readiness |
| SRS-CA-008 | SRS | CFG | MVP | Interactive | WEB-CA-06 WEB-M6-03 | Rules engines |
| SRS-CA-009 | SRS | CFG | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 M2-271 | PLC/SCADA source configuration |
| SRS-CA-010 | SRS | CFG | MVP | Interactive | M2-044 M2-045 M2-046 M2-047 M2-048 M2-049 M2-050 WEB-M3-06 M2-271 | Meter vendor adapter |
| SRS-CA-011 | SRS | CFG | MVP | Interactive | WEB-M1-12 WEB-M1-16 WEB-CA-08 SHR-08 WEB-M1-17 | Configuration audit, maker-checker and export |
| SRS-CA-012 | SRS | CFG | MVP | Interactive | M2-052 M2-053 | Guided site configuration wizard |
| SRS-CA-013 | SRS | CFG | MVP | Interactive | M2-054 M2-055 M2-056 M2-057 | Tank geometry and level–volume form |
| SRS-CA-014 | SRS | CFG | MVP | Interactive | WEB-CA-07 WEB-M4-02 | Thresholds, units and rates settings |
| SRS-CA-015 | SRS | CFG | MVP | Interactive | WEB-M1-06 WEB-M1-26 WEB-M1-29 ADD-01 | Logo per level |
| SRS-CA-016 | SRS | CFG | MVP | Interactive | M2-042 M2-043 M2-058 M2-059 M2-060 M2-061 M2-062 M2-063 M2-064 M2-076 M2-077 M2-078 M2-079 M2-080 M2-081 M2-082 M2-083 M2-084 M2-085 M2-269 ADD-05 | Instrument and equipment types |
| SRS-CA-017 | SRS | CFG | MVP | Interactive | WEB-M4-11 ADD-06 | Hydraulic model configuration |
| SRS-EN-001 | SRS | ENA | MVP | Linked (interactive) | WEB-EN-05 ADD-05 | Electrical telemetry and calculated kWh |
| SRS-EN-002 | SRS | ENA | MVP | Interactive | WEB-EN-02 | Specific energy |
| SRS-EN-003 | SRS | ENA | MVP | Interactive | WEB-EN-03 ADD-05 | Wire-to-water efficiency and operating point |
| SRS-EN-004 | SRS | ENA | MVP | Interactive | WEB-EN-03 | Efficiency degradation and operating band |
| SRS-EN-005 | SRS | ENA | MVP | Interactive | WEB-EN-02 | Power factor and unbalance |
| SRS-EN-006 | SRS | ENA | MVP | Interactive | WEB-EN-02 | Energy cost per kL |
| SRS-EN-007 | SRS | ENA | MVP | Interactive | WEB-EN-04 | Energy loss against design and trend charts |
| SRS-EN-008 | SRS | ENA | MVP | Interactive | WEB-M8-19 | Energy audit report |
| SRS-EN-009 | SRS | ENA | MVP | Interactive | WEB-EN-05 WEB-DTW-11 ADD-05 | Performance comparison graphs for energy equipment |
| SRS-TP-020 | SRS | ENA | MVP | Interactive | WEB-EN-02 WEB-DTW-11 | Pump efficiency and energy dashboard |
| SRS-TP-032 | SRS | SHR | MVP | Static | SHR-04 | Global search |
| SRS-TP-033 | SRS | SHR | MVP | Static | SHR-15 | WCAG 2.1 AA accessibility |
| SRS-TP-043 | SRS | SHR | MVP | Static | SHR-15 | Responsive tablet layout |
| SRS-TP-055 | SRS | UAM | MVP | Static | WEB-M1-39 | Expansion ULB onboarding |
