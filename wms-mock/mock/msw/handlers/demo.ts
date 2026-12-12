// Dev-only demo controls (/__demo). Not part of the SRS API.
import { http, HttpResponse } from 'msw'
import { getDB, persist, resetDB } from '../../db'
import { saveSessions } from '../util'
import { projectById, expFeaturesOn, ulbDataLive } from '../../projects'
import { now, audit } from '../../db'
export const demoHandlers = [
  http.get('*/__mock/flags', () => HttpResponse.json(getDB().flags)),
  http.post('*/__mock/flags', async ({ request }) => { const p = (await request.json()) as Record<string, unknown>; Object.assign(getDB().flags, p); persist(); return HttpResponse.json(getDB().flags) }),
  http.post('*/__mock/reset', () => { resetDB(); saveSessions({}); return HttpResponse.json({ ok: true }) }),
  // Demo shortcuts for BA prompt §8 (bypass the approval step that M1-16 requires for a real mode change).
  http.post('*/__mock/project', async ({ request }) => {
    const b = (await request.json()) as { id: string; ownership?: 'umpesl' | 'client'; grant_hours?: number; revoke?: boolean; exp?: boolean; data_live?: Record<string, boolean> }
    const p = projectById(b.id); if (!p) return HttpResponse.json({ code: 'NOT_FOUND', message: 'Project not found' }, { status: 404 })
    if (b.ownership) p.ownership = b.ownership
    if (b.grant_hours) { p.sa_grant = { id: 'G-DEMO', until: new Date(now() + b.grant_hours * 3600e3).toISOString(), by: p.people.find(x => x.role === 'PA')?.name || 'Project Admin', reason: 'Demo: PA grants SA 24 h access', at: new Date(now()).toISOString() } as any; audit(undefined, 'grant_sa_access', 'project_access', `${p.code} G-DEMO (demo control)`) }
    if (b.revoke) p.sa_grant = null
    if (b.exp !== undefined) { expFeaturesOn(p.id); (getDB().flags as any).exp_features[p.id] = b.exp }
    if (b.data_live) { ulbDataLive('ulb_jhs'); Object.assign((getDB().flags as any).data_live, b.data_live) }
    persist(); return HttpResponse.json({ project: p, flags: getDB().flags })
  }),
  http.post('*/__mock/unlock', async ({ request }) => { const { email } = (await request.json()) as { email: string }; delete getDB().flags.failed_logins[email.toLowerCase()]; persist(); return HttpResponse.json({ ok: true }) }),
]
