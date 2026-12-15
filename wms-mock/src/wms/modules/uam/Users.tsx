// WEB-M1-08 Users · WEB-M1-09 Invite user · WEB-M1-10 User detail and actions.
import { useMemo, useState } from 'react'
import { Drawer, Button, Text, toast } from '@medusajs/ui'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { getDB } from '@mock/db'
import { fmtDateTime } from '../../lib/format'
import { byId, pathOf, type Screen } from '../../spec/registry'
import { projectById } from '@mock/projects'
import { Icon } from '../../ui/Icon'
import { InvitePage } from './Invite'
import { BulkInvite } from './BulkInvite'

export const ROLE_NAMES: Record<string, string> = { SA: 'Super Admin', PA: 'Project Admin', MG: 'Management', DE: 'Design Engineer', UA: 'ULB Admin', CR: 'Control Room Operator', FE: 'Field Engineer', VW: 'Viewer', SUP: 'Cidroy support' }
export function Users({ screen }: { screen: Screen }) {
  const { user, perms, project } = useSession(); const nav = useNavigate(); const [sp] = useSearchParams()
  const [st, setSt] = useState<string>('all'); const [role, setRole] = useState<string>('all'); const [cir, setCir] = useState('all'); const [ulb, setUlb] = useState('all')
  const { data, error, loading, reload } = useApi<any>('/admin/wms/team?limit=200')
  const [sel, setSel] = useState<any>(null); const [hl, setHl] = useState<string>('')
  const org = getDB().org; const parentUlb = (id: string): string => { const n = org.find(x => x.id === id); return !n ? '' : n.kind === 'ulb' ? n.id : n.parent_id ? parentUlb(n.parent_id) : '' }
  const circleOf = (id: string) => org.find(x => x.id === parentUlb(id))?.parent_id || ''
  const rows = useMemo(() => (data?.data || []).filter((u: any) => (st === 'all' || u.status === st) && (role === 'all' || u.role === role)
    && (ulb === 'all' || u.scope.some((s: string) => parentUlb(s) === ulb)) && (cir === 'all' || u.scope.some((s: string) => circleOf(s) === cir))), [data, st, role, ulb, cir])
  const canEdit = perms?.menus.users === 'E'
  // WEB-M1-09 (single and bulk) is a full-screen page over the list (Figma S-09); its URL is the screen's own route.
  const inviteRoute = pathOf(byId.get('WEB-M1-09')!); const listRoute = pathOf(byId.get('WEB-M1-08')!)
  const mode = screen.id === 'WEB-M1-09' ? (sp.get('mode') === 'bulk' ? 'bulk' : 'single') : null
  const closeInvite = (newId?: string) => { if (newId) setHl(newId); nav(listRoute); reload() }
  const projectName = projectById(project)?.name || 'this Project'
  const ulbs = org.filter(n => n.kind === 'ulb'); const circles = org.filter(n => n.kind === 'circle')
  return (<Page id={screen.id === 'WEB-M1-10' ? 'WEB-M1-10' : screen.id} icon="group" title="Users" sub={`${data ? data.data.length : '…'} people in ${projectName}${perms?.personal_data ? '' : ' · names and mobiles masked for your role'}`}
    actions={canEdit && <><Button variant="secondary" onClick={() => nav(inviteRoute + '?mode=bulk')} data-testid="bulk-invite">Bulk invite</Button><Button onClick={() => nav(inviteRoute)} data-testid="invite-user"><Icon name="add" size={16} />Invite user</Button></>}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable search="Search name, email or mobile" exportName="users" onRow={setSel} pageSize={10} rowClass={(u: any) => u.id === hl ? 'hl' : undefined}
      filters={[
        { label: 'Role', value: role, onChange: setRole, options: [['all', 'All'], ...Object.entries(ROLE_NAMES).filter(([k]) => k !== 'SUP')] as [string, string][] },
        { label: 'State', value: st, onChange: setSt, options: [['all', 'All'], ['active', 'Active'], ['invited', 'Invited'], ['pending', 'Pending approval'], ['locked', 'Locked'], ['suspended', 'Suspended'], ['expired_invite', 'Invitation expired'], ['deactivated', 'Deactivated']] },
        { label: 'Circle', value: cir, onChange: setCir, options: [['all', 'All'], ...circles.map(c => [c.id, c.name] as [string, string])] },
        { label: 'ULB', value: ulb, onChange: setUlb, options: [['all', 'All'], ...ulbs.map(c => [c.id, c.name] as [string, string])] },
      ]}
      columns={[{ key: 'name', label: 'Name', text: (u: any) => `${u.name} ${u.email} ${u.mobile}`, render: (u: any) => <span className="person"><span className="av32" aria-hidden><span>{(u.name || '?')[0]}</span></span><span><b>{u.name}</b><small>{u.email}</small></span></span> },
        { key: 'role', label: 'Role', text: (u: any) => ROLE_NAMES[u.role], render: (u: any) => ROLE_NAMES[u.role] || u.role }, { key: 'scope_label', label: 'Scope' },
        { key: 'status', label: 'State', render: (u: any) => <Status v={u.status} label={u.status === 'expired_invite' ? 'Invitation expired' : u.status === 'pending' ? 'Pending approval' : undefined} /> },
        { key: 'last_login', label: 'Last sign-in', render: (u: any) => u.last_login ? fmtDateTime(u.last_login) : '—' },
        { key: 'menu', label: '', width: 48, render: (u: any) => <button className="btn btn-transparent ib" aria-label={`Actions for ${u.name}`} onClick={e => { e.stopPropagation(); setSel(u) }}><Icon name="more_horiz" size={16} /></button> }]} rows={rows} />}
    {mode === 'single' && <InvitePage onClose={closeInvite} />}
    {mode === 'bulk' && <BulkInvite onClose={closeInvite} />}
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
            {user?.role === 'SA' && !['SA', 'PA', 'UA'].includes(sel.role) && <label className="flex items-center gap-2" style={{ fontSize: 13, width: '100%' }} data-testid="export-grant"><input type="checkbox" checked={!!sel.export_grant} onChange={async e => { const on = e.target.checked; await doAct(sel, 'export', { on }); setSel({ ...sel, export_grant: on }) }} /> Can export data (AR-04; Super Admin grants; audited)</label>}
            {['SA', 'PA'].includes(user?.role || '') && !['SA', 'PA', 'UA'].includes(sel.role) && <label className="flex items-center gap-2" style={{ fontSize: 13, width: '100%' }} data-testid="settings-grant"><input type="checkbox" checked={!!sel.settings_grant} onChange={async e => { const on = e.target.checked; await doAct(sel, 'settings', { on }); setSel({ ...sel, settings_grant: on }) }} /> Can change thresholds, instrument ranges and alarm rules (D-120; audited)</label>}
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
