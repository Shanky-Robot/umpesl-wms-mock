// Instrument-wise graphs (BA prompt v1.1 §8.1, §8.2). Instruments follow the received I/O lists:
// Bareilly, Lakhimpur, Farrukhabad, Etawah ("Farrukhabad_ETAWAH_Bareilly_Lakhimpur_Tag List.xlsx", one sheet each) and
// the Jhansi input/output list, plus the project tag sheet ("2. Tag Sheet.xlsx") for SCADA tag names.
// Series are deterministic on the mock clock (no Math.random): daily supply cycle, night minimum, pump starts,
// one outage gap (07-12-2026 13:10–15:40 IST), one late resend (08-12-2026 02:00–02:45 IST).
import { tagById, valueAt as teleValue, ageAt as teleAge, expectedAt } from './telemetry'
import { PUMP_DS } from './electrical'

export type IType = 'FIT' | 'PIT' | 'RLT' | 'HLT' | 'NTU' | 'RCA' | 'PHA' | 'CDS' | 'VLV' | 'PUMP'
export type Quality = 'good' | 'suspect' | 'bad' | 'late' | 'estimate' | 'manual'
export interface Inst {
  id: string; tag: string; ulb: string; site: string; site_label: string; type: IType; desc: string; unit: string
  lo: number; hi: number; range_text: string; signal: string; doc: string; scada?: string; model?: string
  live_tag?: string; duty?: number; head?: number; outlet?: 'pump' | 'oht' | 'dma'; flag?: string; valve?: 'EOV' | 'FCV' | 'MOV'
}
export interface TypeMeta { label: string; measure: string; units: string[]; sim: string | null; ds: string; acc?: number; acc_text: string; extra: string }
export const TYPES: Record<IType, TypeMeta> = {
  FIT: { label: 'Electromagnetic flow transmitter', measure: 'Flow', units: ['m³/h', 'L/s'], sim: 'Model pipe flow at the linked pipe (M4-35, M4-26)', ds: 'Meter range and accuracy band', acc: 0.4, acc_text: '±0.4 % of rate (Siemens SITRANS F M family; datasheet is a scanned image, value to be keyed from it)', extra: 'Night-flow window 02:00–04:00 IST (MNF, M5); reversed totaliser flagged' },
  PIT: { label: 'Pressure transmitter', measure: 'Pressure', units: ['bar', 'm head'], sim: 'Model node pressure (M4-35)', ds: '0–10 bar range band', acc: 0.075, acc_text: '±0.075 % of span (Siemens SITRANS P family; scanned datasheet, to be keyed)', extra: '21 m terminal-pressure target (15.2); CPP/AZP target' },
  RLT: { label: 'Radar level transmitter (OHT / CWR)', measure: 'Level', units: ['m', '%'], sim: 'Simulated tank level from the 6–48 h EPS (M4-24, M4-26)', ds: '0–10 m range band', acc: 0.1, acc_text: '±0.1 % of span (Siemens SITRANS LR family; scanned datasheet, to be keyed)', extra: 'Days-to-empty (M5); L 20 % and H 90 % bands (15.2)' },
  HLT: { label: 'Hydrostatic level transmitter (tube well)', measure: 'Ground-water level', units: ['m'], sim: null, ds: 'Range band', acc: 0.25, acc_text: '±0.25 % of span (Siemens SITRANS LH family; scanned datasheet)', extra: 'Drawdown while the pump runs vs rest level' },
  NTU: { label: 'Turbidity analyser', measure: 'Turbidity', units: ['NTU'], sim: null, ds: '0–400 NTU range band', acc_text: 'Accuracy not in the received files', extra: 'IS 10500: P2 above 1 NTU, P1 above 5 NTU' },
  RCA: { label: 'Residual chlorine analyser', measure: 'Residual chlorine', units: ['mg/L'], sim: null, ds: '0–20 ppm range band', acc_text: 'E+H analyser; datasheet is a scanned image', extra: 'Allowed band 0.2–1.0 mg/L (15.2)' },
  PHA: { label: 'pH analyser', measure: 'pH', units: ['pH'], sim: null, ds: '0–14 range band', acc_text: 'Accuracy not in the received files', extra: 'Allowed band 6.5–8.5 (15.2)' },
  CDS: { label: 'Chlorine dosing system', measure: 'Dosing rate', units: ['LPH'], sim: null, ds: '0–10 LPH range band', acc_text: 'Toschon CDS; datasheet is a scanned image', extra: 'Dose per m³ derived (Proposed)' },
  VLV: { label: 'Electrically operated valve (EOV / MOV / FCV)', measure: 'State', units: ['state'], sim: 'Model valve status where the model has the valve', ds: 'Not applicable', acc_text: '', extra: 'Open and close counts; FCV has no position feedback in the Jhansi list' },
  PUMP: { label: 'Pump (DI)', measure: 'Run status', units: ['state'], sim: 'Model pump schedule from the EPS', ds: 'Not applicable', acc_text: '', extra: 'Starts per day; today’s and total run hours' },
}
const IO = {
  BRL: 'UMPESL/24x7/INST-LIST/IOS/BE/BE/01 (Bareilly sheet)', LKP: 'UMPESL/24x7/INST-LIST/IOS/LKO/LMP/02 (Lakhimpur sheet)',
  FKB: 'UMPESL/24x7/KNP/FBD/INST-LIST/IOS/01 (Farrukhabad sheet)', ETW: 'UMPESL/24x7/KNP/ETW/INST-LIST/IOS/01 (ETAWAH sheet)', JHS: 'UMPESL/24x7/INST-LIST/IOS/JHS/JHS/01 (Jhansi I/O list) + M2 Final UI tags',
}
const L: Inst[] = []
const add = (x: Omit<Inst, 'id'>) => L.push({ id: `${x.ulb}:${x.tag}`, ...x })
// Tube well + OHT campus per ULB, as in the I/O lists (tag numbers kept).
const pumpOf = (code: string) => PUMP_DS.find(p => p.ulb_code === code)
for (const [code, ulb, oht] of [['ETW', 'ulb_etw', true], ['FKB', 'ulb_fkb', true], ['BRL', 'ulb_brl', false], ['LKP', 'ulb_lkp', true]] as const) {
  const site = 'TW1'; const sl = 'Tubewell - 1'; const doc = IO[code]; const ds = pumpOf(code); const duty = ds ? +(ds.duty_lpm * 0.06).toFixed(1) : 60; const head = ds?.head_m || 55
  add({ tag: 'HLT 001', ulb, site, site_label: sl, type: 'HLT', desc: 'Ground water level measurement', unit: 'm', lo: 0, hi: 20, range_text: 'I/O list: “2 PSI” (about 1.4 m of water); PRD 15.2: HLT 0–20 m', signal: '4-20 mA', doc, scada: 'LVL_2_380', flag: '“2 PSI” in the I/O list is about 1.4 m of water and looks wrong for a borewell; PRD 15.2 default HLT 0–20 m is used for the band.' })
  if (code !== 'LKP') add({ tag: 'NTU 001', ulb, site, site_label: sl, type: 'NTU', desc: 'Turbidity analysis at pump outlet', unit: 'NTU', lo: 0, hi: 400, range_text: '0-400 NTU', signal: '4-20 mA', doc, scada: 'TURBIDITY_380' })
  add({ tag: 'PIT 001', ulb, site, site_label: sl, type: 'PIT', desc: 'Pressure measurement at pump outlet', unit: 'bar', lo: 0, hi: 10, range_text: '0-10 BAR', signal: '4-20 mA', doc, scada: 'PMP_PRESSURE_380', model: `J-${code}-TW1`, outlet: 'pump', head })
  add({ tag: 'FIT 001', ulb, site, site_label: sl, type: 'FIT', desc: 'Flow measurement at pump outlet to OHT', unit: 'm³/h', lo: 0, hi: Math.round(duty * 2), range_text: 'Blank in the I/O list; meter size from the instrument datasheet', signal: '4-20 mA', doc, scada: 'EMF_1_380', model: `P-${code}-TW1-OUT`, outlet: 'pump', duty })
  if (code !== 'LKP') { add({ tag: 'RCA 001', ulb, site, site_label: sl, type: 'RCA', desc: 'Residual chlorine analysis after dosing', unit: 'mg/L', lo: 0, hi: 20, range_text: '0-20 ppm', signal: '4-20 mA', doc, scada: 'CHLORINE_380' })
    add({ tag: 'PHA 001', ulb, site, site_label: sl, type: 'PHA', desc: 'pH analysis after dosing', unit: 'pH', lo: 0, hi: 14, range_text: '0-14', signal: '4-20 mA', doc })
    add({ tag: 'CDS 001', ulb, site, site_label: sl, type: 'CDS', desc: 'Chlorine dosing in line to CWR / OHT', unit: 'LPH', lo: 0, hi: 10, range_text: '0-10 LPH', signal: '4-20 mA (PID type)', doc, duty }) }
  add({ tag: 'Pump 001', ulb, site, site_label: sl, type: 'PUMP', desc: 'Submersible pump, pumping water to CWR / OHT', unit: 'state', lo: 0, hi: 1, range_text: 'DI: run, trip, auto/manual, local/remote (Modbus)', signal: 'DI 4 / DO 2', doc, scada: 'PMP_RUN_FBK_380 · PMP_TRP_FBK_380 · PMP_RUN_HR_380 · PMP_TODAY_RUN_HR_380', model: `PU-${code}-TW1` })
  add({ tag: 'EOV 002', ulb, site, site_label: sl, type: 'VLV', valve: 'EOV', desc: 'Main valve at pump outlet to CWR / OHT', unit: 'state', lo: 0, hi: 2, range_text: 'DI: open, closed, trip, local/remote', signal: 'DI 4 / DO 2 (24 V DC)', doc, scada: 'VLV_1_OPN_FBK_380 · VLV_1_CLS_FBK_380 · VLV_1_TRIP_FBK_380 · VLV_1_L_R_FBK_380', model: `V-${code}-TW1` })
  if (oht) { const os = 'OHT1'; const ol = 'OHT Campus'
    add({ tag: 'RLT 101', ulb, site: os, site_label: ol, type: 'RLT', desc: 'Measurement of water level in OHT', unit: 'm', lo: 0, hi: 10, range_text: code === 'FKB' ? 'Blank in the I/O list; 0-10 M used (Lakhimpur sheet)' : '0-10 M', signal: '4-20 mA', doc, scada: 'LVL_1_380', model: `T-${code}-OHT1` })
    add({ tag: 'FIT 101', ulb, site: os, site_label: ol, type: 'FIT', desc: code === 'LKP' ? 'Flow measurement at DMA 1' : 'Flow measurement at OHT outlet', unit: 'm³/h', lo: 0, hi: 250, range_text: 'Blank in the I/O list', signal: '4-20 mA', doc, scada: 'EMF_2_380', model: `P-${code}-OHT1-OUT`, outlet: 'oht', duty: 120 })
    add({ tag: 'PIT 101', ulb, site: os, site_label: ol, type: 'PIT', desc: code === 'LKP' ? 'Pressure measurement at DMA 1' : 'Pressure at OHT outlet (the I/O list says “Flow Measurement”)', unit: 'bar', lo: 0, hi: 10, range_text: '0-10 BAR', signal: '4-20 mA', doc, model: `J-${code}-DMA1`, outlet: 'dma' })
    add({ tag: 'RCA 101', ulb, site: os, site_label: ol, type: 'RCA', desc: 'Residual chlorine analysis at OHT outlet', unit: 'mg/L', lo: 0, hi: 20, range_text: '0-20 ppm', signal: '4-20 mA', doc })
    if (code === 'LKP') add({ tag: 'FCV 101', ulb, site: os, site_label: ol, type: 'VLV', valve: 'FCV', desc: 'Flow control valve, DMA 1 (open/close only)', unit: 'state', lo: 0, hi: 2, range_text: 'DI 4 (24 V DC); no position feedback', signal: 'DI 4', doc, model: `V-${code}-FCV101` }) }
}
// Jhansi: the live tags already shown on the M2 SCADA pages (TW-3, OHT-7, DMA-03, CWR, TW-7) keep their IDs.
const J = (tag: string, type: IType, site: string, sl: string, desc: string, unit: string, lo: number, hi: number, x: Partial<Inst> = {}) =>
  add({ tag, ulb: 'ulb_jhs', site, site_label: sl, type, desc, unit, lo, hi, range_text: `${lo}–${hi} ${unit}`, signal: type === 'PUMP' || type === 'VLV' ? 'DI' : '4-20 mA', doc: IO.JHS, live_tag: tagById.has(tag) ? tag : undefined, ...x })
J('PIT 301', 'PIT', 'TW3', 'TW-3 Lahargird', 'Delivery pressure', 'm', 0, 102, { outlet: 'pump', head: 18.6, model: 'J-JHS-TW3', range_text: '0–10 bar (shown in m head)' })
J('FIT 302', 'FIT', 'TW3', 'TW-3 Lahargird', 'Delivery flow', 'm³/h', 0, 600, { outlet: 'pump', duty: 412, model: 'P-JHS-TW3-OUT' })
J('HLT 303', 'HLT', 'TW3', 'TW-3 Lahargird', 'Ground water level', 'm', 0, 20, { flag: 'Jhansi I/O list gives no HLT range; PRD 15.2 default 0–20 m used.' })
J('NTU 304', 'NTU', 'TW3', 'TW-3 Lahargird', 'Turbidity', 'NTU', 0, 400)
J('RCA 305', 'RCA', 'TW3', 'TW-3 Lahargird', 'Residual chlorine', 'mg/L', 0, 20)
J('Pump 001.RUN', 'PUMP', 'TW3', 'TW-3 Lahargird', 'Pump 001 run feedback', 'state', 0, 1, { model: 'PU-JHS-TW3' })
J('EOV 306', 'VLV', 'TW3', 'TW-3 Lahargird', 'Outlet valve to OHT-7', 'state', 0, 2, { valve: 'EOV', model: 'V-JHS-TW3' })
J('LIT 701', 'RLT', 'OHT7', 'OHT-7 Civil Lines', 'OHT level (tag kept as LIT)', 'm', 0, 10, { model: 'T-JHS-OHT7' })
J('FIT 703', 'FIT', 'OHT7', 'OHT-7 Civil Lines', 'Outlet flow', 'm³/h', 0, 400, { outlet: 'oht', duty: 231, model: 'P-JHS-OHT7-OUT' })
J('PIT 331', 'PIT', 'DMA3', 'DMA-03 inlet', 'Inlet pressure', 'm', 0, 102, { outlet: 'dma', model: 'J-JHS-DMA3', range_text: '0–10 bar (shown in m head)' })
J('FIT 332', 'FIT', 'DMA3', 'DMA-03 inlet', 'Inlet flow', 'm³/h', 0, 200, { outlet: 'oht', duty: 96, model: 'P-JHS-DMA3-IN' })
J('FCV 335', 'VLV', 'DMA3', 'DMA-03 inlet', 'Flow control valve (no position feedback)', 'state', 0, 2, { valve: 'FCV', model: 'V-JHS-DMA3' })
J('LIT 901', 'RLT', 'CWR', 'CWR Lahargird', 'CWR level', 'm', 0, 6, { model: 'T-JHS-CWR' })
J('PIT 701', 'PIT', 'TW7', 'TW-7 Pichhore', 'Delivery pressure (PLC not sending)', 'm', 0, 102, { outlet: 'pump', head: 20 })
export const INSTRUMENTS = L
export const instById = new Map(L.map(x => [x.id, x]))
/** Find by full id or by bare tag (live values on the SCADA pages carry the bare tag). */
export function findInst(idOrTag: string, ulb?: string): Inst | undefined { return instById.get(idOrTag) || L.find(x => x.tag === idOrTag && (!ulb || x.ulb === ulb)) || L.find(x => x.tag === idOrTag) || (idOrTag.startsWith('Pump 001') ? instById.get('ulb_jhs:Pump 001.RUN') : undefined) }

// ---------------------------------------------------------------- deterministic value model
const IST = 5.5 * 3600e3
const hr = (ms: number) => (((ms + IST) / 3600e3) % 24 + 24) % 24
const hsh = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
function noise(id: string, s: number, period: number) { const k = Math.floor(s / period); const f = s / period - k; const a = hsh(id + k) * 2 - 1, b = hsh(id + (k + 1)) * 2 - 1; const sm = f * f * (3 - 2 * f); return a + (b - a) * sm }
const D = (iso: string) => Date.parse(iso)
export const OUTAGE: [number, number] = [D('2026-12-07T07:40:00Z'), D('2026-12-07T10:10:00Z')] // 13:10–15:40 IST
export const LATE: [number, number] = [D('2026-12-07T20:30:00Z'), D('2026-12-07T21:15:00Z')] // 08-12 02:00–02:45 IST
const TRIP: [number, number] = [D('2026-12-08T01:50:00Z'), D('2026-12-08T02:30:00Z')] // 08-12 07:20–08:00 IST, pump trip
/** Supply cycle: pumps run 05:00–10:00 and 16:00–21:00 IST (start shifted a few minutes per site). */
export function pumpOn(key: string, ms: number, faults?: Faults) { const h = hr(ms) - hsh(key) * 0.3; if (ms >= TRIP[0] && ms < TRIP[1] && key.includes('ETW')) return false
  if (faults?.plc_stop && key.includes('ETW') && ms >= faults.plc_stop) return true
  return (h >= 5 && h < 10) || (h >= 16 && h < 21) }
/** Demand shape 0.3 (night minimum 02:00–04:00) … 1 (morning and evening peaks). */
export function demand(ms: number) { const h = hr(ms); const g = (c: number, w: number) => Math.exp(-((h - c) ** 2) / (2 * w * w)); return Math.min(1, 0.3 + 0.7 * g(7.5, 1.6) + 0.6 * g(19, 1.4) + 0.25 * g(13, 2.5)) }
export interface Faults { pf_drop?: number; unbalance?: number; low_flow?: number; plc_stop?: number }
const isETWpump = (i: Inst) => i.ulb === 'ulb_etw' && i.site === 'TW1'
/** Clean (noise-free) profile: what the model would expect. */
export function clean(i: Inst, ms: number, f?: Faults): number {
  const on = pumpOn(i.ulb + i.site, ms, f)
  if (i.live_tag && i.type !== 'PUMP') return expectedAt(tagById.get(i.live_tag)!, ms)
  switch (i.type) {
    case 'FIT': return i.outlet === 'pump' ? (on ? (i.duty || 60) * (isETWpump(i) && f?.low_flow && ms >= f.low_flow ? 0.6 : 0.98) : 0) : (i.duty || 100) * (0.35 + 0.65 * demand(ms))
    case 'PIT': { const base = i.outlet === 'pump' ? (on ? (i.head || 55) / 10.197 : 0.3) : 2.55 - 0.75 * demand(ms); return i.unit === 'm' ? base * 10.197 * (i.head && i.head < 30 ? 0.33 : 1) : base }
    case 'RLT': return i.lo + (i.hi - i.lo) * (0.55 + 0.25 * Math.sin(2 * Math.PI * (hr(ms) - 9) / 24) - 0.08 * demand(ms))
    case 'HLT': return on ? 8.6 : 12.1
    case 'NTU': return 0.7
    case 'RCA': return 0.45
    case 'PHA': return 7.3
    case 'CDS': return on ? 1.4 : 0
    case 'VLV': return i.valve === 'FCV' ? (hr(ms) >= 1 && hr(ms) < 1.5 ? 0 : 1) : on ? 1 : 0
    case 'PUMP': return on ? 1 : 0
  }
}
/** Received value (null inside a data gap). */
export function liveAt(i: Inst, ms: number, f?: Faults): number | null {
  if (ms >= OUTAGE[0] && ms < OUTAGE[1] && i.ulb !== 'ulb_jhs') return null
  if (f?.plc_stop && i.ulb === 'ulb_etw' && i.site === 'TW1' && ms >= f.plc_stop) return null
  if (i.live_tag) { const t = tagById.get(i.live_tag)!; const age = teleAge(t, ms); if (t.kind === 'stale' || t.kind === 'dead') { /* data stops at the last received point */ const last = ms - age * 1000; if (ms > last + 5000) return null }
    if (i.type === 'PUMP') return pumpOn(i.ulb + i.site, ms) ? 1 : 0
    return teleValue(t, ms) }
  if (i.type === 'VLV' || i.type === 'PUMP') { if (ms >= TRIP[0] && ms < TRIP[1] && i.ulb === 'ulb_etw' && i.site === 'TW1') return i.type === 'VLV' ? 2 : 0; return clean(i, ms, f) }
  const s = ms / 1000; const span = i.hi - i.lo; const c = clean(i, ms, f)
  switch (i.type) {
    case 'FIT': return c === 0 ? 0 : Math.max(0, c * (1 + 0.04 * noise(i.id, s, 900) + 0.01 * noise(i.id + 'f', s, 60)))
    case 'PIT': return Math.max(0, c * (1 + 0.05 * noise(i.id, s, 1200) + 0.01 * noise(i.id + 'f', s, 60)))
    case 'RLT': return Math.min(i.hi, Math.max(i.lo, c + span * 0.02 * noise(i.id, s, 1800)))
    case 'HLT': return c + 0.25 * noise(i.id, s, 3600)
    case 'NTU': { const spike = ms >= D('2026-12-06T08:30:00Z') && ms < D('2026-12-06T09:40:00Z') ? 0.9 : 0; return Math.max(0.1, c + 0.22 * noise(i.id, s, 1800) + spike) }
    case 'RCA': { const dip = ms >= D('2026-12-05T20:30:00Z') && ms < D('2026-12-05T22:30:00Z') ? -0.3 : 0; return Math.max(0, c + 0.12 * noise(i.id, s, 1800) + dip) }
    case 'PHA': return c + 0.15 * noise(i.id, s, 3600)
    case 'CDS': return c === 0 ? 0 : c * (1 + 0.05 * noise(i.id, s, 600))
  }
  return c
}
export function qualityAt(i: Inst, ms: number, v: number | null): Quality { if (v === null) return 'bad'; if (ms >= LATE[0] && ms < LATE[1]) return 'late'; if (i.type !== 'VLV' && i.type !== 'PUMP' && (v < i.lo || v > i.hi)) return 'suspect'; return 'good' }
/** Manual readings (kept apart from received values, TP-06, TP-24): daily 09:00 IST dip reading on OHT levels. */
export function manualReadings(i: Inst, from: number, to: number): { t: number; v: number }[] {
  if (i.type !== 'RLT') return []; const out: { t: number; v: number }[] = []; const day = 86400e3
  for (let d = Math.floor((from + IST) / day) * day - IST + 9 * 3600e3; d <= to; d += day) if (d >= from) out.push({ t: d, v: +(clean(i, d) + 0.12).toFixed(2) })
  return out
}

// ---------------------------------------------------------------- aggregation (M2-06, SRS-M2-006)
export type Agg = 'raw' | '1min' | '15min' | 'hour'
export const AGG_LABEL: Record<Agg, string> = { raw: 'Raw values (demo samples every 30 s)', '1min': '1-minute aggregates (mean, with min–max envelope)', '15min': '15-minute aggregates (mean, with min–max envelope)', hour: 'Hourly aggregates (mean, with min–max envelope)' }
export function aggFor(spanMs: number): Agg { const h = spanMs / 3600e3; return h <= 6 ? 'raw' : h <= 48 ? '1min' : h <= 30 * 24 ? '15min' : 'hour' }
const STEP: Record<Agg, number> = { raw: 30e3, '1min': 60e3, '15min': 900e3, hour: 3600e3 }
export interface Pt { t: number; v: number | null; min?: number; max?: number; q: Quality }
export function series(fn: (ms: number) => number | null, q: (ms: number, v: number | null) => Quality, from: number, to: number, agg = aggFor(to - from)): Pt[] {
  const step = STEP[agg]; const out: Pt[] = []; const sub = agg === 'raw' ? 1 : 4
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
    if (sub === 1) { const v = fn(t); out.push({ t, v, q: q(t, v) }); continue }
    let s = 0, n = 0, mn = Infinity, mx = -Infinity
    for (let k = 0; k < sub; k++) { const v = fn(t + (k * step) / sub); if (v === null) continue; s += v; n++; mn = Math.min(mn, v); mx = Math.max(mx, v) }
    const v = n ? s / n : null; out.push({ t, v, min: n ? mn : undefined, max: n ? mx : undefined, q: q(t, v) })
  }
  return out
}
export const SIM_RUN = (ulb: string) => ({ model: `${ulb === 'ulb_jhs' ? 'JHS' : ulb.slice(4).toUpperCase()}-net v${ulb === 'ulb_jhs' ? 3 : 1}`, run: 'EPS-2026-12-09 06:00 IST (48 h)' })
