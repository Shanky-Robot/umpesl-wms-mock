// WEB-M1-17 Approval inbox — maker-checker: approve / reject with reason / stale; never your own change.
import { useMemo, useState } from 'react'
import { Drawer, Button, Textarea, Label, Text, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { fmtDate, fmtDateTime, fmtTime } from '../../lib/format'
import type { Screen } from '../../spec/registry'

const short = (x: string) => fmtDate(x) + ' ' + fmtTime(new Date(x))
export function Approvals({ screen }: { screen: Screen }) {
  const { user, perms } = useSession(); const [tab, setTab] = useState<'me' | 'mine' | 'all' | 'stale'>('me')
  const { data, error, loading, reload } = useApi<any>('/admin/approval-requests?status=all&limit=200')
  const [sel, setSel] = useState<any>(null); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)
  const rows = useMemo(() => (data?.data || []).filter((a: any) => tab === 'all' ? true : tab === 'mine' ? a.maker_id === user?.id : tab === 'stale' ? a.status === 'stale' : a.status === 'pending' && a.maker_id !== user?.id), [data, tab, user])
  const state = (a: any) => a.status === 'pending' && a.maker_id === user?.id ? 'waiting for others' : a.status
  const act = async (action: 'approve' | 'reject') => {
    setBusy(true); setErr(null)
    try { await api(`/admin/approval-requests/${sel.id}/${action}`, { body: { comment: reason } }); toast.success(action === 'approve' ? 'Approved · change is now in force' : 'Rejected · the maker is notified', { description: `${sel.id} · recorded in the audit trail` }); setSel(null); setReason(''); reload() }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return (<Page id={screen.id} title="Approval inbox" sub="Changes that need a second person (maker-checker). You can never approve your own change.">
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable search="Search requests" exportName="approvals" onRow={a => { setSel(a); setErr(null); setReason('') }}
      pills={[{ label: 'Waiting for me', active: tab === 'me', onClick: () => setTab('me') }, { label: 'Mine', active: tab === 'mine', onClick: () => setTab('mine') }, { label: 'Stale', active: tab === 'stale', onClick: () => setTab('stale') }, { label: 'All', active: tab === 'all', onClick: () => setTab('all') }]}
      columns={[{ key: 'title', label: 'Request' }, { key: 'type', label: 'Type', text: a => a.type_label || a.kind, render: a => a.type_label || a.kind[0].toUpperCase() + a.kind.slice(1).replace(/_/g, ' ') },
        { key: 'maker', label: 'Maker', text: a => a.maker_name, render: a => a.maker_id === user?.id ? 'You' : a.maker_name }, { key: 'created_at', label: 'Submitted', render: a => short(a.created_at) },
        { key: 'expires', label: 'Expires', render: a => a.expires_at ? fmtDate(a.expires_at) : fmtDate(new Date(new Date(a.created_at).getTime() + 72 * 3600000).toISOString()) }, { key: 'status', label: 'State', text: state, render: a => <Status v={state(a)} /> }]}
      rows={rows} empty={tab === 'me' ? 'Nothing is waiting for you.' : 'No requests.'} />}
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}>
      <Drawer.Content>
        <Drawer.Header><Drawer.Title>{sel?.title}</Drawer.Title></Drawer.Header>
        <Drawer.Body className="overflow-y-auto flex flex-col gap-3">
          <dl className="kv"><dt>Request</dt><dd>{sel?.id}</dd><dt>Type</dt><dd>{sel?.type_label || sel?.kind}</dd><dt>Maker</dt><dd>{sel?.maker_name}</dd><dt>Submitted</dt><dd>{sel && fmtDateTime(sel.created_at)}</dd><dt>State</dt><dd>{sel && <Status v={state(sel)} />}</dd>{sel?.comment && <><dt>Comment</dt><dd>{sel.comment}</dd></>}</dl>
          <Text size="small" weight="plus">Change</Text>
          <table className="t sm"><thead><tr><th>Field</th><th>Live value</th><th>Requested</th></tr></thead><tbody>{(sel?.diff || []).map((d: any) => <tr key={d.field}><td>{d.field}</td><td>{d.before}</td><td><b>{d.after}</b></td></tr>)}{!sel?.diff?.length && <tr><td colSpan={3}>No field changes (action request).</td></tr>}</tbody></table>
          {sel?.status === 'stale' && <div className="ban warn">Stale: the record changed after this request was raised. The maker must raise it again.</div>}
          {sel?.status === 'pending' && sel?.maker_id === user?.id && <div className="ban info">This is your own change. Another approver must decide it.</div>}
          {sel?.status === 'pending' && <div><Label htmlFor="rsn">Comment (needed to reject)</Label><Textarea id="rsn" value={reason} onChange={e => setReason(e.target.value)} /></div>}
          {err && <div className="ban err" role="alert">{err}</div>}
        </Drawer.Body>
        <Drawer.Footer>
          <Button variant="secondary" onClick={() => setSel(null)}>Close</Button>
          {sel?.status === 'pending' && <><Button variant="danger" disabled={busy || !perms?.can_approve} onClick={() => act('reject')}>Reject</Button><Button disabled={busy || !perms?.can_approve} onClick={() => act('approve')}>Approve</Button></>}
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  </Page>)
}
