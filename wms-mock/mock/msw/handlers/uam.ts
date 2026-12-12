// UAM: invitations, user actions, consumers (masked), audit — SRS-M1-005/007/008/010.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, paginate, scopeIds, canSeePersonal, maskName, maskMobile, maskAddress, inScope } from '../util'
import { makerChecker } from './governance'
import { consumers } from '../../seed/consumers'
import type { RoleCode } from '../../seed/users'

export const uamHandlers = [
  http.post('*/admin/invitations', async ({ request }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const b = (await request.json()) as { email: string; name: string; mobile: string; role: RoleCode; scope: string[]; valid_days: number }
    if (!['SA', 'PA', 'UA'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot invite users.')
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(b.email || '')) return sendError('VALIDATION', 'Enter a valid email.', { field: 'email' })
    if (!/^\d{10}$/.test((b.mobile || '').replace(/\D/g, '').slice(-10))) return sendError('VALIDATION', 'Mobile number must have 10 digits.', { field: 'mobile' })
    const db = getDB()
    if (db.users.some(x => x.email.toLowerCase() === b.email.toLowerCase())) return sendError('CONFLICT', 'A user with this email already exists.', { field: 'email' })
    if (db.users.some(x => x.mobile === b.mobile.replace(/\D/g, '').slice(-10))) return sendError('CONFLICT', 'This mobile number is already used on the platform.', { field: 'mobile' })
    if (b.role === 'PA' && u.role !== 'SA') return sendError('FORBIDDEN', 'Only the Platform Admin (Super Admin) adds Project Admins.', { field: 'role' })
    if (b.role === 'SA') return sendError('FORBIDDEN', 'Platform Admins are not invited from a Project.', { field: 'role' })
    if (u.role === 'UA' && !['CR', 'FE', 'VW'].includes(b.role)) return sendError('FORBIDDEN', 'ULB Admin can choose only CR, FE, VW.', { field: 'role' })
    if (!b.scope?.length || !b.scope.every(s => inScope(u, s))) return sendError('VALIDATION', 'Pick a scope inside your own scope.', { field: 'scope' })
    const id = 'usr_' + Date.now().toString(36)
    const label = b.scope.map(s => db.org.find(n => n.id === s)?.name || s).join(', ')
    db.users.unshift({ id, email: b.email, name: b.name, mobile: b.mobile.replace(/\D/g, '').slice(-10), role: b.role, scope: b.scope, scope_label: label, status: 'invited', two_factor: !['FE', 'VW'].includes(b.role) })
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
  http.get('*/admin/wms/consumers/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const c = consumers().find(x => x.id === params.id || x.consumer_no === params.id); if (!c) return sendError('NOT_FOUND', 'Consumer not found.')
    const ids = scopeIds(u); if (!(ids.has(c.ulb_id) || ids.has(c.dma_id) || ids.has(c.sub_dma_id))) return sendError('FORBIDDEN', 'This consumer is outside your scope.')
    const clear = canSeePersonal(u); if (clear) { audit(u, 'view_personal_data', 'consumer', c.consumer_no); persist() }
    return HttpResponse.json({ consumer: clear ? c : { ...c, name: maskName(c.name), mobile: maskMobile(c.mobile), address: maskAddress(c.address) }, masked: !clear })
  }),
]
