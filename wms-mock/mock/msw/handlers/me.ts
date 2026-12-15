import { http, HttpResponse } from 'msw'
import { getDB } from '../../db'
import { sendError, currentUser, scopeIds, ancestorsOf, supportExpired } from '../util'
import { permissionsFor } from '../../access'

export const meHandlers = [
  http.get('*/admin/users/me', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (supportExpired(u)) return sendError('FORBIDDEN', 'Support access expired.', { reason: 'support_expired' })
    return HttpResponse.json({ user: u })
  }),
  /** cortex-base GET /admin/me/tenant (exists). */
  http.get('*/admin/me/tenant', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const db = getDB(); const role = db.roles.find(r => r.code === u.role)!
    return HttpResponse.json({ kind: 'tenant', platform_admin: u.role === 'SA', tenant: { id: 'prj_ump', code: 'UMP', name: 'UMPESL AMRUT 2.0' },
      role: { code: role.code, name: role.name, levels: role.levels.map(l => ({ level: l, label: l })) },
      scope: u.scope.filter(s => s !== 'prj_ump').map(id => { const n = db.org.find(x => x.id === id)!; return { id: n.id, kind: n.kind, code: n.code, name: n.name } }) })
  }),
  http.get('*/admin/me/permissions', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json(permissionsFor(u.role, !!(u as any).personal_data_grant, !!(u as any).export_grant, !!(u as any).settings_grant))
  }),
  /** SRS-CA-004 GET /admin/wms/scope-tree: the nodes this user may pick in the scope selector. */
  http.get('*/admin/wms/scope-tree', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ids = scopeIds(u); u.scope.forEach(s => ancestorsOf(s).forEach(a => ids.add(a)))
    const nodes = getDB().org.filter(n => ids.has(n.id)).map(n => ({ ...n, selectable: scopeIds(u).has(n.id) }))
    return HttpResponse.json({ nodes })
  }),
]
