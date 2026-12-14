// WEB-M1-01 Sign-in · WEB-M1-25 Two-factor code · WEB-M1-04 Phone OTP · WEB-M1-03 Forgot password (React, MSW-backed).
import { useState } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { toast } from '@medusajs/ui'
export function CodeInput({ value, onChange, label = 'Six-digit code' }: { value: string; onChange: (v: string) => void; label?: string }) {
  return <input aria-label={label} className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={value} onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} style={{ width: 200, textAlign: 'center', letterSpacing: '0.5em', fontSize: 20, fontFamily: 'var(--font-mono)' }} placeholder="••••••" />
}
import { api, token } from '../lib/api'
import { useSession } from './session'
import { getDB } from '@mock/db'
import { safeStorage } from '@mock/storage'
import { PlatformLogo } from '../brand/Logo'
import { ui, useUi } from '../lib/ui-state'
import { Segmented } from '../ui/kit'

const Logo = () => (<div className="login-logo"><PlatformLogo h={60} /></div>)
type Step = 'password' | 'totp' | 'phone' | 'phone-otp' | 'forgot' | 'forgot-sent'

export function DemoUsersTable({ onPick }: { onPick?: (email: string) => void }) {
  const rows: [string, string, string, string, string][] = [
    ['SA', 'Super Admin', 'sa@demo.umpesl.in', 'All projects (platform)', 'Yes'], ['PA', 'Project Admin', 'pa@demo.umpesl.in', 'Project UMP', 'Yes'], ['PA', 'Project Admin (2nd project)', 'pa.purnia@demo.umpesl.in', 'Project Purnia (zones only)', 'Yes'],
    ['MG', 'Management / Executive', 'mg@demo.umpesl.in', 'All ULBs, read-only', 'Yes'], ['DE', 'Design Engineer', 'de@demo.umpesl.in', 'Jhansi, Lakhimpur', 'Yes'],
    ['UA', 'ULB Admin', 'ua.jhansi@demo.umpesl.in', 'Jhansi', 'Yes'], ['CR', 'Control Room Operator', 'cr.jhansi@demo.umpesl.in', 'Jhansi', 'Yes'],
    ['FE', 'Field Engineer', 'fe.jhansi@demo.umpesl.in', 'Jhansi · DMA-03', 'No'], ['VW', 'Viewer', 'vw@demo.umpesl.in', 'Jhansi', 'No'],
    ['SUP', 'Cidroy support (time-bound)', 'sup@demo.umpesl.in', 'Jhansi, ticket SUP-1042, 4 h', 'Yes'], ['UA', 'ULB Admin (2nd ULB)', 'ua.bareilly@demo.umpesl.in', 'Bareilly (isolation)', 'Yes'],
    ['CO', 'Consumer', 'mobile 98765 43221', 'JHS/03/004512 (2 connections)', 'OTP'], ['CO', 'Consumer (new, preview)', 'mobile 94150 22107', 'Preview before SMS is live', 'OTP'],
    ['PUB', 'Public', 'no login', 'Portal public pages', '–'],
    ['—', 'Demo: locked account', 'locked@demo.umpesl.in', 'Locked after 5 wrong passwords', '—'], ['—', 'Demo: expired invitation', 'invite.expired@demo.umpesl.in', '—', '—'],
    ['—', 'Demo: suspended user', 'suspended@demo.umpesl.in', '—', '—'], ['—', 'Demo: SUP access expired', 'sup.expired@demo.umpesl.in', '—', '—'],
  ]
  return (<div className="card" style={{ marginTop: 16, maxWidth: 760, width: '100%', textAlign: 'left' }} aria-label="Demo users">
    <div className="ch"><span className="bdg b-orange">Demo build</span>&nbsp; Demo log-ins · password <code>Demo@1234</code> · two-factor <code>123456</code> · consumer OTP <code>123456</code></div>
    <div className="cb" style={{ padding: 0, maxHeight: 300, overflow: 'auto' }}><table className="t sm"><thead><tr><th>Role</th><th>Persona</th><th>Log-in</th><th>Scope</th><th>2FA</th></tr></thead><tbody>
      {rows.map(r => <tr key={r[2]} className={onPick && r[2].includes('@') ? 'cl' : ''} tabIndex={onPick && r[2].includes('@') ? 0 : undefined} onClick={() => onPick && r[2].includes('@') && onPick(r[2])} onKeyDown={e => e.key === 'Enter' && onPick && r[2].includes('@') && onPick(r[2])}>{r.map((c, i) => <td key={i}>{i === 2 ? <code>{c}</code> : c}</td>)}</tr>)}
    </tbody></table></div>
    <div style={{ padding: '8px 16px', fontSize: 12, color: 'var(--fg-muted)' }}>Click a row to fill the email. Mock only: no real accounts, no real personal data. <Link to="/__screens">Screen index</Link></div>
  </div>)
}

export function Login({ initial = 'password' as Step }) {
  const [sp] = useSearchParams()
  const [step, setStep] = useState<Step>(initial); const uiState = useUi()
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [show, setShow] = useState(false)
  const [code, setCode] = useState(''); const [mobile, setMobile] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string | null>(safeStorage.get('wms-mock-pending'))
  const nav = useNavigate(); const { refresh } = useSession()
  const sms = getDB().flags.sms_enabled
  const done = async (t: string) => { token.set(t); safeStorage.del('wms-mock-pending'); await refresh(); nav(sp.get('next') || '/dashboard'); toast.success('Signed in') }
  const submitPw = async () => {
    setBusy(true); setErr(null)
    try { const r = await api<{ token: string; two_factor_required: boolean }>('/auth/user/emailpass', { body: { email, password: pw }, auth: null })
      if (r.two_factor_required) { safeStorage.set('wms-mock-pending', r.token); setPending(r.token); setStep('totp'); setCode('') } else await done(r.token)
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const submitTotp = async (c = code) => { setBusy(true); setErr(null); try { await api('/auth/two-factor/verify-totp', { body: { token: pending, code: c }, auth: null }); await done(pending!) } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  const sendOtp = async () => { setBusy(true); setErr(null); try { await api('/auth/phone/otp/send', { body: { mobile }, auth: null }); setStep('phone-otp'); setCode('') } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  const verifyOtp = async (c = code) => { setBusy(true); setErr(null); try { const r = await api<{ token: string }>('/auth/phone/otp/verify', { body: { mobile, code: c }, auth: null }); await done(r.token) } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  const screenId = { password: 'WEB-M1-01', totp: 'WEB-M1-25', phone: 'WEB-M1-04', 'phone-otp': 'WEB-M1-04', forgot: 'WEB-M1-03', 'forgot-sent': 'WEB-M1-03' }[step]
  return (<div className="v12"><div className="app solo" style={{ overflow: 'auto' }}><main className="auth" data-screen-id={screenId} style={{ flexDirection: 'column', minHeight: '100vh', height: 'auto', padding: '32px 16px' }}>
    <form className="ac" onSubmit={e => { e.preventDefault(); if (step === 'password') submitPw(); if (step === 'totp') submitTotp(); if (step === 'phone') sendOtp(); if (step === 'phone-otp') verifyOtp(); if (step === 'forgot') { api('/auth/password/reset-request', { body: { email }, auth: null }).then(() => setStep('forgot-sent')) } }}>
      <Logo />
      {sp.get('reason') === 'idle' && <div className="ban info" role="status">You were signed out after a period of inactivity.</div>}
      {step === 'password' && <><h1>Welcome to UMPESL WMS</h1><div className="sub">Sign in to continue</div>
        <div className="fld" style={{ marginBottom: 12 }}><label htmlFor="em">Email</label><input id="em" className="inp" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@ulb.gov.in" required /></div>
        <div className="fld" style={{ marginBottom: 12 }}><label htmlFor="pw">Password</label><div style={{ position: 'relative' }}><input id="pw" className="inp" style={{ width: '100%' }} type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} required />
          <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} style={{ position: 'absolute', right: 6, top: 4, background: 'none', border: 0, cursor: 'pointer', color: 'var(--fg-muted)' }}>👁</button></div></div>
        {err && <div className="ban err" role="alert" style={{ marginBottom: 12 }}>{err}{/locked/i.test(err) && <><br /><button type="button" className="btn btn-secondary" style={{ marginTop: 6 }} onClick={async () => { await api('/__mock/unlock', { body: { email }, auth: null }); setErr(null); toast.success('Demo: account unlocked') }}>Demo: reset lock</button></>}</div>}
        <button className="btn btn-primary wfull" disabled={busy} type="submit">{busy ? 'Signing in…' : 'Continue'}</button>
        <div style={{ margin: '12px 0', color: 'var(--fg-muted)', fontSize: 11 }}>or</div>
        <button type="button" className="btn btn-secondary wfull" onClick={() => { setErr(null); setStep('phone') }}>Sign in with phone + OTP{!sms && <span className="exptag" style={{ marginLeft: 6 }}>SMS off</span>}</button>
        <div className="lk">Forgot password? <b role="button" tabIndex={0} onClick={() => { setErr(null); setStep('forgot') }} onKeyDown={e => e.key === 'Enter' && setStep('forgot')}>Reset</b></div></>}
      {step === 'totp' && <><h1>Two-factor code</h1><div className="sub">Enter the 6-digit code from your authenticator app</div>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0' }}><CodeInput value={code} onChange={v => { setCode(v); if (v.length === 6) submitTotp(v) }} /></div>
        {err && <div className="ban err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn btn-primary wfull" disabled={busy || code.length < 6} type="submit">Verify</button>
        <div className="lk"><b role="button" tabIndex={0} onClick={() => setStep('password')}>Back to sign-in</b> · Lost your device? Ask your Project Admin to reset two-factor.</div></>}
      {step === 'phone' && <><h1>Sign in with phone</h1><div className="sub">We send a one-time code by SMS</div>
        {!sms && <div className="ban warn" role="status" style={{ marginBottom: 12 }}>SMS is not live yet (SMS flag off). Turn it on in Demo controls to try this flow.</div>}
        <div className="fld" style={{ marginBottom: 12 }}><label htmlFor="mob">Mobile number</label><input id="mob" className="inp" inputMode="numeric" value={mobile} onChange={e => setMobile(e.target.value)} placeholder="98765 00016" /></div>
        {err && <div className="ban err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        <button className="btn btn-primary wfull" disabled={busy || !sms} type="submit">Send OTP</button>
        <div className="lk"><b role="button" tabIndex={0} onClick={() => setStep('password')}>Use email and password</b></div></>}
      {step === 'phone-otp' && <><h1>Enter OTP</h1><div className="sub">Sent to {mobile} · valid 5 minutes</div>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0' }}><CodeInput value={code} onChange={v => { setCode(v); if (v.length === 6) verifyOtp(v) }} label="OTP" /></div>
        {err && <div className="ban err" role="alert">{err}</div>}<button className="btn btn-primary wfull" type="submit" disabled={busy}>Verify</button></>}
      {step === 'forgot' && <><h1>Reset your password</h1><div className="sub">We email you a link that is valid for 30 minutes</div>
        <div className="fld" style={{ marginBottom: 12 }}><label htmlFor="fe">Email</label><input id="fe" className="inp" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <button className="btn btn-primary wfull" type="submit">Send reset link</button><div className="lk"><b role="button" tabIndex={0} onClick={() => setStep('password')}>Back to sign-in</b></div></>}
      {step === 'forgot-sent' && <><h1>Check your email</h1><div className="sub">If {email || 'the address'} is registered, a reset link is on its way.</div>
        <button type="button" className="btn btn-secondary wfull" onClick={() => nav('/auth/set-password-invitation-expired')}>Demo: open the reset link</button><div className="lk"><b role="button" tabIndex={0} onClick={() => setStep('password')}>Back to sign-in</b></div></>}
    </form>
    {step === 'password' && <DemoUsersTable onPick={e => { setEmail(e); setPw('Demo@1234') }} />}
    <div className="auth-theme no-print"><span>Theme</span><Segmented label="Theme" value={uiState.theme} onChange={t => ui.set({ theme: t })} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']]} /></div>
  </main></div></div>)
}
