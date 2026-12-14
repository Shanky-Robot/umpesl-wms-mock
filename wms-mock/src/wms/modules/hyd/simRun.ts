// v1.4 §5.1–5.2 · Start a simulation: POST /admin/wms/simulations (permission simulation:run, audited, 202) → solve in the
// worker (queued → running with % → done / failed) → PATCH the status and summary → PUT the results with the run.
import { saveHyd, type SimRun } from '@mock/hyd'
import { persistQuiet } from '@mock/db'
import { api } from '../../lib/api'
import { inpText } from './data'
import { runSimulation } from './simClient'
import { summarise, linkEnds } from './summary'
import { parseInp } from './inp'
import { putResult } from './runs'
import type { RunResult, RunSetup } from './engine'

export interface StartInput { ulb_id: string; model_key: string; version: string; setup: RunSetup; scenario: string; start_ist: string; boundary: string }
const setProgress = (id: string, p: number) => { saveHyd(h => { const x = h.runs.find(y => y.id === id); if (x && x.status !== 'done' && x.status !== 'failed') { x.status = 'running'; x.progress = p } }); persistQuiet() }
/** Solve a run that exists in the store (new or seeded) and record its outcome. */
export async function solveRun(r: SimRun, text?: string): Promise<RunResult> {
  const t = text ?? await inpText(r.model_key!)
  await api(`/admin/wms/simulations/${r.id}`, { method: 'PATCH', body: { status: 'running', progress: 0 } }).catch(() => {})
  try {
    const res = await runSimulation(r.id, t, r.setup, p => setProgress(r.id, p))
    await api(`/admin/wms/simulations/${r.id}/results`, { method: 'PUT', body: res }).catch(() => putResult(r.id, res))
    await api(`/admin/wms/simulations/${r.id}`, { method: 'PATCH', body: { status: 'done', summary: summarise(res, linkEnds(parseInp(t))), warnings: res.warnings.slice(0, 50), ms: res.ms, engine: res.engine } })
    return res
  } catch (e: any) {
    await api(`/admin/wms/simulations/${r.id}`, { method: 'PATCH', body: { status: 'failed', error: String(e?.message || e) } }).catch(() => {})
    throw e
  }
}
/** Seeded runs (or runs from another browser) keep only their set-up: solve them again here, without a new audit entry. */
export async function resolveLocally(r: SimRun): Promise<RunResult> {
  const text = await inpText(r.model_key!); const res = await runSimulation(r.id + ':local', text, r.setup); await putResult(r.id, res)
  if (!r.summary) { saveHyd(h => { const x = h.runs.find(y => y.id === r.id); if (x) { x.summary = summarise(res, linkEnds(parseInp(text))); x.warnings = res.warnings.slice(0, 50); x.ms = res.ms; x.engine = res.engine } }) }
  return res
}
export async function startSimulation(p: StartInput): Promise<SimRun> {
  const { simulation } = await api<{ simulation: SimRun }>('/admin/wms/simulations', { method: 'POST', body: p })
  solveRun(simulation).catch(() => {})
  return simulation
}
