// Sign-in (SRS v1.3 §6.3 SRS-M1-002/003): password → two-factor → session; phone OTP behind the SMS flag; consumer OTP.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { DEMO_PASSWORD, DEMO_2FA, DEMO_OTP } from '../../seed/users'
import { sendError, sessions, saveSessions, newToken, supportExpired, currentUser } from '../util'

const LOCK_AFTER = 5, LOCK_MIN = 15 // PRD 15.2: 5 failed attempts, then 15 minutes

export const authHandlers = [
  http.post('*/auth/user/emailpass', async ({ request }) => {
    await delay(350)
    const { email = '', password = '' } = (await request.json()) as { email?: string; password?: string }
    const db = getDB(); const key = email.trim().toLowerCase()
    const u = db.users.find(x => x.email.toLowerCase() === key)
    const fl = db.flags.failed_logins[key]
    if (fl?.locked_until && fl.locked_until > Date.now())
      return sendError('LOCKED', `Account locked after ${LOCK_AFTER} wrong passwords. Try again in ${Math.ceil((fl.locked_until - Date.now()) / 60000)} min or ask your admin to unlock.`, { locked_until: fl.locked_until })
    if (!u || password !== DEMO_PASSWORD) {
      const f = db.flags.failed_logins[key] || { count: 0 }; f.count++
      if (f.count >= LOCK_AFTER) f.locked_until = Date.now() + LOCK_MIN * 60_000
      db.flags.failed_logins[key] = f; persist()
      return sendError('UNAUTHENTICATED', f.locked_until ? `Account locked after ${LOCK_AFTER} wrong passwords. Try again in ${LOCK_MIN} min.` : `Email or password is wrong. ${LOCK_AFTER - f.count} attempt(s) left before the account locks.`, { attempts_left: Math.max(0, LOCK_AFTER - f.count) })
    }
    if (u.status === 'suspended') return sendError('FORBIDDEN', 'This account is suspended. Contact your ULB Admin or Project Admin.', { reason: 'suspended' })
    if (u.status === 'expired_invite') return sendError('FORBIDDEN', 'Your invitation has expired. Ask your admin to send a new invitation.', { reason: 'invite_expired' })
    if (supportExpired(u)) return sendError('FORBIDDEN', `Support access for ticket ${u.support_ticket} expired at ${new Date(u.support_expires_at!).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })} IST. Ask the Project Admin to extend it.`, { reason: 'support_expired' })
    delete db.flags.failed_logins[key]; persist()
    const token = newToken(); const s = sessions()
    s[token] = { token, user_id: u.id, stage: u.two_factor ? 'password' : 'full', created_at: Date.now() }; saveSessions(s)
    if (!u.two_factor) { audit(u, 'sign_in', 'session', 'Password sign-in (no two-factor for role ' + u.role + ')'); persist() }
    return HttpResponse.json({ token, two_factor_required: u.two_factor, user: { id: u.id, name: u.name, role: u.role } })
  }),
  http.post('*/auth/two-factor/verify-totp', async ({ request }) => {
    await delay(300)
    const { token, code } = (await request.json()) as { token: string; code: string }
    const s = sessions(); const ses = s[token]
    if (!ses) return sendError('UNAUTHENTICATED', 'Session expired. Sign in again.')
    if (code !== DEMO_2FA) return sendError('VALIDATION', 'That code is not right. Codes change every 30 seconds.')
    ses.stage = 'full'; saveSessions(s)
    const u = getDB().users.find(x => x.id === ses.user_id); audit(u, 'sign_in', 'session', 'Password + two-factor'); persist()
    return HttpResponse.json({ token })
  }),
  http.post('*/auth/phone/otp/send', async ({ request }) => {
    await delay(300)
    if (!getDB().flags.sms_enabled) return sendError('FORBIDDEN', 'Phone sign-in is off until SMS is live (SMS flag).', { flag: 'sms_enabled' })
    const { mobile } = (await request.json()) as { mobile: string }
    const u = getDB().users.find(x => x.mobile === mobile.replace(/\D/g, ''))
    if (!u) return sendError('NOT_FOUND', 'No staff account uses this mobile number.')
    return HttpResponse.json({ sent: true, expires_in: 300, demo_code: DEMO_OTP })
  }),
  http.post('*/auth/phone/otp/verify', async ({ request }) => {
    const { mobile, code } = (await request.json()) as { mobile: string; code: string }
    const u = getDB().users.find(x => x.mobile === mobile.replace(/\D/g, ''))
    if (!u || code !== DEMO_OTP) return sendError('VALIDATION', 'The OTP is wrong or expired.')
    const token = newToken(); const s = sessions(); s[token] = { token, user_id: u.id, stage: 'full', created_at: Date.now() }; saveSessions(s)
    return HttpResponse.json({ token })
  }),
  http.post('*/auth/password/reset-request', async () => { await delay(400); return HttpResponse.json({ sent: true, message: 'If the email is registered, a reset link has been sent. It is valid for 30 minutes.' }) }),
  http.post('*/auth/password/set', async ({ request }) => {
    const { password } = (await request.json()) as { password: string }
    if (!password || password.length < 12 || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password))
      return sendError('VALIDATION', 'Use at least 12 characters with an upper-case letter, a number and a symbol.')
    return HttpResponse.json({ ok: true })
  }),
  http.post('*/auth/logout', ({ request }) => {
    const tok = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); const s = sessions(); const u = currentUser(request)
    delete s[tok]; saveSessions(s); if (u) { audit(u, 'sign_out', 'session', 'Signed out'); persist() }
    return HttpResponse.json({ ok: true })
  }),
  // Consumer (SRS-M1-003)
  http.post('*/consumer/v1/auth/otp/request', async ({ request }) => {
    await delay(300)
    const { mobile } = (await request.json()) as { mobile: string }
    const c = getDB().consumers_login.find(x => x.mobile === mobile.replace(/\D/g, ''))
    if (!c) return sendError('NOT_FOUND', 'This mobile number is not linked to a water connection. Check the number on your bill.')
    const preview = !getDB().flags.sms_enabled
    return HttpResponse.json({ sent: !preview, preview, expires_in: 300, message: preview ? 'SMS is not live yet: preview mode, use the demo OTP 123456.' : 'OTP sent by SMS.' })
  }),
  http.post('*/consumer/v1/auth/otp/verify', async ({ request }) => {
    const { mobile, code } = (await request.json()) as { mobile: string; code: string }
    const c = getDB().consumers_login.find(x => x.mobile === mobile.replace(/\D/g, ''))
    if (!c || code !== DEMO_OTP) return sendError('VALIDATION', 'OTP is wrong or expired.')
    const token = newToken(); const s = sessions(); s[token] = { token, user_id: 'consumer:' + c.mobile, stage: 'full', created_at: Date.now(), as_consumer: c.mobile }; saveSessions(s)
    return HttpResponse.json({ token, consumer: c })
  }),
  http.get('*/admin/me/session-clock', () => HttpResponse.json({ now: now() })),
]
