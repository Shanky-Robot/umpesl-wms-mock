// v1.5 sign-up screens rebuilt from Figma 01-Invite Flow (S-02 set password, E-US-07 link expired, join a new Project,
// S-24 two-factor set-up with the "Code input" states). Same IDs and routes as before: WEB-M1-02 and WEB-M1-24.
// Mock only: no account is created. The demo code is the seed's (123456); five wrong codes lock the step (E-AU-03).
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import { AuthFrame, Heading, Field, PasswordInput, TextInput, UiButton, Progress, CodeInput, Note, Icon } from '../ui/kit'
import type { Screen } from '../spec/registry'

const INVITE = { project: 'UMPESL AMRUT 2.0', email: 'amit.v@umpesl.in', name: 'Amit Verma', role: 'Field Engineer', area: 'Jhansi / DMA-03', by: 'Ravi Sharma', until: '6 Dec 2026' }
const STEPS = ['Accept invitation', 'Set your password', 'Two-factor sign-in, if your role needs it', 'Open the console']
const RULES: [string, (p: string) => boolean][] = [['12 or more characters', p => p.length >= 12], ['Upper- and lower-case letters', p => /[a-z]/.test(p) && /[A-Z]/.test(p)], ['A digit', p => /\d/.test(p)], ['A symbol', p => /[^A-Za-z0-9]/.test(p)]]

function InviteCard({ project = INVITE.project, role = INVITE.role, area = INVITE.area as string | null, steps = STEPS, step }: { project?: string; role?: string; area?: string | null; steps?: string[]; step: number }) {
  return <>
    <div><span className="k">Invitation</span><div style={{ fontSize: 18, lineHeight: '28px', fontWeight: 600 }}>{project}</div><span className="k">Water Management System</span></div><hr />
    <div><b style={{ fontWeight: 500, display: 'block', marginBottom: 12 }}>Your access</b><div className="ui-kv2">
      <div><div className="k">Role</div><div className="v">{role}</div></div>{area && <div><div className="k">Area</div><div className="v">{area}</div></div>}
      {area && <div><div className="k">Invited by</div><div className="v">{INVITE.by}</div></div>}<div><div className="k">Link valid until</div><div className="v">{INVITE.until}</div></div></div></div><hr />
    <Progress steps={steps} current={step} />
  </>
}

/** WEB-M1-02: set password from an invitation · ?state=expired (E-US-07) · ?state=join (already has a WMS sign-in). */
export function AcceptInvite({ screen }: { screen: Screen }) {
  const [sp] = useSearchParams(); const nav = useNavigate(); const state = sp.get('state')
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false)
  if (state === 'expired') return <AuthFrame screenId={screen.id}><div className="ui-center" data-testid="link-expired">
    <span style={{ width: 48, height: 48, borderRadius: 24, display: 'grid', placeItems: 'center', background: 'var(--tag-red-bg)', color: 'var(--tag-red-icon)' }}><Icon name="link_off" size={24} /></span>
    <Heading level={1} title="Link expired" sub={<>This link is no longer valid.<br />Ask your administrator for a new one.</>} />
    <UiButton kind="pri" onClick={() => nav('/login')}>Back to sign-in</UiButton>
    <div className="ui-card" style={{ padding: 16, textAlign: 'left', width: '100%', marginTop: 16 }}><b style={{ fontWeight: 500 }}>Why this happens</b>
      <ul style={{ margin: '8px 0 0', paddingLeft: 18, color: 'var(--fg-subtle)' }}><li>Invitation links work once and expire on the date the administrator chose.</li><li>Sending a new invitation cancels the older link.</li></ul>
      <p className="ui-hint" style={{ margin: '8px 0 0' }}>Error E-US-07</p></div></div></AuthFrame>
  if (state === 'join') return <AuthFrame screenId={screen.id} side={<InviteCard project="Purnia Water Supply" role="Viewer" area={null} steps={['Accept invitation', 'Sign in with your WMS password', 'Open the console']} step={1} />}>
    <Heading title="Join a new Project" sub="You were invited to Purnia Water Supply as Viewer. You already have a WMS sign-in." />
    <div className="ui-card ui-file"><span className="av32" style={{ width: 36, height: 36, borderRadius: 18, display: 'grid', placeItems: 'center', background: 'var(--bg-component-hover)', fontWeight: 500 }}>A</span><div className="nm"><b>{INVITE.email}</b><small>Your existing WMS sign-in</small></div></div>
    <p style={{ margin: 0, color: 'var(--fg-subtle)' }}>Accepting adds this Project to your account. Your other Projects stay as they are, and your password does not change.</p>
    <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}><UiButton kind="pri" onClick={() => nav('/login')} data-testid="join-sign-in">Sign in to accept</UiButton><button className="ui-link" onClick={() => nav('/login')}>Not you?</button></div>
  </AuthFrame>
  const okAll = RULES.every(([, f]) => f(pw)); const same = pw === pw2
  const submit = async () => {
    setTried(true); if (!okAll || !same) return
    setBusy(true); await new Promise(r => setTimeout(r, 500)); setBusy(false)
    toast.success('Password set', { description: 'Field Engineers skip two-factor sign-in. Sign in with your email and new password.' }); nav('/login')
  }
  return <AuthFrame screenId={screen.id} side={<InviteCard step={1} />}>
    <Heading title="Set your password" sub="You’ll use it with your email to sign in to WMS." />
    <form onSubmit={e => { e.preventDefault(); submit() }} style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 400 }} noValidate data-testid="set-password-form">
      <Field label="Email" htmlFor="su-e"><TextInput id="su-e" value={INVITE.email} readOnly autoComplete="username" /></Field>
      <Field label="New password" htmlFor="su-p"><PasswordInput id="su-p" value={pw} onChange={setPw} invalid={tried && !okAll} /></Field>
      <Field label="Confirm password" htmlFor="su-c" error={tried && pw2 && !same ? 'The two passwords do not match.' : tried && !pw2 ? 'Type the password again.' : undefined}><PasswordInput id="su-c" value={pw2} onChange={setPw2} invalid={tried && !same} /></Field>
      <ul className="ui-checks" style={{ gridTemplateColumns: '1fr 1fr', marginTop: -4 }} aria-label="Password rules">{RULES.map(([t, f]) => { const ok = f(pw); return <li key={t} style={{ color: ok ? 'var(--fg-base)' : tried ? 'var(--fg-error)' : 'var(--fg-subtle)' }}>
        <Icon name={ok ? 'check_circle' : 'radio_button_unchecked'} size={16} className={ok ? '' : 'off'} />{t}<span className="sr-only">{ok ? ' (met)' : ' (not met)'}</span></li> })}</ul>
      <div><UiButton kind="pri" type="submit" busy={busy} disabled={busy}>Set password and continue</UiButton></div>
      <p className="ui-hint" style={{ margin: 0 }}>Demo: <button type="button" className="ui-link" onClick={() => nav('?state=expired')}>link expired</button> · <button type="button" className="ui-link" onClick={() => nav('?state=join')}>already has a WMS sign-in</button> · <button type="button" className="ui-link" onClick={() => nav('/auth/set-up-two-factor')}>two-factor step</button></p>
    </form>
  </AuthFrame>
}

function FakeQr() {
  // A drawn pattern, not a working QR code (mock).
  const cells = useMemo(() => Array.from({ length: 21 * 21 }, (_, i) => { const x = i % 21, y = Math.floor(i / 21); const eye = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7
    const inEye = eye(0, 0) || eye(14, 0) || eye(0, 14); if (inEye) { const lx = x % 14 % 7, ly = y % 14 % 7; return lx === 0 || ly === 0 || lx === 6 || ly === 6 || (lx > 1 && lx < 5 && ly > 1 && ly < 5) }
    return ((x * 7 + y * 13 + x * y) % 5) < 2 }), [])
  return <svg viewBox="0 0 21 21" className="q" role="img" aria-label="QR code (mock)" shapeRendering="crispEdges">{cells.map((on, i) => on ? <rect key={i} x={i % 21} y={Math.floor(i / 21)} width="1" height="1" fill="#18181b" /> : null)}</svg>
}

/** WEB-M1-24: two-factor set-up with every Code input state (Figma frame 42). */
export function TwoFactorSetup({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [code, setCode] = useState(''); const [fails, setFails] = useState(0); const [st, setSt] = useState<'' | 'err' | 'ok' | 'locked'>('')
  const verify = (v = code) => {
    if (v.length < 6 || st === 'locked' || st === 'ok') return
    if (v === '123456') { setSt('ok'); setTimeout(() => { toast.success('Two-factor sign-in is on', { description: 'Sign in with your password and a code from the app.' }); nav('/login') }, 1200); return }
    const n = fails + 1; setFails(n); setSt(n >= 5 ? 'locked' : 'err'); if (n < 5) setTimeout(() => setCode(''), 600)
  }
  const copy = () => { try { navigator.clipboard.writeText('JBSWY3DPEHPK3PXP') } catch { /* sandbox */ } toast.success('Setup key copied') }
  return <AuthFrame screenId={screen.id} side={<>
    <div><span className="k">Security</span><div style={{ fontSize: 18, lineHeight: '28px', fontWeight: 600 }}>Two-factor sign-in</div><span className="k">Keeps admin and operator accounts safe</span></div><hr />
    <div><b style={{ fontWeight: 500, display: 'block', marginBottom: 12 }}>Who needs it</b><div className="ui-kv2">
      <div><div className="k">Required</div>{['Super Admin', 'Project Admin', 'ULB Admin', 'Design Engineer', 'Management', 'Control Room Operator'].map(r => <div key={r} className="v">{r}</div>)}</div>
      <div><div className="k">Not required</div>{['Field Engineer', 'Viewer', 'Support'].map(r => <div key={r} className="v">{r}</div>)}</div></div>
      <p className="ui-hint" style={{ margin: '12px 0 0' }}>For a Field Engineer or Viewer this step is skipped and the console opens straight away.</p></div><hr />
    <Progress steps={STEPS} current={2} /></>}>
    <Heading title="Set up two-factor sign-in" sub="Your role signs in with a password and a code from your phone. Set it up once, now." />
    <ol className="ui-steps">
      <li className="done"><span className="n">1</span><div><h3>Install an authenticator app</h3><p>Any app that shows 6-digit codes, like Google Authenticator.</p></div></li>
      <li className="done"><span className="n">2</span><div><h3>Scan this QR code with the app</h3><p>In the app, tap Add, then Scan a QR code.</p>
        <div className="ui-card ui-qr"><FakeQr /><div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}><b style={{ fontWeight: 500 }}>Can’t scan it?</b><span className="ui-hint">Type this setup key into the app instead.</span>
          <div className="ui-key"><span>JBSW Y3DP EHPK 3PXP</span><button className="ui-fp-x" aria-label="Copy setup key" onClick={copy}><Icon name="content_copy" size={16} /></button></div></div></div></div></li>
      <li><span className="n">3</span><div><h3>Enter the 6-digit code</h3><p>Type the code the app shows for UMPESL WMS. It changes every 30 seconds.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="two-factor-code">
          <CodeInput value={code} onChange={v => { setCode(v); if (st === 'err' && v) setSt('') }} onComplete={verify} state={st === 'locked' ? 'err' : st || undefined} disabled={st === 'locked' || st === 'ok'} />
          {st === 'err' && <span className="ui-err" role="alert"><Icon name="error" size={14} />The code is incorrect or has expired. {5 - fails} {5 - fails === 1 ? 'try' : 'tries'} left.</span>}
          {st === 'ok' && <span className="ui-ok" role="status"><Icon name="check_circle" size={14} />Code accepted. Two-factor sign-in is now on.</span>}
          {st === 'locked' && <Note tone="err">Too many attempts. Try again after 15 minutes or contact your administrator. <span className="ui-hint">E-AU-03</span></Note>}
          <div><UiButton kind="pri" onClick={() => verify()} disabled={code.length < 6 || st === 'locked' || st === 'ok'}>Verify and continue</UiButton></div>
          <span className="ui-hint">Demo code: 123456. Five wrong codes in a row lock this step (E-AU-02, E-AU-03).</span></div></div></li>
    </ol>
  </AuthFrame>
}
