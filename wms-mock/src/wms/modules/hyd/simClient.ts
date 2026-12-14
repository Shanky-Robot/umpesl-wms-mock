// v1.4 §5.1 · Simulation queue: one worker per browser tab, runs one after another (queued → running with % → done/failed).
import SimWorker from './sim.worker?worker&inline'
import type { RunResult, RunSetup } from './engine'

type Job = { id: string; text: string; setup: RunSetup; onProgress: (p: number) => void; resolve: (r: RunResult) => void; reject: (e: Error) => void }
let worker: Worker | null = null; const queue: Job[] = []; let busy: Job | null = null
/** Set when the worker failed before its first message (file:// single-file build): later runs solve on the page thread. */
let onPage = false; let heard = false
export const engineWhere = () => onPage ? 'page thread (worker unavailable)' : 'Web Worker'
const listeners = new Set<() => void>()
export const onQueue = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const queueState = () => ({ running: busy?.id || null, queued: queue.map(j => j.id) })
const emit = () => listeners.forEach(f => f())
function next() {
  if (busy || !queue.length) return
  busy = queue.shift()!; emit()
  if (onPage) { const j = busy; import('./simLocal').then(m => m.solveHere(j.text, j.setup, j.onProgress)).then(r => { busy = null; j.resolve(r) }, e => { busy = null; j.reject(e instanceof Error ? e : new Error(String(e))) }).finally(() => { emit(); next() }); return }
  if (!worker) { worker = new SimWorker(); worker.onmessage = (e: MessageEvent) => { heard = true; const m = e.data; if (!busy || m.id !== busy.id) return
    if (m.type === 'progress') busy.onProgress(m.p)
    else { const j = busy; busy = null; m.type === 'done' ? j.resolve(m.res) : j.reject(new Error(m.error)); emit(); next() } }
    worker.onerror = (e: ErrorEvent) => { e.preventDefault?.(); worker?.terminate(); worker = null
      if (!heard && busy) { onPage = true; next2(); return }
      const j = busy; busy = null; j?.reject(new Error('The simulation engine could not start in this browser' + (e.message ? ': ' + e.message : '.'))); emit(); next() } }
  worker.postMessage({ id: busy.id, text: busy.text, setup: busy.setup })
}
/** Retry the job that was waiting on the worker, now on the page thread. */
function next2() { if (busy) { queue.unshift(busy); busy = null } next() }
/** Queue a run. Resolves with the result; rejects with "EPANET Error nnn: …" when the model cannot be solved. */
export function runSimulation(id: string, text: string, setup: RunSetup, onProgress: (p: number) => void = () => {}): Promise<RunResult> {
  return new Promise((resolve, reject) => { queue.push({ id, text, setup, onProgress, resolve, reject }); emit(); next() })
}
/** Stop the running job (the worker is replaced) or drop a queued one. */
export function cancelSimulation(id: string) {
  const qi = queue.findIndex(j => j.id === id); if (qi >= 0) { queue.splice(qi, 1)[0].reject(new Error('Cancelled before it started')); emit(); return }
  if (busy?.id === id) { worker?.terminate(); worker = null; const j = busy; busy = null; j.reject(new Error('Stopped by the user')); emit(); next() }
}
