// Audit trail API (BA prompt v1.3 §6; M1-10, SEC-12). Replaces the v1.2 GET /admin/audit in governance.ts.
// Access per SRS: Viewer none (403); ULB Admin sees own ULB only; others see their project. Personal data in the
// trail is masked for roles without the personal-data grant. Every export, share and unmask is itself logged.
import { http, HttpResponse } from 'msw'
import { getDB, persist, audit, type AuditEntry } from '../../db'
import { sendError, currentUser, paginate, userProject, canSeePersonal, homeUlb } from '../util'
import { maskText, maskDiff, verifyChain, type FieldDiff } from '../../audit-trail'

type Row = AuditEntry & { diff?: FieldDiff[]; status?: number; ulb_id?: string; record?: string; scope_path?: string }
const NO_ACCESS = new Set(['VW', 'FE', 'CO'])

function visibleRows(u: NonNullable<ReturnType<typeof currentUser>>) {
  const pid = userProject(u)
  let rows = getDB().audit.filter(a => (a.project_id || 'prj_ump') === pid) as Row[]
  if (u.role === 'UA') { const ulb = homeUlb(u); rows = rows.filter(a => !a.ulb_id || a.ulb_id === ulb) } // SRS: UA own ULB (platform rows with no ULB stay visible)
  return rows
}
function present(a: Row, clear: boolean): Row {
  if (clear) return a
  return { ...a, detail: maskText(a.detail), diff: maskDiff(a.diff), body: undefined } as Row
}

export const auditHandlers = [
  http.get('*/admin/audit', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (NO_ACCESS.has(u.role)) return sendError('FORBIDDEN', 'Your role cannot open the audit trail.')
    const url = new URL(request.url); const q = url.searchParams
    const t = (q.get('q') || '').toLowerCase(), actor = q.get('actor') || '', role = q.get('role') || '', entity = q.get('entity') || '', from = q.get('from'), to = q.get('to')
    const types = (q.get('types') || '').split(',').filter(Boolean), record = q.get('record') || '', ok = q.get('ok') === '1', status = q.get('status') || '', ulb = q.get('ulb') || ''
    const all = visibleRows(u)
    const rows = all
      .filter(a => !t || (a.action + ' ' + a.detail + ' ' + a.actor + ' ' + a.request_id + ' ' + (a.scope_path || '')).toLowerCase().includes(t))
      .filter(a => !actor || a.actor === actor).filter(a => !role || a.role === role).filter(a => !entity || a.entity === entity)
      .filter(a => !types.length || types.includes(a.entity)).filter(a => !record || a.record === record || a.detail.includes(record))
      .filter(a => !ok || (a.status ?? 200) < 400).filter(a => !status || (status === 'refused' ? (a.status ?? 200) >= 400 : (a.status ?? 200) < 400))
      .filter(a => !ulb || a.ulb_id === ulb)
      .filter(a => (!from || a.at.slice(0, 10) >= from) && (!to || a.at.slice(0, 10) <= to))
      .sort((a, b) => b.at.localeCompare(a.at))
    const clear = canSeePersonal(u)
    const page = paginate(rows, url)
    return HttpResponse.json({ ...page, data: page.data.map((a: Row) => present(a, clear)), masked: !clear,
      actors: [...new Set(all.map(a => a.actor))].sort(), roles: [...new Set(all.map(a => a.role))].sort(), entities: [...new Set(all.map(a => a.entity))].sort(),
      ulbs: [...new Set(all.map(a => a.ulb_id).filter(Boolean))].sort(), own_ulb_only: u.role === 'UA' ? homeUlb(u) : null, retention_years: 5 })
  }),
  /** Recompute the hash chain over the whole stored trail (not only the rows the user can see). */
  http.get('*/admin/audit/verify', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (NO_ACCESS.has(u.role)) return sendError('FORBIDDEN', 'Your role cannot open the audit trail.')
    const list = getDB().audit; const r = verifyChain(list)
    return HttpResponse.json({ ...r, head: (list[0] as any)?.hash || null, oldest: list.reduce((m, a) => (a.at < m ? a.at : m), list[0]?.at || '') || null })
  }),
  /** Client-side events that change no data but must be on the trail: exports, shares, unmasking, print. */
  http.post('*/admin/wms/audit/event', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const b = await request.json().catch(() => ({})) as { action?: string; entity?: string; detail?: string; record?: string }
    const action = String(b.action || 'export').slice(0, 60); const entity = String(b.entity || 'export').slice(0, 40)
    audit(u, action, entity, maskText(String(b.detail || '—').slice(0, 200)), { record: b.record, status: 200 }); persist()
    return HttpResponse.json({ ok: true })
  }),
]
