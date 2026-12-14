// v1.4 §5.1 · Simulation worker: OWA-EPANET 2.2 (epanet-js 0.9.0, MIT, WebAssembly) off the main thread, so the page stays
// responsive. The .wasm is inlined as base64 (works from file:// and offline). One worker per tab; runs one at a time
// (the queue is in simClient.ts). Input: model text + run set-up. Output: progress messages, then the full RunResult.
import { EpanetEngine } from 'epanet-js/engines/v2.2'
import { EPANET22_WASM_B64 } from './engine22.wasm'
import { openWorkspace, simulate, type RunSetup } from './engine'

let ws: any = null
async function workspace() {
  if (ws) return ws
  const bin = Uint8Array.from(atob(EPANET22_WASM_B64), c => c.charCodeAt(0))
  ws = await openWorkspace(() => EpanetEngine({ wasmBinary: bin } as any)); return ws
}
self.onmessage = async (e: MessageEvent<{ id: string; text: string; setup: RunSetup }>) => {
  const { id, text, setup } = e.data
  try {
    const w = await workspace(); let last = 0
    const res = simulate(w, text, setup, f => { const p = Math.round(f * 100); if (p !== last) { last = p; (self as any).postMessage({ id, type: 'progress', p }) } })
    ;(self as any).postMessage({ id, type: 'done', res })
  } catch (err: any) { (self as any).postMessage({ id, type: 'error', error: String(err?.message || err) }) }
}
