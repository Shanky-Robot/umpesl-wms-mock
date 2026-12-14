// v1.4 §5.1 · Fallback when the simulation worker cannot start: the single-file demo build opened from disk (file://) gets a
// blob:null URL, and Chrome refuses to load a module worker from it. The same EPANET 2.2 engine then runs on the page's
// own thread (the page pauses briefly during a run). Loaded only when needed. DECISIONS D-63.
import { EpanetEngine } from 'epanet-js/engines/v2.2'
import { EPANET22_WASM_B64 } from './engine22.wasm'
import { openWorkspace, simulate, type RunSetup, type RunResult } from './engine'

let ws: any = null
export async function solveHere(text: string, setup: RunSetup, onProgress: (p: number) => void): Promise<RunResult> {
  if (!ws) { const bin = Uint8Array.from(atob(EPANET22_WASM_B64), c => c.charCodeAt(0)); ws = await openWorkspace(() => EpanetEngine({ wasmBinary: bin } as any)) }
  await new Promise(r => setTimeout(r, 0)); let last = 0
  return simulate(ws, text, setup, f => { const p = Math.round(f * 100); if (p !== last) { last = p; onProgress(p) } })
}
