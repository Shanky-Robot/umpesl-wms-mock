// In-memory mock database, persisted to localStorage, deterministic seed, "Reset demo data" restores it.
import { buildOrg, OrgNode } from './seed/org'
import { buildDemoUsers, buildStaff, StaffUser, ROLES, CONSUMER_LOGINS } from './seed/users'
import { safeStorage } from './storage'

export const SEED_CLOCK = Date.UTC(2026, 11, 9, 13, 0, 0) // 09-12-2026 18:30 IST: the "now" of the v1.2 mock data
const KEY = 'wms-mock-db-v1'

export interface ApprovalRequest {
  id: string; kind: string; title: string; entity: string; entity_id: string; maker_id: string; maker_name: string
  status: 'pending' | 'approved' | 'rejected' | 'stale'; created_at: string; decided_at?: string; checker_id?: string
  comment?: string; scope_id: string; diff: { field: string; before: string; after: string }[]
}
export interface AuditEntry { id: string; at: string; actor: string; role: string; action: string; entity: string; detail: string; ip: string; request_id: string }
export interface Notification { id: string; at: string; title: string; body: string; kind: 'alarm' | 'approval' | 'system' | 'complaint'; read: boolean; link?: string; scope_id: string }
export interface DemoFlags {
  sms_enabled: boolean; clock_offset_min: number; offline: boolean; force: Record<string, boolean>
  expansion: Record<string, boolean>; idle_timeout_s: number; failed_logins: Record<string, { count: number; locked_until?: number }>
}
export interface DB {
  version: 1; org: OrgNode[]; users: StaffUser[]; roles: typeof ROLES; consumers_login: typeof CONSUMER_LOGINS
  approvals: ApprovalRequest[]; audit: AuditEntry[]; notifications: Notification[]; flags: DemoFlags
  records: Record<string, Record<string, unknown>> // generic per-module stores (added per increment)
}

function seed(): DB {
  const org = buildOrg()
  const pilot = org.filter(n => n.kind === 'ulb' && n.status === 'live').map(n => n.id)
  const users = [...buildDemoUsers(Date.now()), ...buildStaff(pilot)]
  const t = (h: number, m = 0) => new Date(SEED_CLOCK - (h * 60 + m) * 60_000).toISOString()
  return {
    version: 1, org, users, roles: ROLES, consumers_login: CONSUMER_LOGINS,
    approvals: [
      { id: 'APR-2026-0412', kind: 'alarm_rule', title: 'Alarm rule: DMA-03 pressure low (P1) threshold 3.0 → 2.5 m', entity: 'alarm_rule', entity_id: 'AR-JHS-014', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'pending', created_at: t(2, 10), scope_id: 'ulb_jhs', diff: [{ field: 'threshold_low', before: '3.0 m', after: '2.5 m' }, { field: 'delay_s', before: '120', after: '180' }] },
      { id: 'APR-2026-0409', kind: 'tariff', title: 'Tariff: Domestic slab 2 rate ₹ 6.50 → ₹ 7.00 /kL (Jhansi)', entity: 'tariff', entity_id: 'TRF-JHS-DOM', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'pending', created_at: t(5), scope_id: 'ulb_jhs', diff: [{ field: 'slab_2_rate', before: '₹ 6.50', after: '₹ 7.00' }] },
      { id: 'APR-2026-0407', kind: 'user_role', title: 'Role change: Rakesh Yadav FE → CR (Jhansi)', entity: 'user', entity_id: 'usr_fe_jhs', maker_id: 'usr_pa', maker_name: 'Neha Agarwal', status: 'pending', created_at: t(20), scope_id: 'ulb_jhs', diff: [{ field: 'role', before: 'Field Engineer', after: 'Control Room Operator' }] },
      { id: 'APR-2026-0398', kind: 'threshold', title: 'Threshold: OHT-07 level L band 20 % → 25 %', entity: 'threshold', entity_id: 'TH-OHT07-L', maker_id: 'usr_cr_jhs', maker_name: 'Amit Verma', status: 'stale', created_at: t(52), scope_id: 'ulb_jhs', diff: [{ field: 'band_low', before: '20 %', after: '25 %' }] },
      { id: 'APR-2026-0391', kind: 'consumer_master', title: 'Consumer master upload: 412 rows (Bareilly)', entity: 'upload', entity_id: 'UPL-BRL-022', maker_id: 'usr_ua_brl', maker_name: 'Mohd Irfan', status: 'pending', created_at: t(6), scope_id: 'ulb_brl', diff: [{ field: 'rows', before: '0', after: '412' }] },
      { id: 'APR-2026-0384', kind: 'bill_run', title: 'Bill run Nov 2026 issue (Jhansi, 4,812 bills)', entity: 'bill_cycle', entity_id: 'CYC-JHS-2026-11', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'approved', created_at: t(200), decided_at: t(190), checker_id: 'usr_pa', comment: 'Checked held list.', scope_id: 'ulb_jhs', diff: [] },
    ],
    audit: [], notifications: [
      { id: 'NTF-1', at: t(0, 48), title: 'P1 · DMA-03 pressure low', body: 'PIT 301 1.8 m < 3.0 m at DMA-03 inlet', kind: 'alarm', read: false, link: '/alarms', scope_id: 'dma_jhs_03' },
      { id: 'NTF-2', at: t(2, 10), title: 'Approval needed', body: 'Alarm rule change by Sanjay Tiwari', kind: 'approval', read: false, link: '/approvals', scope_id: 'ulb_jhs' },
      { id: 'NTF-3', at: t(3), title: 'Complaint over SLA', body: 'CMP-JHS-10482 No water · DMA-05 · 26 h', kind: 'complaint', read: false, link: '/complaints', scope_id: 'ulb_jhs' },
      { id: 'NTF-4', at: t(9), title: 'Meter data received', body: 'Ripple push 06:00 · 10,212 of 10,400 meters', kind: 'system', read: true, scope_id: 'ulb_jhs' },
      { id: 'NTF-5', at: t(4), title: 'Upload needs approval', body: 'Consumer master 412 rows · Bareilly', kind: 'approval', read: false, link: '/approvals', scope_id: 'ulb_brl' },
    ],
    flags: { sms_enabled: false, clock_offset_min: 0, offline: false, force: {}, expansion: { ulb_jhs: true, ulb_lkp: true, ulb_brl: false, ulb_fkb: false, ulb_etw: false }, idle_timeout_s: 600, failed_logins: { 'locked@demo.umpesl.in': { count: 5, locked_until: Date.now() + 15 * 60_000 } } },
    records: {},
  }
}

let db: DB | null = null
const listeners = new Set<() => void>()
export function getDB(): DB {
  if (db) return db
  const raw = safeStorage.get(KEY)
  if (raw) { try { const p = JSON.parse(raw); if (p.version === 1) { db = p; return db! } } catch { /* fall through */ } }
  db = seed(); persist(); return db
}
export function persist() { if (db) safeStorage.set(KEY, JSON.stringify(db)); listeners.forEach(l => l()) }
export function resetDB() { db = seed(); persist() }
export function onDB(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
/** Mock "now": seed clock + real elapsed time since the page loaded + demo clock offset. */
const loadedAt = Date.now()
export function now(): number { return SEED_CLOCK + (Date.now() - loadedAt) + (getDB().flags.clock_offset_min || 0) * 60_000 }
let rid = 0
export const requestId = () => 'req_' + (Date.now() % 1e8).toString(36) + (++rid).toString(36)
export function audit(actor: StaffUser | undefined, action: string, entity: string, detail: string) {
  const d = getDB()
  d.audit.unshift({ id: 'AUD-' + (100000 + d.audit.length), at: new Date(now()).toISOString(), actor: actor?.name || 'system', role: actor?.role || '-', action, entity, detail, ip: '10.12.4.' + (20 + d.audit.length % 200), request_id: requestId() })
  if (d.audit.length > 2000) d.audit.length = 2000
}
