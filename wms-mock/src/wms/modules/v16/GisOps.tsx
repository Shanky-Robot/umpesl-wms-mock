// BA prompt v1.6 batch 5d: GIS attribute table, elevation view, GIS visual report, emergency response, water audit.
// GIS pages read the delivered Jhansi network (modules/ghm/data, loaded on first visit); edits go to /admin/v16/gis/*.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import { download } from '../../spec/interactions'
import { Page, DataTable, Status, Kpi, Loading, ErrorBanner, useApi } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { Dialog, UiButton, Field } from '../../ui/kit'
import type { Screen } from '../../spec/registry'

let NET: any = null
function useNet() { const [n, setN] = useState<any>(NET); useEffect(() => { if (!NET) import('../ghm/data/jhansi.json').then(m => { NET = (m as any).default || m; setN(NET) }) }, []); return n }
const dmaOfPipe = (net: any) => new Map<string, string>(net.pipes.features.map((f: any) => [f.properties.id, f.properties.dma]))

/** WEB-M4-03 Attribute table, single-record edit and bulk point updates (M4-07, M4-22; editing per Shanky 18-12-2026, D-153). */
type Lyr = 'valves' | 'pipes' | 'consumers'
const DN = ['50', '63', '75', '80', '90', '100', '110', '125', '150', '160', '200', '250', '300', '350', '400', '450', '500', '600', '700', '800', '900', '1000', '1200']
// Editable attributes per layer: [field, label, options (select) or placeholder (text)]. Geometry and IDs are never edited here.
const EDIT: Record<Lyr, [string, string, string[] | string][]> = {
  pipes: [['dia', 'Diameter (mm)', DN], ['mat', 'Material', ['DI', 'CI', 'HDPE', 'PVC', 'uPVC', 'MS', 'GI', 'AC', 'PSC']], ['rough', 'Hazen-Williams C', '60 to 150'], ['road', 'Road', 'Road name'], ['dma', 'DMA', 'DMA-03'], ['sub', 'Sub-DMA', '3A'], ['condition', 'Condition', ['Good', 'Fair', 'Poor']]],
  valves: [['status', 'Current status', ['Open', 'Closed', 'Partly open']], ['operable', 'Operable', ['Yes', 'No']], ['dia', 'Diameter (mm)', DN]],
  consumers: [['dma', 'DMA', 'DMA-03'], ['sub', 'Sub-DMA', '3A'], ['pipe', 'Service pipe (AL)', 'P-369'], ['base', 'Base flow (L/s)', '0 to 50']],
}
export function AttributeTable({ screen }: { screen: Screen }) {
  const net = useNet(); const { data, error, reload } = useApi<any>('/admin/v16/gis/overrides'); const [layer, setLayer] = useState<Lyr>('valves')
  const [sel, setSel] = useState<Set<string>>(new Set()); const [bulk, setBulk] = useState<any>(null); const [err, setErr] = useState('')
  const [ed, setEd] = useState<any>(null); const [edErr, setEdErr] = useState<{ msg: string; field?: string } | null>(null)
  const rows = useMemo(() => { if (!net || !data) return []; const pd = dmaOfPipe(net); const ov = data.overrides
    const val = (id: string, f: string, d: any) => ov[id]?.[f]?.value ?? d
    const meta = (id: string) => { const o = ov[id] || {}; const at = Object.values<any>(o).map(x => x.at).sort().pop() || null; return { updated: at, source: at ? 'Edited in WMS' : 'Survey', edited: Object.keys(o).length } }
    if (layer === 'pipes') return net.pipes.features.map((f: any) => { const p = f.properties; return { id: p.id, raw: { dia: p.dia, mat: p.mat, rough: p.rough, road: p.road || '', dma: p.dma || '', sub: p.sub || '', condition: 'Good' }, dma: val(p.id, 'dma', p.dma || '—'), sub: val(p.id, 'sub', p.sub || '—'), dn: val(p.id, 'dia', p.dia), type: val(p.id, 'mat', p.mat), rough: val(p.id, 'rough', p.rough), road: val(p.id, 'road', p.road || '—'), status: val(p.id, 'condition', 'Good'), len: p.len, ...meta(p.id) } })
    if (layer === 'consumers') return net.consumers.features.map((f: any) => { const p = f.properties; return { id: p.id, raw: { dma: p.dma || '', sub: p.sub || '', pipe: p.pipe || '', base: p.base }, dma: val(p.id, 'dma', p.dma || '—'), sub: val(p.id, 'sub', p.sub || '—'), pipe: val(p.id, 'pipe', p.pipe || '—'), base: val(p.id, 'base', p.base), dist: p.dist, ...meta(p.id) } })
    return net.valves.features.map((f: any) => { const p = f.properties; const op = p.operable === false ? 'No' : 'Yes'
      return { id: p.id, raw: { status: 'Open', operable: op, dia: p.dia ?? '' }, dma: pd.get(p.pipe) || '—', dn: val(p.id, 'dia', p.dia ?? '—'), type: p.kind, normal: 'Open', status: val(p.id, 'status', 'Open'), operable: val(p.id, 'operable', op), ...meta(p.id) } }) }, [net, data, layer])
  if (!net || !data) return <Page id={screen.id} title="Attribute table">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const fields: [string, string[]][] = layer === 'valves' ? [['status', ['Open', 'Closed', 'Partly open']], ['operable', ['Yes', 'No']]] : layer === 'pipes' ? [['condition', ['Good', 'Fair', 'Poor']]] : []
  const tog = (id: string) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n) }
  const apply = async () => { setErr(''); try { const r = await api<any>('/admin/v16/gis/bulk', { method: 'POST', body: { ids: [...sel], ...bulk } }); toast.success(r.message); setBulk(null); setSel(new Set()); reload() } catch (e: any) { setErr(e.message) } }
  const cur = (r: any, f: string) => String(data.overrides[r.id]?.[f]?.value ?? r.raw[f] ?? '')
  const openEdit = (r: any) => { setEdErr(null); setEd({ row: r, vals: Object.fromEntries(EDIT[layer].map(([f]) => [f, cur(r, f)])), reason: '' }) }
  const saveEdit = async () => { setEdErr(null); const changes: Record<string, string> = {}; const before: Record<string, string> = {}
    for (const [f] of EDIT[layer]) if (ed.vals[f] !== cur(ed.row, f)) { changes[f] = ed.vals[f]; before[f] = cur(ed.row, f) }
    if (!Object.keys(changes).length) return setEdErr({ msg: 'Change at least one value.' })
    try { const r = await api<any>('/admin/v16/gis/edit', { method: 'POST', body: { layer, id: ed.row.id, changes, before, reason: ed.reason } }); toast.success(r.message); setEd(null); reload() } catch (e: any) { setEdErr({ msg: e.message, field: e.details?.field }) } }
  const hist = ed ? Object.entries<any>(data.overrides[ed.row.id] || {}) : []
  const LN: Record<Lyr, string> = { valves: 'Valves', pipes: 'Pipes', consumers: 'Consumer points' }
  return <Page id={screen.id} title={`Attribute table · ${LN[layer]}`} sub={`Jhansi · ${rows.length.toLocaleString('en-IN')} ${LN[layer].toLowerCase()} · GIS ${data.version}. Edit changes attribute values only, never geometry or IDs; each edit needs a reason, makes a new minor GIS version and is audited with the old and new value.`}
    actions={data.can_edit && fields.length > 0 && <Button size="small" disabled={!sel.size} onClick={() => { setErr(''); setBulk({ field: fields[0][0], value: fields[0][1][0], reason: '' }) }}>Bulk update ({sel.size})</Button>}>
    <div className="ban info" role="note" data-testid="attr-edit-note">PRD M4-07 has this table read-only (S46 R-03, R-05). Editing is added at Shanky’s decision of 18-12-2026 (D-153): {data.can_edit ? 'Design Engineer, ULB Admin, Project Admin and Super Admin can edit.' : 'view only for your role.'}</div>
    {bulk && <section className="card" style={{ padding: 16, marginBottom: 12, display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }} aria-label="Bulk update">
      <label className="fld"><span>Field</span><select className="inp" value={bulk.field} onChange={e => setBulk({ ...bulk, field: e.target.value, value: fields.find(f => f[0] === e.target.value)![1][0] })}>{fields.map(f => <option key={f[0]} value={f[0]}>{f[0]}</option>)}</select></label>
      <label className="fld"><span>New value</span><select className="inp" value={bulk.value} onChange={e => setBulk({ ...bulk, value: e.target.value })}>{fields.find(f => f[0] === bulk.field)![1].map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="fld" style={{ flex: 1, minWidth: 240 }}><span>Reason</span><input className="inp" value={bulk.reason} onChange={e => setBulk({ ...bulk, reason: e.target.value })} placeholder="Field survey 08-12-2026" /></label>
      <button className="btn btn-secondary" onClick={() => setBulk(null)}>Cancel</button><Button size="small" onClick={apply}>Apply to {sel.size}</Button>
      {err && <div className="ban err" role="alert" style={{ width: '100%' }}>{err}</div>}</section>}
    {ed && <Dialog title={`Edit ${ed.row.id}`} onClose={() => setEd(null)} testid="attr-edit" footer={<><UiButton onClick={() => setEd(null)}>Cancel</UiButton><UiButton kind="pri" disabled={ed.reason.trim().length < 5} onClick={saveEdit} data-testid="attr-save">Save as GIS {data.version.split('.')[0]}.{(+(data.version.split('.')[1] || 0)) + 1}</UiButton></>}>
      <div className="attr-grid">{EDIT[layer].map(([f, l, o]) => <Field key={f} label={l} htmlFor={`ed-${f}`} error={edErr?.field === f ? edErr.msg : undefined}>
        {Array.isArray(o) ? <select id={`ed-${f}`} className="ui-in" value={ed.vals[f]} onChange={e => setEd({ ...ed, vals: { ...ed.vals, [f]: e.target.value } })}>{!o.includes(ed.vals[f]) && <option value={ed.vals[f]}>{ed.vals[f] || '—'}</option>}{o.map(v => <option key={v}>{v}</option>)}</select>
          : <input id={`ed-${f}`} className="ui-in" value={ed.vals[f]} placeholder={o} onChange={e => setEd({ ...ed, vals: { ...ed.vals, [f]: e.target.value } })} />}</Field>)}</div>
      <Field label="Reason" htmlFor="ed-reason"><input id="ed-reason" className="ui-in" value={ed.reason} onChange={e => setEd({ ...ed, reason: e.target.value })} placeholder="Site visit 17-12-2026: diameter measured" /></Field>
      {edErr && !edErr.field && <div className="ban err" role="alert">{edErr.msg}</div>}
      {edErr?.field && !EDIT[layer].some(([f]) => f === edErr.field) && <div className="ban err" role="alert">{edErr.msg}</div>}
      {hist.length > 0 && <div data-testid="attr-history"><b className="txt s">Edits of {ed.row.id}</b><ul className="txt s" style={{ paddingLeft: 16, margin: '4px 0 0' }}>{hist.map(([f, h]) => <li key={f}><b>{f}</b>: {h.before ?? '—'} → <b>{h.value}</b> · {h.by} · {fmtDateTime(h.at)} · {h.reason}</li>)}</ul></div>}
    </Dialog>}
    <DataTable rows={rows} rowKey={(r: any) => r.id} exportName={`gis_${layer}`} search={undefined}
      filters={[{ label: 'Layer', value: layer, options: [['valves', 'Valves'], ['pipes', 'Pipes'], ['consumers', 'Consumer points']], onChange: v => { setLayer(v as Lyr); setSel(new Set()) } }]}
      columns={[...(fields.length ? [{ key: 'sel', label: 'Select', render: (r: any) => <input type="checkbox" aria-label={`Select ${r.id}`} checked={sel.has(r.id)} onChange={() => tog(r.id)} onClick={e => e.stopPropagation()} /> }] : []),
        { key: 'id', label: layer === 'valves' ? 'Valve ID' : layer === 'pipes' ? 'Pipe ID' : 'Consumer point' }, { key: 'dma', label: 'DMA' },
        ...(layer === 'valves' ? [{ key: 'dn', label: 'DN (mm)' }, { key: 'type', label: 'Type' }, { key: 'normal', label: 'Normal status' }, { key: 'status', label: 'Current status', render: (r: any) => r.status !== r.normal ? <b>{r.status}</b> : r.status }, { key: 'operable', label: 'Operable' }]
          : layer === 'pipes' ? [{ key: 'sub', label: 'Sub-DMA' }, { key: 'dn', label: 'DN (mm)' }, { key: 'type', label: 'Material' }, { key: 'rough', label: 'C' }, { key: 'len', label: 'Length (m)' }, { key: 'status', label: 'Condition' }]
            : [{ key: 'sub', label: 'Sub-DMA' }, { key: 'pipe', label: 'Service pipe' }, { key: 'base', label: 'Base flow (L/s)' }, { key: 'dist', label: 'To pipe (m)', render: (r: any) => r.dist != null ? r.dist.toFixed(1) : '—' }]),
        { key: 'updated', label: 'Last updated', render: (r: any) => r.updated ? fmtDateTime(r.updated) : 'GIS v7 (21-11-2026)' }, { key: 'source', label: 'Source', render: (r: any) => r.edited ? <span className="bdg b-blue" data-testid={`edited-${r.id}`}>Edited · {r.edited}</span> : r.source, text: (r: any) => r.source },
        ...(data.can_edit ? [{ key: 'ed', label: '', render: (r: any) => <button className="lnk" data-testid={`edit-${r.id}`} onClick={e => { e.stopPropagation(); openEdit(r) }}>Edit</button> }] : [])]} />
  </Page>
}

/** WEB-M4-20 Elevation view (M4-29, W-22): ground and pipe invert along a DMA; 3D simulation is Phase 2. */
export function ElevationView({ screen }: { screen: Screen }) {
  const net = useNet(); const nav = useNavigate(); const [dma, setDma] = useState('DMA-03'); const [cover, setCover] = useState(1.2)
  if (!net) return <Page id={screen.id} title="Elevation view"><Loading /></Page>
  const dmas = [...new Set<string>(net.nodes.features.map((f: any) => f.properties.dma).filter(Boolean))].sort()
  const ns = net.nodes.features.filter((f: any) => f.properties.dma === dma && f.properties.elev != null)
  // Profile: nodes ordered along the DMA's long axis, sampled to 60 points.
  const xs = ns.map((f: any) => f.geometry.coordinates[0]), ys = ns.map((f: any) => f.geometry.coordinates[1]); const wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys)
  const sorted = ns.slice().sort((a: any, b: any) => wide ? a.geometry.coordinates[0] - b.geometry.coordinates[0] : a.geometry.coordinates[1] - b.geometry.coordinates[1])
  const step = Math.max(1, Math.floor(sorted.length / 60)); const pts = sorted.filter((_: any, i: number) => i % step === 0)
  const ground = pts.map((f: any) => +f.properties.elev.toFixed(1)); const invert = ground.map((g: number) => +(g - cover).toFixed(1))
  const pd = dmaOfPipe(net); const valves = net.valves.features.filter((f: any) => pd.get(f.properties.pipe) === dma)
  const lo = Math.min(...ground), hi = Math.max(...ground)
  return <Page id={screen.id} title="Elevation view" sub={`Jhansi ${dma} · ground level and pipe invert along the DMA · GIS v7. View only; the 3D map view is on the GIS map, 3D simulation is Phase 2.`} actions={<button className="btn btn-secondary" onClick={() => nav('/gis')}>Back to 2D map</button>}>
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', marginBottom: 12, flexWrap: 'wrap' }}>
      <label className="fld"><span>DMA</span><select className="inp" value={dma} onChange={e => setDma(e.target.value)}>{dmas.map(d => <option key={d}>{d}</option>)}</select></label>
      <label className="fld"><span>Pipe cover (m)</span><select className="inp" value={cover} onChange={e => setCover(+e.target.value)}>{[0.9, 1.0, 1.2, 1.5].map(c => <option key={c} value={c}>{c}</option>)}</select></label>
      <span className="bdg b-grey" data-testid="elev-3d-note">3D map view: Phase 1 (GIS map → Show 3D) · 3D simulation: Phase 2</span></div>
    <div className="kpis"><Kpi label="Ground level" value={`${lo.toFixed(1)} – ${hi.toFixed(1)} m`} sub="Above mean sea level" /><Kpi label="Fall across DMA" value={`${(hi - lo).toFixed(1)} m`} /><Kpi label="Nodes in profile" value={`${pts.length} of ${ns.length}`} /><Kpi label="Isolation and other valves" value={valves.length} /></div>
    <LineChart title={`Profile along ${dma} (m above sea level)`} labels={pts.map((f: any) => f.properties.id)} dec={1} unit=" m" xTicks={6} series={[{ name: 'Ground', values: ground }, { name: 'Pipe invert', values: invert, color: 2, dashed: true }]}
      refs={net.tanks.features.filter((t: any) => t.properties.elev >= lo - 5 && t.properties.elev <= hi + 60).map((t: any) => ({ y: t.properties.elev, label: `${t.properties.id} base ${t.properties.elev} m`, tone: 'target' as const }))} />
    <h2 className="hub-h" style={{ marginTop: 16 }}>Valves in {dma}</h2>
    <DataTable rows={valves.map((f: any) => f.properties)} rowKey={(r: any) => r.id} empty="No valves in this DMA." columns={[{ key: 'id', label: 'Valve' }, { key: 'kind', label: 'Type' }, { key: 'dia', label: 'DN (mm)', render: (r: any) => r.dia ?? '—' }, { key: 'pipe', label: 'On pipe' }, { key: 'operable', label: 'Operable', render: (r: any) => r.operable === false ? 'No' : 'Yes' }]} />
  </Page>
}

/** WEB-M4-18 GIS visual report (TP-51, Expansion). */
export function GisVisualReport({ screen }: { screen: Screen }) {
  const net = useNet(); const [dma, setDma] = useState('DMA-03'); const [layers, setLayers] = useState({ pipes: true, valves: true, tanks: true, consumers: false })
  if (!net) return <Page id={screen.id} title="GIS visual report"><Loading /></Page>
  const poly = net.dmas.features.find((f: any) => f.properties.label === dma); const W = 760, H = 460
  const ring = (g: any) => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()
  const all = poly ? ring(poly.geometry).flat() : [[78.5, 25.4], [78.6, 25.5]]; const lx = all.map((p: number[]) => p[0]), ly = all.map((p: number[]) => p[1])
  const x0 = Math.min(...lx), x1 = Math.max(...lx), y0 = Math.min(...ly), y1 = Math.max(...ly); const s = Math.min((W - 40) / (x1 - x0 || 1), (H - 40) / (y1 - y0 || 1))
  const P = (c: number[]) => `${(20 + (c[0] - x0) * s).toFixed(1)},${(H - 20 - (c[1] - y0) * s).toFixed(1)}`
  const inBox = (c: number[]) => c[0] >= x0 && c[0] <= x1 && c[1] >= y0 && c[1] <= y1
  const pipes = net.pipes.features.filter((f: any) => f.properties.dma === dma); const pd = dmaOfPipe(net); const valves = net.valves.features.filter((f: any) => pd.get(f.properties.pipe) === dma)
  const tanks = net.tanks.features.filter((f: any) => inBox(f.geometry.coordinates)); const cons = net.consumers.features.filter((f: any) => f.properties.dma === dma).slice(0, 600)
  const svg = <svg id="gis-report" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Map of ${dma}`} style={{ background: 'var(--bg-subtle)', borderRadius: 8 }}>
    {poly && ring(poly.geometry).map((r: number[][], i: number) => <polygon key={i} points={r.map(P).join(' ')} fill="var(--bg-base)" stroke="var(--fg-subtle)" strokeWidth={1.5} strokeDasharray="4 3" />)}
    {layers.consumers && cons.map((f: any) => { const [x, y] = P(f.geometry.coordinates).split(','); return <circle key={f.properties.id} cx={x} cy={y} r={1.2} fill="var(--fg-muted)" /> })}
    {layers.pipes && pipes.map((f: any) => <polyline key={f.properties.id} points={f.geometry.coordinates.map(P).join(' ')} fill="none" stroke="var(--ch-1)" strokeWidth={f.properties.dia >= 200 ? 2.5 : 1.2} />)}
    {layers.valves && valves.map((f: any) => { const [x, y] = P(f.geometry.coordinates).split(','); return <rect key={f.properties.id} x={+x - 3} y={+y - 3} width={6} height={6} fill="var(--ch-2)" stroke="var(--bg-base)" strokeWidth={1.5} /> })}
    {layers.tanks && tanks.map((f: any) => { const [x, y] = P(f.geometry.coordinates).split(','); return <g key={f.properties.id}><circle cx={x} cy={y} r={6} fill="var(--fg-base)" /><text x={+x + 9} y={+y + 4} fontSize={12} fill="var(--fg-base)">{f.properties.id}</text></g> })}
    <text x={W - 30} y={30} fontSize={14} fill="var(--fg-base)">N ↑</text></svg>
  const save = () => { const el = document.getElementById('gis-report'); if (el) download(`gis_report_${dma}.svg`, new XMLSerializer().serializeToString(el), 'image/svg+xml') }
  return <Page id={screen.id} title="GIS visual report" sub={`Jhansi · ${dma} · A4 landscape with title block, legend and data date (GIS v7, 21-11-2026).`} actions={<><button className="btn btn-secondary" onClick={save}>Download map (SVG)</button><Button size="small" onClick={() => window.print()}>Print or save as PDF</Button></>}>
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
      <label className="fld"><span>Area</span><select className="inp" value={dma} onChange={e => setDma(e.target.value)}>{net.dmas.features.map((f: any) => <option key={f.properties.label}>{f.properties.label}</option>)}</select></label>
      <fieldset style={{ border: 0, padding: 0, display: 'flex', gap: 12 }}><legend className="sr-only">Layers</legend>{Object.keys(layers).map(k => <label key={k} style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={(layers as any)[k]} onChange={e => setLayers({ ...layers, [k]: e.target.checked })} /> {k[0].toUpperCase() + k.slice(1)}</label>)}</fieldset></div>
    <section className="card" style={{ padding: 16 }}><div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}><b>UMPESL AMRUT 2.0 · Jhansi · {dma}</b><span className="subtle">Data date 21-11-2026 · printed {fmtDateTime(Date.now())}</span></div>{svg}
      <div className="subtle" style={{ display: 'flex', gap: 16, fontSize: 12, marginTop: 8 }}><span>━ Pipe (thick ≥ DN 200) · {pipes.length}</span><span>■ Valve · {valves.length}</span><span>● Tank · {tanks.length}</span><span>┅ DMA boundary</span></div></section>
  </Page>
}

/** WEB-M5-09 Emergency response view (TP-19; open work orders are Expansion only, D-U1). */
/** TP-19: the affected DMA outlined on the delivered Jhansi DMA polygons (offline SVG, no tiles). */
function EmergencyMap({ dma }: { dma: string }) {
  const [g, setG] = useState<any>(null); useEffect(() => { import('../ghm/data/jhansi.json').then((m: any) => setG(m.default || m)) }, [])
  if (!g) return <Loading />
  const feats = (g.dma_polygons?.features || []).map((f: any) => ({ code: String(f.properties.code || f.properties.label), rs: f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((p: any) => p[0]) }))
  const pts = feats.flatMap((f: any) => f.rs.flat()); const xs = pts.map((p: number[]) => p[0]), ys = pts.map((p: number[]) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const W = 360, H = Math.round(360 * (y1 - y0) / Math.max(1e-9, x1 - x0)) || 240; const P = (p: number[]) => `${((p[0] - x0) / (x1 - x0) * W).toFixed(1)},${((y1 - p[1]) / (y1 - y0) * H).toFixed(1)}`
  return <figure style={{ margin: 0 }} data-testid="emergency-map"><svg viewBox={`-4 -4 ${W + 8} ${H + 8}`} role="img" aria-label={`Affected area ${dma} on the DMA map`} style={{ width: '100%', maxHeight: 260 }}>
    {feats.map((f: any) => f.rs.map((r: number[][], i: number) => <polygon key={f.code + i} points={r.map(P).join(' ')} style={{ fill: f.code.includes(dma) ? 'var(--tag-red-bg)' : 'var(--bg-subtle)', stroke: f.code.includes(dma) ? 'var(--tag-red-icon)' : 'var(--border-strong)', strokeWidth: f.code.includes(dma) ? 2 : 1 }}><title>{f.code}</title></polygon>))}</svg>
    <figcaption className="subtle" style={{ fontSize: 12 }}>{dma} outlined (affected). Open the GIS map for pipes, valves and the isolation trace.</figcaption></figure>
}
export function EmergencyView({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/emergency'); const nav = useNavigate(); const [note, setNote] = useState(''); const [closing, setClosing] = useState(false)
  if (!data) return <Page id={screen.id} title="Emergency">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const act = async (a: string, b: any = {}) => { try { await api(`/admin/v16/emergency/${a}`, { method: 'POST', body: b }); toast.success(a === 'close' ? 'Emergency closed' : a === 'notice' ? 'Outage notice sent' : 'Added to the timeline'); setNote(''); setClosing(false); reload() } catch (e: any) { toast.error(e.message) } }
  const open = data.state === 'active' && data.can_act
  return <Page id={screen.id} title={`Emergency · ${data.title}`} sub={`${data.state === 'active' ? 'Active' : 'Closed'} · since ${fmtDateTime(data.started)} · lead: ${data.lead}. Read-only towards the network: valves are operated on site, not from here.`}
    actions={open && <><button className="btn btn-secondary" disabled={data.notice} onClick={() => act('notice')}>{data.notice ? 'Outage notice sent' : 'Send outage notice'}</button><Button size="small" variant="secondary" onClick={() => setClosing(true)}>Close emergency</Button></>}>
    {closing && <div className="ov" role="dialog" aria-modal="true" aria-labelledby="em-c"><div className="dim" onClick={() => setClosing(false)} /><div className="prm"><div className="pb"><b id="em-c">Close emergency</b><p>Write the cause and the fix. Open alarms stay open until they clear.</p><textarea className="inp" rows={3} style={{ width: '100%', height: 'auto' }} aria-label="Closing note" value={note} onChange={e => setNote(e.target.value)} /></div>
      <div className="of" style={{ border: 0 }}><button className="btn btn-secondary" onClick={() => setClosing(false)}>Cancel</button><button className="btn btn-primary" onClick={() => act('close', { note })}>Close emergency</button></div></div></div>}
    <div className="kpis"><Kpi label="Consumers affected" value={data.consumers_affected} sub="Sub-DMA 3A" /><Kpi label="Open alarms" value={data.alarms.length} sub={`${data.alarms.filter((a: any) => a.priority === 'P1').length} P1`} /><Kpi label="Complaints" value={data.complaints.length} sub="DMA-03, last 3 days" /><Kpi label="Open work orders" value={data.wo_enabled ? '2' : '—'} sub={data.wo_enabled ? 'Expansion' : 'Expansion only (D-U1)'} /></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))', gap: 16, marginTop: 12 }}>
      <section><h2 className="hub-h">Timeline</h2><ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>{data.timeline.map((t: any, i: number) => <li key={i} style={{ padding: '6px 0', borderBottom: '1px solid var(--border-base)' }}><b>{fmtDateTime(t.at).slice(11, 16)}</b> {t.what} <span className="subtle">· {t.who}</span></li>)}</ol>
        {open && <form onSubmit={e => { e.preventDefault(); act('note', { text: note }) }} style={{ display: 'flex', gap: 8, marginTop: 8 }}><input className="inp" style={{ flex: 1 }} aria-label="Add to timeline" placeholder="What was done, e.g. valve SV-16 closed on site" value={closing ? '' : note} onChange={e => setNote(e.target.value)} /><Button size="small" variant="secondary" type="submit">Add</Button></form>}</section>
      <section><h2 className="hub-h">Open alarms</h2><DataTable rows={data.alarms} pageSize={5} onRow={(r: any) => nav('/alarms?id=' + r.id)} empty="No open alarms in DMA-03." columns={[{ key: 'id', label: 'Alarm' }, { key: 'rule', label: 'Rule' }, { key: 'priority', label: 'Priority', render: (r: any) => <Status v={r.priority === 'P1' ? 'critical' : 'warning'} label={r.priority} /> }, { key: 'ack', label: 'Ack', render: (r: any) => r.ack ? 'Yes' : 'No' }]} />
        <h2 className="hub-h" style={{ marginTop: 12 }}>Affected area</h2><EmergencyMap dma={data.dma_code || 'DMA-03'} />
        <h2 className="hub-h" style={{ marginTop: 12 }}>Open work orders and field staff</h2>{data.wo_enabled ? <DataTable rows={data.work_orders || []} pageSize={5} rowKey={(r: any) => r.id} onRow={(r: any) => nav('/work-orders/web-m7-11?id=' + r.id)} empty="No open work orders." columns={[{ key: 'id', label: 'Work order' }, { key: 'title', label: 'Task' }, { key: 'assignee', label: 'Assigned to' }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status === 'in_progress' ? 'acknowledged' : 'open'} label={r.status.replace('_', ' ')} /> }]} /> : <div className="ban info">Work orders are Phase 1 Expansion. Turn on "EXP features" in Demo controls to see them here.</div>}
        <h2 className="hub-h" style={{ marginTop: 12 }}>Complaints</h2><DataTable rows={data.complaints} pageSize={5} empty="No complaints." columns={[{ key: 'id', label: 'Complaint' }, { key: 'category', label: 'Category' }, { key: 'raised_at', label: 'Raised', render: (r: any) => fmtDateTime(r.raised_at) }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status} /> }]} /></section></div>
  </Page>
}

/** WEB-M5-11 Periodic water audit report (TP-11). */
export function WaterAudit({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/water-audit?ulb=ulb_jhs')
  if (!data) return <Page id={screen.id} title="Water audit">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const sign = async (step: string) => { try { await api('/admin/v16/water-audit/sign', { method: 'POST', body: { ulb: data.ulb, step } }); toast.success(step === 'review' ? 'Reviewed' : 'Approved'); reload() } catch (e: any) { toast.error(e.message) } }
  const s = data.signoff; const csv = 'Line,Volume (m3),% of input,Basis\n' + data.lines.map((l: any) => `${l.label},${l.m3},${l.pct ?? ''},${l.basis}`).join('\n')
  return <Page id={screen.id} title={`Water audit · ${data.ulb_name}`} sub={`${data.period} · IWA standard balance from DMA inlet meters and smart meters. ${data.excluded ? `${data.excluded} DMA(s) awaiting inlet meter data are left out.` : ''}`}
    actions={<><button className="btn btn-secondary" onClick={() => download(`water_audit_${data.ulb_name}.csv`, csv, 'text/csv')}>Download CSV</button><Button size="small" variant="secondary" onClick={() => window.print()}>Print or save as PDF</Button></>}>
    <DataTable rows={data.lines} rowKey={(r: any) => r.key} columns={[{ key: 'label', label: 'Line', render: (r: any) => r.key === 'nrw' ? <b>{r.label}</b> : r.label }, { key: 'm3', label: 'Volume (m³)', render: (r: any) => r.m3.toLocaleString('en-IN') }, { key: 'pct', label: '% of input', render: (r: any) => r.pct === null ? '—' : r.pct.toFixed(1) + ' %' }, { key: 'basis', label: 'Basis' }]} />
    <div style={{ marginTop: 16 }}><BarList title="NRW by DMA (%)" rows={data.by_dma.map((d: any) => ({ key: d.code, label: d.code, value: d.nrw_pct, note: d.note }))} /></div>
    <h2 className="hub-h" style={{ marginTop: 16 }}>Sign-off</h2>
    <table className="t" style={{ maxWidth: 720 }}><tbody>
      <tr><td>Prepared</td><td>{s?.prepared || '—'}</td><td>{s?.prepared_at ? fmtDateTime(s.prepared_at) : ''}</td><td /></tr>
      <tr><td>Reviewed</td><td>{s?.reviewed || '—'}</td><td>{s?.reviewed_at ? fmtDateTime(s.reviewed_at) : ''}</td><td>{!s?.reviewed && data.can_review && <button className="lnk" onClick={() => sign('review')}>Mark reviewed</button>}</td></tr>
      <tr><td>Approved</td><td>{s?.approved || '—'}</td><td>{s?.approved_at ? fmtDateTime(s.approved_at) : ''}</td><td>{s?.reviewed && !s?.approved && data.can_approve && <button className="lnk" onClick={() => sign('approve')}>Approve</button>}</td></tr></tbody></table>
    <p className="subtle" style={{ fontSize: 12 }}>Status: <Status v={s?.approved ? 'approved' : s?.reviewed ? 'pending' : 'draft'} label={s?.approved ? 'Approved' : s?.reviewed ? 'Reviewed' : 'Draft'} />. Preparer, reviewer and approver must be three different people.</p>
  </Page>
}
