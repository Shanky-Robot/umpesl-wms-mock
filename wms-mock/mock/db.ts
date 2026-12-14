// In-memory mock database, persisted to localStorage, deterministic seed, "Reset demo data" restores it.
import { sealChain, sealHead } from './audit-trail'
import { buildOrg, OrgNode } from './seed/org'
import { buildDemoUsers, buildStaff, StaffUser, ROLES, CONSUMER_LOGINS } from './seed/users'
import { safeStorage } from './storage'

export const SEED_CLOCK = Date.UTC(2026, 11, 9, 13, 0, 0) // 09-12-2026 18:30 IST: the "now" of the v1.2 mock data
export const SEED_VERSION = 's15' // s15: BA prompt v1.6 batch 4 – every PRD 15.2 default in thresholds (Appendix B).
// was 's14a' // s12: UI review 13-12-2026 (master register, work-order DMA, PMP-14…54, FIT 332). DECISIONS D-48
const KEY = 'wms-mock-db-' + SEED_VERSION

export interface ApprovalRequest {
  id: string; kind: string; title: string; entity: string; entity_id: string; maker_id: string; maker_name: string
  status: 'pending' | 'approved' | 'rejected' | 'stale' | 'expired'; expiry_set_by?: string; created_at: string; expires_at?: string; type_label?: string; decided_at?: string; checker_id?: string; payload?: any
  comment?: string; scope_id: string; diff: { field: string; before: string; after: string }[]
}
export interface AuditEntry { id: string; at: string; actor: string; role: string; action: string; entity: string; detail: string; ip: string; request_id: string; project_id?: string
  // v1.3 §6: request facts, scope, diff, maker-checker and the hash chain (all optional so v1.2 rows stay valid)
  ulb_id?: string; scope_path?: string; acting_as?: string; status?: number; method?: string; path?: string; body?: unknown; record?: string
  diff?: { field: string; before: string | null; after: string | null }[]; maker?: string; checker?: string; reason?: string; hash?: string; prev_hash?: string }
export interface Notification { id: string; at: string; title: string; body: string; kind: 'alarm' | 'approval' | 'system' | 'complaint' | 'assignment' | 'sa_change'; read: boolean; link?: string; scope_id: string }
export interface DemoFlags {
  sms_enabled: boolean; clock_offset_min: number; offline: boolean; force: Record<string, boolean>
  expansion: Record<string, boolean>; idle_timeout_s: number; approval_expiry_h?: number; failed_logins: Record<string, { count: number; locked_until?: number }>
}
export interface DB {
  version: 1; org: OrgNode[]; users: StaffUser[]; roles: typeof ROLES; consumers_login: typeof CONSUMER_LOGINS
  approvals: ApprovalRequest[]; audit: AuditEntry[]; notifications: Notification[]; flags: DemoFlags
  records: Record<string, Record<string, unknown>> // generic per-module stores (added per increment)
}

function seed(): DB {
  const db = seed0()
  // Requests without an explicit expiry get the default 72 h (OP-14, decided 12-12-2026).
  sealChain(db.audit) // v1.3 §6: hash chain over the seeded trail
  db.approvals.forEach(a => { if (!a.expires_at) a.expires_at = new Date(Date.parse(a.created_at) + 72 * 3600e3).toISOString() })
  // UI-28: seeded requests that run longer than the 72 h default carry a custom expiry; say who set it so the list explains itself.
  db.approvals.forEach(a => { if (!a.expiry_set_by && Date.parse(a.expires_at!) - Date.parse(a.created_at) > 72 * 3600e3 + 60e3) a.expiry_set_by = `${a.maker_name} (custom ${Math.round((Date.parse(a.expires_at!) - Date.parse(a.created_at)) / 86400e3)} days, set when submitted)` })
  return db
}
function seed0(): DB {
  const org = buildOrg()
  const pilot = org.filter(n => n.kind === 'ulb' && n.status === 'live' && n.parent_id?.startsWith('cir_')).map(n => n.id)
  const users = [...buildDemoUsers(Date.now()), ...buildStaff(pilot)]
  const t = (h: number, m = 0) => new Date(SEED_CLOCK - (h * 60 + m) * 60_000).toISOString()
  return {
    version: 1, org, users, roles: ROLES, consumers_login: CONSUMER_LOGINS,
    approvals: [
      { id: 'APR-UMP-0231', kind: 'custom_role', type_label: 'Custom role', title: 'Night shift operator v1', entity: 'role', entity_id: 'ROLE-NSO-1', maker_id: 'usr_ext_anil', maker_name: 'Anil Kumar', status: 'pending', created_at: '2026-11-30T13:50:00.000Z', expires_at: '2026-12-14T13:50:00.000Z', expiry_set_by: 'Anil Kumar (custom date)', scope_id: 'prj_ump', diff: [{ field: 'base_role', before: '—', after: 'Control Room Operator' }, { field: 'alarms.acknowledge', before: '—', after: 'Allowed 22:00–06:00' }] },
      { id: 'APR-UMP-0230', kind: 'user_creation', type_label: 'User creation', title: 'Invite amit.v@umpesl.in', entity: 'user', entity_id: 'INV-0412', maker_id: 'usr_ext_neha', maker_name: 'Neha Jain', status: 'pending', created_at: '2026-11-30T11:35:00.000Z', expires_at: '2026-12-12T11:35:00.000Z', expiry_set_by: 'Neha Jain (custom date)', scope_id: 'ulb_jhs', diff: [{ field: 'role', before: '—', after: 'Field Engineer' }, { field: 'scope', before: '—', after: 'Jhansi / DMA-03' }] },
      { id: 'APR-UMP-0229', kind: 'alarm_limit', type_label: 'Alarm-limit change', title: 'Alarm limit DMA-02 CPP', entity: 'alarm_rule', entity_id: 'AR-JHS-CPP07', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'pending', created_at: '2026-11-30T11:10:00.000Z', expires_at: '2026-12-11T11:10:00.000Z', expiry_set_by: 'Sanjay Tiwari (custom date)', scope_id: 'ulb_jhs', diff: [{ field: 'low_limit', before: '21 m', after: '18 m' }] },
      { id: 'APR-UMP-0228', kind: 'ownership_mode', type_label: 'Ownership mode', title: 'Ownership mode → UMPESL-run', entity: 'tenant', entity_id: 'prj_ump', maker_id: 'usr_sa', maker_name: 'Ravi Sharma (SA)', status: 'pending', created_at: '2026-11-29T05:32:00.000Z', expires_at: '2026-12-13T05:32:00.000Z', expiry_set_by: 'Ravi Sharma (custom date)', scope_id: 'prj_ump', diff: [{ field: 'ownership_mode', before: 'Client-owned', after: 'UMPESL-run' }] },
      { id: 'APR-2026-0412', kind: 'alarm_rule', title: 'Alarm rule: DMA-03 pressure low (P1) threshold 3.0 → 2.5 m', entity: 'alarm_rule', entity_id: 'AR-JHS-014', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'pending', created_at: t(2, 10), scope_id: 'ulb_jhs', diff: [{ field: 'threshold_low', before: '3.0 m', after: '2.5 m' }, { field: 'delay_s', before: '120', after: '180' }] },
      { id: 'APR-2026-0409', kind: 'tariff', title: 'Tariff: Domestic slab 2 rate ₹ 6.50 → ₹ 7.00 /kL (Jhansi)', entity: 'tariff', entity_id: 'TRF-JHS-DOM', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'pending', created_at: t(5), scope_id: 'ulb_jhs', diff: [{ field: 'slab_2_rate', before: '₹ 6.50', after: '₹ 7.00' }] },
      { id: 'APR-2026-0407', kind: 'user_role', title: 'Role change: Rakesh Yadav FE → CR (Jhansi)', entity: 'user', entity_id: 'usr_fe_jhs', maker_id: 'usr_pa', maker_name: 'Neha Agarwal', status: 'pending', created_at: t(20), scope_id: 'ulb_jhs', diff: [{ field: 'role', before: 'Field Engineer', after: 'Control Room Operator' }] },
      { id: 'APR-2026-0398', kind: 'threshold', title: 'Threshold: OHT-07 level L band 20 % → 25 %', entity: 'threshold', entity_id: 'TH-OHT07-L', maker_id: 'usr_cr_jhs', maker_name: 'Amit Verma', status: 'stale', created_at: t(52), scope_id: 'ulb_jhs', diff: [{ field: 'band_low', before: '20 %', after: '25 %' }] },
      { id: 'APR-2026-0391', kind: 'consumer_master', title: 'Consumer master upload: 412 rows (Bareilly)', entity: 'upload', entity_id: 'UPL-BRL-022', maker_id: 'usr_ua_brl', maker_name: 'Mohd Irfan', status: 'pending', created_at: t(6), scope_id: 'ulb_brl', diff: [{ field: 'rows', before: '0', after: '412' }] },
      { id: 'APR-2026-0384', kind: 'bill_run', title: 'Bill run Nov 2026 issue (Jhansi, 4,812 bills)', entity: 'bill_cycle', entity_id: 'CYC-JHS-2026-11', maker_id: 'usr_ua_jhs', maker_name: 'Sanjay Tiwari', status: 'approved', created_at: t(200), decided_at: t(190), checker_id: 'usr_pa', comment: 'Checked held list.', scope_id: 'ulb_jhs', diff: [] },
    ],
    audit: seedAudit(t), notifications: [
      { id: 'NTF-1', at: t(0, 48), title: 'P1 · DMA-03 pressure low', body: 'PIT 331 1.8 m < 3.0 m at DMA-03 inlet', kind: 'alarm', read: false, link: '/alarms', scope_id: 'dma_jhs_03' },
      { id: 'NTF-2', at: t(2, 10), title: 'Approval needed', body: 'Alarm rule change by Sanjay Tiwari', kind: 'approval', read: false, link: '/approvals', scope_id: 'ulb_jhs' },
      { id: 'NTF-3', at: t(3), title: 'Complaint over SLA', body: 'CMP-JHS-10482 No water · DMA-02 · 26 h', kind: 'complaint', read: false, link: '/complaints', scope_id: 'ulb_jhs' },
      { id: 'NTF-4', at: t(9), title: 'Meter data received', body: 'Ripple push 06:00 · 10,212 of 10,400 meters', kind: 'system', read: true, scope_id: 'ulb_jhs' },
      { id: 'NTF-5', at: t(4), title: 'Upload needs approval', body: 'Consumer master 412 rows · Bareilly', kind: 'approval', read: false, link: '/approvals', scope_id: 'ulb_brl' },
      { id: 'NTF-6', at: t(1, 20), title: 'Assigned to you', body: 'CMP-JHS-0821 No water · DMA-03 · SLA 24 h', kind: 'assignment', read: false, link: '/complaints', scope_id: 'dma_jhs_03' },
      { id: 'NTF-7', at: t(5), title: 'Work order assigned', body: 'WO-JHS-0412 Leak repair · DMA-02', kind: 'assignment', read: true, link: '/complaints', scope_id: 'dma_jhs_02' },
      { id: 'NTF-8', at: t(26), title: 'Super Admin changed a setting', body: 'Alarm thresholds · Jhansi · by Platform Admin (UMPESL-run project)', kind: 'sa_change', read: false, link: '/audit', scope_id: 'prj_ump', for_role: 'PA' } as any,
      { id: 'NTF-9', at: t(2), title: 'P2 · Zone 1 tank low', body: 'LIT 101 below L at Zone 1 OHT', kind: 'alarm', read: false, link: '/alarms', scope_id: 'ulb_pz1' },
    ],
    flags: { sms_enabled: false, clock_offset_min: 0, offline: false, force: {}, expansion: { ulb_jhs: true, ulb_lkp: true, ulb_brl: false, ulb_fkb: false, ulb_etw: false }, idle_timeout_s: 600, approval_expiry_h: 72, failed_logins: { 'locked@demo.umpesl.in': { count: 5, locked_until: Date.now() + 15 * 60_000 } } },
    records: {},
  }
}

const PUR_AUDIT: [string, string, string, string, string][] = [
  ['Ritu Jha', 'PA', 'Sign-in succeeded (web)', 'session', '—'], ['Ritu Jha', 'PA', 'User invited', 'user', 'zone operator · Zone 3'], ['Ritu Jha', 'PA', 'Super Admin access request declined', 'support_grant', 'SA read-only kept'],
  ['system', '-', 'Project went live', 'project', 'PUR'], ['Ritu Jha', 'PA', 'Level labels changed', 'project', 'ULB → Zone'], ['Ritu Jha', 'PA', 'Alarm rule changed', 'alarm_rule', 'Zone 2 OHT level low'],
]
/** v1.3 §6: seeded rows carry ULB, scope path, result, field diffs and maker / checker like live rows do. */
const SEED_SCOPE: Record<string, string> = { ulb_jhs: 'UMP / Jhansi / Jhansi', ulb_brl: 'UMP / Bareilly / Bareilly' }
function seedExtra(b: string[], i: number): Partial<AuditEntry> {
  const x: Partial<AuditEntry> = { ulb_id: b[5], scope_path: SEED_SCOPE[b[5]] || b[5], status: 200, record: b[4].split(' · ')[0] }
  const k = i % 12, n = Math.floor(i / 12)
  if (k === 0) Object.assign(x, { diff: [{ field: 'low_limit', before: (2.0 - (n % 3) * 0.1).toFixed(1) + ' bar', after: (1.8 - (n % 3) * 0.1).toFixed(1) + ' bar' }, { field: 'delay_min', before: '10', after: '15' }], acting_as: 'Grant G-0012 (PA rights, 24 h)', reason: 'Night pressure dips after valve work' })
  if (k === 2 && n % 4 === 0) Object.assign(x, { status: 423 })
  if (k === 3) Object.assign(x, { diff: [{ field: 'scope', before: 'ulb_jhs/DMA-02', after: 'ulb_jhs/DMA-02, DMA-03' }] })
  if (k === 4) Object.assign(x, { diff: [{ field: 'rate_per_kl', before: '₹ 6.00', after: '₹ 6.50' }], maker: 'Sanjay Tiwari (UA)', checker: n % 3 ? 'Neha Agarwal (PA)' : undefined, reason: 'Revision under order 14/2026' })
  if (k === 6) Object.assign(x, { maker: 'Seema Rao (CR)', checker: 'Neha Agarwal (PA)' })
  if (k === 7) Object.assign(x, { diff: [{ field: 'reading_kl', before: null, after: String(1240 + n % 90) }], reason: 'Meter display read on site, AMR not reporting' })
  if (k === 9) Object.assign(x, { diff: [{ field: 'version', before: 'JHS-HM v2', after: 'JHS-HM v3' }], maker: 'Pooja Mishra (DE)', checker: 'Neha Agarwal (PA)' })
  return x
}
function seedAudit(t: (h: number, m?: number) => string): AuditEntry[] {
  const base: [string, string, string, string, string, string][] = [
    ['Ravi Sharma', 'SA', 'Alarm limit changed under grant G-0012', 'alarm_rule', 'DMA-02 CPP', 'ulb_jhs'], ['Seema Rao', 'CR', 'Sign-in succeeded (web)', 'session', '—', 'ulb_jhs'],
    ['Pooja Singh', 'VW', 'Person locked', 'user', '5 failed sign-ins', 'ulb_brl'], ['Ravi Sharma', 'SA', 'Scope assignments changed', 'user', 'Seema Rao', 'ulb_jhs'],
    ['Sanjay Tiwari', 'UA', 'Tariff change submitted for approval', 'tariff', 'TRF-JHS-DOM', 'ulb_jhs'], ['Amit Verma', 'CR', 'Alarm acknowledged', 'alarm', 'ALM-JHS-2299', 'ulb_jhs'],
    ['Neha Agarwal', 'PA', 'Bill run approved', 'bill_cycle', 'CYC-JHS-2026-11', 'ulb_jhs'], ['Rakesh Yadav', 'FE', 'Manual reading entered', 'meter_reading', 'RPL-JHS-0045121', 'ulb_jhs'],
    ['Mohd Irfan', 'UA', 'Consumer master uploaded', 'upload', 'UPL-BRL-022 · 412 rows', 'ulb_brl'], ['Pooja Mishra', 'DE', 'Hydraulic model uploaded', 'model', 'JHS-HM v3', 'ulb_jhs'],
    ['Vikram Rao (Cidroy)', 'SUP', 'Support session started', 'support_grant', 'SUP-1042', 'ulb_jhs'], ['Sanjay Tiwari', 'UA', 'Viewed personal data', 'consumer', 'JHS/03/004512', 'ulb_jhs'],
  ]
  return Array.from({ length: 1204 }, (_, i) => { const b = base[i % base.length]; return { id: 'AUD-' + (200000 - i), at: t(i * 0.6 + 0.1), actor: b[0], role: b[1], action: b[2], entity: b[3], detail: b[4] + ' · ' + b[5].slice(4).toUpperCase(), ip: '10.12.4.' + (20 + (i % 200)), request_id: 'req_' + (7000000 + i * 37).toString(36), project_id: 'prj_ump', ...seedExtra(b, i) } })
    .concat(PUR_AUDIT.map((b, i) => ({ id: 'AUD-P' + (5000 - i), at: t(i * 7 + 1), actor: b[0], role: b[1], action: b[2], entity: b[3], detail: b[4], ip: '10.40.2.' + (11 + i), request_id: 'req_p' + (90000 + i * 13).toString(36), project_id: 'prj_pur' })))
}

function projectOfScope(id?: string) { if (!id) return 'prj_ump'; const org = getDB().org; let n = org.find(x => x.id === id); while (n && n.parent_id) n = org.find(x => x.id === n!.parent_id); return n?.id || 'prj_ump' }
let db: DB | null = null
const listeners = new Set<() => void>()
export function getDB(): DB {
  if (db) return db
  const raw = safeStorage.get(KEY)
  if (raw) { try { const p = JSON.parse(raw); if (p.version === 1) { db = p; return db! } } catch { /* fall through */ } }
  db = seed(); persist(); return db
}
export function persist() { if (db) safeStorage.set(KEY, JSON.stringify(db)); listeners.forEach(l => l()) }
/** Save without notifying listeners: for lazy seeding inside a render (no state changed for anyone). */
export function persistQuiet() { if (db) safeStorage.set(KEY, JSON.stringify(db)) }
export function resetDB() { db = seed(); persist() }
export function onDB(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
/** Mock "now": seed clock + real elapsed time since the page loaded + demo clock offset. */
const loadedAt = Date.now()
export function now(): number { return SEED_CLOCK + (Date.now() - loadedAt) + (getDB().flags.clock_offset_min || 0) * 60_000 }
let rid = 0
export const requestId = () => 'req_' + (Date.now() % 1e8).toString(36) + (++rid).toString(36)
export function audit(actor: StaffUser | undefined, action: string, entity: string, detail: string, extra: Partial<AuditEntry> = {}) {
  const d = getDB()
  const ulb = ulbOfScope(actor?.scope?.[0])
  d.audit.unshift({ id: 'AUD-' + (100000 + d.audit.length), at: new Date(now()).toISOString(), actor: actor?.name || 'system', role: actor?.role || '-', action, entity, detail, ip: '10.12.4.' + (20 + d.audit.length % 200), request_id: requestId(), project_id: projectOfScope(actor?.scope[0]) , ulb_id: ulb, scope_path: scopePath(actor?.scope?.[0]), status: 200, ...extra })
  sealHead(d.audit)
  if (d.audit.length > 5000) d.audit.length = 5000 // oldest entries move to archive; the chain is verified from the oldest kept entry
}
function ulbOfScope(id?: string) { const org = getDB().org; let n = org.find(x => x.id === id); while (n && n.kind !== 'ulb') n = org.find(x => x.id === n!.parent_id); return n?.id }
export function scopePath(id?: string | null) {
  if (!id) return 'Platform'
  const org = getDB().org; const out: string[] = []; let n = org.find(x => x.id === id)
  while (n) { out.unshift(n.kind === 'project' ? n.code : /^S?DMA/.test(n.code) ? n.code : n.name); n = org.find(x => x.id === n!.parent_id) }
  return out.join(' / ') || id
}
