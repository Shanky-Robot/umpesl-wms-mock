// Role access per menu item (E edit, V view, A approve, O own, - none). Derived from the v1.2 "Roles"
// and access grids per screen; where v1.2 is silent the value is a mock assumption (docs/OPEN_POINTS.md OP-ACC-*).
import type { RoleCode } from './seed/users'
import { getDB } from './db'
export type Lvl = 'E' | 'V' | 'A' | 'O' | '-'
// Prompt v1.2: 'hyd' (Hydraulic model) and the Digital Twin group (dtw-*, playback = WEB-M5-15, forecasts = WEB-M5-14).
export const DTW_KEYS = ['dtw-overview', 'dtw-state', 'dtw-profile', 'playback', 'dtw-health', 'forecasts', 'dtw-supply', 'dtw-tanks', 'dtw-anom', 'dtw-maint', 'dtw-pumps', 'dtw-wq', 'dtw-scen'] as const
const MAIN = ['dash', 'exec', 'water-network', 'map', 'hyd', ...DTW_KEYS, 'consumers', 'live', 'trends', 'quality', 'wq', 'health', 'meters', 'billing', 'alarms', 'complaints', 'service', 'assets', 'wo', 'nrw', 'mnf', 'loss', 'reports', 'exports', 'energy', 'approvals'] as const
const SETTINGS = ['cfg', 'uitext', 'lookups', 'rules', 'thresholds', 'cfgexp', 'projects', 'hier', 'pacc', 'cfields', 'users', 'roles', 'toggles', 'review', 'apprules', 'session', 'support', 'ntpl', 'esc', 'nlog', 'sources', 'ingestion', 'apidocs', 'types', 'sites', 'tags', 'diagrams', 'vendors', 'notices', 'uploads', 'layers', 'slas', 'wotypes', 'audit', 'log', 'syshealth', 'openapi', 'portal', 'recycle', 'logos', 'ulbs', 'retention', 'hydmodels', 'simdefaults', 'calset', 'twinset', 'datasheets'] as const
export const ALL_KEYS = [...MAIN, ...SETTINGS]
const all = (l: Lvl) => Object.fromEntries(ALL_KEYS.map(k => [k, l])) as Record<string, Lvl>
const pick = (base: Record<string, Lvl>, spec: string) => { for (const part of spec.trim().split(/\s+/)) { const [k, l] = part.split(':'); base[k] = l as Lvl } return base }

// Module 2 keys follow the M2 SCADA design hand-off v1.1 "Access by screen" grid (S2-01..S2-19), except that the
// Project Admin keeps full rights in their own project (Shanky 12-12-2026; hand-off OQ2-04 left PA builder rights open).
export const ACCESS: Record<string, Record<string, Lvl>> = {
  SA: all('E'),
  PA: pick(all('E'), 'openapi:V syshealth:V'),
  MG: pick(all('-'), 'ulbs:V dash:V exec:V water-network:V map:V consumers:V live:V trends:V quality:V wq:V health:V meters:V billing:V alarms:V complaints:V service:V assets:V wo:V nrw:V mnf:V loss:V reports:V exports:V energy:V approvals:V audit:V sites:V diagrams:V hyd:V dtw-overview:V dtw-state:V dtw-profile:V playback:V dtw-health:V forecasts:V dtw-supply:V dtw-tanks:V dtw-anom:V dtw-maint:V dtw-pumps:V dtw-wq:V dtw-scen:V datasheets:V'),
  DE: pick(all('-'), 'dash:V water-network:V map:E consumers:V live:V trends:V quality:E wq:V health:E meters:V alarms:V assets:V nrw:E mnf:E loss:E reports:V exports:V energy:V approvals:O uploads:E layers:E diagrams:E sites:E tags:E types:V sources:V log:V apidocs:V hyd:E dtw-overview:V dtw-state:V dtw-profile:V playback:V dtw-health:V forecasts:V dtw-supply:V dtw-tanks:V dtw-anom:V dtw-maint:V dtw-pumps:V dtw-wq:V dtw-scen:V hydmodels:E simdefaults:E calset:E twinset:V datasheets:E'),
  UA: pick(all('E'), 'logos:V ulbs:V retention:V exec:- projects:- pacc:V hier:V roles:V toggles:V apprules:V session:V support:V ingestion:V apidocs:V types:V vendors:V layers:V wotypes:V audit:V log:V syshealth:V openapi:V cfg:V uitext:V rules:V cfields:V cfgexp:- portal:V sources:V tags:V sites:V diagrams:V quality:V hyd:V hydmodels:V simdefaults:V calset:V twinset:V datasheets:V'),
  CR: pick(all('-'), 'dash:V water-network:V map:V consumers:V live:V trends:V quality:- wq:V health:V meters:V billing:V alarms:E complaints:E service:E assets:V wo:E nrw:V mnf:V loss:E reports:V exports:V energy:V approvals:O esc:V nlog:V sites:V tags:V diagrams:V hyd:V dtw-overview:V dtw-state:V dtw-profile:V playback:V dtw-health:V forecasts:V dtw-supply:V dtw-tanks:V dtw-anom:V dtw-maint:V dtw-pumps:V dtw-wq:V dtw-scen:V'),
  FE: pick(all('-'), 'dash:V water-network:V map:V consumers:V live:V meters:V alarms:V complaints:E service:E assets:V wo:E nrw:V mnf:V loss:V reports:V approvals:O diagrams:V dtw-state:V dtw-tanks:V dtw-wq:V dtw-scen:V'),
  VW: pick(all('-'), 'dash:V water-network:V map:V live:V wq:V meters:V alarms:V complaints:V service:V assets:V reports:V diagrams:V dtw-overview:V dtw-state:V dtw-tanks:V dtw-wq:V dtw-scen:V'),
  SUP: pick(all('-'), 'retention:V dash:V water-network:V live:V trends:V health:V meters:V alarms:V sources:V ingestion:V apidocs:V log:V syshealth:V support:V audit:V'),
}
/** Phase 1 Expansion menu keys: visible with EXP badge, active only where the ULB's Expansion flag is on. */
export const EXP_KEYS = new Set(['exec', 'wo', 'pm', 'energy', 'wotypes', 'dtw-overview', 'dtw-pumps', 'playback', 'forecasts', 'an-energy', 'an-bill'])
/** Phase 2 – shown disabled with "Not in Phase 1". */
export const PHASE2_ITEMS = ['Field definitions', 'Access scope', 'Field access log']

/** BA prompt v1.3 §2 (D-49): new menu keys take the permission of the page they open from. */
export const KEY_ALIAS: Record<string, string> = { inbox: 'dash', meterhealth: 'meters', install: 'meters', readings: 'meters', alarmrules: 'alarms', consumption: 'consumers',
  tariffs: 'billing', pm: 'wo', iwa: 'nrw', sitecards: 'live', sitepid: 'live',
  analytics: 'reports', reportruns: 'reports', reportbuilder: 'reports', billdash: 'billing', wqdash: 'dash',
  'an-wb': 'nrw', 'an-supply': 'dash', 'an-maps': 'map', 'an-wq': 'wq', 'an-energy': 'energy', 'an-bill': 'billing', 'an-svc': 'complaints', 'an-dq': 'quality', 'an-fc': 'trends' }
export function permissionsFor(role: RoleCode | string, grant = false, exportGrant = false, settingsGrant = false) {
  const base = ACCESS[role] || all('-'); const a: Record<string, Lvl> = { ...base }
  // Shanky 15-12-2026 (D-120): besides SA, PA and UA, any user given settings access may change thresholds, instrument ranges and alarm rules.
  if (settingsGrant) for (const k of ['cfg', 'thresholds', 'tags', 'alarmrules']) a[k] = 'E'
  // v1.8 (W-02, CA-06): approved role-permission matrix changes (each one passed a second approver). Locked cells never change.
  const ov = matrixOverrides()[role]; if (ov) for (const [k, l] of Object.entries(ov)) if (!matrixLocked(role, k)) a[k] = l
  for (const [k, p] of Object.entries(KEY_ALIAS)) if (!(k in base)) a[k] = base[p] ?? '-'
  // BA analytics prompt v1.7 §9 (D-163): analytics pages follow the API's role rules – none for Supplier or Field engineer, billing for SA, PA, UA, MG only.
  for (const k of Object.keys(a)) if (k.startsWith('an-') && (['SUP', 'FE', 'CO'].includes(String(role)) || (k === 'an-bill' && !['SA', 'PA', 'UA', 'MG'].includes(String(role))))) a[k] = '-'
  // v1.6 §10.4 (D-109): Calculation reference is read-only for every role with Settings access; Viewer excluded (worked examples carry NRW figures, AR-05).
  if (!('calcref' in base)) a.calcref = role !== 'VW' && SETTINGS.some(k => base[k] && base[k] !== '-') ? 'V' : '-'
  return { role, menus: a, personal_data: ['SA', 'PA', 'UA'].includes(role) || grant, can_export: ['SA', 'PA', 'UA'].includes(role) || exportGrant, export_grant: exportGrant, settings_grant: settingsGrant, nrw: role !== 'VW', can_ack_alarms: ['SA', 'PA', 'UA', 'CR'].includes(role), can_approve: ['SA', 'PA', 'UA'].includes(role), read_only: ['MG', 'VW', 'SUP'].includes(role) }
}
export const NRW_KEYS = new Set(['nrw', 'mnf', 'loss', 'iwa', 'an-wb'])
/** Module-2 prototype page → menu key. */
export const M2_NAV: Record<string, string> = { 'water-network': 'water-network', live: 'live', site: 'live', plant: 'live', trends: 'trends', quality: 'quality', wq: 'wq', health: 'health', sources: 'sources', ingestion: 'ingestion', apidocs: 'apidocs', types: 'types', sites: 'sites', 'site-detail': 'sites', tags: 'tags', diagrams: 'diagrams', dwg: 'diagrams', builder: 'diagrams', log: 'log' }

/** v1.8 (W-02): approved matrix changes per role, kept in the mock DB. */
export function matrixOverrides(): Record<string, Record<string, Lvl>> {
  try { return ((getDB() as any).records?.role_matrix as Record<string, Record<string, Lvl>>) || {} } catch { return {} }
}
/** Locked cells (W-02, AR-04, AR-05): Viewer never gets NRW; Super Admin keeps full access so the matrix can always be repaired. */
export function matrixLocked(role: string, key: string): string | null {
  if (role === 'VW' && NRW_KEYS.has(key)) return 'Viewer never sees NRW (AR-05)'
  if (role === 'SA') return 'Super Admin keeps full access'
  return null
}
