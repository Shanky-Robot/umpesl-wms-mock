// Phase 1 Expansion: WEB-M7-10 work orders · 11 detail and verification · 12 WO types · 13 PM calendar · 14 spares · 15 predictive alerts.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner, useUlbQ, useScopeQ, scopeName } from '../shr/kit'
import { useSession } from '../../auth/session'
import { LineChart } from '../shr/charts'
import { api } from '../../lib/api'
import { fmtDate } from '../../lib/format'
import { now } from '@mock/db'
import type { Screen } from '../../spec/registry'

const WST: Record<string, [string, string]> = { assigned: ['invited', 'Assigned'], in_progress: ['pending', 'In progress'], done: ['acknowledged', 'Done – verify'], verified: ['resolved', 'Verified'], rejected: ['rejected', 'Sent back'] }
const woLink = (id: string) => `/work-orders/web-m7-11?id=${id}`
const ExpTitle = ({ t }: { t: string }) => <>{t} <span className="exptag">EXP</span></>
/** Expansion screens: banner when Phase 1 Expansion is off for the ULB (the data stays hidden). */
function OffBanner({ name }: { name: string }) { return <div className="ban info">{name} is Phase 1 Expansion and is off for {''}this ULB. Turn it on in Demo controls › Feature flags.</div> }
function useWo() { const uq = useScopeQ(); return { uq, ...useApi<any>(`/admin/wms/work-orders?${uq}`, [uq]) } }

export function WorkOrders({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [sp, setSp] = useSearchParams(); const { uq, data, error } = useWo(); const { scope } = useSession(); const scopeLabel = scopeName(scope); const [st, setSt] = useState('open'); const [type, setType] = useState('')
  const from = sp.get('from'); const [open, setOpen] = useState(false); const [f, setF] = useState<any>({}); const [err, setErr] = useState('')
  useEffect(() => { if (from && data?.can_create) { setF({ title: from.startsWith('ALM') ? 'Check alarm cause' : from.startsWith('FLT') ? 'Repair reported fault' : from.startsWith('CMP') ? 'Attend complaint' : from.startsWith('LE') ? 'Repair leak' : 'Maintenance', asset: from.startsWith('AST') ? from : '', type: 'Corrective', wo_type: '', assignee: data.fes[0], due: new Date(now() + 86400e3).toISOString().slice(0, 10), source: from }); setOpen(true) } }, [from, data?.can_create])
  if (!data) return <Page id={screen.id} title={<ExpTitle t="Work orders" />}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const rows = data.data.filter((r: any) => (st === 'all' || (st === 'open' ? ['assigned', 'in_progress', 'done'].includes(r.status) : r.status === st)) && (!type || r.type === type))
  const create = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/work-orders?${uq}`, { body: f }); toast.success(`${r.work_order.id} raised`, { description: `Assigned to ${r.work_order.assignee}` }); setOpen(false); setSp({}); nav(woLink(r.work_order.id)) } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title={<ExpTitle t="Work orders" />} sub={`Expansion · ${data.scoped ? scopeLabel : data.ulb_name} · ${data.data.filter((r: any) => ['assigned', 'in_progress', 'done'].includes(r.status)).length} open · DMA from the work order's scope path (its complaint, fault, loss event or asset)`}
    actions={data.expansion && data.can_create && <Button size="small" onClick={() => { setF({ title: '', asset: '', type: 'Corrective', wo_type: '', assignee: data.fes[0], due: new Date(now() + 86400e3).toISOString().slice(0, 10) }); setOpen(true) }}>New work order</Button>}>
    {!data.expansion ? <OffBanner name="Work orders" /> : <DataTable exportName="work-orders" search="Search" rows={rows} onRow={(r: any) => nav(woLink(r.id))}
      pills={[['open', 'Open'], ['verified', 'Verified'], ['all', 'All']].map(([v, l]) => ({ label: 'Status: ' + l, active: st === v, onClick: () => setSt(v) }))}
      toolbarExtra={<select className="inp" aria-label="Type" value={type} onChange={e => setType(e.target.value)}><option value="">Type: all</option><option>Corrective</option><option>Preventive</option></select>}
      columns={[{ key: 'id', label: 'WO', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'title', label: 'Title', wrap: true }, { key: 'asset', label: 'Asset', wrap: true, text: (r: any) => r.asset_label, render: (r: any) => r.asset_label }, { key: 'dma', label: 'DMA', text: (r: any) => r.dma_id || '', render: (r: any) => r.dma_id ? 'DMA-' + r.dma_id.split('_')[2] + (r.sub_dma_id ? ' · ' + r.sub_dma_id.split('_')[3].toUpperCase() : '') : <span className="txt s">ULB-level</span> }, { key: 'type', label: 'Type' }, { key: 'assignee', label: 'Assignee' },
        { key: 'due', label: 'Due', text: (r: any) => fmtDate(r.due), render: (r: any) => fmtDate(r.due).slice(0, 5) }, { key: 'status', label: 'Status', text: (r: any) => WST[r.status][1], render: (r: any) => <Status v={WST[r.status][0]} label={WST[r.status][1]} /> }]} />}
    <Drawer open={open} onOpenChange={o => { setOpen(o); if (!o && from) setSp({}) }}><Drawer.Content><Drawer.Header><Drawer.Title>New work order{f.source ? ` from ${f.source}` : ''}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>Title</span><input className="inp" value={f.title || ''} onChange={e => setF({ ...f, title: e.target.value })} /></label>
        <label className="fld"><span>Asset</span><input className="inp" value={f.asset || ''} onChange={e => setF({ ...f, asset: e.target.value })} placeholder="Asset ID, pipe or meter" /></label>
        <label className="fld"><span>Type</span><select className="inp" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option>Corrective</option><option>Preventive</option></select></label>
        <label className="fld"><span>Checklist template</span><select className="inp" value={f.wo_type} onChange={e => setF({ ...f, wo_type: e.target.value })}><option value="">Basic (on site, work done, photo)</option>{data.types.map((t: any) => <option key={t.type}>{t.type}</option>)}</select></label>
        <label className="fld"><span>Assignee</span><select className="inp" value={f.assignee} onChange={e => setF({ ...f, assignee: e.target.value })}>{data.fes.map((x: string) => <option key={x}>{x}</option>)}</select></label>
        <label className="fld"><span>Due</span><input className="inp" type="date" value={f.due || ''} onChange={e => setF({ ...f, due: e.target.value })} /></label>
        {err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body><Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={create}>Raise work order</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function WorkOrderDetail({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [sp] = useSearchParams(); const id = sp.get('id') || 'WO-JHS-0024'; const { data, error, reload } = useApi<any>(`/admin/wms/work-orders/${id}`, [id]); const [rej, setRej] = useState(false); const [note, setNote] = useState(''); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title={<ExpTitle t="Work order" />}>{error ? (error.status === 403 ? <OffBanner name="Work orders" /> : <ErrorBanner e={error} />) : <Loading />}</Page>
  const w = data; const done = w.checklist.filter((c: any) => c.done).length
  // R-02: the assigned field engineer works the order here too (same API as the operator app, APP-OP-19/20).
  const field = async (a: string, b: any, m?: string) => { setErr(''); try { await api(`/admin/wms/work-orders/${w.id}/${a}`, { body: b }); if (m) toast.success(m); reload() } catch (e: any) { setErr(e.message) } }
  const ready = done === w.checklist.length && w.evidence.before && w.evidence.after && w.evidence.gps
  const act = async (a: string, m: string) => { setErr(''); try { await api(`/admin/wms/work-orders/${w.id}/${a}`, { body: { note } }); toast.success(m); setRej(false); setNote(''); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title={<ExpTitle t={`${w.id} · ${w.title}`} />} sub={<><Status v={WST[w.status][0]} label={WST[w.status][1]} /> · {w.type} · {w.assignee} · due {fmtDate(w.due)}{w.source ? <> · from <button className="lnk" onClick={() => nav(w.source.startsWith('LE') ? `/water-balance/loss-events/web-m5-06?id=${w.source}` : w.source.startsWith('FLT') ? `/complaints/web-m7-09?id=${w.source}` : w.source.startsWith('CMP') ? `/complaints/web-m7-04?id=${w.source}` : w.source.startsWith('ALM') ? `/alarms/web-m6-02?id=${w.source}` : `/assets/web-m7-02?id=${w.source}`)}>{w.source}</button></> : ''}</>}
    actions={w.can_work ? <>{w.status === 'assigned' && <Button size="small" variant="secondary" onClick={() => field('start', {}, 'Work started on site')}>Start work</Button>}<Button size="small" disabled={!ready} title={ready ? undefined : 'Tick every step and add before and after photos and GPS first'} onClick={() => field('complete', {}, 'Marked done · sent for verification')} data-testid="wo-complete">Mark done</Button></> : w.can_verify && <><Button size="small" variant="secondary" onClick={() => setRej(true)}>Reject</Button><Button size="small" onClick={() => act('verify', 'Verified and closed')}>Verify and close</Button></>}>
    {rej && <div className="card" style={{ padding: 16, marginBottom: 12, display: 'flex', gap: 8, alignItems: 'end' }}><label className="fld" style={{ flex: 1, margin: 0 }}><span>What must be redone</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} /></label><Button size="small" onClick={() => act('reject', 'Sent back to field engineer')}>Send back</Button><Button size="small" variant="transparent" onClick={() => setRej(false)}>Cancel</Button></div>}
    {err && <div className="ban err" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><h3 className="h">Checklist ({done}/{w.checklist.length})</h3><ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>{w.checklist.map((c: any) => <li key={c.item}>{w.can_work ? <label className="wo-chk"><input type="checkbox" checked={!!c.done} onChange={e => field('check', { item: c.item, done: e.target.checked })} /> {c.item}</label> : <>{c.done ? '☑' : '☐'} {c.item}</>}</li>)}</ul></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Evidence</h3><dl className="kv"><dt>Photos</dt><dd>{w.evidence.before ? 'Before ✓' : 'Before —'} · {w.evidence.after ? 'After ✓' : 'After —'}</dd><dt>GPS</dt><dd>{w.evidence.gps || '—'}</dd><dt>Spares</dt><dd>{w.evidence.spares || '—'}</dd><dt>Time on site</dt><dd>{w.evidence.time_on_site || '—'}</dd></dl>
        {w.can_work && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {!w.evidence.before && <Button size="small" variant="secondary" onClick={() => field('evidence', { before: 'IMG_before.jpg' }, 'Before photo added (demo)')}>Add before photo</Button>}
          {!w.evidence.after && <Button size="small" variant="secondary" onClick={() => field('evidence', { after: 'IMG_after.jpg' }, 'After photo added (demo)')}>Add after photo</Button>}
          {!w.evidence.gps && <Button size="small" variant="secondary" onClick={() => field('evidence', { gps: '25.4484, 78.5685 · 12 m from asset' }, 'GPS position captured (demo)')}>Capture GPS</Button>}</div>}
        {w.events.length > 0 && <><h3 className="h" style={{ marginTop: 12 }}>History</h3><ol className="tl">{w.events.map((e: any, i: number) => <li key={i}><time>{fmtDate(e.at).slice(0, 5)}</time><span>{e.what}{e.who ? ` · ${e.who}` : ''}</span></li>)}</ol></>}</div>
    </div>
  </Page>
}

export function WorkOrderTypes({ screen }: { screen: Screen }) {
  const { data, error } = useWo()
  if (!data) return <Page id={screen.id} title={<ExpTitle t="Work order types" />}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  return <Page id={screen.id} title={<ExpTitle t="Work order types" />} sub="Expansion · checklist steps, mandatory photos and GPS check per type">
    {!data.expansion ? <OffBanner name="Work order types" /> : <table className="t"><thead><tr><th>Type</th><th>Checklist steps</th><th>Before/after photo</th><th>GPS within</th><th>Verify by</th></tr></thead>
      <tbody>{data.types.map((t: any) => <tr key={t.type}><td>{t.type}</td><td title={t.steps.join(' · ')}>{t.steps.length}</td><td>{t.photo ? 'Yes' : 'No'}</td><td>{t.gps_m} m</td><td>{t.verify}</td></tr>)}</tbody></table>}
  </Page>
}

export function PmCalendar({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { data, error } = useWo()
  if (!data) return <Page id={screen.id} title={<ExpTitle t="Preventive maintenance" />}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const days = Array.from({ length: 31 }, (_, i) => i + 1); const jobs = (d: number) => data.pm.filter((p: any) => p.every ? (d - p.first) % p.every === 0 && d >= p.first : d === p.first)
  return <Page id={screen.id} title={<ExpTitle t="Preventive maintenance – December 2026" />} sub="Expansion · planned jobs for pumps, tanks and instruments">
    {!data.expansion ? <OffBanner name="Preventive maintenance" /> : <div className="cal" role="grid" aria-label="December 2026">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="calh" role="columnheader">{d}</div>)}
      <div className="cald empty" />{days.map(d => <div key={d} className={'cald' + (d === 9 ? ' today' : '')} role="gridcell" aria-current={d === 9 ? 'date' : undefined}><b>{d}{d === 9 ? ' · Today' : ''}</b>{jobs(d).map((j: any) => <button key={j.title} className="calj" onClick={() => nav(`/assets/web-m7-02?id=${j.asset}`)}>{j.title}</button>)}</div>)}</div>}
  </Page>
}

export function Spares({ screen }: { screen: Screen }) {
  const { data, error } = useWo()
  if (!data) return <Page id={screen.id} title={<ExpTitle t="Spares and stock" />}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  return <Page id={screen.id} title={<ExpTitle t="Spares and stock" />} sub={`Expansion · ${data.ulb_name} store`}>
    {!data.expansion ? <OffBanner name="Spares and stock" /> : <DataTable exportName="spares" rows={data.spares} rowKey={(r: any) => r.item} columns={[{ key: 'item', label: 'Item' }, { key: 'unit', label: 'Unit' }, { key: 'stock', label: 'In stock' }, { key: 'min', label: 'Min' },
      { key: 'st', label: 'Status', text: (r: any) => r.stock < r.min ? 'Low' : 'OK', render: (r: any) => r.stock < r.min ? <Status v="critical" label="⚠ Low" /> : <Status v="ok" label="OK" /> }]} />}
  </Page>
}

export function Predictive({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { data, error } = useWo()
  if (!data) return <Page id={screen.id} title={<ExpTitle t="Predictive maintenance alerts" />}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const p = data.predict.find((x: any) => x.series)
  return <Page id={screen.id} title={<ExpTitle t="Predictive maintenance alerts" />} sub="Expansion · pumps drifting from their baseline">
    {!data.expansion ? <OffBanner name="Predictive maintenance" /> : <>
      <DataTable rows={data.predict} rowKey={(r: any) => r.asset + r.signal} onRow={(r: any) => nav(`/assets/web-m7-02?id=${r.asset_id}`)} columns={[{ key: 'asset', label: 'Asset' }, { key: 'signal', label: 'Signal' }, { key: 'drift', label: 'Drift' }, { key: 'since', label: 'Since', render: (r: any) => fmtDate(r.since).slice(0, 5) },
        { key: 'risk', label: 'Risk', render: (r: any) => <Status v={r.risk === 'High' ? 'critical' : 'pending'} label={r.risk} /> }]} />
      {p && <div className="card" style={{ padding: 16, marginTop: 12 }}><LineChart title={`${p.asset} efficiency vs baseline (%)`} labels={p.series.actual.map((_: number, i: number) => fmtDate(Date.UTC(2026, 10, 9 + i * 2.5)).slice(0, 5))} series={[{ name: 'Actual', values: p.series.actual }]} refs={[{ y: p.series.baseline, label: `Baseline ${p.series.baseline} %`, tone: 'target' }]} unit="%" dec={0} /></div>}
    </>}
  </Page>
}
