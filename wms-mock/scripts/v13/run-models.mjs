// v1.3 build-time hydraulic runs (called by scripts/v13/build-gis.py; can also run alone).
// For every delivered EPANET .inp it runs epanet-js (EPANET 2.2, MIT) three ways and writes <name>.model.json:
//   base  steady state, every demand pattern forced to 1.0 (average demand)      -> same keys as the old jhansi.model.json
//   peak  steady state, every demand pattern forced to 2.5 (old "peak x 2.5")    -> same keys as the old jhansi.model.json
//   eps   24 h extended period with the file's own patterns / times (Duration 0 -> 24 h, 1 h step), hourly values 0..23
// The browser never runs a solver; it only reads these numbers, always labelled "modelled".
// Usage: node scripts/v13/run-models.mjs <jobs.json>
//   jobs.json = [{ "name": "jhansi", "inp": "/abs/path.inp", "out": "/abs/out/jhansi.model.json" }, ...]
// Prints a JSON summary (one entry per job) on stdout.
import fs from 'node:fs'
import { Project, Workspace, NodeProperty, LinkProperty, InitHydOption, CountType, TimeParameter, NodeType } from 'epanet-js'

const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const r2 = v => Math.round(v * 100) / 100
const r3 = v => Math.round(v * 1000) / 1000
const H = 3600, DAY = 24 * H

async function openProject(text) {
  const ws = new Workspace(); await ws.loadModule()
  const pr = new Project(ws)
  ws.writeFile('net.inp', text)
  pr.open('net.inp', 'r.rpt', 'o.bin')
  return { ws, pr }
}

/** Indices of patterns used by junction demands (pump / valve patterns are left alone). */
function demandPatterns(pr) {
  const s = new Set(); const n = pr.getCount(CountType.NodeCount)
  for (let i = 1; i <= n; i++) {
    if (pr.getNodeType(i) !== NodeType.Junction) continue
    const nd = pr.getNumberOfDemands(i)
    for (let d = 1; d <= nd; d++) { const p = pr.getDemandPattern(i, d); if (p > 0) s.add(p) }
  }
  return [...s]
}

function warningsFrom(ws) {
  let t = ''; try { t = ws.readFile('r.rpt') } catch { return [] }
  const lines = t.split(/\r?\n/).map(l => l.trim()).filter(l => /WARNING|Error|disconnected|unbalanced|negative pressures/i.test(l))
  return [...new Set(lines)].slice(0, 40)
}

async function steady(text, factor) {
  const { ws, pr } = await openProject(text)
  try {
    for (const p of demandPatterns(pr)) { const L = pr.getPatternLength(p); for (let k = 1; k <= L; k++) pr.setPatternValue(p, k, factor) }
    pr.setTimeParameter(TimeParameter.Duration, 0)
    pr.solveH()
    const nN = pr.getCount(CountType.NodeCount), nL = pr.getCount(CountType.LinkCount)
    const pressure = {}, flow = {}, velocity = {}
    for (let i = 1; i <= nN; i++) pressure[pr.getNodeId(i)] = r2(pr.getNodeValue(i, NodeProperty.Pressure))
    for (let i = 1; i <= nL; i++) { const id = pr.getLinkId(i); flow[id] = r3(pr.getLinkValue(i, LinkProperty.Flow)); velocity[id] = r3(pr.getLinkValue(i, LinkProperty.Velocity)) }
    pr.close()
    return { pressure, flow, velocity, warnings: warningsFrom(ws) }
  } catch (e) { try { pr.close() } catch {} ; e.warnings = warningsFrom(ws); throw e }
}

async function eps(text) {
  const { ws, pr } = await openProject(text)
  const fileDuration = pr.getTimeParameter(TimeParameter.Duration)
  const fileStep = pr.getTimeParameter(TimeParameter.HydStep)
  let note = null
  if (!fileDuration) { pr.setTimeParameter(TimeParameter.Duration, DAY); pr.setTimeParameter(TimeParameter.HydStep, H); note = 'File Duration was 0: run as 24 h, 1 h step, with its own patterns.' }
  else if (fileDuration < DAY) { pr.setTimeParameter(TimeParameter.Duration, DAY); note = `File Duration ${fileDuration / H} h extended to 24 h.` }
  const nN = pr.getCount(CountType.NodeCount), nL = pr.getCount(CountType.LinkCount)
  const nodeIds = [], tankIdx = [], linkIds = []
  for (let i = 1; i <= nN; i++) { nodeIds.push(pr.getNodeId(i)); if (pr.getNodeType(i) === NodeType.Tank) tankIdx.push(i) }
  for (let i = 1; i <= nL; i++) linkIds.push(pr.getLinkId(i))
  const pressure = Object.fromEntries(nodeIds.map(id => [id, []])), flow = Object.fromEntries(linkIds.map(id => [id, []]))
  const tank_level = Object.fromEntries(tankIdx.map(i => [nodeIds[i - 1], []]))
  const times = []
  try {
    pr.openH(); pr.initH(InitHydOption.NoSave)
    let tstep = 1
    do {
      const t = pr.runH()
      if (t % H === 0 && t < DAY && !times.includes(t / H)) {
        times.push(t / H)
        for (let i = 1; i <= nN; i++) pressure[nodeIds[i - 1]].push(r2(pr.getNodeValue(i, NodeProperty.Pressure)))
        for (let i = 1; i <= nL; i++) flow[linkIds[i - 1]].push(r2(pr.getLinkValue(i, LinkProperty.Flow)))
        for (const i of tankIdx) tank_level[nodeIds[i - 1]].push(r2(pr.getNodeValue(i, NodeProperty.Head) - pr.getNodeValue(i, NodeProperty.Elevation)))
      }
      tstep = pr.nextH()
    } while (tstep > 0)
    pr.closeH(); pr.close()
  } catch (e) { try { pr.close() } catch {} ; e.warnings = warningsFrom(ws); throw e }
  return { times, pressure, flow, tank_level, note, file_duration_h: fileDuration / H, file_hyd_step_h: fileStep / H, warnings: warningsFrom(ws) }
}

// epanet-js reports EPANET warnings (codes 1-6) through console.warn; collect them per run instead of printing.
let engineWarnings = []
console.warn = (...a) => { engineWarnings.push(a.join(' ').replace(/^epanet-js \(Warning (\d+)\): /, 'W$1 ')) }
/** Junction IDs, and the subset used for p_min / p_max: junctions that are not the end of a pump or valve
 *  (the model-only suction / valve-end nodes sit at ~0-3 m and would hide the service pressures). */
async function junctionIds(text) {
  const { pr } = await openProject(text); const all = new Set(), ends = new Set()
  const n = pr.getCount(CountType.NodeCount), l = pr.getCount(CountType.LinkCount)
  for (let i = 1; i <= n; i++) if (pr.getNodeType(i) === NodeType.Junction) all.add(pr.getNodeId(i))
  for (let i = 1; i <= l; i++) if (pr.getLinkType(i) > 1) { const { node1, node2 } = pr.getLinkNodes(i); ends.add(pr.getNodeId(node1)); ends.add(pr.getNodeId(node2)) }
  pr.close(); return { all, service: new Set([...all].filter(id => !ends.has(id))) }
}
const errMsg = e => String(e?.message || e)
const errCode = e => { const m = /Error (\d+)/.exec(errMsg(e)); return m ? +m[1] : null }
const summary = []
for (const job of jobs) {
  const text = fs.readFileSync(job.inp, 'latin1')
  const out = { engine: 'EPANET 2.2 (epanet-js 0.9.0), solved at build time from the delivered .inp', label: 'Modelled - not a measurement. base = average demand (demand patterns = 1), peak = demand x 2.5, eps = 24 h with the file patterns.', inp: job.inp.split('/').slice(-1)[0], ok: true, error: null, warnings: [] }
  const s = { name: job.name, inp: job.inp, ok: true, error: null, error_code: null }
  engineWarnings = []
  try {
    const { all: JA, service: J } = await junctionIds(text)
    const b = await steady(text, 1), p = await steady(text, 2.5), e = await eps(text)
    out.base = { pressure: b.pressure, flow: b.flow, velocity: b.velocity }
    out.peak = { pressure: p.pressure, flow: p.flow, velocity: p.velocity }
    out.eps = { times: e.times, pressure: e.pressure, flow: e.flow, tank_level: e.tank_level, note: e.note, file_duration_h: e.file_duration_h, file_hyd_step_h: e.file_hyd_step_h }
    out.warnings = [...new Set([...b.warnings, ...p.warnings, ...e.warnings])]
    out.engine_warnings = Object.entries(engineWarnings.reduce((a, w) => (a[w] = (a[w] || 0) + 1, a), {})).map(([w, n]) => `${w} (x${n}, across base/peak/eps)`)
    // A run where some node shows an absurd pressure means part of the network has no path to a source.
    const absurd = Object.values(b.pressure).filter(v => Math.abs(v) > 1000).length
    if (absurd) { out.ok = false; out.error = `Hydraulically unbalanced: ${absurd} nodes with |pressure| > 1000 m (no path to a source).` }
    const jv = o => Object.entries(o).filter(([k]) => J.has(k)).map(x => x[1]).flat()
    s.junctions = JA.size; s.service_junctions = J.size
    s.p_min = r2(Math.min(...jv(b.pressure))); s.p_max = r2(Math.max(...jv(b.pressure)))
    s.peak_p_min = r2(Math.min(...jv(p.pressure))); s.peak_p_max = r2(Math.max(...jv(p.pressure)))
    s.eps_p_min = r2(Math.min(...jv(e.pressure))); s.eps_p_max = r2(Math.max(...jv(e.pressure)))
    s.neg_pressure_junctions_base = jv(b.pressure).filter(v => v < 0).length
    s.below_21m_base = jv(b.pressure).filter(v => v < 21).length
    out.junctions = [...JA]; out.stats_scope = 'p_min / p_max over junctions that are not pump or valve end nodes'
    s.hours = e.times.length; s.note = e.note
    s.warnings = out.warnings.length; s.warning_sample = out.warnings.slice(0, 5); s.engine_warnings = out.engine_warnings
    s.ok = out.ok; s.error = out.error
    out.p_min = s.p_min; out.p_max = s.p_max
  } catch (e) {
    out.ok = false; out.error = errMsg(e); out.error_code = errCode(e); out.warnings = e.warnings || []
    s.ok = false; s.error = out.error; s.error_code = out.error_code; s.warning_sample = (e.warnings || []).slice(0, 5)
  }
  fs.writeFileSync(job.out, JSON.stringify(out))
  s.bytes = fs.statSync(job.out).size
  summary.push(s)
}
process.stdout.write(JSON.stringify(summary, null, 1))
