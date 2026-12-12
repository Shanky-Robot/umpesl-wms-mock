// WEB-M1-08 Users · WEB-M1-09 Invite user · WEB-M1-10 User detail and actions.
import { useMemo, useState } from 'react'
import { Drawer, Button, Input, Label, Select, Text, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { getDB } from '@mock/db'
import { fmtDateTime } from '../../lib/format'
import type { Screen } from '../../spec/registry'

const ROLE_NAMES: Record<string, string> = { SA: 'Super Admin', PA: 'Project Admin', MG: 'Management', DE: 'Design Engineer', UA: 'ULB Admin', CR: 'Control Room Operator', FE: 'Field Engineer', VW: 'Viewer', SUP: 'Cidroy support' }
export function Users({ screen }: { screen: Screen }) {
  const { user, perms } = useSession(); const [st, setSt] = useState<string>('all'); const [role, setRole] = useState<string>('')
  const { data, error, loading, reload } = useApi<any>('/admin/wms/team?limit=200')
  const [inv, setInv] = useState(screen.id === 'WEB-M1-09'); const [sel, setSel] = useState<any>(null)
  const rows = useMemo(() => (data?.data || []).filter((u: any) => (st === 'all' || u.status === st) && (!role || u.role === role)), [data, st, role])
  const canEdit = perms?.menus.users === 'E'
  return (<Page id={screen.id === 'WEB-M1-10' ? 'WEB-M1-10' : screen.id} title="Users" sub={perms?.personal_data ? 'People with access in your scope' : 'People with access in your scope · names and mobiles masked for your role'}
    actions={canEdit && <><Button variant="secondary" size="small" onClick={() => toast.info('Bulk invite', { description: 'Upload a CSV with email, name, mobile, role, scope (template in Exports). Each row is validated; UA invites go for approval.' })}>Bulk invite</Button><Button size="small" onClick={() => setInv(true)}>Invite user</Button></>}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable search="Search name, email or mobile" exportName="users" onRow={setSel}
      pills={[...['all', 'active', 'invited', 'suspended'].map(s => ({ label: s === 'all' ? 'State: all' : 'State: ' + s, active: st === s, onClick: () => setSt(s) })), ...['CR', 'FE', 'VW', 'UA'].map(r => ({ label: 'Role: ' + r, active: role === r, onClick: () => setRole(role === r ? '' : r) }))]}
      columns={[{ key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role', text: u => ROLE_NAMES[u.role], render: u => ROLE_NAMES[u.role] || u.role }, { key: 'scope_label', label: 'Scope' },
        { key: 'status', label: 'State', render: u => <Status v={u.status} label={u.status === 'expired_invite' ? 'Invitation expired' : undefined} /> }, { key: 'last_login', label: 'Last sign-in', render: u => u.last_login ? fmtDateTime(u.last_login) : '—' }]} rows={rows} />}
    <InviteDrawer open={inv} onClose={() => setInv(false)} onDone={reload} />
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}>
      <Drawer.Content data-screen-id="WEB-M1-10">
        <Drawer.Header><Drawer.Title>{sel?.name}</Drawer.Title></Drawer.Header>
        <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
          <dl className="kv"><dt>Email</dt><dd>{sel?.email}</dd><dt>Mobile</dt><dd>{sel?.mobile}</dd><dt>Role</dt><dd>{ROLE_NAMES[sel?.role]}</dd><dt>Scope</dt><dd>{sel?.scope_label}</dd><dt>State</dt><dd>{sel && <Status v={sel.status} />}</dd><dt>Two-factor</dt><dd>{sel?.two_factor ? 'Required' : 'Not required for this role'}</dd></dl>
          {canEdit && sel && sel.id !== user?.id && <div className="flex flex-wrap gap-2">
            {sel.status === 'active' && <Button size="small" variant="secondary" onClick={() => doAct(sel, 'suspend')}>Suspend</Button>}
            {sel.status === 'suspended' && <Button size="small" variant="secondary" onClick={() => doAct(sel, 'reactivate')}>Reactivate</Button>}
            {sel.status === 'invited' && <Button size="small" variant="secondary" onClick={() => doAct(sel, 'resend')}>Resend invitation</Button>}
            <Button size="small" variant="secondary" onClick={() => doAct(sel, 'unlock')}>Unlock</Button>
            <Button size="small" variant="secondary" onClick={() => doAct(sel, 'reset-2fa')}>Reset two-factor</Button>
            {!['SA', 'PA', 'UA'].includes(sel.role) && <label className="flex items-center gap-2" style={{ fontSize: 13, width: '100%' }} data-testid="personal-grant"><input type="checkbox" checked={!!sel.personal_data_grant} onChange={async e => { const on = e.target.checked; await doAct(sel, 'personal-data', { on }); setSel({ ...sel, personal_data_grant: on }) }} /> Can see full consumer names, mobiles and addresses (OP-52; audited)</label>}
            <Button size="small" variant="secondary" onClick={() => doAct(sel, 'role', { role: sel.role === 'FE' ? 'CR' : 'FE' })}>Change role ({sel.role === 'FE' ? 'to CR' : 'to FE'}) · needs approval</Button>
          </div>}
          {!canEdit && <Text size="small" className="text-ui-fg-subtle">View only for your role.</Text>}
        </Drawer.Body>
        <Drawer.Footer><Button variant="secondary" onClick={() => setSel(null)}>Close</Button></Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  </Page>)
  async function doAct(t: any, a: string, body?: any) {
    try { const r = await api(`/admin/wms/team/${t.id}/${a}`, { body: body || {} }); if (r.__status === 202) toast.info('Sent for approval', { description: `${r.approval_request.id} · a second person must approve the role change.` }); else toast.success('Done: ' + a.replace('-', ' '), { description: 'Recorded in the audit trail.' }); setSel(null); reload() }
    catch (e: any) { toast.error(e.message) }
  }
}
export function InviteDrawer({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { user, scope } = useSession(); const [f, setF] = useState({ email: '', name: '', mobile: '', role: 'FE', scope: '', valid_days: 3 }); const [err, setErr] = useState<any>(null); const [busy, setBusy] = useState(false)
  const roles = user?.role === 'UA' ? ['CR', 'FE', 'VW'] : user?.role === 'SA' ? ['PA', 'MG', 'DE', 'UA', 'CR', 'FE', 'VW'] : ['MG', 'DE', 'UA', 'CR', 'FE', 'VW'] // only SA adds Project Admins (OP-39)
  const org = getDB().org; const ulb = scope.ulb || 'ulb_jhs'
  const scopes = ['FE'].includes(f.role) ? org.filter(n => (n.kind === 'dma' && n.parent_id === ulb) || (n.kind === 'sub_dma' && org.find(d => d.id === n.parent_id)?.parent_id === ulb)).sort((a, b) => a.id.localeCompare(b.id)) : ['PA', 'MG'].includes(f.role) ? org.filter(n => n.kind === 'project') : org.filter(n => n.kind === 'ulb' && n.status === 'live')
  const submit = async () => { setBusy(true); setErr(null); try { const r = await api('/admin/invitations', { body: { ...f, scope: [f.scope || scopes[0]?.id] } }); if (r.__status === 202) toast.info('Invitation sent for approval', { description: `${r.approval_request.id} · ULB Admin invites need a second approver.` }); else toast.success('Invitation sent', { description: r.message }); onDone(); onClose(); setF({ ...f, email: '', name: '', mobile: '' }) } catch (e: any) { setErr(e) } finally { setBusy(false) } }
  return (<Drawer open={open} onOpenChange={o => !o && onClose()}><Drawer.Content data-screen-id="WEB-M1-09">
    <Drawer.Header><Drawer.Title>Invite user</Drawer.Title></Drawer.Header>
    <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
      <Text size="small" className="text-ui-fg-subtle">An email with a single-use link is sent. No password is ever sent.</Text>
      <div><Label htmlFor="iv-e">Email</Label><Input id="iv-e" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="amit.v@umpesl.in" aria-invalid={err?.details?.field === 'email'} /></div>
      <div><Label htmlFor="iv-n">Name</Label><Input id="iv-n" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Amit Verma" /></div>
      <div><Label htmlFor="iv-m">Mobile number</Label><Input id="iv-m" value={f.mobile} onChange={e => setF({ ...f, mobile: e.target.value })} placeholder="97XXXXXX45" /><Text size="xsmall" className="text-ui-fg-muted">10 digits; unique on the platform</Text></div>
      <div><Label>Role</Label><Select value={f.role} onValueChange={v => setF({ ...f, role: v, scope: '' })}><Select.Trigger><Select.Value /></Select.Trigger><Select.Content>{roles.map(r => <Select.Item key={r} value={r}>{ROLE_NAMES[r]}</Select.Item>)}</Select.Content></Select>{user?.role === 'UA' && <Text size="xsmall" className="text-ui-fg-muted">ULB Admin can choose only CR, FE, VW</Text>}</div>
      <div><Label>Scope</Label><Select value={f.scope || scopes[0]?.id} onValueChange={v => setF({ ...f, scope: v })}><Select.Trigger><Select.Value /></Select.Trigger><Select.Content>{scopes.map(n => <Select.Item key={n.id} value={n.id}>{n.name}</Select.Item>)}</Select.Content></Select><Text size="xsmall" className="text-ui-fg-muted">{f.role === 'FE' ? 'Field Engineer: DMA or Sub-DMA in one ULB' : 'One or more nodes inside your scope'}</Text></div>
      <div><Label>Invitation valid for</Label><div className="flex gap-1 flex-wrap mt-1">{[1, 3, 7, 10, 30].map(d => <button key={d} className={'fpill ' + (f.valid_days === d ? 'on' : '')} aria-pressed={f.valid_days === d} onClick={() => setF({ ...f, valid_days: d })}>{d === 1 ? '24 hours' : d + ' days'}</button>)}</div></div>
      {err && <div className="ban err" role="alert">{err.message}</div>}
    </Drawer.Body>
    <Drawer.Footer><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={busy} onClick={submit}>Send invitation</Button></Drawer.Footer>
  </Drawer.Content></Drawer>)
}
