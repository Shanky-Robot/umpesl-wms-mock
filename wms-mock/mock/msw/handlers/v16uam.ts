// BA prompt v1.6 batch 5b: access-management screens that were static v1.2 pages. Mock paths under /admin/v16/*.
// Role, approval-rule and session-policy changes go through maker-checker; temporary ULB access and consumer fields are
// direct but audited (the approval-rules seed says they need no second approver).
import { http, HttpResponse } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, scopeIds, userProject } from '../util'
import { ACCESS, ALL_KEYS, permissionsFor, matrixLocked, type Lvl } from '../../access'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import type { StaffUser } from '../../seed/users'

const D = (y: number, m: number, d: number, h = 6) => new Date(Date.UTC(y, m - 1, d, h, 0)).toISOString()
const body = async (r: Request) => (await r.json().catch(() => ({}))) as any
const ADMIN = ['SA', 'PA', 'UA']
export const ROLE_FEATURES: [string, string][] = [['alarms', 'Alarm console'], ['alarm_export', 'Alarm report export'], ['nrw', 'NRW figures'], ['personal', 'Consumer personal data'], ['complaints', 'Complaints'], ['wo', 'Work orders'], ['reports', 'Reports'], ['meters', 'Meters']]
const TEMPLATES: Record<string, Record<string, string>> = {
  CR: { alarms: 'E', alarm_export: '-', nrw: 'V', personal: '-', complaints: 'E', wo: 'E', reports: 'V', meters: 'V' },
  FE: { alarms: 'V', alarm_export: '-', nrw: 'V', personal: '-', complaints: 'E', wo: 'E', reports: 'V', meters: 'V' },
  VW: { alarms: 'V', alarm_export: '-', nrw: '-', personal: '-', complaints: 'V', wo: '-', reports: 'V', meters: 'V' },
  DE: { alarms: 'V', alarm_export: '-', nrw: 'E', personal: '-', complaints: '-', wo: '-', reports: 'V', meters: 'V' },
}
// Rights a custom role can never get beyond its template (v1.6 §5: narrowing only for personal data and NRW for VW).
const NEVER: Record<string, string[]> = { VW: ['nrw'], FE: [], CR: [], DE: [] }

interface V16Uam {
  roles: { id: string; name: string; template: string; effective: string; reason: string; features: Record<string, string>; state: 'draft' | 'pending' | 'active'; by: string; approval?: string }[]
  rules: { key: string; action: string; needs: boolean; roles: string; scope: string; hold_days: number | null }[]
  rules_pending: string | null
  policy: Record<string, any>; policy_pending: string | null
  temp: { id: string; user_id: string; user: string; role: string; ulb: string; ulb_name: string; rights: string[]; from: string; to: string; reason: string; state: 'active' | 'revoked' | 'ended'; by: string }[]
  fields: { key: string; label: string; type: 'Text' | 'Number' | 'List' | 'Date'; mandatory: boolean; shown: boolean; system?: boolean; options?: string }[]
  uploads: { id: string; file: string; ulb: string; rows: number; valid: number; rejected: number; dups: number; state: 'checked' | 'committed'; at: string; by: string; errors: { row: number; id: string; error: string }[] }[]
  expansion: Record<string, { boundary: string; consumers: string; meters: string; scada: string; gis: string; live: boolean; live_from?: string }>
}
export function v16uam(): V16Uam {
  const d = getDB() as any
  if (!d.records.v16uam) {
    d.records.v16uam = {
      roles: [{ id: 'CRL-001', name: 'Night shift operator', template: 'CR', effective: '05-01-2027', reason: 'Night shift needs alarm export', features: { ...TEMPLATES.CR, alarm_export: 'O' }, state: 'draft', by: 'Ravi Sharma' }],
      rules: [
        { key: 'role_perm', action: 'Role-permission change', needs: true, roles: 'SA, PA (not the maker)', scope: 'Project', hold_days: 7 },
        { key: 'user_create', action: 'User creation by ULB Admin', needs: true, roles: 'SA, PA', scope: 'Project', hold_days: 3 },
        { key: 'user_role', action: 'Role change of a user', needs: true, roles: 'SA, PA', scope: 'Project', hold_days: 3 },
        { key: 'meter_override', action: 'Meter override', needs: true, roles: 'UA', scope: 'ULB', hold_days: 2 },
        { key: 'alarm_limit', action: 'Alarm-limit change', needs: true, roles: 'DE, UA', scope: 'ULB', hold_days: 2 },
        { key: 'tariff', action: 'Tariff publish', needs: true, roles: 'SA, PA', scope: 'Project', hold_days: 3 },
        { key: 'temp_ulb', action: 'Temporary ULB access', needs: false, roles: '—', scope: 'Project', hold_days: null },
      ], rules_pending: null,
      policy: { min_len: 12, complexity: 'Upper, lower, digit, symbol', expiry_days: 90, lock_after: 5, lock_min: 15, reset_min: 10, otp: '6 digits · 5 min', idle_min: 30, sessions: '1 web session per person',
        methods: 'Email + password; phone + OTP when the SMS provider is on', twofa: 'SA, PA, UA, DE, MG, CR',
        ip: [{ applies: 'Role: Control Room', ranges: '10.20.0.0/16' }, { applies: 'User: Pooja Singh', ranges: '103.21.4.0/24' }] }, policy_pending: null,
      temp: [{ id: 'TUA-0004', user_id: '', user: 'Seema Rao', role: 'CR', ulb: 'ulb_brl', ulb_name: 'Bareilly', rights: ['View', 'Acknowledge alarms'], from: D(2026, 12, 1), to: D(2026, 12, 15), reason: 'Cover for Bareilly operator on leave', state: 'active', by: 'Ravi Sharma' }],
      fields: [
        { key: 'consumer_no', label: 'Consumer ID', type: 'Text', mandatory: true, shown: true, system: true },
        { key: 'name', label: 'Name', type: 'Text', mandatory: true, shown: true, system: true },
        { key: 'mobile', label: 'Mobile number', type: 'Text', mandatory: true, shown: true, system: true },
        { key: 'category', label: 'Category', type: 'List', mandatory: true, shown: true, options: 'Domestic, Commercial, Institutional, Stand Post, Industrial' },
        { key: 'ward', label: 'Ward number', type: 'Number', mandatory: false, shown: true },
        { key: 'ptax', label: 'Property tax ID', type: 'Text', mandatory: false, shown: true },
        { key: 'household', label: 'Household size', type: 'Number', mandatory: false, shown: false },
      ],
      uploads: [],
      expansion: {
        ulb_plb: { boundary: '6 DMAs', consumers: '18,420', meters: '41 %', scada: '2 / 5 PLC', gis: '7 / 7', live: false },
        ulb_sjp: { boundary: '9 DMAs', consumers: 'Import running', meters: '—', scada: '—', gis: '5 / 7', live: false },
        ulb_llp: { boundary: '4 DMAs', consumers: 'Done', meters: 'Done', scada: 'Done', gis: '7 / 7', live: false },
      },
    } as V16Uam
    persist()
  }
  return d.records.v16uam
}
const done = (s: string) => /^(Done|\d+ DMAs|\d[\d,]*|7 \/ 7)$/.test(s)
const gates = (g: V16Uam['expansion'][string]) => [['Boundary and DMAs', /DMAs/.test(g.boundary)], ['Consumers imported', done(g.consumers)], ['Meters mapped', g.meters === 'Done' || g.meters === '100 %'], ['SCADA sites', g.scada === 'Done'], ['GIS (Section 11)', g.gis === '7 / 7']] as [string, boolean][]

// v1.8 (W-02, CA-06, CA-11): role-permission matrix changes. Always a second approver (fixed entry on the maker-checker list).
const MX = () => { const d = getDB() as any; d.records.role_matrix = d.records.role_matrix || {}; return d.records as { role_matrix: Record<string, Record<string, Lvl>>; role_matrix_pending?: string | null } }
ON_APPROVE.role_perm = a => { const r = MX(); for (const c of a.payload.changes as { role: string; key: string; to: Lvl }[]) { r.role_matrix[c.role] = { ...(r.role_matrix[c.role] || {}), [c.key]: c.to } } r.role_matrix_pending = null }
ON_REJECT.role_perm = () => { MX().role_matrix_pending = null }
ON_APPROVE.custom_role = a => { const r = v16uam().roles.find(x => x.id === a.entity_id); if (r) r.state = 'active' }
ON_APPROVE.approval_rules = a => { const s = v16uam(); s.rules = a.payload.rules; s.rules_pending = null }
ON_APPROVE.session_policy = a => { const s = v16uam(); s.policy = a.payload.policy; s.policy_pending = null }
const onReject = (k: 'rules_pending' | 'policy_pending') => () => { (v16uam() as any)[k] = null }
ON_REJECT.approval_rules = onReject('rules_pending'); ON_REJECT.session_policy = onReject('policy_pending')
ON_REJECT.custom_role = a => { const r = v16uam().roles.find(x => x.id === a.entity_id); if (r) r.state = 'draft' }

function guard(request: Request, roles: string[]) { const u = currentUser(request); if (!u) return { err: sendError('UNAUTHENTICATED', 'Sign in to continue.') }; if (!roles.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role cannot change this.') }; return { u: u as StaffUser } }
const ulbName = (id: string) => getDB().org.find(n => n.id === id)?.name || id

export const v16UamHandlers = [
  // WEB-M1-13 custom roles
  http.get('*/admin/v16/roles', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ data: v16uam().roles, features: ROLE_FEATURES, templates: TEMPLATES, can_edit: ['SA', 'PA'].includes(u.role) }) }),
  http.post('*/admin/v16/roles', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const b = await body(request); const s = v16uam(); const name = String(b.name || '').trim()
    if (name.length < 3) return sendError('VALIDATION', 'Give the role a name (3 characters or more).', { field: 'name' })
    if (getDB().roles.some(r => r.name.toLowerCase() === name.toLowerCase()) || s.roles.some(r => r.name.toLowerCase() === name.toLowerCase() && r.id !== b.id)) return sendError('CONFLICT', 'A role with this name exists in the project. Role names are unique and cannot reuse a preset name.', { field: 'name' })
    const tpl = TEMPLATES[b.template]; if (!tpl) return sendError('VALIDATION', 'Pick a template role.', { field: 'template' })
    if (!/^\d{2}-\d{2}-\d{4}$/.test(b.effective || '')) return sendError('VALIDATION', 'Effective date is DD-MM-YYYY.', { field: 'effective' })
    for (const k of NEVER[b.template] || []) if ((b.features?.[k] || '-') !== '-') return sendError('VALIDATION', 'A role based on Viewer can never see NRW figures (AR-05).', { field: k })
    if ((b.features?.personal || '-') !== '-') return sendError('VALIDATION', 'Personal data is granted per user by the Super Admin, not through a custom role (OP-52).', { field: 'personal' })
    const row = { id: b.id || 'CRL-' + String(s.roles.length + 1).padStart(3, '0'), name, template: b.template, effective: b.effective, reason: String(b.reason || ''), features: { ...tpl, ...(b.features || {}) }, state: 'draft' as const, by: u!.name }
    const i = s.roles.findIndex(r => r.id === row.id); if (i >= 0) { if (s.roles[i].state === 'pending') return sendError('CONFLICT', 'This role is waiting for approval.'); s.roles[i] = row } else s.roles.unshift(row)
    if (!b.submit) { audit(u!, 'role.draft', row.id, name); persist(); return HttpResponse.json({ role: row, message: 'Draft saved.' }) }
    if (row.reason.length < 5) return sendError('VALIDATION', 'Give a reason for the checker.', { field: 'reason' })
    ;(row as any).state = 'pending'
    const diff = ROLE_FEATURES.filter(([k]) => row.features[k] !== tpl[k]).map(([k, l]) => ({ field: l, before: tpl[k], after: row.features[k] }))
    const res = makerChecker(u!, 'custom_role', `Custom role · ${name}`, 'role', row.id, 'prj_ump', diff.length ? diff : [{ field: 'Role', before: '—', after: name }], { id: row.id }); persist(); return res
  }),
  // WEB-M1-12 role-permission matrix (W-02)
  http.get('*/admin/v16/role-matrix', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const r = MX(); return HttpResponse.json({ overrides: r.role_matrix, pending: r.role_matrix_pending || null, can_edit: ['SA', 'PA'].includes(u.role) }) }),
  http.put('*/admin/v16/role-matrix', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const r = MX(); if (r.role_matrix_pending) return sendError('CONFLICT', `A matrix change is already waiting for approval (${r.role_matrix_pending}).`)
    const b = await body(request); const changes = (Array.isArray(b.changes) ? b.changes : []) as { role: string; key: string; to: Lvl }[]
    if (!String(b.reason || '').trim()) return sendError('VALIDATION', 'Enter the reason for the change.', { field: 'reason' })
    if (!changes.length) return sendError('VALIDATION', 'Nothing changed.')
    for (const c of changes) {
      if (!ACCESS[c.role] || !(ALL_KEYS as readonly string[]).includes(c.key) || !['E', 'V', 'O', '-'].includes(c.to)) return sendError('VALIDATION', `Unknown cell ${c.role} · ${c.key}.`)
      const lock = matrixLocked(c.role, c.key); if (lock) return sendError('FORBIDDEN', `Locked cell: ${lock}.`, { field: `${c.role}:${c.key}` })
    }
    const LV: Record<string, string> = { E: 'Edit', V: 'View', O: 'Own items', '-': 'No access', A: 'Approve' }
    const diff = changes.map(c => ({ field: `${c.role} · ${c.key}`, before: LV[permissionsFor(c.role).menus[c.key] || '-'], after: LV[c.to] }))
    const res = makerChecker(u!, 'role_perm', 'Role-permission change', 'config', 'role_matrix', userProject(u!), diff, { changes, reason: String(b.reason).trim() })
    r.role_matrix_pending = getDB().approvals[0].id; persist(); return res
  }),
  // WEB-M1-16 approval rules
  http.get('*/admin/v16/approval-rules', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const s = v16uam(); return HttpResponse.json({ data: s.rules, pending: s.rules_pending, can_edit: ['SA', 'PA'].includes(u.role) }) }),
  http.put('*/admin/v16/approval-rules', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const s = v16uam(); if (s.rules_pending) return sendError('CONFLICT', `A change is already waiting for approval (${s.rules_pending}).`)
    const b = await body(request); const rules = b.rules as V16Uam['rules']; if (!Array.isArray(rules)) return sendError('VALIDATION', 'Nothing to save.')
    const rp = rules.find(r => r.key === 'role_perm'); if (rp && !rp.needs) return sendError('VALIDATION', 'Role-permission changes always need a second approver (M1-12).', { field: 'role_perm' })
    for (const r of rules) if (r.needs && (!r.hold_days || r.hold_days < 1 || r.hold_days > 30)) return sendError('VALIDATION', `${r.action}: hold limit is 1 to 30 days.`, { field: r.key })
    const diff = rules.flatMap(r => { const o = s.rules.find(x => x.key === r.key)!; const out = [] as any[]
      if (o.needs !== r.needs) out.push({ field: r.action + ' · second approver', before: o.needs ? 'Yes' : 'No', after: r.needs ? 'Yes' : 'No' })
      if (o.hold_days !== r.hold_days) out.push({ field: r.action + ' · hold limit', before: String(o.hold_days ?? '—'), after: String(r.hold_days ?? '—') }); return out })
    if (!diff.length) return sendError('VALIDATION', 'Nothing changed.')
    const res = makerChecker(u!, 'approval_rules', 'Approval rules', 'config', 'approval_rules', 'prj_ump', diff, { rules })
    s.rules_pending = getDB().approvals[0].id; persist(); return res
  }),
  // WEB-M1-18 login and session policy
  http.get('*/admin/v16/session-policy', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const s = v16uam(); return HttpResponse.json({ policy: s.policy, pending: s.policy_pending, can_edit: ['SA', 'PA'].includes(u.role), sms: !!getDB().flags.sms_enabled }) }),
  http.put('*/admin/v16/session-policy', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const s = v16uam(); if (s.policy_pending) return sendError('CONFLICT', `A change is already waiting for approval (${s.policy_pending}).`)
    const p = (await body(request)).policy || {}; const n = (k: string, lo: number, hi: number, l: string) => { const v = Number(p[k]); return Number.isInteger(v) && v >= lo && v <= hi ? null : sendError('VALIDATION', `${l}: whole number from ${lo} to ${hi}.`, { field: k }) }
    const bad = n('min_len', 8, 64, 'Minimum password length') || n('expiry_days', 0, 365, 'Password expiry') || n('lock_after', 3, 10, 'Lock after failed attempts') || n('lock_min', 5, 1440, 'Lock duration') || n('reset_min', 5, 60, 'Reset-link validity') || n('idle_min', 5, 120, 'Idle timeout'); if (bad) return bad
    for (const r of p.ip || []) if (!String(r.ranges).split(/[\s,·]+/).filter(Boolean).every((x: string) => /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(x))) return sendError('VALIDATION', `IP range "${r.ranges}" is not in CIDR form (e.g. 10.20.0.0/16).`, { field: 'ip' })
    const diff = Object.keys(p).filter(k => JSON.stringify(p[k]) !== JSON.stringify(s.policy[k])).map(k => ({ field: k, before: k === 'ip' ? s.policy.ip.map((x: any) => x.ranges).join('; ') : String(s.policy[k]), after: k === 'ip' ? p.ip.map((x: any) => x.ranges).join('; ') : String(p[k]) }))
    if (!diff.length) return sendError('VALIDATION', 'Nothing changed.')
    const res = makerChecker(u!, 'session_policy', 'Login and session policy', 'config', 'session_policy', 'prj_ump', diff, { policy: { ...s.policy, ...p } })
    s.policy_pending = getDB().approvals[0].id; persist(); return res
  }),
  // WEB-M1-15 temporary access to another ULB (M1-06)
  http.get('*/admin/v16/temp-access', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const s = v16uam(); const t = now(); for (const g of s.temp) if (g.state === 'active' && Date.parse(g.to) < t) g.state = 'ended'
    const ids = scopeIds(u); const users = getDB().users.filter(x => ['CR', 'FE', 'DE', 'VW'].includes(x.role) && x.status === 'active' && x.scope.some(sc => ids.has(sc))).map(x => ({ id: x.id, name: x.name, role: x.role, scope: x.scope }))
    const ulbs = getDB().org.filter(n => n.kind === 'ulb' && n.status === 'live' && ids.has(n.id)).map(n => ({ id: n.id, name: n.name }))
    return HttpResponse.json({ data: s.temp, users, ulbs, can_edit: ADMIN.includes(u.role) }) }),
  http.post('*/admin/v16/temp-access', async ({ request }) => {
    const { u, err } = guard(request, ADMIN); if (err) return err
    const b = await body(request); const s = v16uam(); const who = getDB().users.find(x => x.id === b.user_id); if (!who) return sendError('VALIDATION', 'Pick a user.', { field: 'user' })
    if (who.scope.includes(b.ulb)) return sendError('VALIDATION', `${who.name} already works in ${ulbName(b.ulb)}. Pick a ULB outside their scope.`, { field: 'ulb' })
    if (!scopeIds(u!).has(b.ulb)) return sendError('FORBIDDEN', 'You can only grant access to a ULB in your own scope.', { field: 'ulb' })
    const f = Date.parse(b.from), to = Date.parse(b.to); if (!f || !to || to <= f) return sendError('VALIDATION', 'End date must be after the start date.', { field: 'to' })
    if (to - f > 30 * 86400e3) return sendError('VALIDATION', 'Temporary access lasts at most 30 days.', { field: 'to' })
    if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason.', { field: 'reason' })
    const allowed = who.role === 'CR' ? ['View', 'Acknowledge alarms', 'Export'] : ['View']; const rights = (b.rights as string[] || ['View']).filter(r => allowed.includes(r))
    if ((b.rights || []).some((r: string) => !allowed.includes(r))) return sendError('VALIDATION', 'Rights can be narrowed from the role, never widened.', { field: 'rights' })
    const id = 'TUA-' + String(s.temp.length + 4).padStart(4, '0')
    s.temp.unshift({ id, user_id: who.id, user: who.name, role: who.role, ulb: b.ulb, ulb_name: ulbName(b.ulb), rights, from: new Date(f).toISOString(), to: new Date(to).toISOString(), reason: b.reason, state: 'active', by: u!.name })
    getDB().notifications.unshift({ id: 'NTF-' + Date.now(), at: new Date(now()).toISOString(), title: 'Temporary ULB access granted', body: `${who.name} · ${ulbName(b.ulb)} until ${b.to}`, kind: 'system', read: false, scope_id: b.ulb })
    audit(u!, 'temp_access.grant', id, `${who.name} → ${ulbName(b.ulb)} (${rights.join(', ')})`); persist()
    return HttpResponse.json({ id, message: 'Access granted. It ends by itself on the end date.' }, { status: 201 })
  }),
  http.post('*/admin/v16/temp-access/:id/revoke', ({ request, params }) => {
    const { u, err } = guard(request, ADMIN); if (err) return err
    const g = v16uam().temp.find(x => x.id === params.id); if (!g) return sendError('NOT_FOUND', 'Grant not found.'); if (g.state !== 'active') return sendError('CONFLICT', 'This grant is not active.')
    g.state = 'revoked'; audit(u!, 'temp_access.revoke', g.id, g.user); persist(); return HttpResponse.json({ ok: true })
  }),
  // WEB-M1-37 consumer fields (TP-35)
  http.get('*/admin/v16/consumer-fields', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ data: v16uam().fields, can_edit: ['SA', 'PA'].includes(u.role) }) }),
  http.put('*/admin/v16/consumer-fields', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const b = await body(request); const s = v16uam(); const f = b.field
    if (b.op === 'add') { const label = String(f?.label || '').trim(); if (label.length < 2) return sendError('VALIDATION', 'Give the field a name.', { field: 'label' })
      const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); if (s.fields.some(x => x.key === key)) return sendError('CONFLICT', 'A field with this name exists.', { field: 'label' })
      if (f.type === 'List' && !String(f.options || '').includes(',')) return sendError('VALIDATION', 'A list needs at least two options, separated by commas.', { field: 'options' })
      s.fields.push({ key, label, type: f.type || 'Text', mandatory: !!f.mandatory, shown: true, options: f.options }); audit(u!, 'consumer_field.add', key, label) }
    else { const x = s.fields.find(y => y.key === b.key); if (!x) return sendError('NOT_FOUND', 'Field not found.')
      if (x.system) return sendError('VALIDATION', `${x.label} is a system field and always shown and mandatory.`)
      if (b.op === 'move') { const i = s.fields.indexOf(x), j = i + (b.dir === 'up' ? -1 : 1); if (j < 0 || j >= s.fields.length || s.fields[j].system) return sendError('VALIDATION', 'System fields stay first.'); s.fields.splice(i, 1); s.fields.splice(j, 0, x) }
      else { if (b.op === 'mandatory') x.mandatory = !x.mandatory; if (b.op === 'shown') { if (x.mandatory && x.shown) return sendError('VALIDATION', 'A mandatory field cannot be hidden.'); x.shown = !x.shown } }
      audit(u!, 'consumer_field.' + b.op, x.key, x.label) }
    persist(); return HttpResponse.json({ data: s.fields })
  }),
  // WEB-M1-34 consumer master upload (M1-07, AR-10: no KYC documents)
  http.get('*/admin/v16/consumer-upload', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ data: v16uam().uploads.filter(x => scopeIds(u).has(x.ulb)), fields: v16uam().fields.filter(f => f.shown), can_edit: ADMIN.includes(u.role) }) }),
  http.post('*/admin/v16/consumer-upload', async ({ request }) => {
    const { u, err } = guard(request, ADMIN); if (err) return err
    const b = await body(request); const file = String(b.file || ''); if (!/\.(xlsx|csv)$/i.test(file)) return sendError('VALIDATION', 'Upload the template as .xlsx or .csv.', { field: 'file' })
    if (/kyc|aadhaar|pan/i.test(file)) return sendError('VALIDATION', 'Identity documents (KYC) are not stored in the WMS (AR-10). Remove those columns.', { field: 'file' })
    const ulb = b.ulb || u!.scope.find(x => x.startsWith('ulb_')) || 'ulb_jhs'; if (!scopeIds(u!).has(ulb)) return sendError('FORBIDDEN', 'You can only upload for a ULB in your scope.')
    const rows = Number(b.rows) || 12480; const rejected = Math.max(2, Math.round(rows * 0.0022)); const dups = Math.max(1, Math.round(rows * 0.0005))
    const errors = Array.from({ length: Math.min(rejected, 12) }, (_, i) => ({ row: 77 + i * 233, id: i % 3 === 1 ? '—' : `JHS-00${4512 + i * 37}`, error: ['Category not in list (Domestic, Commercial, Institutional, Stand Post, Industrial)', 'Mandatory field missing: mobile number', 'Ward number is not a number'][i % 3] }))
    const id = 'CUP-' + String(v16uam().uploads.length + 1).padStart(4, '0')
    v16uam().uploads.unshift({ id, file, ulb, rows, valid: rows - rejected - dups, rejected, dups, state: 'checked', at: new Date(now()).toISOString(), by: u!.name, errors }); audit(u!, 'consumer_upload.check', id, file); persist()
    return HttpResponse.json({ upload: v16uam().uploads[0] }, { status: 201 })
  }),
  http.post('*/admin/v16/consumer-upload/:id/commit', ({ request, params }) => {
    const { u, err } = guard(request, ADMIN); if (err) return err
    const x = v16uam().uploads.find(y => y.id === params.id); if (!x) return sendError('NOT_FOUND', 'Upload not found.'); if (x.state === 'committed') return sendError('CONFLICT', 'These rows are already committed.')
    x.state = 'committed'; audit(u!, 'consumer_upload.commit', x.id, `${x.valid} rows`); persist(); return HttpResponse.json({ ok: true, message: `${x.valid.toLocaleString('en-IN')} consumers added. ${x.dups} duplicates went to the review queue.` })
  }),
  // WEB-M1-39 Expansion ULB onboarding status (TP-55, M1-19)
  http.get('*/admin/v16/expansion', ({ request }) => { const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const s = v16uam(); const ids = scopeIds(u)
    const rows = getDB().org.filter(n => n.kind === 'ulb' && (n as any).phase === 'expansion' && ids.has(n.id)).map(n => { const g = s.expansion[n.id] || { boundary: '—', consumers: '—', meters: '—', scada: '—', gis: '0 / 7', live: false }
      return { id: n.id, name: n.name, ...g, gates: gates(g) } })
    return HttpResponse.json({ data: rows, planned: rows.length, can_edit: u.role === 'SA' }) }),
  http.post('*/admin/v16/expansion/:id/live', async ({ request, params }) => {
    const { u, err } = guard(request, ['SA']); if (err) return err
    const s = v16uam(); const id = String(params.id); const g = s.expansion[id] || (s.expansion[id] = { boundary: '—', consumers: '—', meters: '—', scada: '—', gis: '0 / 7', live: false })
    const b = await body(request)
    if (b.live) { const open = gates(g).filter(x => !x[1]).map(x => x[0]); if (open.length) return sendError('CONFLICT', `Section 11 gates still open: ${open.join(', ')}.`, { gates: open }) }
    g.live = !!b.live; g.live_from = b.live ? new Date(now()).toISOString() : undefined; audit(u!, 'ulb.data_live', id, b.live ? 'on' : 'off'); persist(); return HttpResponse.json({ ok: true })
  }),
]
