// Tenancy / onboarding: projects list, drafts per step, go-live gate, ownership mode — SRS-M1-014/016/017.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit } from '../../db'
import { sendError, currentUser } from '../util'

export type Check = { key: string; label: string; state: 'passed' | 'failed' | 'missing'; note: string }
export interface Project { id: string; name: string; code: string; client: string; state_name: string; status: 'live' | 'setup' | 'draft'; step: number; ownership: 'umpesl' | 'client'
  start: string; end: string; budget_inr: number | null; levels: { key: string; en: string; hi: string }[]; hierarchy: string[]; logos: { left: boolean; right: boolean }
  people: { name: string; email: string; role: string; state: string }[]; checks: Check[]; sources: string[]; scada_pages: number; ulbs_live?: string; copy_from?: string }

const CHECKS = (): Check[] => [
  { key: 'gis', label: 'GIS layers', state: 'failed', note: '1 check failed: 14 pipes have no material (fix list)' },
  { key: 'epanet', label: 'EPANET model', state: 'passed', note: 'Model runs · 1,206 nodes' },
  { key: 'consumers', label: 'Consumer master', state: 'passed', note: '38,410 rows · 0 errors' },
  { key: 'meters', label: 'Meter installation sheet', state: 'missing', note: 'Not uploaded' },
  { key: 'io', label: 'I/O list', state: 'passed', note: '312 tags mapped' },
  { key: 'pid', label: 'P&IDs', state: 'passed', note: '6 drawings' },
]
const LEVELS = [{ key: 'circle', en: 'Circle', hi: 'मंडल' }, { key: 'ulb', en: 'ULB', hi: 'नगर निकाय' }, { key: 'dma', en: 'Zone', hi: 'ज़ोन' }, { key: 'sub', en: 'Sub-zone', hi: 'उप-ज़ोन' }]
function seed(): Project[] {
  return [
    { id: 'prj_ump', name: 'UMPESL AMRUT 2.0', code: 'UMP-AMR', client: 'UP Jal Nigam (Urban)', state_name: 'Uttar Pradesh', status: 'live', step: 9, ownership: 'umpesl', start: '2026-04-01', end: '2031-03-31', budget_inr: 1240000000,
      levels: [{ key: 'circle', en: 'Circle', hi: 'मंडल' }, { key: 'ulb', en: 'ULB', hi: 'नगर निकाय' }, { key: 'dma', en: 'DMA', hi: 'डीएमए' }, { key: 'sub', en: 'Sub-DMA', hi: 'उप-डीएमए' }],
      hierarchy: ['Bundelkhand', 'Rohilkhand', 'Awadh', 'Doab'], logos: { left: true, right: true }, people: [], checks: CHECKS().map(c => ({ ...c, state: 'passed', note: 'Passed at go-live' })), sources: ['PLC push (TW3, WTP)', 'AMI vendor feed', 'Billing CSV'], scada_pages: 6, ulbs_live: '3 of 5' },
    { id: 'prj_pur', name: 'Purnia Water Supply', code: 'PUR-WS', client: 'Purnia Municipal Corporation', state_name: 'Bihar', status: 'setup', step: 9, ownership: 'umpesl', start: '2026-12-01', end: '2027-04-01', budget_inr: 48500000,
      levels: LEVELS, hierarchy: ['Zone 1', 'Zone 2', 'Zone 3'], logos: { left: true, right: false },
      people: [{ name: 'Anil Kumar', email: 'anil.kumar@purnia.example', role: 'PA', state: 'invited' }, { name: 'Seema Rao', email: 'seema.rao@purnia.example', role: 'CR', state: 'invited' }],
      checks: CHECKS(), sources: ['PLC push (2 sites)', 'Billing CSV'], scada_pages: 2 },
    { id: 'prj_lko', name: 'Lucknow pilot (copy)', code: 'LKO-P', client: 'Lucknow Nagar Nigam', state_name: 'Uttar Pradesh', status: 'draft', step: 1, ownership: 'umpesl', start: '', end: '', budget_inr: null, levels: LEVELS, hierarchy: [], logos: { left: false, right: false }, people: [], checks: CHECKS().map(c => ({ ...c, state: 'missing', note: 'Not uploaded' })), sources: [], scada_pages: 0, copy_from: 'UMP-AMR' },
  ]
}
export function projects(): Project[] { const db = getDB(); if (!db.records.projects) { db.records.projects = { list: seed() } as any; persist() } return (db.records.projects as any).list }
const canManage = (role: string) => role === 'SA' || role === 'PA'
/** Platform admin (SA) sees every Project; a Project Admin only the Projects they are assigned to (decided 12-12-2026, OP-39). */
const mine = (u: { role: string; scope: string[] }, p: Project) => u.role === 'SA' || u.scope.includes(p.id)
const paSet = (ps: Project['people']) => ps.filter(x => x.role === 'PA').map(x => x.email.toLowerCase()).sort().join(',')
const strip = (p: Project, role: string) => role === 'SA' ? p : { ...p, budget_inr: null }

export const tenancyHandlers = [
  http.get('*/admin/tenancy/tenants', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!canManage(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Project Admin manage Projects.')
    return HttpResponse.json({ data: projects().filter(p => mine(u, p)).map(p => strip(p, u.role)), budget_visible: u.role === 'SA', platform_admin: u.role === 'SA' })
  }),
  http.post('*/admin/tenancy/tenants/drafts', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (u.role !== 'SA') return sendError('FORBIDDEN', 'Only Super Admin can start a new Project.')
    const b = (await request.json().catch(() => ({}))) as { copy_from?: string }
    const id = 'prj_' + Date.now().toString(36)
    const p: Project = { ...seed()[2], id, name: 'New Project', code: 'NEW-' + String(projects().length + 1).padStart(2, '0'), client: '', state_name: '', copy_from: b.copy_from, checks: CHECKS().map(c => ({ ...c, state: 'missing', note: 'Not uploaded' })) }
    projects().push(p); audit(u, 'create_draft', 'project', p.code); persist()
    return HttpResponse.json({ project: p }, { status: 201 })
  }),
  http.get('*/admin/tenancy/tenants/drafts/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!canManage(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Project Admin manage Projects.')
    const p = projects().find(x => x.id === params.id); if (!p) return sendError('NOT_FOUND', 'Draft not found.')
    if (!mine(u, p)) return sendError('FORBIDDEN', 'You are not assigned to this Project.')
    return HttpResponse.json({ project: strip(p, u.role), budget_visible: u.role === 'SA' })
  }),
  http.put('*/admin/tenancy/tenants/drafts/:id/steps/:n', async ({ request, params }) => {
    await delay(200)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!canManage(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Project Admin manage Projects.')
    const p = projects().find(x => x.id === params.id); if (!p) return sendError('NOT_FOUND', 'Draft not found.')
    if (!mine(u, p)) return sendError('FORBIDDEN', 'You are not assigned to this Project.')
    if (p.status === 'live') return sendError('CONFLICT', 'This Project is live. Change it from Settings, not the set-up wizard.')
    const b = (await request.json()) as Partial<Project>
    const n = Number(params.n)
    if (n === 1) {
      if (!b.name?.trim()) return sendError('VALIDATION', 'Enter the Project name.', { field: 'name' })
      if (!/^[A-Z0-9-]{3,10}$/.test(b.code || '')) return sendError('VALIDATION', 'Code: 3–10 capital letters, digits or hyphens.', { field: 'code' })
      if (projects().some(x => x.id !== p.id && x.code === b.code)) return sendError('CONFLICT', 'Another Project already uses this code.', { field: 'code' })
      if (b.start && b.end && b.end < b.start) return sendError('VALIDATION', 'End date must be after the start date.', { field: 'end' })
      if (u.role !== 'SA') delete b.budget_inr
    }
    if (b.people && u.role !== 'SA' && paSet(b.people) !== paSet(p.people)) return sendError('FORBIDDEN', 'Only the Platform Admin (Super Admin) adds or removes Project Admins.', { field: 'people' })
    if (n === 2 && b.levels?.some(l => !l.en.trim())) return sendError('VALIDATION', 'Every level needs an English label.', { field: 'levels' })
    Object.assign(p, b); p.step = Math.max(p.step, Math.min(9, n + 1)); if (p.status === 'draft' && n >= 1) p.status = 'setup'
    audit(u, 'save_step', 'project', `${p.code} step ${n}`); persist()
    return HttpResponse.json({ project: strip(p, u.role) })
  }),
  http.post('*/admin/tenancy/tenants/:id/checks/:key/fix', async ({ request, params }) => {
    await delay(500)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const p = projects().find(x => x.id === params.id); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    if (!canManage(u.role) || !mine(u, p)) return sendError('FORBIDDEN', 'You are not assigned to this Project.')
    const c = p.checks.find(x => x.key === params.key); if (!c) return sendError('NOT_FOUND', 'Check not found.')
    c.state = 'passed'; c.note = c.key === 'meters' ? 'Uploaded · 38,410 meters matched' : 'Re-checked after fix · passed'
    audit(u, 'data_gate', 'project', `${p.code} ${c.label} passed`); persist()
    return HttpResponse.json({ check: c })
  }),
  http.put('*/admin/tenancy/tenants/:id/ownership-mode', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (u.role !== 'SA') return sendError('FORBIDDEN', 'Only Super Admin sets the ownership mode.')
    const p = projects().find(x => x.id === params.id); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    const { mode } = (await request.json()) as { mode: 'umpesl' | 'client' }; p.ownership = mode; audit(u, 'ownership_mode', 'project', `${p.code} → ${mode}`); persist()
    return HttpResponse.json({ project: p })
  }),
  http.post('*/admin/tenancy/tenants/:id/go-live', async ({ request, params }) => {
    await delay(600)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (u.role !== 'SA') return sendError('FORBIDDEN', 'Only Super Admin can take a Project live.')
    const p = projects().find(x => x.id === params.id); if (!p) return sendError('NOT_FOUND', 'Project not found.')
    const bad = p.checks.filter(c => c.state !== 'passed')
    if (bad.length) return sendError('VALIDATION', `Go-live blocked: ${bad.length} data check${bad.length > 1 ? 's' : ''} not passed.`, { checks: bad.map(c => c.key) })
    if (!p.people.some(x => x.role === 'PA')) return sendError('VALIDATION', 'Add a Project Admin before go-live.', { field: 'people' })
    p.status = 'live'; p.step = 9; audit(u, 'go_live', 'project', p.code); persist()
    return HttpResponse.json({ project: p, message: `${p.name} is live. Users get their invitations now.` })
  }),
]
