// v1.4 §5.4 · Run summary and advice-only recommendations from a RunResult. Limits: 21 m terminal pressure and 2 m/s
// velocity, both "assumed" (V14-Q2) until the client confirms. Recommendations are advice; there is no Apply (SEC-01).
import type { RunResult } from './engine'
export const P_MIN = 21, V_MAX = 2
export interface RunSummary { p_min: number; p_min_node: string; p_min_t: number; p_max: number; p_max_node: string; low_nodes: number; low_hours: number; neg_nodes: number; fast_pipes: number; v_max: number; v_max_pipe: string
  tanks: { id: string; min: number; max: number; start: number; end: number }[]; pumps: { id: string; hours: number; kwh: number; avg_kw: number }[]; energy_kwh: number; warnings: number; steps: number }
/** `exclude`: pump and valve end nodes (suction / delivery points, not service points), left out of the pressure figures. */
export function summarise(res: RunResult, exclude: Set<string> = new Set()): RunSummary {
  const J = res.node_kind.map((k, i) => k === 0 && !exclude.has(res.node_ids[i]) ? i : -1).filter(i => i >= 0); const P = res.link_kind.map((k, i) => k <= 1 ? i : -1).filter(i => i >= 0)
  let p_min = Infinity, p_max = -Infinity, p_min_node = '', p_max_node = '', p_min_t = 0, v_max = 0, v_max_pipe = ''
  const low = new Set<number>(), neg = new Set<number>(), fast = new Set<number>(); let lowSteps = 0
  res.times.forEach((t, k) => { let anyLow = false
    for (const i of J) { const p = res.pressure[k][i]; if (p < p_min) { p_min = p; p_min_node = res.node_ids[i]; p_min_t = t } if (p > p_max) { p_max = p; p_max_node = res.node_ids[i] } if (p < P_MIN) { low.add(i); anyLow = true } if (p < 0) neg.add(i) }
    if (anyLow) lowSteps++
    for (const i of P) { const v = Math.abs(res.velocity[k][i]); if (v > v_max) { v_max = v; v_max_pipe = res.link_ids[i] } if (v > V_MAX) fast.add(i) } })
  const stepH = res.times.length > 1 ? (res.times[1] - res.times[0]) / 3600 : 0
  const tanks = res.tank_ids.map((id, j) => { const s = res.tank_level.map(r => r[j]); return { id, min: Math.min(...s), max: Math.max(...s), start: s[0], end: s[s.length - 1] } })
  const pumps = res.energy.map(e => ({ id: e.id, hours: e.hours_on, kwh: e.kwh, avg_kw: e.avg_kw }))
  return { p_min: +p_min.toFixed(2), p_min_node, p_min_t, p_max: +p_max.toFixed(2), p_max_node, low_nodes: low.size, low_hours: +Math.min(lowSteps * stepH, res.setup?.hours || lowSteps * stepH).toFixed(2), neg_nodes: neg.size, fast_pipes: fast.size, v_max: +v_max.toFixed(2), v_max_pipe,
    tanks, pumps, energy_kwh: +pumps.reduce((a, p) => a + p.kwh, 0).toFixed(1), warnings: res.warnings.length, steps: res.times.length }
}
export interface Advice { id: string; area: string; finding: string; advice: string; elements: string[] }
export function recommend(res: RunResult, s: RunSummary, tanksMax: Record<string, number> = {}, exclude: Set<string> = new Set()): Advice[] {
  const out: Advice[] = []
  if (s.low_nodes) { const J = res.node_kind.map((k, i) => k === 0 && !exclude.has(res.node_ids[i]) ? i : -1).filter(i => i >= 0); const worst = J.map(i => ({ id: res.node_ids[i], p: Math.min(...res.pressure.map(r => r[i])) })).filter(x => x.p < P_MIN).sort((a, b) => a.p - b.p).slice(0, 8)
    out.push({ id: 'A1', area: 'Pressure', finding: `${s.low_nodes} junctions fall below ${P_MIN} m (assumed terminal pressure) for up to ${s.low_hours} h; lowest ${s.p_min} m at ${s.p_min_node}.`, advice: 'Review the supply hours, valve settings feeding these junctions and the demand allocation before the next supply cycle. Check with field pressure readings.', elements: worst.map(w => w.id) }) }
  if (s.neg_nodes) out.push({ id: 'A2', area: 'Pressure', finding: `${s.neg_nodes} junctions have negative pressure in the model.`, advice: 'Negative modelled pressure means the network cannot meet demand there; check elevations, closed links and the demand multiplier.', elements: [] })
  if (s.fast_pipes) { const P = res.link_kind.map((k, i) => k <= 1 ? i : -1).filter(i => i >= 0); const worst = P.map(i => ({ id: res.link_ids[i], v: Math.max(...res.velocity.map(r => Math.abs(r[i]))) })).filter(x => x.v > V_MAX).sort((a, b) => b.v - a.v).slice(0, 8)
    out.push({ id: 'A3', area: 'Velocity', finding: `${s.fast_pipes} pipes run above ${V_MAX} m/s (assumed limit); highest ${s.v_max} m/s in ${s.v_max_pipe}.`, advice: 'High velocity raises head loss and surge risk. Review pump scheduling or flow-control settings upstream of these pipes.', elements: worst.map(w => w.id) }) }
  for (const t of s.tanks) { const mx = tanksMax[t.id]; if (mx && t.max >= 0.97 * mx) out.push({ id: 'A4-' + t.id, area: 'Tank', finding: `${t.id} reaches ${t.max.toFixed(2)} m of ${mx.toFixed(2)} m (overflow risk).`, advice: `Reduce inflow to ${t.id} near its peak level, for example by shortening the inlet pumping hours.`, elements: [t.id] })
    if (t.min <= 0.5) out.push({ id: 'A5-' + t.id, area: 'Tank', finding: `${t.id} drains to ${t.min.toFixed(2)} m.`, advice: `Start filling ${t.id} earlier or lower the outflow during peak demand.`, elements: [t.id] }) }
  if (!out.length) out.push({ id: 'A0', area: 'Network', finding: `All junctions stay at or above ${P_MIN} m and pipes at or below ${V_MAX} m/s for the whole run.`, advice: 'No action suggested by the model for this set-up.', elements: [] })
  return out
}
/** The run's .inp: the model file with the run set-up written into [TIMES] and [OPTIONS] (network unchanged). */
export function runInp(text: string, setup: { hours: number; hydStepMin: number; reportStepMin: number; startSec?: number; multiplier?: number }, head: string): string {
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`
  const s = ((setup.startSec || 0) % 86400 + 86400) % 86400; const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60)
  const times = { DURATION: hm(setup.hours * 60), 'HYDRAULIC TIMESTEP': hm(setup.hydStepMin), 'REPORT TIMESTEP': hm(setup.reportStepMin), 'REPORT START': '0:00', 'PATTERN START': `${h}:${String(mi).padStart(2, '0')}`, 'START CLOCKTIME': `${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` }
  const rows = text.split(/\r?\n/); const out: string[] = [`; ${head}`]; let sec = ''; const done = new Set<string>()
  const keyOf = (t: string) => Object.keys(times).find(k => t.toUpperCase().replace(/\s+/g, ' ').startsWith(k))
  for (const row of rows) { const t = row.trim()
    if (t.startsWith('[')) { if (sec === '[TIMES]') for (const [k, v] of Object.entries(times)) if (!done.has(k)) out.push(` ${k.split(' ').map(w => w[0] + w.slice(1).toLowerCase()).join(' ')}\t${v}`)
      if (sec === '[OPTIONS]' && setup.multiplier != null && !done.has('DM')) out.push(` Demand Multiplier\t${setup.multiplier}`)
      sec = t.toUpperCase().replace(/\s+/g, '') }
    if (sec === '[TIMES]') { const k = keyOf(t); if (k) { done.add(k); out.push(` ${row.trim().slice(0, k.length)}\t${(times as any)[k]}`); continue } }
    if (sec === '[OPTIONS]' && /^DEMAND\s+MULTIPLIER/i.test(t) && setup.multiplier != null) { done.add('DM'); out.push(` Demand Multiplier\t${setup.multiplier}`); continue }
    out.push(row) }
  return out.join('\n')
}
/** Pump and valve end nodes of a model (from .inp JSON or parseInp output). */
export const linkEnds = (m: { pumps: any[]; valves: any[] }) => new Set<string>([...m.pumps, ...m.valves].flatMap((l: any) => [l.n1, l.n2]))
