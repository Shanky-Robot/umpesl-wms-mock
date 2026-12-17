// WEB-M3-01 Meter register · WEB-M3-02 Meter detail · WEB-M3-09 Manual reading (photo, GPS, approval) · WEB-M3-07 Meter health.
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { LineChart } from '../shr/charts'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { fmtDate, fmtDateTime, fmtNum } from '../../lib/format'
import type { Screen } from '../../spec/registry'

const ST: Record<string, [string, string]> = { in_store: ['draft', 'In store'], installed: ['invited', 'Installed'], commissioned: ['pending', 'Commissioned'], active: ['active', 'Active'], not_reporting: ['pending', 'Not reporting'], faulty: ['failed', 'Faulty'], replaced: ['closed', 'Replaced'], retired: ['closed', 'Retired'] }
const LIFE = ['in_store', 'installed', 'commissioned', 'active', 'faulty', 'replaced', 'retired'] // TP-36 order
const short = (iso: string | null) => iso ? fmtDateTime(iso).slice(0, 5) + ' ' + fmtDateTime(iso).slice(11, 16) : '—'
const dmaLbl = (d: string | null) => d ? 'DMA-' + d.split('_')[2] : '—'
const subLbl = (d: string | null) => d ? d.split('_')[2] + d.split('_')[3]?.toUpperCase() : '—'
export function Meters({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { scope, perms } = useSession(); const [st, setSt] = useState(''); const [q, setQ] = useState('')
  const dma = scope.sub || scope.dma || ''
  const { data, error, loading } = useApi<any>(`/admin/wms/meters?limit=200${st ? '&status=' + st : ''}${dma ? '&dma=' + dma : ''}${q ? '&q=' + encodeURIComponent(q) : ''}`, [st, dma, q])
  const [sp] = useSearchParams(); const [sel, setSel] = useState<string | null>(sp.get('eui') || (screen.id === 'WEB-M3-02' ? '70B3D5E75E01A410' : null))
  const [man, setMan] = useState<string | null>(screen.id === 'WEB-M3-09' ? '70B3D5E75E01A410' : null)
  const s = data?.summary; const tot = data?.total_all || 1
  return (<Page id={screen.id === 'WEB-M3-09' ? 'WEB-M3-01' : screen.id} title="Meters" sub={data ? `${fmtNum(data.total_all)} meters in your scope · data up to 08-12-2026 06:00 IST · smart meters report twice a day` : '…'}
    actions={<>{perms?.menus.meters === 'E' && <Button size="small" variant="secondary" onClick={() => nav('/meters/web-m3-03')}>Bulk import</Button>}<Button size="small" variant="secondary" onClick={() => nav('/meters/web-m3-04')}>Installation mapping</Button><Button size="small" variant="secondary" onClick={() => nav('/meters/web-m3-07')}>Meter health</Button></>}>
    {error && <ErrorBanner e={error} />}
    {s && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 8 }}>
      <Kpi label="Active" value={fmtNum(s.active)} sub={(s.active / tot * 100).toFixed(1) + ' %'} /><Kpi label="Not reporting > 24 h" value={fmtNum(s.not_reporting)} sub={(s.not_reporting / tot * 100).toFixed(1) + ' %'} />
      <Kpi label="Faulty" value={fmtNum(s.faulty)} /><Kpi label="In store" value={fmtNum(s.in_store)} sub="spare, not installed" /></div>}
    {s && <div className="flex gap-1 mb-2" role="group" aria-label="Meter lifecycle (TP-36)" data-testid="meter-lifecycle" style={{ flexWrap: 'wrap', alignItems: 'center' }}><span className="subtle" style={{ fontSize: 12 }}>Lifecycle:</span>{LIFE.map((k, i) => <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{i > 0 && <span aria-hidden className="subtle">→</span>}<button className={'fpill ' + (st === k ? 'on' : '')} aria-pressed={st === k} onClick={() => setSt(st === k ? '' : k)}>{ST[k][1]} {fmtNum(s[k] ?? 0)}</button></span>)}</div>}
    {loading && !data && <Loading />}
    {data && <DataTable exportName="meters" search="Filter this page by DevEUI, serial, connection" onRow={(m: any) => setSel(m.dev_eui)}
      toolbarExtra={<input className="inp" aria-label="Search all meters" placeholder="Search all: DevEUI, serial, connection" style={{ width: 240 }} onKeyDown={e => e.key === 'Enter' && setQ((e.target as HTMLInputElement).value)} />}
      pills={Object.entries(ST).map(([k, [, l]]) => ({ label: l, active: st === k, onClick: () => setSt(st === k ? '' : k) }))}
      columns={[{ key: 'dev_eui', label: 'DevEUI', render: (m: any) => <span className="mono">{m.dev_eui}</span> }, { key: 'serial', label: 'Serial no.' }, { key: 'vendor', label: 'Vendor / model', wrap: true, text: (m: any) => m.vendor + ' · ' + m.model, render: (m: any) => `${m.vendor} · ${m.model}` }, { key: 'dn', label: 'DN' },
        { key: 'connection', label: 'Connection', render: (m: any) => m.connection || '—' }, { key: 'consumer', label: 'Consumer', wrap: true }, { key: 'dma_id', label: 'DMA', text: (m: any) => dmaLbl(m.dma_id), render: (m: any) => dmaLbl(m.dma_id) }, { key: 'sub_dma_id', label: 'Sub-DMA', text: (m: any) => subLbl(m.sub_dma_id), render: (m: any) => subLbl(m.sub_dma_id) },
        { key: 'installed', label: 'Installed', render: (m: any) => m.installed ? fmtDate(m.installed) : '—' }, { key: 'status', label: 'Status', text: (m: any) => ST[m.status][1], render: (m: any) => <Status v={ST[m.status][0]} label={ST[m.status][1]} /> },
        { key: 'last_read', label: 'Last read', render: (m: any) => short(m.last_read) }]} rows={data.data} />}
    <MeterDrawer id={sel} onClose={() => setSel(null)} onManual={() => { setMan(sel); setSel(null) }} />
    <ManualDrawer id={man} onClose={() => setMan(null)} />
  </Page>)
}
function MeterDrawer({ id, onClose, onManual }: { id: string | null; onClose: () => void; onManual: () => void }) {
  const { data, error } = useApi<any>(id ? `/admin/wms/meters/${id}` : null, [id]); const m = data?.meter; const c = data?.consumer; const [tab, setTab] = useState('Overview')
  const max = Math.max(0.01, ...(data?.daily || []).map((d: any) => d.m3 || 0))
  return <Drawer open={!!id} onOpenChange={o => !o && onClose()}><Drawer.Content data-screen-id="WEB-M3-02" style={{ maxWidth: 560 }}>
    <Drawer.Header><Drawer.Title>Meter {m?.dev_eui || ''}</Drawer.Title></Drawer.Header>
    <Drawer.Body className="overflow-y-auto flex flex-col gap-3">{error && <ErrorBanner e={error} />}{!m && !error && <Loading />}
      {m && <><div className="flex gap-2 items-center flex-wrap"><span>{m.vendor} {m.model} · DN {m.dn} · Serial {m.serial}</span><Status v={ST[m.status][0]} label={ST[m.status][1]} />{m.status === 'not_reporting' && <span className="subtle">since {short(m.last_read)}</span>}</div>
        <div className="flex gap-1">{['Overview', 'Events (3)', 'Status history'].map(t => <button key={t} className={'fpill ' + (tab === t ? 'on' : '')} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
        {tab === 'Overview' && <>
          {c && <><h3 className="h">Current connection</h3><dl className="kv"><dt>Connection</dt><dd>{c.consumer_no}</dd><dt>Consumer</dt><dd>{c.name}</dd><dt>Address</dt><dd>{c.address}</dd><dt>DMA</dt><dd>{dmaLbl(c.dma_id)}</dd><dt>Sub-DMA</dt><dd>{subLbl(c.sub_dma_id)}</dd><dt>Linked since</dt><dd>{fmtDate(m.installed)} · opening read 0.000 m³</dd><dt>Category</dt><dd>{c.category}</dd></dl></>}
          <h3 className="h">Battery and signal</h3><dl className="kv"><dt>Battery</dt><dd>{m.battery_v.toFixed(2)} V (range 3.0–3.6 V){m.battery_v < 3.2 ? ' · low' : ''}</dd><dt>Predicted battery left</dt><dd>~ {Math.round((m.battery_v - 3.0) / 0.6 * 70)} months (F-46)</dd><dt>Gateway</dt><dd>{m.gateway}{m.gateway === 'GW-JHS-09' ? ' · Off' : ' · On'}</dd></dl>
          <h3 className="h">Last 14 days – daily use (m³)</h3>
          <div role="img" aria-label="Daily use, last 14 days; gaps shown as missing" style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 110, borderBottom: '1px solid var(--border-base)' }}>
            {data.daily.map((d: any) => <div key={d.date} title={`${fmtDate(d.date)}: ${d.m3 === null ? 'missing' : d.m3 + ' m³'}`} style={{ flex: 1, height: d.m3 === null ? 100 : Math.max(2, d.m3 / max * 100), background: d.m3 === null ? 'repeating-linear-gradient(45deg,var(--border-base) 0 3px,transparent 3px 6px)' : 'var(--fg-interactive)', borderRadius: 2 }} />)}</div>
          <div className="subtle" style={{ fontSize: 11 }}>Hatched = missing (no reading), never shown as zero. Register {m.register_m3.toFixed(3)} m³ · avg {m.avg_day_m3} m³/day.</div>
          {data.manual && <div className="ban info" role="status">Manual reading {data.manual.value.toFixed(3)} m³ · {data.manual.status === 'pending' ? 'waiting for approval' : 'approved'}</div>}
        </>}
        {tab !== 'Overview' && <ul style={{ paddingLeft: 18, margin: 0 }}>{data.events.map((e: any) => <li key={e.at} style={{ margin: '4px 0' }}>{fmtDateTime(e.at)} · {e.text}</li>)}</ul>}
      </>}</Drawer.Body>
    <Drawer.Footer><Button size="small" variant="secondary" onClick={() => toast.info('Reassign / replace', { description: 'Opens WEB-M3-05 with closing and opening reads.' })}>Reassign / replace</Button><Button size="small" onClick={onManual}>Enter manual reading</Button></Drawer.Footer>
  </Drawer.Content></Drawer>
}
function ManualDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data } = useApi<any>(id ? `/admin/wms/meters/${id}` : null, [id]); const m = data?.meter
  const [v, setV] = useState(''); const [at, setAt] = useState('2026-12-09T10:40'); const [reason, setReason] = useState('Meter not reporting – gateway down'); const [photo, setPhoto] = useState(false); const [err, setErr] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false)
  const submit = async () => { setBusy(true); setErr({}); try { const r = await api<any>(`/admin/wms/meters/${id}/manual-readings`, { method: 'POST', body: { value: Number(v), read_at: new Date(at + ':00+05:30').toISOString(), reason, photo: photo ? 'IMG_2041.jpg' : undefined } }); toast.success('Submitted for approval', { description: `${r.approval_request.id} · a ULB Admin or Project Admin approves it.` }); onClose() }
    catch (e: any) { setErr({ [e.details?.field || 'form']: e.message }) } finally { setBusy(false) } }
  return <Drawer open={!!id} onOpenChange={o => !o && onClose()}><Drawer.Content data-screen-id="WEB-M3-09">
    <Drawer.Header><Drawer.Title>Manual reading – {id}</Drawer.Title></Drawer.Header>
    <Drawer.Body className="overflow-y-auto flex flex-col gap-3">
      {m && <div className="subtle">{m.connection} · last received {m.register_m3.toFixed(3)} m³ at {short(m.last_read)}</div>}
      <label className="fld"><span>Register reading (m³)</span><input className="inp" inputMode="decimal" value={v} onChange={e => setV(e.target.value)} aria-invalid={!!err.value} /><small className="subtle">Must be ≥ last accepted reading</small>{err.value && <small role="alert" className="text-ui-fg-error">{err.value}</small>}</label>
      <label className="fld"><span>Read at (IST)</span><input className="inp" type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /><small className="subtle">Not in the future</small>{err.read_at && <small role="alert" className="text-ui-fg-error">{err.read_at}</small>}</label>
      <label className="fld"><span>Reason</span><select className="inp" value={reason} onChange={e => setReason(e.target.value)}>{['Meter not reporting – gateway down', 'Meter faulty', 'Consumer dispute', 'Register check'].map(x => <option key={x}>{x}</option>)}</select></label>
      <div className="fld"><span>Evidence</span><div className="card" style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 8 }}>{photo ? <>Register photo · IMG_2041.jpg · GPS 25.4508, 78.5701 · ± 6 m · 9 m from meter point</> : <>Register photo (required)</>}<span style={{ flex: 1 }} /><Button size="small" variant="secondary" onClick={() => setPhoto(!photo)}>{photo ? 'Remove' : 'Attach photo'}</Button></div>{err.photo && <small role="alert" className="text-ui-fg-error">{err.photo}</small>}</div>
      {err.form && <div className="ban err" role="alert">{err.form}</div>}
      <div className="ban info">This reading will be shown as “manual” next to received readings and used only after approval.</div>
    </Drawer.Body>
    <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" isLoading={busy} onClick={submit}>Submit for approval</Button></Drawer.Footer></Drawer.Content></Drawer>
}
/** TP-21: months of battery left from the payload voltage (linear wear, 0.012 V a month to the 3.05 V cut-off). */
export const batteryMonths = (v: number) => Math.max(0, Math.round((v - 3.05) / 0.012))
const tamperOf = (x: any) => x.vendor === 'Xylem' ? (x.tamper ? 'Tamper event' : 'No tamper') : x.vendor === 'Baylan' ? 'No tamper' : 'Not sent by vendor'
export function MeterHealth({ screen }: { screen: Screen }) {
  const { data, error, loading } = useApi<any>('/admin/wms/meters/health'); const [issue, setIssue] = useState('')
  const rows = (data?.issues || []).filter((x: any) => !issue || x.issue.startsWith(issue))
  return <Page id={screen.id} title="Meter health" sub={`Daily check 07:00 IST · smart-meter data up to ${data ? fmtDateTime(data.data_up_to) : '…'} (batch, not live)`}
    banner={data?.late ? <div className="ban warn" role="status" style={{ margin: '12px 24px 0' }} data-testid="late-meter"><b>Late meter data:</b> the vendor batch expected at {data.expected_batch} has not arrived. Latest data is from {fmtDateTime(data.data_up_to)}; consumption and NRW for today are estimated until it arrives.</div> : undefined}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 8 }}>{data.total != null && <><Kpi label="Meters in scope" value={fmtNum(data.total)} /><Kpi label="Reporting" value={fmtNum(data.reporting)} sub={`${fmtNum(data.reporting / (data.total || 1) * 100, 1)} % · last batch`} /></>}<Kpi label="Not reporting > 24 h" value={fmtNum(data.not_reporting)} /><Kpi label="Low battery (< 3.2 V)" value={fmtNum(data.low_battery)} /><Kpi label="Events today" value={data.events_today} sub="leakage 9 · no water 14" /><Kpi label="Gateways down" value={`${data.gateways_down} of ${data.gateways}`} sub="GW-JHS-09" /></div>
      {data.reporting_days && <div className="card" style={{ padding: 16, marginBottom: 12 }}><LineChart title={`Meters reporting per day, % (${fmtNum(data.reporting)} of ${fmtNum(data.total)} meters reported in the last batch)`} labels={data.reporting_days.map((x: any) => x.day)} series={[{ name: 'Meters reporting %', values: data.reporting_days.map((x: any) => x.pct) }]} refs={[{ y: data.completeness_min, label: `Completeness ${data.completeness_min} %`, tone: 'limit' }]} unit="%" dec={1} height={150} /></div>}
      <DataTable exportName="meter-health" search="Search DevEUI or connection" pills={['Not reporting', 'Low battery', 'Faulty'].map(i => ({ label: 'Issue: ' + i, active: issue === i, onClick: () => setIssue(issue === i ? '' : i) }))}
        columns={[{ key: 'dev_eui', label: 'DevEUI', render: (x: any) => <span className="mono">{x.dev_eui}</span> }, { key: 'connection', label: 'Connection' }, { key: 'dma_id', label: 'DMA', render: (x: any) => dmaLbl(x.dma_id) }, { key: 'issue', label: 'Issue', render: (x: any) => <Status v={x.issue.startsWith('Low') ? 'pending' : 'failed'} label={x.issue} /> },
          { key: 'since', label: 'Since', render: (x: any) => short(x.since) }, { key: 'battery_v', label: 'Battery', text: (x: any) => x.battery_v.toFixed(2) + ' V', render: (x: any) => <span className="bat"><span className={'sla-b ' + (x.battery_v < 3.2 ? 'sla-bad' : x.battery_v < 3.35 ? 'sla-warn' : 'sla-ok')} aria-hidden><i style={{ width: Math.max(4, Math.min(100, (x.battery_v - 3.0) / 0.6 * 100)) + '%' }} /></span>{x.battery_v.toFixed(2)} V</span> }, { key: 'life', label: 'Battery left (est.)', text: (x: any) => batteryMonths(x.battery_v) + ' months', render: (x: any) => <span title="TP-21: predicted from the voltage in the meter payload; cut-off 3.05 V">{batteryMonths(x.battery_v)} months</span> },
          { key: 'tamper', label: 'Tamper', text: (x: any) => tamperOf(x), render: (x: any) => <span title="M3-07: shown only for vendors whose payload has a tamper flag; Ripple sends none (S50)" className="subtle">{tamperOf(x)}</span> }, { key: 'gateway', label: 'Gateway' },
          { key: 'act', label: '', render: () => <button className="lnk" onClick={e => { e.stopPropagation(); toast.success('Fault reported', { description: 'Sent to the Field Engineer queue for this DMA.' }) }}>Report fault</button> }]} rows={rows} />
      <h3 className="h" style={{ marginTop: 16 }}>Gateways (M3-06)</h3>
      <table className="t sm" data-testid="gateways"><thead><tr><th>Gateway</th><th>Site</th><th>Meters</th><th>Last packet</th><th>State</th><th>Link</th></tr></thead><tbody>{data.gateway_list.map((g: any, i: number) => <tr key={g.id}><td className="mono">{g.id}</td><td>{g.site}</td><td>{fmtNum(g.meters)}</td><td>{fmtDateTime(g.last_packet)}</td><td><Status v={g.state === 'down' ? 'failed' : 'ok'} label={g.state === 'down' ? 'Off' : 'On'} /></td><td>{g.state === 'down' ? <span className="subtle" title="ConnectionType is null when the gateway reports Off (M3-06)">—</span> : i % 3 === 2 ? 'Cellular' : 'Ethernet'}</td></tr>)}</tbody></table></>}
  </Page>
}
