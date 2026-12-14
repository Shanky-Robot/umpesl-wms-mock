// Role access per menu item (E edit, V view, A approve, O own, - none). Derived from the v1.2 "Roles"
// and access grids per screen; where v1.2 is silent the value is a mock assumption (docs/OPEN_POINTS.md OP-ACC-*).
import type { RoleCode } from './seed/users'
export type Lvl = 'E' | 'V' | 'A' | 'O' | '-'
const MAIN = ['dash', 'exec', 'water-network', 'map', 'consumers', 'live', 'trends', 'quality', 'wq', 'health', 'meters', 'billing', 'alarms', 'complaints', 'service', 'assets', 'wo', 'nrw', 'mnf', 'loss', 'reports', 'exports', 'energy', 'approvals'] as const
const SETTINGS = ['cfg', 'uitext', 'lookups', 'rules', 'thresholds', 'cfgexp', 'projects', 'hier', 'pacc', 'cfields', 'users', 'roles', 'toggles', 'review', 'apprules', 'session', 'support', 'ntpl', 'esc', 'nlog', 'sources', 'ingestion', 'apidocs', 'types', 'sites', 'tags', 'diagrams', 'vendors', 'notices', 'uploads', 'layers', 'slas', 'wotypes', 'audit', 'log', 'syshealth', 'openapi', 'portal', 'recycle', 'logos', 'ulbs', 'retention', 'datasheets', 'params'] as const
export const ALL_KEYS = [...MAIN, ...SETTINGS]
const all = (l: Lvl) => Object.fromEntries(ALL_KEYS.map(k => [k, l])) as Record<string, Lvl>
const pick = (base: Record<string, Lvl>, spec: string) => { for (const part of spec.trim().split(/\s+/)) { const [k, l] = part.split(':'); base[k] = l as Lvl } return base }

// Module 2 keys follow the M2 SCADA design hand-off v1.1 "Access by screen" grid (S2-01..S2-19), except that the
// Project Admin keeps full rights in their own project (Shanky 12-12-2026; hand-off OQ2-04 left PA builder rights open).
export const ACCESS: Record<string, Record<string, Lvl>> = {
  SA: all('E'),
  PA: pick(all('E'), 'openapi:V syshealth:V'),
  MG: pick(all('-'), 'ulbs:V dash:V exec:V water-network:V map:V consumers:V live:V trends:V quality:V wq:V health:V meters:V billing:V alarms:V complaints:V service:V assets:V wo:V nrw:V mnf:V loss:V reports:V exports:V energy:V approvals:V audit:V sites:V diagrams:V datasheets:V params:V'),
  DE: pick(all('-'), 'dash:V water-network:V map:E consumers:V live:V trends:V quality:E wq:V health:E meters:V alarms:V assets:V nrw:E mnf:E loss:E reports:V exports:V energy:V approvals:O uploads:E layers:E diagrams:E sites:E tags:E types:V sources:V log:V apidocs:V datasheets:E params:V'),
  UA: pick(all('E'), 'logos:V ulbs:V retention:V datasheets:V params:V exec:- projects:- pacc:V hier:V roles:V toggles:V apprules:V session:V support:V ingestion:V apidocs:V types:V vendors:V layers:V wotypes:V audit:V log:V syshealth:V openapi:V cfg:V uitext:V rules:V cfields:V cfgexp:- portal:V sources:V tags:V sites:V diagrams:V quality:V'),
  CR: pick(all('-'), 'dash:V water-network:V map:V consumers:V live:V trends:V quality:- wq:V health:V meters:V billing:V alarms:E complaints:E service:E assets:V wo:E nrw:V mnf:V loss:E reports:V exports:V energy:V approvals:O esc:V nlog:V sites:V tags:V diagrams:V datasheets:V'),
  FE: pick(all('-'), 'dash:V water-network:V map:V consumers:V live:V meters:V alarms:V complaints:E service:E assets:V wo:E nrw:V mnf:V loss:V reports:V approvals:O diagrams:V'),
  VW: pick(all('-'), 'dash:V water-network:V map:V live:V wq:V meters:V alarms:V complaints:V service:V assets:V reports:V diagrams:V'),
  SUP: pick(all('-'), 'retention:V dash:V water-network:V live:V trends:V health:V meters:V alarms:V sources:V ingestion:V apidocs:V log:V syshealth:V support:V audit:V'),
}
/** Phase 1 Expansion menu keys: visible with EXP badge, active only where the ULB's Expansion flag is on. */
export const EXP_KEYS = new Set(['exec', 'wo', 'energy', 'wotypes', 'portal'])
/** Phase 2 – shown disabled with "Not in Phase 1". */
export const PHASE2_ITEMS = ['Field Definitions', 'Access Scope', 'Field Access Log']

export function permissionsFor(role: RoleCode | string, grant = false) {
  const a = ACCESS[role] || all('-')
  return { role, menus: a, personal_data: ['SA', 'PA', 'UA'].includes(role) || grant, nrw: role !== 'VW', can_ack_alarms: ['SA', 'PA', 'UA', 'CR'].includes(role), can_approve: ['SA', 'PA', 'UA'].includes(role), read_only: ['MG', 'VW', 'SUP'].includes(role) }
}
export const NRW_KEYS = new Set(['nrw', 'mnf', 'loss'])
/** Module-2 prototype page → menu key. */
export const M2_NAV: Record<string, string> = { 'water-network': 'water-network', live: 'live', site: 'live', plant: 'live', trends: 'trends', quality: 'quality', wq: 'wq', health: 'health', sources: 'sources', ingestion: 'ingestion', apidocs: 'apidocs', types: 'types', sites: 'sites', 'site-detail': 'sites', tags: 'tags', diagrams: 'diagrams', dwg: 'diagrams', builder: 'diagrams', log: 'log' }
