// WEB-M1-35 Consumers list + profile with masking (personal data clear only for SA/PA/UA; every clear view is audited).
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Drawer, Text } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { useSession } from '../../auth/session'
import { fmtDate, fmtNum } from '../../lib/format'
import type { Screen } from '../../spec/registry'

export function Consumers({ screen }: { screen: Screen }) {
  const { scope, perms } = useSession(); const [sp] = useSearchParams(); const [cat, setCat] = useState('')
  const dma = scope.sub || scope.dma || ''; const ulb = scope.ulb || ''
  const q = sp.get('q') || ''
  const { data, error, loading } = useApi<any>(`/admin/wms/consumers?limit=200${ulb ? '&ulb=' + ulb : ''}${dma ? '&dma=' + dma : ''}${q ? '&q=' + encodeURIComponent(q) : ''}`, [ulb, dma, q])
  const [sel, setSel] = useState<string | null>(sp.get('id'))
  const rows = (data?.data || []).filter((c: any) => !cat || c.category === cat)
  return (<Page id={screen.id} title="Consumers" sub={`${data ? fmtNum(data.count) : '…'} connections in your scope${data?.masked ? ' · names, mobiles and addresses masked for your role' : ''}`}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable exportName="consumers" search="Search consumer no., meter serial" onRow={(c: any) => setSel(c.id)}
      pills={['Domestic', 'Commercial', 'Institutional', 'Industrial'].map(c => ({ label: c, active: cat === c, onClick: () => setCat(cat === c ? '' : c) }))}
      columns={[{ key: 'consumer_no', label: 'Consumer no.' }, { key: 'name', label: 'Name' }, { key: 'mobile', label: 'Mobile' }, { key: 'category', label: 'Category' }, { key: 'ward', label: 'Ward' }, { key: 'meter_serial', label: 'Meter' },
        { key: 'status', label: 'State', render: (c: any) => <Status v={c.status === 'active' ? 'active' : c.status === 'disconnected' ? 'deactivated' : 'pending'} label={c.status === 'pending_meter' ? 'Meter pending' : c.status === 'disconnected' ? 'Disconnected' : 'Active'} /> }]} rows={rows} />}
    {data && data.next_cursor && <Text size="xsmall" className="text-ui-fg-muted">Showing the first 200. Narrow the scope or search to see more.</Text>}
    <Profile id={sel} onClose={() => setSel(null)} canEdit={perms?.menus.consumers === 'E'} />
  </Page>)
}
function Profile({ id, onClose, canEdit }: { id: string | null; onClose: () => void; canEdit: boolean }) {
  const { data, error } = useApi<any>(id ? `/admin/wms/consumers/${id}` : null, [id]); const c = data?.consumer
  return <Drawer open={!!id} onOpenChange={o => !o && onClose()}><Drawer.Content data-screen-id="WEB-M1-35">
    <Drawer.Header><Drawer.Title>{c ? `${c.consumer_no} · ${c.name}` : 'Consumer'}</Drawer.Title></Drawer.Header>
    <Drawer.Body className="overflow-y-auto flex flex-col gap-3">{error && <ErrorBanner e={error} />}{!c && !error && <Loading />}
      {c && <>{data.masked ? <div className="ban info" role="status">Personal data is masked for your role. Super Admin, Project Admin and ULB Admin see it in full; each view is written to the audit trail.</div>
        : <div className="ban info" role="status">You are viewing personal data. This view is recorded in the audit trail.</div>}
        <dl className="kv"><dt>Name</dt><dd>{c.name}</dd><dt>Mobile</dt><dd>{c.mobile}</dd><dt>Address</dt><dd>{c.address}</dd><dt>Ward</dt><dd>{c.ward}</dd><dt>Category</dt><dd>{c.category} · {c.tariff_group}</dd>
          <dt>Household size</dt><dd>{c.household_size}</dd><dt>Connected</dt><dd>{fmtDate(c.connection_date)}</dd><dt>Meter</dt><dd>{c.meter_serial}</dd><dt>DMA</dt><dd>{c.dma_id.replace('dma_jhs_', 'DMA-')}{c.sub_dma_id ? ' · ' + c.sub_dma_id.replace(/dma_jhs_(\d+)_(\w)/, 'SDMA-$1$2').toUpperCase() : ''}</dd></dl>
        <Text size="xsmall" className="text-ui-fg-muted">KYC documents are not stored in WMS (D-U4). {canEdit ? 'Changes to name, mobile or category go for approval.' : 'View only for your role.'}</Text></>}
    </Drawer.Body></Drawer.Content></Drawer>
}
