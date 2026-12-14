// Approvals (maker-checker), audit trail, notifications, team (users) — SRS-M1-005/010/012.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now, ApprovalRequest } from '../../db'
import { userProject } from '../util'
import { sendError, currentUser, paginate, scopeIds, canSeePersonal, maskName, maskMobile } from '../util'
import type { StaffUser } from '../../seed/users'

const visible = (u: StaffUser, scopeId: string) => { const ids = scopeIds(u); return ids.has(scopeId) }

/** Create a maker-checker request; handlers of governed writes return 202 + approval_request id. */
/** Side effects applied when a request is approved, keyed by request kind (registered by module handlers). */
export const ON_APPROVE: Record<string, (a: ApprovalRequest) => void> = {}
/** Side effects when a request is rejected (e.g. release a pending rule). */
export const ON_REJECT: Record<string, (a: ApprovalRequest) => void> = {}
export function makerChecker(u: StaffUser, kind: string, title: string, entity: string, entity_id: string, scope_id: string, diff: ApprovalRequest['diff'], payload?: any) {
  const db = getDB()
  const id = 'APR-2026-' + String(413 + db.approvals.filter(a => a.id.startsWith('APR-2026-')).length).padStart(4, '0')
  const req: ApprovalRequest = { id, kind, title, entity, entity_id, maker_id: u.id, maker_name: u.name, status: 'pending', created_at: new Date(now()).toISOString(), expires_at: new Date(now() + (db.flags.approval_expiry_h || 72) * 3600000).toISOString(), expiry_set_by: `default ${db.flags.approval_expiry_h || 72} h`, type_label: kind[0].toUpperCase() + kind.slice(1).replace(/_/g, ' '), scope_id, diff, payload }
  db.approvals.unshift(req)
  db.notifications.unshift({ id: 'NTF-' + Date.now(), at: req.created_at, title: 'Approval needed', body: `${title} · by ${u.name}`, kind: 'approval', read: false, link: '/approvals', scope_id })
  audit(u, 'submit_for_approval', entity, `${id} ${title}`); persist()
  return HttpResponse.json({ approval_request: { id, status: 'pending', entity_id }, message: 'Saved. Waiting for approval by a second person.' }, { status: 202 })
}

/** Pending requests past their expiry become "expired" (checked whenever requests are read or acted on). */
export function expireDue() { const t = now(); let n = 0; for (const a of getDB().approvals) if (a.status === 'pending' && a.expires_at && Date.parse(a.expires_at) <= t) { a.status = 'expired'; n++ } if (n) persist() }
const ADMIN = ['SA', 'PA']

export const governanceHandlers = [
  http.get('*/admin/approval-settings', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ expiry_hours: getDB().flags.approval_expiry_h || 72, can_edit: ADMIN.includes(u.role) })
  }),
  http.put('*/admin/approval-settings', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!ADMIN.includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Project Admin set the approval expiry.')
    const { expiry_hours } = (await request.json().catch(() => ({}))) as { expiry_hours?: number }; const h = Number(expiry_hours)
    if (!Number.isInteger(h) || h < 1 || h > 720) return sendError('VALIDATION', 'Default expiry must be a whole number of hours from 1 to 720 (30 days).', { field: 'expiry_hours' })
    const db = getDB(); const old = db.flags.approval_expiry_h || 72; db.flags.approval_expiry_h = h; audit(u, 'approval_expiry_default', 'setting', `${old} h → ${h} h`); persist()
    return HttpResponse.json({ expiry_hours: h })
  }),
  /** Custom expiry for one pending request: a duration from now, or a date and time. Maker, Super Admin or Project Admin. */
  http.put('*/admin/approval-requests/:id/expiry', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    expireDue(); const a = getDB().approvals.find(x => x.id === params.id); if (!a) return sendError('NOT_FOUND', 'Approval request not found.')
    if (!visible(u, a.scope_id)) return sendError('FORBIDDEN', 'This request is outside your scope.')
    if (a.maker_id !== u.id && !ADMIN.includes(u.role)) return sendError('FORBIDDEN', 'Only the maker, Super Admin or Project Admin can change the expiry.')
    if (a.status !== 'pending') return sendError('CONFLICT', `This request is ${a.status}; its expiry cannot change.`)
    const b = (await request.json().catch(() => ({}))) as { hours?: number; until?: string }
    const at = b.until ? Date.parse(b.until) : now() + Number(b.hours) * 3600e3
    if (!isFinite(at)) return sendError('VALIDATION', 'Give a duration in hours or a date and time.')
    if (at <= now() + 5 * 60e3) return sendError('VALIDATION', 'The expiry must be in the future.')
    if (at > now() + 30 * 86400e3) return sendError('VALIDATION', 'The expiry can be at most 30 days ahead.')
    const before = a.expires_at; a.expires_at = new Date(at).toISOString(); a.expiry_set_by = `${u.name} (${b.until ? 'custom date' : `custom ${b.hours} h`})`
    audit(u, 'approval_expiry_changed', 'approval_request', `${a.id} ${before} → ${a.expires_at}`); persist()
    return HttpResponse.json({ approval_request: a })
  }),
  http.get('*/admin/approval-requests', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    expireDue(); const url = new URL(request.url); const st = url.searchParams.get('status')
    const rows = getDB().approvals.filter(a => visible(u, a.scope_id) && (!st || st === 'all' || a.status === st))
    return HttpResponse.json(paginate(rows, url))
  }),
  http.get('*/admin/me/pending-approvals', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    expireDue(); const rows = getDB().approvals.filter(a => a.status === 'pending' && visible(u, a.scope_id) && a.maker_id !== u.id && ['SA', 'PA', 'UA'].includes(u.role))
    return HttpResponse.json({ count: rows.length, data: rows })
  }),
  http.post('*/admin/approval-requests/:id/:action', async ({ request, params }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const a = getDB().approvals.find(x => x.id === params.id); if (!a) return sendError('NOT_FOUND', 'Approval request not found.')
    if (!visible(u, a.scope_id)) return sendError('FORBIDDEN', 'This request is outside your scope.')
    if (!['SA', 'PA', 'UA'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot approve changes.')
    if (a.maker_id === u.id) return sendError('FORBIDDEN', 'You cannot approve or reject your own change (maker-checker).', { rule: 'no_self_approval' })
    expireDue(); if (a.status === 'expired') return sendError('CONFLICT', `This request expired on ${new Date(a.expires_at!).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\//g, '-')} IST without a decision. Ask the maker to raise it again.`, { reason: 'expired' })
    if (a.status === 'stale') return sendError('CONFLICT', 'This request is stale: the record changed after it was raised. Ask the maker to raise it again.', { reason: 'stale_version' })
    if (a.status !== 'pending') return sendError('CONFLICT', `Already ${a.status}.`)
    const { comment = '' } = (await request.json().catch(() => ({}))) as { comment?: string }
    if (params.action === 'reject' && !comment.trim()) return sendError('VALIDATION', 'A reason is needed to reject.')
    a.status = params.action === 'approve' ? 'approved' : params.action === 'reject' ? 'rejected' : a.status
    a.decided_at = new Date(now()).toISOString(); a.checker_id = u.id; a.comment = comment
    if (a.status === 'approved') ON_APPROVE[a.kind]?.(a)
    if (a.status === 'rejected') ON_REJECT[a.kind]?.(a)
    // v1.6 §12.4: the decision row carries the change's before and after values, the maker and the checker.
    audit(u, params.action as string, 'approval_request', `${a.id} ${a.title}${comment ? ' · ' + comment : ''}`, { diff: (a.diff || []).map((d: any) => ({ field: d.field, before: d.before ?? null, after: d.after ?? null })), maker: a.maker_name, checker: u.name, record: a.entity_id, reason: comment || undefined }); persist()
    return HttpResponse.json({ approval_request: a })
  }),
  http.get('*/admin/audit', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    // M1-10 / SEC-12: search within the user's own project only (TP-32); export is Excel/CSV, retention 5 years.
    const url = new URL(request.url); const q = url.searchParams; const pid = userProject(u)
    const t = (q.get('q') || '').toLowerCase(), actor = q.get('actor') || '', entity = q.get('entity') || '', from = q.get('from'), to = q.get('to')
    const rows = getDB().audit.filter(a => (a.project_id || 'prj_ump') === pid)
      .filter(a => !t || (a.action + ' ' + a.detail + ' ' + a.actor + ' ' + a.request_id).toLowerCase().includes(t))
      .filter(a => !actor || a.actor === actor).filter(a => !entity || a.entity === entity)
      .filter(a => (!from || a.at.slice(0, 10) >= from) && (!to || a.at.slice(0, 10) <= to))
      .sort((a, b) => b.at.localeCompare(a.at))
    const all = getDB().audit.filter(a => (a.project_id || 'prj_ump') === pid)
    return HttpResponse.json({ ...paginate(rows, url), actors: [...new Set(all.map(a => a.actor))].sort(), entities: [...new Set(all.map(a => a.entity))].sort(), retention_years: 5 })
  }),
  http.get('*/admin/wms/notifications', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const rows = getDB().notifications.filter(n => visible(u, n.scope_id) && (!(n as any).for_role || (n as any).for_role === u.role) && !(u.role === 'VW' && /NRW/i.test(n.title)))
    return HttpResponse.json({ data: rows, unread: rows.filter(r => !r.read).length })
  }),
  http.post('*/admin/wms/notifications/:id/read', ({ params }) => {
    const n = getDB().notifications.find(x => x.id === params.id || params.id === 'all'); if (params.id === 'all') getDB().notifications.forEach(x => (x.read = true)); else if (n) n.read = true
    persist(); return HttpResponse.json({ ok: true })
  }),
  http.get('*/admin/wms/team', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ids = scopeIds(u); const clear = canSeePersonal(u)
    const rows = getDB().users.filter(x => x.scope.some(s => ids.has(s)))
      .map(x => clear ? x : { ...x, name: maskName(x.name), mobile: maskMobile(x.mobile), email: x.email.replace(/^(.).*(@.*)$/, '$1•••$2') })
    return HttpResponse.json(paginate(rows, new URL(request.url)))
  }),
  /** Generic governed write used by settings screens (alarm rules, thresholds, tariffs, roles…). */
  http.post('*/admin/wms/governed/:entity/:id', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const body = (await request.json().catch(() => ({}))) as { title?: string; scope_id?: string; diff?: ApprovalRequest['diff'] }
    return makerChecker(u, String(params.entity), body.title || `${params.entity} ${params.id} change`, String(params.entity), String(params.id), body.scope_id || u.scope[0], body.diff || [])
  }),
]
