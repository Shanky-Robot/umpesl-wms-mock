// WEB-M7-03 Complaint list · 04 detail · 05 new (staff entry) · 06 service requests · 07 outage notices · 08 SLA settings · 09 field fault intake.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ, useScopeQ, ExpButton } from '../shr/kit'
import { api } from '../../lib/api'
import { fmtDateTime, fmtDate, fmtTime, fmtNum } from '../../lib/format'
import { now } from '@mock/db'
import type { Screen } from '../../spec/registry'
import { useLevels } from '../../lib/levels'

const short = (iso: string) => fmtDate(iso).slice(0, 5) + ' ' + fmtTime(iso)
const localIst = (ms: number) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 16)
const fromLocalIst = (v: string) => new Date(Date.parse(v + ':00Z') - 5.5 * 3600e3).toISOString()
const CST: Record<string, [string, string]> = { new: ['open', 'New'], assigned: ['invited', 'Assigned'], in_progress: ['pending', 'In progress'], resolved: ['resolved', 'Resolved'], closed: ['closed', 'Closed'] }
export const cmpLink = (id: string) => `/complaints/web-m7-04?id=${id}`
const refLink = (l: string) => l.startsWith('LE-') ? `/water-balance/loss-events/web-m5-06?id=${l}` : l.startsWith('ALM') ? `/alarms/web-m6-02?id=${l}` : l.startsWith('WO-') ? `/work-orders/web-m7-11?id=${l}` : l.startsWith('CMP') ? cmpLink(l) : l.startsWith('FLT') ? `/complaints/web-m7-09?id=${l}` : '/complaints'
/** SLA cell: text + sign, never colour alone. */
function Sla({ r }: { r: any }) {
  // PRD W-30 (D-122): SLA used as a bar, so the complaints closest to breach stand out.
  const s = r.sla; if (r.status === 'resolved' || r.status === 'closed') return <span className={'st-chip ' + (s.met ? 'st-ok' : 'st-bad')}>{s.met ? 'SLA met' : 'SLA missed'}</span>
  const used = Math.max(0, Math.min(100, Math.round((s.sla_h - s.left_h) / s.sla_h * 100))); const tone = s.over ? 'bad' : used >= 75 ? 'warn' : 'ok'
  return <span className="sla-u" title={`SLA ${s.sla_h} h · ${used} % used${s.escalated ? ' · escalated' : ''}`}><span className={'sla-b sla-' + tone} aria-hidden><i style={{ width: used + '%' }} /></span>
    <span>{s.over ? `${Math.round(-s.left_h)} h over` : s.left_h < 1 ? Math.round(s.left_h * 60) + ' min left' : Math.round(s.left_h) + ' h left'}{s.escalated ? ' · escalated' : ''}</span></span>
}
/** PRD W-30 "By type": open and past-SLA counts per complaint type; a row filters the list. */
function ByType({ rows, onPick, picked }: { rows: any[]; onPick: (c: string) => void; picked: string }) {
  const open = rows.filter(r => !['resolved', 'closed'].includes(r.status)); const cats = ['No water', 'Low pressure', 'Leakage', 'Dirty water', 'Billing']
  return <div className="card" style={{ padding: 16, marginBottom: 12 }}><h3 className="h" style={{ marginTop: 0 }}>By type</h3><table className="t sm"><thead><tr><th>Type</th><th className="tnum">Open</th><th className="tnum">Past SLA</th><th className="tnum">SLA</th></tr></thead>
    <tbody>{cats.map(c => { const o = open.filter(r => r.category === c); const sla = rows.find(r => r.category === c)?.sla?.sla_h; return <tr key={c} className={'cl' + (picked === c ? ' is-sel' : '')} tabIndex={0} onClick={() => onPick(picked === c ? '' : c)} onKeyDown={e => e.key === 'Enter' && onPick(picked === c ? '' : c)}>
      <td>{c}</td><td className="tnum">{o.length}</td><td className="tnum">{o.filter(r => r.sla.over).length ? <b className="band-bad">{o.filter(r => r.sla.over).length}</b> : 0}</td><td className="tnum">{sla ? sla + ' h' : '–'}</td></tr> })}</tbody></table>
    <div className="txt s" style={{ marginTop: 6 }}>SLA hours per type come from the complaint SLA settings. Select a type to filter the list.</div></div>
}
function Linked({ ids }: { ids: string[] }) { const nav = useNavigate(); return ids.length ? <>{ids.map((l, i) => <span key={l}>{i ? ' · ' : ''}<button className="lnk" onClick={() => nav(refLink(l))}>{l}</button></span>)}</> : <>—</> }

export function ComplaintList({ screen }: { screen: Screen }) {
  const lv = useLevels()
  const nav = useNavigate(); const uq = useScopeQ(); const { data, error } = useApi<any>(`/admin/wms/complaints?${uq}`, [uq])
  const [st, setSt] = useState('open'); const [cat, setCat] = useState(''); const [dma, setDma] = useState(''); const [sub, setSub] = useState(''); const [ch, setCh] = useState(''); const [mine, setMine] = useState(false)
  if (!data) return <Page id={screen.id} title="Complaints">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const k = data.kpi
  const rows = data.data.filter((r: any) => (st === 'all' || (st === 'open' ? !['resolved', 'closed'].includes(r.status) : st === 'over' ? r.sla.over && !['resolved', 'closed'].includes(r.status) : r.status === st)) && (!cat || r.category === cat) && (!dma || r.dma_id === dma) && (!sub || r.sub_dma_id === sub) && (!ch || r.channel === ch) && (!mine || r.can_edit))
  return <Page id={screen.id} title="Complaints" sub={<>{data.ulb_name} · {k.open} open · SLA from <button className="lnk" onClick={() => nav('/settings/complaint-slas')}>Complaint SLA settings</button></>}
    actions={data.can_create && <Button size="small" onClick={() => nav('/complaints/web-m7-05')}>New complaint</Button>}>
    <div className="kpis">
      <Kpi label="Open" value={k.open} sub={`${k.open_today} today`} />
      <Kpi label="Over SLA" value={k.over_sla} sub={k.open ? `${Math.round(k.over_sla / k.open * 100)} % of open` : '—'} />
      <Kpi label="Resolved today" value={k.resolved_today} />
      <Kpi label="Avg resolution (30 d)" value={k.avg_resolution_h === null ? '—' : <>{fmtNum(k.avg_resolution_h, 1)} <u>h</u></>} sub="target 24 h" />
    </div>
    {data.masked && <div className="ban info" style={{ marginBottom: 8 }}>Consumer names and mobiles are masked for your role.</div>}
    <ByType rows={data.data} onPick={setCat} picked={cat} />
    <DataTable exportName="complaints" search="Search complaint, connection" rows={rows} onRow={(r: any) => nav(cmpLink(r.id))}
      pills={[['open', 'Open'], ['over', 'Over SLA'], ['resolved', 'Resolved'], ['closed', 'Closed'], ['all', 'All']].map(([v, l]) => ({ label: 'Status: ' + l, active: st === v, onClick: () => setSt(v) }))}
      toolbarExtra={<>
        <select className="inp" aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">Category: all</option>{['No water', 'Low pressure', 'Leakage', 'Dirty water', 'Billing'].map(c => <option key={c}>{c}</option>)}</select>
        {lv.on('dma') && <select className="inp" aria-label="DMA" value={dma} onChange={e => setDma(e.target.value)}><option value="">DMA: all</option>{data.dmas.map((d: any) => <option key={d.id} value={d.id}>{d.code}</option>)}</select>}
        {lv.on('dma') && lv.on('sub') && <select className="inp" aria-label={lv.L('sub')} value={sub} onChange={e => setSub(e.target.value)} data-testid="cmp-sub"><option value="">{lv.L('sub')}: all</option>{(data.subs || []).filter((x: any) => !dma || x.dma_id === dma).map((x: any) => <option key={x.id} value={x.id}>{x.code}</option>)}</select>}
        <select className="inp" aria-label="Channel" value={ch} onChange={e => setCh(e.target.value)}><option value="">Channel: all</option>{['App', 'Call centre', 'Phone', 'Walk-in', 'Portal'].map(c => <option key={c}>{c}</option>)}</select>
        <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> I can update</label></>}
      columns={[{ key: 'id', label: 'Complaint', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'category', label: 'Category', text: (r: any) => `${r.category} ${r.sub}`, render: (r: any) => <>{r.category}<div className="subtle" style={{ fontSize: 12 }}>{r.sub}</div></> },
        { key: 'connection', label: 'Connection', render: (r: any) => r.connection || '—' }, ...(lv.on('dma') ? [{ key: 'dma_code', label: 'DMA' }] : []), ...(lv.on('dma') && lv.on('sub') ? [{ key: 'sub_code', label: 'Sub-DMA', render: (r: any) => r.sub_code || '—' }] : []),
        { key: 'channel', label: 'Channel', render: (r: any) => r.channel === 'Portal' ? <>Portal <span className="exptag">EXP</span></> : r.channel },
        { key: 'raised_at', label: 'Raised', text: (r: any) => short(r.raised_at), render: (r: any) => short(r.raised_at) },
        { key: 'status', label: 'Status', text: (r: any) => CST[r.status][1], render: (r: any) => <Status v={CST[r.status][0]} label={CST[r.status][1]} /> },
        { key: 'assignee', label: 'Assigned', render: (r: any) => r.assignee || '—' }, { key: 'sla', label: 'SLA', text: (r: any) => String(r.sla.left_h), render: (r: any) => <Sla r={r} /> }]} />
  </Page>
}

export function ComplaintDetail({ screen }: { screen: Screen }) {
  const lv = useLevels()
  const [sp] = useSearchParams(); const id = sp.get('id') || 'CMP-JHS-0821'; const { data, error, reload } = useApi<any>(`/admin/wms/complaints/${id}`, [id])
  const [mode, setMode] = useState<'' | 'assign' | 'status' | 'resolve' | 'note'>(''); const [note, setNote] = useState(''); const [to, setTo] = useState(''); const [st, setSt] = useState('in_progress'); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Complaint">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const c = data; const open = !['resolved', 'closed'].includes(c.status)
  const act = async (action: string, body: any, msg: string) => { setErr(''); try { await api(`/admin/wms/complaints/${c.id}/${action}`, { body }); toast.success(msg); setMode(''); setNote(''); reload() } catch (e: any) { setErr(e.message) } }
  const slaTxt = open ? (c.sla.over ? `over by ${Math.abs(Math.round(c.sla.left_h))} h` : `${Math.round(c.sla.left_h)} h left`) : c.sla.met ? 'met' : 'missed'
  return <Page id={screen.id} title={`${c.id} · ${c.category}`} sub={<><Status v={CST[c.status][0]} label={CST[c.status][1]} /> · SLA {c.sla.sla_h} h · {slaTxt}{c.sla.escalated && open ? ` · escalated to ${c.sla.escalate_to.join(', ')}` : ''}</>}
    actions={<>{c.can_assign && open && <Button size="small" variant="secondary" onClick={() => { setTo(c.assignee_id || ''); setMode('assign') }}>Assign</Button>}
      {c.can_edit && <Button size="small" variant="secondary" onClick={() => setMode('status')}>Update status</Button>}
      {c.can_edit && <Button size="small" variant="secondary" onClick={() => setMode('note')}>Add update</Button>}
      <ExpButton label="Raise work order" to={`/work-orders?from=${c.id}`} /></>}
    banner={!c.can_edit && c.status !== 'closed' ? <div className="ban info" style={{ margin: '12px 24px 0' }}>View only. {`Field engineers update only complaints assigned to them; MG and VW view (W-30).`}</div> : undefined}>
    {mode && <div className="card" style={{ padding: 16, marginBottom: 16 }}>
      {mode === 'assign' && <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}><label className="fld" style={{ flex: 1, margin: 0 }}><span>Assign to</span><select className="inp" value={to} onChange={e => setTo(e.target.value)}><option value="">Choose…</option>{c.assignees.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <Button size="small" onClick={() => act('assign', { assignee_id: to, assignee: c.assignees.find((a: any) => a.id === to)?.name }, 'Complaint assigned')}>Assign</Button><Button size="small" variant="transparent" onClick={() => setMode('')}>Cancel</Button></div>}
      {mode === 'status' && <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}><label className="fld" style={{ margin: 0 }}><span>New status</span><select className="inp" value={st} onChange={e => setSt(e.target.value)}>
        {(c.status === 'resolved' ? [['in_progress', 'Reopen (in progress)'], ['closed', 'Closed']] : [['assigned', 'Assigned'], ['in_progress', 'In progress'], ['resolved', 'Resolved']]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="fld" style={{ flex: 1, margin: 0, minWidth: 240 }}><span>{st === 'resolved' ? 'What was done (consumer sees this)' : 'Note'}</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} /></label>
        <Button size="small" onClick={() => act('status', { status: st, note, reopen: c.status === 'resolved' }, st === 'resolved' ? 'Resolved · consumer notified' : 'Status updated')}>Save</Button><Button size="small" variant="transparent" onClick={() => setMode('')}>Cancel</Button>
        {st === 'resolved' && <small className="subtle" style={{ width: '100%' }}>Consumer gets {data.sms_enabled ? 'an SMS and ' : ''}an app notice{data.sms_enabled ? '' : ' (SMS provider flag is off)'}.</small>}</div>}
      {mode === 'note' && <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}><label className="fld" style={{ flex: 1, margin: 0 }}><span>Update</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Valves closed; supply after repair" /></label>
        <Button size="small" onClick={() => act('note', { note }, 'Update added')}>Add</Button><Button size="small" variant="transparent" onClick={() => setMode('')}>Cancel</Button></div>}
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}</div>}
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><h3 className="h">Details</h3><dl className="kv">
        <dt>Consumer</dt><dd>{c.consumer ? `${c.consumer.name} · ${c.consumer.consumer_no}` : 'Not linked to a connection'}</dd>
        {c.consumer && <><dt>Mobile</dt><dd>{c.consumer.mobile}{c.consumer.masked ? ' (masked for your role)' : ''}</dd><dt>Address</dt><dd>{c.consumer.address}</dd></>}
        <dt>Category</dt><dd>{c.category} · {c.sub}</dd>{lv.on('dma') && <><dt>DMA</dt><dd>{c.dma_code}</dd></>}{lv.on('dma') && lv.on('sub') && <><dt>Sub-DMA</dt><dd>{c.sub_code || '—'}</dd></>}
        <dt>Channel</dt><dd>{c.channel} · {fmtDateTime(c.raised_at)}</dd><dt>Description</dt><dd>{c.description || '—'}</dd>
        <dt>Assigned</dt><dd>{c.assignee || 'Not assigned'}</dd><dt>Linked</dt><dd><Linked ids={c.linked} /></dd>
        <dt>Photo</dt><dd>{c.photo ? `📷 ${c.photo}` : '—'}</dd><dt>Location</dt><dd>📍 {c.location}</dd></dl></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Timeline</h3><ol className="tl">{c.events.map((x: any, i: number) => <li key={i}><time>{short(x.at)}</time><span>{x.what}{x.who ? ` · ${x.who}` : ''}</span></li>)}
        {c.resolved_at && !c.events.some((e: any) => /Resolved/.test(e.what)) && <li><time>{short(c.resolved_at)}</time><span>Resolved</span></li>}
        {c.closed_at && !c.events.some((e: any) => e.what === 'Closed') && <li><time>{short(c.closed_at)}</time><span>Closed</span></li>}</ol>
        <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Escalates to {c.sla.escalate_to.join(', ')} after {c.sla.escalate_h} h without resolution.</div></div>
    </div>
  </Page>
}

export function NewComplaint({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const sla = useApi<any>(`/admin/wms/complaint-slas?${uq}`, [uq]); const cmp = useApi<any>(`/admin/wms/complaints?${uq}`, [uq])
  const [q, setQ] = useState(''); const [hits, setHits] = useState<any[] | null>(null); const [con, setCon] = useState<any>(null)
  const [f, setF] = useState<any>({ channel: 'Phone', category: 'Low pressure', sub: '', description: '', photos: 0, dma_id: '' }); const [err, setErr] = useState('')
  useEffect(() => { if (sla.data) setF((x: any) => ({ ...x, sub: sla.data.rows.find((r: any) => r.category === x.category)?.subs[0] || '' })) }, [sla.data])
  if (!sla.data || !cmp.data) return <Page id={screen.id} title="New complaint">{sla.error || cmp.error ? <ErrorBanner e={sla.error || cmp.error} /> : <Loading />}</Page>
  if (!cmp.data.can_create) return <Page id={screen.id} title="New complaint"><div className="ban info">Only the control room and ULB admins enter complaints for phone and walk-in consumers.</div></Page>
  const row = sla.data.rows.find((r: any) => r.category === f.category)
  const find = async () => { setErr(''); const r = await api<any>(`/admin/wms/complaint-lookup?q=${encodeURIComponent(q)}&${uq}`); setHits(r.data); if (r.data.length === 1) setCon(r.data[0]) }
  const save = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/complaints?${uq}`, { body: { ...f, consumer_id: con?.id, dma_id: con?.dma_id || f.dma_id, location: con?.location } }); toast.success(`${r.complaint.id} saved`, { description: `Assigned to ${r.complaint.assignee} · SLA ${r.complaint.sla.sla_h} h` }); nav(cmpLink(r.complaint.id)) } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="New complaint" sub="Staff entry · phone or walk-in · SLA starts at save">
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><h3 className="h">Complaint</h3>
        <label className="fld"><span>Connection, meter or mobile (exact)</span><div style={{ display: 'flex', gap: 8 }}><input className="inp" style={{ flex: 1 }} value={q} placeholder="e.g. JHS/03/004601" onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && find()} /><Button size="small" variant="secondary" onClick={find}>Find</Button></div></label>
        {hits && hits.length === 0 && <div className="ban warn">No exact match. Pick the DMA instead, or check the number.</div>}
        {hits && hits.length > 1 && <div className="fld"><span>Choose</span>{hits.map(h => <label key={h.id} style={{ display: 'block' }}><input type="radio" name="hit" checked={con?.id === h.id} onChange={() => setCon(h)} /> {h.consumer_no} · {h.name}</label>)}</div>}
        {con && <div className="ban info">{con.consumer_no} · {con.name} · {con.dma_code}{con.masked ? ' (masked for your role)' : ''}</div>}
        {!con && <label className="fld"><span>DMA (when there is no connection)</span><select className="inp" value={f.dma_id} onChange={e => setF({ ...f, dma_id: e.target.value })}><option value="">Choose…</option>{cmp.data.dmas.map((d: any) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>}
        <label className="fld"><span>Channel</span><select className="inp" value={f.channel} onChange={e => setF({ ...f, channel: e.target.value })}>{['Phone', 'Walk-in', 'Call centre'].map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="fld"><span>Category</span><select className="inp" value={f.category} onChange={e => setF({ ...f, category: e.target.value, sub: sla.data.rows.find((r: any) => r.category === e.target.value).subs[0] })}>{sla.data.rows.map((r: any) => <option key={r.category}>{r.category}</option>)}</select></label>
        <label className="fld"><span>Sub-category</span><select className="inp" value={f.sub} onChange={e => setF({ ...f, sub: e.target.value })}>{row.subs.map((s: string) => <option key={s}>{s}</option>)}</select></label>
        <label className="fld"><span>Description</span><textarea className="inp" rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
        <label className="fld"><span>Photo {row.photo ? '(required for this category)' : '(optional, up to 3)'}</span><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Button size="small" variant="secondary" disabled={f.photos >= 3} onClick={() => setF({ ...f, photos: f.photos + 1 })}>Attach photo</Button><span>{f.photos ? `${f.photos} attached (demo)` : 'None'}</span></div></label>
        {err && <div className="ban err" role="alert">{err}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}><Button size="small" variant="secondary" onClick={() => nav('/complaints')}>Cancel</Button><Button size="small" onClick={save}>Save and assign</Button></div></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">SLA and routing</h3><dl className="kv">
        <dt>SLA</dt><dd>{row.sla_h} h ({row.category})</dd><dt>Escalate</dt><dd>after {row.escalate_h} h → {row.escalate_to.join(', ')}</dd>
        <dt>Auto-assign</dt><dd>{row.assignee === 'FE of DMA' ? `FE for ${con?.dma_code || cmp.data.dmas.find((d: any) => d.id === f.dma_id)?.code || 'the DMA'}` : row.assignee}</dd>
        <dt>Consumer notice</dt><dd>SMS* + app on save</dd></dl><small className="subtle">* SMS when the provider flag is on (Demo controls).</small></div>
    </div>
  </Page>
}

const SRST: Record<string, [string, string]> = { in_progress: ['pending', 'In progress'], waiting: ['invited', 'Waiting for consumer'], completed: ['resolved', 'Completed'], rejected: ['rejected', 'Rejected'] }
export function ServiceRequests({ screen }: { screen: Screen }) {
  const uq = useScopeQ(); const { data, error, reload } = useApi<any>(`/admin/wms/service-requests?${uq}`, [uq]); const [sel, setSel] = useState<any>(null); const [note, setNote] = useState(''); const [err, setErr] = useState('')
  const [type, setType] = useState(''); const [st, setSt] = useState('open')
  if (!data) return <Page id={screen.id} title="Service requests">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const open = data.data.filter((r: any) => ['in_progress', 'waiting'].includes(r.status)); const cur = sel && data.data.find((r: any) => r.id === sel)
  const rows = data.data.filter((r: any) => (st === 'all' || (st === 'open' ? ['in_progress', 'waiting'].includes(r.status) : r.status === st)) && (!type || r.type === type))
  const act = async (a: string, m: string) => { setErr(''); try { await api(`/admin/wms/service-requests/${cur.id}/${a}`, { body: { note } }); toast.success(m); setNote(''); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Service requests" sub={`${data.ulb_name} · ${open.length} open`}>
    <DataTable exportName="service-requests" search="Search" rows={rows} onRow={(r: any) => { setSel(r.id); setErr('') }}
      pills={[['open', 'Open'], ['completed', 'Completed'], ['rejected', 'Rejected'], ['all', 'All']].map(([v, l]) => ({ label: 'Status: ' + l, active: st === v, onClick: () => setSt(v) }))}
      toolbarExtra={<select className="inp" aria-label="Type" value={type} onChange={e => setType(e.target.value)}><option value="">Type: all</option>{[...new Set(data.data.map((r: any) => r.type))].map((t: any) => <option key={t}>{t}</option>)}</select>}
      columns={[{ key: 'id', label: 'Request', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'type', label: 'Type' }, { key: 'connection', label: 'Connection', render: (r: any) => r.connection || '—' },
        { key: 'raised_at', label: 'Raised', text: (r: any) => fmtDate(r.raised_at), render: (r: any) => fmtDate(r.raised_at).slice(0, 5) }, { key: 'step', label: 'Step', text: (r: any) => r.steps[r.step], render: (r: any) => r.steps[r.status === 'completed' ? r.steps.length - 1 : r.step] },
        { key: 'status', label: 'Status', text: (r: any) => SRST[r.status][1], render: (r: any) => <Status v={SRST[r.status][0]} label={SRST[r.status][1]} /> }]} />
    <Drawer open={!!cur} onOpenChange={o => !o && setSel(null)}><Drawer.Content>{cur && <><Drawer.Header><Drawer.Title>{cur.id} · {cur.type}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <ol className="steps">{cur.steps.map((s: string, i: number) => { const fin = cur.status === 'completed'; const done = fin || i < cur.step; const here = !fin && i === cur.step; return <li key={s} className={done ? 'done' : here ? 'cur' : ''} aria-current={here ? 'step' : undefined}>{done ? '✓' : i + 1} {s}{here ? ' (current)' : ''}</li> })}</ol>
        <dl className="kv"><dt>Status</dt><dd><Status v={SRST[cur.status][0]} label={SRST[cur.status][1]} /></dd><dt>Requested by</dt><dd>{cur.via}</dd><dt>Connection</dt><dd>{cur.connection || 'New'}</dd><dt>Reason</dt><dd>{cur.reason}</dd><dt>Charge</dt><dd>As per ULB schedule (not collected online)</dd>{cur.note && <><dt>Note</dt><dd>{cur.note}</dd></>}</dl>
        {data.can_edit && ['in_progress', 'waiting'].includes(cur.status) && <label className="fld"><span>Note (needed to wait or reject; consumer sees it)</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} /></label>}
        {err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body>
      <Drawer.Footer>{data.can_edit && ['in_progress', 'waiting'].includes(cur.status) ? <><Button size="small" variant="secondary" onClick={() => act('reject', 'Request rejected')}>Reject</Button><Button size="small" variant="secondary" onClick={() => act('wait', 'Waiting for consumer')}>Ask consumer</Button><Button size="small" onClick={() => act('advance', 'Moved to next step')}>Complete step</Button></> : <Drawer.Close asChild><Button size="small" variant="secondary">Close</Button></Drawer.Close>}</Drawer.Footer></>}</Drawer.Content></Drawer>
  </Page>
}

const OST: Record<string, [string, string]> = { draft: ['draft', 'Draft · needs UA'], scheduled: ['invited', 'Scheduled'], live: ['live', 'Live'], ended: ['closed', 'Ended'] }
export function OutageNotices({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/outages?${uq}`, [uq]); const [open, setOpen] = useState(false); const [err, setErr] = useState(''); const [prev, setPrev] = useState(false)
  const [f, setF] = useState<any>({ area_id: '', reason: '', from: localIst(now() + 3600e3), to: localIst(now() + 5 * 3600e3), message_en: '', message_hi: '' })
  if (!data) return <Page id={screen.id} title="Planned outage notices">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const area = data.areas.find((a: any) => a.id === f.area_id)
  const create = async (publish: boolean) => { setErr(''); try { const r = await api<any>(`/admin/wms/outages?${uq}`, { body: { ...f, from: fromLocalIst(f.from), to: fromLocalIst(f.to), publish } }); toast.success(publish ? `${r.outage.id} published` : `${r.outage.id} saved as draft`, { description: publish ? `${r.outage.connections} connections notified (${r.outage.channels.join(' + ')})` : 'A ULB admin publishes it.' }); setOpen(false); reload() } catch (e: any) { setErr(e.message) } }
  const pub = async (id: string) => { try { await api(`/admin/wms/outages/${id}/publish`, { body: {} }); toast.success(`${id} published`); reload() } catch (e: any) { toast.error(e.message) } }
  const autoMsg = () => { const t = f.to.slice(11, 16); setF({ ...f, message_en: `Supply off till ${t} for ${f.reason.toLowerCase() || 'maintenance'}.`, message_hi: `${f.reason ? f.reason + ' के कारण' : 'रखरखाव हेतु'} ${t} तक पानी आपूर्ति बाधित।` }) }
  return <Page id={screen.id} title="Planned outage notices" sub={data.ulb_name} actions={data.can_draft && <Button size="small" onClick={() => { setF({ ...f, area_id: data.areas[0]?.id || '' }); setOpen(true); setPrev(false) }}>New notice</Button>}>
    <DataTable exportName="outages" rows={data.data} columns={[{ key: 'id', label: 'Notice', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'area', label: 'Area' }, { key: 'connections', label: 'Connections', render: (r: any) => fmtNum(r.connections) },
      { key: 'from', label: 'From', text: (r: any) => short(r.from), render: (r: any) => short(r.from) }, { key: 'to', label: 'To', text: (r: any) => short(r.to), render: (r: any) => short(r.to) }, { key: 'reason', label: 'Reason' },
      { key: 'status', label: 'Status', text: (r: any) => OST[r.status][1], render: (r: any) => <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Status v={OST[r.status][0]} label={OST[r.status][1]} />{r.status === 'draft' && data.can_publish && <Button size="small" variant="secondary" onClick={e => { e.stopPropagation(); pub(r.id) }}>Publish</Button>}</span> }]} />
    <Drawer open={open} onOpenChange={setOpen}><Drawer.Content><Drawer.Header><Drawer.Title>New outage notice</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>Area</span><select className="inp" value={f.area_id} onChange={e => setF({ ...f, area_id: e.target.value })}>{data.areas.map((a: any) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>{area && <small className="subtle">{fmtNum(area.connections)} connections</small>}</label>
        <label className="fld"><span>Reason</span><input className="inp" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="e.g. Repair of burst main" /></label>
        <label className="fld"><span>From (IST)</span><input className="inp" type="datetime-local" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></label>
        <label className="fld"><span>Expected end (IST)</span><input className="inp" type="datetime-local" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></label>
        <div><Button size="small" variant="secondary" onClick={autoMsg}>Fill message from reason and times</Button></div>
        <label className="fld"><span>Message (Hindi) · {f.message_hi.length}/160</span><input className="inp" lang="hi" value={f.message_hi} onChange={e => setF({ ...f, message_hi: e.target.value })} /></label>
        <label className="fld"><span>Message (English) · {f.message_en.length}/160</span><input className="inp" value={f.message_en} onChange={e => setF({ ...f, message_en: e.target.value })} /></label>
        <div className="subtle" style={{ fontSize: 12 }}>Channels: App{data.sms_enabled ? ' · SMS' : ' (SMS provider flag is off)'}</div>
        {prev && <div className="card" style={{ padding: 12 }} aria-label="SMS preview"><b>SMS preview</b><p lang="hi">{f.message_hi || '—'}</p><p>{f.message_en || '—'}</p><small className="subtle">Sender JALKAL · DLT template OUTAGE-01 (demo)</small></div>}
        {!data.can_publish && <div className="ban info">Your role saves a draft. A ULB admin publishes it.</div>}
        {err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body>
      <Drawer.Footer><Button size="small" variant="secondary" onClick={() => setPrev(!prev)}>Preview</Button>{data.can_publish ? <><Button size="small" variant="secondary" onClick={() => create(false)}>Save draft</Button><Button size="small" onClick={() => create(true)}>Publish</Button></> : <Button size="small" onClick={() => create(false)}>Save draft</Button>}</Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function SlaSettings({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/complaint-slas?${uq}`, [uq]); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('')
  useEffect(() => { if (data) setRows(structuredClone(data.rows)) }, [data])
  if (!data || !rows) return <Page id={screen.id} title="SLA settings by complaint type">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const edit = data.can_edit && !data.pending; const set = (i: number, k: string, v: any) => { const n = [...rows]; n[i] = { ...n[i], [k]: v }; setRows(n) }
  const submit = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/complaint-slas?${uq}`, { method: 'PUT', body: { rows } }); toast.success('Submitted for approval', { description: r.approval_request.id }); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="SLA settings by complaint type" sub={`${data.ulb_name} · maker-checker on`} actions={edit && <Button size="small" onClick={submit}>Submit for approval</Button>}
    banner={data.pending ? <div className="ban warn" style={{ margin: '12px 24px 0' }}>A change is waiting for approval: <button className="lnk" onClick={() => nav('/approvals')}>{data.pending}</button>. The values below stay in force until it is approved.</div> : !data.can_edit ? <div className="ban info" style={{ margin: '12px 24px 0' }}>View only. Super Admin, Project Admin and ULB Admin change SLAs.</div> : undefined}>
    <table className="t"><thead><tr><th>Category</th><th>Sub-categories</th><th>SLA (h)</th><th>Escalate after (h)</th><th>Escalate to</th><th>Photo required</th><th>Default assignee</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.category}><td>{r.category}</td><td title={r.subs.join(', ')}>{r.subs.length}</td>
        <td>{edit ? <input className="inp" aria-label={`${r.category} SLA hours`} style={{ width: 70 }} inputMode="numeric" value={r.sla_h} onChange={e => set(i, 'sla_h', Number(e.target.value))} /> : r.sla_h}</td>
        <td>{edit ? <input className="inp" aria-label={`${r.category} escalate after hours`} style={{ width: 70 }} inputMode="numeric" value={r.escalate_h} onChange={e => set(i, 'escalate_h', Number(e.target.value))} /> : r.escalate_h + ' h'}</td>
        <td>{r.escalate_to.join(', ')}</td>
        <td>{edit ? <label><input type="checkbox" checked={r.photo} onChange={e => set(i, 'photo', e.target.checked)} /> {r.photo ? 'Yes' : 'No'}</label> : r.photo ? 'Yes' : 'No'}</td><td>{r.assignee}</td></tr>)}</tbody></table>
    {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
  </Page>
}

const FST: Record<string, [string, string]> = { new: ['open', 'New'], reviewed: ['acknowledged', 'Reviewed'], linked: ['resolved', 'Linked'] }
export function FaultIntake({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const [sp] = useSearchParams(); const { data, error, reload } = useApi<any>(`/admin/wms/faults?${uq}`, [uq]); const [sel, setSel] = useState<string | null>(sp.get('id'))
  const [link, setLink] = useState<'' | 'alarm' | 'complaint'>(''); const [ref, setRef] = useState(''); const [err, setErr] = useState('')
  useEffect(() => { if (data && !sel && data.data[0]) setSel(data.data[0].id) }, [data])
  if (!data) return <Page id={screen.id} title="Field fault intake">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const f = data.data.find((x: any) => x.id === sel)
  const act = async (a: string, body: any, m: string) => { setErr(''); try { const r = await api<any>(`/admin/wms/faults/${f.id}/${a}`, { body }); toast.success(m, r.loss_event ? { description: r.loss_event.id } : undefined); setLink(''); setRef(''); reload(); if (r.loss_event) nav(`/water-balance/loss-events/web-m5-06?id=${r.loss_event.id}`) } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Field fault intake" sub={`${data.ulb_name} · ${data.data.filter((x: any) => x.status === 'new').length} new · from the operator app`}>
    <div style={{ display: 'grid', gap: 16 }}>
      <DataTable rows={data.data} onRow={(r: any) => { setSel(r.id); setErr('') }} columns={[{ key: 'id', label: 'Fault', render: (r: any) => <span className="mono">{r.id}{r.id === sel ? ' ◂' : ''}</span> }, { key: 'title', label: 'Asset' }, { key: 'reported_by', label: 'Reported by' },
        { key: 'at', label: 'When', text: (r: any) => short(r.at), render: (r: any) => short(r.at) }, { key: 'status', label: 'Status', text: (r: any) => FST[r.status][1], render: (r: any) => <Status v={FST[r.status][0]} label={FST[r.status][1]} /> }]} />
      {f && <div className="card" style={{ padding: 16 }}><h3 className="h">{f.id}</h3><dl className="kv">
        <dt>Asset</dt><dd>{f.asset} ({f.dma_code})</dd><dt>Note</dt><dd>{f.note}</dd><dt>GPS</dt><dd>📍 {f.gps}</dd><dt>Photo</dt><dd>📷 {f.photo}</dd><dt>Linked</dt><dd><Linked ids={f.linked} /></dd></dl>
        {data.can_edit ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {f.status === 'new' && <Button size="small" variant="secondary" onClick={() => act('review', {}, 'Marked reviewed')}>Mark reviewed</Button>}
          <Button size="small" variant="secondary" onClick={() => { setLink('alarm'); setRef('') }}>Link to alarm</Button><Button size="small" variant="secondary" onClick={() => { setLink('complaint'); setRef('') }}>Link to complaint</Button>
          <Button size="small" variant="secondary" disabled={f.linked.some((l: string) => l.startsWith('LE-'))} onClick={() => act('loss-event', {}, 'Loss event created')}>Create loss event</Button>
          <ExpButton label="Convert to work order" to={`/work-orders?from=${f.id}`} /></div> : <div className="ban info" style={{ marginTop: 12 }}>View only for your role.</div>}
        {link && <div style={{ display: 'flex', gap: 8, marginTop: 8 }}><select className="inp" style={{ flex: 1 }} aria-label={`Choose ${link}`} value={ref} onChange={e => setRef(e.target.value)}><option value="">Choose {link}…</option>{(link === 'alarm' ? data.alarms : data.complaints).map((o: any) => <option key={o.id} value={o.id}>{o.label}</option>)}</select><Button size="small" onClick={() => act('link', { ref }, `Linked to ${ref}`)}>Link</Button></div>}
        {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}</div>}
    </div>
  </Page>
}
