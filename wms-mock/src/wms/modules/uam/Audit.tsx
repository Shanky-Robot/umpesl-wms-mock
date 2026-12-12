// WEB-M1-20 Audit trail: search, filters and export (M1-10, SEC-12). Limited to the user's own project (TP-32).
import { useMemo, useState } from 'react'
import { Drawer, Button, toast } from '@medusajs/ui'
import { Page, DataTable, useApi, Loading, ErrorBanner } from '../shr/kit'
import { useSession } from '../../auth/session'
import { fmtDateTime } from '../../lib/format'
import { download } from '../../spec/interactions'
import type { Screen } from '../../spec/registry'

function toCsv(rows: any[]) {
  const head = ['Entry', 'Time (IST)', 'Actor', 'Role', 'Action', 'Type', 'Object', 'IP', 'Request ID']
  const esc = (v: string) => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v
  return [head, ...rows.map(a => [a.id, fmtDateTime(a.at), a.actor, a.role, a.action, a.entity, a.detail, a.ip, a.request_id])].map(r => r.map(x => esc(String(x))).join(',')).join('\n')
}
export function Audit({ screen }: { screen: Screen }) {
  const [f, setF] = useState({ q: '', actor: '', entity: '', from: '', to: '' })
  const qs = useMemo(() => new URLSearchParams({ limit: '200', ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }).toString(), [f])
  const { data, loading, error } = useApi<any>('/admin/audit?' + qs, [qs]); const { perms } = useSession(); const [sel, setSel] = useState<any>(null)
  const exp = (kind: 'csv' | 'xlsx') => { if (!data) return; download(`audit_trail.${kind === 'csv' ? 'csv' : 'xls'}`, toCsv(data.data)); toast.success(`Export ready · ${data.data.length} rows (${kind === 'csv' ? 'CSV' : 'Excel'})`, { description: 'The export itself is written to the audit trail.' }) }
  const canExport = !!perms && ['SA', 'PA', 'UA', 'SUP', 'MG'].includes(perms.role)
  return (<Page id={screen.id} title="Audit trail" sub={`${data?.count?.toLocaleString('en-IN') ?? '…'} matching entries · append-only · times in IST · kept 5 years (SEC-12)`}
    actions={canExport && <><Button size="small" variant="secondary" onClick={() => exp('csv')}>Export CSV</Button><Button size="small" variant="secondary" onClick={() => exp('xlsx')}>Export Excel</Button></>}>
    <div className="ftb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end', margin: '4px 0 8px' }}>
      <label className="fld">Search<input className="inp" aria-label="Search action, object, actor or request ID" placeholder="Action, object, actor or request ID" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} style={{ width: 280 }} /></label>
      <label className="fld">Actor<select className="inp" value={f.actor} onChange={e => setF({ ...f, actor: e.target.value })}><option value="">All actors</option>{data?.actors?.map((a: string) => <option key={a}>{a}</option>)}</select></label>
      <label className="fld">Type<select className="inp" value={f.entity} onChange={e => setF({ ...f, entity: e.target.value })}><option value="">All types</option>{data?.entities?.map((a: string) => <option key={a}>{a}</option>)}</select></label>
      <label className="fld">From<input className="inp" type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></label>
      <label className="fld">To<input className="inp" type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></label>
      {Object.values(f).some(Boolean) && <Button size="small" variant="transparent" onClick={() => setF({ q: '', actor: '', entity: '', from: '', to: '' })}>Clear filters</Button>}
    </div>
    {error && <ErrorBanner e={error} />}
    {loading && !data && <Loading />}
    {data && <DataTable onRow={setSel} empty="No audit entries match these filters."
      columns={[{ key: 'at', label: 'Time', render: a => fmtDateTime(a.at) }, { key: 'actor', label: 'Actor', render: a => `${a.actor} (${a.role})` }, { key: 'action', label: 'Action' }, { key: 'detail', label: 'Object' }, { key: 'entity', label: 'Type' }]} rows={data.data} />}
    <p className="txt s" style={{ marginTop: 8 }}>Retention (AV-08, SEC-12): audit entries are kept for 5 years. Older entries move to object storage and can be restored on request. Nobody can edit or delete an entry.</p>
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}><Drawer.Content><Drawer.Header><Drawer.Title>{sel?.action}</Drawer.Title></Drawer.Header>
      <Drawer.Body><dl className="kv"><dt>When</dt><dd>{sel && fmtDateTime(sel.at)}</dd><dt>Actor</dt><dd>{sel?.actor} ({sel?.role})</dd><dt>Object</dt><dd>{sel?.detail}</dd><dt>Type</dt><dd>{sel?.entity}</dd><dt>IP</dt><dd>{sel?.ip}</dd><dt>Request ID</dt><dd><code>{sel?.request_id}</code></dd><dt>Entry</dt><dd>{sel?.id} · hash-chained (monthly verify)</dd></dl></Drawer.Body>
      <Drawer.Footer><Button variant="secondary" onClick={() => setSel(null)}>Close</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>)
}
