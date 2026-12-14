// v1.4 §5 · Results the Model map can show: the base 24 h EPS and steady state solved at build time, and every finished
// simulation run of this model version. Run results are kept with the run (in memory and IndexedDB, as the mock's
// "results store"); a seeded run with no stored result is solved again in the worker from its stored set-up.
import { useEffect, useState } from 'react'
import { onDB } from '@mock/db'
import { hyd, type SimRun } from '@mock/hyd'
import { loadBase } from './data'
import type { RunResult } from './engine'
import { putResult, getResult } from '@mock/simResults'

export interface LoadedRun { id: string; kind: 'base' | 'steady' | 'run'; label: string; res: RunResult | null; error?: string; run?: SimRun; startIst?: string }
export { putResult, getResult }
/** Steady state stored in base.json as single arrays; shaped as a one-step RunResult. */
function steadyOf(b: any): RunResult | null { const s = b?.steady; if (!s?.pressure) return null
  return { ...b, setup: { ...b.setup, hours: 0 }, times: [0], demand: [s.demand], head: [s.head], pressure: [s.pressure], flow: [s.flow], velocity: [s.velocity], headloss: [s.headloss], status: [s.status], setting: [b.setting?.[0] || []], tank_level: [b.tank_level?.[0] || []], tank_volume: [b.tank_volume?.[0] || []], energy: [], warnings: s.warnings || [] } }
export const runLabel = (r: LoadedRun | null) => !r ? 'no results' : r.label

/** Results of a model version, newest first after the base results. */
export function useRuns(town: string, key: string, nonce = 0): LoadedRun[] {
  const [base, setBase] = useState<any>(null); const [tick, setTick] = useState(0); const [stored, setStored] = useState<Record<string, RunResult | null>>({})
  useEffect(() => onDB(() => setTick(t => t + 1)), [])
  useEffect(() => { setBase(null); loadBase(key).then(setBase) }, [key])
  const runs = hyd().runs.filter(r => r.model_key === key && r.status === 'done')
  useEffect(() => { let live = true; Promise.all(runs.map(r => getResult(r.id).then(x => [r.id, x] as const))).then(xs => { if (live) setStored(Object.fromEntries(xs)) }); return () => { live = false } }, [key, tick, nonce])
  if (!base) return []
  const out: LoadedRun[] = [
    { id: 'base', kind: 'base', label: `Base run · 24 h EPS from 00:00 · ${base.engine?.split(' (')[0] || 'EPANET 2.2'}`, res: base.ok === false ? null : base, error: base.error },
    { id: 'steady', kind: 'steady', label: 'Base steady state (average demand)', res: steadyOf(base) },
  ]
  for (const r of runs) out.push({ id: r.id, kind: 'run', run: r, startIst: r.start_ist, res: stored[r.id] || null, label: `${r.id} · ${r.horizon_h} h · ${r.step_min} min${r.setup?.multiplier && r.setup.multiplier !== 1 ? ' · demand × ' + r.setup.multiplier : ''}`, error: stored[r.id] ? undefined : 'Results not in this browser yet. Open the run in Simulations to solve it from its stored set-up.' })
  return out
}
