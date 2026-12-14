// Small global UI state (theme, show screen IDs, language) with subscribe; persisted safely.
import { useSyncExternalStore } from 'react'
import { safeStorage } from '@mock/storage'
export interface UiState { theme: 'light' | 'dark' | 'system'; showIds: boolean; lang: 'en' | 'hi'; sidebar: boolean; dataMode: 'normal' | 'mixed' | 'stale' | 'nodata' | 'plcoff' | 'bad'; pageState: 'live' | 'loading' | 'empty' | 'error' | 'noperm'; notes: boolean; viewport: 'off' | 'desktop' | 'laptop' | 'tablet' | 'phone'; calc?: boolean }
const KEY = 'wms-mock-ui'
let st: UiState = { theme: 'light', showIds: false, lang: 'en', sidebar: true, dataMode: 'normal', pageState: 'live', notes: false, viewport: 'off' }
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
/** Viewport switcher (BA prompt v1.1 §9): framed console widths. The console's responsive rules are container queries on .v12. */
export const VIEWPORTS: Record<UiState['viewport'], number | null> = { off: null, desktop: 1440, laptop: 1024, tablet: 768, phone: 390 }
