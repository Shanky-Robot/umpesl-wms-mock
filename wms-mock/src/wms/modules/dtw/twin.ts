// Digital Twin data layer (BA prompt v1.2 §10). Model values come from the precomputed 48 h EPS runs
// (scripts/make-twin-data.mjs → data/twin.json); Live values are deterministic demo telemetry for the twin sensors;
// Forecast values are precomputed demo series (no Prophet/ARIMA in the browser). All values are demo values.
import { now } from '@mock/db'
import { v12, READY_DAYS, type RunId } from '@mock/v12'
import { tagId, tagRec } from '@mock/master'

export const IST = 330 * 60e3
const istMs = (y: number, mo: number, d: number, hh = 0, mm = 0) => Date.UTC(y, mo - 1, d, hh, mm) - IST
export const RUN_START = istMs(2026, 12, 8, 6, 0)
export const RUN_END = RUN_START + 48 * 3600e3
/** The one story that ties the twin pages together (§10.5). */
export const BURST = { at: istMs(2026, 12, 8, 2, 40), isolated: istMs(2026, 12, 8, 12, 46), dma: 'DMA-03', alarm: 'ALM-JHS-2208', loss: 'LE-JHS-0412', drop_m: 4.1, flow_pct: 38, volume_m3: 312 }
export const RUNS: Record<RunId, { model: string; version: string; approved: string; label: string }> = {
  'R-JHS-0412': { model: 'JHS v3', version: 'v3', approved: '02-12-2026', label: 'R-JHS-0412 · model JHS v3 · 48 h EPS · 15 min' },
  'R-JHS-0398': { model: 'JHS v2', version: 'v2', approved: '14-11-2026', label: 'R-JHS-0398 · model JHS v2 · 48 h EPS · 15 min (older run)' },
}
let cache: Promise<{ twin: any; gis: any }> | null = null
export function loadTwin() {
  if (!cache) cache = Promise.all([import('./data/twin.json'), import('../ghm/data/jhansi.json')]).then(([t, g]) => ({ twin: (t as any).default || t, gis: (g as any).default || g }))
  return cache
}

export type SensorKind = 'pressure' | 'flow' | 'level'
/** `base` is the tag ID in the base master register; `tag` is its current ID (an approved tag sheet can re-map it). */
export interface Sensor { base: string; readonly tag: string; label: string; dma: string; kind: SensorKind; unit: string; node?: string; link?: string; tank?: string; readonly site: string }
const S = (base: string, o: Omit<Sensor, 'base' | 'tag' | 'site'>): Sensor => ({ base, ...o, get tag() { return tagId(base) }, get site() { return tagRec(base)?.site || '—' } })
/** Twin sensors (live tags mapped to model elements, M4-35), read from the master register (D-41). Node choice: AZP =
 *  median modelled pressure in the DMA, CPP = lowest (critical point); inlet flow meters sit on the DMA flow-control
 *  valves FCV&FM-0n of the delivered model. DMA-03 inlet flow is FIT 332 (was FIT 330; BA decision 13-12-2026, D-42). */
export const SENSORS: Sensor[] = [
  S('PIT 216', { label: 'DMA-01 AZP pressure', dma: 'DMA-01', kind: 'pressure', unit: 'm', node: 'J-206' }),
  S('PIT 226', { label: 'DMA-02 AZP pressure', dma: 'DMA-02', kind: 'pressure', unit: 'm', node: 'J-140' }),
  S('PIT 336', { label: 'DMA-03 AZP pressure', dma: 'DMA-03', kind: 'pressure', unit: 'm', node: 'J-368' }),
  S('PIT 339', { label: 'DMA-03 CPP pressure', dma: 'DMA-03', kind: 'pressure', unit: 'm', node: 'J-451' }),
  S('FIT 101', { label: 'DMA-01 inlet flow', dma: 'DMA-01', kind: 'flow', unit: 'm³/h', link: 'FCV&FM-01' }),
  S('FIT 102', { label: 'DMA-02 inlet flow', dma: 'DMA-02', kind: 'flow', unit: 'm³/h', link: 'FCV&FM-02' }),
  S('FIT 332', { label: 'DMA-03 inlet flow', dma: 'DMA-03', kind: 'flow', unit: 'm³/h', link: 'FCV&FM-03' }),
  S('LIT 101', { label: 'OHT level', dma: '—', kind: 'level', unit: 'm', tank: 'OHT' }),
]
/** Twin sensor for a tag (current ID or any alias, e.g. FIT 330). */
export const sensorFor = (id: string) => { const r = tagRec(id); return SENSORS.find(s => s.base === id || (r && tagRec(s.base) === r)) }
let loaded: any = null
/** Live value of a twin sensor for pages that read tags synchronously (SCADA engine, tag graphs): the same series the
 *  twin shows, so SCADA and the twin agree (D-42). null until the precomputed twin data has loaded. */
export function twinLive(id: string, t: number) { const s = sensorFor(id); if (!s) return null; if (!loaded) { loadTwin().then(d => { loaded = d.twin }); return null } return liveAt(loaded, s, t) }

const h32 = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
const noise = (id: string, tSec: number, period: number) => { const k = Math.floor(tSec / period), f = tSec / period - k; const a = h32(id + k) * 2 - 1, b = h32(id + (k + 1)) * 2 - 1; const s = f * f * (3 - 2 * f); return a + (b - a) * s }

/** Model value of a sensor at time t from a run (hourly arrays, 15-min for tanks), linear interpolation. null outside the horizon. */
export function modelAt(twin: any, s: Sensor, t: number, run: RunId = v12().run): number | null {
  if (t < RUN_START || t > RUN_END) return null
  const r = twin.runs[run]; const hf = (t - RUN_START) / 3600e3
  const arr: (number | null)[] | undefined = s.node ? r.pressure[s.node] : s.link ? (twin.runs['R-JHS-0412'].flow[s.link] || []).map((v: number) => Math.abs(v) * 3.6) : undefined
  if (s.tank) { const lv = r.tank_level[s.tank]; const q = (t - RUN_START) / 900e3; const i = Math.floor(q); const a = lv[i], b = lv[Math.min(i + 1, lv.length - 1)]; return a == null ? null : +(a + (b - a) * (q - i)).toFixed(2) }
  if (!arr) return null
  const i = Math.floor(hf); const a = arr[i], b = arr[Math.min(i + 1, arr.length - 1)]
  if (a == null || b == null) return null
  const v = a + (b - a) * (hf - i)
  return +(run === 'R-JHS-0398' && s.link ? v * 0.97 : v).toFixed(s.kind === 'flow' ? 0 : 2)
}
/** Live value (demo telemetry). Diurnal shape follows the model pattern; the burst lowers DMA-03 pressure and raises
 *  its inlet flow from 02:40 to 12:46 on 08-12-2026; "Inject model drift" lowers PIT 339 by 4.5 m for the last 6 h.
 *  A 45-minute outage on FIT 102 (09-12 03:00–03:45) shows as a gap. */
export function liveAt(twin: any, s: Sensor, t: number): { v: number | null; q: 'good' | 'late' | 'gap' } {
  if (t > now()) return { v: null, q: 'gap' }
  if (s.base === 'FIT 102' && t >= istMs(2026, 12, 9, 3, 0) && t < istMs(2026, 12, 9, 3, 45)) return { v: null, q: 'gap' }
  const late = s.base === 'PIT 226' && t >= istMs(2026, 12, 9, 9, 0) && t < istMs(2026, 12, 9, 9, 30)
  // Base: the model value of the same clock time (the run covers 08-12 06:00 to 10-12 06:00; earlier times reuse day 1).
  let tm = t; while (tm < RUN_START) tm += 24 * 3600e3
  while (tm > RUN_END) tm -= 24 * 3600e3
  const m = modelAt(twin, s, tm, 'R-JHS-0412') ?? 0
  const sec = t / 1000; let v = m
  if (s.kind === 'pressure') v = m + 0.25 * (h32(s.base) * 2 - 1) + 0.45 * noise(s.base, sec, 1200)
  if (s.kind === 'flow') v = m * (1 + 0.04 * noise(s.base, sec, 1800))
  if (s.kind === 'level') v = m + 0.05 * noise(s.base, sec, 1800)
  const inBurst = t >= BURST.at && t < BURST.isolated && s.dma === BURST.dma
  if (inBurst) { const ramp = Math.min(1, (t - BURST.at) / 600e3); if (s.kind === 'pressure') v -= (s.base === 'PIT 339' ? 4.6 : 4.1) * ramp; if (s.kind === 'flow') v *= 1 + 0.38 * ramp }
  if (v12().drift && s.base === 'PIT 339' && t > now() - 6 * 3600e3) v -= 4.5
  return { v: +v.toFixed(s.kind === 'flow' ? 0 : 2), q: late ? 'late' : 'good' }
}
export interface Health { s: Sensor; live: number | null; model: number | null; residual: number | null; ok: boolean | null; driftH: number; trend: (number | null)[] }
/** Model health per sensor at time t: residual = live − model; drift when outside tolerance for ≥ 2 h (Proposed rule). */
export function health(twin: any, t = now()): Health[] {
  const tol = v12().tolerance_m
  return SENSORS.map(s => {
    const trend: (number | null)[] = []
    for (let k = 23; k >= 0; k--) { const tt = t - k * 3600e3; const L = liveAt(twin, s, tt).v, M = modelAt(twin, s, tt); trend.push(L == null || M == null ? null : +(L - M).toFixed(2)) }
    const L = liveAt(twin, s, t).v, M = modelAt(twin, s, t); const res = L == null || M == null ? null : +(L - M).toFixed(2)
    const lim = s.kind === 'pressure' || s.kind === 'level' ? (s.kind === 'level' ? 0.5 : tol) : Math.max(15, (M || 0) * 0.12)
    let driftH = 0; for (let k = trend.length - 1; k >= 0; k--) { const r = trend[k]; if (r != null && Math.abs(r) > lim) driftH++; else break }
    return { s, live: L, model: M, residual: res, ok: res == null ? null : Math.abs(res) <= lim, driftH, trend }
  })
}
export const agreementPct = (h: Health[]) => { const v = h.filter(x => x.ok != null); return v.length ? Math.round(100 * v.filter(x => x.ok).length / v.length) : null }

// ── Demand forecast (TP-12, EXP) ─────────────────────────────────────────────────────────────
export const ULB_DEMAND: Record<string, { name: string; base: number; dmas: [string, number][] }> = {
  ulb_jhs: { name: 'Jhansi', base: 41.8, dmas: [['DMA-01', 2.9], ['DMA-02', 3.4], ['DMA-03', 3.9]] },
  ulb_lkp: { name: 'Lakhimpur', base: 14.6, dmas: [['DMA-01', 2.2], ['DMA-02', 2.6]] },
  ulb_etw: { name: 'Etawah', base: 19.2, dmas: [['DMA-01', 3.1], ['DMA-02', 2.8]] },
  ulb_brl: { name: 'Bareilly', base: 58.4, dmas: [['DMA-01', 4.2], ['DMA-02', 3.8]] },
  ulb_fkb: { name: 'Farrukhabad', base: 16.9, dmas: [['DMA-01', 2.4]] },
}
/** MAPE per method (demo values; prompt §10.5 example for Jhansi DMA-02 over 7 days). */
export function mape(ulb: string, area: string, horizon: 7 | 30) {
  if (ulb === 'ulb_jhs' && area === 'ULB') return { prophet: horizon === 7 ? 7.1 : 9.4, arima: horizon === 7 ? 8.4 : 11.2 }
  if (ulb === 'ulb_jhs' && area === 'DMA-02') return { prophet: horizon === 7 ? 6.8 : 9.0, arima: horizon === 7 ? 8.1 : 10.6 }
  const k = h32(ulb + area); return { prophet: +(6 + k * 3 + (horizon === 30 ? 2.2 : 0)).toFixed(1), arima: +(7.2 + k * 3.4 + (horizon === 30 ? 2.6 : 0)).toFixed(1) }
}
const DAY = 24 * 3600e3
export const dayStart = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST
/** Daily demand series: 28 days of actuals up to yesterday, then the forecast for the horizon with its error band. */
export function forecastSeries(ulb: string, area: string, horizon: 7 | 30, method: 'prophet' | 'arima') {
  const u = ULB_DEMAND[ulb]; const base = area === 'ULB' ? u.base : (u.dmas.find(d => d[0] === area)?.[1] ?? 3)
  const today = dayStart(now()); const days: number[] = []; for (let i = -28; i <= horizon; i++) days.push(today + i * DAY)
  const shape = (t: number) => { const d = new Date(t + IST).getUTCDay(); return 1 + (d === 0 ? -0.05 : d === 6 ? -0.02 : 0.01) + 0.025 * Math.sin(t / DAY / 4.3) }
  const actual = days.map(t => t < today ? +(base * shape(t) * (1 + 0.035 * (h32(ulb + area + t) * 2 - 1))).toFixed(2) : null)
  const m = mape(ulb, area, horizon)[method] / 100
  const fc = days.map(t => t >= today - 7 * DAY ? +(base * shape(t) * (method === 'arima' ? 1.008 : 0.996)).toFixed(2) : null)
  const lo = fc.map((v, i) => v == null ? null : +(v * (1 - m * (1 + Math.max(0, (days[i] - today) / DAY) / 30))).toFixed(2))
  const hi = fc.map((v, i) => v == null ? null : +(v * (1 + m * (1 + Math.max(0, (days[i] - today) / DAY) / 30))).toFixed(2))
  return { days, actual, fc, lo, hi, runAt: today + 2 * 3600e3, dataDate: today - DAY }
}
/** "Tomorrow" tile value for a ULB (prompt §10.4 example: Jhansi 42.6 ML ± 6 %, MAPE 7.1 %). */
export function tomorrow(ulb: string) {
  const ready = (v12().readiness[ulb] ?? 0) >= READY_DAYS && v12().forecast_on[ulb]
  if (!ready) return { ready: false as const, days: v12().readiness[ulb] ?? 0 }
  if (ulb === 'ulb_jhs') return { ready: true as const, ml: 42.6, band: 6, mape: 7.1, method: 'Prophet' }
  const s = forecastSeries(ulb, 'ULB', 7, 'prophet'); const i = s.days.indexOf(dayStart(now()) + DAY)
  return { ready: true as const, ml: s.fc[i] ?? ULB_DEMAND[ulb].base, band: 6, mape: mape(ulb, 'ULB', 7).prophet, method: 'Prophet' }
}

// ── Leak likelihood (TP-16, EXP) and DMA KPIs ───────────────────────────────────────────────
/** Leak likelihood 0–1 per pipe (demo): higher for old CI/AC mains and around the DMA-03 burst. */
export function leakLikelihood(pipe: any, burstPipe: string): number {
  const base = (pipe.mat === 'CI' || pipe.mat === 'AC' ? 0.35 : 0.08) + 0.25 * h32(pipe.id)
  return Math.min(1, pipe.id === burstPipe ? 0.95 : pipe.dma === 'DMA-03' ? base + 0.2 : base)
}
export const DMA_KPI: Record<string, { nrw: number; supply_h: number; pressure: number }> = { 'DMA-01': { nrw: 24.1, supply_h: 6.5, pressure: 23.8 }, 'DMA-02': { nrw: 21.6, supply_h: 7.0, pressure: 26.9 }, 'DMA-03': { nrw: 34.8, supply_h: 5.5, pressure: 19.6 } }
export const fmtIst = (t: number) => { const d = new Date(t + IST); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} IST` }
export const fmtIstTime = (t: number) => { const d = new Date(t + IST); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}` }
export const fmtIstDay = (t: number) => { const d = new Date(t + IST); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}` }
export { istMs }
