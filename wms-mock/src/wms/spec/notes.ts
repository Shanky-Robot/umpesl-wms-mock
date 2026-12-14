// Source disagreements per screen (BA prompt v1.0 §1: list every disagreement in the Notes panel of the screen it affects).
// Order of precedence: PRD v2.4.1 → SRS v1.3 → DB Baseline 1.3 → v1.2 screens → current mock. "Decision" = a recorded client decision.
export interface Note { kind: 'disagreement' | 'decision' | 'proposed' | 'assumption'; text: string; sources: string }
const N = (kind: Note['kind'], text: string, sources: string): Note => ({ kind, text, sources })

const PID = N('decision', 'The BA prompt (from the M2 hand-off assumption) says the Project Admin has no P&ID builder rights. Shanky decided on 12-12-2026 that the Project Admin can publish diagrams (OP-17). The mock follows the decision; the prompt and the M2 hand-off need updating.', 'BA prompt §3.3 · M2 hand-off v1.0 · client decision 12-12-2026')
const SA_SCOPE = N('disagreement', 'PRD 4.2 persona P1 gives Super Admin the scope "Whole project, all ULBs". M1-17 (only SA starts projects) and the Project switcher make Super Admin platform-wide. The mock shows "All projects (platform)"; PRD 4.2 needs the change.', 'PRD v2.4.1 4.2 vs M1-17 · BA prompt §3.2')
const SWITCHER = N('disagreement', 'The Project switcher is not named in PRD v2.4.1 or in wireframe W-01 (console shell). It follows from M1-14, M1-16, M1-17 and the persona scopes. Suggest adding it to W-01.', 'PRD v2.4.1 W-01, M1-14/16/17')
const LABELS = N('disagreement', 'The v1.2 screens mix "Zone / ULB / DMA" and "Circle / ULB / DMA" in the top bar. PRD M1-18 says one label set per project everywhere; the mock uses the project labels (UMP: Circle / ULB / DMA / Sub-DMA; Purnia: Zone only).', 'v1.2 screens vs PRD M1-01, M1-18')
const DASH = N('proposed', 'Dashboard customisation (edit mode, card catalogue, custom data card, saved layouts) is not in PRD v2.4.1 or SRS v1.3, and DB Baseline 1.3 has no dashboard-layout table. Built under the Proposed badge; needs a change request.', 'BA prompt §5 · PRD M8-01, M8-02, TP-49, TP-52')
const IDS = N('disagreement', 'The BA prompt uses requirement IDs for dashboards (M8-01 Executive, M8-02 ULB dashboard). The v1.2 screen IDs are WEB-M8-09 (Executive) and WEB-M8-01 (ULB dashboard). The mock keeps the v1.2 screen IDs.', 'BA prompt §5 vs v1.2 screens')
const DWG = N('proposed', 'DWG import is not in PRD v2.4.1 or SRS v1.3. Kept behind the Proposed badge, labelled "proposed for Phase 1 Expansion".', 'BA prompt §6.5')
const PURNIA = N('assumption', 'The second project "Purnia" is demo data only (zones-only example of M1-01). Its names are illustrative.', 'PRD M1-01 · BA prompt §3.1')
const GRANT = N('disagreement', 'BA prompt Demo controls offers "PA grants SA 24 h access"; PRD M1-16 allows 2 h, 24 h, until a chosen end time or until revoked, with a mandatory reason. The screen offers all four; the demo shortcut uses 24 h.', 'BA prompt §8 vs PRD M1-16')
const OWN = N('disagreement', 'The seeded request APR-UMP-0228 changes UMP from Client-owned to UMPESL-run, but the project is UMPESL-run in the project list (v1.2 data). Kept as a historic example; changes of mode after go-live now go to the Project Admin for approval (M1-16).', 'v1.2 screens vs PRD M1-16')
const PH_M510 = N('disagreement', 'v1.2 marks the screen MVP; its ML tab carries M6-11, which is P1 (Expansion) in the PRD Section 8 Phase column. The ML tab shows the EXP badge.', 'PRD v2.4.1 Section 8 vs v1.2')
const PH_M702 = N('disagreement', 'v1.2 marks asset detail MVP (M7-02); condition scoring TP-08 and maintenance history TP-42 are P1 (Expansion) in the PRD. Those panels carry the EXP badge.', 'PRD v2.4.1 Section 8 vs v1.2')
const PH_PTL09 = N('disagreement', 'v1.2 marks portal billing history EXP but lists only M8-14 (P1). PRD 5.2 note: app billing history MVP; portal history and bill PDF EXP. The mock follows 5.2 (EXP).', 'PRD v2.4.1 5.2 vs Section 8')
const PH_PTL11 = N('disagreement', 'v1.2 marks the accessibility statement EXP but its only requirement TP-33 is P1 (MVP). It sits in the portal, which is EXP, so the screen stays EXP.', 'PRD v2.4.1 Section 8 vs v1.2')
const M2HO = N('assumption', 'Follows the M2 SCADA design hand-off v1.1 (6 Dec 2026): screen IDs S2-01..S2-19, access by screen, and these open-question assumptions: OQ2-05 Field Engineer may view plant pages in scope; OQ2-09 the 150-value page limit counts bound tags; OQ2-13 data age in seconds under 1 minute, minutes under 1 hour, then IST date and time (React live values); OQ2-15 only Super Admin adds instrument types and others see "Ask a Super Admin to add a type"; OQ2-16 "My components" carry no tags. Not yet in the mock: OQ2-06 pump state chips, OQ2-07 FCV "no feedback" chip, OQ2-08 EOV MOVING/FAULT states (the clickable hand-off prototype shows them).', 'M2 SCADA design hand-off v1.1 §D, §E, §I')
const M2PA = N('decision', 'Hand-off v1.1 OQ2-04 leaves Project Admin builder rights open and its access grid shows PA as view-only on instrument types and diagrams. Shanky decided on 12-12-2026 that the Project Admin has full access in their own project, including building and publishing diagrams; the mock follows that decision.', 'Hand-off v1.1 OQ2-04 · Shanky 12-12-2026')
const M2ACC = N('disagreement', 'Hand-off v1.1 (from SRS-M2-007/012/020) gives no data-quality, ingestion-log or trend access to some roles that v1.2 showed them (Control Room: data quality and ingestion log; Field Engineer and Viewer: trends; Support: data quality, sites, tags). The mock follows the hand-off; the operator app keeps its own tag trend (APP-OP-07).', 'Hand-off v1.1 access by screen · v1.2 roles')
const RATE = N('assumption', 'Rate limit: 3 pushes per second per login; a 4th push in the same second returns HTTP 429 (M2-01, M2-21). The test push shows it.', 'PRD M2-01, M2-21 · BA prompt §7.10')
const RET = N('assumption', 'Retention follows AV-08: raw push log 7 days in the database then 5 years in object storage (S3, India); telemetry, meter reads, alarms and registry 5 years online; audit 5 years (M1-10).', 'PRD AV-08, M1-10, SEC-12')
const KYC = N('decision', 'Consumer KYC: OTP sign-in only in Phase 1; no document upload (Phase 2).', 'PRD 5.2 note, 5.3 #22, #38')
const AADHAAR = N('assumption', 'Aadhaar is never shown or stored in full: only the last 4 digits (M3-20, W-55).', 'PRD M3-20, W-55')

// UI review decisions, BA decision 13-12-2026 (docs/ui-review/UI_REVIEW.md; DECISIONS D-38 … D-48).
const UR = 'BA decision 13-12-2026 · UI review'
const R_NAMES = N('decision', 'Menu and titles renamed (UI review N1–N9): Water quality map, Demand forecast, Pressure profile, Network overview (group Water network), sentence case in Settings, Work order types, "Billing – bills". The v1.2 screen titles differ; the other v1.2 titles stay until Q9 is decided.', UR + ' N1–N9 · D-38')
const R_TABS = N('decision', 'The Digital Twin tab bar (DtwNav) is removed; the sidebar is the only twin menu and the DTW chip stays in the page header.', UR + ' N8 · D-39')
const R_MAINT = N('decision', 'Maintenance signals now holds predictive maintenance (TP-54, EXP), meter battery (TP-21) and sensor calibration due (TP-22). The leak ranking moved out: leak likelihood (TP-16) stays a layer on Network state and the Leak-likelihood heatmap.', UR + ' Q3 · D-40')
const R_MASTER = N('decision', 'Tag and pump IDs come from one master register (mock/master.ts). A tag sheet approved through maker-checker re-maps IDs on every page; old IDs stay as aliases. Received values are never edited (SEC-19).', UR + ' Q7 · D-41, D-44')
const R_FIT = N('decision', 'DMA-03 inlet flow is FIT 332 (was FIT 330 in the twin; the link stays FCV&FM-03, FCV 330 stays the valve). PIT 336 and PIT 339 are added to the SCADA DMA-03 site; twin and SCADA show one series for them.', UR + ' Q7 · D-42')
const R_PMP = N('decision', 'Pumps show the master pump ID first ("PMP-14 · Pump 001 · TW-3 Lahargird"). PMP-01…13 are the datasheet rows; the other pumps take the next free number. AST-PMP-… stays the asset record ID, EQ-… is an alias. Jhansi pumps keep "Datasheet awaited".', UR + ' Q8 · D-43')
const R_NET = N('decision', 'Network overview is re-seeded from the mock organisation (circles, ULBs, DMA-01…15 with names, sub-DMAs) so its counts match the Consumers, Meters and dashboard pages. Level names follow the project (Purnia: zones only).', UR + ' Q6 · D-45')
const R_DASH = N('decision', 'With a DMA or Sub-DMA in the scope bar, cards that can split by DMA follow it and the rest say "ULB-level figure". Each DMA has its own inflow curve (UI-30). Custom cards use the scope bar DMA.', UR + ' Q4 · D-46')
const R_EXEC = N('decision', 'The executive dashboard stays at project and ULB level; with a DMA in the scope bar its subtitle says so.', UR + ' Q4 · D-46')
const R_WO = N('decision', 'Work orders carry the DMA and Sub-DMA from DB Baseline 1.3 work_order.scope_path, filled from the source complaint, fault, loss event or asset. The list and its counts follow the scope bar.', UR + ' Q5 · D-47 · DB Baseline 1.3 work_order')
const R_TWIN = N('decision', 'With a DMA in the scope bar the twin tables filter to it and the map outlines it. DMAs outside the delivered model (DMA-01…15) show a note; another ULB keeps the pilot banner.', UR + ' §5 · D-46')

// v1.3 (BA prompt v1.3, DECISIONS D-49 … D-58)
const V13_IWA: Note = { kind: 'decision', text: 'IWA water balance per DMA and day. Boxes always add up (SIV = authorised + losses; NRW = SIV − billed). Apparent losses are 2 % of metered consumption (assumed); real losses are the remainder. Hatched boxes are not split in Phase 1. ILI is shown as Not valid below 3,000 connections. Viewers get 403.', sources: 'BA v1.3 §3 · IWA 2000 · D-54' }
const V13_AUDIT: Note = { kind: 'decision', text: 'Every change is logged with who, role, scope, before / after, maker and checker, and sealed in a SHA-256 hash chain. Personal data is masked without the grant. UA sees own ULB; Viewer, field and consumer roles get 403. Exports are logged.', sources: 'BA v1.3 §4 · SEC-19 · D-55' }
const V13_DRAW: Note = { kind: 'decision', text: 'Published site P&IDs with live values, drawn in the builder or imported from DWG. Imported tags of ULBs without a live feed show simulated values on the mock clock. WTP drawings were removed (client decision 14-12-2026).', sources: 'D-59 · M2-018 · SEC-01' }
const V13_DWG: Note = { kind: 'proposed', text: 'DWG to SCADA P&ID import: Proposed for Phase 1 Expansion (UMPESL design note 07-12-2026), not in PRD v2.4.1 / SRS v1.3; needs a change request. Reader LibreDWG (GPL-3.0), licence to be cleared (OQ-D4). The tag list wins for names, the drawing for position (OQ-D2).', sources: 'D-59 · OQ-D1 … OQ-D6' }
const V13_BUILD: Note = { kind: 'disagreement', text: 'PRD §5 lets Project Admin edit SCADA layouts; OP-17 limits editing to Design Engineers with PA / SA publishing. The mock follows OP-17 (OP-71). Publishing by a DE goes through maker-checker. DWG reading is Proposed (V13-Q8).', sources: 'BA v1.3 §5 · OP-17 · OP-71 · D-57' }
const V13_GIS: Note = { kind: 'assumption', text: 'Network rebuilt from the WMS GIS delivery and the approved with-10 % models. Pipe cover depth is not in the data: 1.0 m is assumed (V13-Q9). Consumer points keep ID, DMA, sub-DMA, base flow and linked pipe only.', sources: 'BA v1.3 §6 · D-56' }
// BA prompt v1.4, 14-12-2026 (Hydraulic model workspace) – DECISIONS D-63…D-74
const V14_SRC = 'BA prompt v1.4, 14-12-2026'
const V14_ENGINE = N('decision', 'D-63: simulations run EPANET 2.2 in a Web Worker in the browser (epanet-js with its 2.2 engine pinned; its default is 2.3.5, which the v1.3 GIS results had used). The start clock is written into [TIMES] because 2.2 refuses to set it through the toolkit (V14-Q6).', V14_SRC + ' §5.1 · V14-Q6')
const V14_QA = N('assumption', 'D-64: the independent check uses EPyT, which can only load EPANET 2.3.5. It agrees with epanet-js on the same engine (0.0006 m head); 2.2 and 2.3 differ by up to 0.14 m in pressure because 2.3 divides SI pressure by the specific gravity. See docs/v14/MODEL_QA.md.', V14_SRC + ' §2.5')
const V14_STREETS = N('decision', 'D-65: the street map is an offline OpenStreetMap extract (ODbL) built at build time; labels are drawn in the browser, with no font server. The Hindi label toggle is greyed (the extract has no Hindi names). Online tiles are Proposed and off (V14-Q5).', V14_SRC + ' §3 · V14-Q5')
const V14_MENU = N('decision', 'D-66: Network › Hydraulic model is one workspace with six tabs (Model map, Elements, Simulations, Versions, Calibration, Recommendations). The old screen IDs still open as deep links, and WEB-M4-21 became the per-ULB header strip.', V14_SRC + ' §1.2')
const V14_SEED = N('decision', 'D-67: the approved versions are the delivered files: Jhansi v3 = Jhansi_SourceToEnd.inp, Bareilly v1, and for Lakhimpur, Farrukhabad and Etawah v1 = without 10 % (archived) and v2 = with 10 % (approved). Demo data seed s14a.', V14_SRC + ' §6')
const V14_RUNS = N('decision', 'D-68: every run is solved in the browser and its results are kept in the browser (IndexedDB). Seeded runs are re-solved from their stored set-up the first time they are opened. Base results come from scripts/v14/run-base.mjs.', V14_SRC + ' §5')
const V14_SUMMARY = N('assumption', 'D-69: the run summary leaves out the end nodes of pumps and valves (suction sides) from the service-pressure figures. 21 m terminal pressure and 2 m/s are assumed (V14-Q2).', V14_SRC + ' §5.3 · V14-Q2')
const V14_ETW = N('disagreement', 'D-70: the prompt says the two Etawah files are identical. Etawah_ULB_with10%.inp and Etawah_ULB_without10%.inp differ (336 pipe lengths, +10.0 % total length). The identical pair is Etawah_ULB_10.inp and Etawah_ULB_without10%.inp (same SHA-1).', V14_SRC + ' §6.4')
const V14_UPLOAD = N('decision', 'D-71: a new .inp is checked in the browser (parse errors with line numbers, connectivity, trial steady-state run, GIS match, CRS) and then submitted through maker-checker (202). On approval it becomes the approved version and the previous one is archived.', V14_SRC + ' §6.1–6.3 · V14-Q1')
const V14_DL = N('decision', 'D-72: .inp, CSV, Excel, report and PDF downloads are for Design Engineer, Project Admin and Super Admin, and each one is audited (V14-Q4).', V14_SRC + ' · V14-Q4')
const V14_LIVE = N('assumption', 'D-73: Live values next to model results exist for Jhansi only (sensors mapped in the twin). They are taken at the run\'s clock time when it falls inside the demo data (08–10-12-2026 IST), otherwise the latest reading, and always show their IST time.', V14_SRC + ' §7 · V14-Q3')
const V14_ADVICE = N('decision', 'D-74: recommendations are rules on a model run, recorded as accepted or dismissed (audited) with no apply. Calibration runs on request and goes through maker-checker; continuous live calibration, fire flow and pump optimisation are Not in Phase 1.', V14_SRC + ' §1.1 · SEC-01')
const V14_ALL = [V14_ENGINE, V14_MENU]
export const NOTES: Record<string, Note[]> = {
  'ADD-09': [V13_IWA], 'ADD-11': [V13_DRAW], 'M2-070': [V13_DWG], 'M2-076': [V13_BUILD], 'WEB-M4-01': [V13_GIS], 'WEB-M4-05': [V13_GIS],
  'WEB-M1-05': [SWITCHER, SA_SCOPE, LABELS], 'SHR-02': [SWITCHER, LABELS], 'SHR-03': [LABELS], 'WEB-M1-01': [SA_SCOPE], 'SHR-01': [SA_SCOPE],
  'WEB-M1-06': [SA_SCOPE, PURNIA, SWITCHER], 'WEB-M1-07': [LABELS, PURNIA], 'WEB-M1-33': [GRANT, OWN], 'WEB-M1-26': [PURNIA], 'WEB-M1-17': [OWN],
  'WEB-M8-01': [DASH, IDS, R_DASH], 'WEB-M8-09': [DASH, IDS, R_EXEC, R_PMP], 'APP-OP-01': [DASH], 'SHR-07': [DASH],
  'WEB-M5-10': [PH_M510], 'WEB-M7-02': [PH_M702, R_PMP], 'PTL-09': [PH_PTL09], 'PTL-11': [PH_PTL11],
  'M2-044': [RATE], 'M2-045': [RATE], 'M2-046': [RATE], 'M2-047': [RATE], 'M2-048': [RATE],
  'APP-CN-02': [KYC], 'APP-CN-01': [KYC], 'APP-CN-17': [KYC], 'WEB-M1-34': [KYC], 'WEB-M3-04': [AADHAAR], 'WEB-M1-20': [RET, V13_AUDIT], 'ADD-04': [RET], 'ADD-01': [], 'ADD-02': [],
  ...Object.fromEntries(['M2-065', 'M2-066', 'M2-067', 'M2-068', 'M2-069', 'M2-076', 'M2-077', 'M2-078', 'M2-079', 'M2-080', 'M2-081', 'M2-082', 'M2-083', 'M2-084', 'M2-085'].map(id => [id, [PID]])),
  'WEB-DTW-10': [R_MAINT, R_TABS, R_TWIN], 'WEB-DTW-03': [R_NAMES, R_TABS], 'WEB-DTW-12': [R_NAMES, R_TABS], 'WEB-DTW-02': [R_FIT, R_MAINT, R_TWIN, R_TABS], 'WEB-DTW-05': [R_FIT, R_TWIN, R_TABS],
  'WEB-DTW-01': [R_TABS], 'WEB-DTW-07': [R_FIT, R_TWIN, R_TABS], 'WEB-DTW-08': [R_TABS], 'WEB-DTW-09': [R_TWIN, R_TABS], 'WEB-DTW-11': [R_PMP, R_TABS], 'WEB-DTW-13': [R_TABS], 'WEB-DTW-14': [R_TABS],
  'M2-034': [R_NET, R_NAMES], 'M2-058': [R_MASTER, R_FIT], 'M2-061': [R_MASTER, R_FIT, R_PMP], 'M2-094': [R_PMP], 'WEB-M7-01': [R_PMP], 'WEB-M3-14': [R_NAMES],
  'WEB-EN-02': [R_PMP], 'ADD-05': [R_PMP], 'WEB-M7-10': [R_WO, R_PMP], 'WEB-M7-11': [R_WO, R_PMP], 'WEB-M6-06': [R_MASTER, R_FIT],
  ...Object.fromEntries(['M2-070', 'M2-071', 'M2-072', 'M2-073', 'M2-074', 'M2-075'].map(id => [id, [DWG]])),
}
/** Every distinct note, for the end-of-build list. */

/** M2 SCADA design hand-off v1.1 screen for each mock screen, with the hand-off's access row (E edit · V view · O own scope · T under ticket). */
const S2: [string, string, string, string[]][] = [
  ['S2-01', 'Data sources: PLC and SCADA logins, meter keys', 'SA E · PA E · DE V · UA V · SUP T', ['M2-044', 'M2-045', 'M2-046', 'M2-047', 'M2-048', 'M2-049', 'M2-050', 'M2-271']],
  ['S2-02', 'Instrument and equipment types (image library)', 'SA E · PA V (mock: E, decision) · DE V', ['M2-042', 'M2-043']],
  ['S2-03', 'Sites and PLC panels', 'SA E · PA E · MG V · DE E · UA O · CR V', ['M2-052', 'M2-053', 'M2-054', 'M2-055', 'M2-056', 'M2-057']],
  ['S2-04', 'Tag sheet upload', 'SA E · PA E · DE E', ['M2-061', 'M2-062']],
  ['S2-05', 'Tag registry and correction queue', 'SA E · PA E · DE E · UA O · CR V', ['M2-058', 'M2-059', 'M2-060', 'M2-063', 'M2-269']],
  ['S2-06', 'Tag-to-GIS mapping', 'SA E · PA V · DE E · UA O', ['M2-064']],
  ['S2-07', 'Diagram library', 'SA E · PA V (mock: E, decision) · MG V · DE E · UA O · CR V · FE O · VW O', ['M2-065', 'M2-066', 'M2-067', 'M2-068', 'M2-069']],
  ['S2-08', 'P&ID builder', 'SA E · DE E (mock: PA E, decision)', ['M2-076', 'M2-077', 'M2-078', 'M2-079', 'M2-080', 'M2-081', 'M2-082', 'M2-083', 'M2-084', 'M2-085']],
  ['S2-09', 'Live site view', 'SA PA MG DE CR V · UA FE VW O', ['M2-092', 'M2-095', 'M2-096']],
  ['S2-10', 'Element card', 'SA PA MG DE CR V · UA FE VW O', ['M2-093']],
  ['S2-11', 'ULB SCADA Viewer', 'SA PA MG DE CR V · UA FE VW O', ['M2-089', 'M2-090', 'M2-091', 'M2-270']],
  ['S2-12', 'Plant overview', 'SA PA MG DE CR V · UA FE VW O (FE per OQ2-05)', ['M2-097']],
  ['S2-13', 'Plant area page', 'SA PA MG DE CR V · UA FE VW O (FE per OQ2-05)', ['M2-098', 'M2-099']],
  ['S2-14', 'Pump card', 'SA PA MG DE CR V · UA FE VW O · baseline SA, DE', ['M2-094']],
  ['S2-15', 'Trends', 'SA PA MG DE CR V · UA O', ['M2-100', 'M2-101', 'M2-268']],
  ['S2-16', 'Connector and PLC health', 'SA E · PA V · MG V · DE E · UA O · CR V · SUP T', ['M2-086']],
  ['S2-17', 'Ingestion log and push detail', 'SA PA DE V · SUP T', ['M2-087', 'M2-088', 'M2-105']],
  ['S2-18', 'Data-quality board and override', 'SA PA MG V · DE E · UA O', ['M2-102', 'M2-103']],
  ['S2-19', 'API documentation', 'SA PA DE V · SUP T', ['M2-051']],
]
export const HANDOFF: Record<string, { id: string; title: string; access: string }> = Object.fromEntries(S2.flatMap(([id, title, access, ids]) => ids.map(x => [x, { id, title, access }])))
for (const [sid, list] of Object.entries({
  'WEB-M4-21': [...V14_ALL, V14_STREETS, V14_SEED, V14_LIVE, V14_DL], 'WEB-M4-23': [V14_MENU, V14_DL], 'WEB-M4-22': [V14_ENGINE, V14_RUNS, V14_SUMMARY, V14_DL],
  'WEB-M4-11': [V14_ENGINE, V14_RUNS, V14_LIVE], 'WEB-M4-08': [V14_ETW, V14_UPLOAD, V14_SEED], 'WEB-M4-07': [V14_QA, V14_ENGINE], 'WEB-M4-13': [V14_ADVICE, V14_SUMMARY],
  'WEB-M4-14': [V14_ADVICE, V14_LIVE], 'WEB-M4-12': [V14_ENGINE, V14_STREETS], 'WEB-M4-01': [V14_STREETS],
} as Record<string, Note[]>)) NOTES[sid] = [...(NOTES[sid] || []), ...list.filter(n => !(NOTES[sid] || []).includes(n))]
for (const sid of Object.keys(HANDOFF)) {
  const extra = [M2HO, ...(['S2-02', 'S2-07', 'S2-08'].includes(HANDOFF[sid].id) ? [M2PA] : []), ...(['S2-15', 'S2-17', 'S2-18'].includes(HANDOFF[sid].id) ? [M2ACC] : [])]
  NOTES[sid] = [...(NOTES[sid] || []), ...extra.filter(n => !(NOTES[sid] || []).includes(n))]
}
export const ALL_NOTES: Note[] = [...new Set(Object.values(NOTES).flat())]
