// Electrical equipment and datasheets (BA prompt v1.1 §8.3, §8.5; EN-01..09, M2-13, CA-16, M5-10).
// Pump rows are exactly the 13 rows of Summary_ULB_Pump_Details_NRW_Electrical.xlsx (received 12-12-2026).
// Other ratings come from the text-layer datasheets in "10. Electrical Data NRW (Pumps)/ULB Wise" and the BA prompt.
import type { Faults, Pt, Quality } from './instruments'

export interface PumpDs { row: number; ulb: string; ulb_code: string | null; type: 'Submersible' | 'VT'; kw: number; duty_lpm: number; head_m: number; max_lpm: number; shutoff_m: number; motor_eff: number; pump_eff: number; file: string; note?: string }
const F = '10. Electrical Data NRW (Pumps)/'
export const PUMP_DS: PumpDs[] = [
  { row: 1, ulb: 'Farrukhabad', ulb_code: 'FKB', type: 'Submersible', kw: 18.5, duty_lpm: 1000, head_m: 65, max_lpm: 1300, shutoff_m: 122, motor_eff: 83, pump_eff: 74, file: F + 'ULB Wise/FARRUKHABAD/DATASHEET- SUB. PUMP SET- FERRKHABAD.pdf p.1', note: 'Summary says 65 m head; the datasheet says 55 m requested and 63.92 m actual.' },
  { row: 2, ulb: 'Etawah', ulb_code: 'ETW', type: 'Submersible', kw: 15, duty_lpm: 980, head_m: 59, max_lpm: 1300, shutoff_m: 108, motor_eff: 83, pump_eff: 74, file: F + 'ULB Wise/ETAWAH/DATASHEET- SUB. PUMP ETAWAH.pdf p.1' },
  { row: 3, ulb: 'Kanpur', ulb_code: null, type: 'VT', kw: 18.5, duty_lpm: 2100, head_m: 35, max_lpm: 4440, shutoff_m: 38.46, motor_eff: 92.6, pump_eff: 75.14, file: F + 'ULB Wise/KANPUR/KANPUR-QAP DATA SHEET- VT PUMP SET (KANPUR)..pdf' },
  { row: 4, ulb: 'Bareilly', ulb_code: 'BRL', type: 'Submersible', kw: 26, duty_lpm: 2100, head_m: 51, max_lpm: 2700, shutoff_m: 79, motor_eff: 82.6, pump_eff: 74, file: F + 'ULB Wise/BAREILY/Data Sheet of Sub. Pump Set- Bareilly-  Shakti pump.pdf' },
  { row: 5, ulb: 'Pilibhit', ulb_code: 'PLB', type: 'Submersible', kw: 18.5, duty_lpm: 1700, head_m: 43, max_lpm: 2100, shutoff_m: 91, motor_eff: 83, pump_eff: 69, file: F + 'ULB Wise/PILIBHIT/Data Sheet of Sub. Pump Set - Pilibhit-Shakti pump.pdf' },
  { row: 6, ulb: 'Shahjahanpur', ulb_code: 'SJP', type: 'Submersible', kw: 18.5, duty_lpm: 1500, head_m: 54, max_lpm: 2000, shutoff_m: 96, motor_eff: 80.5, pump_eff: 76, file: F + 'ULB Wise/SHAHJAHANPUR/Data Sheet of Sub. Pump Set - Shahjahanpur- Shakti pump.pdf' },
  { row: 7, ulb: 'Lakhimpur', ulb_code: 'LKP', type: 'Submersible', kw: 15, duty_lpm: 1230, head_m: 54.1, max_lpm: 1700, shutoff_m: 81, motor_eff: 84, pump_eff: 77, file: F + 'ULB Wise/QAP&DATA SHEET SUB. PUMP SET- LAKHIMPUR & SITAPUR.pdf' },
  { row: 8, ulb: 'Sitapur', ulb_code: 'STP', type: 'Submersible', kw: 15, duty_lpm: 1120, head_m: 54, max_lpm: 1700, shutoff_m: 81, motor_eff: 84, pump_eff: 77, file: F + 'ULB Wise/QAP&DATA SHEET SUB. PUMP SET- LAKHIMPUR & SITAPUR.pdf' },
  { row: 9, ulb: 'Jalaun', ulb_code: 'ORA', type: 'Submersible', kw: 11, duty_lpm: 1000, head_m: 40, max_lpm: 1300, shutoff_m: 67, motor_eff: 84, pump_eff: 75.5, file: F + 'ULB Wise/JALAUN/DATASHEET- SUB. PUMP SET- JALAUN- 4 NOS..pdf', note: 'Jalaun is shown under the Orai ULB (district HQ) in the demo hierarchy.' },
  { row: 10, ulb: 'Jalaun', ulb_code: 'ORA', type: 'VT', kw: 30, duty_lpm: 2800, head_m: 42, max_lpm: 4500, shutoff_m: 51.07, motor_eff: 93.6, pump_eff: 80.74, file: F + 'ULB Wise/JALAUN/DATA SHEET VT PUMP-JALAUN.pdf' },
  { row: 11, ulb: 'Banda', ulb_code: 'BND', type: 'VT', kw: 18.5, duty_lpm: 1850, head_m: 38, max_lpm: 2583.33, shutoff_m: 52.57, motor_eff: 92.6, pump_eff: 76.23, file: F + 'ULB Wise/BANDA/4-DATASHEET- VT PUMP SET BANDA.pdf', note: 'The Banda folder also holds DATASHEET-VT PUMP SET LALITPUR.pdf (wrong folder).' },
  { row: 12, ulb: 'Lalitpur', ulb_code: 'LLP', type: 'VT', kw: 15, duty_lpm: 1400, head_m: 40, max_lpm: 2050, shutoff_m: 48.61, motor_eff: 92.1, pump_eff: 73.3, file: F + 'ULB Wise/LALITPUR/DATASHEET-VT PUMP SET LALITPUR.pdf' },
  { row: 13, ulb: 'Lucknow', ulb_code: null, type: 'VT', kw: 18.5, duty_lpm: 1560, head_m: 44, max_lpm: 2666.67, shutoff_m: 54.58, motor_eff: 92.6, pump_eff: 76, file: F + 'Summary_ULB_Pump_Details_NRW_Electrical.xlsx row 13' },
]
export const MOTOR = '2-pole, 2,900 rpm, 50 Hz, 415 V three-phase (+6 % / −15 %), class F, IP68, soft starter'
export const AWAITED = ['Jhansi', 'Hardoi', 'Raebareli', 'Unnao', 'Badaun']

/** F-34: H = a − bQ² with a = H0 and b from the duty point. Q in L/s. */
export function curveOf(p: { shutoff_m: number; head_m: number; duty_lpm: number; max_lpm: number; pump_eff: number; motor_eff: number }) {
  const qd = p.duty_lpm / 60; const a = p.shutoff_m; const b = (a - p.head_m) / (qd * qd); const qmax = p.max_lpm / 60
  const H = (q: number) => Math.max(0, a - b * q * q)
  const eta = (q: number) => Math.max(0, p.pump_eff * (2 * q / qd - (q / qd) ** 2)) // F-35, BEP = duty point
  const kw = (q: number) => { const e = eta(q); return e > 1 ? 9.81 * (q / 1000) * H(q) / (e / 100) : null } // shaft kW = P_h ÷ η
  return { a, b, qd, qmax, H, eta, kw }
}

export type EqKind = 'pump' | 'vfd' | 'soft' | 'mfm' | 'apfc' | 'trafo' | 'servo' | 'dg' | 'ht'
export interface Measure { key: string; label: string; unit: string; live: string | null; sim: 'model' | 'proposed' | null; sim_note?: string; ds: string | null; ds_refs?: { y: number; label: string }[] }
export interface Equip { id: string; ulb: string; site: string; kind: EqKind; name: string; make: string; rated: [string, string][]; src: string; tags: string[]; measures: Measure[]; pump?: PumpDs; status: 'Datasheet received' | 'Curve saved' | 'Datasheet awaited'; note?: string }
export const KIND_LABEL: Record<EqKind, string> = { pump: 'Pump set', vfd: 'VFD', soft: 'Soft starter', mfm: 'Multifunction meter, LT panel', apfc: 'APFC panel', trafo: 'Transformer 11/0.415 kV', servo: 'Servo voltage stabiliser', dg: 'DG set with AMF panel', ht: 'HT panel' }
const NA_MODEL = 'Not available – not in the hydraulic model'
const pd = (code: string) => PUMP_DS.find(p => p.ulb_code === code)!
function pumpEq(code: string, ulb: string, extra: Partial<Equip> = {}): Equip {
  const p = code === 'JHS' ? undefined : pd(code); const c = p && curveOf(p)
  const perPhase = code === 'ETW'
  return { id: `${code}-P1`, ulb, site: code === 'JHS' ? 'TW3' : 'TW1', kind: 'pump', name: `Pump 001 · ${code === 'JHS' ? 'TW-3' : 'Tubewell - 1'}`, make: p ? `Shakti Pumps · ${p.type} · ${p.kw} kW` : 'Make not received', pump: p,
    rated: p ? [['Rated power', `${p.kw} kW`], ['Duty point', `${p.duty_lpm.toLocaleString('en-IN')} LPM at ${p.head_m} m`], ['Maximum discharge', `${p.max_lpm.toLocaleString('en-IN')} LPM`], ['Shut-off head', `${p.shutoff_m} m`], ['Pump η / motor η', `${p.pump_eff} % / ${p.motor_eff} %`], ['Motor', MOTOR], ...(code === 'FKB' ? [['Rated current, PF', '41.7 A, PF 0.75; overall efficiency 61.4 %'] as [string, string]] : []), ...(code === 'ETW' ? [['Power absorbed', '12.5 kW']] as [string, string][] : [])] : [['Datasheet', 'Datasheet awaited (no electrical data received for Jhansi)']],
    src: p ? p.file : 'Not received', tags: perPhase ? ['V1–V3, I1–I3, PF (demo: multifunction meter sends per phase)', 'PMP_RUN_FBK_380', 'PMP_TRP_FBK_380', 'PMP_RUN_HR_380', 'PMP_TODAY_RUN_HR_380', 'EMF_1_380', 'PMP_PRESSURE_380'] : ['VOLTAGE_380', 'CURRENT_380', 'FREQUENCY_380', 'PMP_RUN_FBK_380', 'PMP_TRP_FBK_380', 'PMP_RUN_HR_380', 'PMP_TODAY_RUN_HR_380', 'EMF_1_380', 'PMP_PRESSURE_380'],
    status: p ? 'Curve saved' : 'Datasheet awaited',
    measures: [
      { key: 'kw', label: 'Input power', unit: 'kW', live: perPhase ? 'F-36 from V1–V3, I1–I3 and PF' : 'F-36 from VOLTAGE_380 × CURRENT_380 with PF 0.85 estimate', sim: 'model', sim_note: 'Expected kW at the simulated flow and head (F-37 ÷ η)', ds: p ? 'Rated input at duty (P_h ÷ η_pump ÷ η_motor)' : null, ds_refs: p ? [{ y: +(9.81 * c!.qd / 1000 * p.head_m / (p.pump_eff / 100) / (p.motor_eff / 100)).toFixed(2), label: 'Design input at duty' }, { y: p.kw, label: `Motor rating ${p.kw} kW` }] : [] },
      { key: 'q', label: 'Flow', unit: 'LPM', live: 'EMF_1_380 (FIT 001)', sim: 'model', ds: p ? 'Duty flow; 75–120 % window' : null, ds_refs: p ? [{ y: p.duty_lpm, label: `Duty ${p.duty_lpm} LPM` }, { y: p.duty_lpm * 0.75, label: '75 %' }, { y: p.duty_lpm * 1.2, label: '120 %' }] : [] },
      { key: 'h', label: 'Total head', unit: 'm', live: 'PMP_PRESSURE_380 + well drawdown (F-37)', sim: 'model', ds: p ? 'Head on the datasheet curve at the live flow (F-34)' : null },
      { key: 'eff', label: 'Wire-to-water efficiency', unit: '%', live: 'F-38 = P_h ÷ P_in', sim: 'model', ds: p ? 'η(Q) × η_motor at the live flow (F-35)' : null, ds_refs: p ? [{ y: +(p.pump_eff * p.motor_eff / 100).toFixed(1), label: 'Rated η_p × η_m' }] : [] },
      { key: 'iu', label: 'Current unbalance', unit: '%', live: perPhase ? 'F-41 from I1–I3' : null, sim: null, ds: 'EN-05 band', ds_refs: [{ y: 10, label: 'EN-05 limit 10 %' }] },
    ], ...extra }
}
const ds = (y: number, label: string) => ({ y, label })
export const EQUIPMENT: Equip[] = [
  pumpEq('ETW', 'ulb_etw'), pumpEq('FKB', 'ulb_fkb', { note: 'Head disagreement: summary 65 m vs datasheet 55 m requested / 63.92 m actual.' }), pumpEq('BRL', 'ulb_brl'), pumpEq('LKP', 'ulb_lkp'), pumpEq('JHS', 'ulb_jhs'),
  { id: 'ETW-SS1', ulb: 'ulb_etw', site: 'TW1', kind: 'soft', name: 'Soft starter SS-1 (Pump 001)', make: 'Soft starter, 18.5 kW feeder', rated: [['Rated motor power', '18.5 kW feeder'], ['Rated current', '37 A'], ['Starts per hour', '10 (maximum)']], src: F + 'ULB Wise/DATA SHEET SOFT STARTER.pdf (scanned; values from BA prompt v1.1 §8.3)', tags: ['CURRENT_380', 'SS TRIP (panel DI)'], status: 'Datasheet received',
    measures: [{ key: 'i', label: 'Line current', unit: 'A', live: 'CURRENT_380', sim: null, sim_note: NA_MODEL, ds: 'Rated current', ds_refs: [ds(37, 'Rated 37 A')] }, { key: 'starts', label: 'Starts per hour', unit: 'starts/h', live: 'Derived from PMP_RUN_FBK_380', sim: null, ds: 'Maximum starts per hour', ds_refs: [ds(10, 'Maximum 10/h')] }] },
  { id: 'ETW-LT1', ulb: 'ulb_etw', site: 'TW1', kind: 'mfm', name: 'LT panel LT-1 incomer (multifunction meter)', make: 'LT panel, incomer MCCB, IP42', rated: [['Incomer', 'MCCB 125 A (keyed from the LT panel sheet)'], ['Feeders', '18.5 kW pump feeder, auxiliaries'], ['Protection', 'IP42']], src: F + 'ULB Wise/ETAWAH/DATASHEET- LT PANEL- ETAWAH.pdf (scanned)', tags: ['VOLTAGE_380', 'CURRENT_380', 'FREQUENCY_380'], status: 'Datasheet received',
    measures: [{ key: 'kw', label: 'Load', unit: 'kW', live: 'VOLTAGE_380 × CURRENT_380 × PF (F-36)', sim: 'proposed', sim_note: 'Expected load from the pumps’ simulated schedule', ds: 'Incomer capacity', ds_refs: [ds(+(1.732 * 415 * 125 * 0.95 / 1000).toFixed(1), 'Incomer 125 A at PF 0.95')] },
      { key: 'pf', label: 'Power factor (after APFC)', unit: '', live: 'PF from the multifunction meter (demo)', sim: null, ds: 'EN-05 band', ds_refs: [ds(0.95, 'EN-05 PF 0.95')] }, { key: 'vu', label: 'Voltage unbalance', unit: '%', live: 'F-41 (demo per-phase values)', sim: null, ds: 'EN-05 band', ds_refs: [ds(2, 'EN-05 limit 2 %')] }] },
  { id: 'ETW-APFC1', ulb: 'ulb_etw', site: 'TW1', kind: 'apfc', name: 'APFC panel APFC-1', make: 'APFC, 50 kVAr', rated: [['Rated', '50 kVAr'], ['Steps', '2, 3 and 5 kVAr']], src: F + 'ULB Wise/BANDA/3-DATASHEET- PCC & MCC PANEL _ BANDA.pdf (Banda PCC type rating)', tags: ['PF before/after (no tag in the project tag sheet; demo)'], status: 'Datasheet received',
    measures: [{ key: 'pf', label: 'PF after correction', unit: '', live: 'Demo value (no PF tag in the tag sheet)', sim: null, sim_note: 'Not available', ds: 'Target PF', ds_refs: [ds(0.95, 'EN-05 PF 0.95')] }, { key: 'kvar', label: 'kVAr steps on', unit: 'kVAr', live: 'Demo value', sim: null, ds: 'Rated 50 kVAr', ds_refs: [ds(50, 'Rated 50 kVAr')] }] },
  { id: 'ETW-TR1', ulb: 'ulb_etw', site: 'TW1', kind: 'trafo', name: 'Transformer TR-1, 100 kVA 11/0.415 kV', make: 'Servostar, EEL-1, Dyn11, ONAN', rated: [['Rating', '100 kVA, 11/0.415 kV, Dyn11'], ['Rated current', 'HV 5.25 A, LV 133.34 A'], ['Losses at 75 °C', '475 W at 50 %, 1,650 W at 100 % load'], ['Reactance', '4.37 %'], ['Taps', '+7.5 % to −15 % in 2.5 % steps (7)']], src: F + 'ULB Wise/BANDA/2-DATA SHEET BANDA-L1- TRANSFORMER BANDA.pdf p.1 (same type as Kanpur 100 kVA L2)', tags: ['LV kVA from the LT-1 multifunction meter', 'Oil temperature: no tag'], status: 'Datasheet received', note: 'Etawah has no transformer sheet in the folder; the Banda/Kanpur 100 kVA EEL-1 type rating is applied.',
    measures: [{ key: 'kva', label: 'LV load', unit: 'kVA', live: 'From the LT-1 multifunction meter', sim: 'proposed', sim_note: 'Expected load from the pumps’ simulated schedule', ds: 'Rating', ds_refs: [ds(100, 'Rated 100 kVA'), ds(50, '50 % loading')] },
      { key: 'loss', label: 'Losses', unit: 'W', live: null, sim: 'proposed', sim_note: 'Expected losses at the live loading, from the datasheet losses (P0 + Pc × x²)', ds: 'Datasheet loss points', ds_refs: [ds(475, '475 W at 50 %'), ds(1650, '1,650 W at 100 %')] }] },
  { id: 'ETW-SVS1', ulb: 'ulb_etw', site: 'TW1', kind: 'servo', name: 'Servo voltage stabiliser SVS-1', make: 'Servo stabiliser, oil-cooled', rated: [['Rating', 'kVA not legible in the scanned Etawah sheet (family: 40, 50 or 60 kVA)'], ['Input', '230–450 V phase-to-phase'], ['Output', '415 V ± 1 %'], ['PF', 'above 0.95'], ['Correction', '6 V/s']], src: F + 'ULB Wise/ETAWAH/DATA SHEET- SERVO VOLTAGE STABILIZER ETAWAH.pdf (scanned)', tags: ['Input V, output V: no tags in the project tag sheet (demo)'], status: 'Datasheet received',
    measures: [{ key: 'vout', label: 'Output voltage', unit: 'V', live: 'Demo value', sim: 'proposed', sim_note: 'Expected output 415 V ± 1 % for the live input', ds: 'Output band', ds_refs: [ds(419.15, '415 V + 1 %'), ds(410.85, '415 V − 1 %')] }, { key: 'vin', label: 'Input voltage', unit: 'V', live: 'Demo value', sim: null, ds: 'Input range', ds_refs: [ds(450, 'Max 450 V'), ds(230, 'Min 230 V')] }] },
  { id: 'ETW-DG1', ulb: 'ulb_etw', site: 'TW1', kind: 'dg', name: 'DG set DG-1 with AMF panel', make: 'DG set 82.5–100 kVA three-phase with AMF', rated: [['Rating', '82.5–100 kVA, three-phase, with AMF panel'], ['Speed, frequency', '1,500 rpm, 50 Hz'], ['PF', '0.8'], ['Fuel tank', '50–80 L'], ['Overload', '10 % for 1 h in 12 h']], src: F + 'ULB Wise/LALITPUR/82.5 KVA to 100 KVA AMF Panel.pdf (type sheet)', tags: ['DG_KWH_380', 'DG_TODAY_RUN_HR_380', 'DG_TOTAL_RUN_HR_380'], status: 'Datasheet received',
    measures: [{ key: 'kw', label: 'DG load', unit: 'kW', live: 'Derived from DG_KWH_380', sim: null, sim_note: NA_MODEL, ds: 'Rated kW at PF 0.8', ds_refs: [ds(66, '82.5 kVA × 0.8 = 66 kW'), ds(72.6, '110 % overload')] }, { key: 'hz', label: 'Frequency', unit: 'Hz', live: 'Demo value', sim: null, ds: 'Rated 50 Hz', ds_refs: [ds(50, '50 Hz')] }] },
  { id: 'ETW-HT1', ulb: 'ulb_etw', site: 'TW1', kind: 'ht', name: 'HT panel HT-1, 11 kV', make: 'HT panel (VCB)', rated: [['Rating', 'Panel rating to be keyed from the scanned HT panel sheet']], src: F + 'ULB Wise/BANDA/1-HT panel Data sheet - BANDA.pdf (scanned)', tags: ['No HT tags in the project tag sheet'], status: 'Datasheet received',
    measures: [{ key: 'i', label: '11 kV current', unit: 'A', live: null, sim: null, sim_note: NA_MODEL, ds: null }] },
  { id: 'BRL-VFD1', ulb: 'ulb_brl', site: 'TW1', kind: 'vfd', name: 'VFD-1 (Pump 001)', make: 'VFD, 26 kW', rated: [['Rated power', '26 kW'], ['Rated current', '48 A'], ['Frequency range', '0–50 Hz']], src: 'Project tag sheet (VFD tags); drive rating taken from the Bareilly pump (26 kW)', tags: ['VFD_VOLTAGE_380', 'VFD_CURRENT_380', 'VFD_PUMP_TODAY_RUN_HR_380'], status: 'Datasheet received',
    measures: [{ key: 'hz', label: 'Output frequency', unit: 'Hz', live: 'Demo value', sim: 'proposed', sim_note: 'Expected speed at the simulated duty (affinity laws)', ds: 'Frequency range', ds_refs: [ds(50, '50 Hz max')] }, { key: 'i', label: 'Output current', unit: 'A', live: 'VFD_CURRENT_380', sim: 'proposed', sim_note: 'Expected current at the simulated duty (affinity laws)', ds: 'Rated current', ds_refs: [ds(48, 'Rated 48 A')] }] },
  { id: 'BRL-SVS1', ulb: 'ulb_brl', site: 'TW1', kind: 'servo', name: 'Servo voltage stabiliser 60 kVA', make: 'Servo stabiliser 60 kVA', rated: [['Rating', '60 kVA'], ['Input', '230–450 V'], ['Output', '415 V ± 1 %'], ['PF', 'above 0.95'], ['Correction', '6 V/s']], src: F + 'ULB Wise/BAREILY/DATASHEET- 60 KVA SERVO- BAREILLY.pdf', tags: ['Demo values'], status: 'Datasheet received',
    measures: [{ key: 'vout', label: 'Output voltage', unit: 'V', live: 'Demo value', sim: 'proposed', sim_note: 'Expected output 415 V ± 1 % for the live input', ds: 'Output band', ds_refs: [ds(419.15, '415 V + 1 %'), ds(410.85, '415 V − 1 %')] }] },
  { id: 'LKP-DG1', ulb: 'ulb_lkp', site: 'TW1', kind: 'dg', name: 'DG set DG-1, 15 kVA', make: 'DG set 15 kVA single-phase', rated: [['Rating', '15 kVA single-phase (7.5, 10, 15 kVA family)'], ['Speed, frequency', '1,500 rpm, 50 Hz'], ['PF', '0.8'], ['Overload', '10 % for 1 h in 12 h']], src: F + 'ULB Wise/QAP&DATA SHEET OF DG SET- LAKHIMPUR AND SITAPUR.pdf', tags: ['DG_KWH_380', 'DG_TODAY_RUN_HR_380', 'DG_TOTAL_RUN_HR_380'], status: 'Datasheet received',
    measures: [{ key: 'kw', label: 'DG load', unit: 'kW', live: 'Derived from DG_KWH_380', sim: null, sim_note: NA_MODEL, ds: 'Rated kW at PF 0.8', ds_refs: [ds(12, '15 kVA × 0.8 = 12 kW'), ds(13.2, '110 % overload')] }] },
  { id: 'JHS-TR1', ulb: 'ulb_jhs', site: 'WTP', kind: 'trafo', name: 'Transformer TR-1 (WTP)', make: 'Not received', rated: [['Datasheet', 'Datasheet awaited (no electrical data for Jhansi)']], src: 'Not received', tags: ['No tags'], status: 'Datasheet awaited', measures: [{ key: 'kva', label: 'LV load', unit: 'kVA', live: null, sim: null, sim_note: NA_MODEL, ds: null }] },
]
export const eqById = new Map(EQUIPMENT.map(e => [e.id, e]))

// ---------------------------------------------------------------- live values
const IST = 5.5 * 3600e3; const hr = (ms: number) => (((ms + IST) / 3600e3) % 24 + 24) % 24
const n = (k: string, ms: number, p: number) => { const s = ms / 1000; const i = Math.floor(s / p); const f = s / p - i; const h = (x: string) => { let v = 2166136261; for (let j = 0; j < x.length; j++) { v ^= x.charCodeAt(j); v = Math.imul(v, 16777619) } v ^= v >>> 13; return (v >>> 0) / 4294967296 }; const a = h(k + i) * 2 - 1, b = h(k + (i + 1)) * 2 - 1; return a + (b - a) * f * f * (3 - 2 * f) }
const on = (e: Equip, ms: number, f: Faults) => { const h = hr(ms); const trip = ms >= Date.parse('2026-12-08T01:50:00Z') && ms < Date.parse('2026-12-08T02:30:00Z') && e.ulb === 'ulb_etw'; return !trip && ((h >= 5 && h < 10) || (h >= 16 && h < 21)) }
const OUT: [number, number] = [Date.parse('2026-12-07T07:40:00Z'), Date.parse('2026-12-07T10:10:00Z')]
const MAINS_CUT: [number, number] = [Date.parse('2026-12-08T05:30:00Z'), Date.parse('2026-12-08T07:00:00Z')] // 11:00–12:30 IST, DG runs
/** Pump phase values at an instant (Etawah sends per phase in the demo; F-36 worked example at the latest reading). */
export function pumpPhases(e: Equip, ms: number, f: Faults, nowMs: number) {
  if (!on(e, ms, f)) return null
  const latest = Math.abs(ms - nowMs) < 60e3 && e.id === 'ETW-P1' && !f.unbalance && !f.low_flow
  const V = latest ? [412, 415, 409] : [412, 415, 409].map((v, k) => +(v + 3 * n(e.id + 'v' + k, ms, 1800)).toFixed(1))
  let I = latest ? [26.8, 27.9, 27.5] : [26.8, 27.9, 27.5].map((v, k) => +(v * (1 + 0.025 * n(e.id + 'i' + k, ms, 1200))).toFixed(1))
  const scale = e.pump ? e.pump.kw / 15 : 1; if (e.id !== 'ETW-P1') I = I.map(x => +(x * scale).toFixed(1))
  if (f.unbalance && ms >= f.unbalance && e.id === 'ETW-P1') I = [I[0] * 0.9, I[1] * 1.12, I[2] * 0.98].map(x => +x.toFixed(1))
  if (f.low_flow && ms >= f.low_flow && e.id === 'ETW-P1') I = I.map(x => +(x * 0.82).toFixed(1))
  const pf = e.id === 'ETW-P1' ? 0.86 : 0.85
  return { V, I, pf, pfEst: e.id !== 'ETW-P1' }
}
export const f36 = (V: number[], I: number[], pf: number) => { const vm = V.reduce((a, b) => a + b) / 3, im = I.reduce((a, b) => a + b) / 3; return { vm, im, kw: Math.sqrt(3) * vm * im * pf / 1000 } }
export const unb = (x: number[]) => { const m = x.reduce((a, b) => a + b) / x.length; return m ? Math.max(...x.map(v => Math.abs(v - m))) / m * 100 : 0 }
export type Src = 'live' | 'sim' | 'ds'
/** Value of one measure for one graph (null = no value at that instant). */
export function eqValue(e: Equip, m: string, src: Src, ms: number, f: Faults, nowMs: number, calc: boolean): number | null {
  const plcStop = !!f.plc_stop && e.ulb === 'ulb_etw' && ms >= f.plc_stop
  if (src === 'live' && (plcStop || (ms >= OUT[0] && ms < OUT[1]))) return null
  const run = on(e, ms, f); const p = e.pump; const c = p && curveOf(p)
  const qLive = () => !run ? 0 : (p ? p.duty_lpm : 600) * (f.low_flow && ms >= f.low_flow && e.id === 'ETW-P1' ? 0.6 : 0.98 + 0.02 * n(e.id + 'q', ms, 900))
  switch (e.kind) {
    case 'pump': {
      if (!p) return null
      const q = src === 'sim' ? (run ? p.duty_lpm * 0.995 : 0) : qLive(); const qs = q / 60
      const hCurve = c!.H(qs); const hSim = run ? (110 / 108) * hCurve : 0
      const hLive = run ? hCurve * (0.965 + 0.01 * n(e.id + 'h', ms, 1800)) : 0
      const etaP = c!.eta(qs) / 100; const etaM = p.motor_eff / 100
      if (m === 'q') return src === 'ds' ? (run ? p.duty_lpm : 0) : q
      if (m === 'h') return src === 'ds' ? (run ? hCurve : 0) : src === 'sim' ? hSim : hLive
      if (m === 'kw') { if (!run) return 0
        if (src === 'live') { const ph = pumpPhases(e, ms, f, nowMs); return ph ? f36(ph.V, ph.I, ph.pf).kw : 0 }
        if (src === 'sim') return 9.81 * qs / 1000 * hSim / Math.max(0.3, etaP) / etaM
        return 9.81 * (p.duty_lpm / 60) / 1000 * p.head_m / (p.pump_eff / 100) / etaM }
      if (m === 'eff') { if (!run || q < 1) return null
        if (src === 'live') { const ph = pumpPhases(e, ms, f, nowMs)!; const pin = f36(ph.V, ph.I, ph.pf).kw; return 9.81 * qs / 1000 * hLive / pin * 100 }
        return etaP * etaM * 100 }
      if (m === 'iu') { if (src !== 'live' || !run) return null; const ph = pumpPhases(e, ms, f, nowMs); return ph ? unb(ph.I) : null }
      return null }
    case 'soft': if (m === 'i') return src === 'live' ? (run ? 27.4 * (1 + 0.02 * n(e.id, ms, 900)) : 0) : null
      return src === 'live' ? (hr(ms) % 1 < 0.1 && (Math.floor(hr(ms)) === 5 || Math.floor(hr(ms)) === 16) ? 1 : 0) : null
    case 'mfm': { const load = (run ? 17.2 : 0) + 2.1 + 0.4 * n(e.id, ms, 1200)
      if (m === 'kw') return src === 'live' ? load : src === 'sim' && calc ? (run ? 16.9 : 0) + 2.1 : null
      if (m === 'pf') return src === 'live' ? (f.pf_drop && ms >= f.pf_drop ? 0.88 : 0.97 + 0.006 * n(e.id + 'pf', ms, 1800)) : null
      if (m === 'vu') return src === 'live' ? 0.73 + 0.15 * n(e.id + 'vu', ms, 1800) : null
      return null }
    case 'apfc': if (src !== 'live') return null
      if (m === 'pf') return f.pf_drop && ms >= f.pf_drop ? 0.88 : 0.97 + 0.006 * n(e.id, ms, 1800)
      return run ? 10 : 5
    case 'trafo': { if (e.ulb === 'ulb_jhs') return null
      const kva = ((run ? 20.2 : 0) + 2.5 + 0.5 * n(e.id, ms, 1200)); const x = kva / 100; const loss = 83.3 + 1566.7 * x * x
      if (m === 'kva') return src === 'live' ? kva : src === 'sim' && calc ? (run ? 19.9 : 0) + 2.5 : null
      if (m === 'loss') return src === 'sim' && calc ? loss : null
      return null }
    case 'servo': { const vin = 395 + 28 * n(e.id, ms, 3600) - (run ? 8 : 0)
      if (m === 'vin') return src === 'live' ? vin : null
      if (m === 'vout') return src === 'live' ? 415 + 1.6 * n(e.id + 'o', ms, 600) : src === 'sim' && calc ? (vin >= 230 && vin <= 450 ? 415 : vin * 415 / 450) : null
      return null }
    case 'dg': { const dg = ms >= MAINS_CUT[0] && ms < MAINS_CUT[1]; const rating = e.ulb === 'ulb_lkp' ? 12 : 66
      if (src !== 'live') return null
      if (m === 'kw') return dg ? rating * (0.45 + 0.05 * n(e.id, ms, 600)) : 0
      if (m === 'hz') return dg ? 50 + 0.15 * n(e.id + 'z', ms, 300) : null
      return null }
    case 'vfd': { const hz = run ? 46 + 1.2 * n(e.id, ms, 1200) : 0
      if (m === 'hz') return src === 'live' ? hz : src === 'sim' && calc ? (run ? 47.5 : 0) : null
      if (m === 'i') return src === 'live' ? (run ? 48 * Math.pow(hz / 50, 3) * 0.9 + 4 : 0) : src === 'sim' && calc ? (run ? 48 * Math.pow(47.5 / 50, 3) * 0.9 + 4 : 0) : null
      return null }
    case 'ht': return null
  }
}
export function eqQuality(ms: number, v: number | null, est: boolean): Quality { if (v === null) return 'bad'; if (ms >= Date.parse('2026-12-07T20:30:00Z') && ms < Date.parse('2026-12-07T21:15:00Z')) return 'late'; return est ? 'estimate' : 'good' }
export type { Pt }
