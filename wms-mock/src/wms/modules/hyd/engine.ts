// v1.4 §2.4, §5.1 · One EPANET run, shared by the build script (scripts/v14/run-base.mjs) and the browser worker (sim.worker.ts).
// Engine: OWA-EPANET 2.2 compiled to WebAssembly by epanet-js 0.9.0 (MIT), loaded explicitly from epanet-js/engines/v2.2
// (V14-Q6; the package default is 2.3.5). The caller supplies the engine factory so Node and the browser can load the
// .wasm their own way. Only run set-up values are changed (duration, steps, start time, demand multiplier, initial tank
// levels); pipes, nodes, valve settings and pump status are never touched (network editing is Phase 2, M4-12).
import { Project } from 'epanet-js'
import { Workspace } from 'epanet-js/slim'

// EPANET toolkit codes (epanet2_enums.h). Plain numbers so this file has no enum objects at run time.
const NODE = { Elevation: 0, BaseDemand: 1, TankLevel: 8, Demand: 9, Head: 10, Pressure: 11, TankDiam: 17, TankVolume: 24 }
const LINK = { Diameter: 0, Flow: 8, Velocity: 9, Headloss: 10, Status: 11, Setting: 12, Energy: 13, PumpState: 16, PumpEffic: 17 }
const COUNT = { Node: 0, Tank: 1, Link: 2, Pattern: 3 }
const TIME = { Duration: 0, HydStep: 1, QualStep: 2, PatternStep: 3, PatternStart: 4, ReportStep: 5, ReportStart: 6, StartTime: 10 }
const OPT = { DemandMult: 4, GlobalPrice: 9 }
export const NODE_KIND = ['junction', 'reservoir', 'tank'] as const
export const LINK_KIND = ['cv', 'pipe', 'pump', 'PRV', 'PSV', 'PBV', 'FCV', 'TCV', 'GPV'] as const

export interface RunSetup {
  hours: number            // 0 = steady state (single period)
  hydStepMin: number       // hydraulic time step
  reportStepMin: number    // values are kept at this interval
  startSec?: number        // clock time of day the run starts (s after midnight IST); patterns start there too
  multiplier?: number      // global demand multiplier (default: the file's own)
  tankLevels?: Record<string, number> // initial levels (m) by tank id; others keep the model value
  averageDemand?: boolean  // steady state at average demand: every junction demand pattern set to 1.0
}
export interface PumpEnergy { id: string; kwh: number; avg_kw: number; peak_kw: number; hours_on: number; efficiency: number | null; cost: number | null }
export interface RunResult {
  engine: string; engine_version: number; setup: RunSetup
  times: number[]                       // seconds after the run start
  node_ids: string[]; node_kind: number[]; elev: number[]
  link_ids: string[]; link_kind: number[]; diam: number[]
  demand: number[][]; head: number[][]; pressure: number[][]              // [time][node]
  flow: number[][]; velocity: number[][]; headloss: number[][]; status: number[][]; setting: number[][] // [time][link]
  tank_ids: string[]; tank_level: number[][]; tank_volume: number[][]     // [time][tank]
  energy: PumpEnergy[]; warnings: string[]; report: string; ms: number; file: { duration_h: number; hyd_step_min: number; pattern_step_min: number; start_sec: number }
}

/** Run set-up only: the [TIMES] start clock time of the run (the network is not touched). */
export function withStartClock(text: string, startSec: number): string {
  const s = ((Math.round(startSec) % 86400) + 86400) % 86400; const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60)
  const line = ` Start ClockTime    ${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  const rows = text.split(/\n/); let sec = ''; const out: string[] = []; let done = false
  for (const row of rows) { const t = row.trim().toUpperCase()
    if (t.startsWith('[')) { if (sec === '[TIMES]' && !done) { out.push(line); done = true } sec = t.replace(/\s+/g, '') }
    if (sec === '[TIMES]' && /^START\s+CLOCKTIME/.test(t)) continue
    out.push(row) }
  if (!done) { if (sec === '[TIMES]') out.push(line); else out.splice(Math.max(0, out.findIndex(x => /^\s*\[END\]/i.test(x))) || out.length, 0, '[TIMES]', line) }
  return out.join('\n')
}

const r = (v: number, d: number) => { const k = 10 ** d; return Math.round(v * k) / k }

/** Opens a Workspace with the EPANET 2.2 engine. `engine` is EpanetEngine from epanet-js/engines/v2.2 (with wasm options bound). */
export async function openWorkspace(engine: () => Promise<any>): Promise<any> { const ws = new Workspace(); await ws.loadModuleVersion(engine); return ws }

/** Runs one simulation. `onProgress` gets 0..1. Throws Error("EPANET Error nnn: …") when the model cannot be solved. */
export function simulate(ws: any, text: string, setup: RunSetup, onProgress?: (f: number) => void): RunResult {
  const t0 = Date.now(); const warnings: string[] = []
  const ow = console.warn; console.warn = (...a: any[]) => { warnings.push(a.join(' ').replace(/^epanet-js \(Warning (\d+)\): /, 'WARNING $1: ')) }
  const pr = new Project(ws)
  try {
    ws.writeFile('net.inp', setup.startSec != null ? withStartClock(text, setup.startSec) : text)
    pr.open('net.inp', 'net.rpt', '')
    const file = { duration_h: pr.getTimeParameter(TIME.Duration) / 3600, hyd_step_min: pr.getTimeParameter(TIME.HydStep) / 60, pattern_step_min: pr.getTimeParameter(TIME.PatternStep) / 60, start_sec: pr.getTimeParameter(TIME.StartTime) }
    const nN = pr.getCount(COUNT.Node), nL = pr.getCount(COUNT.Link)
    const node_ids: string[] = [], node_kind: number[] = [], elev: number[] = [], link_ids: string[] = [], link_kind: number[] = [], diam: number[] = []
    for (let i = 1; i <= nN; i++) { node_ids.push(pr.getNodeId(i)); node_kind.push(pr.getNodeType(i)); elev.push(r(pr.getNodeValue(i, NODE.Elevation), 3)) }
    for (let i = 1; i <= nL; i++) { link_ids.push(pr.getLinkId(i)); link_kind.push(pr.getLinkType(i)); diam.push(pr.getLinkValue(i, LINK.Diameter)) }
    const tankIdx = node_kind.map((k, i) => k === 2 ? i + 1 : 0).filter(Boolean)
    // run set-up (not network edits)
    if (setup.averageDemand) {
      const pats = new Set<number>()
      for (let i = 1; i <= nN; i++) if (node_kind[i - 1] === 0) { const nd = pr.getNumberOfDemands(i); for (let d = 1; d <= nd; d++) { const p = pr.getDemandPattern(i, d); if (p > 0) pats.add(p) } }
      for (const p of pats) { const L = pr.getPatternLength(p); for (let k = 1; k <= L; k++) pr.setPatternValue(p, k, 1) }
    }
    if (setup.multiplier != null) pr.setOption(OPT.DemandMult, setup.multiplier)
    const dur = Math.round(setup.hours * 3600)
    pr.setTimeParameter(TIME.Duration, dur)
    pr.setTimeParameter(TIME.HydStep, Math.max(60, Math.round(setup.hydStepMin * 60)))
    pr.setTimeParameter(TIME.ReportStep, Math.max(60, Math.round(setup.reportStepMin * 60)))
    pr.setTimeParameter(TIME.ReportStart, 0)
    pr.setTimeParameter(TIME.QualStep, Math.min(300, Math.max(60, Math.round(setup.hydStepMin * 60))))
    // EPANET 2.2 cannot set the start clock time through the toolkit (2.3 can), so it is written into [TIMES] above;
    // patterns are shifted to start at the same clock time, so a 06:00 run uses the 06:00 demand multipliers.
    if (setup.startSec != null) pr.setTimeParameter(TIME.PatternStart, ((Math.round(setup.startSec) % 86400) + 86400) % 86400)
    for (const [id, lvl] of Object.entries(setup.tankLevels || {})) { try { const i = pr.getNodeIndex(id); if (node_kind[i - 1] === 2) pr.setNodeValue(i, NODE.TankLevel, lvl) } catch { warnings.push(`Tank ${id} not in this model: initial level ignored`) } }
    try { pr.setStatusReport(1) } catch { /* older engines */ }
    const ev = ws.version; const res: RunResult = { engine: `EPANET ${Math.floor(ev / 10000)}.${Math.floor(ev / 100) % 100}${ev % 100 ? '.' + (ev % 100) : ''} (epanet-js 0.9.0, WebAssembly)`, engine_version: ev, setup, times: [], node_ids, node_kind, elev, link_ids, link_kind, diam: diam.map(d => r(d, 1)), demand: [], head: [], pressure: [], flow: [], velocity: [], headloss: [], status: [], setting: [], tank_ids: tankIdx.map(i => node_ids[i - 1]), tank_level: [], tank_volume: [], energy: [], warnings, report: '', ms: 0, file }
    const pumpIdx = link_kind.map((k, i) => k === 2 ? i + 1 : 0).filter(Boolean)
    const acc = pumpIdx.map(i => ({ id: link_ids[i - 1], kwh: 0, peak: 0, on: 0, effSum: 0, effW: 0 }))
    const rep = Math.max(60, Math.round(setup.reportStepMin * 60))
    pr.openH(); pr.initH(0)
    let tstep = 0
    do {
      const t = pr.runH()
      if (t % rep === 0 && t <= dur && (res.times.length === 0 || res.times[res.times.length - 1] !== t)) {
        res.times.push(t)
        const dm: number[] = [], hd: number[] = [], ps: number[] = []
        for (let i = 1; i <= nN; i++) { dm.push(r(pr.getNodeValue(i, NODE.Demand), 4)); hd.push(r(pr.getNodeValue(i, NODE.Head), 3)); ps.push(r(pr.getNodeValue(i, NODE.Pressure), 3)) }
        res.demand.push(dm); res.head.push(hd); res.pressure.push(ps)
        const fl: number[] = [], ve: number[] = [], hl: number[] = [], st: number[] = [], se: number[] = []
        for (let i = 1; i <= nL; i++) { fl.push(r(pr.getLinkValue(i, LINK.Flow), 3)); ve.push(r(pr.getLinkValue(i, LINK.Velocity), 3)); hl.push(r(pr.getLinkValue(i, LINK.Headloss), 3)); st.push(pr.getLinkValue(i, LINK.Status)); se.push(r(pr.getLinkValue(i, LINK.Setting), 3)) }
        res.flow.push(fl); res.velocity.push(ve); res.headloss.push(hl); res.status.push(st); res.setting.push(se)
        res.tank_level.push(tankIdx.map(i => r(pr.getNodeValue(i, NODE.Head) - pr.getNodeValue(i, NODE.Elevation), 3)))
        res.tank_volume.push(tankIdx.map(i => r(pr.getNodeValue(i, NODE.TankVolume), 1)))
      }
      tstep = pr.nextH()
      // energy: time-weighted over every hydraulic step, as EPANET's energy report does
      if (tstep > 0) acc.forEach((a, k) => { const i = pumpIdx[k]; const kw = pr.getLinkValue(i, LINK.Energy); const on = pr.getLinkValue(i, LINK.Status) > 0 && Math.abs(pr.getLinkValue(i, LINK.Flow)) > 1e-6
        if (on) { a.kwh += kw * tstep / 3600; a.peak = Math.max(a.peak, kw); a.on += tstep; const e0 = pr.getLinkValue(i, LINK.PumpEffic); const e = e0 <= 1.5 ? e0 * 100 : e0; if (e > 0) { a.effSum += e * tstep; a.effW += tstep } } })
      if (onProgress && dur > 0) onProgress(Math.min(1, t / dur))
    } while (tstep > 0)
    pr.closeH()
    let price: number | null = null; try { price = pr.getOption(OPT.GlobalPrice) } catch { /* not set */ }
    res.energy = acc.map(a => ({ id: a.id, kwh: r(a.kwh, 1), avg_kw: a.on ? r(a.kwh / (a.on / 3600), 2) : 0, peak_kw: r(a.peak, 2), hours_on: r(a.on / 3600, 2), efficiency: a.effW ? r(a.effSum / a.effW, 1) : null, cost: price ? r(a.kwh * price, 2) : null }))
    pr.close()
    try { res.report = ws.readFile('net.rpt') } catch { res.report = '' }
    for (const l of res.report.split(/\r?\n/)) if (/WARNING/i.test(l)) warnings.push(l.trim())
    res.warnings = [...new Set(warnings)].slice(0, 200)
    res.ms = Date.now() - t0
    return res
  } catch (e: any) {
    try { pr.close() } catch { /* closed */ }
    let rpt = ''; try { rpt = ws.readFile('net.rpt') } catch { /* none */ }
    const err = new Error(String(e?.message || e)) as Error & { report?: string; warnings?: string[] }
    err.report = rpt; err.warnings = warnings; throw err
  } finally { console.warn = ow }
}

/** Pressure, head, flow at one reporting step as id → value maps (for colouring and the inspector). */
export function stepMaps(res: RunResult, k: number) {
  const node = (arr: number[][]) => Object.fromEntries(res.node_ids.map((id, i) => [id, arr[k]?.[i]]))
  const link = (arr: number[][]) => Object.fromEntries(res.link_ids.map((id, i) => [id, arr[k]?.[i]]))
  return { pressure: node(res.pressure), head: node(res.head), demand: node(res.demand), flow: link(res.flow), velocity: link(res.velocity), headloss: link(res.headloss), status: link(res.status), setting: link(res.setting) }
}
