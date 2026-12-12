// Must be the first import. In a sandboxed iframe without allow-same-origin, even `typeof localStorage` throws a
// SecurityError, and some libraries (MSW's cookie store) touch it at import time. Replace it with an in-memory Storage.
function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return { get length() { return m.size }, clear: () => m.clear(), getItem: k => m.has(k) ? m.get(k)! : null, key: i => [...m.keys()][i] ?? null, removeItem: k => { m.delete(k) }, setItem: (k, v) => { m.set(k, String(v)) } }
}
for (const name of ['localStorage', 'sessionStorage'] as const) {
  try { void window[name] } catch { try { Object.defineProperty(window, name, { value: memoryStorage(), configurable: true }) } catch { /* leave as is */ } }
}
export {}
