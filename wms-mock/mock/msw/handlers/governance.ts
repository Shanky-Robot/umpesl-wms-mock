// Approvals (maker-checker), audit trail, notifications, team (users) — SRS-M1-005/010/012.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now, ApprovalRequest } from '../../db'
import { sendError, currentUser, paginate, scopeIds, canSeePersonal, maskName, maskMobile } from '../util'
import type { StaffUser } from '../../seed/users'

const visible = (u: StaffUser, scopeId: string) => { const ids = scopeIds(u); return ids.has(scopeId) || u.scope.includes('prj_ump') }

/** Create a maker-checker request; handlers of governed writes return 202 + approval_request id. */
/** Side effects applied when a request is approved, keyed by request kind (registered by module handlers). */
export const ON_APPROVE: Record<string, (a: ApprovalRequest) => void> = {}
/** Side effects when a request is rejected (e.g. release a pending rule). */
export const ON_REJECT: Record<string, (a: ApprovalRequest) => void> = {}
export function makerChecker(u: StaffUser, kind: string, title: string, entity: string, entity_id: string, scope_id: string, diff: ApprovalRequest['diff'], payload?: any) {
  const db = getDB()
  const id = 'APR-2026-' + String(413 + db.approvals.filter(a => a.id.startsWith('APR-2026-')).length).padStart(4, '0')
  const req: ApprovalRequest = { id, kind, title, entity, entity_id, maker_id: u.id, maker_name: u.name, status: 'pending', created_at: new Date(now()).toISOString(), expires_at: new Date(now() + 72 * 3600000).toISOString(), type_label: kind[0].toUpperCase() + kind.slice(1).replace(/_/g, ' '), scope_id, diff, payload }
  db.approvals.unshift(req)
  db.notifications.unshift({ id: 'NTF-' + Date.now(), at: req.created_at, title: 'Approval needed', body: `${title} · by ${u.name}`, kind: 'approval', read: false, link: '/approvals', scope_id })
  audit(u, 'submit_for_approval', entity, `${id} ${title}`); persist()
  return HttpResponse.json({ approval_request: { id, status: 'pending' }, message: 'Saved. Waiting for approval by a second person.' }, { status: 202 })
}

export const governanceHandlers = [
  http.get('*/admin/approval-requests', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const url = new URL(request.url); const st = url.searchParams.get('status')
    const rows = getDB().approvals.filter(a => visible(u, a.scope_id) && (!st || st === 'all' || a.status === st))
    return HttpResponse.json(paginate(rows, url))
  }),
  http.get('*/admin/me/pending-approvals', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const rows = getDB().approvals.filter(a => a.status === 'pending' && visible(u, a.scope_id) && a.maker_id !== u.id && ['SA', 'PA', 'UA'].includes(u.role))
    return HttpResponse.json({ count: rows.length, data: rows })
  }),
  http.post('*/admin/approval-requests/:id/:action', async ({ request, params }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const a = getDB().approvals.find(x => x.id === params.id); if (!a) return sendError('NOT_FOUND', 'Approval request not found.')
    if (!visible(u, a.scope_id)) return sendError('FORBIDDEN', 'This request is outside your scope.')
    if (!['SA', 'PA', 'UA'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot approve changes.')
    if (a.maker_id === u.id) return sendError('FORBIDDEN', 'You cannot approve or reject your own change (maker-checker).', { rule: 'no_self_approval' })
    if (a.status === 'stale') return sendError('CONFLICT', 'This request is stale: the record changed after it was raised. Ask the maker to raise it again.', { reason: 'stale_version' })
    if (a.status !== 'pending') return sendError('CONFLICT', `Already ${a.status}.`)
    const { comment = '' } = (await request.json().catch(() => ({}))) as { comment?: string }
    if (params.action === 'reject' && !comment.trim()) return sendError('VALIDATION', 'A reason is needed to reject.')
    a.status = params.action === 'approve' ? 'approved' : params.action === 'reject' ? 'rejected' : a.status
    a.decided_at = new Date(now()).toISOString(); a.checker_id = u.id; a.comment = comment
    if (a.status === 'approved') ON_APPROVE[a.kind]?.(a)
    if (a.status === 'rejected') ON_REJECT[a.kind]?.(a)
    audit(u, params.action as string, 'approval_request', `${a.id} ${a.title}${comment ? ' · ' + comment : ''}`); persist()
    return HttpResponse.json({ approval_request: a })
  }),
  http.get('*/admin/audit', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json(paginate(getDB().audit, new URL(request.url)))
  }),
  http.get('*/admin/wms/notifications', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const rows = getDB().notifications.filter(n => visible(u, n.scope_id) && !(u.role === 'VW' && /NRW/i.test(n.title)))
    return HttpResponse.json({ data: rows, unread: rows.filter(r => !r.read).length })
  }),
  http.post('*/admin/wms/notifications/:id/read', ({ params }) => {
    const n = getDB().notifications.find(x => x.id === params.id || params.id === 'all'); if (params.id === 'all') getDB().notifications.forEach(x => (x.read = true)); else if (n) n.read = true
    persist(); return HttpResponse.json({ ok: true })
  }),
  http.get('*/admin/wms/team', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ids = scopeIds(u); const clear = canSeePersonal(u)
    const rows = getDB().users.filter(x => x.scope.some(s => ids.has(s)) || u.scope.includes('prj_ump'))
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
