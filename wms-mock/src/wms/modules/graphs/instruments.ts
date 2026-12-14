// Graph set per instrument type (BA prompt v1.2 §8.2). Tag numbers follow the mock's SCADA tags (M2 Final UI kit) and
// the I/O-list prefixes (FIT, PIT, RLT/LIT, HLT, NTU, RCA, PHA, CDS, MOV/FCV, pump DI); ranges from the instrument
// datasheets / I/O lists as quoted in the prompt. Demo series: daily supply cycle, night minimum, pump starts, an outage gap.
import { TAGS, tagById, valueAt, type TagDef } from '@mock/telemetry'
import { now } from '@mock/db'
import { RUN_START, RUN_END } from '../dtw/twin'
import { pumpOn } from './equipment'
import type { Ref, Band } from './TagChart'
import { twinLive } from '../dtw/twin'

export type InstType = 'FIT' | 'PIT' | 'RLT' | 'HLT' | 'NTU' | 'RCA' | 'PHA' | 'CDS' | 'VALVE' | 'PUMP' | 'ELEC' | 'TOT'
export interface InstDef { type: InstType; label: string; unit: string; range: [number, number] | null; rangeNote: string; model: 'node' | 'pipe' | 'tank' | 'valve' | 'pump' | null; modelNote: string; refs: Ref[]; bands: Band[]; extra: string }
export const INSTRUMENT_TYPES: Record<InstType, InstDef> = {
  FIT: { type: 'FIT', label: 'Electromagnetic flow transmitter', unit: 'm³/h', range: [0, 1500], rangeNote: 'Siemens FIT datasheet range, accuracy ±0.5 %', model: 'pipe', modelNote: 'Model pipe flow at the linked pipe (M4-35, M4-26)', refs: [], bands: [], extra: 'Night-flow window 01:00–04:00 (MNF, M5); daily volume bars from the totaliser; a reversed totaliser is flagged' },
  TOT: { type: 'TOT', label: 'Flow totaliser', unit: 'm³', range: null, rangeNote: '', model: null, modelNote: 'Not available – totalisers are not modelled', refs: [], bands: [], extra: 'Daily volume = difference of the totaliser over the day (never edited, SEC-19)' },
  PIT: { type: 'PIT', label: 'Pressure transmitter', unit: 'm', range: [0, 102], rangeNote: '0–10 bar (≈ 0–102 m head), Siemens PIT datasheet', model: 'node', modelNote: 'Model node pressure (M4-35)', refs: [{ y: 21, label: '21 m terminal-pressure target', tone: 'target' }], bands: [], extra: '21 m terminal pressure target; CPP/AZP target' },
  RLT: { type: 'RLT', label: 'Radar level transmitter (OHT / CWR)', unit: 'm', range: [0, 10], rangeNote: '0–10 m, Siemens radar datasheet', model: 'tank', modelNote: 'Simulated tank level from the 6–48 h EPS (M4-24, M4-26)', refs: [{ y: 1, label: 'LL 10 %', tone: 'alarm' }, { y: 2, label: 'L 20 %', tone: 'limit' }, { y: 9, label: 'H 90 %', tone: 'limit' }, { y: 10, label: 'HH 100 %', tone: 'alarm' }], bands: [], extra: 'LL 10 / L 20 / H 90 / HH 100 % of the 10 m tank; days-to-empty (TP-13)' },
  HLT: { type: 'HLT', label: 'Hydrostatic level transmitter (tube well)', unit: 'm', range: [0, 20], rangeNote: '0–20 m per PRD 15.2 (BA prompt v1.6 §8.3; replaces the I/O-list "2 PSI", D-106)', model: null, modelNote: 'Not available – wells are not in the model', refs: [], bands: [], extra: 'Drawdown while the pump runs vs rest level' },
  NTU: { type: 'NTU', label: 'Turbidity analyser', unit: 'NTU', range: [0, 400], rangeNote: '0–400 NTU', model: null, modelNote: 'Not available – water quality is not modelled', refs: [{ y: 1, label: 'IS 10500: P2 above 1 NTU', tone: 'alarm' }, { y: 5, label: 'P1 above 5 NTU', tone: 'limit' }], bands: [], extra: 'IS 10500 lines' },
  RCA: { type: 'RCA', label: 'Residual chlorine analyser', unit: 'mg/L', range: [0, 20], rangeNote: '0–20 ppm, E&H RCA datasheet', model: null, modelNote: 'Not available – chlorine decay is not in PRD v2.4.1', refs: [], bands: [{ lo: 0.2, hi: 1.0, label: 'Allowed 0.2–1.0 mg/L', tone: 'ok' }], extra: 'Allowed band 0.2–1.0 mg/L' },
  PHA: { type: 'PHA', label: 'pH analyser', unit: 'pH', range: [0, 14], rangeNote: '0–14', model: null, modelNote: 'Not available', refs: [], bands: [{ lo: 6.5, hi: 8.5, label: 'Allowed 6.5–8.5', tone: 'ok' }], extra: 'Allowed band 6.5–8.5' },
  CDS: { type: 'CDS', label: 'Chlorine dosing system', unit: 'LPH', range: [0, 10], rangeNote: '0–10 LPH, Toschon CDS datasheet', model: null, modelNote: 'Not available', refs: [], bands: [], extra: 'Flow on a second axis; dose per m³ derived (Proposed)' },
  VALVE: { type: 'VALVE', label: 'Electrically operated valve (MOV / FCV)', unit: 'state', range: null, rangeNote: 'Not applicable', model: 'valve', modelNote: 'Model valve status where the model has the valve', refs: [], bands: [], extra: 'Open/close counts; the FCV has no position feedback in the Jhansi list' },
  PUMP: { type: 'PUMP', label: 'Pump (DI)', unit: 'run', range: null, rangeNote: 'Not applicable', model: 'pump', modelNote: 'Model pump schedule from the EPS', refs: [], bands: [], extra: 'Starts per day; today’s and total run hours' },
  ELEC: { type: 'ELEC', label: 'Electrical (V, I, kW)', unit: '', range: null, rangeNote: '', model: null, modelNote: 'See the three graphs for electrical equipment (§8.3)', refs: [], bands: [], extra: 'Live, Simulated and Datasheet side by side' },
}
export function typeOf(id: string): InstType {
  if (/\.TOT$/.test(id)) return 'TOT'
  if (/^Pump|\.RUN$|^PMP_|^RUN /.test(id)) return 'PUMP'
  if (/\.I[RYB]$|^VOLTAGE|^CURRENT|^FREQUENCY|^VFD_|^DG_/.test(id)) return 'ELEC'
  const p = id.split(/[ _]/)[0].toUpperCase()
  if (p === 'LIT' || p === 'RLT') return 'RLT'
  if (p === 'MOV' || p === 'FCV' || p === 'ZSO') return 'VALVE'
  return (['FIT', 'PIT', 'HLT', 'NTU', 'RCA', 'PHA', 'CDS'].includes(p) ? p : 'FIT') as InstType
}
/** Extra demo tags so every instrument type in §8.2 has graphs (Jhansi WTP and DMA-03). */
const X = (id: string, unit: string, base: number, dec: number, lo: number, hi: number, site: string, label: string): TagDef => ({ id, unit, base, dec, lo, hi, site, label, interval_s: 5 })
export const EXTRA_TAGS: TagDef[] = [X('PIT 336', 'm', 19.6, 1, 17, 23, 'DMA3', 'AZP pressure (twin sensor)'), X('PIT 339', 'm', 16.8, 1, 14, 20, 'DMA3', 'CPP pressure (twin sensor)'), X('PHA 106', 'pH', 7.4, 2, 7.1, 7.7, 'WTP', 'Treated water pH'), X('CDS 107', 'LPH', 3.6, 2, 2.8, 4.4, 'WTP', 'Chlorine dosing'), X('MOV 311', 'state', 1, 0, 0, 1, 'DMA3', 'DMA-03 inlet MOV'), X('FCV 330', 'state', 1, 0, 0, 1, 'DMA3', 'DMA-03 FCV (no position feedback)')]
export const ALL_TAGS: TagDef[] = [...TAGS, ...EXTRA_TAGS]
export const tagDef = (id: string) => tagById.get(id) || EXTRA_TAGS.find(t => t.id === id)
const DAY = 864e5
/** Live sample with the demo story applied: outage gap (08-12 14:00–14:50 on every tag), stale tags greyed, valve/pump states. */
export function liveSample(id: string, t: number): { v: number | null; q: 'good' | 'late' | 'suspect' | 'gap' } {
  // Twin sensors (FIT 332, PIT 336, PIT 339 …) read the twin's live series, so SCADA and the twin agree (D-42).
  if (t <= now()) { const tw = twinLive(id, t); if (tw) return tw }
  const tag = tagDef(id); if (!tag || t > now()) return { v: null, q: 'gap' }
  const m = ((t / 60e3 + 330) % 1440 + 1440) % 1440
  const d0 = Date.UTC(2026, 11, 8, 8, 30) // 08-12-2026 14:00 IST
  if (t >= d0 && t < d0 + 50 * 60e3) return { v: null, q: 'gap' }
  if (tag.kind === 'stale' && t > now() - 7300e3) return { v: null, q: 'gap' }
  const typ = typeOf(id)
  if (typ === 'PUMP') return { v: pumpOn(t) ? 1 : 0, q: 'good' }
  if (typ === 'VALVE') return { v: id === 'FCV 330' ? 1 : (m >= 290 && m < 610) || (m >= 980 && m < 1270) ? 1 : 0, q: 'good' }
  let v = valueAt(tag, t)
  if (typ === 'FIT' || typ === 'CDS') v = v * (0.35 + 0.65 * (pumpOn(t) ? 1 : 0.25)) // supply cycle + night minimum
  if (typ === 'PIT') v = v * (pumpOn(t) ? 1 : 0.62)
  if (typ === 'ELEC' && !pumpOn(t)) v = 0
  const late = t > now() - 3 * 3600e3 && t < now() - 2.5 * 3600e3 && id === 'FIT 332'
  return { v: +v.toFixed(tag.dec), q: late ? 'late' : 'good' }
}
/** Model counterpart for a tag (Graph 2), only inside the run horizon of R-JHS-0412 (08-12 06:00 to 10-12 06:00 IST). */
export function modelSample(id: string, t: number): number | null {
  const typ = typeOf(id); const tag = tagDef(id); if (!tag || t < RUN_START || t > RUN_END) return null
  const def = INSTRUMENT_TYPES[typ]; if (!def.model) return null
  if (typ === 'PUMP') return pumpOn(t + 5 * 60e3) ? 1 : 0
  if (typ === 'VALVE') return id === 'FCV 330' ? 1 : null
  const s = t / 1000; const span = tag.hi - tag.lo
  const v = tag.base + Math.sin((s / 86400) * 2 * Math.PI - 1.15) * span * 0.24
  return +(typ === 'FIT' ? v * (0.35 + 0.65 * (pumpOn(t) ? 1 : 0.25)) : typ === 'PIT' ? v * (pumpOn(t) ? 1 : 0.64) : v).toFixed(tag.dec)
}
export function dailyVolumes(id: string, days = 7) { const out: [number, number | null][] = []; const d0 = Math.floor((now() + 330 * 60e3) / DAY) * DAY - 330 * 60e3; for (let i = days; i >= 1; i--) { const t = d0 - i * DAY; let sum = 0; for (let k = 0; k < 96; k++) { const r = liveSample(id.replace('.TOT', ''), t + k * 900e3); sum += (r.v || 0) / 4 } out.push([t + 12 * 3600e3, Math.round(sum)]) } return out }
