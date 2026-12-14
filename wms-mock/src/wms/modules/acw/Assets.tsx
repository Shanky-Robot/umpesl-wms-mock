// WEB-M7-01 Asset registry · WEB-M7-02 Asset detail (condition, maintenance and spares are Expansion tabs).
import { EquipmentPanel } from '../inst/Equipment'
import { SiteGraphs } from '../inst/Pages'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner, useUlbQ, ExpButton } from '../shr/kit'
import { api } from '../../lib/api'
import { fmtDate, fmtTime, fmtNum } from '../../lib/format'
import { now } from '@mock/db'
import type { Screen } from '../../spec/registry'

const TYPES = ['Pump', 'Valve', 'Tank (OHT)', 'Flow meter', 'Pressure transmitter', 'PLC panel', 'Tubewell', 'Pipe segment']
export const assetLink = (id: string) => `/assets/web-m7-02?id=${id}`
const cond = (c: string | null) => c ? <Status v={c === 'Good' ? 'ok' : c === 'Poor' ? 'critical' : 'pending'} label={c} /> : <>—</>

export function AssetRegistry({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const [f, setF] = useState({ q: '', type: '', dma: '', condition: '', live: false })
  const qs = `${uq}&limit=200&q=${encodeURIComponent(f.q)}&type=${encodeURIComponent(f.type)}&dma=${f.dma}&condition=${encodeURIComponent(f.condition)}&live=${f.live ? 1 : ''}`
  const { data, error, reload } = useApi<any>(`/admin/wms/assets?${qs}`, [qs]); const [open, setOpen] = useState(false); const [n, setN] = useState<any>({ type: 'Valve', name: '', dma_id: '', installed: 2026, site: '' }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Asset registry">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const add = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/assets?${uq}`, { body: n }); toast.success(`${r.asset.id} added`); setOpen(false); nav(assetLink(r.asset.id)) } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Asset registry" sub={`${data.ulb_name} · ${fmtNum(data.total_all)} assets`}
    actions={data.can_edit && <><Button size="small" variant="secondary" onClick={() => toast.info('Asset import', { description: 'Upload a CSV with the asset template (Demo build: no file is read).' })}>Import</Button><Button size="small" onClick={() => setOpen(true)}>Add asset</Button></>}>
    <div className="dt-tb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <input className="inp" aria-label="Search asset ID or name" placeholder="Search asset ID or name" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} style={{ width: 240 }} />
      <select className="inp" aria-label="Type" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="">Type: all</option>{data.types.map((t: string) => <option key={t}>{t}</option>)}</select>
      <select className="inp" aria-label="DMA" value={f.dma} onChange={e => setF({ ...f, dma: e.target.value })}><option value="">DMA: all</option>{data.dmas.map((d: any) => <option key={d.id} value={d.id}>{d.code}</option>)}</select>
      <select className="inp" aria-label="Condition" value={f.condition} onChange={e => setF({ ...f, condition: e.target.value })}><option value="">Condition: all</option>{data.conditions.map((c: string) => <option key={c}>{c}</option>)}</select>
      <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={f.live} onChange={e => setF({ ...f, live: e.target.checked })} /> Has live tags</label>
    </div>
    <DataTable exportName="assets" rows={data.data} onRow={(r: any) => nav(assetLink(r.id))} empty="No assets match these filters."
      columns={[{ key: 'id', label: 'Asset ID', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'type', label: 'Type' }, { key: 'name', label: 'Name' }, { key: 'site', label: 'Site / DMA' }, { key: 'installed', label: 'Installed' },
        { key: 'tags', label: 'Live tags', text: (r: any) => String(r.tags.length), render: (r: any) => r.tags.length }, { key: 'condition', label: 'Condition', text: (r: any) => r.condition || '—', render: (r: any) => cond(r.condition) }, { key: 'status', label: 'Status' }]} />
    {data.count > data.data.length && <div className="subtle" style={{ fontSize: 12 }}>Showing the first {data.data.length} of {fmtNum(data.count)} matches. Narrow with the filters.</div>}
    <Drawer open={open} onOpenChange={setOpen}><Drawer.Content><Drawer.Header><Drawer.Title>Add asset</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>Type</span><select className="inp" value={n.type} onChange={e => setN({ ...n, type: e.target.value })}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
        <label className="fld"><span>Name</span><input className="inp" value={n.name} onChange={e => setN({ ...n, name: e.target.value })} placeholder="e.g. V-03-0140 · DN 150" /></label>
        <label className="fld"><span>DMA</span><select className="inp" value={n.dma_id} onChange={e => setN({ ...n, dma_id: e.target.value })}><option value="">None (plant or source)</option>{data.dmas.map((d: any) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
        <label className="fld"><span>Site</span><input className="inp" value={n.site} onChange={e => setN({ ...n, site: e.target.value })} placeholder="Defaults to the DMA" /></label>
        <label className="fld"><span>Installed (year)</span><input className="inp" inputMode="numeric" value={n.installed} onChange={e => setN({ ...n, installed: Number(e.target.value) })} /></label>
        {err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body><Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={add}>Add asset</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function AssetDetail({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [sp] = useSearchParams(); const id = sp.get('id') || 'AST-PMP-0041'; const { data, error } = useApi<any>(`/admin/wms/assets/${id}`, [id]); const [tab, setTab] = useState('overview')
  if (!data) return <Page id={screen.id} title="Asset">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const a = data; const exp = ['condition', 'maintenance', 'spares']
  const tabs: [string, string][] = [['overview', 'Overview'], ['graphs', 'Graphs'], ['tags', `Live tags (${a.tags.length})`], ['alarms', `Alarms (${a.alarms.length})`], ['documents', 'Documents'], ['condition', 'Condition'], ['maintenance', 'Maintenance'], ['spares', 'Spares']]
  return <Page id={screen.id} title={`${a.name} · ${a.site}`} sub={`${a.id} · ${a.type} · in service since ${a.installed}`}
    actions={<><Button size="small" variant="secondary" onClick={() => nav('/m/operator/09')}>Report fault</Button><ExpButton label="Raise work order" to={`/work-orders?from=${a.id}`} /></>}>
    <div role="tablist" className="tabs" style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--border)', marginBottom: 12, flexWrap: 'wrap' }}>
      {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={'tab ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{l}{exp.includes(k) && <> <span className="exptag">EXP</span></>}</button>)}</div>
    {tab === 'overview' && <div className="g2">
      <div className="card" style={{ padding: 16 }}><h3 className="h">Identity</h3><dl className="kv"><dt>Make / model</dt><dd>{a.make || '—'}</dd><dt>Rated</dt><dd>{a.rated || '—'}</dd><dt>Serial</dt><dd>{a.serial || '—'}</dd><dt>Site</dt><dd>{a.site}{a.dma_code !== '—' ? ` · ${a.dma_code}` : ''}</dd><dt>GIS</dt><dd>{a.gis ? <button className="lnk" onClick={() => nav('/gis')}>{a.gis}</button> : '—'}</dd><dt>Status</dt><dd>{a.status}</dd></dl></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Live ({fmtTime(now())})</h3>{a.live.length ? <dl className="kv">{a.live.slice(0, 6).map((t: any) => <span key={t.tag} style={{ display: 'contents' }}><dt>{t.tag}</dt><dd>{t.value === null ? '— (not in demo telemetry, OP-41)' : `${fmtNum(t.value, 1)} ${t.unit}`}</dd></span>)}</dl> : <div className="subtle">No live tags on this asset.</div>}
        {a.type === 'Pump' && <Button size="small" variant="secondary" style={{ marginTop: 8 }} onClick={() => nav('/scada/sites/TW3?ov=pump')}>Open pump card</Button>}</div>
    </div>}
    {tab === 'tags' && <table className="t"><thead><tr><th>Tag</th><th>Value</th></tr></thead><tbody>{a.live.length ? a.live.map((t: any) => <tr key={t.tag}><td className="mono">{t.tag}</td><td>{t.value === null ? '—' : `${fmtNum(t.value, 1)} ${t.unit}`}</td></tr>) : <tr><td colSpan={2}>No tags.</td></tr>}</tbody></table>}
    {tab === 'alarms' && <table className="t"><thead><tr><th>Alarm</th><th>Rule</th><th>Priority</th><th>Raised</th><th>State</th></tr></thead><tbody>{a.alarms.length ? a.alarms.map((x: any) => <tr key={x.id} className="cl" tabIndex={0} onClick={() => nav(`/alarms/web-m6-02?id=${x.id}`)}><td className="mono">{x.id}</td><td>{x.rule}</td><td>{x.priority}</td><td>{fmtDate(x.raised_at)} {fmtTime(x.raised_at)}</td><td>{x.closed ? 'Closed' : 'Open'}</td></tr>) : <tr><td colSpan={5}>No alarms on this asset's tags.</td></tr>}</tbody></table>}
    {tab === 'graphs' && (a.type === 'Pump' ? <><div className="subtle" style={{ marginBottom: 8 }}>Electrical equipment card (W-14, M7-02): Live, Simulated and Datasheet graphs. This pump has no electrical datasheet yet (Jhansi), so the Datasheet graph shows its placeholder.</div><EquipmentPanel id="JHS-P1" /></> : <SiteGraphs site="TW3" ulb="ulb_jhs" title={`Instrument graphs · ${a.site}`} />)}
    {tab === 'documents' && <div className="card" style={{ padding: 16 }}><div className="subtle">Datasheet and as-built drawing (Demo build: file names only).</div><ul><li>{a.id}-datasheet.pdf</li><li>{a.id}-asbuilt.pdf</li></ul></div>}
    {exp.includes(tab) && <div className="card" style={{ padding: 16 }}>{a.expansion ? <>
      {tab === 'condition' && <dl className="kv"><dt>Condition</dt><dd>{a.condition || 'Not assessed'}</dd><dt>Last assessed</dt><dd>05-12-2026 (WO-JHS-0024)</dd></dl>}
      {tab === 'maintenance' && (a.work.length ? <table className="t"><thead><tr><th>WO</th><th>Title</th><th>Due</th><th>Status</th></tr></thead><tbody>{a.work.map((w: any) => <tr key={w.id} className="cl" tabIndex={0} onClick={() => nav(`/work-orders/web-m7-11?id=${w.id}`)}><td className="mono">{w.id}</td><td>{w.title}</td><td>{fmtDate(w.due)}</td><td>{w.status.replace('_', ' ')}</td></tr>)}</tbody></table> : <div className="subtle">No work orders on this asset yet.</div>)}
      {tab === 'spares' && <button className="lnk" onClick={() => nav('/work-orders/web-m7-14')}>Open spares and stock</button>}
    </> : <div className="ban info">Condition and maintenance history are Phase 1 Expansion (TP-08, TP-42) and are off for this ULB. In the MVP the asset page shows identity, live tags and alarms only.</div>}</div>}
  </Page>
}
