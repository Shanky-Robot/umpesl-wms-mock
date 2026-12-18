import screensJson from '@mock/screens.json'
import addedJson from '@mock/screens-added.json'
import overridesJson from '@mock/screens-overrides.json'
import m2 from './generated/m2-data.json'

export interface Screen {
  id: string; no: string; title: string; module: string; channel: 'auth' | 'console' | 'operator' | 'consumer' | 'portal' | 'print'
  kind: string; phase: 'MVP' | 'EXP' | 'Proposed'; roles: string; reqs: string; purpose: string; next: string; where: string
  nav: string; side: string; chapter: number; chapterTitle: string; route: string; source: string; hasOverlay?: boolean
  m2page?: string; m2opts?: Record<string, any>; v11?: string; api?: string[]; cerbos?: string; file?: string; comps?: string[]
}
/** Screens added by the BA prompts v1.0–v1.2 (not in the v1.2 set of 271): ADD-nn, WEB-M4-21..23, WEB-DTW-nn. */
export const ADDED: Screen[] = addedJson as any
/** Prompt v1.2 §9: module codes after the GIS / HYD / DTW split and new menu places. Screen IDs never change. */
const OVERRIDES = overridesJson as Record<string, Partial<Screen>>
/** Client decision 14-12-2026 (DECISIONS D-60): the Mobile App module (operator and consumer apps), the citizen portal and
 *  the screens that only serve them are removed from the mock. Kept out of the screen index, the menu and the routes. */
export const REMOVED_CHANNELS = new Set(['operator', 'consumer', 'portal'])
export const REMOVED_IDS = new Set(['WEB-M8-07', 'M2-101', 'ADD-08', 'ADD-10'])
export const REMOVED: Screen[] = (screensJson as any).screens.filter((s: Screen) => REMOVED_CHANNELS.has(s.channel) || REMOVED_IDS.has(s.id))
export const SCREENS: Screen[] = [...(screensJson as any).screens, ...ADDED].filter((s: Screen) => !REMOVED_CHANNELS.has(s.channel) && !REMOVED_IDS.has(s.id)).map(s => OVERRIDES[s.id] ? { ...s, ...OVERRIDES[s.id] } : s)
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
for (const a of ADDED) if (!NAV_ROUTE[a.nav]) NAV_ROUTE[a.nav] = a.route
{ const g = (name: string) => (M2DATA.NAVSET as [string, [string, string, string?, number?][]][]).find(x => x[0] === name)
  const pr = g('Project'); if (pr && !pr[1].some(x => x[0] === 'logos')) pr[1].push(['ulbs', 'Local bodies'], ['logos', 'Logos'])
  const da = g('Data'); if (da && !da[1].some(x => x[0] === 'retention')) da[1].unshift(['retention', 'Data retention']) }
// Prompt v1.2 §9.4 / §10.3 (Proposed menu change): Water Network gets "Hydraulic model"; a new "Digital Twin" group
// follows it; Settings "GIS and model" becomes three groups (GIS, Hydraulic model, Digital Twin); Settings › Energy holds
// the equipment datasheets (§8.5). Old menu places of WEB-M5-14 and WEB-M5-15 still open them (links on their pages).
type Item = [string, string, string?, number?]
{ const main = M2DATA.NAVMAIN as [string, Item[]][]
  const wn = main.find(x => x[0] === 'Water Network' || x[0] === 'Water network')
  if (wn && !wn[1].some(x => x[0] === 'hyd')) wn[1].splice(wn[1].findIndex(x => x[0] === 'map') + 1, 0, ['hyd', 'Hydraulic model', 'ChartActivity'])
  if (!main.some(x => x[0] === 'Digital Twin')) main.splice(main.findIndex(x => x[0] === 'Water Network' || x[0] === 'Water network') + 1, 0, ['Digital Twin', [
    ['dtw-overview', 'Twin overview', 'SquaresPlus', 1], ['dtw-state', 'Network state', 'MapPin'], ['dtw-profile', 'Pressure profile', 'ChartActivity'],
    ['playback', 'Playback', 'Clock', 1], ['dtw-health', 'Model health', 'MagnifierAlert'], ['forecasts', 'Demand forecast', 'ChartActivity', 1],
    ['dtw-supply', 'Supply and demand', 'Beaker'], ['dtw-tanks', 'Tank outlook', 'Server'], ['dtw-anom', 'Anomalies and bursts', 'FlagMini'],
    ['dtw-maint', 'Maintenance signals', 'PencilSquare'], ['dtw-pumps', 'Pump operating points', 'Bolt', 1], ['dtw-wq', 'Water quality map', 'Beaker'],
    ['dtw-scen', 'Scenarios (Phase 2)', 'Layers3']]])
  const set = M2DATA.NAVSET as [string, Item[]][]
  const gi = set.findIndex(x => x[0] === 'GIS and model')
  if (gi >= 0) set.splice(gi, 1,
    ['GIS', [['uploads', 'GIS packages'], ['layers', 'GIS layers']]],
    ['Hydraulic model', [['hydmodels', 'Hydraulic models (.inp)'], ['simdefaults', 'Simulation defaults'], ['calset', 'Calibration settings']]],
    ['Digital Twin', [['twinset', 'Twin settings']]],
    ['Energy', [['datasheets', 'Equipment datasheets']]])
  NAV_ROUTE['uploads'] = '/settings/gis-uploads?tab=gis'; NAV_ROUTE['hydmodels'] = '/settings/gis-uploads?tab=inp'
  NAV_ROUTE['simdefaults'] = '/settings/hydraulic-model?tab=sim'; NAV_ROUTE['calset'] = '/settings/hydraulic-model?tab=cal'
  NAV_ROUTE['playback'] = '/gis/web-m5-15'; NAV_ROUTE['forecasts'] = '/water-balance/web-m5-14' }

/** BA decision 13-12-2026 (UI review Q1, N4–N7; DECISIONS D-38): menu labels in sentence case and the Water network
 *  group's first item renamed. Applied to the menu data once, so the sidebar, Roles matrix, search and M2 engine agree. */
export const MENU_GROUP_RENAME: Record<string, string> = { 'Water Network': 'Water network', 'Monitoring & Logging': 'Monitoring and logging' }
export const MENU_ITEM_RENAME: Record<string, string> = { 'Water Network': 'Network overview', 'Audit Trail': 'Audit trail', 'Field Access Log': 'Field access log', 'Field Definitions': 'Field definitions', 'Access Scope': 'Access scope', 'Work-order types': 'Work order types' }
for (const groups of [M2DATA.NAVMAIN, M2DATA.NAVSET] as [string, Item[]][][]) for (const g of groups) {
  if (MENU_GROUP_RENAME[g[0]]) g[0] = MENU_GROUP_RENAME[g[0]]
  for (const it of g[1]) if (MENU_ITEM_RENAME[it[1]]) it[1] = MENU_ITEM_RENAME[it[1]]
}

/** BA prompt v1.3 §2 (13-12-2026, DECISIONS D-49): the menu follows the 8 proposal modules of PRD 5.2. Items keep their
 *  keys (permissions, routes and the M2 engine use them); new keys borrow the permission of a parent key (mock/access.ts
 *  KEY_ALIAS). Merged: GIS packages + Hydraulic models (.inp) → one item; Simulation defaults + Calibration settings → one
 *  item. Audit trail moves from Settings to Governance. Items whose page arrives in a later batch are added there. */
export const V13_MAIN_ITEMS: Record<string, Item> = {
  inbox: ['inbox', 'Inbox', 'InboxSolid'], meterhealth: ['meterhealth', 'Meter health', 'Bolt'], install: ['install', 'Installation mapping', 'MapPin'],
  readings: ['readings', 'Readings and exceptions', 'MagnifierAlert'], alarmrules: ['alarmrules', 'Alarm rules', 'Adjustments'],
  consumption: ['consumption', 'Consumption monitoring', 'ChartActivity'], tariffs: ['tariffs', 'Tariffs', 'ReceiptPercent'],
  pm: ['pm', 'Maintenance plan', 'Calendar', 1], iwa: ['iwa', 'IWA water balance', 'Beaker'], sitepid: ['sitepid', 'Site P&IDs', 'DocumentText'],
  calcref: ['calcref', 'Calculation reference', 'DocumentText'],
  // Shanky 18-12-2026 (D-158): every reporting, trend and dashboard page is reachable from Reports and analytics.
  analytics: ['analytics', 'Analytics overview', 'ChartActivity'], reportruns: ['reportruns', 'Report runs', 'Clock'], reportbuilder: ['reportbuilder', 'Report builder', 'CodeEditor', 1],
  billdash: ['billdash', 'Billing dashboard', 'GridLayout', 1], wqdash: ['wqdash', 'Water-quality compliance', 'Beaker'],
  // BA analytics prompt v1.7 §3 (D-163): Analytics group, one page per question area.
  'an-wb': ['an-wb', 'Water balance and NRW', 'Beaker'], 'an-supply': ['an-supply', 'Supply and service levels', 'Clock'], 'an-maps': ['an-maps', 'Network maps', 'MapPin'],
  'an-wq': ['an-wq', 'Water quality', 'Beaker'], 'an-energy': ['an-energy', 'Energy', 'Bolt', 1], 'an-bill': ['an-bill', 'Billing', 'GridLayout', 1],
  'an-svc': ['an-svc', 'Service operations', 'QueueList'], 'an-dq': ['an-dq', 'Data quality', 'Server'], 'an-fc': ['an-fc', 'Forecast and anomalies', 'Sparkles'],
}
Object.assign(NAV_ROUTE, { inbox: '/inbox', meterhealth: '/meters/web-m3-07', install: '/meters/web-m3-04', readings: '/meters/web-m3-08', alarmrules: '/alarms/web-m6-03',
  consumption: '/consumers/web-m3-11', tariffs: '/billing/web-m3-12', pm: '/work-orders/web-m7-13', iwa: '/water-balance/iwa', sitepid: '/scada/site-pids',
  analytics: '/reports/analytics', reportruns: '/reports/web-m8-04', reportbuilder: '/reports/web-m8-11', billdash: '/billing/web-m8-12', wqdash: '/dashboard/web-m8-06',
  'an-wb': '/analytics/water-balance', 'an-supply': '/analytics/supply', 'an-maps': '/analytics/maps', 'an-wq': '/analytics/quality', 'an-energy': '/analytics/energy',
  'an-bill': '/analytics/billing', 'an-svc': '/analytics/service', 'an-dq': '/analytics/data-quality', 'an-fc': '/analytics/forecast' })
/** Menu group → module code shown on the group (prompt v1.2 §9 codes; v1.3 groups). */
export const V13_GROUP_CODE: Record<string, string> = { 'Consumers and meters': 'AMI', 'Water sources and SCADA': 'STLM', 'Consumption and billing': 'AMI',
  'Network, GIS and assets': 'GIS', 'Water balance and NRW': 'WBN', 'Digital Twin': 'DTW', 'Citizen services': 'ACW', 'Reports and analytics': 'DAP', 'Analytics': 'DAP', 'Reports': 'DAP',
  'SCADA set-up': 'STLM', 'GIS, model and assets': 'GIS', 'Water balance and twin': 'WBN' }
{ const pool = new Map<string, Item>(); const p2 = new Map<string, Item>()
  for (const gs of [M2DATA.NAVMAIN, M2DATA.NAVSET] as [string, Item[]][][]) for (const g of gs) for (const it of g[1]) it[0] ? pool.set(it[0], it) : p2.set(it[1], it)
  for (const [k, it] of Object.entries(V13_MAIN_ITEMS)) pool.set(k, it)
  const I = (k: string, label?: string): Item => { const it = pool.get(k) || p2.get(k); if (!it) throw new Error('menu key ' + k); return label ? [it[0], label, it[2], it[3]] : it }
  const main: [string, Item[]][] = [
    ['Home', [I('dash', 'Dashboard'), I('exec'), I('inbox')]],
    ['Consumers and meters', [I('consumers'), I('meters'), I('meterhealth'), I('install'), I('readings')]],
    ['Water sources and SCADA', [I('live', 'SCADA viewer'), I('sitepid'), I('trends'), I('wq'), I('quality'), I('health'), I('alarms'), I('alarmrules')]],
    ['Consumption and billing', [I('consumption'), I('billing'), I('tariffs')]],
    ['Network, GIS and assets', [I('water-network'), I('map', 'GIS map'), I('hyd'), I('assets'), I('pm'), I('wo')]],
    ['Water balance and NRW', [I('iwa'), I('nrw', 'NRW overview'), I('mnf'), I('loss')]],
    ['Digital Twin', ['dtw-overview', 'dtw-state', 'dtw-profile', 'playback', 'dtw-health', 'forecasts', 'dtw-supply', 'dtw-tanks', 'dtw-anom', 'dtw-maint', 'dtw-pumps', 'dtw-wq', 'dtw-scen'].map(k => I(k))],
    ['Citizen services', [I('complaints'), I('service')]],
    // BA analytics prompt v1.7 §3: Analytics (questions) and Reports (documents) are separate groups; Phase 2 items greyed (PRD 8.8).
    ['Analytics', [I('analytics', 'Overview'), ...['an-wb', 'an-supply', 'an-maps', 'an-wq', 'an-energy', 'an-bill', 'an-svc', 'an-dq', 'an-fc'].map(k => I(k)),
      ['', 'Control room view', 'Window'] as Item, ['', 'AI executive summary', 'Sparkles'] as Item, ['', 'Economic level of leakage', 'ChartActivity'] as Item]],
    ['Reports', [I('reports', 'Report library'), I('reportruns'), I('reportbuilder', 'Report builder and scheduler'), I('exports'), I('energy', 'Energy analytics'), I('billdash'), I('wqdash')]],
    ['Governance', [I('approvals'), I('audit')]],
  ]
  const set: [string, Item[]][] = [
    ['General', ['cfg', 'uitext', 'lookups', 'rules', 'thresholds', 'calcref', 'cfgexp'].map(k => I(k))],
    ['Project', ['projects', 'hier', 'pacc', 'ulbs', 'logos'].map(k => I(k))],
    ['Access', [...['users', 'roles', 'toggles', 'review', 'apprules', 'session', 'support'].map(k => I(k)), I('Field definitions'), I('Access scope')]],
    ['Notifications', ['ntpl', 'esc', 'nlog'].map(k => I(k))],
    ['Monitoring and logging', [I('log'), I('syshealth'), I('openapi'), I('Field access log')]],
    ['Data', [I('retention'), I('recycle')]],
    ['Consumers and meters', [I('cfields'), I('vendors')]],
    ['SCADA set-up', ['sources', 'ingestion', 'apidocs', 'types', 'sites', 'tags', 'diagrams'].map(k => I(k))],
    ['Billing', [I('notices')]],
    ['GIS, model and assets', [I('uploads', 'GIS and model uploads'), I('layers'), I('simdefaults', 'Model settings'), I('wotypes')]],
    ['Water balance and twin', [I('twinset')]],
    ['Citizen services', [I('slas')]],
    ['Reports and energy', [I('datasheets')]],
  ]
  ;(M2DATA.NAVMAIN as any[]).splice(0, M2DATA.NAVMAIN.length, ...main); (M2DATA.NAVSET as any[]).splice(0, M2DATA.NAVSET.length, ...set)
  NAV_ROUTE['uploads'] = '/settings/gis-uploads'; NAV_ROUTE['simdefaults'] = '/settings/hydraulic-model' }
/** v1.3 §2: ⌘K finds a menu item by its old name too (v1.2 labels and the D-38 renames). */
export const MENU_OLD_NAMES: Record<string, string[]> = { live: ['Live SCADA'], map: ['Map (GIS)'], nrw: ['Water balance / NRW', 'Water balance'], energy: ['Energy'], dash: ['Overview'],
  'water-network': ['Water Network', 'Water network'], uploads: ['GIS packages', 'Hydraulic models (.inp)', 'Uploads and versions'], simdefaults: ['Simulation defaults', 'Calibration settings', 'Hydraulic model settings'],
  audit: ['Audit Trail', 'Monitoring and logging › Audit trail'], reports: ['Insight'] }
for (const [oldL, newL] of Object.entries(MENU_ITEM_RENAME)) for (const gs of [M2DATA.NAVMAIN, M2DATA.NAVSET] as [string, Item[]][][]) for (const g of gs) for (const it of g[1]) if (it[0] && it[1] === newL) (MENU_OLD_NAMES[it[0]] ||= []).push(oldL)
/** Every menu item with its group, for search. */
export function menuIndex(): { key: string; label: string; group: string; side: string; old: string[]; route: string }[] {
  const out: { key: string; label: string; group: string; side: string; old: string[]; route: string }[] = []
  for (const [side, gs] of [['Main menu', M2DATA.NAVMAIN], ['Settings', M2DATA.NAVSET]] as [string, [string, Item[]][]][]) for (const [g, items] of gs) for (const it of items) if (it[0] && NAV_ROUTE[it[0]]) out.push({ key: it[0], label: it[1], group: g, side, old: MENU_OLD_NAMES[it[0]] || [], route: NAV_ROUTE[it[0]] })
  return out
}
/** Add a main-menu item after another (used by later v1.3 batches: IWA water balance, Sites). */
export function addMainItem(group: string, after: string, item: Item, route: string) {
  const g = (M2DATA.NAVMAIN as [string, Item[]][]).find(x => x[0] === group); if (!g || g[1].some(x => x[0] === item[0])) return
  const i = g[1].findIndex(x => x[0] === after); g[1].splice(i < 0 ? 0 : i, 0, item); NAV_ROUTE[item[0]] = route
}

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
/** BA prompt v1.3: pages that moved keep their old URL working. */
export const ROUTE_ALIAS: Record<string, string> = { '/settings/audit-trail': '/governance/audit-trail' }
export function screenFor(pathname: string, search: string): Screen | undefined {
  pathname = ROUTE_ALIAS[pathname] || pathname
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
