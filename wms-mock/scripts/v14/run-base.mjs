// v1.4 §2.4 · Base results for every delivered model version, so the Model map opens with results before any browser run.
// Same engine wrapper as the browser worker (src/wms/modules/hyd/engine.ts, EPANET 2.2 from epanet-js/engines/v2.2):
//   eps     24 h extended period with the file's own patterns, 1 h hydraulic and report step, start 00:00
//   steady  steady state at average demand (every junction demand pattern = 1.0)
// Written per model to src/wms/modules/hyd/data/<key>.base.json in a compact form: per reporting step, per element, in the
// order of node_ids / link_ids. Pressure and velocity are kept (not derived) so the browser shows exactly EPANET's values.
// This extends scripts/v13/run-models.mjs (which still feeds the GIS map) with every result EPANET gives per time step.
// Usage: node scripts/v14/run-base.mjs                          (EPANET 2.2, writes src/wms/modules/hyd/data)
//        node scripts/v14/run-base.mjs --engine v2.3.5 --out DIR (QA only: same runs on another engine, for check-models.py)
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { ROOT, readClean, variants } from './sources.mjs'
import { openWorkspace, simulate } from '../../src/wms/modules/hyd/engine.ts'

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const ENGINE = arg('--engine', 'v2.2'); const OUT = path.resolve(arg('--out', path.join(ROOT, 'src/wms/modules/hyd/data')))
const require = createRequire(import.meta.url)
const { default: EpanetEngine } = await import(`epanet-js/engines/${ENGINE}`)
const wasmBinary = fs.readFileSync(path.join(path.dirname(require.resolve(`epanet-js/engines/${ENGINE}`)), 'EpanetEngine.wasm'))
const ws = await openWorkspace(() => EpanetEngine({ wasmBinary }))
console.error('engine version', ws.version); fs.mkdirSync(OUT, { recursive: true })
const pick = (res, steady) => ({ engine: res.engine, engine_version: res.engine_version, setup: res.setup, file: res.file, times: res.times, node_ids: res.node_ids, node_kind: res.node_kind, elev: res.elev, link_ids: res.link_ids, link_kind: res.link_kind, diam: res.diam,
  demand: res.demand, head: res.head, pressure: res.pressure, flow: res.flow, velocity: res.velocity, headloss: res.headloss, status: res.status, setting: res.setting,
  tank_ids: res.tank_ids, tank_level: res.tank_level, tank_volume: res.tank_volume, energy: res.energy, warnings: res.warnings, report: res.report.slice(0, 60000), ms: res.ms,
  steady: steady && { head: steady.head[0], pressure: steady.pressure[0], demand: steady.demand[0], flow: steady.flow[0], velocity: steady.velocity[0], headloss: steady.headloss[0], status: steady.status[0], warnings: steady.warnings } })
const summary = []
for (const v of variants()) {
  const { text } = readClean(v.inp)
  const out = { key: v.key, inp: v.inp, label: 'Model – EPANET 2.2 result solved at build time from the delivered .inp; not a measurement.' }
  try {
    const eps = simulate(ws, text, { hours: 24, hydStepMin: 60, reportStepMin: 60, startSec: 0 })
    const st = simulate(ws, text, { hours: 0, hydStepMin: 60, reportStepMin: 60, averageDemand: true })
    Object.assign(out, { ok: true }, pick(eps, st))
    const J = eps.node_kind.map((k, i) => k === 0 ? i : -1).filter(i => i >= 0)
    const ps = eps.pressure.flatMap(row => J.map(i => row[i]))
    summary.push({ key: v.key, steps: eps.times.length, ms: eps.ms, p_min: Math.min(...ps), p_max: Math.max(...ps), neg: ps.filter(x => x < 0).length, warnings: eps.warnings.length, kwh: eps.energy.reduce((t, e) => t + e.kwh, 0).toFixed(1) })
  } catch (e) { Object.assign(out, { ok: false, error: e.message, warnings: e.warnings || [], report: (e.report || '').slice(0, 20000) }); summary.push({ key: v.key, ok: false, error: e.message }) }
  fs.writeFileSync(path.join(OUT, `${v.key}.base.json`), JSON.stringify(out))
}
console.log(JSON.stringify(summary, null, 1))
