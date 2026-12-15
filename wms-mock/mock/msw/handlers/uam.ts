// UAM: invitations, user actions, consumers (masked), audit — SRS-M1-005/007/008/010.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, paginate, scopeIds, canSeePersonal, maskName, maskMobile, maskAddress, inScope } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { consumers } from '../../seed/consumers'
import { meters } from '../../seed/ami'
import type { RoleCode, StaffUser } from '../../seed/users'

// v1.5 (Figma S-08 "Pending second approval"): a ULB Admin's invite waits as Pending approval; approved → Invited, rejected → removed.
ON_APPROVE.user_creation = a => { const x = getDB().users.find(u => u.id === a.entity_id); if (x && x.status === 'pending') { x.status = 'invited'; persist() } }
ON_APPROVE.user_creation_bulk = a => { const ids = a.entity_id.split(','); getDB().users.forEach(x => { if (ids.includes(x.id) && x.status === 'pending') x.status = 'invited' }); persist() }
ON_REJECT.user_creation_bulk = a => { const ids = a.entity_id.split(','); const db = getDB(); db.users = db.users.filter(x => !(ids.includes(x.id) && x.status === 'pending')); persist() }
ON_REJECT.user_creation = a => { const db = getDB(); const i = db.users.findIndex(u => u.id === a.entity_id && u.status === 'pending'); if (i >= 0) { db.users.splice(i, 1); persist() } }

// v1.5: one rule set for single and bulk invites (Figma "Rules the invite form enforces", E-US-01…05, E-RA-03).
type InviteBody = { email: string; name: string; mobile: string; role: RoleCode; scope: string[]; valid_days: number }
function inviteProblem(u: StaffUser, b: InviteBody): { code: 'VALIDATION' | 'CONFLICT' | 'FORBIDDEN'; message: string; field: string; ecode: string } | null {
  const db = getDB()
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(b.email || '')) return { code: 'VALIDATION', message: 'Enter a valid email.', field: 'email', ecode: 'E-US-01' }
  if (!/^\d{10}$/.test((b.mobile || '').replace(/\D/g, '').slice(-10)) || (b.mobile || '').replace(/\D/g, '').length < 10) return { code: 'VALIDATION', message: 'Mobile number must have 10 digits.', field: 'mobile', ecode: 'E-US-03' }
  if (db.users.some(x => x.email.toLowerCase() === b.email.toLowerCase())) return { code: 'CONFLICT', message: 'A user with this email already exists.', field: 'email', ecode: 'E-US-02' }
  if (db.users.some(x => x.mobile === b.mobile.replace(/\D/g, '').slice(-10))) return { code: 'CONFLICT', message: 'This mobile number is already used on the platform.', field: 'mobile', ecode: 'E-US-04' }
  if (b.role === 'PA' && u.role !== 'SA') return { code: 'FORBIDDEN', message: 'Only the Platform Admin (Super Admin) adds Project Admins.', field: 'role', ecode: 'E-US-05' }
  if ((b.role as string) === 'SA') return { code: 'FORBIDDEN', message: 'Platform Admins are not invited from a Project.', field: 'role', ecode: 'E-US-05' }
  if (!ROLE_CODES.includes(b.role)) return { code: 'VALIDATION', message: 'Role is not one of the roles in the template.', field: 'role', ecode: 'E-US-05' }
  if (u.role === 'UA' && !['CR', 'FE', 'VW'].includes(b.role)) return { code: 'FORBIDDEN', message: 'ULB Admin can choose only CR, FE, VW.', field: 'role', ecode: 'E-US-05' }
  if (!b.scope?.length || !b.scope.every(s => inScope(u, s))) return { code: 'VALIDATION', message: 'Pick a scope inside your own scope.', field: 'scope', ecode: 'E-RA-03' }
  return null
}
const ROLE_CODES: RoleCode[] = ['PA', 'UA', 'CR', 'DE', 'MG', 'VW', 'FE']

export const uamHandlers = [
  // v1.5 Bulk invite (Figma 03): check every row, then invite the ready rows in one go. Rejected rows never get an invitation.
  http.post('*/admin/invitations/bulk', async ({ request }) => {
    await delay(500)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA', 'UA'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot invite users.')
    const b = (await request.json()) as { rows: (InviteBody & { row: number })[]; valid_days: number; dry_run?: boolean }
    const db = getDB(); const seenE = new Set<string>(); const seenM = new Set<string>()
    const results = b.rows.map(r => {
      let p = inviteProblem(u, r)
      const m = (r.mobile || '').replace(/\D/g, '').slice(-10)
      if (!p && seenE.has(r.email.toLowerCase())) p = { code: 'CONFLICT', message: 'This email is on an earlier row of the file.', field: 'email', ecode: 'E-US-02' }
      if (!p && seenM.has(m)) p = { code: 'CONFLICT', message: 'This mobile number is on an earlier row of the file.', field: 'mobile', ecode: 'E-US-04' }
      seenE.add((r.email || '').toLowerCase()); seenM.add(m)
      return { row: r.row, ok: !p, problem: p ? { message: p.message, field: p.field, code: p.ecode } : null }
    })
    if (b.dry_run) return HttpResponse.json({ results })
    const ready = b.rows.filter((_, i) => results[i].ok); const ids: string[] = []
    for (const r of ready) {
      const id = 'usr_' + Date.now().toString(36) + ids.length
      const label = r.scope.map(s => db.org.find(n => n.id === s)?.name || s).join(', ')
      db.users.unshift({ id, email: r.email, name: r.name, mobile: r.mobile.replace(/\D/g, '').slice(-10), role: r.role, scope: r.scope, scope_label: label, status: u.role === 'UA' ? 'pending' : 'invited', two_factor: !['FE', 'VW'].includes(r.role) })
      ids.push(id)
    }
    audit(u, 'bulk_invite', 'user', `${ready.length} invited, ${results.length - ready.length} rejected · valid ${b.valid_days} days`); persist()
    if (u.role === 'UA' && ids.length) { const res = makerChecker(u, 'user_creation_bulk', `Bulk invite · ${ids.length} people`, 'user', ids.join(','), ready[0].scope[0], [{ field: 'people', before: '—', after: String(ids.length) }]); return res }
    return HttpResponse.json({ results, user_ids: ids, message: `${ids.length} invitations sent.` }, { status: 201 })
  }),
  http.post('*/admin/invitations', async ({ request }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const b = (await request.json()) as { email: string; name: string; mobile: string; role: RoleCode; scope: string[]; valid_days: number }
    if (!['SA', 'PA', 'UA'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot invite users.')
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(b.email || '')) return sendError('VALIDATION', 'Enter a valid email.', { field: 'email' })
    if (!/^\d{10}$/.test((b.mobile || '').replace(/\D/g, '').slice(-10))) return sendError('VALIDATION', 'Mobile number must have 10 digits.', { field: 'mobile' })
    const bad = inviteProblem(u, b); if (bad) return sendError(bad.code, bad.message, { field: bad.field })
    const db = getDB()
    const id = 'usr_' + Date.now().toString(36)
    const label = b.scope.map(s => db.org.find(n => n.id === s)?.name || s).join(', ')
    db.users.unshift({ id, email: b.email, name: b.name, mobile: b.mobile.replace(/\D/g, '').slice(-10), role: b.role, scope: b.scope, scope_label: label, status: u.role === 'UA' ? 'pending' : 'invited', two_factor: !['FE', 'VW'].includes(b.role) })
    audit(u, 'invite', 'user', `${b.email} as ${b.role} (${label}) · valid ${b.valid_days} days`); persist()
    if (u.role === 'UA') return makerChecker(u, 'user_creation', `Invite ${b.email}`, 'user', id, b.scope[0], [{ field: 'role', before: '—', after: b.role }, { field: 'scope', before: '—', after: label }])
    return HttpResponse.json({ user_id: id, message: `Invitation sent to ${b.email}. The link is single-use and valid for ${b.valid_days} days.` }, { status: 201 })
  }),
  http.post('*/admin/wms/team/:id/:action', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA', 'UA'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot change users.')
    const db = getDB(); const t = db.users.find(x => x.id === params.id); if (!t) return sendError('NOT_FOUND', 'User not found.')
    if (!t.scope.some(s => scopeIds(u).has(s)) ) return sendError('FORBIDDEN', 'This user is outside your scope.')
    if (t.id === u.id) return sendError('FORBIDDEN', 'You cannot change your own account here.')
    if (u.role !== 'SA' && ['SA', 'PA'].includes(t.role)) return sendError('FORBIDDEN', 'Only the Platform Admin (Super Admin) changes or removes Project Admins.')
    const a = String(params.action)
    // OP-52 (Shanky 12-12-2026): a field engineer or other role sees full consumer details only when granted.
    if (a === 'personal-data') { const on = !!((await request.clone().json().catch(() => ({}))) as any).on; if (['SA', 'PA', 'UA'].includes(t.role)) return sendError('CONFLICT', 'This role always sees full consumer details.')
      ;(t as any).personal_data_grant = on; audit(u, on ? 'grant_personal_data' : 'revoke_personal_data', 'user', `${t.name} (${t.role}) · full names, mobiles and addresses ${on ? 'granted' : 'removed'}`); persist()
      return HttpResponse.json({ user: t }) }
    // AR-04: export by default for SA, PA, UA; the Super Admin grants it to other roles (audited).
    if (a === 'export') { const on = !!((await request.clone().json().catch(() => ({}))) as any).on; if (u.role !== 'SA') return sendError('FORBIDDEN', 'Only the Super Admin grants export (AR-04).')
      if (['SA', 'PA', 'UA'].includes(t.role)) return sendError('CONFLICT', 'This role can always export.')
      ;(t as any).export_grant = on; audit(u, on ? 'grant_export' : 'revoke_export', 'user', `${t.name} (${t.role}) · export ${on ? 'granted' : 'removed'}`); persist()
      return HttpResponse.json({ user: t }) }
    // D-120 (Shanky 15-12-2026): SA or PA gives another user the right to change thresholds, instrument ranges and alarm rules (audited).
    if (a === 'settings') { const on = !!((await request.clone().json().catch(() => ({}))) as any).on; if (!['SA', 'PA'].includes(u.role)) return sendError('FORBIDDEN', 'Only the Super Admin or Project Admin gives settings access.')
      if (['SA', 'PA', 'UA'].includes(t.role)) return sendError('CONFLICT', 'This role always changes these settings.')
      ;(t as any).settings_grant = on; audit(u, on ? 'grant_settings' : 'revoke_settings', 'user', `${t.name} (${t.role}) · thresholds, ranges and alarm rules ${on ? 'granted' : 'removed'}`); persist()
      return HttpResponse.json({ user: t }) }
    if (a === 'suspend') t.status = 'suspended'; else if (a === 'reactivate') t.status = 'active'; else if (a === 'unlock') { delete db.flags.failed_logins[t.email]; t.status = 'active' }
    else if (a === 'resend') t.status = 'invited'; else if (a === 'reset-2fa') { /* next sign-in enrols again */ } else if (a === 'role') {
      const { role } = (await request.json()) as { role: string }
      if (role === 'PA' && u.role !== 'SA') return sendError('FORBIDDEN', 'Only the Platform Admin (Super Admin) makes someone a Project Admin.')
      return makerChecker(u, 'user_role', `Role change: ${t.name} ${t.role} → ${role}`, 'user', t.id, t.scope[0], [{ field: 'role', before: t.role, after: role }])
    } else return sendError('VALIDATION', 'Unknown action.')
    audit(u, a, 'user', `${t.name} (${t.email})`); persist()
    return HttpResponse.json({ user: t })
  }),
  http.get('*/admin/wms/consumers', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const url = new URL(request.url); const q = (url.searchParams.get('q') || '').toLowerCase(); const dma = url.searchParams.get('dma'); const ulb = url.searchParams.get('ulb')
    const ids = scopeIds(u); const clear = canSeePersonal(u)
    let rows = consumers().filter(c => ids.has(c.ulb_id) || ids.has(c.dma_id) || ids.has(c.sub_dma_id))
    if (ulb) rows = rows.filter(c => c.ulb_id === ulb); if (dma) rows = rows.filter(c => c.dma_id === dma || c.sub_dma_id === dma)
    if (q) rows = rows.filter(c => (c.consumer_no + ' ' + c.meter_serial + (clear ? ' ' + c.name + ' ' + c.mobile : '')).toLowerCase().includes(q))
    const page = paginate(rows, url)
    page.data = page.data.map(c => clear ? c : { ...c, name: maskName(c.name), mobile: maskMobile(c.mobile), address: maskAddress(c.address) })
    return HttpResponse.json({ ...page, masked: !clear })
  }),
  // Network overview (M2-034, /wms): the project's own organisation with counts from the consumer and meter seed, so the
  // numbers match the Consumers and Meters pages and the dashboards (UI review Q6, BA decision 13-12-2026, D-45).
  http.get('*/admin/wms/network-overview', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ids = scopeIds(u); const org = getDB().org; const cnt: Record<string, { connections: number; meters: number; faulty: number; not_reporting: number; team: number }> = {}
    const add = (id: string | null | undefined, k: 'connections' | 'meters' | 'faulty' | 'not_reporting' | 'team') => { let n = id ? org.find(x => x.id === id) : undefined; while (n) { (cnt[n.id] ||= { connections: 0, meters: 0, faulty: 0, not_reporting: 0, team: 0 })[k]++; n = n.parent_id ? org.find(x => x.id === n!.parent_id) : undefined } }
    for (const c of consumers()) if (ids.has(c.ulb_id) || ids.has(c.dma_id) || ids.has(c.sub_dma_id)) add(c.sub_dma_id || c.dma_id, 'connections')
    for (const m of meters()) if (m.consumer_id && m.dma_id && inScope(u, m.dma_id)) { add(m.sub_dma_id || m.dma_id, 'meters'); if (m.status === 'faulty') add(m.sub_dma_id || m.dma_id, 'faulty'); if (m.status === 'not_reporting') add(m.sub_dma_id || m.dma_id, 'not_reporting') }
    const team = getDB().users.filter(x => x.status === 'active' && x.scope.some(sc => ids.has(sc)))
    for (const t of team) for (const sc of t.scope) add(sc, 'team')
    return HttpResponse.json({ counts: cnt, team: team.map(t => ({ id: t.id, name: t.name, role: t.role, scope: t.scope, scope_label: t.scope_label, designation: t.designation || '' })) })
  }),
  http.get('*/admin/wms/consumers/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const c = consumers().find(x => x.id === params.id || x.consumer_no === params.id); if (!c) return sendError('NOT_FOUND', 'Consumer not found.')
    const ids = scopeIds(u); if (!(ids.has(c.ulb_id) || ids.has(c.dma_id) || ids.has(c.sub_dma_id))) return sendError('FORBIDDEN', 'This consumer is outside your scope.')
    const clear = canSeePersonal(u); if (clear) { audit(u, 'view_personal_data', 'consumer', c.consumer_no); persist() }
    return HttpResponse.json({ consumer: clear ? c : { ...c, name: maskName(c.name), mobile: maskMobile(c.mobile), address: maskAddress(c.address) }, masked: !clear })
  }),
]
