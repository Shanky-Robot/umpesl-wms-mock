// WEB-M1-20 Audit trail (view and export).
import { useState } from 'react'
import { Drawer, Button } from '@medusajs/ui'
import { Page, DataTable, useApi, Loading } from '../shr/kit'
import { useSession } from '../../auth/session'
import { fmtDateTime } from '../../lib/format'
import type { Screen } from '../../spec/registry'
export function Audit({ screen }: { screen: Screen }) {
  const { data, loading } = useApi<any>('/admin/audit?limit=200'); const { perms } = useSession(); const [sel, setSel] = useState<any>(null)
  return (<Page id={screen.id} title="Audit trail" sub={`${data?.count?.toLocaleString('en-IN') || '…'} entries · append-only · times in IST`}>
    {loading && <Loading />}
    {data && <DataTable search="Search" exportName={perms?.personal_data ? 'audit_trail' : undefined} onRow={setSel} pills={[{ label: 'Date: last 7 days', active: true, onClick: () => {} }]}
      columns={[{ key: 'at', label: 'Time', render: a => fmtDateTime(a.at) }, { key: 'actor', label: 'Actor', render: a => `${a.actor} (${a.role})` }, { key: 'action', label: 'Action' }, { key: 'detail', label: 'Object' }, { key: 'entity', label: 'Type' }]} rows={data.data} />}
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}><Drawer.Content><Drawer.Header><Drawer.Title>{sel?.action}</Drawer.Title></Drawer.Header>
      <Drawer.Body><dl className="kv"><dt>When</dt><dd>{sel && fmtDateTime(sel.at)}</dd><dt>Actor</dt><dd>{sel?.actor} ({sel?.role})</dd><dt>Object</dt><dd>{sel?.detail}</dd><dt>Type</dt><dd>{sel?.entity}</dd><dt>IP</dt><dd>{sel?.ip}</dd><dt>Request ID</dt><dd><code>{sel?.request_id}</code></dd><dt>Entry</dt><dd>{sel?.id} · hash-chained (monthly verify)</dd></dl></Drawer.Body>
      <Drawer.Footer><Button variant="secondary" onClick={() => setSel(null)}>Close</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>)
}
