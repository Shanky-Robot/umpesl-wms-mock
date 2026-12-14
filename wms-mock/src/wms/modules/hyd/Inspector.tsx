// v1.4 §4.5 · Element inspector: every .inp property with units and the file line, GIS attributes, results at the time step
// with a run chart, the pump operating point on its curve, links (GIS map, SCADA tag Live, asset card, datasheet), history,
// and the greyed "Edit network – Not in Phase 1 (M4-12)". Model values carry the run label; Live values the Live chip.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@medusajs/ui'
import { LineChart } from '../shr/charts'
import { hyd } from '@mock/hyd'
import { getDB } from '@mock/db'
import { acw } from '@mock/seed/acw'
import { openTag } from '../graphs/InstrumentGraphs'
import { fmtDateTime } from '../../lib/format'
import { controlText } from './inp'
import { fitPumpCurve, pumpHead, statusText, VALVE_NAMES, type ModelFeatures } from './modelGeo'
import { stepLabel } from './data'
import { ULB_OF_TOWN } from './view'
import type { RunResult } from './engine'
import type { LoadedRun } from './runs'

const fmt = (v: any, d = 2) => v == null || v === '' ? '–' : typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-IN') : (+v.toFixed(d)).toLocaleString('en-IN', { maximumFractionDigits: d })) : String(v)
type Row = [string, any, string?]

export function Inspector({ id, m, feats, res, k, run, gis, town, live, scada, onClose, onShowGis, onZoom }: { id: string; m: any; feats: ModelFeatures; res: RunResult | null; k: number; run: LoadedRun | null; gis: any; town: string; live: Map<string, string>; scada: Map<string, any>; onClose: () => void; onShowGis: () => void; onZoom: () => void }) {
  const [tab, setTab] = useState<'props' | 'results' | 'links' | 'history'>('props')
  const n = feats.nodeIndex.get(id), l = feats.linkIndex.get(id); const el = n || l; const u = m.units
  const isNode = !!n; const kind = n ? n.kind : l?.kind
  const kindLabel = n ? ({ junction: 'Junction', reservoir: 'Reservoir', tank: 'Tank' } as any)[n.kind] : kind === 'pipe' ? 'Pipe' : kind === 'cv' ? 'Pipe with check valve' : kind === 'pump' ? 'Pump' : VALVE_NAMES[kind] || kind
  const idx = res ? (isNode ? res.node_ids.indexOf(id) : res.link_ids.indexOf(id)) : -1
  const ti = res && n?.kind === 'tank' ? res.tank_ids.indexOf(id) : -1
  const gisRec = useMemo(() => { if (!gis) return null; const L = isNode ? [gis.nodes, gis.tanks] : [gis.pipes, gis.model_links, gis.pumps]; for (const c of L) { const f = c?.features?.find((x: any) => x.properties.id === id); if (f) return f.properties } return null }, [gis, id])
  const has = (t: string) => new RegExp('(^|\\s)' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)', 'i').test(t)
  const controls = useMemo(() => [...(m.controls || []).filter((c: string) => has(c)).map((c: string) => controlText(c, feats.kindOf)), ...(m.rules || []).filter((r: string) => has(r))], [m, id])
  if (!el) return <aside className="card mm-insp"><div className="p-3">Element {id} is not in this model version.<Button size="small" variant="secondary" onClick={onClose}>Close</Button></div></aside>

  // ── .inp properties, by section ────────────────────────────────────────────────────────────────────────────────────
  const pat = (p: string) => p ? <span>{p} {m.patterns[p] ? <small className="txt s">({m.patterns[p].length} steps, avg {fmt(m.patterns[p].reduce((a: number, b: number) => a + b, 0) / m.patterns[p].length, 3)})</small> : <small className="err-t">missing</small>}</span> : <span className="txt s">default pattern {m.options.PATTERN || '1'}</span>
  const props: Row[] = kind === 'junction' ? [['Elevation', fmt(el.elev), u.len], ['Base demand (total)', fmt(el.demand, 4), u.flow], ['Demand pattern', pat(el.pattern)], ['Demand categories', el.demands?.length ? el.demands.map((d: any) => `${fmt(d[0], 4)} × ${d[1] || 'default'}`).join(' + ') : '–'], ['Emitter coefficient', fmt(el.emitter)], ['Initial quality', fmt(el.quality)], ['Tag', el.tag || '–']]
    : kind === 'reservoir' ? [['Total head', fmt(el.head), u.head], ['Head pattern', el.pattern || '–'], ['Initial quality', fmt(el.quality)], ['Tag', el.tag || '–']]
    : kind === 'tank' ? [['Bottom elevation', fmt(el.elev), u.len], ['Initial level', fmt(el.init), u.len], ['Minimum level', fmt(el.min), u.len], ['Maximum level', fmt(el.max), u.len], ['Diameter', fmt(el.diam), u.len], ['Minimum volume', fmt(el.minvol, 3), u.volume], ['Volume curve', el.curve || '–'], ['Can overflow', el.overflow || 'No'], ['Mixing model', el.mixing || 'MIXED'], ['Tag', el.tag || '–']]
    : kind === 'pump' ? [['Start node', el.n1], ['End node', el.n2], ['Pump curve', el.head ? `${el.head} (${m.curves[el.head]?.pts.length || 0} points)` : '–'], ['Power', el.power != null ? fmt(el.power) : '–', u.power], ['Speed', fmt(el.speed)], ['Speed pattern', pat(el.pattern)], ['Initial status', el.status || 'Open'], ['Efficiency curve', el.efficiency || `global ${m.energy?.global?.['Global efficiency'] || 75} %`], ['Energy price', el.price || m.energy?.global?.['Global price'] || '–'], ['Tag', el.tag || '–']]
    : kind === 'pipe' || kind === 'cv' ? [['Start node', el.n1], ['End node', el.n2], ['Length', fmt(el.len), u.len], ['Diameter', fmt(el.diam), u.diam], ['Roughness', fmt(el.rough), u.roughness], ['Minor loss coefficient', fmt(el.minor)], ['Initial status', el.status || 'Open'], ['Check valve', el.cv ? 'Yes (flow one way only)' : 'No'], ['Tag', el.tag || '–']]
    : [['Valve type', VALVE_NAMES[el.type] || el.type], ['Start node', el.n1], ['End node', el.n2], ['Diameter', fmt(el.diam), u.diam], ['Setting', fmt(+el.setting), el.type === 'FCV' ? u.flow : ['PRV', 'PSV', 'PBV'].includes(el.type) ? u.pressure : el.type === 'TCV' ? 'loss coefficient' : 'head-loss curve'], ['Minor loss coefficient', fmt(el.minor)], ['Fixed status', el.fixed_status || 'None (active)'], ['Tag', el.tag || '–']]

  // ── results ───────────────────────────────────────────────────────────────────────────────────────────────────────
  const lbl = res ? res.times.map((_, i) => stepLabel(res, i)) : []
  const series = (arr: number[][] | undefined, i: number) => arr && i >= 0 ? arr.map(r => r[i]) : []
  const now: Row[] = !res || idx < 0 ? [] : isNode ? [['Demand', fmt(res.demand[k][idx], 3), u.flow], ['Head', fmt(res.head[k][idx]), u.head], ['Pressure', fmt(res.pressure[k][idx]), u.pressure], ...(ti >= 0 ? [['Level', fmt(res.tank_level[k][ti]), u.len], ['Volume', fmt(res.tank_volume[k][ti], 1), u.volume]] as Row[] : [])]
    : [['Flow', fmt(res.flow[k][idx], 3), u.flow], ['Velocity', fmt(res.velocity[k][idx], 3), u.velocity], ['Unit headloss', fmt(res.headloss[k][idx], 3), kind === 'pump' ? u.head + ' (head gain)' : u.headloss], ['Status', statusText(res.status[k][idx], kind)], ['Setting', fmt(res.setting[k][idx], 3)]]
  const en = kind === 'pump' && res ? res.energy.find(e => e.id === id) : null
  // pump operating point on its curve: head gain = head(end) − head(start)
  const curvePts: [number, number][] = kind === 'pump' && m.curves[el.head] ? m.curves[el.head].pts : []
  const fit = curvePts.length ? fitPumpCurve(curvePts) : null
  const op = kind === 'pump' && res && idx >= 0 ? (() => { const a = res.node_ids.indexOf(el.n1), b = res.node_ids.indexOf(el.n2); return { q: res.flow[k][idx], h: a >= 0 && b >= 0 ? res.head[k][b] - res.head[k][a] : null } })() : null

  // ── links ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  const tag = live.get(id); const sc = scada.get(id)
  const asset = acw().assets.find((a: any) => a.ulb_id === ULB_OF_TOWN[town] && (a.gis === id || (tag && (a.tags || []).includes(tag))))
  const versions = hyd().versions.filter(v => v.ulb_id === ULB_OF_TOWN[town])
  const auditRows = (getDB().audit || []).filter((a: any) => a.entity === id || (a.detail || '').includes(id)).slice(0, 8)

  const T = ({ rows }: { rows: Row[] }) => <dl className="mm-dl">{rows.map(([a, b, c]) => <div key={a}><dt>{a}</dt><dd>{b}{c ? <small> {c}</small> : null}</dd></div>)}</dl>
  return (<aside className="card mm-insp" aria-label={`Inspector: ${id}`} data-testid="mm-inspector">
    <div className="mm-insp-h"><div><b data-testid="insp-id">{id}</b><div className="txt s">{kindLabel} · line {el.line} of {m.inp}</div></div>
      <div className="flex gap-1"><Button size="small" variant="secondary" onClick={onZoom}>Zoom</Button><Button size="small" variant="secondary" onClick={onClose} aria-label="Close inspector">×</Button></div></div>
    <div className="gis-tabs" role="tablist">{([['props', 'Properties'], ['results', 'Results'], ['links', 'Links'], ['history', 'History']] as const).map(([t, l2]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={'insp-tab-' + t}>{l2}</button>)}</div>
    <div className="mm-insp-b">
      {tab === 'props' && <>
        <h4 className="mm-h">From the model file</h4><T rows={props} />
        {controls.length > 0 && <><h4 className="mm-h">Controls and rules</h4><ul className="txt s">{controls.map((c: string, i: number) => <li key={i}>{c}</li>)}</ul></>}
        <h4 className="mm-h">GIS attributes</h4>{gisRec ? <T rows={Object.entries(gisRec).filter(([kk]) => !['id', 'gis'].includes(kk)).map(([kk, v]) => [kk, fmt(v)] as Row)} /> : <div className="txt s">No GIS record with this ID in the {m.town_name} GIS delivery{isNode ? ' (model-only node, e.g. a pump or valve end node)' : ''}.</div>}
        <Button size="small" variant="secondary" disabled title="Network editing is not in Phase 1 (M4-12)" data-testid="insp-edit" className="mt-2">Edit network · Not in Phase 1 (M4-12)</Button>
      </>}
      {tab === 'results' && <>
        {!res ? <div className="ban info">No results selected. Choose a run in “Results”.</div> : idx < 0 ? <div className="ban info">This element has no result in the selected run.</div> : <>
          <div className="model-chip">Model · {run?.label} · {stepLabel(res, k)} IST</div>
          <T rows={now} />
          {en && <><h4 className="mm-h">Energy over the run</h4><T rows={[['Energy', fmt(en.kwh, 1), 'kWh'], ['Average power', fmt(en.avg_kw), 'kW'], ['Peak power', fmt(en.peak_kw), 'kW'], ['Hours running', fmt(en.hours_on, 1), 'h'], ['Efficiency', fmt(en.efficiency, 1), '%'], ['Cost', en.cost != null ? fmt(en.cost) : 'no price in the model']]} /></>}
          {res.times.length > 1 && (isNode
            ? <LineChart title={ti >= 0 ? `Tank level (${u.len}) · Model` : `Pressure (${u.pressure}) · Model`} labels={lbl} unit={ti >= 0 ? u.len : u.pressure} dec={2} height={170} xTicks={6} series={[{ name: ti >= 0 ? 'Level · Model' : 'Pressure · Model', values: ti >= 0 ? series(res.tank_level, ti) : series(res.pressure, idx), color: 1 }]} refs={ti < 0 && kind === 'junction' ? [{ y: 21, label: '21 m terminal (assumed)', tone: 'target' }] : []} />
            : <LineChart title={`Flow (${u.flow}) · Model`} labels={lbl} unit={u.flow} dec={2} height={170} xTicks={6} series={[{ name: 'Flow · Model', values: series(res.flow, idx), color: 1 }]} />)}
          {kind === 'pump' && <PumpCurve pts={curvePts} fit={fit} op={op} u={u} />}
        </>}
      </>}
      {tab === 'links' && <ul className="mm-links">
        <li><button className="lnk" onClick={onShowGis} data-testid="insp-show-gis">Show on GIS map</button> <span className="txt s">same place and zoom</span></li>
        <li>{tag ? <><span className="live-chip">Live</span> SCADA tag <b>{tag}</b> · <button className="lnk" onClick={() => openTag(tag)} data-testid="insp-tag">Tag graph</button> · <Link to={`/twin/network?sensor=${encodeURIComponent(tag)}`}>Simulated vs live</Link></> : sc ? <>SCADA element {sc.tag || sc.id} (GIS)</> : <span className="txt s">No SCADA tag mapped to this element.</span>}</li>
        <li>{asset ? <Link to={`/assets/web-m7-02?id=${asset.id}`}>Asset card {asset.id}</Link> : <span className="txt s">No asset record linked (asset register maps by asset ID).</span>}</li>
        {(kind === 'pump' || kind === 'tank' || VALVE_NAMES[kind]) && <li><Link to="/settings/equipment-datasheets">Equipment datasheets</Link></li>}
      </ul>}
      {tab === 'history' && <>
        <h4 className="mm-h">Model versions of {m.town_name}</h4>
        <ul className="txt s">{versions.map(v => <li key={v.id}><b>{v.version}</b> · {v.file} · {v.status.replace('_', ' ')}{v.key ? '' : ' (file not bundled)'}{v.approved_at ? ' · approved ' + fmtDateTime(v.approved_at) : ''}</li>)}</ul>
        <div className="txt s">Compare versions in the Versions tab to see whether this element was added, removed or changed.</div>
        <h4 className="mm-h">Audit entries</h4>{auditRows.length ? <ul className="txt s">{auditRows.map((a: any, i: number) => <li key={i}>{fmtDateTime(a.at)} · {a.action} · {a.actor} ({a.role})</li>)}</ul> : <div className="txt s">No audit entries mention {id}.</div>}
      </>}
    </div>
  </aside>)
}

function PumpCurve({ pts, fit, op, u }: { pts: [number, number][]; fit: ReturnType<typeof fitPumpCurve>; op: { q: number; h: number | null } | null; u: any }) {
  if (!pts.length || !fit) return <div className="txt s">No pump curve in the model.</div>
  const qMax = Math.max(...pts.map(p => p[0]), op?.q || 0) * 1.6 || 1; const hMax = Math.max(fit.A || 0, ...pts.map(p => p[1]), op?.h || 0) * 1.1 || 1
  const W = 300, H = 160, P = 30; const x = (q: number) => P + q / qMax * (W - P - 8), y = (h: number) => H - P + 8 - h / hMax * (H - P)
  const line = Array.from({ length: 40 }, (_, i) => { const q = i / 39 * qMax; const h = pumpHead(fit, pts, q); return h == null || h < 0 ? null : `${x(q).toFixed(1)},${y(h).toFixed(1)}` }).filter(Boolean).join(' ')
  return <figure className="mm-pump" data-testid="insp-pump-curve"><figcaption className="mm-h">Operating point on the pump curve</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Pump curve; operating point ${op ? op.q.toFixed(1) + ' ' + u.flow + ', ' + (op.h?.toFixed(1) ?? '–') + ' ' + u.head : 'none'}`}>
      <line x1={P} y1={H - P + 8} x2={W - 4} y2={H - P + 8} stroke="currentColor" opacity=".4" /><line x1={P} y1={4} x2={P} y2={H - P + 8} stroke="currentColor" opacity=".4" />
      <polyline points={line} fill="none" stroke="#be185d" strokeWidth="2" />{pts.map((p, i) => <circle key={i} cx={x(p[0])} cy={y(p[1])} r="3" fill="#be185d" />)}
      {op && op.h != null && <><circle cx={x(Math.max(0, op.q))} cy={y(op.h)} r="5" fill="#2563eb" stroke="#fff" strokeWidth="1.5" /><text x={x(Math.max(0, op.q)) + 7} y={y(op.h) - 6} fontSize="10" fill="currentColor">Model {op.q.toFixed(1)}, {op.h.toFixed(1)}</text></>}
      <text x={W - 4} y={H - 4} fontSize="9" textAnchor="end" fill="currentColor">Flow ({u.flow})</text><text x={4} y={12} fontSize="9" fill="currentColor">Head ({u.head})</text>
    </svg><div className="txt s">{fit.text}</div></figure>
}
