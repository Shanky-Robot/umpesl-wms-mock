// WEB-M1-11 My profile: details, password, two-factor, language, theme, active sessions.
import { useState } from 'react'
import { Button, Input, Label, Text, toast } from '@medusajs/ui'
import { Page } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { useUi, ui as uiStore } from '../../lib/ui-state'
import { fmtDateTime } from '../../lib/format'
import { now } from '@mock/db'
import type { Screen } from '../../spec/registry'

export function Profile({ screen }: { screen: Screen }) {
  const { user, perms } = useSession(); const ui = useUi(); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState('')
  const change = async () => { setErr(''); if (pw !== pw2) return setErr('The two passwords do not match.'); try { await api('/auth/password/set', { method: 'POST', body: { password: pw } }); toast.success('Password changed', { description: 'Other sessions are signed out.' }); setPw(''); setPw2('') } catch (e: any) { setErr(e.message) } }
  if (!user) return null
  return (<Page id={screen.id} title="My profile" sub="Your details come from your invitation. Ask your admin to change name, mobile, role or scope.">
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <div className="card" style={{ padding: 16 }}><h2 style={{ fontWeight: 500, marginBottom: 8 }}>Details</h2>
        <dl className="kv"><dt>Name</dt><dd>{user.name}</dd><dt>Email</dt><dd>{user.email}</dd><dt>Mobile</dt><dd>{user.mobile}</dd><dt>Role</dt><dd>{user.role}{perms?.read_only ? ' · read only' : ''}</dd><dt>Scope</dt><dd>{user.scope_label}</dd></dl></div>
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}><h2 style={{ fontWeight: 500 }}>Change password</h2>
        <Label size="small" htmlFor="pw1">New password</Label><Input id="pw1" type="password" value={pw} onChange={e => setPw(e.target.value)} />
        <Label size="small" htmlFor="pw2">Repeat new password</Label><Input id="pw2" type="password" value={pw2} onChange={e => setPw2(e.target.value)} />
        <Text size="xsmall" className="text-ui-fg-muted">At least 12 characters with an upper-case letter, a number and a symbol. Not one of your last 5.</Text>
        {err && <Text size="small" className="text-ui-fg-error" role="alert">{err}</Text>}<div><Button size="small" onClick={change}>Change password</Button></div></div>
      <div className="card" style={{ padding: 16 }}><h2 style={{ fontWeight: 500, marginBottom: 8 }}>Two-factor</h2>
        <Text size="small">{user.two_factor ? 'Authenticator app set up. Required for your role.' : 'Not required for your role.'}</Text>
        {user.two_factor && <Button size="small" variant="secondary" className="mt-2" onClick={() => toast.info('Ask your admin to reset two-factor', { description: 'For safety, a reset needs an admin. You enrol again at next sign-in.' })}>Lost my phone</Button>}</div>
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}><h2 style={{ fontWeight: 500 }}>Preferences</h2>
        <div style={{ display: 'flex', gap: 6 }}>{(['light', 'dark'] as const).map(t => <button key={t} className={'fpill ' + (ui.theme === t ? 'on' : '')} aria-pressed={ui.theme === t} onClick={() => uiStore.set({ theme: t })}>{t === 'light' ? 'Light' : 'Dark'}</button>)}</div>
        <Text size="xsmall" className="text-ui-fg-muted">Console language is English in Phase 1. Hindi is on the consumer app and portal.</Text></div>
      <div className="card" style={{ padding: 16, gridColumn: '1 / -1' }}><h2 style={{ fontWeight: 500, marginBottom: 8 }}>Active sessions</h2>
        <table className="t"><thead><tr><th>Device</th><th>Signed in</th><th>IP</th><th></th></tr></thead><tbody>
          <tr><td>This browser</td><td>{fmtDateTime(new Date(now() - 40 * 60000).toISOString())}</td><td>10.20.4.17</td><td>Current</td></tr>
          <tr><td>Chrome on Android</td><td>{fmtDateTime(new Date(now() - 26 * 3600000).toISOString())}</td><td>10.20.9.3</td><td><button className="lnk" onClick={() => toast.success('Session signed out')}>Sign out</button></td></tr></tbody></table></div>
    </div>
  </Page>)
}
