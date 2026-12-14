// Equipment datasheets, pump curves and electrical formulas (BA prompt v1.2 §8.3–8.5; PRD 16.4 F-34..F-41, EN-01..09).
// Pump rows: Summary_ULB_Pump_Details_NRW_Electrical.xlsx (received 12-12-2026), values exactly as given.
// Other equipment: rated values from the ULB-wise datasheets as quoted in the prompt. All live values are demo values.
import { now } from '@mock/db'
import { v12 } from '@mock/v12'

export interface PumpRow { id: string; ulb: string; ulb_id?: string; type: 'Submersible' | 'VT'; kw: number; duty_lpm: number; head_m: number; max_lpm: number; shutoff_m: number; motor_eff: number; pump_eff: number; source: string }
const P = (id: string, ulb: string, ulb_id: string | undefined, type: PumpRow['type'], kw: number, duty_lpm: number, head_m: number, max_lpm: number, shutoff_m: number, motor_eff: number, pump_eff: number): PumpRow =>
  ({ id, ulb, ulb_id, type, kw, duty_lpm, head_m, max_lpm, shutoff_m, motor_eff, pump_eff, source: 'Summary_ULB_Pump_Details_NRW_Electrical.xlsx · Sheet1 row ' + id.split('-').pop() })
export const PUMPS: PumpRow[] = [
  P('PMP-01', 'Farrukhabad', 'ulb_fkb', 'Submersible', 18.5, 1000, 65, 1300, 122, 83, 74),
  P('PMP-02', 'Etawah', 'ulb_etw', 'Submersible', 15, 980, 59, 1300, 108, 83, 74),
  P('PMP-03', 'Kanpur', undefined, 'VT', 18.5, 2100, 35, 4440, 38.46, 92.6, 75.14),
  P('PMP-04', 'Bareilly', 'ulb_brl', 'Submersible', 26, 2100, 51, 2700, 79, 82.6, 74),
  P('PMP-05', 'Pilibhit', undefined, 'Submersible', 18.5, 1700, 43, 2100, 91, 83, 69),
  P('PMP-06', 'Shahjahanpur', undefined, 'Submersible', 18.5, 1500, 54, 2000, 96, 80.5, 76),
  P('PMP-07', 'Lakhimpur', 'ulb_lkp', 'Submersible', 15, 1230, 54.1, 1700, 81, 84, 77),
  P('PMP-08', 'Sitapur', undefined, 'Submersible', 15, 1120, 54, 1700, 81, 84, 77),
  P('PMP-09', 'Jalaun', undefined, 'Submersible', 11, 1000, 40, 1300, 67, 84, 75.5),
  P('PMP-10', 'Jalaun', undefined, 'VT', 30, 2800, 42, 4500, 51.07, 93.6, 80.74),
  P('PMP-11', 'Banda', undefined, 'VT', 18.5, 1850, 38, 2583, 52.57, 92.6, 76.23),
  P('PMP-12', 'Lalitpur', undefined, 'VT', 15, 1400, 40, 2050, 48.61, 92.1, 73.3),
  P('PMP-13', 'Lucknow', undefined, 'VT', 18.5, 1560, 44, 2667, 54.58, 92.6, 76),
]
/** ULBs with no electrical data received (12-12-2026): "Datasheet awaited". */
export const AWAITED = ['Jhansi', 'Hardoi', 'Raebareli', 'Unnao', 'Badaun']
export const MOTOR_NOTE = 'Motor (datasheets): 2-pole, 2,900 rpm, 50 Hz, 415 V three-phase (+6 % / −15 %), class F, IP68, soft starter. Farrukhabad: rated current 41.7 A, PF 0.75, overall efficiency 61.4 %. Etawah: power absorbed 12.5 kW.'

/** F-34 H(Q) = H₀ − bQ², least squares on H against Q² over the datasheet points. The summary gives no head at
 *  maximum discharge, so that point fixes the curve's end only (DECISIONS D-20); the fit uses shut-off and duty. */
export function fitCurve(p: Pick<PumpRow, 'shutoff_m' | 'duty_lpm' | 'head_m' | 'max_lpm'>, pts?: { q: number; h: number }[]) {
  const data = pts && pts.length >= 2 ? pts : [{ q: 0, h: p.shutoff_m }, { q: p.duty_lpm, h: p.head_m }]
  const xs = data.map(d => d.q * d.q), ys = data.map(d => d.h); const n = xs.length
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n
  const sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0), sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0)
  const slope = sxx ? sxy / sxx : 0; const H0 = my - slope * mx; const b = -slope
  return { H0, b, H: (q: number) => Math.max(0, H0 - b * q * q), qMax: p.max_lpm, points: data }
}
/** F-35 η(Q) = η_BEP × (2Q/Q_BEP − (Q/Q_BEP)²), BEP = duty point. */
export const effAt = (p: PumpRow, q: number) => Math.max(0, p.pump_eff * (2 * q / p.duty_lpm - (q / p.duty_lpm) ** 2))
/** F-35 operating point: pump curve H = H0 − bQ² meets the system curve H = Hs + kQ² at Q* = √((H0 − Hs) ÷ (b + k)).
 *  Units follow b and k (PRD example in L/s: H0 108, b 0.18367, Hs 45, k 0.04 → 16.78 L/s at 56.27 m). */
export function operatingPoint(H0: number, b: number, Hs: number, k: number) { const q = H0 > Hs && b + k > 0 ? Math.sqrt((H0 - Hs) / (b + k)) : 0; return { q, h: Hs + k * q * q } }
/** F-37 hydraulic power kW = ρ g Q H / 1000 (Q in m³/s). */
export const hydKw = (lpm: number, h: number) => 9.81 * (lpm / 60000) * h
/** F-36 P = √3 × V × I × PF ÷ 1000 (kW); PF 0.85 "estimate" when the PF is not sent. */
export function f36(v: number, i: number, pf?: number) { const est = pf == null; const p = Math.sqrt(3) * v * i * (pf ?? 0.85) / 1000; return { kw: +p.toFixed(3), estimate: est, pf: pf ?? 0.85 } }
/** F-41 unbalance % = max deviation from the average ÷ average × 100. */
export const unbalance = (xs: number[]) => { const a = xs.reduce((s, x) => s + x, 0) / xs.length; return +(Math.max(...xs.map(x => Math.abs(x - a))) / a * 100).toFixed(2) }
/** PRD 16.4 worked example (Etawah): V 412/415/409, I 26.8/27.9/27.5, PF 0.86 → 16.815 kW. */
export const ETAWAH_EXAMPLE = { v: [412, 415, 409], i: [26.8, 27.9, 27.5], pf: 0.86 }
export const ETAWAH_KW = f36(412, (26.8 + 27.9 + 27.5) / 3, 0.86).kw // 16.815

// ── Electrical equipment items (prompt §8.3) ──────────────────────────────────────────────
export type EqType = 'pump' | 'vfd' | 'soft' | 'mfm' | 'apfc' | 'transformer' | 'servo' | 'dg' | 'ht'
export interface Equipment { id: string; type: EqType; name: string; ulb: string; ulb_id?: string; pump?: string; tags: string[]; rated: [string, string][]; source: string; sim: 'model' | 'proposed' | 'none' }
export const EQ_LABEL: Record<EqType, string> = { pump: 'Pump set', vfd: 'VFD', soft: 'Soft starter', mfm: 'Multifunction meter / LT-PCC-MCC panel', apfc: 'APFC panel', transformer: 'Transformer 11/0.415 kV', servo: 'Servo voltage stabiliser', dg: 'DG set with AMF panel', ht: 'HT panel' }
export const EQUIPMENT: Equipment[] = [
  { id: 'EQ-ETW-PMP-02', type: 'pump', name: 'Etawah TW-02 submersible pump set', ulb: 'Etawah', ulb_id: 'ulb_etw', pump: 'PMP-02', tags: ['VOLTAGE_380', 'CURRENT_380', 'FREQUENCY_380', 'PMP_RUN_FBK_380', 'PMP_TRP_FBK_380', 'PMP_RUN_HR_380', 'PMP_TODAY_RUN_HR_380', 'FIT 202', 'PIT 201'], rated: [['Rated kW', '15'], ['Duty', '980 LPM at 59 m'], ['Shut-off', '108 m'], ['Max discharge', '1,300 LPM'], ['Motor η', '83 %'], ['Pump η', '74 %'], ['Power absorbed', '12.5 kW']], source: 'Summary row 2 · Etawah pump datasheet p.1', sim: 'model' },
  { id: 'EQ-FKB-PMP-01', type: 'pump', name: 'Farrukhabad TW-01 submersible pump set', ulb: 'Farrukhabad', ulb_id: 'ulb_fkb', pump: 'PMP-01', tags: ['VOLTAGE_380', 'CURRENT_380', 'FREQUENCY_380', 'PMP_RUN_FBK_380', 'PMP_RUN_HR_380'], rated: [['Rated kW', '18.5'], ['Duty', '1,000 LPM at 65 m'], ['Shut-off', '122 m'], ['Rated current', '41.7 A'], ['PF', '0.75'], ['Overall η', '61.4 %']], source: 'Summary row 1 · Farrukhabad datasheet p.1', sim: 'model' },
  { id: 'EQ-BRL-PMP-04', type: 'pump', name: 'Bareilly TW-04 submersible pump set', ulb: 'Bareilly', ulb_id: 'ulb_brl', pump: 'PMP-04', tags: ['VOLTAGE_380', 'CURRENT_380', 'PMP_RUN_FBK_380'], rated: [['Rated kW', '26'], ['Duty', '2,100 LPM at 51 m'], ['Shut-off', '79 m']], source: 'Summary row 4', sim: 'model' },
  { id: 'EQ-JHS-PMP-03', type: 'pump', name: 'Jhansi TW-03 pump set', ulb: 'Jhansi', ulb_id: 'ulb_jhs', tags: ['Pump 001.RUN', 'Pump 001.IR', 'Pump 001.IY', 'Pump 001.IB', 'FIT 302', 'PIT 301'], rated: [], source: 'Datasheet awaited (no electrical data received for Jhansi)', sim: 'model' },
  { id: 'EQ-KNP-VFD-01', type: 'vfd', name: 'Kanpur VT pump VFD', ulb: 'Kanpur', pump: 'PMP-03', tags: ['VFD_VOLTAGE_380', 'VFD_CURRENT_380', 'VFD_PUMP_TODAY_RUN_HR_380'], rated: [['Rated kW', '18.5'], ['Frequency range', '0–50 Hz'], ['Rated current', '36 A']], source: 'Kanpur PCC/VFD datasheet p.2', sim: 'proposed' },
  { id: 'EQ-ETW-SS-02', type: 'soft', name: 'Etawah TW-02 soft starter', ulb: 'Etawah', ulb_id: 'ulb_etw', tags: ['CURRENT_380', 'SS TRIP'], rated: [['Rated kW', '18.5 (feeder)'], ['Rated current', '37 A'], ['Starts per hour', '10']], source: 'LT panel datasheet (soft starter) p.3', sim: 'none' },
  { id: 'EQ-BND-PCC-01', type: 'mfm', name: 'Banda PCC incomer multifunction meter', ulb: 'Banda', tags: ['VOLTAGE_380', 'CURRENT_380', 'FREQUENCY_380'], rated: [['Incomer', 'MCCB 125 A'], ['Feeders', '2 × 18.5 kW'], ['Protection', 'IP42']], source: 'Banda PCC panel datasheet p.1', sim: 'proposed' },
  { id: 'EQ-BND-APFC-01', type: 'apfc', name: 'Banda PCC APFC panel', ulb: 'Banda', tags: ['PF_BEFORE', 'PF_AFTER', 'KVAR_STEPS'], rated: [['Rated', '50 kVAr'], ['Steps', '2, 3 and 5 kVAr']], source: 'Banda PCC panel datasheet p.2', sim: 'none' },
  { id: 'EQ-BND-TR-01', type: 'transformer', name: 'Banda 100 kVA 11/0.415 kV transformer (EEL-1)', ulb: 'Banda', tags: ['MFM kVA'], rated: [['Rating', '100 kVA'], ['HV / LV current', '5.25 A / 133.34 A'], ['Losses', '475 W at 50 %, 1,650 W at 100 % (75 °C)'], ['Reactance', '4.37 %'], ['Taps', '+7.5 % to −15 % in 2.5 % steps']], source: 'Banda and Kanpur 100 kVA transformer datasheet (EEL-1) p.1', sim: 'proposed' },
  { id: 'EQ-ETW-SVS-01', type: 'servo', name: 'Etawah 50 kVA servo stabiliser', ulb: 'Etawah', ulb_id: 'ulb_etw', tags: ['SVS_IN_V', 'SVS_OUT_V', 'SVS_LOAD'], rated: [['Rating', '40 / 50 / 60 kVA'], ['Input', '230–450 V phase-to-phase'], ['Output', '415 V ± 1 %'], ['PF', '> 0.95'], ['Correction', '6 V/s']], source: 'Servo stabiliser datasheet p.1', sim: 'proposed' },
  { id: 'EQ-LKP-DG-01', type: 'dg', name: 'Lakhimpur 15 kVA DG set with AMF', ulb: 'Lakhimpur', ulb_id: 'ulb_lkp', tags: ['DG_KWH_380', 'DG_TODAY_RUN_HR_380', 'DG_TOTAL_RUN_HR_380'], rated: [['Rating', '7.5, 10, 15 kVA single-phase; 82.5–100 kVA three-phase with AMF'], ['Speed', '1500 rpm, 50 Hz'], ['PF', '0.8'], ['Fuel tank', '50–80 L'], ['Overload', '10 % for 1 h in 12 h']], source: 'DG set and AMF panel datasheets p.1', sim: 'none' },
  { id: 'EQ-KNP-HT-01', type: 'ht', name: 'Kanpur 11 kV HT panel', ulb: 'Kanpur', tags: ['HT_V', 'HT_I', 'HT_CB', 'HT_RELAY'], rated: [['Rating', '11 kV, 630 A VCB (per HT panel datasheet)'], ['Relay', 'Numerical O/C + E/F']], source: 'Kanpur HT panel datasheet and SLD p.1', sim: 'none' },
]
const h32 = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); return (x >>> 0) / 4294967296 }
const wave = (id: string, t: number, period: number) => { const k = Math.floor(t / period), f = t / period - k; const a = h32(id + k) * 2 - 1, b = h32(id + (k + 1)) * 2 - 1; return a + (b - a) * f * f * (3 - 2 * f) }
/** Pump running window (supply hours 05:00–10:00 and 16:30–21:00 IST); outside it the pump is off. */
export const pumpOn = (t: number) => { const m = ((t / 60e3 + 330) % 1440 + 1440) % 1440; return (m >= 300 && m < 600) || (m >= 990 && m < 1260) }
/** Live electrical sample for an equipment item (demo). Fault switches in Demo controls change it. */
export function liveElec(eq: Equipment, t: number) {
  const f = v12().faults; const on = eq.type === 'pump' || eq.type === 'vfd' || eq.type === 'soft' ? pumpOn(t) : true
  const n = (k: string, a: number) => a * wave(eq.id + k, t / 1000, 900)
  const pump = PUMPS.find(p => p.id === eq.pump)
  const lowflow = f.lowflow && eq.id === 'EQ-ETW-PMP-02'
  const q = pump && on ? pump.duty_lpm * (lowflow ? 0.6 : 0.985) + n('q', 12) : 0
  const curve = pump ? fitCurve(pump, v12().curves[pump.id]) : null
  const hh = curve && on ? curve.H(q) + n('h', 0.8) : 0
  const ex = eq.id === 'EQ-ETW-PMP-02'
  const V = [412 + n('v1', 1.5), 415 + n('v2', 1.5), 409 + n('v3', 1.5)]
  const unb = f.unbalance && (eq.type === 'pump' || eq.type === 'mfm')
  const Ibase = ex ? [26.8, 27.9, 27.5] : [pump ? pump.kw * 1.8 : 30, pump ? pump.kw * 1.85 : 31, pump ? pump.kw * 1.82 : 30.5]
  const I = on ? Ibase.map((x, i) => x * (lowflow ? 0.78 : 1) * (unb && i === 1 ? 1.2 : unb && i === 2 ? 0.88 : 1) + n('i' + i, 0.25)) : [0, 0, 0]
  const pfMotor = ex ? 0.86 : undefined
  const pfIncomer = f.pf ? 0.88 : 0.97 + n('pf', 0.008)
  const vAvg = V.reduce((a, b) => a + b, 0) / 3, iAvg = I.reduce((a, b) => a + b, 0) / 3
  const p = f36(vAvg, iAvg, eq.type === 'mfm' || eq.type === 'apfc' ? pfIncomer : pfMotor)
  const plcStop = f.plc_stop && eq.ulb === 'Etawah' && t > now() - 20 * 60e3
  return { on, q, h: hh, V, I, kw: on ? p.kw : 0, pfEstimate: p.estimate, pf: eq.type === 'mfm' || eq.type === 'apfc' ? pfIncomer : p.pf, hz: 50 + n('hz', 0.05), vUnb: unbalance(V), iUnb: on ? unbalance(I) : 0, stale: plcStop }
}
/** Alerts per equipment at time t (§8.4): EN-04, EN-05, R3, R4, M2-13, M2-16. Each with its rule text. */
export function elecAlerts(eq: Equipment, t = now()) {
  const out: { id: string; rule: string; text: string; priority: 'P1' | 'P2' | 'P3' }[] = []
  const L = liveElec(eq, t); const pump = PUMPS.find(p => p.id === eq.pump)
  if (L.stale) out.push({ id: 'M2-16', rule: 'PLC not sending', text: 'No push from the Etawah PLC for 5 min or more (stopped PLC injected).', priority: 'P1' })
  if (eq.type === 'mfm' && L.pf < 0.95) out.push({ id: 'EN-05', rule: 'PF below 0.95 for > 15 min', text: `Incomer PF ${L.pf.toFixed(2)} < 0.95`, priority: 'P2' })
  if (L.iUnb > 10) out.push({ id: 'EN-05', rule: 'Current unbalance > 10 % for > 15 min', text: `Current unbalance ${L.iUnb.toFixed(1)} % (F-41)`, priority: 'P2' })
  if (L.vUnb > 2) out.push({ id: 'EN-05', rule: 'Voltage unbalance > 2 % for > 15 min', text: `Voltage unbalance ${L.vUnb.toFixed(1)} %`, priority: 'P2' })
  if (pump && L.on) {
    const frac = L.q / pump.duty_lpm; const eff = 100 * hydKw(L.q, L.h) / Math.max(0.1, L.kw)
    // EN-04 needs the condition for 30 min of demo time: check 30 min back as well.
    const back = liveElec(eq, t - 30 * 60e3); const fracBack = back.on ? back.q / pump.duty_lpm : 1
    if ((frac < 0.75 || frac > 1.2) && (fracBack < 0.75 || fracBack > 1.2)) out.push({ id: 'EN-04', rule: 'Flow outside 75–120 % of rated for > 30 min', text: `Flow ${(frac * 100).toFixed(0)} % of rated (${L.q.toFixed(0)} LPM)`, priority: 'P2' })
    // EN-04 says "efficiency below 75 %". Every rated wire-to-water efficiency in the summary is below 75 % (e.g. Etawah
    // 74 % × 83 % = 61.4 %), so read literally it would always fire. The mock applies it as 75 % of the rated value (DECISIONS D-21).
    const rated = pump.pump_eff * pump.motor_eff / 100
    if (eff < 0.75 * rated && v12().efficiency[eq.ulb_id || ''] && eq.type === 'pump') out.push({ id: 'EN-04', rule: 'Efficiency below 75 % (of rated, D-21) for > 30 min', text: `Wire-to-water efficiency ${eff.toFixed(1)} % vs rated ${rated.toFixed(1)} % (F-38)`, priority: 'P3' })
    if (eff < pump.pump_eff * pump.motor_eff / 100 - 10 && v12().efficiency[eq.ulb_id || '']) out.push({ id: 'R3', rule: 'Efficiency > 10 points below rated', text: `${eff.toFixed(1)} % vs rated ${(pump.pump_eff * pump.motor_eff / 100).toFixed(1)} %`, priority: 'P3' })
  }
  return out
}
