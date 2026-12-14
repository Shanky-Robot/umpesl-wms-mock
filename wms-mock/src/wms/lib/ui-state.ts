// Small global UI state (theme, show screen IDs, language) with subscribe; persisted safely.
import { useSyncExternalStore } from 'react'
import { safeStorage } from '@mock/storage'
export interface UiState { theme: 'light' | 'dark' | 'system'; showIds: boolean; lang: 'en' | 'hi'; sidebar: boolean; dataMode: 'normal' | 'mixed' | 'stale' | 'nodata' | 'plcoff' | 'bad'; pageState: 'live' | 'loading' | 'empty' | 'error' | 'noperm'; notes: boolean }
const KEY = 'wms-mock-ui'
let st: UiState = { theme: 'system', /* v1.5: follows the computer until the person picks Light or Dark */ showIds: false, lang: 'en', sidebar: true, dataMode: 'normal', pageState: 'live', notes: false }
try { st = { ...st, ...JSON.parse(safeStorage.get(KEY) || '{}') } } catch { /* default */ }
const subs = new Set<() => void>()
const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
function applyTheme() { const dark = st.theme === 'dark' || (st.theme === 'system' && !!mq?.matches); document.documentElement.classList.toggle('dark', dark); document.documentElement.style.colorScheme = dark ? 'dark' : 'light' }
if (typeof document !== 'undefined') applyTheme()
mq?.addEventListener?.('change', applyTheme)
export const ui = {
  get: () => st,
  set(p: Partial<UiState>) { st = { ...st, ...p }; safeStorage.set(KEY, JSON.stringify({ ...st, pageState: 'live' })); if (p.theme) applyTheme(); subs.forEach(f => f()) },
  sub(f: () => void) { subs.add(f); return () => { subs.delete(f) } },
}
export const useUi = () => useSyncExternalStore(ui.sub, ui.get)
