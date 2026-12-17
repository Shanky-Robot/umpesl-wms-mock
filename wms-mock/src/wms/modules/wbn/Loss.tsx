// WEB-M5-05 Loss events · WEB-M5-06 Loss event detail · WEB-M5-08 Tank time-to-empty.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ, useScopeQ, ExpButton } from '../shr/kit'
import { LineChart } from '../shr/charts'
import { api } from '../../lib/api'
import { fmtDateTime, fmtNum, fmtTime, fmtDate } from '../../lib/format'
import { now } from '@mock/db'
import type { Screen } from '../../spec/registry'

const ST: Record<string, [string, string]> = { open: ['open', 'Open'], repair_pending: ['pending', 'Repair pending'], closed: ['closed', 'Closed'] }
const short = (iso: string) => fmtDate(iso).slice(0, 5) + ' ' + fmtTime(iso)
/** datetime-local value in IST for an epoch. */
const localIst = (ms: number) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 16)
const fromLocalIst = (v: string) => new Date(Date.parse(v + ':00Z') - 5.5 * 3600e3).toISOString()

export function LossEvents({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useScopeQ(); const { data, error, reload } = useApi<any>(`/admin/wms/loss-events?${uq}`, [uq]); const dmas = useApi<any>(`/admin/wms/balances?${uq}`, [uq])
  const [st, setSt] = useState('open'); const [type, setType] = useState(''); const [open, setOpen] = useState(false)
  const [f, setF] = useState<any>({ dma_id: '', type: 'Leak', detected_at: localIst(now()), source: 'Field survey', location: '', excess_m3h: '' }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Loss events">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const rows = data.data.filter((r: any) => (st === 'all' || (st === 'open' ? r.status !== 'closed' : r.status === st)) && (!type || r.type === type))
  const create = async () => { setErr(''); try { const r = await api<any>('/admin/wms/loss-events', { body: { ...f, detected_at: fromLocalIst(f.detected_at), excess_m3h: Number(f.excess_m3h) || 0 } }); toast.success('Loss event recorded', { description: r.loss_event.id }); setOpen(false); nav(`/water-balance/loss-events/web-m5-06?id=${r.loss_event.id}`) } catch (e: any) { setErr(e.message) } }
  const closed = data.by_type.filter((t: any) => t.m3 > 0)
  return <Page id={screen.id} title="Loss events" sub={`${data.data.length} events · December 2026 · lost volume from flow data between detection and isolation (F-16)`}
    actions={data.can_edit && <Button size="small" onClick={() => { setF({ ...f, dma_id: dmas.data?.data[0]?.dma_id || '' }); setOpen(true) }}>New loss event</Button>}>
    <div className="kpis">
      <Kpi label="Open or repair pending" value={data.data.filter((r: any) => r.status !== 'closed').length} />
      <Kpi label="Lost volume (closed, Dec)" value={<>{fmtNum(data.data.filter((r: any) => r.status === 'closed').reduce((a: number, r: any) => a + r.lost.m3, 0))} <u>m³</u></>} />
      <Kpi label="Loss cost (closed, Dec)" value={data.rate ? '₹ ' + fmtNum(data.data.filter((r: any) => r.status === 'closed').reduce((a: number, r: any) => a + (r.cost || 0), 0)) : '—'} sub={data.rate ? `at ₹ ${data.rate}/kL` : 'No cost rate entered'} />
      <Kpi label="Real / apparent losses (closed)" value={<>{fmtNum(closed.filter((t: any) => !['Theft', 'Meter error', 'Unknown'].includes(t.type)).reduce((a: number, t: any) => a + t.m3, 0))} / {fmtNum(closed.filter((t: any) => ['Theft', 'Meter error'].includes(t.type)).reduce((a: number, t: any) => a + t.m3, 0))} <u>m³</u></>} sub={closed.map((t: any) => `${t.type} ${fmtNum(t.m3)}`).join(' · ')} />
    </div>
    <DataTable exportName="loss-events" search="Search event" onRow={(r: any) => nav(`/water-balance/loss-events/web-m5-06?id=${r.id}`)} rows={rows}
      pills={[['open', 'Open'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => ({ label: 'Status: ' + l, active: st === k, onClick: () => setSt(k) }))}
      toolbarExtra={<select className="inp" aria-label="Type" value={type} onChange={e => setType(e.target.value)}><option value="">Type: all</option>{data.types.map((t: string) => <option key={t}>{t}</option>)}</select>}
      columns={[{ key: 'id', label: 'Event', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'type', label: 'Type' }, { key: 'dma_code', label: 'DMA' }, { key: 'detected_at', label: 'Detected', text: (r: any) => short(r.detected_at), render: (r: any) => short(r.detected_at) }, { key: 'source', label: 'Source' },
        { key: 'lost', label: 'Lost volume', text: (r: any) => String(r.lost.m3), render: (r: any) => `${fmtNum(r.lost.m3)} m³${r.lost.estimate ? ' (so far)' : ''}` }, { key: 'cost', label: 'Cost', render: (r: any) => r.cost === null ? '—' : '₹ ' + fmtNum(r.cost) },
        { key: 'status', label: 'Status', text: (r: any) => ST[r.status][1], render: (r: any) => <Status v={ST[r.status][0]} label={ST[r.status][1]} /> }]} />
    <Drawer open={open} onOpenChange={setOpen}><Drawer.Content><Drawer.Header><Drawer.Title>New loss event</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>DMA</span><select className="inp" value={f.dma_id} onChange={e => setF({ ...f, dma_id: e.target.value })}>{(dmas.data?.data || []).map((d: any) => <option key={d.dma_id} value={d.dma_id}>{d.code} {d.name}</option>)}</select></label>
        <label className="fld"><span>Type (TP-17)</span><select className="inp" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{data.types.map((t: string) => <option key={t}>{t}</option>)}</select></label>
        <label className="fld"><span>Detected at (IST)</span><input className="inp" type="datetime-local" value={f.detected_at} onChange={e => setF({ ...f, detected_at: e.target.value })} /></label>
        <label className="fld"><span>Source</span><select className="inp" value={f.source} onChange={e => setF({ ...f, source: e.target.value })}>{['Field survey', 'Complaint', 'MNF rise', 'Flow + pressure drop', 'Reading exception', 'Tank HH level'].map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="fld"><span>Location</span><input className="inp" value={f.location} placeholder="Pipe or node ID, landmark" onChange={e => setF({ ...f, location: e.target.value })} /></label>
        <label className="fld"><span>Excess flow (m³/h)</span><input className="inp" inputMode="decimal" value={f.excess_m3h} placeholder="From inlet flow above normal" onChange={e => setF({ ...f, excess_m3h: e.target.value })} /><small className="subtle">Used for the lost-volume estimate (F-16).</small></label>
        {err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body>
      <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={create}>Record event</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function LossEventDetail({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [sp] = useSearchParams(); const id = sp.get('id') || 'LE-JHS-0412'; const { data, error, reload } = useApi<any>(`/admin/wms/loss-events/${id}`, [id])
  const [mode, setMode] = useState<'' | 'close' | 'isolate'>(''); const [note, setNote] = useState(''); const [type, setType] = useState(''); const [iso, setIso] = useState(localIst(now())); const [err, setErr] = useState('')
  useEffect(() => { if (data) setType(data.type) }, [data])
  if (!data) return <Page id={screen.id} title="Loss event">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const e = data; const edit = e.can_edit && e.status !== 'closed'
  const run = async (fn: () => Promise<any>, msg: string) => { setErr(''); try { await fn(); toast.success(msg); setMode(''); setNote(''); reload() } catch (x: any) { setErr(x.message) } }
  const labels = e.series.map((p: any) => fmtTime(p.t)); const det = e.series.findIndex((p: any) => Date.parse(p.t) >= Date.parse(e.detected_at))
  return <Page id={screen.id} title={`${e.id} · ${e.type}`} sub={<><Status v={ST[e.status][0]} label={ST[e.status][1]} /> · {e.dma_code} {e.dma_name} · detected {fmtDateTime(e.detected_at)}</>}
    actions={<>{edit && <><Button size="small" variant="secondary" onClick={() => setMode(mode === 'isolate' ? '' : 'isolate')}>Record isolation</Button><Button size="small" onClick={() => setMode(mode === 'close' ? '' : 'close')}>Close event</Button></>}<ExpButton label="Raise work order" to={`/work-orders?from=${e.id}`} />{/JHS/.test(e.id) && <Button size="small" variant="secondary" onClick={() => nav(`/twin/network?t=${Date.parse(e.detected_at)}`)}>Open in Digital Twin</Button>}<Button size="small" variant="secondary" onClick={() => nav(`/gis/web-m5-15?t=${Date.parse(e.detected_at) - 30 * 60e3}`)}>Replay</Button></>}>
    {mode && <div className="card" style={{ padding: 16, marginBottom: 16 }}>
      {mode === 'isolate' ? <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}><label className="fld" style={{ margin: 0 }}><span>Isolated on site at (IST)</span><input className="inp" type="datetime-local" value={iso} onChange={x => setIso(x.target.value)} /></label>
        <Button size="small" onClick={() => run(() => api(`/admin/wms/loss-events/${e.id}`, { method: 'PATCH', body: { isolated_at: fromLocalIst(iso), status: 'repair_pending' } }), 'Isolation recorded · lost volume updated')}>Save</Button></div>
      : <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr auto', gap: 8, alignItems: 'end' }}><label className="fld" style={{ margin: 0 }}><span>Category (TP-17)</span><select className="inp" value={type} onChange={x => setType(x.target.value)}>{e.types.map((t: string) => <option key={t}>{t}</option>)}</select></label>
        <label className="fld" style={{ margin: 0 }}><span>Closing note (required)</span><input className="inp" value={note} placeholder="What was repaired, by whom" onChange={x => setNote(x.target.value)} /></label>
        <Button size="small" onClick={() => run(() => api(`/admin/wms/loss-events/${e.id}/close`, { body: { note, type } }), 'Event closed · lost volume recorded')}>Close event</Button></div>}
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}</div>}
    <div className="g2">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card" style={{ padding: 16 }}><LineChart title="Inlet flow around the event (m³/h)" labels={labels} series={[{ name: 'Flow', values: e.series.map((p: any) => p.flow) }]} unit="m³/h" xTicks={6} /></div>
        <div className="card" style={{ padding: 16 }}><LineChart title="Inlet pressure around the event (m)" labels={labels} series={[{ name: 'Pressure', values: e.series.map((p: any) => p.pressure), color: 2 }]} unit="m" dec={1} xTicks={6} />
          <div className="subtle" style={{ fontSize: 12 }}>Detected at {labels[det] || '—'}. Flow and pressure are drawn on separate charts because they use different units.</div></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card" style={{ padding: 16 }}><h3 className="h">Details</h3><dl className="kv"><dt>Category</dt><dd>{e.category} – {e.type.toLowerCase()}</dd><dt>Location</dt><dd>{e.location}</dd><dt>Detected by</dt><dd>{e.source}</dd>
          <dt>Linked</dt><dd>{e.linked.length ? e.linked.map((l: string, i: number) => <span key={l}>{i ? ' · ' : ''}<button className="lnk" onClick={() => nav(l.startsWith('ALM') ? `/alarms/web-m6-02?id=${l}` : l.startsWith('FLT') ? `/complaints/web-m7-09?id=${l}` : l.startsWith('WO-') ? `/work-orders/web-m7-11?id=${l}` : `/complaints/web-m7-04?id=${l}`)}>{l}</button></span>) : '—'}</dd>
          <dt>Lost volume</dt><dd>{fmtNum(e.lost.m3)} m³ ({e.lost.hours} h × {e.excess_m3h} m³/h excess){e.lost.estimate ? ' · estimate until closed' : ''}</dd>
          <dt>Cost</dt><dd>{e.cost === null ? 'Not shown: no cost rate per kL entered' : `₹ ${fmtNum(e.cost)} at ₹ ${e.rate}/kL`}</dd></dl></div>
        {e.type === 'Burst' && det > 0 && <BurstRule e={e} det={det} />}
        <div className="card" style={{ padding: 16 }}><h3 className="h">Timeline</h3><ol className="tl">{e.events.map((x: any, i: number) => <li key={i}><time>{short(x.at)}</time><span>{x.what}{x.who ? ` · ${x.who}` : ''}</span></li>)}</ol></div>
      </div>
    </div>
  </Page>
}

export function TankTimeToEmpty({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const [tank, setTank] = useState(''); const { data, error, reload } = useApi<any>(`/admin/wms/tanks?${uq}${tank ? '&tank=' + tank : ''}`, [uq, tank])
  useEffect(() => { const t = setInterval(reload, 30000); return () => clearInterval(t) }, [reload])
  if (!data) return <Page id={screen.id} title="Tank time-to-empty">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const dur = (h: number | null) => h === null ? '—' : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min` : `${(h / 24).toFixed(1)} days`
  const status = (r: any) => !r.geometry ? <Status v="draft" label="No geometry" /> : r.below_L ? <Status v="critical" label="Below L band" /> : r.alert ? <Status v="pending" label={`Alert < ${data.dte_hours} h`} /> : r.state === 'filling' ? <Status v="ok" label="Filling" /> : <Status v="ok" label="OK" />
  const lv = data.level24h
  return <Page id={screen.id} title="Tank time-to-empty" sub={`${data.data.length} tanks · level and outflow up to ${fmtTime(data.as_of)} IST · alert below ${data.dte_hours} h (TP-38)`}>
    <DataTable exportName="tank-time-to-empty" rows={data.data} onRow={(r: any) => setTank(r.id)}
      columns={[{ key: 'name', label: 'Tank', render: (r: any) => <b style={{ fontWeight: lv?.id === r.id ? 600 : 500 }}>{r.name}</b> }, { key: 'capacity', label: 'Capacity', render: (r: any) => fmtNum(r.capacity) + ' kL' }, { key: 'level', label: 'Level', render: (r: any) => r.level.toFixed(0) + ' %' },
        { key: 'volume', label: 'Volume', render: (r: any) => fmtNum(r.volume) + ' m³' }, { key: 'out', label: 'Outflow', render: (r: any) => fmtNum(r.out, r.out % 1 ? 1 : 0) + ' m³/h' }, { key: 'in', label: 'Inflow', render: (r: any) => r.in ? fmtNum(r.in) + ' m³/h' : '0' },
        { key: 'hours_to_L', label: 'Time to L band', render: (r: any) => r.below_L ? 'Below L' : r.state !== 'draining' ? (r.state === 'filling' ? 'Filling' : 'Steady') : dur(r.hours_to_L) },
        { key: 'hours_to_empty', label: 'Time to empty', render: (r: any) => !r.geometry ? <span title="Enter tank geometry (CA-13)">Needs geometry</span> : r.state !== 'draining' ? '— (no figure)' : `${dur(r.hours_to_empty)} (${(r.hours_to_empty / 24).toFixed(1)} d)` },
        { key: 'status', label: 'Status', text: (r: any) => r.alert ? 'Alert' : r.state, render: status }]} />
    {lv && <div className="card" style={{ padding: 16, marginTop: 16 }}><LineChart title={`${lv.name} level, last 24 h (%)`} labels={lv.points.map((p: any) => fmtTime(p.t))} series={[{ name: 'Level', values: lv.points.map((p: any) => p.level) }]} refs={[{ y: lv.L, label: `L ${lv.L} %`, tone: 'limit' }, { y: lv.LL, label: `LL ${lv.LL} %`, tone: 'limit' }]} unit="%" zero area dec={1} /></div>}
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Time to empty = usable volume above LL ÷ net outflow (F-29). Filling or steady tanks show no figure. Tank geometry is entered in <button className="lnk" onClick={() => nav('/settings/scada/sites/TW3?tab.sd=Tank')}>Site detail › Tank</button> (CA-13). Click a row for its level chart.</div>
  </Page>
}

/** M6-07 / F-21 burst rule: both legs shown with the numbers that fired it (defaults ΔP ≥ 0.35 m = 0.5 psi, flow > 150 % of the same-hour 7-day baseline, 30 s on-delay). */
function BurstRule({ e, det }: { e: any; det: number }) {
  const pre = e.series.slice(0, det); const pRef = Math.max(...pre.map((x: any) => x.pressure)); const at = e.series[Math.min(e.series.length - 1, det + 1)]
  const dp = +(pRef - at.pressure).toFixed(2); const base = at.base ?? pre.reduce((a: number, x: any) => a + x.flow, 0) / Math.max(1, pre.length); const ratio = +(100 * at.flow / Math.max(1, base)).toFixed(1)
  const okP = dp >= 0.35, okQ = ratio > 150
  return <div className="card" style={{ padding: 16 }} data-testid="burst-rule"><h3 className="h">Why it fired · burst rule (M6-07, F-21)</h3>
    <div style={{ overflowX: 'auto' }}><table className="t sm burst-t"><thead><tr><th>Leg</th><th>Now</th><th>Rule</th><th></th></tr></thead><tbody>
      <tr><td>Pressure drop</td><td>{pRef.toFixed(2)} → {at.pressure.toFixed(2)} m = {dp} m ({(dp * 1.422).toFixed(2)} psi)</td><td>≥ 0.35 m (0.5 psi)</td><td>{okP ? '✓' : '—'}</td></tr>
      <tr><td>Flow surge</td><td>{at.flow.toFixed(1)} m³/h = {ratio} % of baseline {base.toFixed(1)} m³/h</td><td>&gt; 150 % of same-hour 7-day baseline</td><td>{okQ ? '✓' : '—'}</td></tr>
      <tr><td>Held</td><td>more than 30 s</td><td>on-delay 30 s</td><td>✓</td></tr></tbody></table></div>
    <div className="subtle" style={{ fontSize: 12, marginTop: 6 }}>Both legs held → P1 "burst suspected" alarm and a pulse on the DMA map. Limits are edited in the alarm rule editor. Category stays editable (Burst, Leak, Overflow, Theft, Meter error, Unknown) until the event is closed.</div></div>
}
