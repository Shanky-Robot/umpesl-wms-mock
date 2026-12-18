// Analytics demo data (BA prompt "Reports and Analytics v1.7", §8, D-161). Deterministic: a fixed random seed per series,
// so every reload and every user sees the same story. Not stored in the DB (no seed bump): generated once per demo day
// and memoised. 13 months of daily values and 30 days of hourly values per DMA (Purnia: per zone).
// Stories: NRW 25–45 % trending down after interventions; Jhansi DMA-02 hidden leak (rising MNF) repaired 22 days ago;
// some days below 90 % completeness ("indicative"); Jhansi DMA-01 and Lakhimpur sub-DMAs have no inlet meter
// ("not measurable", never 0); a few gap days; one evening pressure point below 21 m; a turbidity spike and a
// low-chlorine episode; Etawah pump near 0.16–0.17 kWh/m³; Lakhimpur pump drifting 25 % above its baseline (R4);
// three billing cycles with 60–85 % collection; forecast history long enough in Jhansi, too short in Lakhimpur.
import { now } from './db'
import { f01, f07, f12, f13, f39, f50Mape } from './formulas'

export const DAY = 86400e3
const IST = 19800e3
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const hs = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0 }
const r1 = (v: number) => Math.round(v * 10) / 10, r2 = (v: number) => Math.round(v * 100) / 100
/** YYYY-MM-DD of an IST day start. */
export const ymd = (t: number) => new Date(t + IST).toISOString().slice(0, 10)
/** Start (UTC ms) of the IST day containing t. */
const dayStart = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST

export interface Area { id: string; code: string; name: string; ulb_id: string; ulb: string; kind: 'dma' | 'zone'; metered: boolean; conns: number; pop: number; km: number | null
  base: number; nrw0: number; nrw1: number; hours: number; leak?: { from: number; repair: number }; worsening?: boolean
  subs: { id: string; code: string; metered: boolean; share: number }[] }
export interface Day { d: string; t: number; siv: number | null; bac: number | null; est: number; comp: number; nrw: number | null; pct: number | null; indicative: boolean; estimates: boolean
  mnf: number | null; nnf: number | null; leak: number | null; hours: number | null; p_avg: number | null; recalc: boolean; real: number | null; apparent: number | null }

// Areas: pilot ULBs from the org seed with demo sizes (Jhansi DMA SIV matches the dashboard: 3.9, 1.0, 6.0 ML/d).
const A = (ulb_id: string, ulb: string, code: string, o: Partial<Area> & { base: number; conns: number }): Area => ({ id: `dma_${ulb_id.slice(4)}_${code.slice(-2)}`, code, name: code, ulb_id, ulb, kind: 'dma', metered: true,
  pop: Math.round(o.base * 1000 / (160 + (o.conns % 30))), km: r1(o.conns / 70 + 4), nrw0: 38, nrw1: 30, hours: 6, subs: [], ...o })
const SUBS = (id: string, letters: string, metered: boolean) => letters.split('').map((L, i, all) => ({ id: `${id}_${L.toLowerCase()}`, code: `SDMA-${id.slice(-2)}${L}`, metered, share: (1 + i * 0.3) / all.reduce((a, _, j) => a + 1 + j * 0.3, 0) }))
export const AREAS: Area[] = [
  A('ulb_jhs', 'Jhansi', 'DMA-01', { base: 3900, conns: 1450, metered: false, nrw0: 40, nrw1: 36, hours: 5, km: 22.4 }),
  A('ulb_jhs', 'Jhansi', 'DMA-02', { base: 1030, conns: 984, nrw0: 34, nrw1: 25.4, hours: 7, leak: { from: 75, repair: 22 } }),
  A('ulb_jhs', 'Jhansi', 'DMA-03', { base: 6030, conns: 1214, nrw0: 42, nrw1: 33.8, hours: 4.5, worsening: true }),
  A('ulb_lkp', 'Lakhimpur', 'DMA-01', { base: 1650, conns: 1359, nrw0: 44, nrw1: 37, hours: 6 }),
  A('ulb_lkp', 'Lakhimpur', 'DMA-02', { base: 1210, conns: 1012, nrw0: 39, nrw1: 31, hours: 6.5 }),
  A('ulb_brl', 'Bareilly', 'DMA-01', { base: 1720, conns: 1334, nrw0: 36, nrw1: 29, hours: 7.5 }),
  A('ulb_brl', 'Bareilly', 'DMA-02', { base: 2090, conns: 1647, nrw0: 41, nrw1: 33, hours: 6 }),
  A('ulb_fkb', 'Farrukhabad', 'DMA-01', { base: 2500, conns: 2033, nrw0: 45, nrw1: 38, hours: 5.5 }),
  A('ulb_etw', 'Etawah', 'DMA-01', { base: 1046, conns: 1159, nrw0: 31, nrw1: 25.3, hours: 8, km: 17.1 }),
  A('ulb_etw', 'Etawah', 'DMA-02', { base: 360, conns: 292, nrw0: 33, nrw1: 27, hours: 7.5 }),
  A('ulb_etw', 'Etawah', 'DMA-03', { base: 240, conns: 196, nrw0: 29, nrw1: 24, hours: 8 }),
  A('ulb_etw', 'Etawah', 'DMA-04', { base: 380, conns: 316, nrw0: 35, nrw1: 28, hours: 7 }),
]
AREAS[0].subs = SUBS('dma_jhs_01', 'AB', false); AREAS[1].subs = SUBS('dma_jhs_02', 'AB', true); AREAS[2].subs = SUBS('dma_jhs_03', 'ABC', true)
AREAS[3].subs = SUBS('dma_lkp_01', 'ABCD', false); AREAS[4].subs = SUBS('dma_lkp_02', 'ABC', false)
AREAS[5].subs = SUBS('dma_brl_01', 'ABC', true); AREAS[6].subs = SUBS('dma_brl_02', 'AB', true); AREAS[7].subs = SUBS('dma_fkb_01', 'ABCD', true)
// Purnia zones (stored as ULB nodes, no DMAs): one area per zone.
const PZ: [string, string][] = [['PZ1', 'Zone 1 Central'], ['PZ2', 'Zone 2 North'], ['PZ3', 'Zone 3 East'], ['PZ4', 'Zone 4 South'], ['PZ5', 'Zone 5 West'], ['PZ6', 'Zone 6 Station Road'], ['PZ7', 'Zone 7 Riverside']]
PZ.forEach(([c, n], i) => AREAS.push({ id: 'ulb_' + c.toLowerCase(), code: c, name: n, ulb_id: 'ulb_' + c.toLowerCase(), ulb: n, kind: 'zone', metered: true, conns: 2100 + i * 340, pop: 38000 + i * 5300, km: 30 + i * 3,
  base: 3800 + i * 520, nrw0: 34 + (i % 3) * 3, nrw1: 27 + (i % 4) * 2, hours: 6 + (i % 3), subs: [] }))
export const ULBS = [...new Set(AREAS.map(a => a.ulb_id))]
export const ulbName = (id: string) => AREAS.find(a => a.ulb_id === id)?.ulb || id
export const areasOf = (ulb: string) => AREAS.filter(a => a.ulb_id === ulb)

/** 25 months kept, so "same period last year" works for the 13-month views. */
export const N_DAYS = 760
export const M13 = 395
let memo: { key: string; days: Map<string, Day[]>; hourly: Map<string, { t: number; q: number | null; p: number | null }[]> } | null = null
/** Last complete IST day (the default for meter-based figures). */
export const lastDay = () => dayStart(now()) - DAY

function build() {
  const end = lastDay(); const key = ymd(end); if (memo && memo.key === key) return memo
  const days = new Map<string, Day[]>(); const hourly = new Map<string, { t: number; q: number | null; p: number | null }[]>()
  for (const a of AREAS) {
    const R = rng(hs(a.id)); const out: Day[] = []
    for (let i = N_DAYS - 1; i >= 0; i--) {
      const t = end - i * DAY; const ago = i; const x = 1 - i / (N_DAYS - 1)
      const season = Math.sin((new Date(t).getUTCMonth() + 0.5) / 12 * 2 * Math.PI - 1.2) // dry summer peak
      const siv = a.base * (1 + 0.06 * season + (R() - 0.5) * 0.05)
      // NRW falls after interventions (steeper in the last 5 months), with noise.
      let pct = a.nrw0 + (a.nrw1 - a.nrw0) * Math.min(1, Math.pow(x, 1.6)) + (R() - 0.5) * 2.4
      let leakAdd = 0
      if (a.leak && ago <= a.leak.from && ago > a.leak.repair) leakAdd = (a.leak.from - ago) / (a.leak.from - a.leak.repair) * 9
      if (a.worsening && ago < 40) pct += (40 - ago) * 0.06
      pct += leakAdd
      const gap = R() < 0.0025 || (a.code === 'DMA-03' && a.ulb_id === 'ulb_jhs' && (ago === 9 || ago === 10))
      const comp = R() < 0.07 ? 80 + R() * 9.5 : 91 + R() * 8.5
      const bac = siv * (1 - pct / 100); const est = comp < 95 ? bac * (100 - comp) / 100 * 0.9 : 0
      const mnfBase = siv / 24 * 0.28 + leakAdd * a.base / 2400
      const mnf = gap ? null : mnfBase * (1 + (R() - 0.5) * 0.08)
      const nn = mnf == null ? null : f12(mnf, a.conns).nnf
      const hours = Math.max(2.5, Math.min(10, a.hours + (R() - 0.5) * 1.6 + 0.4 * season))
      const sivM = a.metered && !gap ? Math.round(siv) : null
      const bal = sivM != null ? f01(sivM, Math.round(bac)) : null
      const real = bal?.nrw != null ? bal.nrw - Math.round(bac * 0.03) : null
      out.push({ d: ymd(t), t, siv: sivM, bac: gap ? null : Math.round(bac), est: Math.round(est), comp: r1(comp), nrw: bal?.nrw ?? null, pct: bal?.pct != null ? r1(bal.pct) : null,
        indicative: comp < 90, estimates: est > 0, mnf: mnf == null ? null : r1(mnf), nnf: nn == null ? null : r1(nn), leak: nn == null ? null : f13(nn), hours: gap ? null : r1(hours),
        p_avg: r1(17 + a.hours * 0.8 + (R() - 0.5) * 2), recalc: R() < 0.03, real: real == null ? null : Math.round(real), apparent: sivM != null ? Math.round(bac * 0.03) : null })
    }
    days.set(a.id, out)
    // Hourly, last 30 days: two supply windows (morning and evening); flow outside them is the night minimum.
    const H: { t: number; q: number | null; p: number | null }[] = []; const R2 = rng(hs(a.id + 'h'))
    const morn = Math.round(a.hours * 0.6), eve = Math.max(1, Math.round(a.hours - morn))
    for (let h = 30 * 24 - 1; h >= 0; h--) {
      const t = end + DAY - (h + 1) * 3600e3; const hr = new Date(t + IST).getUTCHours(); const on = (hr >= 5 && hr < 5 + morn) || (hr >= 17 && hr < 17 + eve)
      const peak = a.base / a.hours; const ago = Math.floor(h / 24)
      const night = a.base / 24 * 0.28 * (a.leak && ago > a.leak.repair - 30 ? 1 : 1) * (1 + (R2() - 0.5) * 0.1)
      const q = R2() < 0.004 ? null : on ? peak * (0.85 + R2() * 0.3) : night * (hr >= 2 && hr < 4 ? 0.9 : 1.2)
      const p = on ? 18 + a.hours * 0.9 + (R2() - 0.5) * 3 - (hr >= 18 && a.code === 'DMA-03' && a.ulb_id === 'ulb_jhs' ? 6 : 0) : 1 + R2() * 1.5
      H.push({ t, q: q == null ? null : r1(q), p: r1(p) })
    }
    hourly.set(a.id, H)
  }
  memo = { key, days, hourly }; return memo
}
export const daysOf = (areaId: string) => build().days.get(areaId) || []
export const hourlyOf = (areaId: string) => build().hourly.get(areaId) || []

/** ULB day series: SIV from the source meters (all DMAs, also those without an inlet meter); billed summed. */
export function ulbDays(ulb: string): Day[] {
  const as = areasOf(ulb); if (!as.length) return []; const ds = as.map(a => daysOf(a.id)); const n = ds[0].length; const out: Day[] = []
  for (let i = 0; i < n; i++) {
    const rows = ds.map(d => d[i]); const sivAll = as.reduce((s, a, k) => s + (rows[k].bac != null ? rows[k].bac! / (1 - (rows[k].pct ?? a.nrw1) / 100) : 0), 0)
    const gap = rows.some(x => x.bac == null); const bac = rows.reduce((s, x) => s + (x.bac || 0), 0); const siv = Math.round(sivAll); const b = gap ? null : f01(siv, bac)
    const comp = r1(rows.reduce((s, x) => s + x.comp, 0) / rows.length)
    out.push({ d: rows[0].d, t: rows[0].t, siv: gap ? null : siv, bac: gap ? null : bac, est: rows.reduce((s, x) => s + x.est, 0), comp, nrw: b?.nrw ?? null, pct: b?.pct != null ? r1(b.pct) : null, indicative: comp < 90, estimates: rows.some(x => x.estimates),
      mnf: null, nnf: null, leak: null, hours: r1(rows.reduce((s, x) => s + (x.hours || 0), 0) / rows.length), p_avg: r1(rows.reduce((s, x) => s + (x.p_avg || 0), 0) / rows.length), recalc: false,
      real: b?.nrw != null ? Math.round(b.nrw - bac * 0.03) : null, apparent: Math.round(bac * 0.03) })
  }
  return out
}

/** Period presets (§3): yesterday, 7 d, 30 d, this month, last month, quarter, financial year (April–March), custom. */
export const PERIODS: [string, string][] = [['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'This quarter'], ['fy', 'Financial year'], ['13m', 'Last 13 months']]
export function periodRange(p: string, from?: string | null, to?: string | null): { from: number; to: number; label: string; prev: [number, number]; ly: [number, number] } {
  const end = lastDay(); const d = new Date(end + IST); const y = d.getUTCFullYear(), m = d.getUTCMonth()
  const mStart = (yy: number, mm: number) => Date.UTC(yy, mm, 1) - IST
  let a = end, b = end
  if (p === 'custom' && from && to) { a = Date.parse(from + 'T00:00:00Z') - IST; b = Date.parse(to + 'T00:00:00Z') - IST }
  else if (p === '7d') a = end - 6 * DAY
  else if (p === '30d') a = end - 29 * DAY
  else if (p === 'month') a = mStart(y, m)
  else if (p === 'lastmonth') { a = mStart(y, m - 1); b = mStart(y, m) - DAY }
  else if (p === 'quarter') a = mStart(y, Math.floor(m / 3) * 3)
  else if (p === 'fy') a = mStart(m >= 3 ? y : y - 1, 3)
  else if (p === '13m') a = end - (M13 - 1) * DAY
  a = Math.max(a, end - (N_DAYS - 1) * DAY); b = Math.min(b, end)
  const len = Math.round((b - a) / DAY) + 1; const f = (t: number) => ymd(t).split('-').reverse().join('-')
  return { from: a, to: b, label: len === 1 ? f(a) : `${f(a)} – ${f(b)}`, prev: [a - len * DAY, a - DAY], ly: [a - 365 * DAY, b - 365 * DAY] }
}
export const inRange = (rows: Day[], a: number, b: number) => rows.filter(x => x.t >= a && x.t <= b)
const hAvg = (rows: Day[]) => { const h = rows.filter(x => x.hours != null); return h.length ? r1(h.reduce((s, x) => s + x.hours!, 0) / h.length) : null }
export function sumBal(rows: Day[]) {
  const ok = rows.filter(x => x.siv != null && x.bac != null); const siv = ok.reduce((s, x) => s + x.siv!, 0), bac = ok.reduce((s, x) => s + x.bac!, 0)
  const b = f01(siv, bac); const comp = rows.length ? r1(rows.reduce((s, x) => s + x.comp, 0) / rows.length) : null
  return { n_bal: ok.length, siv, bac, est: rows.reduce((s, x) => s + x.est, 0), nrw: b?.nrw ?? null, pct: b?.pct != null ? r1(b.pct) : null, comp, days: rows.length, valid: rows.filter(x => !x.indicative).length,
    indicative: comp != null && comp < 90, estimates: rows.some(x => x.estimates), hours: hAvg(rows) }
}
/** Monthly roll-up (13 months), labels "Dec 25". */
export function monthly(rows: Day[]) {
  const by = new Map<string, Day[]>(); rows.forEach(x => { const k = x.d.slice(0, 7); by.set(k, [...(by.get(k) || []), x]) })
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return [...by].map(([k, v]) => ({ k, label: `${MN[+k.slice(5) - 1]} ${k.slice(2, 4)}`, ...sumBal(v), real: v.reduce((s, x) => s + (x.real || 0), 0), apparent: v.reduce((s, x) => s + (x.apparent || 0), 0) }))
}

// ── loss events (TP-17, TP-18, F-15, F-16, F-45) ─────────────────────────────────────────────────────────────────────
export const LOSS_CATS = ['Burst', 'Leak', 'Theft', 'Meter error', 'Unknown'] as const
export function lossEvents() {
  const end = lastDay(); const R = rng(77); const out: any[] = []
  const jhs = AREAS.filter(a => a.kind === 'dma')
  for (let i = 0; i < 46; i++) {
    const a = jhs[Math.floor(R() * jhs.length)]; const ago = Math.floor(R() * 380); const cat = LOSS_CATS[Math.floor(R() * R() * 5)]
    const det = r1(0.5 + R() * (cat === 'Leak' ? 60 : 8)); const rep = r1(det + 3 + R() * (cat === 'Burst' ? 20 : 50))
    out.push({ id: `LE-${a.code.slice(-2)}${a.ulb_id.slice(4, 7).toUpperCase()}-${String(400 + i)}`, ulb_id: a.ulb_id, ulb: a.ulb, dma_id: a.id, dma: a.code, category: cat, t: end - ago * DAY + Math.floor(R() * 24) * 3600e3,
      volume: Math.round((cat === 'Burst' ? 180 : cat === 'Leak' ? 420 : 60) * (0.4 + R())), detect_h: det, repair_h: rep, wo: R() < 0.7 ? `WO-${(5100 + i)}` : null, x: R(), y: R() })
  }
  // The Jhansi DMA-02 hidden leak, repaired 22 days ago.
  out.push({ id: 'LE-02JHS-0499', ulb_id: 'ulb_jhs', ulb: 'Jhansi', dma_id: 'dma_jhs_02', dma: 'DMA-02', category: 'Leak', t: end - 22 * DAY + 11 * 3600e3, volume: 6240, detect_h: 1270, repair_h: 1294, wo: 'WO-5188', x: 0.4, y: 0.55, story: 'Hidden leak found by rising MNF; repaired' })
  return out.sort((a, b) => b.t - a.t)
}

// ── energy (EN-01…EN-07, F-39, F-40, F-42) ───────────────────────────────────────────────────────────────────────────
export const PUMPS13: { id: string; ulb: string; ulb_id: string | null; kw: number; design: number; base: number; age: number }[] = [
  ['PMP-01', 'Farrukhabad', 'ulb_fkb', 55, 0.24], ['PMP-02', 'Etawah', 'ulb_etw', 37, 0.165], ['PMP-03', 'Kanpur', null, 90, 0.29], ['PMP-04', 'Bareilly', 'ulb_brl', 75, 0.27], ['PMP-05', 'Pilibhit', null, 45, 0.31],
  ['PMP-06', 'Shahjahanpur', null, 55, 0.28], ['PMP-07', 'Lakhimpur', 'ulb_lkp', 45, 0.26], ['PMP-08', 'Sitapur', null, 37, 0.3], ['PMP-09', 'Jalaun', null, 30, 0.33], ['PMP-10', 'Jalaun', null, 30, 0.34],
  ['PMP-11', 'Banda', null, 45, 0.29], ['PMP-12', 'Lalitpur', null, 37, 0.32], ['PMP-13', 'Lucknow', null, 110, 0.25],
  // Jhansi pumps from the energy seed (master IDs PMP-15…PMP-20), so the pilot ULB has its own energy figures.
  ['PMP-15', 'Jhansi', 'ulb_jhs', 30, 0.23], ['PMP-16', 'Jhansi', 'ulb_jhs', 45, 0.28], ['PMP-17', 'Jhansi', 'ulb_jhs', 110, 0.33], ['PMP-18', 'Jhansi', 'ulb_jhs', 110, 0.35], ['PMP-19', 'Jhansi', 'ulb_jhs', 37, 0.31], ['PMP-20', 'Jhansi', 'ulb_jhs', 37, 0.4]
].map(([id, ulb, ulb_id, kw, base], i) => ({ id: id as string, ulb: ulb as string, ulb_id: ulb_id as string | null, kw: kw as number, base: base as number, design: r2((base as number) * 0.95), age: [6, 4, 17, 9, 12, 16, 8, 5, 19, 3, 11, 7, 14, 9, 13, 6, 6, 18, 18][i] }))
const pmemo = new Map<string, any[]>()
export function pumpDays(id: string): { d: string; t: number; kwh: number; m3: number; sec: number; hours: number; pf: number }[] {
  const mk = id + ymd(lastDay()); if (pmemo.has(mk)) return pmemo.get(mk)!
  const p = PUMPS13.find(x => x.id === id)!; const R = rng(hs(id)); const end = lastDay(); const out: { d: string; t: number; kwh: number; m3: number; sec: number; hours: number; pf: number }[] = []
  for (let i = N_DAYS - 1; i >= 0; i--) {
    const t = end - i * DAY; const hours = 14 + R() * 6; const drift = id === 'PMP-07' && i < 24 ? 1.32 : 1
    const sec = p.base * drift * (1 + (R() - 0.5) * 0.04); const kwh = p.kw * hours * (0.92 + R() * 0.08); const m3 = kwh / sec
    out.push({ d: ymd(t), t, kwh: Math.round(kwh), m3: Math.round(m3), sec: r2(sec * 1000) / 1000, hours: r1(hours), pf: r2(0.86 + R() * 0.1) })
  }
  pmemo.set(mk, out); return out
}
export function pumpSummary(id: string, a: number, b: number) {
  const ds = pumpDays(id); const win = ds.filter(x => x.t >= a && x.t <= b); const base = ds.filter(x => x.t < a && x.t >= a - 30 * DAY)
  const kwh = win.reduce((s, x) => s + x.kwh, 0), m3 = win.reduce((s, x) => s + x.m3, 0); const sec30 = base.length ? base.reduce((s, x) => s + x.kwh, 0) / base.reduce((s, x) => s + x.m3, 0) : undefined
  const p = PUMPS13.find(x => x.id === id)!; const s = f39(kwh, m3, sec30)
  return { id, ulb: p.ulb, ulb_id: p.ulb_id, kw: p.kw, age: p.age, hours: r1(win.reduce((t, x) => t + x.hours, 0)), kwh, m3, sec: s?.sec ?? null, sec30: sec30 ? Math.round(sec30 * 10000) / 10000 : null, above: s?.above ?? null, rule: !!s?.rule,
    pf: win.length ? r2(win.reduce((t, x) => t + x.pf, 0) / win.length) : null, design: p.design, loss_kwh: Math.max(0, Math.round(kwh - m3 * p.design)), field_test: p.age > 15 }
}

// ── water quality (TP-34, F-43) ─────────────────────────────────────────────────────────────────────────────────────
export const WQ_POINTS = [['WTP outlet', 'ulb_jhs'], ['TW-04', 'ulb_jhs'], ['CWR Lahargird', 'ulb_jhs'], ['TW-3 Lahargird', 'ulb_jhs'], ['OHT Kheri', 'ulb_lkp'], ['WTP Lakhimpur', 'ulb_lkp'], ['OHT Civil Lines', 'ulb_brl'], ['TW-2 Etawah', 'ulb_etw']] as const
export function wqDays(site: string) {
  const R = rng(hs('wq' + site)); const end = lastDay(); const out: { d: string; t: number; cl: number | null; ntu: number | null; ph: number | null }[] = []
  for (let i = 89; i >= 0; i--) {
    const t = end - i * DAY; const gap = R() < 0.02
    let cl = 0.5 + (R() - 0.5) * 0.3, ntu = 0.5 + R() * 0.4, ph = 7.2 + (R() - 0.5) * 0.5
    if (site === 'CWR Lahargird' && i >= 12 && i <= 15) cl = 0.12 + R() * 0.05 // low-chlorine episode
    if (site === 'WTP outlet' && (i === 6 || i === 7)) ntu = i === 6 ? 6.2 : 2.4 // turbidity spike (P1 above 5 NTU)
    out.push({ d: ymd(t), t, cl: gap ? null : r2(cl), ntu: gap ? null : r2(ntu), ph: gap ? null : r1(ph) })
  }
  return out
}
export const WQ_LIMITS = { cl: [0.2, 1.0], ntu: 1, ntu_p1: 5, ph: [6.5, 8.5] }

// ── billing (M8-13): three cycles per zone (DMA), collection 60–85 %, outstanding in all age bands ─────────────────
export function billing(ulb: string) {
  const as = areasOf(ulb); const R = rng(hs('bill' + ulb)); const cycles = ['Sep 2026', 'Oct 2026', 'Nov 2026']
  const zones = as.map(a => { const billed = Math.round(a.conns * (210 + R() * 60)); const col = 0.6 + R() * 0.25
    const out = Math.round(billed * (1 - col) * 2.4); const bands = [0.38, 0.27, 0.17, 0.18].map(f => Math.round(out * f * (0.8 + R() * 0.4)))
    return { zone: a.code, connections: a.conns, billed, collected: Math.round(billed * col), outstanding: bands.reduce((s, x) => s + x, 0), bands, oldest_days: 95 + Math.floor(R() * 200) } })
  const months = cycles.map((c, i) => { const b = zones.reduce((s, z) => s + z.billed, 0) * (0.96 + i * 0.03); const col = (0.66 + i * 0.06 + (R() - 0.5) * 0.04); return { cycle: c, billed: Math.round(b), collected: Math.round(b * col), pct: r1(col * 100) } })
  return { cycles, zones, months, status: 'Nov 2026 cycle: bills issued 05-12-2026; payments open' }
}

// ── service operations (M7-08, F-44, F-45) ─────────────────────────────────────────────────────────────────────────
export const CMP_TYPES = ['No water', 'Low pressure', 'Leakage', 'Dirty water', 'Billing'] as const
export function service(ulb: string) {
  const R = rng(hs('svc' + ulb)); const MN = ['Dec 25', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26', 'May 26', 'Jun 26', 'Jul 26', 'Aug 26', 'Sep 26', 'Oct 26', 'Nov 26', 'Dec 26']
  const byType = CMP_TYPES.map(t => { const closed = 30 + Math.floor(R() * 40); const inSla = Math.round(closed * (0.62 + R() * 0.32)); return { type: t, closed, in_sla: inSla, hours: Math.round(closed * (12 + R() * 30)) } })
  const mttr = MN.map((m, i) => ({ m, v: r1(34 - i * 0.9 + (R() - 0.5) * 5) }))
  const backlog = ['0–2 d', '3–7 d', '8–15 d', '> 15 d'].map((b, i) => ({ band: b, ...Object.fromEntries(CMP_TYPES.map(t => [t, Math.max(0, Math.round((12 - i * 3) * R()))])) }))
  const weeks = Array.from({ length: 13 }, (_, i) => ({ w: `W${i + 1}`, opened: 18 + Math.floor(R() * 14), closed: 16 + Math.floor(R() * 15) }))
  return { byType, mttr, backlog, weeks }
}

// ── forecast and anomalies (TP-12, TP-15, F-21, F-50) ─────────────────────────────────────────────────────────────
export const FORECAST_HISTORY: Record<string, number> = { ulb_jhs: 112, ulb_lkp: 41, ulb_brl: 63, ulb_fkb: 20, ulb_etw: 95 }
export function forecast(ulb: string, horizon: 7 | 30) {
  const ds = ulbDays(ulb); const hist = ds.slice(-60); const end = lastDay(); const R = rng(hs('fc' + ulb))
  const sw = (k: number) => [1, 2, 3, 4].map(w => hist[hist.length - 7 * w + (k % 7) - 7]?.siv || hist[hist.length - 1].siv!).reduce((a, b) => a + b, 0) / 4
  const level = hist.slice(-7).reduce((s, x) => s + (x.siv || 0), 0) / [0, 1, 2, 3, 4, 5, 6].reduce((s, k) => s + sw(k), 0)
  const fc = Array.from({ length: horizon }, (_, k) => { const v = Math.round(sw(k + 1) * level); const band = v * (0.04 + k * 0.004); return { d: ymd(end + (k + 1) * DAY), v, lo: Math.round(v - band), hi: Math.round(v + band) } })
  const back = hist.slice(-14).filter(x => x.siv != null && x.siv > 0).map(x => [x.siv!, Math.round(x.siv! * (1 + (R() - 0.5) * 0.06))] as [number, number])
  return { history: hist.map(x => ({ d: x.d, v: x.siv })), forecast: fc, mape: f50Mape(back), clean_days: FORECAST_HISTORY[ulb] ?? 0 }
}
/** Statistical anomaly band for one tag: rolling 7-day median ± 3 × MAD (F-21); flagged points are reviews, not alarms. */
export function anomalySeries(areaId: string) {
  // Same hour of day over the previous 7 days: rolling median ± 3 × MAD (F-21), so the daily peaks are not flagged.
  const all = hourlyOf(areaId); const H = all.slice(-14 * 24); const off = all.length - H.length; const R = rng(hs('an' + areaId))
  return H.map((h, i) => { const j = off + i; const w = [1, 2, 3, 4, 5, 6, 7].map(k => all[j - 24 * k]?.q).filter((v): v is number => v != null).sort((a, b) => a - b); const med = w[Math.floor(w.length / 2)] ?? 0
    const mad = Math.max(w.length ? w.map(v => Math.abs(v - med)).sort((a, b) => a - b)[Math.floor(w.length / 2)] : 0, med * 0.04); const spike = R() < 0.008 ? 1.6 : 1
    const v = h.q == null ? null : r1(h.q * spike); const lo = r1(Math.max(0, med - 3 * mad)), hi = r1(med + 3 * mad); return { t: h.t, v, lo, hi, flag: v != null && (v > hi || v < lo) } })
}
/** ULB population figure used for LPCD (F-07): connections × 5 unless a population is entered. */
export function lpcd(ulb: string, rows: Day[]) {
  const as = areasOf(ulb); const conns = as.reduce((s, a) => s + a.conns, 0); const pop = as.reduce((s, a) => s + a.pop, 0); const b = sumBal(rows); const n = rows.filter(x => x.siv != null && x.bac != null).length || 1
  return f07(b.siv / n, b.bac / n, conns, 5, pop)
}
