// Super Admin access after go-live (M1-16, AR-12, WF-27, AC-26), time-bound PA grants, level labels (M1-18),
// ULB data-live flags (M1-19) and logos per level (CA-15).
import { http, HttpResponse, passthrough } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, userProject } from '../util'
import { projects, projectById, projectOfNode, saReadOnly, saGrantActive, levelsOf, type Level } from '../../projects'
import { logos } from '../../logos'
import type { StaffUser } from '../../seed/users'

/** Set by the guard when a Super Admin write goes through on a live project; the UI shows "Project Admin notified". */
export const saNotice = { pending: false, grant: '' }
const iso = () => new Date(now()).toISOString()
/** Writes Super Admin may still do on a read-only project: ask for a grant, read notifications, demo controls, switch project. */
const ALWAYS = [/\/logos\/platform$/, /\/dashboard\/query$/, /export/i, /\/reports\/[^/]+\/run$/, /\/notifications\//, /\/grant-request$/, /\/__mock\//, /\/auth\//, /\/admin\/me\//]
function notify(scope_id: string, title: string, body: string, link: string, for_role?: string) {
  getDB().notifications.unshift({ id: 'NTF-' + Date.now() + Math.random().toString(36).slice(2, 5), at: iso(), title, body, kind: 'sa_change', read: false, link, scope_id, ...(for_role ? { for_role } : {}) } as any)
}
const ULB_FLAGS = (): Record<string, boolean> => { const f = getDB().flags as any; if (!f.data_live) { f.data_live = { ulb_jhs: true, ulb_lkp: true, ulb_brl: true, ulb_fkb: false, ulb_etw: false, ...Object.fromEntries(getDB().org.filter(n => n.parent_id === 'prj_pur').map(n => [n.id, true])) } } return f.data_live }
export const dataLive = (ulb: string) => !!ULB_FLAGS()[ulb]

export const platformHandlers = [
  // Guard: runs before every other handler (registered first). Falls through for allowed requests.
  http.all('*/admin/*', ({ request }) => {
    if (request.method === 'GET') return undefined
    const path = new URL(request.url).pathname
    if (ALWAYS.some(r => r.test(path))) return undefined
    const u = currentUser(request); if (!u || u.role !== 'SA') return undefined
    // Target project: named in the path (tenants/:id, a node id) or else the SA's active project.
    const m = path.match(/\/tenants\/(prj_[a-z0-9]+)/) || path.match(/\b((?:ulb|dma|sub|cir)_[a-z0-9_]+)/)
    const p = projectById(m ? (m[1].startsWith('prj_') ? m[1] : projectOfNode(m[1]) || userProject(u)) : userProject(u)); if (!p || p.status !== 'live') return undefined
    if (saReadOnly(p, now())) {
      audit(u, 'refused_write', 'project_access', `${p.code} ${request.method} ${path} · no grant`); persist()
      return sendError('FORBIDDEN', `${p.name} is client-owned and live: Super Admin is read-only. Ask the Project Admin for a time-bound grant (M1-16, AR-12).`, { reason: 'sa_read_only', project: p.id })
    }
    const g = p.ownership === 'client' && p.sa_grant ? p.sa_grant : null
    notify(p.id, g ? `Super Admin change under grant ${(g as any).id}` : 'Super Admin changed your project', `${u.name}: ${request.method} ${path.replace('/admin/', '')}`, '/settings/project-access', 'PA')
    audit(u, 'sa_change', 'project', `${p.code} ${request.method} ${path}${g ? ' · grant ' + (g as any).id : ''} · PA notified`); persist()
    saNotice.pending = true; saNotice.grant = g ? (g as any).id : ''
    return undefined
  }),
  http.get('*/admin/tenancy/tenants/:id/access', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const p = projectById(String(params.id)); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    if (u.role !== 'SA' && !(u.role === 'PA' && userProject(u) === p.id) && userProject(u) !== p.id) return sendError('FORBIDDEN', 'You are not assigned to this Project.')
    const hist = getDB().audit.filter(a => a.project_id === p.id && ['project_access', 'support_grant', 'project'].includes(a.entity)).slice(0, 30)
    return HttpResponse.json({ project: { id: p.id, name: p.name, code: p.code, status: p.status, ownership: p.ownership, went_live: p.went_live }, grant: p.sa_grant && saGrantActive(p, now()) ? p.sa_grant : null,
      expired_grant: p.sa_grant && !saGrantActive(p, now()) ? p.sa_grant : null, request: p.grant_request || null, sa_read_only: saReadOnly(p, now()), can_grant: u.role === 'PA' && userProject(u) === p.id, history: hist })
  }),
  http.post('*/admin/tenancy/tenants/:id/grant', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const p = projectById(String(params.id)); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    if (!(u.role === 'PA' && userProject(u) === p.id)) return sendError('FORBIDDEN', 'Only the Project Admin of this project grants Super Admin access.')
    if (p.ownership !== 'client') return sendError('CONFLICT', 'This project is UMPESL-run: Super Admin already has write access, with notification to you.')
    const b = (await request.json().catch(() => ({}))) as { hours?: number; until?: string; reason?: string }
    if (!b.reason?.trim()) return sendError('VALIDATION', 'Enter the reason for the grant.', { field: 'reason' })
    const until = b.until ? new Date(b.until).toISOString() : new Date(now() + (b.hours || 24) * 3600e3).toISOString()
    if (Date.parse(until) <= now()) return sendError('VALIDATION', 'The end time must be in the future.', { field: 'until' })
    const id = 'G-' + String(13 + projects().reduce((n, x) => n + (x.sa_grant ? 1 : 0), 0)).padStart(4, '0')
    p.sa_grant = { id, until, by: u.name, reason: b.reason.trim(), at: iso() } as any; p.grant_request = null
    notify(p.id, `Write access granted until ${until.slice(0, 16).replace('T', ' ')} UTC`, `${u.name} granted Super Admin access (${id}): ${b.reason}`, '/settings/project-access', 'SA')
    audit(u, 'grant_sa_access', 'project_access', `${p.code} ${id} until ${until} · ${b.reason}`); persist()
    return HttpResponse.json({ grant: p.sa_grant })
  }),
  http.post('*/admin/tenancy/tenants/:id/grant/revoke', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const p = projectById(String(params.id)); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    if (!(u.role === 'PA' && userProject(u) === p.id)) return sendError('FORBIDDEN', 'Only the Project Admin of this project revokes the grant.')
    if (!p.sa_grant) return sendError('CONFLICT', 'There is no active grant.')
    audit(u, 'revoke_sa_access', 'project_access', `${p.code} ${(p.sa_grant as any).id}`); p.sa_grant = null
    notify(p.id, 'Write access revoked', `${u.name} revoked Super Admin access`, '/settings/project-access', 'SA'); persist()
    return HttpResponse.json({ ok: true })
  }),
  http.post('*/admin/tenancy/tenants/:id/grant-request', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const p = projectById(String(params.id)); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    if (u.role !== 'SA') return sendError('FORBIDDEN', 'Only Super Admin asks for access.')
    const b = (await request.json().catch(() => ({}))) as { reason?: string }
    if (!b.reason?.trim()) return sendError('VALIDATION', 'Enter why you need write access.', { field: 'reason' })
    p.grant_request = { at: iso(), by: u.name, reason: b.reason.trim() }
    notify(p.id, 'Super Admin asks for write access', `${u.name}: ${b.reason}`, '/settings/project-access', 'PA')
    audit(u, 'request_sa_access', 'project_access', `${p.code} · ${b.reason}`); persist()
    return HttpResponse.json({ request: p.grant_request })
  }),
  // M1-18 level labels (front-end setting; data model keeps fixed level names).
  http.get('*/admin/tenancy/tenants/:id/levels', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const pid = String(params.id); if (u.role !== 'SA' && userProject(u) !== pid) return sendError('FORBIDDEN', 'You are not assigned to this Project.')
    return HttpResponse.json({ levels: levelsOf(pid), can_edit: u.role === 'SA' || u.role === 'PA', counts: counts(pid) })
  }),
  http.put('*/admin/tenancy/tenants/:id/levels', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const p = projectById(String(params.id)); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    if (!(u.role === 'SA' || (u.role === 'PA' && userProject(u) === p.id))) return sendError('FORBIDDEN', 'Super Admin and the Project Admin set level labels.')
    const { levels } = (await request.json()) as { levels: Level[] }
    for (const l of levels) { if (!l.en.trim() || !l.en_pl.trim()) return sendError('VALIDATION', 'Every level needs an English singular and plural label.', { field: l.key }) }
    const c = counts(p.id); const off = levels.find(l => !l.on && l.key !== 'ulb' && (c as any)[l.key] > 0)
    if (off) return sendError('CONFLICT', `${off.en} is in use (${(c as any)[off.key]} records). Move or remove them before hiding the level.`, { field: off.key })
    const before = levelsOf(p.id).map(l => l.on ? l.en : '—').join(' / ')
    p.levels = levels.map(l => ({ ...l, on: l.key === 'ulb' ? true : l.on }))
    audit(u, 'level_labels', 'project', `${p.code} ${before} → ${p.levels.map(l => l.on ? l.en : '—').join(' / ')}`); persist()
    return HttpResponse.json({ levels: levelsOf(p.id) })
  }),
  // M1-19 data-live flag per local body + go-live checklist (14.6).
  http.get('*/admin/tenancy/tenants/:id/local-bodies', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const pid = String(params.id); if (u.role !== 'SA' && userProject(u) !== pid) return sendError('FORBIDDEN', 'You are not assigned to this Project.')
    const org = getDB().org; const inP = (id: string): boolean => { const n = org.find(x => x.id === id); return !!n && (n.parent_id === pid || (!!n.parent_id && inP(n.parent_id))) }
    const rows = org.filter(n => n.kind === 'ulb' && inP(n.id)).map(n => { const live = dataLive(n.id); const pilot = n.phase === 'pilot'
      const checks = [['Section 11 data gate (GIS, model, consumer master, meter sheet)', pilot], ['SCADA sites and tags mapped, test push received', pilot], ['Meter vendor feed received for 3 days', pilot && n.id !== 'ulb_etw'], ['Users and roles invited', true], ['Acceptance test signed (14.6)', live]] as [string, boolean][]
      return { id: n.id, code: n.code, name: n.name, parent: org.find(x => x.id === n.parent_id)?.name, phase: n.phase, data_live: live, checks: checks.map(([label, ok]) => ({ label, ok })), ready: checks.slice(0, 4).every(c => c[1]) } })
    return HttpResponse.json({ data: rows, can_edit: u.role === 'SA' || (u.role === 'PA' && userProject(u) === pid) })
  }),
  http.put('*/admin/tenancy/local-bodies/:ulb/data-live', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA'].includes(u.role)) return sendError('FORBIDDEN', 'Super Admin and Project Admin switch the data-live flag.')
    const { on } = (await request.json()) as { on: boolean }; ULB_FLAGS()[String(params.ulb)] = on
    audit(u, on ? 'data_live_on' : 'data_live_off', 'local_body', String(params.ulb)); persist()
    return HttpResponse.json({ data_live: on })
  }),
  // CA-15 logos.
  http.put('*/admin/wms/logos/:node', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const node = String(params.node)
    if (node === 'platform' ? u.role !== 'SA' : !['SA', 'PA'].includes(u.role)) return sendError('FORBIDDEN', node === 'platform' ? 'Only Super Admin changes the platform logo.' : 'Super Admin and Project Admin set logos.')
    const b = (await request.json()) as { src?: string; name?: string; inherit?: boolean; size?: number }
    const l = logos()
    if (b.inherit) { if (node === 'platform') return sendError('VALIDATION', 'The platform logo has no level above.'); delete l[node] }
    else {
      if (!b.src || !/^data:image\/(png|svg\+xml);/.test(b.src)) return sendError('VALIDATION', 'Upload a PNG or SVG file.', { field: 'file' })
      if ((b.size || 0) > 1024 * 1024) return sendError('VALIDATION', 'The logo must be 1 MB or smaller.', { field: 'file' })
      l[node] = { logo: { kind: 'image', src: b.src, name: b.name || 'logo' }, at: iso(), by: `${u.name} (${u.role})` }
    }
    audit(u, b.inherit ? 'logo_inherit' : 'logo_set', 'logo', `${node}${b.name ? ' · ' + b.name : ''}`); persist()
    return HttpResponse.json({ ok: true })
  }),
]
function counts(pid: string) {
  const org = getDB().org; const inP = (id: string | null): boolean => { if (!id) return false; const n = org.find(x => x.id === id); return !!n && (n.id === pid || inP(n.parent_id)) }
  const c = { circle: 0, ulb: 0, dma: 0, sub: 0 }
  for (const n of org) if (n.kind !== 'project' && inP(n.id)) (c as any)[n.kind === 'sub_dma' ? 'sub' : n.kind]++
  return c
}
export type { StaffUser }
export { passthrough }
