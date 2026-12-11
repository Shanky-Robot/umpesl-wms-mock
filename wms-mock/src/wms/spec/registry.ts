import screensJson from '@mock/screens.json'
import m2 from './generated/m2-data.json'

export interface Screen {
  id: string; no: string; title: string; module: string; channel: 'auth' | 'console' | 'operator' | 'consumer' | 'portal' | 'print'
  kind: string; phase: 'MVP' | 'EXP' | 'Proposed'; roles: string; reqs: string; purpose: string; next: string; where: string
  nav: string; side: string; chapter: number; chapterTitle: string; route: string; source: string; hasOverlay?: boolean
  m2page?: string; m2opts?: Record<string, any>; v11?: string; api?: string[]; cerbos?: string; file?: string; comps?: string[]
}
export const SCREENS: Screen[] = (screensJson as any).screens
export const CHAPTERS: string[] = (screensJson as any).chapters
export const M2DATA = m2 as any
export const byId = new Map(SCREENS.map(s => [s.id, s]))
export const pathOf = (s: Screen) => s.route.split('?')[0]

/** Menu key (v1.2 nav / LAND key) → route. */
export const NAV_ROUTE: Record<string, string> = {}
for (const [key, target] of Object.entries<string>(M2DATA.LAND)) {
  const s = byId.get(target)
  if (s) NAV_ROUTE[key] = pathOf(s)
  else { const p = M2DATA.META.pages.find((x: any) => x.id === target); if (p) NAV_ROUTE[key] = p.route }
}
NAV_ROUTE['inbox'] = '/inbox'

/** M2 page route patterns (v1.2 Module 2 Final UI routes). */
const M2_PATTERNS: [RegExp, string][] = (M2DATA.META.pages as any[]).filter(p => p.route.startsWith('/')).map(p => {
  const re = p.id === 'dwg' ? /^\/settings\/scada\/diagrams\/import-dwg$/ : new RegExp('^' + p.route.replace(/\[id\]/g, '([^/]+)') + '$')
  return [re, p.id] as [RegExp, string]
})
export function m2PageForPath(path: string): { page: string; param?: string } | null {
  for (const [re, page] of M2_PATTERNS) { const m = path.match(re); if (m) return { page, param: m[1] } }
  return null
}
/** Screen for a pathname + query (exact route match first, then path match). */
export function screenFor(pathname: string, search: string): Screen | undefined {
  const full = pathname + (search || '')
  const exact = SCREENS.find(s => s.route === full); if (exact) return exact
  const sameP = SCREENS.filter(s => pathOf(s) === pathname)
  if (sameP.length) return sameP.find(s => !s.route.includes('?')) || sameP[0]
  const m = m2PageForPath(pathname); if (m) return SCREENS.find(s => s.m2page === m.page && !s.route.includes('?')) || SCREENS.find(s => s.m2page === m.page)
  return undefined
}
export function nextId(s: Screen): string | null { const m = s.next.match(/^([A-Z]{2,4}-[A-Z0-9]+-?[0-9A-Z]*)/); return m && byId.has(m[1]) ? m[1] : null }
/** Route for an M2 page id (as used by the prototype's data-go). */
export function m2Route(page: string, p?: string, mode?: string): string {
  const meta = (M2DATA.META.pages as any[]).find(x => x.id === page); if (!meta) return '/'
  if (page === 'dwg') return '/settings/scada/diagrams/import-dwg'
  let r = meta.route.replace('[id]', p || (page === 'plant' ? 'WTP' : page === 'builder' ? 'D-TW3' : 'TW3'))
  if (mode) r += '?mode=' + encodeURIComponent(mode)
  return r
}
