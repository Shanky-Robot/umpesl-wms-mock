// Water balance / NRW (SRS-M5, TP-11..19) and alarms (SRS-M6, TP-22/38/39) – deterministic seed.
// Static series are derived from the org tree by hash; mutable state (alarm acks, rule versions, loss events,
// escalation matrix, calibrations, NRW target) lives in DB.records.ops. Figures for Jhansi DMA-03/02/07 and the
// named alarms, rules, tanks and events follow the v1.2 screens; see docs/OPEN_POINTS.md OP-29..OP-36.
import { getDB, persist, SEED_CLOCK, now } from '../db'
import { consumers } from './consumers'
import { tagRec, inletTag } from '../master'

const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
const IST = 5.5 * 3600e3
/** Instrument number for a DMA inlet, as in v1.2 (DMA-03 → 301). */
export const tagNo = (dmaCode: string, k = 1) => `${Number(dmaCode.slice(4))}0${k}`
/** ISO for an IST wall-clock time. */
export const istIso = (y: number, mo: number, d: number, hh = 0, mm = 0) => new Date(Date.UTC(y, mo - 1, d, hh, mm) - IST).toISOString()
const todayAt = (hh: number, mm: number) => istIso(2026, 12, 9, hh, mm)

// ------------------------------------------------------------------------------------------- water balance
export const PERIOD = { from: '2026-12-01', to: '2026-12-07', label: '01-12-2026 – 07-12-2026', data_up_to: istIso(2026, 12, 8, 6, 0) }
export const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']
export const COST_RATE: Record<string, number | null> = { ulb_jhs: 12, ulb_lkp: 10, ulb_brl: null, ulb_fkb: null, ulb_etw: 9 } // ₹/kL (CA-14); null → loss cost hidden (SRS-M5-006)
export const COMPLETENESS_MIN = 90 // F-04 default
export const APPARENT_RATE = 0.03 // CA-14 default: 3 % of billed

/** Week totals for v1.2-named DMAs (input, billed, unbilled, completeness %). */
const FIXED_WEEK: Record<string, [number, number, number, number]> = {
  dma_jhs_03: [42180, 27940, 1080, 86], dma_jhs_02: [7322, 5468, 28, 97],
}
const INDICATIVE = new Set(['dma_jhs_03', 'dma_brl_02'])
const SIV_MISSING: Record<string, string> = { dma_lkp_02: '2026-12-05' } // SIV unavailable → never 0
const NEG_DAY: Record<string, string> = { dma_brl_01: '2026-12-03' } // negative NRW → balance check failed
/** DMAs without an inlet flow meter (SRS-M5-003: Lakhimpur sub-DMAs unmetered; one Etawah DMA awaiting its meter). */
const NO_INLET_DMA = new Set(['dma_etw_01'])
/** v1.3 (V13-Q7): Jhansi DMA-01 has an inlet meter (FIT 101) but its 759 GIS connections carry no DMA code, so its billed
 *  consumption cannot be summed yet: "Awaiting meter data", excluded from ULB totals. */
export const NOT_ASSIGNED_DMA = new Set(['dma_jhs_01'])
/** Metered sub-DMAs (S56): Jhansi 2A, 2B, 3A, 3B, 3C only. */
export const METERED_SUB = new Set(['dma_jhs_02_a', 'dma_jhs_02_b', 'dma_jhs_03_a', 'dma_jhs_03_b', 'dma_jhs_03_c'])

export interface DayBalance { day: string; version: number; siv: number | null; billed: number; unbilled: number; estimates: number; reporting_pct: number; flag: 'ok' | 'indicative' | 'siv_unavailable' | 'no_supply' | 'check_failed' }
export interface DmaWeek { dma_id: string; code: string; name: string; ulb_id: string; inlet: string | null; siv: number | null; billed: number; unbilled: number; apparent: number; real: number; nrw: number | null; nrw_pct: number | null
  reporting_pct: number; complete: boolean; estimates_meter_days: number; meter_days: number; days: DayBalance[]; trend: 'up' | 'down'; excluded_days: string[]; note?: string }

let weekCache: Record<string, DmaWeek> | null = null
export function dmaWeeks(): Record<string, DmaWeek> {
  if (weekCache) return weekCache
  const org = getDB().org; const out: Record<string, DmaWeek> = {}
  const conns = new Map<string, number>(); consumers().forEach(c => conns.set(c.dma_id, (conns.get(c.dma_id) || 0) + 1))
  for (const d of org.filter(n => n.kind === 'dma')) {
    const r = h(d.id); const fx = FIXED_WEEK[d.id]
    const noInlet = NO_INLET_DMA.has(d.id)
    const siv = fx ? fx[0] : Math.round((14000 + r * 30000) / 10) * 10
    const pct = fx ? null : 0.12 + h(d.id + 'p') * 0.18
    const unbilled = fx ? fx[2] : Math.round(siv * 0.02)
    const billed = fx ? fx[1] : Math.round(siv * (1 - pct!) - unbilled)
    const repPct = fx ? fx[3] : INDICATIVE.has(d.id) ? 84 + Math.floor(r * 5) : 92 + Math.floor(h(d.id + 'c') * 7)
    const md = (conns.get(d.id) || d.connections || 300) * 7
    const weights = DAYS.map((_, i) => 0.92 + h(d.id + i) * 0.16); const ws = weights.reduce((a, b) => a + b, 0)
    const bw = weights.map((w, i) => w * (0.94 + h(d.id + 'b' + i) * 0.12)); const bs = bw.reduce((a, b) => a + b, 0)
    const days: DayBalance[] = DAYS.map((day, i) => {
      const f = weights[i] / ws; const flag: DayBalance['flag'] = SIV_MISSING[d.id] === day ? 'siv_unavailable' : NEG_DAY[d.id] === day ? 'check_failed' : repPct < COMPLETENESS_MIN ? 'indicative' : 'ok'
      const bd = Math.round(billed * bw[i] / bs); const sd = flag === 'siv_unavailable' ? null : flag === 'check_failed' ? Math.round(bd * 0.97) : Math.round(siv * f)
      return { day, version: d.id === 'dma_jhs_03' && day === '2026-12-06' ? 2 : 1, siv: noInlet ? null : sd, billed: bd, unbilled: Math.round(unbilled * f), estimates: Math.round(md * (100 - repPct) / 100 / 7), reporting_pct: repPct, flag }
    })
    // v1.3 §4 worked example: Jhansi DMA-02 on 07-12-2026 – SIV 1,046.0, BAC 781.20, UAC 4.00 (→ AL 18.24, RL 242.56).
    const WORKED = d.id === 'dma_jhs_02' ? days.find(x => x.day === '2026-12-07') : undefined
    if (WORKED) Object.assign(WORKED, { siv: 1046.0, billed: 781.2, unbilled: 4.0 })
    // Period figures are volume-weighted over valid days only (F-01); excluded days listed.
    const valid = days.filter(x => x.flag !== 'siv_unavailable' && x.flag !== 'check_failed')
    const vSiv = noInlet ? null : valid.reduce((a, x) => a + (x.siv || 0), 0)
    const fxT = fx && !WORKED // the worked-example DMA sums its days, so week and day agree
    const vBilled = fxT ? billed : +valid.reduce((a, x) => a + x.billed, 0).toFixed(2); const vUnb = fxT ? unbilled : +valid.reduce((a, x) => a + x.unbilled, 0).toFixed(2)
    const sivP = fxT ? siv : vSiv === null ? null : +vSiv.toFixed(2)
    const unassigned = NOT_ASSIGNED_DMA.has(d.id)
    const nrw = sivP === null || unassigned ? null : sivP - vBilled
    const apparent = Math.round(vBilled * APPARENT_RATE * 1.7) // CA-14 default % of billed, incl. meter under-registration
    const fixedApp = d.id === 'dma_jhs_03' ? 1420 : apparent
    const real = nrw === null ? 0 : nrw - vUnb - fixedApp
    out[d.id] = { dma_id: d.id, code: d.code, name: d.name.replace(/^DMA-\d+ /, ''), ulb_id: d.parent_id!, inlet: noInlet ? null : (d.parent_id === 'ulb_jhs' ? inletTag(d.code) : 'FIT ' + tagNo(d.code)), siv: sivP, billed: vBilled, unbilled: vUnb, apparent: fixedApp, real,
      nrw, nrw_pct: nrw === null || !sivP ? null : +(nrw / sivP * 100).toFixed(1), reporting_pct: repPct, complete: repPct >= COMPLETENESS_MIN, note: unassigned ? 'Awaiting meter data: connections not yet assigned to this DMA in the GIS' : undefined, estimates_meter_days: d.id === 'dma_jhs_03' ? 198 : Math.round(md * (100 - repPct) / 100),
      meter_days: d.id === 'dma_jhs_03' ? 4284 : md, days, trend: h(d.id + 't') < 0.45 ? 'up' : 'down', excluded_days: days.filter(x => x.flag === 'siv_unavailable' || x.flag === 'check_failed').map(x => x.day) }
  }
  return (weekCache = out)
}
export function ulbWeek(ulb: string) {
  const ws = Object.values(dmaWeeks()).filter(w => w.ulb_id === ulb)
  const valid = ws.filter(w => w.siv !== null && w.nrw !== null && w.nrw >= 0)
  const siv = valid.reduce((a, w) => a + w.siv!, 0); const nrw = valid.reduce((a, w) => a + w.nrw!, 0)
  const pct = siv ? +(nrw / siv * 100).toFixed(1) : null
  const real = valid.reduce((a, w) => a + w.real, 0)
  const trend = [3.4, 2.9, 2.6, 2.0, 1.6, 1.2, 0].map((d, i) => ({ week: ['w1 Nov', 'w2', 'w3', 'w4', 'w5', 'w1 Dec', 'w2'][i], pct: pct === null ? null : +(pct + d + (h(ulb + i) - 0.5) * 0.6 * (i < 6 ? 1 : 0)).toFixed(1) }))
  return { siv, nrw, pct, real_per_day: Math.round(real / 7), dmas: ws.length, complete: ws.filter(w => w.complete).length, trend, prev_pct: trend[5].pct }
}
export function subDmaBalance(dmaId: string) {
  const w = dmaWeeks()[dmaId]; if (!w) return []
  const subs = getDB().org.filter(n => n.parent_id === dmaId)
  const share = dmaId === 'dma_jhs_03' ? [0.531, 0.469, 0] : subs.map((_, i) => 1 / subs.length + (i === 0 ? 0.04 : -0.04 / (subs.length - 1)))
  return subs.map((s, i) => {
    const metered = METERED_SUB.has(s.id) && w.siv !== null
    if (!metered) return { id: s.id, code: s.code, name: s.name, inlet: null, measurable: false, reason: w.siv === null ? 'DMA inlet meter missing' : 'No inlet flow meter on this sub-DMA (I/O list S64)', siv: null, billed: Math.round(w.billed * (share[i] || 1 / subs.length)), nrw_pct: null, complete: w.complete }
    if (dmaId === 'dma_jhs_03' && i < 2) { const v = i === 0 ? [22410, 13880, false] : [19770, 14060, true]; return { id: s.id, code: s.code, name: s.name, inlet: 'FIT 30' + (1 + i), measurable: true, siv: v[0] as number, billed: v[1] as number, nrw_pct: +(((v[0] as number) - (v[1] as number)) / (v[0] as number) * 100).toFixed(1), complete: v[2] as boolean } }
    if (dmaId === 'dma_jhs_03') return { id: s.id, code: s.code, name: s.name, inlet: 'FIT 303', measurable: true, siv: null, billed: 0, nrw_pct: null, complete: false, reason: 'Inlet meter commissioned 05-12-2026: first full week ends 12-12-2026', partial: true }
    const siv = Math.round(w.siv! * share[i]); const billed = Math.round(w.billed * share[i] * (0.96 + h(s.id) * 0.08))
    return { id: s.id, code: s.code, name: s.name, inlet: 'FIT ' + Number(s.code.slice(5, 7)) + '0' + (i + 1), measurable: true, siv, billed, nrw_pct: +((siv - billed) / siv * 100).toFixed(1), complete: w.complete }
  })
}
/** Hourly inflow (m³/h) for a DMA, MNF per night (F-11: lowest 60-min mean in the night window). */
export function mnf(dmaId: string, window = { from: 2, to: 4 }) {
  const w = dmaWeeks()[dmaId]; if (!w || w.siv === null) return null
  const conns = consumers().filter(c => c.dma_id === dmaId).length || 300
  const avg = w.siv / 7 / 24; const leakBase = dmaId === 'dma_jhs_03' ? 118 : dmaId === 'dma_jhs_02' ? 20 /* v1.3 worked example: night-flow estimate within 25 % of RL (F-13) */ : Math.max(8, Math.round(avg * (0.18 + h(dmaId + 'm') * 0.2)))
  const shape = (hr: number) => hr >= 5 && hr < 9 ? 1.9 : hr >= 9 && hr < 12 ? 1.3 : hr >= 17 && hr < 21 ? 1.6 : hr >= 12 && hr < 17 ? 0.9 : hr >= 21 ? 0.7 : 0.25
  const endMs = Math.floor(SEED_CLOCK / 3600e3) * 3600e3
  const hourly = Array.from({ length: 48 }, (_, i) => { const t = endMs - (47 - i) * 3600e3; const hr = new Date(t + IST).getUTCHours(); const night = hr >= window.from && hr < window.to
    return { t: new Date(t).toISOString(), hour: hr, v: Math.round(night ? leakBase + (hr - window.from) * 3 + h(dmaId + i) * 4 : leakBase + (avg * 1.25 - leakBase * 0.4) * shape(hr) + h(dmaId + i) * 12) } })
  const nights = Array.from({ length: 30 }, (_, i) => { const d = new Date(SEED_CLOCK - (29 - i) * 86400e3); return { day: d.toISOString().slice(0, 10), mnf: Math.round(leakBase - 9 + i * 0.3 + (h(dmaId + 'n' + i) - 0.5) * 8) } })
  nights[29].mnf = leakBase
  const legit = +(conns * 8.7 / 1000).toFixed(1)
  const net = +(leakBase - legit).toFixed(0); const avg30 = Math.round(nights.slice(0, 29).reduce((a, x) => a + x.mnf, 0) / 29)
  return { dma_id: dmaId, window, mnf: leakBase, at: '02:45', connections: conns, legit_lph: 8.7, legit, net, vs_avg: leakBase - avg30, ndf_h: 20, real_losses_day: Math.round(net * 20), hourly, nights }
}

// ------------------------------------------------------------------------------------------- tanks
export interface Tank { id: string; name: string; ulb_id: string; dma_id: string; tag: string; capacity: number; level0: number; out: number; in: number; geometry: boolean; L: number; LL: number }
export const TANKS: Tank[] = [
  { id: 'OHT-07', name: 'OHT (Lahargird campus)', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_02', tag: 'LIT 007', capacity: 1500, level0: 38, out: 210, in: 0, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-12', name: 'OHT-12 (demo site)', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', tag: 'LIT 012', capacity: 1000, level0: 82, out: 140, in: 180, geometry: true, L: 20, LL: 10 },
  { id: 'CWR-LHG', name: 'CWR Lahargird', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_03', tag: 'LIT 701', capacity: 5000, level0: 64, out: 620, in: 540, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-03', name: 'OHT-03 Nai Basti', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', tag: 'LIT 003', capacity: 750, level0: 12, out: 60, in: 0, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-09', name: 'OHT-09 Prem Nagar', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', tag: 'LIT 009', capacity: 600, level0: 55, out: 12.5, in: 0, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-05', name: 'OHT-05 Sadar Bazar', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_02', tag: 'LIT 005', capacity: 1200, level0: 71, out: 95, in: 95, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-11', name: 'OHT-11 Nandanpura', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', tag: 'LIT 011', capacity: 900, level0: 54, out: 48, in: 0, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-14', name: 'OHT-14 Barua Sagar Rd', ulb_id: 'ulb_jhs', dma_id: 'dma_jhs_01', tag: 'LIT 014', capacity: 800, level0: 47, out: 0, in: 0, geometry: false, L: 20, LL: 10 },
  { id: 'OHT-B2', name: 'Bareilly OHT', ulb_id: 'ulb_brl', dma_id: 'dma_brl_02', tag: 'LIT 202', capacity: 1000, level0: 44, out: 120, in: 0, geometry: true, L: 20, LL: 10 },
  { id: 'OHT-B5', name: 'OHT-05 Izzatnagar', ulb_id: 'ulb_brl', dma_id: 'dma_brl_01', tag: 'LIT 205', capacity: 1500, level0: 76, out: 90, in: 150, geometry: true, L: 20, LL: 10 },
]
/** F-29: hours to empty = usable volume (above LL) / net outflow; no figure for filling or steady tanks. */
export function tankNow(t: Tank, ms = now()) {
  const dtH = Math.max(0, (ms - SEED_CLOCK) / 3600e3); const net = t.out - t.in
  const vol0 = t.capacity * t.level0 / 100; const vol = Math.min(t.capacity, Math.max(0, vol0 - net * dtH)); const level = +(vol / t.capacity * 100).toFixed(1)
  const usable = Math.max(0, vol - t.capacity * t.LL / 100); const toL = Math.max(0, vol - t.capacity * t.L / 100)
  const hours_to_empty = !t.geometry || net <= 0 ? null : +(usable / net).toFixed(1)
  const hours_to_L = !t.geometry || net <= 0 ? null : +(toL / net).toFixed(2)
  const state = net < 0 ? 'filling' : net === 0 ? 'steady' : 'draining'
  return { id: t.id, name: t.name, ulb_id: t.ulb_id, dma_id: t.dma_id, tag: t.tag, capacity: t.capacity, level, volume: Math.round(vol), usable: Math.round(usable), out: t.out, in: t.in, net, state, geometry: t.geometry, hours_to_empty, hours_to_L, below_L: level < t.L, L: t.L, LL: t.LL }
}
export function tankLevel24h(t: Tank) {
  // Daily cycle: drains overnight, refills 05:00–07:00 IST, then drains to the current level at 18:30 (the seed clock).
  const net = t.out - t.in; const perH = net / t.capacity * 100; const peak = Math.min(95, t.level0 + Math.max(0, perH) * 11.5); const low = Math.max(t.LL + 4, peak - 55)
  return Array.from({ length: 25 }, (_, i) => { const hAgo = 24 - i; const ms = SEED_CLOCK - hAgo * 3600e3; let lv: number
    if (hAgo <= 11.5) lv = t.level0 + (peak - t.level0) * (hAgo / 11.5) // 07:00 → 18:30 drain
    else if (hAgo <= 13.5) lv = low + (peak - low) * ((13.5 - hAgo) / 2) // 05:00 → 07:00 refill
    else lv = low + (Math.min(95, t.level0 + 6) - low) * ((hAgo - 13.5) / 10.5) // 18:30 → 05:00 drain
    if (net <= 0) lv = t.level0 + Math.sin(i / 4) * 3
    return { t: new Date(ms).toISOString(), level: +Math.max(1, Math.min(99, lv)).toFixed(1) } })
}

// ------------------------------------------------------------------------------------------- alarms, rules, escalation
export type Pri = 'P1' | 'P2' | 'P3'
export interface Alarm { id: string; ulb_id: string; dma_id: string | null; site: string; tag: string; rule_id: string; rule: string; kind: string; value: string; priority: Pri
  condition_active: boolean; raised_at: string; ack_at?: string; ack_by?: string; ack_note?: string; cleared_at?: string; closed_at?: string; closed_by?: string; close_note?: string
  linked: string[]; events: { at: string; what: string; who?: string }[]; grouped?: number }
export interface Rule { id: string; ulb_id: string; name: string; target: string; tag: string; dma_id: string | null; kind: RuleKind; priority: Pri | 'Low'; version: number; state: 'active' | 'pending' | 'stale' | 'disabled'
  params: Record<string, any>; schedule: string; pending_request?: string; updated_at: string; updated_by: string; history: { version: number; at: string; by: string; note: string }[] }
export type RuleKind = 'threshold' | 'tank' | 'burst' | 'meter_event' | 'days_to_empty' | 'valve_position' | 'stale'
export const KIND_LABEL: Record<RuleKind, string> = { threshold: 'Threshold', tank: 'Tank bands', burst: 'Burst', meter_event: 'Meter event', days_to_empty: 'Days-to-empty', valve_position: 'Valve position', stale: 'Data loss' }
export function limitsText(r: Pick<Rule, 'kind' | 'params' | 'tag'>) {
  const p = r.params; const u = p.unit || ''
  switch (r.kind) {
    case 'threshold': return `${p.cond === 'above' ? 'H' : 'L'} ${p.limit} ${u}`.trim()
    case 'tank': return `LL ${p.LL} · L ${p.L} · H ${p.H} · HH ${p.HH} %`
    case 'burst': return `Flow +${p.flow_pct} % & P −${p.p_drop} m in ${p.window_min} min`
    case 'meter_event': return `${p.event} = 1 (grouped per meter per day)`
    case 'days_to_empty': return `< ${p.hours} h to empty`
    case 'valve_position': return `Expected ${p.expected}`
    case 'stale': return `${p.intervals} missed intervals`
  }
}
type EscRow = { priority: Pri; levels: { role: string; after_min: number }[]; channels: string[] }
export const DEFAULT_MATRIX: EscRow[] = [
  { priority: 'P1', levels: [{ role: 'CR', after_min: 0 }, { role: 'UA', after_min: 15 }, { role: 'MG', after_min: 60 }], channels: ['In-app', 'Push', 'SMS'] },
  { priority: 'P2', levels: [{ role: 'CR', after_min: 0 }, { role: 'UA', after_min: 60 }], channels: ['In-app', 'Push'] },
  { priority: 'P3', levels: [{ role: 'CR', after_min: 0 }], channels: ['In-app'] },
]
export interface Sensor { id: string; ulb_id: string; instrument: string; tag: string; site: string; last: string; due: string; pending_request?: string; cert?: string }
export interface LossEvent { id: string; ulb_id: string; dma_id: string; type: string; category: 'Real loss' | 'Apparent loss' | 'Unknown'; detected_at: string; source: string; location: string; excess_m3h: number
  isolated_at?: string; closed_at?: string; status: 'open' | 'repair_pending' | 'closed'; linked: string[]; events: { at: string; what: string; who?: string }[]; created_by: string; note?: string }
export const LOSS_TYPES = ['Burst', 'Leak', 'Overflow', 'Theft', 'Meter error', 'Unknown']
export const typeCategory = (t: string): LossEvent['category'] => t === 'Theft' || t === 'Meter error' ? 'Apparent loss' : t === 'Unknown' ? 'Unknown' : 'Real loss'

export interface OpsState { alarms: Alarm[]; rules: Rule[]; matrix: Record<string, EscRow[]>; sensors: Sensor[]; loss: LossEvent[]; target: Record<string, number>; mnf_window: Record<string, { from: number; to: number }>; notice_days: number; dte_hours: number }

const CR_NAME: Record<string, string> = { ulb_jhs: 'Amit Verma', ulb_brl: 'Farhan Ali', ulb_lkp: 'Seema Rao' }
const UA_NAME: Record<string, string> = { ulb_jhs: 'Sanjay Tiwari', ulb_brl: 'Mohd Irfan', ulb_lkp: 'Rekha Verma' }
export const nameFor = (ulb: string, role: string) => role === 'CR' ? CR_NAME[ulb] || 'CR on shift' : role === 'UA' ? UA_NAME[ulb] || 'ULB admin' : role === 'MG' ? 'Alok Srivastava' : role === 'SA' ? 'Ravi Sharma' : role

function seedRules(): Rule[] {
  const at = istIso(2026, 11, 20, 11, 0); const R = (o: Partial<Rule> & Pick<Rule, 'id' | 'name' | 'target' | 'tag' | 'kind' | 'priority' | 'params'>): Rule => ({ ulb_id: 'ulb_jhs', dma_id: null, version: 1, state: 'active', schedule: 'Always', updated_at: at, updated_by: 'Sanjay Tiwari', history: [], ...o })
  const out: Rule[] = [
    R({ id: 'AR-JHS-014', name: 'Inlet pressure low', target: 'DMA-03 PIT 331', tag: 'PIT 331', dma_id: 'dma_jhs_03', kind: 'threshold', priority: 'P1', version: 3, state: 'pending', pending_request: 'APR-2026-0412', params: { cond: 'below', limit: 3.0, unit: 'm', deadband: 0.2, on_delay: 30, off_delay: 60 } }),
    R({ id: 'AR-JHS-OHT07', name: 'OHT-07 level bands', target: 'OHT-07 LIT 007', tag: 'LIT 007', dma_id: 'dma_jhs_02', kind: 'tank', priority: 'P2', version: 4, state: 'stale', pending_request: 'APR-2026-0398', params: { LL: 10, L: 20, H: 90, HH: 100, deadband: 1, on_delay: 30, off_delay: 60 } }),
    R({ id: 'AR-JHS-BURST03', name: 'Burst signature', target: 'DMA-03 inlet', tag: 'FIT 332 + PIT 331', dma_id: 'dma_jhs_03', kind: 'burst', priority: 'P1', params: { flow_pct: 30, p_drop: 3, window_min: 10 } }),
    R({ id: 'AR-JHS-MTRLK', name: 'Meter leakage flag', target: 'All meters', tag: 'Meter event', kind: 'meter_event', priority: 'Low', params: { event: 'Leakage' } }),
    R({ id: 'AR-JHS-DTE', name: 'Days-to-empty', target: 'All OHTs', tag: 'LIT *', kind: 'days_to_empty', priority: 'P2', version: 2, params: { hours: 24 } }),
    R({ id: 'AR-JHS-CPP07', name: 'Critical point pressure low', target: 'DMA-02 CPP', tag: 'PIT 207', dma_id: 'dma_jhs_02', kind: 'threshold', priority: 'P2', version: 2, state: 'pending', pending_request: 'APR-UMP-0229', params: { cond: 'below', limit: 21, unit: 'm', deadband: 0.5, on_delay: 60, off_delay: 120 } }),
    R({ id: 'AR-JHS-V0112', name: 'Valve V-03-0112 position', target: 'DMA-03 boundary valve', tag: 'ZSO 0112', dma_id: 'dma_jhs_03', kind: 'valve_position', priority: 'P2', params: { expected: 'Closed' } }),
    R({ id: 'AR-JHS-TURB', name: 'Turbidity high', target: 'Jhansi WTP NTU 101', tag: 'NTU 101', kind: 'threshold', priority: 'P2', params: { cond: 'above', limit: 1, unit: 'NTU', deadband: 0.05, on_delay: 60, off_delay: 120 } }),
    R({ id: 'AR-JHS-TW04RUN', name: 'Pump tripped', target: 'TW-04 pump', tag: 'RUN 104', kind: 'threshold', priority: 'P1', params: { cond: 'below', limit: 1, unit: '(run)', deadband: 0, on_delay: 5, off_delay: 30 } }),
  ]
  const org = getDB().org
  for (const ulb of ['ulb_jhs', 'ulb_brl', 'ulb_lkp', 'ulb_fkb', 'ulb_etw']) {
    const dmas = org.filter(n => n.kind === 'dma' && n.parent_id === ulb)
    const want = ulb === 'ulb_jhs' ? 86 : dmas.length * 3 + 2; let i = 0
    const gen: ((d: any) => Rule)[] = [
      d => R({ id: `AR-${ulb.slice(4).toUpperCase()}-P${d.code.slice(4)}`, ulb_id: ulb, name: 'Inlet pressure low', target: `${d.code} PIT ${tagNo(d.code)}`, tag: `PIT ${tagNo(d.code)}`, dma_id: d.id, kind: 'threshold', priority: 'P1', version: 1 + Math.floor(h(d.id) * 3), params: { cond: 'below', limit: 3.0, unit: 'm', deadband: 0.2, on_delay: 30, off_delay: 60 } }),
      d => R({ id: `AR-${ulb.slice(4).toUpperCase()}-S${d.code.slice(4)}`, ulb_id: ulb, name: 'Inlet flow data loss', target: `${d.code} FIT ${tagNo(d.code)}`, tag: `FIT ${tagNo(d.code)}`, dma_id: d.id, kind: 'stale', priority: 'P2', params: { intervals: 3 } }),
      d => R({ id: `AR-${ulb.slice(4).toUpperCase()}-B${d.code.slice(4)}`, ulb_id: ulb, name: 'Burst signature', target: `${d.code} inlet`, tag: `FIT ${tagNo(d.code)} + PIT ${tagNo(d.code)}`, dma_id: d.id, kind: 'burst', priority: 'P1', params: { flow_pct: 30, p_drop: 3, window_min: 10 } }),
      d => R({ id: `AR-${ulb.slice(4).toUpperCase()}-C${d.code.slice(4)}`, ulb_id: ulb, name: 'Critical point pressure low', target: `${d.code} CPP`, tag: `PIT ${tagNo(d.code, 7)}`, dma_id: d.id, kind: 'threshold', priority: 'P2', params: { cond: 'below', limit: 7, unit: 'm', deadband: 0.3, on_delay: 60, off_delay: 120 } }),
      d => R({ id: `AR-${ulb.slice(4).toUpperCase()}-H${d.code.slice(4)}`, ulb_id: ulb, name: 'Inlet pressure high', target: `${d.code} PIT ${tagNo(d.code)}`, tag: `PIT ${tagNo(d.code)}`, dma_id: d.id, kind: 'threshold', priority: 'P3', params: { cond: 'above', limit: 28, unit: 'm', deadband: 0.5, on_delay: 60, off_delay: 120 } }),
      d => R({ id: `AR-${ulb.slice(4).toUpperCase()}-F${d.code.slice(4)}`, ulb_id: ulb, name: 'Night flow high', target: `${d.code} FIT ${tagNo(d.code)}`, tag: `FIT ${tagNo(d.code)}`, dma_id: d.id, kind: 'threshold', priority: 'P3', params: { cond: 'above', limit: 140, unit: 'm³/h', deadband: 2, on_delay: 900, off_delay: 900 }, schedule: '01:00–05:00' }),
    ]
    const have = () => out.filter(r => r.ulb_id === ulb).length
    for (const g of gen) for (const d of dmas) { if (have() >= want) break; const r = g(d); if (!out.some(x => x.id === r.id)) out.push(r); i++ }
  }
  return out
}

function seedAlarms(rules: Rule[]): Alarm[] {
  const A = (o: Partial<Alarm> & Pick<Alarm, 'id' | 'site' | 'tag' | 'rule_id' | 'rule' | 'kind' | 'value' | 'priority' | 'raised_at'>): Alarm => ({ ulb_id: 'ulb_jhs', dma_id: null, condition_active: true, linked: [], events: [], ...o })
  const out: Alarm[] = [
    A({ id: 'ALM-JHS-2301', dma_id: 'dma_jhs_03', site: 'DMA-03 inlet', tag: 'PIT 331', rule_id: 'AR-JHS-014', rule: 'PIT 331 pressure low', kind: 'threshold', value: '1.8 m < 3.0 m', priority: 'P1', raised_at: todayAt(17, 42), linked: ['LE-JHS-0412', 'CMP-JHS-0821'] }),
    A({ id: 'ALM-JHS-2305', dma_id: 'dma_jhs_03', site: 'DMA-03 inlet', tag: 'FIT 332 + PIT 331', rule_id: 'AR-JHS-BURST03', rule: 'Burst suspected', kind: 'burst', value: 'Flow +38 %, P −4.1 m', priority: 'P1', raised_at: todayAt(17, 44), linked: ['ALM-JHS-2301'] }),
    A({ id: 'ALM-JHS-2299', dma_id: 'dma_jhs_02', site: 'OHT (Lahargird campus)', tag: 'LIT 007', rule_id: 'AR-JHS-OHT07', rule: 'Level L band', kind: 'tank', value: '18 % < 20 %', priority: 'P2', raised_at: todayAt(17, 10), ack_at: todayAt(17, 14), ack_by: 'Amit Verma (CR)', ack_note: 'Pump at TW-07 started, watching.' }),
    A({ id: 'ALM-JHS-2288', dma_id: 'dma_jhs_03', site: 'DMA-03 inlet', tag: 'FIT 332', rule_id: 'AR-JHS-S03', rule: 'FIT 332 data stale', kind: 'stale', value: '3 intervals', priority: 'P2', raised_at: todayAt(14, 5), ack_at: todayAt(14, 11), ack_by: 'Amit Verma (CR)' }),
    A({ id: 'ALM-JHS-2281', site: 'TW-04', tag: 'RUN 104', rule_id: 'AR-JHS-TW04RUN', rule: 'Pump tripped', kind: 'threshold', value: 'Run → off', priority: 'P1', raised_at: todayAt(11, 52), ack_at: todayAt(11, 55), ack_by: 'Amit Verma (CR)', condition_active: false, cleared_at: todayAt(12, 40) }),
    A({ id: 'ALM-JHS-2276', site: 'Jhansi WTP', tag: 'NTU 101', rule_id: 'AR-JHS-TURB', rule: 'Turbidity > 1 NTU', kind: 'threshold', value: '1.4 NTU', priority: 'P2', raised_at: todayAt(10, 30) }),
    A({ id: 'ALM-JHS-2271', dma_id: 'dma_jhs_01', site: 'OHT-03 Nai Basti', tag: 'LIT 003', rule_id: 'AR-JHS-DTE', rule: 'Below L band', kind: 'tank', value: '12 % < 20 %', priority: 'P2', raised_at: todayAt(9, 20) }),
    A({ id: 'ALM-JHS-2268', dma_id: 'dma_jhs_03', site: 'DMA-03 boundary', tag: 'ZSO 0112', rule_id: 'AR-JHS-V0112', rule: 'Unexpected valve position', kind: 'valve_position', value: 'Open (expected closed)', priority: 'P2', raised_at: todayAt(8, 15) }),
    A({ id: 'ALM-JHS-2262', dma_id: 'dma_jhs_01', site: 'OHT-09 Prem Nagar', tag: 'LIT 009', rule_id: 'AR-JHS-DTE', rule: 'Days-to-empty', kind: 'days_to_empty', value: '21.6 h < 24 h', priority: 'P2', raised_at: todayAt(7, 40) }),
    A({ id: 'ALM-JHS-2263', dma_id: 'dma_jhs_02', site: 'DMA-02 inlet', tag: 'FIT 102', rule_id: 'AR-JHS-S07', rule: 'FIT 102 data stale', kind: 'stale', value: '3 intervals', priority: 'P2', raised_at: todayAt(7, 55) }),
    // Twin story (prompt v1.2 §10.5): burst alarm M6-07 in DMA-03 at 02:40 IST on 08-12-2026, cleared after isolation at 12:46.
    A({ id: 'ALM-JHS-2208', dma_id: 'dma_jhs_03', site: 'DMA-03 inlet', tag: 'FIT 332 + PIT 331', rule_id: 'AR-JHS-BURST03', rule: 'Burst suspected', kind: 'burst', value: 'Flow +38 %, P −4.1 m', priority: 'P1', raised_at: istIso(2026, 12, 8, 2, 40), ack_at: istIso(2026, 12, 8, 2, 46), ack_by: 'Amit Verma (CR)', ack_note: 'FE dispatched; isolation trace run.', condition_active: false, cleared_at: istIso(2026, 12, 8, 12, 46), linked: ['LE-JHS-0412'] }),
    A({ id: 'ALM-JHS-2259', dma_id: 'dma_jhs_03', site: 'Meter 70B3D5E75E01A3F2', tag: 'Meter event', rule_id: 'AR-JHS-MTRLK', rule: 'Meter leakage flag', kind: 'meter_event', value: 'Leakage = 1 (4 events today)', priority: 'P3', raised_at: todayAt(6, 2), grouped: 4 }),
  ]
  // Fill to 41 alarms today in Jhansi (acknowledged / cleared / closed history) + older closed, and Bareilly alarms for isolation.
  const ack = ['Amit Verma (CR)', 'Seema Rao (CR)', 'Sanjay Tiwari (UA)']; let n = 2258
  // Seed IDs never repeat: skip numbers already used by the fixed alarms above (e.g. the v1.2 twin burst ALM-JHS-2208).
  const usedIds = new Set([...out.map(a => a.id), 'ALM-JHS-2244']); const nextId = () => { while (usedIds.has('ALM-JHS-' + n)) n--; usedIds.add('ALM-JHS-' + n); return 'ALM-JHS-' + n-- }
  const jr = rules.filter(r => r.ulb_id === 'ulb_jhs' && r.dma_id)
  for (let i = 0; out.length < 41; i++) {
    const r = jr[(i * 7) % jr.length]; const t = todayAt(Math.max(0, 5 - Math.floor(i / 6)), (i * 13) % 60); const ta = new Date(Date.parse(t) + (3 + (i * 5) % 9) * 60e3).toISOString(); const st = i % 9 === 0 && i < 18 ? 'ack' : 'closed'
    const pri: Pri = r.priority === 'Low' ? 'P3' : r.priority
    if (st === 'ack' && pri !== 'P3') { out.push(A({ id: nextId(), dma_id: r.dma_id, site: r.target.split(' ').slice(0, 1).join(' ') + ' inlet', tag: r.tag, rule_id: r.id, rule: r.name, kind: r.kind, value: limitsText(r), priority: 'P3', raised_at: t, ack_at: ta, ack_by: ack[i % 3] })); continue }
    out.push(A({ id: nextId(), dma_id: r.dma_id, site: r.target, tag: r.tag, rule_id: r.id, rule: r.name, kind: r.kind, value: limitsText(r), priority: pri, raised_at: t, ack_at: ta, ack_by: ack[i % 3], condition_active: false, cleared_at: ta, closed_at: new Date(Date.parse(ta) + 20 * 60e3).toISOString(), closed_by: ack[i % 3], close_note: 'Returned to normal.' }))
  }
  out.push(A({ id: 'ALM-JHS-2244', dma_id: 'dma_jhs_02', site: 'DMA-02 inlet', tag: 'PIT 501', rule_id: 'AR-JHS-P05', rule: 'Inlet pressure low', kind: 'threshold', value: '2.6 m < 3.0 m', priority: 'P1', raised_at: istIso(2026, 12, 8, 21, 5), ack_at: istIso(2026, 12, 8, 21, 9), ack_by: 'Seema Rao (CR)', condition_active: false, cleared_at: istIso(2026, 12, 8, 22, 30), closed_at: istIso(2026, 12, 8, 22, 41), closed_by: 'Seema Rao (CR)', close_note: 'Supply restored after TW-05 restart.' }))
  const B = [['ALM-BRL-0912', 'dma_brl_02', 'Bareilly OHT', 'LIT 202', 'Level L band', 'tank', '17 % < 20 %', 'P2', 16, 20], ['ALM-BRL-0911', 'dma_brl_02', 'DMA-01 inlet', 'PIT 401', 'Inlet pressure low', 'threshold', '2.2 m < 3.0 m', 'P1', 15, 2], ['ALM-BRL-0905', 'dma_brl_01', 'DMA-01 inlet', 'FIT 101', 'Inlet flow data loss', 'stale', '3 intervals', 'P2', 9, 45]] as const
  B.forEach(b => out.push(A({ id: b[0], ulb_id: 'ulb_brl', dma_id: b[1], site: b[2], tag: b[3], rule_id: 'AR-BRL-' + b[1].slice(-2), rule: b[4], kind: b[5], value: b[6], priority: b[7] as Pri, raised_at: todayAt(b[8], b[9]) })))
  return out
}
function seedSensors(): Sensor[] {
  const d = (y: number, m: number, dd: number) => `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
  const S: [string, string, string, string, string][] = [
    ['Flow meter (EMF)', 'FIT 332', 'DMA-03 inlet', d(2025, 12, 10), d(2026, 12, 10)], ['Pressure transmitter', 'PIT 112', 'TW-04', d(2026, 6, 15), d(2026, 12, 15)],
    ['Turbidity analyser', 'NTU 101', 'Jhansi WTP', d(2026, 11, 1), d(2026, 12, 1)], ['Chlorine analyser', 'CL 101', 'Jhansi WTP', d(2026, 9, 20), d(2026, 12, 20)],
    ['Level transmitter (radar)', 'LIT 007', 'OHT (Lahargird campus)', d(2025, 12, 18), d(2026, 12, 18)], ['Flow meter (EMF)', 'FIT 102', 'DMA-02 inlet', d(2025, 12, 22), d(2026, 12, 22)],
    ['Pressure transmitter', 'PIT 331', 'DMA-03 inlet', d(2026, 6, 28), d(2026, 12, 28)], ['Level transmitter (radar)', 'LIT 701', 'OHT (Lahargird campus)', d(2026, 1, 3), d(2027, 1, 3)],
    ['pH analyser', 'PH 101', 'Jhansi WTP', d(2026, 10, 8), d(2027, 1, 8)],
    ['Pressure transmitter', 'PIT 207', 'DMA-02 CPP', d(2026, 7, 30), d(2027, 1, 30)],
    ['Level transmitter (radar)', 'LIT 012', 'OHT-12 (demo site)', d(2026, 4, 2), d(2027, 4, 2)], ['Flow meter (EMF)', 'FIT 201', 'Bareilly DMA-02 inlet', d(2025, 12, 12), d(2026, 12, 12)],
  ]
  // Instrument type and site come from the master register (UI review Q7, D-41); the seed keeps only tag and dates.
  return S.map((s, i) => { const ulb = s[2].startsWith('Bareilly') ? 'ulb_brl' : 'ulb_jhs'; const r = tagRec(s[1]); const own = r && r.ulb_id === ulb
    return { id: 'CAL-' + String(101 + i), ulb_id: ulb, instrument: own ? r!.type : s[0], tag: s[1], site: own ? r!.site : s[2].replace('Bareilly ', ''), last: s[3], due: s[4] } })
}
function seedLoss(): LossEvent[] {
  const L = (o: Partial<LossEvent> & Pick<LossEvent, 'id' | 'dma_id' | 'type' | 'detected_at' | 'source' | 'excess_m3h' | 'status'>): LossEvent => ({ ulb_id: 'ulb_jhs', category: typeCategory(o.type), location: '—', linked: [], events: [], created_by: 'system', ...o })
  const out: LossEvent[] = [
    // Prompt v1.2 §10.5: the twin story puts the DMA-03 burst at 02:40 IST on 08-12-2026 (v1.2 data had 06:40; DECISIONS D-11).
    L({ id: 'LE-JHS-0412', dma_id: 'dma_jhs_03', type: 'Burst', detected_at: istIso(2026, 12, 8, 2, 40), source: 'Flow + pressure drop', excess_m3h: 30, status: 'open', isolated_at: istIso(2026, 12, 8, 12, 46), location: 'P-03-118 near N-03-240', linked: ['ALM-JHS-2301', 'CMP-JHS-0821'],
      events: [{ at: istIso(2026, 12, 8, 2, 40), what: 'Detected · rule: burst signature (inlet flow +38 %, AZP-03 −4.1 m) · alarm ALM-JHS-2208' }, { at: istIso(2026, 12, 8, 7, 5), what: 'Field fault reported', who: 'Rakesh Yadav (FE)' }, { at: istIso(2026, 12, 8, 12, 46), what: 'Valves closed on site: V-03-0112, V-03-0118', who: 'Rakesh Yadav (FE)' }] }),
    L({ id: 'LE-JHS-0409', dma_id: 'dma_jhs_02', type: 'Overflow', detected_at: istIso(2026, 12, 7, 3, 10), source: 'OHT-12 HH level', excess_m3h: 62, isolated_at: istIso(2026, 12, 7, 4, 10), closed_at: istIso(2026, 12, 7, 9, 0), status: 'closed', location: 'OHT-12 (demo site)', events: [{ at: istIso(2026, 12, 7, 3, 10), what: 'Detected · HH level alarm' }, { at: istIso(2026, 12, 7, 9, 0), what: 'Closed · inlet valve float replaced', who: 'Amit Verma (CR)' }] }),
    L({ id: 'LE-JHS-0404', dma_id: 'dma_jhs_02', type: 'Leak', detected_at: istIso(2026, 12, 5, 11, 0), source: 'Complaint CMP-JHS-0790', excess_m3h: 4, isolated_at: istIso(2026, 12, 6, 11, 0), status: 'repair_pending', location: 'Service line, Nandanpura lane 4', linked: ['CMP-JHS-0790'], events: [{ at: istIso(2026, 12, 5, 11, 0), what: 'Created from complaint CMP-JHS-0790', who: 'Amit Verma (CR)' }] }),
  ]
  const types = ['Leak', 'Leak', 'Burst', 'Meter error', 'Leak', 'Theft', 'Unknown', 'Overflow']; const srcs = ['Complaint', 'MNF rise', 'Flow + pressure drop', 'Reading exception', 'Field survey', 'Field survey', 'Balance check', 'Tank HH level']
  for (let i = 0; out.length < 31; i++) {
    const day = 7 - Math.floor(i / 4); const det = istIso(2026, 12, Math.max(1, day), 6 + (i * 5) % 14, (i * 17) % 60); const dma = 'dma_jhs_' + String(1 + (i * 4) % 3).padStart(2, '0')
    const t = types[i % types.length]; const closed = i % 3 !== 0
    out.push(L({ id: 'LE-JHS-' + String(403 - i).padStart(4, '0'), dma_id: dma, type: t, detected_at: det, source: srcs[i % srcs.length], excess_m3h: t === 'Burst' ? 24 + i : t === 'Overflow' ? 40 : t === 'Leak' ? 2 + (i % 5) : 0.6,
      ...(closed || i % 2 ? {} : { detected_at: new Date(SEED_CLOCK - (5 + i % 7) * 3600e3).toISOString() }),
      isolated_at: closed || i % 2 ? new Date(Date.parse(det) + (3 + i % 9) * 3600e3).toISOString() : undefined, closed_at: closed ? new Date(Date.parse(det) + (5 + i % 11) * 3600e3).toISOString() : undefined, status: closed ? 'closed' : i % 2 ? 'repair_pending' : 'open', location: `P-${dma.slice(-2)}-${100 + i * 3}`, events: [{ at: det, what: 'Detected · ' + srcs[i % srcs.length] }] }))
  }
  return out
}
/** Lost volume (F-16): excess flow × hours from detection to isolation (or to now while open). */
export function lostVolume(e: LossEvent, ms = now()) { const end = e.isolated_at ? Date.parse(e.isolated_at) : ms; const hrs = Math.max(0, (end - Date.parse(e.detected_at)) / 3600e3); return { hours: +hrs.toFixed(1), m3: Math.round(hrs * e.excess_m3h), estimate: !e.closed_at } }

export function ops(): OpsState {
  const db = getDB(); let s = db.records.ops as unknown as OpsState
  if (!s) {
    const rules = seedRules()
    s = { rules, alarms: [...seedAlarms(rules), ...purniaAlarms()], matrix: { ulb_jhs: structuredClone(DEFAULT_MATRIX), ulb_brl: structuredClone(DEFAULT_MATRIX), ulb_lkp: structuredClone(DEFAULT_MATRIX), ulb_fkb: structuredClone(DEFAULT_MATRIX), ulb_etw: structuredClone(DEFAULT_MATRIX) },
      sensors: seedSensors(), loss: seedLoss(), target: { ulb_jhs: 20, ulb_brl: 20, ulb_lkp: 20, ulb_fkb: 20, ulb_etw: 20 }, mnf_window: {}, notice_days: 30, dte_hours: 24 }
    db.records.ops = s as any; persist()
  }
  return s
}
/** Second demo project (zones only): a few illustrative alarms so Purnia shows its own data. */
function purniaAlarms(): Alarm[] {
  const at = (h: number) => new Date(SEED_CLOCK - h * 3600e3).toISOString()
  const A = (id: string, z: string, site: string, tag: string, rule: string, kind: string, value: string, priority: Pri, h: number, ack = false): Alarm => ({ id, ulb_id: z, dma_id: null, site, tag, rule_id: 'AR-PUR-' + id.slice(-3), rule, kind, value, priority, condition_active: true, raised_at: at(h), ...(ack ? { ack_at: at(h - 0.3), ack_by: 'Zone operator' } : {}), linked: [], events: [{ at: at(h), what: 'Raised' }] })
  return [A('ALM-PUR-0101', 'ulb_pz2', 'OHT Zone 2', 'LIT 201', 'OHT level low', 'level_low', '18 %', 'P1', 1.2), A('ALM-PUR-0102', 'ulb_pz5', 'Tube well PZ5-TW2', 'FIT 502', 'No flow while pump on', 'no_flow', '0 m³/h', 'P2', 3.5, true),
    A('ALM-PUR-0103', 'ulb_pz1', 'CWR Central', 'PIT 101', 'Pressure low', 'pressure_low', '1.4 bar', 'P2', 6), A('ALM-PUR-0104', 'ulb_pz7', 'Riverside booster', 'PLC-PZ7', 'PLC not sending', 'plc_offline', 'last push 11 min ago', 'P3', 0.4)]
}
/** Escalation reached for an unacknowledged alarm at time ms (matrix minutes after raise). */
export function escalation(a: Alarm, ms = now()) {
  const m = ops().matrix[a.ulb_id] || DEFAULT_MATRIX; const row = m.find(r => r.priority === a.priority); if (!row) return { level: 1, steps: [] as { role: string; at: string }[] }
  const until = a.ack_at ? Date.parse(a.ack_at) : a.closed_at ? Date.parse(a.closed_at) : ms
  const steps = row.levels.filter(l => Date.parse(a.raised_at) + l.after_min * 60e3 <= until).map(l => ({ role: l.role, at: new Date(Date.parse(a.raised_at) + l.after_min * 60e3).toISOString() }))
  return { level: steps.length, steps, channels: row.channels }
}
export const stateOf = (a: Alarm) => a.closed_at ? 'closed' : !a.condition_active ? 'cleared' : a.ack_at ? 'acknowledged' : 'open'
