// WEB-M1-20 Audit trail, v1.3 (§6; M1-10, SEC-12): Governance › Audit trail. Filters (text, actor, role, type, ULB,
// status, dates), "Chain verified" check, entry drawer with Details / Changes (field diff) / Timeline (same record),
// CSV and Excel export (the export itself is logged). Viewer has no access; ULB Admin sees own ULB only.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Drawer, Button, toast } from '@medusajs/ui'
import { Page, DataTable, useApi, Loading, ErrorBanner } from '../shr/kit'
import { useSession } from '../../auth/session'
import { fmtDateTime } from '../../lib/format'
import { download } from '../../spec/interactions'
import { api } from '../../lib/api'
import type { Screen } from '../../spec/registry'
import type { AuditRow } from './History'

const EMPTY = { q: '', actor: '', role: '', entity: '', ulb: '', status: '', from: '', to: '', types: '', record: '' }
const ulbName = (id?: string) => id ? id.slice(4).toUpperCase() : 'Platform'
function toCsv(rows: AuditRow[]) {
  const head = ['Entry', 'Time (IST)', 'User', 'Role', 'Acting as', 'Action', 'Type', 'Object', 'Scope', 'Status', 'Maker', 'Checker', 'Reason', 'IP', 'Request ID', 'Changes', 'Hash']
  const esc = (v: string) => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v
  return [head, ...rows.map(a => [a.id, fmtDateTime(a.at), a.actor, a.role, a.acting_as || '', a.action, a.entity, a.detail, a.scope_path || '', a.status ?? 200, a.maker || '', a.checker || '', a.reason || '', a.ip, a.request_id,
    (a.diff || []).map(d => `${d.field}: ${d.before ?? '—'} → ${d.after ?? '—'}`).join('; '), a.hash || ''])].map(r => r.map(x => esc(String(x))).join(',')).join('\n')
}

export default function AuditTrail({ screen }: { screen: Screen }) {
  const [sp] = useSearchParams()
  const [f, setF] = useState({ ...EMPTY, types: sp.get('types') || '', record: sp.get('record') || '', q: sp.get('q') || '' })
  useEffect(() => { setF(x => ({ ...x, types: sp.get('types') || '', record: sp.get('record') || '' })) }, [sp])
  const qs = useMemo(() => new URLSearchParams({ limit: '200', ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).toString(), [f])
  const { data, loading, error } = useApi<any>('/admin/audit?' + qs, [qs]); const { perms } = useSession()
  const [sel, setSel] = useState<AuditRow | null>(null); const [tab, setTab] = useState<'details' | 'changes' | 'timeline'>('details')
  const [chain, setChain] = useState<{ ok: boolean; checked: number; broken_at?: string; head?: string } | null>(null); const [checking, setChecking] = useState(false)
  const verify = async () => { setChecking(true); try { setChain(await api('/admin/audit/verify')) } finally { setChecking(false) } }
  useEffect(() => { verify() }, [])
  const tl = useApi<any>(sel ? `/admin/audit?limit=50&record=${encodeURIComponent(sel.record || sel.detail.split(' · ')[0])}` : null, [sel?.id])
  const exp = (kind: 'csv' | 'xlsx') => {
    if (!data) return
    download(`audit_trail.${kind === 'csv' ? 'csv' : 'xls'}`, toCsv(data.data))
    api('/admin/wms/audit/event', { body: { action: 'export', entity: 'audit_trail', detail: `${data.data.length} rows · ${kind === 'csv' ? 'CSV' : 'Excel'} · filters ${qs}` } })
    toast.success(`Export ready · ${data.data.length} rows (${kind === 'csv' ? 'CSV' : 'Excel'})`, { description: 'The export itself is written to the audit trail.' })
  }
  const canExport = !!perms && ['SA', 'PA', 'UA', 'SUP', 'MG'].includes(perms.role)
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const sub = `${data?.count?.toLocaleString('en-IN') ?? '…'} matching entries · append-only · times in IST · kept 5 years (SEC-12)${data?.own_ulb_only ? ` · your ULB only (${ulbName(data.own_ulb_only)})` : ''}`
  return (<Page id={screen.id} title="Audit trail" sub={sub}
    actions={<>
      <span className={`chain ${chain ? (chain.ok ? 'ok' : 'bad') : ''}`} role="status" title={chain?.head ? `Head hash ${chain.head}` : undefined}>
        {chain ? (chain.ok ? `✓ Chain verified · ${chain.checked.toLocaleString('en-IN')} entries` : `✕ Chain broken at ${chain.broken_at}`) : 'Checking chain…'}</span>
      <Button size="small" variant="secondary" onClick={verify} isLoading={checking}>Verify again</Button>
      {canExport && <><Button size="small" variant="secondary" onClick={() => exp('csv')}>Export CSV</Button><Button size="small" variant="secondary" onClick={() => exp('xlsx')}>Export Excel</Button></>}</>}>
    <div className="ftb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end', margin: '4px 0 8px' }}>
      <label className="fld">Search<input className="inp" aria-label="Search action, object, user, scope or request ID" placeholder="Action, object, user, scope or request ID" value={f.q} onChange={set('q')} style={{ width: 260 }} /></label>
      <label className="fld">User<select className="inp" value={f.actor} onChange={set('actor')}><option value="">All users</option>{data?.actors?.map((a: string) => <option key={a}>{a}</option>)}</select></label>
      <label className="fld">Role<select className="inp" value={f.role} onChange={set('role')}><option value="">All roles</option>{data?.roles?.map((a: string) => <option key={a}>{a}</option>)}</select></label>
      <label className="fld">Type<select className="inp" value={f.entity} onChange={set('entity')}><option value="">All types</option>{data?.entities?.map((a: string) => <option key={a}>{a}</option>)}</select></label>
      {!data?.own_ulb_only && <label className="fld">ULB<select className="inp" value={f.ulb} onChange={set('ulb')}><option value="">All ULBs</option>{data?.ulbs?.map((a: string) => <option key={a} value={a}>{ulbName(a)}</option>)}</select></label>}
      <label className="fld">Result<select className="inp" value={f.status} onChange={set('status')}><option value="">All</option><option value="ok">Succeeded</option><option value="refused">Refused</option></select></label>
      <label className="fld">From<input className="inp" type="date" value={f.from} onChange={set('from')} /></label>
      <label className="fld">To<input className="inp" type="date" value={f.to} onChange={set('to')} /></label>
      {Object.values(f).some(Boolean) && <Button size="small" variant="transparent" onClick={() => setF({ ...EMPTY })}>Clear filters</Button>}
    </div>
    {(f.types || f.record) && <div className="ban info" style={{ marginBottom: 8 }}>Showing {f.types ? <>changes to <b style={{ fontWeight: 500 }}>{f.types.split(',').join(', ')}</b></> : null}{f.record ? <> for record <b style={{ fontWeight: 500 }}>{f.record}</b></> : null} (opened from a History button).</div>}
    {data?.masked && <div className="ban info" style={{ marginBottom: 8 }}>Personal data in entries is masked for your role (mobile numbers, e-mail addresses, names in changes).</div>}
    {error && <ErrorBanner e={error} />}
    {loading && !data && <Loading />}
    {data && <DataTable onRow={r => { setSel(r as AuditRow); setTab('details') }} empty="No audit entries match these filters." rowKey={r => r.id}
      columns={[{ key: 'at', label: 'Time (IST)', render: a => fmtDateTime(a.at), width: 150 }, { key: 'actor', label: 'User', render: a => `${a.actor} (${a.role})${a.acting_as ? ' · as ' + a.acting_as : ''}` },
        { key: 'action', label: 'Action', wrap: true }, { key: 'detail', label: 'Object', wrap: true }, { key: 'scope_path', label: 'Scope', render: a => a.scope_path || '—' },
        { key: 'status', label: 'Result', render: a => (a.status ?? 200) >= 400 ? <span className="st failed">Refused · {a.status}</span> : a.diff?.length ? `${a.diff.length} field${a.diff.length > 1 ? 's' : ''} changed` : 'OK' }]} rows={data.data} />}
    <p className="txt s" style={{ marginTop: 8 }}>Retention (AV-08, SEC-12): audit entries are kept for 5 years. Each entry carries the hash of the one before it, so a changed or removed entry breaks the chain. Nobody can edit or delete an entry. Passwords, tokens and one-time codes are never written to the trail.</p>
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}><Drawer.Content><Drawer.Header><Drawer.Title>{sel?.action}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="aud-body">
        <div className="seg" role="tablist" style={{ marginBottom: 12 }}>{(['details', 'changes', 'timeline'] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{k === 'details' ? 'Details' : k === 'changes' ? `Changes${sel?.diff?.length ? ` (${sel.diff.length})` : ''}` : 'Timeline'}</button>)}</div>
        {sel && tab === 'details' && <dl className="kv">
          <dt>When</dt><dd>{fmtDateTime(sel.at)} IST</dd><dt>User</dt><dd>{sel.actor} ({sel.role})</dd>{sel.acting_as && <><dt>Acting as</dt><dd>{sel.acting_as}</dd></>}
          <dt>Action</dt><dd>{sel.action}</dd><dt>Type</dt><dd>{sel.entity}</dd><dt>Object</dt><dd>{sel.detail}</dd><dt>Scope</dt><dd>{sel.scope_path || '—'}</dd>
          <dt>Result</dt><dd>{(sel.status ?? 200) >= 400 ? `Refused (${sel.status})` : `Succeeded (${sel.status ?? 200})`}</dd>
          {(sel.maker || sel.checker) && <><dt>Maker / checker</dt><dd>{sel.maker || '—'} / {sel.checker || 'pending'}</dd></>}{sel.reason && <><dt>Reason</dt><dd>{sel.reason}</dd></>}
          <dt>IP</dt><dd>{sel.ip}</dd><dt>Request ID</dt><dd><code>{sel.request_id}</code></dd>{sel.method && <><dt>Request</dt><dd><code>{sel.method} {sel.path}</code></dd></>}
          <dt>Hash</dt><dd><code title={`Previous ${sel.prev_hash}`}>{sel.hash || '—'}</code></dd></dl>}
        {sel && tab === 'changes' && (sel.diff?.length ? <table className="t hist-diff"><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead><tbody>{sel.diff.map(d => <tr key={d.field}><td>{d.field}</td><td><del>{d.before ?? '—'}</del></td><td><ins>{d.after ?? '—'}</ins></td></tr>)}</tbody></table>
          : <p className="muted">No field changes recorded for this entry ({/sign|view|export|share|unmask/i.test(sel.action) ? 'an access event' : 'a create, submit or decision'}).</p>)}
        {sel && tab === 'timeline' && (tl.data ? <ol className="hist">{tl.data.data.map((a: AuditRow) => <li key={a.id} className={a.id === sel.id ? 'cur' : ''}><div className="hist-h"><b>{a.action}</b><span>{fmtDateTime(a.at)}</span></div><div className="hist-m">{a.actor} ({a.role}){a.diff?.length ? ` · ${a.diff.map(d => d.field).join(', ')}` : ''}</div></li>)}</ol> : <Loading />)}
      </Drawer.Body>
      <Drawer.Footer><Button variant="secondary" onClick={() => setSel(null)}>Close</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>)
}
