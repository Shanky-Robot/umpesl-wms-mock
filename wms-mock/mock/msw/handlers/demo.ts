// Dev-only demo controls (/__demo). Not part of the SRS API.
import { http, HttpResponse } from 'msw'
import { getDB, persist, resetDB } from '../../db'
import { saveSessions } from '../util'
export const demoHandlers = [
  http.get('*/__mock/flags', () => HttpResponse.json(getDB().flags)),
  http.post('*/__mock/flags', async ({ request }) => { const p = (await request.json()) as Record<string, unknown>; Object.assign(getDB().flags, p); persist(); return HttpResponse.json(getDB().flags) }),
  http.post('*/__mock/reset', () => { resetDB(); saveSessions({}); return HttpResponse.json({ ok: true }) }),
  http.post('*/__mock/unlock', async ({ request }) => { const { email } = (await request.json()) as { email: string }; delete getDB().flags.failed_logins[email.toLowerCase()]; persist(); return HttpResponse.json({ ok: true }) }),
]
