// v1.4 §5.2 · Simulation results store of the mock ("results are stored with the run"): IndexedDB in this browser, with an
// in-memory cache. A real backend keeps them server-side; the shape is the RunResult of src/wms/modules/hyd/engine.ts.
const mem = new Map<string, any>()
const DB = 'wms-mock-results'; const STORE = 'runs'
function idb(): Promise<IDBDatabase | null> { return new Promise(res => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => res(null) } catch { res(null) } }) }
export async function putResult(id: string, res: any) { mem.set(id, res); const d = await idb(); if (!d) return
  await new Promise<void>(ok => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(res, id); t.oncomplete = () => ok(); t.onerror = () => ok() }) }
export async function getResult(id: string): Promise<any | null> { if (mem.has(id)) return mem.get(id); const d = await idb(); if (!d) return null
  return new Promise(ok => { const t = d.transaction(STORE, 'readonly'); const g = t.objectStore(STORE).get(id); g.onsuccess = () => { if (g.result) mem.set(id, g.result); ok(g.result || null) }; g.onerror = () => ok(null) }) }
export const hasResultCached = (id: string) => mem.has(id)
