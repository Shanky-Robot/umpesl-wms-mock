// Projects (tenants): set-up state, ownership mode, level labels (M1-01, M1-16..19) and the active project.
// Shared by the mock API and the UI (both run in the page). BA prompt v1.0 §3.
import { getDB, persist } from './db'
import { safeStorage } from './storage'
import type { StaffUser } from './seed/users'

export type Check = { key: string; label: string; state: 'passed' | 'failed' | 'missing'; note: string }
export type LevelKey = 'circle' | 'ulb' | 'dma' | 'sub'
export interface Level { key: LevelKey; on: boolean; en: string; en_pl: string; hi: string; hi_pl: string }
export interface Grant { until: string; by: string; reason: string; at: string }
export interface Project { id: string; name: string; code: string; client: string; state_name: string; status: 'live' | 'setup' | 'draft'; step: number; ownership: 'umpesl' | 'client'
  start: string; end: string; budget_inr: number | null; levels: Level[]; hierarchy: string[]; logos: { left: boolean; right: boolean }
  people: { name: string; email: string; role: string; state: string }[]; checks: Check[]; sources: string[]; scada_pages: number; ulbs_live?: string; copy_from?: string
  went_live?: string; sa_grant?: Grant | null; grant_request?: { at: string; by: string; reason: string } | null }

export const CHECKS = (): Check[] => [
  { key: 'gis', label: 'GIS layers', state: 'failed', note: '1 check failed: 14 pipes have no material (fix list)' },
  { key: 'epanet', label: 'EPANET model', state: 'passed', note: 'Model runs · 1,206 nodes' },
  { key: 'consumers', label: 'Consumer master', state: 'passed', note: '38,410 rows · 0 errors' },
  { key: 'meters', label: 'Meter installation sheet', state: 'missing', note: 'Not uploaded' },
  { key: 'io', label: 'I/O list', state: 'passed', note: '312 tags mapped' },
  { key: 'pid', label: 'P&IDs', state: 'passed', note: '6 drawings' },
]
const L = (key: LevelKey, on: boolean, en: string, en_pl: string, hi: string, hi_pl: string): Level => ({ key, on, en, en_pl, hi, hi_pl })
export const UMP_LEVELS = (): Level[] => [L('circle', true, 'Circle', 'Circles', 'मंडल', 'मंडल'), L('ulb', true, 'ULB', 'ULBs', 'नगर निकाय', 'नगर निकाय'), L('dma', true, 'DMA', 'DMAs', 'डीएमए', 'डीएमए'), L('sub', true, 'Sub-DMA', 'Sub-DMAs', 'उप-डीएमए', 'उप-डीएमए')]
export const ZONE_LEVELS = (): Level[] => [L('circle', false, 'Circle', 'Circles', 'मंडल', 'मंडल'), L('ulb', true, 'Zone', 'Zones', 'ज़ोन', 'ज़ोन'), L('dma', false, 'DMA', 'DMAs', 'डीएमए', 'डीएमए'), L('sub', false, 'Sub-DMA', 'Sub-DMAs', 'उप-डीएमए', 'उप-डीएमए')]

export function seedProjects(): Project[] {
  return [
    { id: 'prj_ump', name: 'UMPESL AMRUT 2.0', code: 'UMP', client: 'UP Jal Nigam (Urban)', state_name: 'Uttar Pradesh', status: 'live', step: 9, ownership: 'umpesl', start: '2026-04-01', end: '2031-03-31', budget_inr: 1240000000,
      levels: UMP_LEVELS(), hierarchy: ['Jhansi', 'Kanpur', 'Bareilly', 'Lucknow'], logos: { left: true, right: true }, people: [{ name: 'Neha Agarwal', email: 'pa@demo.umpesl.in', role: 'PA', state: 'active' }],
      checks: CHECKS().map(c => ({ ...c, state: 'passed', note: 'Passed at go-live' })), sources: ['PLC push (TW3, WTP)', 'AMI vendor feed', 'Billing CSV'], scada_pages: 6, ulbs_live: '3 of 5', went_live: '2026-10-01T04:30:00.000Z', sa_grant: null, grant_request: null },
    { id: 'prj_pur', name: 'Purnia Water Supply', code: 'PUR', client: 'Purnia Municipal Corporation (demo)', state_name: 'Bihar', status: 'live', step: 9, ownership: 'client', start: '2026-07-01', end: '2029-06-30', budget_inr: 48500000,
      levels: ZONE_LEVELS(), hierarchy: ['Zone 1 Central', 'Zone 2 North', 'Zone 3 East', 'Zone 4 South', 'Zone 5 West', 'Zone 6 Station Road', 'Zone 7 Riverside'], logos: { left: false, right: false },
      people: [{ name: 'Ritu Jha', email: 'pa.purnia@demo.umpesl.in', role: 'PA', state: 'active' }],
      checks: CHECKS().map(c => ({ ...c, state: 'passed', note: 'Passed at go-live' })), sources: ['PLC push (2 sites)', 'Billing CSV'], scada_pages: 2, ulbs_live: '7 of 7', went_live: '2026-11-15T04:30:00.000Z', sa_grant: null, grant_request: null },
    { id: 'prj_mzp', name: 'Mirzapur Water Supply', code: 'MZP-WS', client: 'Mirzapur Nagar Palika (demo)', state_name: 'Uttar Pradesh', status: 'setup', step: 9, ownership: 'umpesl', start: '2026-12-01', end: '2027-04-01', budget_inr: 48500000,
      levels: UMP_LEVELS(), hierarchy: ['Zone 1', 'Zone 2', 'Zone 3'], logos: { left: true, right: false },
      people: [{ name: 'Anil Kumar', email: 'anil.kumar@mirzapur.example', role: 'PA', state: 'invited' }, { name: 'Seema Rao', email: 'seema.rao@mirzapur.example', role: 'CR', state: 'invited' }],
      checks: CHECKS(), sources: ['PLC push (2 sites)', 'Billing CSV'], scada_pages: 2, sa_grant: null, grant_request: null } as any,
    { id: 'prj_lko', name: 'Lucknow pilot (copy)', code: 'LKO-P', client: 'Lucknow Nagar Nigam', state_name: 'Uttar Pradesh', status: 'draft', step: 1, ownership: 'umpesl', start: '', end: '', budget_inr: null, levels: UMP_LEVELS(), hierarchy: [], logos: { left: false, right: false }, people: [], checks: CHECKS().map(c => ({ ...c, state: 'missing', note: 'Not uploaded' })), sources: [], scada_pages: 0, copy_from: 'UMP' },
  ]
}
export function projects(): Project[] { const db = getDB(); if (!db.records.projects) { db.records.projects = { list: seedProjects() } as any; persist() } return (db.records.projects as any).list }
export const projectById = (id: string) => projects().find(p => p.id === id)

/** Which project a node belongs to (walks up the tree). */
export function projectOfNode(id: string | null | undefined): string | null {
  if (!id) return null; if (id.startsWith('prj_')) return id
  const org = getDB().org; let n = org.find(x => x.id === id)
  while (n && n.parent_id) n = org.find(x => x.id === n!.parent_id)
  return n?.kind === 'project' ? n.id : null
}
/** Super Admin picks the project in the Project switcher; everyone else is fixed to the project of their scope. */
const AKEY = 'wms-mock-project'
export function activeProjectId(): string { const v = safeStorage.get(AKEY); return v && projectById(v)?.status === 'live' ? v : 'prj_ump' }
export function setActiveProject(id: string) { safeStorage.set(AKEY, id) }
export function projectFor(u: Pick<StaffUser, 'role' | 'scope'> | null): string { if (!u) return 'prj_ump'; if (u.role === 'SA') return activeProjectId(); return projectOfNode(u.scope[0]) || 'prj_ump' }
/** Levels in use for a project (unused optional levels are hidden everywhere). */
export function levelsOf(pid: string): Level[] { return (projectById(pid)?.levels || UMP_LEVELS()).map(l => ({ ...UMP_LEVELS().find(x => x.key === l.key)!, ...l, on: l.key === 'ulb' ? true : l.on !== false })) }
export function levelLabel(pid: string, key: LevelKey, plural = false, lang: 'en' | 'hi' = 'en') { const l = levelsOf(pid).find(x => x.key === key); if (!l) return String(key).replace(/_/g, '-').toUpperCase(); return lang === 'hi' ? (plural ? l.hi_pl : l.hi) : (plural ? l.en_pl : l.en) }
/** Client-owned project after go-live: Super Admin is read-only unless the Project Admin granted time-bound access (M1-16, AR-12). */
export function saGrantActive(p: Project, nowMs: number) { return !!p.sa_grant && Date.parse(p.sa_grant.until) > nowMs }
export function saReadOnly(p: Project | undefined, nowMs: number) { return !!p && p.status === 'live' && p.ownership === 'client' && !saGrantActive(p, nowMs) }
/** EXP features (Phase 1 Expansion, milestone 6) are turned on by feature flags project-wide (CA-07), BA §6.3. */
export function expFeaturesOn(nodeOrProject: string | null | undefined): boolean {
  const pid = projectOfNode(nodeOrProject || 'prj_ump') || 'prj_ump'; const f = getDB().flags as any
  if (!f.exp_features) f.exp_features = { prj_ump: true, prj_pur: false }
  return !!f.exp_features[pid]
}
/** ULB go-live: the per-ULB data-live flag (M1-19). Alarms, notifications and KPIs run only while it is on. */
export function ulbDataLive(ulb: string | null | undefined): boolean {
  if (!ulb) return true; const f = getDB().flags as any
  if (!f.data_live) f.data_live = { ulb_jhs: true, ulb_lkp: true, ulb_brl: true, ulb_fkb: false, ulb_etw: false, ...Object.fromEntries(getDB().org.filter(n => n.parent_id === 'prj_pur').map(n => [n.id, true])) }
  return !!f.data_live[ulb]
}
