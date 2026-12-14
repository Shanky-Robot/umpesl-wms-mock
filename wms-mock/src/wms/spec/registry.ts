import screensJson from '@mock/screens.json'
import m2 from './generated/m2-data.json'

export interface Screen {
  id: string; no: string; title: string; module: string; channel: 'auth' | 'console' | 'operator' | 'consumer' | 'portal' | 'print'
  kind: string; phase: 'MVP' | 'EXP' | 'Proposed'; roles: string; reqs: string; purpose: string; next: string; where: string
  nav: string; side: string; chapter: number; chapterTitle: string; route: string; source: string; hasOverlay?: boolean
  m2page?: string; m2opts?: Record<string, any>; v11?: string; api?: string[]; cerbos?: string; file?: string; comps?: string[]
}
/** Screens added by BA prompt v1.0 (not in the v1.2 set of 271). IDs ADD-nn. */
export const ADDED: Screen[] = [
  { id: 'ADD-01', no: '272', title: 'Logos per level', module: 'CFG', channel: 'console', kind: 'web', phase: 'MVP', roles: 'SA all levels; PA own project and its ULBs; UA view', reqs: 'CA-15 M1-17', purpose: 'Set one logo for the platform, each project, each circle/zone and each ULB; a level without its own logo shows the level above (BA prompt §4).', next: 'ADD-02 Local bodies', where: 'Settings › Project › Logos', nav: 'logos', side: 'settings', chapter: 9, chapterTitle: 'Go-live', route: '/settings/project-logos', source: 'Added (BA prompt v1.0)' },
  { id: 'ADD-02', no: '273', title: 'Local bodies: data-live flag and go-live checklist', module: 'UAM', channel: 'console', kind: 'web', phase: 'MVP', roles: 'SA, PA switch; MG, UA view', reqs: 'M1-19 14.6', purpose: 'Each local body carries its own data-live flag so ULBs go live in waves; alarms, notifications and KPIs run only while it is on.', next: 'WEB-M1-33 Project access', where: 'Settings › Project › Local bodies', nav: 'ulbs', side: 'settings', chapter: 9, chapterTitle: 'Go-live', route: '/settings/local-bodies', source: 'Added (BA prompt v1.0)' },
  { id: 'ADD-04', no: '274', title: 'Data retention', module: 'CFG', channel: 'console', kind: 'web', phase: 'MVP', roles: 'SA, PA, UA, SUP view', reqs: 'AV-08 M1-10 SEC-12', purpose: 'Read-only information page: how long each kind of data is kept and where.', next: 'WEB-M1-36 Recycle bin', where: 'Settings › Data › Data retention', nav: 'retention', side: 'settings', chapter: 9, chapterTitle: 'Go-live', route: '/settings/data-retention', source: 'Added (BA prompt v1.0)' },
  { id: 'ADD-05', no: '275', title: 'Equipment datasheets and pump curves', module: 'ENA', channel: 'console', kind: 'web', phase: 'MVP', roles: 'SA, PA, DE edit; MG, UA, CR view', reqs: 'CA-16 M5-10 EN-03 F-34 F-35', purpose: 'Rated values, pump curve points (editable, audited), source file and page, and the efficiency flag per ULB, seeded from the electrical data received 12-12-2026.', next: 'WEB-EN-05 Equipment performance', where: 'Settings › Energy › Equipment datasheets', nav: 'datasheets', side: 'settings', chapter: 9, chapterTitle: 'Go-live', route: '/settings/energy/datasheets', source: 'Added (BA prompt v1.1 §8.5)' },
  { id: 'ADD-06', no: '276', title: 'Parameters and defaults', module: 'CFG', channel: 'console', kind: 'web', phase: 'MVP', roles: 'SA, PA edit (via the owning screens); UA, MG, DE view', reqs: 'CA-14 15.2 F-01..F-50', purpose: 'Every configurable default in PRD 15.2 and the Settings column of F-01 to F-50, with its default, who may edit it and what it feeds.', next: 'WEB-CA-07 Thresholds', where: 'Settings › General › Parameters', nav: 'params', side: 'settings', chapter: 9, chapterTitle: 'Go-live', route: '/settings/parameters', source: 'Added (BA prompt v1.1 §10)' },
]
export const SCREENS: Screen[] = [...(screensJson as any).screens, ...ADDED]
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
// Menu places for the added screens.
for (const a of ADDED) NAV_ROUTE[a.nav] = a.route
{ const g = (name: string) => (M2DATA.NAVSET as [string, [string, string, string?, number?][]][]).find(x => x[0] === name)
  const pr = g('Project'); if (pr && !pr[1].some(x => x[0] === 'logos')) pr[1].push(['ulbs', 'Local bodies'], ['logos', 'Logos'])
  const da = g('Data'); if (da && !da[1].some(x => x[0] === 'retention')) da[1].unshift(['retention', 'Data retention'])
  const ge = g('General'); if (ge && !ge[1].some(x => x[0] === 'params')) ge[1].push(['params', 'Parameters'])
  const nav = M2DATA.NAVSET as [string, [string, string, string?, number?][]][]; if (!nav.some(x => x[0] === 'Energy')) nav.splice(nav.findIndex(x => x[0] === 'Operations') + 1, 0, ['Energy', [['datasheets', 'Equipment datasheets']]]) }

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
