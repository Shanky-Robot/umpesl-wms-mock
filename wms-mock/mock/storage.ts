// localStorage can throw (sandboxed iframe, private mode, file://). Fall back to memory silently.
const mem = new Map<string, string>()
function ls(): Storage | null { try { const s = window.localStorage; const k = '__wms_t'; s.setItem(k, '1'); s.removeItem(k); return s } catch { return null } }
let store: Storage | null | undefined
export const safeStorage = {
  get(k: string): string | null { if (store === undefined) store = ls(); try { return store ? store.getItem(k) : mem.get(k) ?? null } catch { return mem.get(k) ?? null } },
  set(k: string, v: string) { if (store === undefined) store = ls(); try { if (store) store.setItem(k, v); else mem.set(k, v) } catch { mem.set(k, v) } },
  keys(): string[] { if (store === undefined) store = ls(); try { if (store) return Array.from({ length: store.length }, (_, i) => store!.key(i)!).filter(Boolean) } catch { /* memory */ } return [...mem.keys()] },
  del(k: string) { if (store === undefined) store = ls(); try { store ? store.removeItem(k) : mem.delete(k) } catch { mem.delete(k) } },
}
