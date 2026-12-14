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

// ---- BA build prompt v1.1 (14-12-2026) ----
const K_PA = N('decision', 'BA build prompt v1.1 §3.3 repeats that the Project Admin has no P&ID builder rights. Shanky\'s 12-12-2026 decision stands: the Project Admin builds and publishes diagrams in their own project (OP-71).', 'BA prompt v1.1 §3.3 · Shanky 12-12-2026')
const K_SUB = N('decision', 'Where BA build prompt v1.1 describes the scope levels without a separate Sub-DMA level, Shanky\'s 12-12-2026 decision stands: Sub-DMA is its own level (PRD W-01 five drop-downs, W-09 tree) (OP-72).', 'BA prompt v1.1 · PRD W-01, W-09 · Shanky 12-12-2026')
const K_PD = N('decision', 'Where BA build prompt v1.1 masks personal data for every role except SA, PA and UA, Shanky\'s OP-52 decision stands: other roles see full names, mobiles and addresses only when the access is granted on the user (OP-73).', 'BA prompt v1.1 · OP-52 · Shanky 12-12-2026')
const K_EXP = N('decision', 'Where BA build prompt v1.1 follows a fixed PRD 15.2 approval expiry, Shanky\'s 12-12-2026 decision stands: 72 h by default, settable to a custom duration or date (OP-74).', 'BA prompt v1.1 · PRD 15.2 · Shanky 12-12-2026')
const PROP_API = N('proposed', 'Instrument and equipment graph paths (/admin/wms/instruments/series, /admin/wms/equipment/{id}, /admin/wms/datasheets) are Proposed: SRS v1.3 names only /tags/trend (OP-75).', 'SRS v1.3 M2 API list · BA prompt v1.1 §8')
const AGG = N('assumption', 'Graph rules from BA v1.1 §8.1: raw up to 6 h, 1-minute up to 48 h, 15-minute up to 30 d, hourly beyond, with a min–max envelope; gaps shaded "No data", late values marked, stale after 3 missed intervals; at most 8 tags and 2 axes.', 'BA prompt v1.1 §8.1')
const SIM_NP = N('proposed', 'Calculated expected values for non-pump equipment (transformer, servo, DG, VFD) are Proposed behind the Demo controls switch and labelled "Calculated, not simulated"; this needs a change request to EN-09 (OP-76).', 'BA prompt v1.1 §8.3 · PRD EN-09')
const F34 = N('disagreement', 'BA v1.1 asks for a 3-point F-34 fit (shut-off, duty, max discharge), but no datasheet gives the head at maximum discharge. The mock fits F-34 on shut-off and duty and draws the curve to maximum discharge (OP-77).', 'BA prompt v1.1 §8.5 · PRD 16.4 F-34 · pump datasheets')
const FKB = N('disagreement', 'Farrukhabad head: the summary sheet says 65 m; the datasheet says 55 m requested and 63.92 m at the duty point. The mock uses the datasheet values (OP-78).', 'UMPESL Data summary xlsx vs Farrukhabad datasheet')
const PF = N('disagreement', 'EN-05 flags PF under 0.95, but the F-36 example uses pump PF 0.86 (and 0.85 as the estimate). The mock applies the 0.95 band at the LT-1 incomer after APFC and shows the pump PF unflagged (OP-79).', 'PRD EN-05, F-36 · BA prompt v1.1 §8.4')
const PHASE = N('assumption', 'The tag sheet has no per-phase voltage or current and no PF, so EN-05 unbalance cannot be computed from real tags. Etawah per-phase values (412/415/409 V, 26.8/27.9/27.5 A, PF 0.86) are demo values; elsewhere F-36 uses the 0.85 estimate (OP-80).', 'Tag sheet · BA prompt v1.1 D')
const DSDATA = N('assumption', 'Datasheet notes: Etawah power absorbed reads 12.7 kW on the scan, BA text says 12.5 kW (mock shows 12.7 with the source); the Banda folder holds the Lalitpur sheet; Jalaun is mapped to Orai; the transformer type sheet from Banda is applied to Etawah; 18 of 29 datasheets are scans and instrument accuracies still need keying in (OP-81).', 'UMPESL Data folder · BA prompt v1.1 D')
const HLT = N('disagreement', 'HLT range: the I/O list says "2 PSI"; PRD 15.2 default is 0–20 m. The mock uses 0–20 m (OP-82).', 'I/O list vs PRD 15.2')
const ENPH = N('disagreement', 'SRS v1.3 marks the EN rows Pilot; PRD v2.4.1 has them as EXP. The mock shows the EXP badge (OP-83).', 'SRS v1.3 vs PRD v2.4.1 Section 8')
const TRND = N('disagreement', 'Hand-off v1.1 removed trends for Field Engineer and Viewer, but BA v1.1 §8 puts graphs in the tag drawer opened from any live value. The mock keeps the Trends menu hidden for FE and VW and lets the tag drawer open for them (OP-84).', 'Hand-off v1.1 access · BA prompt v1.1 §8')
const AWAIT = N('assumption', 'Jhansi, Hardoi, Raebareli, Unnao and Badaun have no electrical datasheets: their pumps show "Datasheet awaited" and the Datasheet graph shows "Not available" (OP-85).', 'BA prompt v1.1 §8.5, D')

export const NOTES: Record<string, Note[]> = {
  'WEB-M1-05': [SWITCHER, SA_SCOPE, LABELS], 'SHR-02': [SWITCHER, LABELS, K_SUB], 'SHR-03': [LABELS], 'WEB-M1-01': [SA_SCOPE], 'SHR-01': [SA_SCOPE],
  'WEB-M1-06': [SA_SCOPE, PURNIA, SWITCHER], 'WEB-M1-33': [GRANT, OWN], 'WEB-M1-26': [PURNIA], 
  'WEB-M8-01': [DASH, IDS], 'WEB-M8-09': [DASH, IDS], 'APP-OP-01': [DASH], 'SHR-07': [DASH],
  'WEB-M5-10': [PH_M510], 'WEB-M7-02': [PH_M702, AGG, PROP_API], 'PTL-09': [PH_PTL09], 'PTL-11': [PH_PTL11],
  'M2-044': [RATE], 'M2-045': [RATE], 'M2-046': [RATE], 'M2-047': [RATE], 'M2-048': [RATE],
  'APP-CN-02': [KYC], 'APP-CN-01': [KYC], 'APP-CN-17': [KYC], 'WEB-M1-34': [KYC], 'WEB-M3-04': [AADHAAR], 'WEB-M1-20': [RET], 'ADD-04': [RET], 'ADD-01': [], 'ADD-02': [],
  'M2-100': [AGG, PROP_API, TRND], 'WEB-EN-05': [PROP_API, SIM_NP, PF, PHASE, ENPH, AWAIT], 'WEB-EN-04': [PF, ENPH], 'ADD-05': [F34, FKB, DSDATA, AWAIT, PROP_API], 'ADD-06': [HLT, AGG],
  'WEB-M1-17': [OWN, K_EXP], 'WEB-M1-08': [K_PD], 'WEB-M1-09': [K_PD], 'WEB-M1-10': [K_PD], 'WEB-M1-07': [LABELS, PURNIA, K_SUB],
  ...Object.fromEntries(['M2-065', 'M2-066', 'M2-067', 'M2-068', 'M2-069', 'M2-076', 'M2-077', 'M2-078', 'M2-079', 'M2-080', 'M2-081', 'M2-082', 'M2-083', 'M2-084', 'M2-085'].map(id => [id, [PID, K_PA]])),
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
for (const sid of Object.keys(HANDOFF)) {
  const extra = [M2HO, ...(['S2-02', 'S2-07', 'S2-08'].includes(HANDOFF[sid].id) ? [M2PA] : []), ...(['S2-15', 'S2-17', 'S2-18'].includes(HANDOFF[sid].id) ? [M2ACC] : [])]
  NOTES[sid] = [...(NOTES[sid] || []), ...extra.filter(n => !(NOTES[sid] || []).includes(n))]
}
export const ALL_NOTES: Note[] = [...new Set(Object.values(NOTES).flat())]
