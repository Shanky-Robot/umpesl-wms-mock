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
  const cfg = useApi<any>('/admin/approval-settings'); const [defH, setDefH] = useState<string | null>(null)
  const [exp, setExp] = useState<null | { mode: 'hours' | 'date'; hours: string; date: string }>(null)
  const { data, error, loading, reload } = useApi<any>('/admin/approval-requests?status=all&limit=200')
  const [sel, setSel] = useState<any>(null); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)
  const rows = useMemo(() => (data?.data || []).filter((a: any) => tab === 'all' ? true : tab === 'mine' ? a.maker_id === user?.id : tab === 'stale' ? (a.status === 'stale' || a.status === 'expired') : a.status === 'pending' && a.maker_id !== user?.id), [data, tab, user])
  const state = (a: any) => a.status === 'pending' && a.maker_id === user?.id ? 'waiting for others' : a.status
  const act = async (action: 'approve' | 'reject') => {
    setBusy(true); setErr(null)
    try { await api(`/admin/approval-requests/${sel.id}/${action}`, { body: { comment: reason } }); toast.success(action === 'approve' ? 'Approved · change is now in force' : 'Rejected · the maker is notified', { description: `${sel.id} · recorded in the audit trail` }); setSel(null); setReason(''); reload() }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const saveDefault = async () => { try { await api('/admin/approval-settings', { method: 'PUT', body: { expiry_hours: Number(defH) } }); toast.success('Default expiry saved', { description: `New requests expire ${defH} h after submission unless a custom expiry is set.` }); setDefH(null); cfg.reload() } catch (e: any) { toast.error(e.message) } }
  const saveExpiry = async () => { setErr(null); try { const body = exp!.mode === 'hours' ? { hours: Number(exp!.hours) } : { until: new Date(Date.parse(exp!.date + ':00Z') - 5.5 * 3600e3).toISOString() }
    const r = await api<any>(`/admin/approval-requests/${sel.id}/expiry`, { method: 'PUT', body }); toast.success('Expiry changed', { description: `${sel.id} now expires ${fmtDateTime(r.approval_request.expires_at)}` }); setSel(r.approval_request); setExp(null); reload() } catch (e: any) { setErr(e.message) } }
  const canExp = (a: any) => a?.status === 'pending' && (a.maker_id === user?.id || ['SA', 'PA'].includes(user?.role || ''))
  return (<Page id={screen.id} title="Approval inbox" sub="Changes that need a second person (maker-checker). You can never approve your own change."
    actions={cfg.data && (defH === null ? <Button size="small" variant="secondary" disabled={!cfg.data.can_edit} onClick={() => setDefH(String(cfg.data.expiry_hours))}>Default expiry: {cfg.data.expiry_hours} h</Button>
      : <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input className="inp" aria-label="Default expiry (hours)" style={{ width: 70 }} value={defH} onChange={e => setDefH(e.target.value)} />h<Button size="small" onClick={saveDefault}>Save</Button><Button size="small" variant="transparent" onClick={() => setDefH(null)}>Cancel</Button></span>)}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable search="Search requests" exportName="approvals" onRow={a => { setSel(a); setErr(null); setReason(''); setExp(null) }}
      pills={[{ label: 'Waiting for me', active: tab === 'me', onClick: () => setTab('me') }, { label: 'Mine', active: tab === 'mine', onClick: () => setTab('mine') }, { label: 'Stale or expired', active: tab === 'stale', onClick: () => setTab('stale') }, { label: 'All', active: tab === 'all', onClick: () => setTab('all') }]}
      columns={[{ key: 'title', label: 'Request' }, { key: 'type', label: 'Type', text: a => a.type_label || a.kind, render: a => a.type_label || a.kind[0].toUpperCase() + a.kind.slice(1).replace(/_/g, ' ') },
        { key: 'maker', label: 'Maker', text: a => a.maker_name, render: a => a.maker_id === user?.id ? 'You' : a.maker_name }, { key: 'created_at', label: 'Submitted', render: a => short(a.created_at) },
        { key: 'expires', label: 'Expires', render: a => a.expires_at ? <>{short(a.expires_at)}{a.expiry_set_by ? <span className="subtle" title={`Custom expiry · ${a.expiry_set_by}`}> · custom</span> : null}</> : '—' }, { key: 'status', label: 'State', text: state, render: a => <Status v={state(a)} /> }]}
      rows={rows} empty={tab === 'me' ? 'Nothing is waiting for you.' : 'No requests.'} />}
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}>
      <Drawer.Content>
        <Drawer.Header><Drawer.Title>{sel?.title}</Drawer.Title></Drawer.Header>
        <Drawer.Body className="overflow-y-auto flex flex-col gap-3">
          <dl className="kv"><dt>Request</dt><dd>{sel?.id}</dd><dt>Type</dt><dd>{sel?.type_label || sel?.kind}</dd><dt>Maker</dt><dd>{sel?.maker_name}</dd><dt>Submitted</dt><dd>{sel && fmtDateTime(sel.created_at)}</dd><dt>State</dt><dd>{sel && <Status v={state(sel)} />}</dd><dt>Expires</dt><dd>{sel?.expires_at ? fmtDateTime(sel.expires_at) : '—'}{sel?.expiry_set_by ? ` · ${sel.expiry_set_by}` : ''}{canExp(sel) && !exp && <> · <button className="lnk" onClick={() => setExp({ mode: 'hours', hours: '72', date: new Date(Date.parse(sel.expires_at) + 5.5 * 3600e3).toISOString().slice(0, 16) })}>Change expiry</button></>}</dd>{sel?.comment && <><dt>Comment</dt><dd>{sel.comment}</dd></>}</dl>
          <Text size="small" weight="plus">Change</Text>
          <table className="t sm"><thead><tr><th>Field</th><th>Live value</th><th>Requested</th></tr></thead><tbody>{(sel?.diff || []).map((d: any) => <tr key={d.field}><td>{d.field}</td><td>{d.before}</td><td><b>{d.after}</b></td></tr>)}{!sel?.diff?.length && <tr><td colSpan={3}>No field changes (action request).</td></tr>}</tbody></table>
          {exp && <div className="card" style={{ padding: 12 }}><fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend style={{ fontWeight: 500, marginBottom: 6 }}>New expiry</legend>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '4px 0' }}><input type="radio" name="expm" checked={exp.mode === 'hours'} onChange={() => setExp({ ...exp, mode: 'hours' })} /> In <input className="inp" aria-label="Expiry in hours" style={{ width: 70 }} value={exp.hours} onFocus={() => setExp({ ...exp, mode: 'hours' })} onChange={e => setExp({ ...exp, hours: e.target.value })} /> hours from now</label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '4px 0' }}><input type="radio" name="expm" checked={exp.mode === 'date'} onChange={() => setExp({ ...exp, mode: 'date' })} /> On <input className="inp" type="datetime-local" aria-label="Expiry date and time (IST)" value={exp.date} onFocus={() => setExp({ ...exp, mode: 'date' })} onChange={e => setExp({ ...exp, date: e.target.value })} /> IST</label></fieldset>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}><Button size="small" onClick={saveExpiry}>Save expiry</Button><Button size="small" variant="transparent" onClick={() => setExp(null)}>Cancel</Button></div>
            <small className="subtle">At most 30 days ahead. Written to the audit trail.</small></div>}
          {sel?.status === 'expired' && <div className="ban warn">Expired: no decision was made before {fmtDateTime(sel.expires_at)}. The maker must raise it again.</div>}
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
