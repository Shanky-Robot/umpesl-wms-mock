// Digital Twin and Forecasting module – DTW (BA prompt v1.2 §10). Pilot ULB Jhansi; model JHS v3, run R-JHS-0412.
// The twin shows Live (received, solid) beside Model (simulated, dashed) and the difference; it never sends a command
// (SEC-01) and never edits a received value (SEC-19). Forecasts are precomputed (no Prophet / ARIMA in the browser).
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Switch, toast } from '@medusajs/ui'
import { now, audit, getDB } from '@mock/db'
import { ops } from '@mock/seed/ops'
import { useV12, setV12, READY_DAYS, type RunId } from '@mock/v12'
import { expFeaturesOn } from '@mock/projects'
import { useSession } from '../../auth/session'
import { fmtDateTime, fmtDate } from '../../lib/format'
import { Page, DataTable, Status, Kpi, Loading, ExpButton, ErrorBanner, useApi, useScopeQ } from '../shr/kit'
import { TagChart, KindLegend } from '../graphs/TagChart'
import { PumpCurveChart } from '../graphs/Electrical'
import { PUMPS, fitCurve } from '../graphs/equipment'
import { liveSample, tagDef } from '../graphs/instruments'
import { TwinMap, ColorLegend, type ColorBy } from './TwinMap'
import { loadTwin, RUNS, RUN_START, RUN_END, BURST, SENSORS, modelAt, liveAt, health, agreementPct, ULB_DEMAND, mape, forecastSeries, tomorrow, leakLikelihood, DMA_KPI, fmtIst, fmtIstTime, dayStart, IST, type Health } from './twin'
import type { Screen } from '../../spec/registry'

export const BURST_PIPE = 'P-471' // DMA-03, next to J-368 (PIT 336); demo location of the 08-12-2026 burst
const H = 3600e3
function useTwin() { const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, []); return d as { twin: any; gis: any } | null }
const isViewer = (role?: string) => role === 'VW'
const useExp = () => { const { scope } = useSession(); return expFeaturesOn(scope.ulb || 'prj_ump') }

/** Run chip shown on every twin page: model version, run ID, run time (prompt §2.3). */
/** Scope bar DMA for the twin (UI review §5): 'DMA-03' when a Jhansi DMA is chosen, else null. Twin tables filter to it and
 *  the maps outline it. The twin model holds DMA-01 … DMA-03 only (approved model JHS v3). */
function useTwinDma() { const { scope } = useSession(); if (!scope.dma || (scope.ulb && scope.ulb !== 'ulb_jhs')) return null; return getDB().org.find(n => n.id === scope.dma)?.code || null }
const inTwinDma = (dma: string | null, code: string) => !dma || code === dma || code.startsWith(dma + ' ')
function DmaNote({ dma, empty }: { dma: string | null; empty?: boolean }) {
  if (!dma) return null
  return <div className={'ban ' + (empty ? 'warn' : 'info')} role="note" data-twin-dma={dma}>{empty ? `${dma} is outside the delivered twin model (JHS v3 covers DMA-01, DMA-02 and DMA-03), so there is nothing to show for it here. Choose one of those DMAs or “All DMAs” in the scope bar.` : `Showing ${dma} only (scope bar). Choose “All DMAs” to see the whole model.`}</div>
}
export function RunChip() {
  const v = useV12(); const r = RUNS[v.run]
  return <span className="run-chip" title={r.label}><span className="vk vk-model">Model</span> <b>{v.run}</b> · {r.model} (approved {r.approved}) · 48 h EPS from {fmtIst(RUN_START)}
    <select className="inp inp-s" aria-label="Model run" value={v.run} onChange={e => setV12({ run: e.target.value as RunId })}>{Object.keys(RUNS).map(id => <option key={id}>{id}</option>)}</select>
    <Link to={modelLink(undefined, v.run)} className="ml-1" data-testid="view-in-model">View in hydraulic model</Link></span>
}
/** DTW module chip shown in every twin page header. The in-page tab bar was removed (UI review N8, BA decision
 *  13-12-2026, DECISIONS D-39): the left menu lists every twin page. */
const DtwChip = () => <span className="mod-chip mod-chip-h" title="Module code (prompt v1.2 §9)">DTW</span>
/** v1.4 §7: "View in hydraulic model" – the Model map of Jhansi at the element, with the twin run when it is a stored run. */
export const modelLink = (el?: string, run?: string) => `/hydraulic-model?town=jhansi&v=jhansi${run === 'R-JHS-0412' ? '&run=' + run : ''}${el ? '&el=' + encodeURIComponent(el) : ''}`
function NotPilot() { const { scope } = useSession(); return scope.ulb && scope.ulb !== 'ulb_jhs' ? <div className="ban warn" role="note">The twin runs for the pilot ULB Jhansi only (approved model JHS v3). {ULB_DEMAND[scope.ulb]?.name || 'This ULB'} has an approved model in the <Link to="/hydraulic-model">Hydraulic model</Link> workspace (simulations run there; live twin comparison is Jhansi only). Showing Jhansi.</div> : null }
const fmtV = (v: number | null | undefined, u: string) => v == null ? '—' : `${v} ${u}`

/** WEB-DTW-01 Digital Twin overview. */
export function DtwOverview({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const { user } = useSession(); const hs = useMemo(() => d ? health(d.twin) : [], [d, v.drift, v.tolerance_m, v.run])
  const ag = agreementPct(hs); const drift = hs.filter(x => x.driftH >= 2); const tm = tomorrow('ulb_jhs')
  return (<Page id={screen.id} title={<>Digital Twin <DtwChip /></>} sub="Pilot: Jhansi. The approved hydraulic model, run on the latest SCADA snapshot, beside live values at mapped sensors. Advice and insight only: the twin never controls the network (SEC-01)." actions={<RunChip />}>
    <NotPilot />
    {!d ? <Loading /> : <>
      {drift.length > 0 && <div className="ban warn" role="alert">Model drift at {drift.map(x => x.s.tag).join(', ')}: live differs from model by more than the tolerance for {Math.max(...drift.map(x => x.driftH))} h. <Link to="/twin/model-health">Model health</Link> · <Link to="/gis/web-m4-14">Calibration</Link></div>}
      <div className="kpis">
        <Kpi label="Model agreement (now)" value={ag == null ? '—' : ag + ' %'} sub={`${hs.filter(x => x.ok).length} of ${hs.filter(x => x.ok != null).length} sensors within tolerance (±${v.tolerance_m} m, Proposed)`} />
        <Kpi label="Model run" value={v.run} sub={`${RUNS[v.run].model} · 48 h · 15 min steps`} />
        <div data-feature="card-forecast"><Kpi label="Tomorrow's demand (forecast)" value={tm.ready ? <span className="vk-forecast-t">{tm.ml} ML ± {tm.band} %</span> : 'Not yet available'} sub={tm.ready ? `MAPE ${tm.mape} % · ${tm.method} · run 02:00 IST` : `${tm.days} of ${READY_DAYS} days of clean daily flow`} /></div>
        <Kpi label="Sensors mapped" value={SENSORS.length} sub="4 pressure · 3 flow · 1 level (M4-35)" />
      </div>
      <div className="grid2 mt-3">
        <div className="card p-3" data-feature="card-network-state"><b>Network state</b><div className="txt s">Modelled pressure now (Model), sensors coloured by agreement with live.</div>
          <TwinMap gis={d.gis} height={300} colorBy="pressure" nodeVal={nodePressure(d.twin, v.run, clampRun(now()))} layers={{ dmas: true, pipes: true, nodes: true, valves: false, tanks: true, sensors: true }} sensors={hs.map(h => ({ ...h.s, ok: h.ok }))} />
          <Link to="/twin/network">Open network state</Link></div>
        <div className="card p-3" data-feature="card-model-live"><b>Model vs live</b><div className="txt s">DMA-03 CPP pressure (PIT 339): live solid, model dashed.</div>
          <TagChart title={`${SENSORS[3].tag} · DMA-03 CPP`} compact height={220} from={now() - 24 * H} to={now()} specs={[{ name: 'PIT 339 · Live', kind: 'live', unit: 'm', sample: t => liveAt(d.twin, SENSORS[3], t) }, { name: 'PIT 339 · Model', kind: 'model', unit: 'm', sample: t => modelAt(d.twin, SENSORS[3], t), note: RUNS[v.run].label }]} />
          <Link to="/twin/model-health">Model health</Link></div>
      </div>
      <h3 className="mt-3">Forecast readiness (TP-12)</h3>
      <DataTable rows={Object.entries(ULB_DEMAND).map(([k, u]) => ({ id: k, name: u.name, days: v.readiness[k] ?? 0, on: v.forecast_on[k] }))} columns={[{ key: 'name', label: 'ULB' }, { key: 'days', label: 'Clean daily flow', render: r => `${r.days} of ${READY_DAYS} days` }, { key: 'st', label: 'Forecast', render: r => r.days >= READY_DAYS ? (r.on ? <Status v="approved" label="Ready · on" /> : <Status v="pending" label="Ready · flag off" />) : <Status v="closed" label={`Not ready · ${READY_DAYS - r.days} days to go`} />, text: r => r.days >= READY_DAYS ? 'Ready' : 'Not ready' }]} />
      {!isViewer(user?.role) && <div className="flex gap-2 mt-2"><Link className="btn btn-secondary" to="/twin/anomalies">Anomalies</Link><Link className="btn btn-secondary" to="/twin/tanks">Tank outlook</Link><Link className="btn btn-secondary" to={`/gis/web-m5-15?t=${BURST.at - 30 * 60e3}&alarm=${BURST.alarm}`}>Replay the 08-12 burst</Link></div>}
    </>}
  </Page>)
}
const clampRun = (t: number) => Math.min(RUN_END, Math.max(RUN_START, t))
function nodePressure(twin: any, run: RunId, t: number) { const r = twin.runs[run]; const i = Math.round((t - RUN_START) / H); const out: Record<string, number | null> = {}; for (const [k, a] of Object.entries<any>(r.pressure)) out[k] = a[Math.max(0, Math.min(a.length - 1, i))]; return out }

/** WEB-DTW-02 Network state: run chip, time scrubber, Live / Model / Difference, layers. */
export function NetworkState({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const { user } = useSession(); const exp = useExp(); const [sp, setSp] = useSearchParams(); const dma = useTwinDma()
  const viewer = isViewer(user?.role)
  const [t, setT] = useState(() => +(sp.get('t') || 0) || clampRun(now()))
  const [view, setView] = useState<'model' | 'live' | 'diff'>('model'); const [colorBy, setColorBy] = useState<ColorBy>('pressure')
  const [lay, setLay] = useState({ dmas: true, pipes: true, nodes: true, valves: true, tanks: true, sensors: true }); const [leak, setLeak] = useState(sp.get('layer') === 'leak' && exp && !isViewer(user?.role))
  const [sel, setSel] = useState<{ kind: string; props: any } | null>(null)
  useEffect(() => { if (sp.get('run')) setV12({ run: sp.get('run') as RunId }) }, [])
  const hs = useMemo(() => d ? health(d.twin, Math.min(t, now())) : [], [d, t, v.drift, v.run, v.tolerance_m])
  const np = useMemo(() => d ? nodePressure(d.twin, v.run, t) : undefined, [d, v.run, t])
  const diffVal = useMemo(() => { if (!d) return undefined; const o: Record<string, number | null> = {}; for (const h of hs) if (h.s.node) o[h.s.node] = h.residual; return o }, [hs, d])
  const pipeLeak = useMemo(() => d && leak ? Object.fromEntries(d.gis.pipes.features.map((f: any) => [f.properties.id, leakLikelihood(f.properties, BURST_PIPE)])) : undefined, [d, leak])
  const burstOn = t >= BURST.at && t < BURST.isolated
  if (!d) return <Page id={screen.id} title={<>Network state <DtwChip /></>}><Loading /></Page>
  const cb: ColorBy = leak ? 'leak' : view === 'diff' ? 'diff' : colorBy
  const sensorAt = (s: typeof SENSORS[number]) => ({ live: t <= now() ? liveAt(d.twin, s, t) : { v: null, q: 'gap' as const }, model: modelAt(d.twin, s, t) })
  const pick = (kind: string, props: any) => setSel({ kind, props })
  const selSensor = sel?.kind === 'sensors' ? SENSORS.find(s => s.tag === sel.props.tag) : sel?.kind === 'nodes' ? SENSORS.find(s => s.node === sel.props.id) : null
  return (<Page id={screen.id} title={<>Network state <DtwChip /></>} sub="Modelled pressure and flow across the network for the selected run and time, with live values at mapped sensors. Model values are dashed in charts and labelled Model; live values are received data and are never edited." actions={<RunChip />}>
    <NotPilot /><DmaNote dma={dma} empty={!!dma && !SENSORS.some(x => x.dma === dma)} />
    <div className="twin-bar card p-2">
      <label className="flex items-center gap-2 grow">Time <input type="range" aria-label="Time in the run" min={RUN_START} max={RUN_END} step={15 * 60e3} value={t} onChange={e => { setT(+e.target.value); setSp(p => { p.set('t', e.target.value); return p }, { replace: true }) }} className="grow" /><b>{fmtIst(t)}</b></label>
      <Button size="small" variant="secondary" onClick={() => setT(clampRun(now()))}>Now</Button>
      <Button size="small" variant="secondary" onClick={() => setT(RUN_START + 2 * H)} title="Burst was at 02:40, before this run started; jump to the first hours of the run while the burst was still active">Burst window</Button>
      <span role="radiogroup" aria-label="Values shown" className="flex gap-1">{(['model', 'live', 'diff'] as const).map(k => <button key={k} role="radio" aria-checked={view === k} className={'fpill ' + (view === k ? 'on' : '')} onClick={() => setView(k)}>{k === 'model' ? 'Model' : k === 'live' ? 'Live' : 'Difference'}</button>)}</span>
    </div>
    {t > now() && <div className="ban info">Future time: only Model values exist (the run horizon ends {fmtIst(RUN_END)}). Live values appear as data is received.</div>}
    {burstOn && !viewer && <div className="ban warn">Burst active in DMA-03 (alarm {BURST.alarm}, loss event {BURST.loss}): live pressure is below model at PIT 336 and PIT 339.</div>}
    <div className="twin-grid">
      <div>
        <TwinMap gis={d.gis} colorBy={view === 'live' ? 'none' : cb} nodeVal={view === 'diff' ? diffVal : np} pipeVal={pipeLeak} layers={lay} onPick={pick}
          sensors={hs.map(h => ({ ...h.s, ok: h.ok }))} marker={burstOn && !viewer ? { pipe: BURST_PIPE, label: 'Burst' } : null} highlightDma={dma} />
        <ColorLegend by={view === 'live' ? 'none' : cb} />
      </div>
      <aside className="card p-3 twin-side" aria-label="Details">
        <b>Layers</b>
        {Object.keys(lay).map(k => <label key={k} className="sw-l"><input type="checkbox" checked={(lay as any)[k]} onChange={e => setLay({ ...lay, [k]: e.target.checked })} /> {k[0].toUpperCase() + k.slice(1)}</label>)}
        {view === 'model' && <label className="sw-l">Colour by <select className="inp inp-s" value={colorBy} onChange={e => setColorBy(e.target.value as ColorBy)}><option value="pressure">Pressure</option><option value="none">None</option></select></label>}
        {viewer ? <div className="txt s mt-1">Leak, loss and NRW layers are not shown to the Viewer role.</div>
          : <label className="sw-l">{exp ? <input type="checkbox" checked={leak} onChange={e => setLeak(e.target.checked)} /> : <input type="checkbox" disabled />} Leak likelihood (TP-16) <span className="exptag">EXP</span></label>}
        <hr />
        {selSensor ? (() => { const x = sensorAt(selSensor); const diff = x.live.v != null && x.model != null ? +(x.live.v - x.model).toFixed(2) : null
          return <div data-tag={selSensor.tag}><b>{selSensor.tag}</b> <span className="txt s">{selSensor.label}</span>
            <dl className="kv"><dt><span className="vk vk-live">Live</span></dt><dd>{fmtV(x.live.v, selSensor.unit)} {x.live.q === 'late' && <span className="chip">late</span>}{x.live.q === 'gap' && <span className="chip">no data</span>}</dd><dt><span className="vk vk-model">Model</span></dt><dd>{fmtV(x.model, selSensor.unit)}</dd><dt>Difference</dt><dd>{diff == null ? '—' : (diff > 0 ? '+' : '') + diff + ' ' + selSensor.unit}</dd><dt>Model element</dt><dd>{selSensor.node || selSensor.link || selSensor.tank}</dd><dt>Run</dt><dd>{v.run} · model {RUNS[v.run].model}</dd><dt>Live data time</dt><dd>{fmtIst(Math.min(t, now()))}</dd></dl>
            <Link to={`/gis/web-m5-15?t=${t - 30 * 60e3}`}>Replay from here</Link>{(selSensor.node || selSensor.link || selSensor.tank) && <> · <Link to={modelLink(selSensor.node || selSensor.link || selSensor.tank, v.run)}>View in hydraulic model</Link></>}</div> })()
          : sel ? <div><b>{sel.props.id || sel.props.tag}</b> <span className="txt s">{sel.kind.slice(0, -1)}</span>{sel.props.id && sel.kind !== 'valves' && <> · <Link to={modelLink(sel.props.id, v.run)} data-testid="view-el-in-model">View in hydraulic model</Link></>}<dl className="kv">{sel.kind === 'nodes' && <><dt><span className="vk vk-model">Model pressure</span></dt><dd>{fmtV(np?.[sel.props.id], 'm')}</dd><dt>Live</dt><dd className="txt s">No sensor at this node</dd><dt>Run</dt><dd>{v.run} · {RUNS[v.run].model}</dd><dt>Elevation</dt><dd>{sel.props.elev} m</dd><dt>DMA</dt><dd>{sel.props.dma || '—'}</dd></>}
            {sel.kind === 'pipes' && <><dt><span className="vk vk-model">Model flow</span></dt><dd>{(() => { const a = d.twin.runs['R-JHS-0412'].flow[sel.props.id]; const i = Math.round((t - RUN_START) / H); return a ? a[Math.max(0, Math.min(a.length - 1, i))] + ' L/s' : '—' })()}</dd><dt>Diameter</dt><dd>{sel.props.dia} mm {sel.props.mat}</dd><dt>DMA</dt><dd>{sel.props.dma}</dd>{leak && <><dt>Leak likelihood</dt><dd>{Math.round(leakLikelihood(sel.props, BURST_PIPE) * 100)} % <span className="exptag">EXP</span></dd></>}</>}
            {sel.kind === 'valves' && <><dt>Type</dt><dd>{sel.props.kind}</dd><dt>On pipe</dt><dd>{sel.props.pipe}</dd><dt>Status</dt><dd>Read only (SEC-01)</dd></>}
            {sel.kind === 'tanks' && <><dt><span className="vk vk-model">Model level</span></dt><dd>{fmtV(modelAt(d.twin, SENSORS[7], t), 'm')}</dd><dt><span className="vk vk-live">Live level</span></dt><dd>{fmtV(t <= now() ? liveAt(d.twin, SENSORS[7], t).v : null, 'm')}</dd></>}</dl></div>
          : <div className="txt s">Select a sensor, node, pipe, valve or tank on the map.</div>}
        <hr /><b>Sensors at {fmtIstTime(t)}</b>
        <table className="mini"><thead><tr><th>Tag</th><th>Unit</th><th>Live</th><th>Model</th></tr></thead><tbody>{SENSORS.filter(s => inTwinDma(dma, s.dma)).map(s => { const x = sensorAt(s); return <tr key={s.tag} data-tag={s.tag}><td>{s.tag}</td><td>{s.unit}</td><td>{x.live.v ?? '—'}</td><td className="model-t">{x.model ?? '—'}</td></tr> })}</tbody></table>
      </aside>
    </div>
  </Page>)
}

/** WEB-DTW-03 Pressure profile along a path (Proposed). */
export function PressureProfile({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const [t, setT] = useState(clampRun(now())); const [target, setTarget] = useState('J-451')
  const path = useMemo(() => {
    if (!d) return null; const adj = new Map<string, [string, string, number][]>()
    for (const f of d.gis.pipes.features) { const { id, from, to, len } = f.properties; if (!from || !to) continue; (adj.get(from) || adj.set(from, []).get(from)!).push([id, to, len]); (adj.get(to) || adj.set(to, []).get(to)!).push([id, from, len]) }
    // Valves and FCVs are delivered as split nodes (e.g. 2379-A / 2379-B) with the valve itself as the link between
    // them; join the two halves (zero length) so the path can cross a valve. Without this no node was reachable (UI-07).
    for (const n of [...adj.keys()]) { const m = /^(.+)-([AB])$/.exec(n); if (!m) continue; const o = `${m[1]}-${m[2] === 'A' ? 'B' : 'A'}`; if (adj.has(o) && !adj.get(n)!.some(e => e[1] === o)) { adj.get(n)!.push(['valve ' + m[1], o, 0]); adj.get(o)!.push(['valve ' + m[1], n, 0]) } }
    const start = 'OHT'; const dist = new Map([[start, 0]]); const prev = new Map<string, string>(); const q = [start]; const seen = new Set<string>()
    while (q.length) { q.sort((a, b) => dist.get(a)! - dist.get(b)!); const n = q.shift()!; if (seen.has(n)) continue; seen.add(n); if (n === target) break
      for (const [, o, len] of adj.get(n) || []) { const nd = dist.get(n)! + (len || 0); if (nd < (dist.get(o) ?? Infinity)) { dist.set(o, nd); prev.set(o, n); q.push(o) } } }
    if (!dist.has(target)) return []; const out: { node: string; x: number }[] = []; let c: string | undefined = target; while (c) { out.unshift({ node: c, x: Math.round(dist.get(c)!) }); c = prev.get(c) } return out
  }, [d, target])
  if (!d || !path) return <Page id={screen.id} title={<>Pressure profile <DtwChip /></>}><Loading /></Page>
  const np = nodePressure(d.twin, v.run, t); const pts = path.map(p => ({ ...p, p: np[p.node] ?? null })).filter(p => p.p != null) as { node: string; x: number; p: number }[]
  const W = 760, Hh = 240, maxX = Math.max(1, ...pts.map(p => p.x)), maxP = Math.max(30, ...pts.map(p => p.p)); const sx = (x: number) => 40 + x / maxX * (W - 60), sy = (p: number) => Hh - 30 - p / maxP * (Hh - 50)
  const sens = SENSORS.filter(s => s.node && path.some(p => p.node === s.node))
  return (<Page id={screen.id} title={<>Pressure profile <span className="proposed-badge">Proposed</span> <DtwChip /></>} sub="Modelled pressure along the shortest pipe path from the OHT to a chosen node, with live values at sensors on the path. Not in PRD v2.4.1: shown as a Proposed view (DECISIONS)." actions={<RunChip />}>
    <div className="flex gap-2 items-center"><label>To node <select className="inp" value={target} onChange={e => setTarget(e.target.value)}>{SENSORS.filter(s => s.node).map(s => <option key={s.tag} value={s.node}>{s.node} ({s.tag})</option>)}</select></label><label className="grow flex gap-2 items-center">Time <input type="range" className="grow" min={RUN_START} max={RUN_END} step={H} value={t} onChange={e => setT(+e.target.value)} /> {fmtIst(t)}</label></div>
    <svg viewBox={`0 0 ${W} ${Hh}`} className="profile-svg" role="img" aria-label={`Pressure profile from OHT to ${target}`}>
      <line x1={40} x2={W - 20} y1={sy(21)} y2={sy(21)} className="ref-line" /><text x={44} y={sy(21) + 14} className="ax">21 m terminal target</text>
      <polyline fill="none" className="model-line" points={pts.map(p => `${sx(p.x)},${sy(p.p)}`).join(' ')} />
      {sens.map(s => { const p = path.find(x => x.node === s.node)!; const L = t <= now() ? liveAt(d.twin, s, t).v : null; return L == null ? null : <g key={s.tag}><circle cx={sx(p.x)} cy={sy(L)} r={5} className="live-pt" /><text x={sx(p.x) > W - 160 ? sx(p.x) - 8 : sx(p.x) + 6} y={sy(L) - 8} textAnchor={sx(p.x) > W - 160 ? 'end' : 'start'} className="ax">{s.tag} live {L} m</text></g> })}
      <text x={40} y={Hh - 8} className="ax">OHT 0 m</text><text x={W - 20} y={Hh - 8} textAnchor="end" className="ax">{target} {maxX.toLocaleString('en-IN')} m</text><text x={4} y={sy(maxP)} className="ax">{Math.round(maxP)} m</text>
    </svg>
    <KindLegend kinds={['model', 'live']} /><div className="txt s">{path.length} nodes on the path · run {v.run}</div>
  </Page>)
}

/** WEB-DTW-05 Model health. */
export function ModelHealth({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const { user } = useSession(); const dma = useTwinDma(); const hs = useMemo(() => d ? health(d.twin).filter(h => inTwinDma(dma, h.s.dma)) : [], [d, v.drift, v.tolerance_m, v.run, dma])
  const [tag, setTag] = useState(SENSORS[3].tag); const s = SENSORS.find(x => x.tag === tag) || SENSORS[3]
  if (!d) return <Page id={screen.id} title={<>Model health <DtwChip /></>}><Loading /></Page>
  const drift = hs.filter(x => x.driftH >= 2)
  return (<Page id={screen.id} title={<>Model health <DtwChip /></>} sub={`Live minus model at each mapped sensor (residual). A sensor drifts when the residual is outside the tolerance (±${v.tolerance_m} m pressure, Proposed) for 2 h or more. Drift asks for recalibration (M4-31); the model is never changed silently.`} actions={<RunChip />}>
    <DmaNote dma={dma} empty={!!dma && !hs.length} />
    {drift.length ? <div className="ban warn" role="alert">Model drift: {drift.map(x => `${x.s.tag} (${x.driftH} h, residual ${x.residual} ${x.s.unit})`).join(', ')}. {['DE', 'SA', 'PA'].includes(user?.role || '') ? <Link to="/gis/web-m4-14">Start a calibration</Link> : 'The Design Engineer is notified.'}</div> : <div className="ban ok">All sensors within tolerance. Agreement {agreementPct(hs)} %.</div>}
    <DataTable rows={hs.map(h => ({ id: h.s.tag, ...h }))} onRow={r => setTag(r.id)} exportName="model_health" empty="No twin sensor in this DMA."
      columns={[{ key: 'id', label: 'Sensor', render: r => <span data-tag={r.id}>{r.id}</span> }, { key: 'l', label: 'Location', render: (r: Health) => r.s.label }, { key: 'live', label: 'Live', render: (r: Health) => fmtV(r.live, r.s.unit) }, { key: 'model', label: 'Model', render: (r: Health) => fmtV(r.model, r.s.unit) },
        { key: 'residual', label: 'Residual', render: (r: Health) => r.residual == null ? '—' : (r.residual > 0 ? '+' : '') + r.residual + ' ' + r.s.unit }, { key: 'ok', label: 'State', render: (r: Health) => r.ok == null ? <Status v="closed" label="No live value" /> : r.driftH >= 2 ? <Status v="failed" label={`Drift ${r.driftH} h`} /> : r.ok ? <Status v="passed" label="Within tolerance" /> : <Status v="pending" label="Outside (under 2 h)" />, text: (r: Health) => r.ok ? 'ok' : 'out' },
        { key: 'trend', label: 'Residual, 24 h', render: (r: Health) => <Spark v={r.trend} /> }]} />
    <div className="card p-3 mt-3"><TagChart title={`${tag}: live vs model, 48 h`} from={now() - 48 * H} to={now()} exportName={'model_health_' + tag} specs={[{ name: tag + ' · Live', kind: 'live', unit: s.unit, sample: t => liveAt(d.twin, s, t) }, { name: tag + ' · Model', kind: 'model', unit: s.unit, sample: t => modelAt(d.twin, s, t), note: RUNS[v.run].label }]} /></div>
    <div className="flex gap-2 mt-2"><Link className="btn btn-secondary" to="/gis/web-m4-14">Calibration</Link><Link className="btn btn-secondary" to="/gis/web-m4-07">Validation report</Link></div>
  </Page>)
}
function Spark({ v }: { v: (number | null)[] }) { const xs = v.map((x, i) => [i, x] as const).filter(([, x]) => x != null) as [number, number][]; if (!xs.length) return <span>—</span>; const m = Math.max(1, ...xs.map(([, x]) => Math.abs(x))); return <svg width={96} height={22} aria-hidden><line x1={0} x2={96} y1={11} y2={11} stroke="#ccc" /><polyline fill="none" stroke="currentColor" points={xs.map(([i, x]) => `${i * 4},${11 - x / m * 10}`).join(' ')} /></svg> }

/** WEB-DTW-07 Supply and demand per DMA. */
export function SupplyDemand({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const { user } = useSession(); const dma = useTwinDma(); const flows = SENSORS.filter(s => s.kind === 'flow' && inTwinDma(dma, s.dma))
  if (!d) return <Page id={screen.id} title={<>Supply and demand <DtwChip /></>}><Loading /></Page>
  return (<Page id={screen.id} title={<>Supply and demand <DtwChip /></>} sub="DMA inlet flow: live vs model, with the demand forecast where the ULB is ready (TP-12). Supply hours and pressure from the model." actions={<RunChip />}>
    <DmaNote dma={dma} empty={!!dma && !flows.length} />
    <div className="kpis">{Object.entries(DMA_KPI).filter(([k]) => inTwinDma(dma, k)).map(([k, x]) => <Kpi key={k} label={k} value={`${x.supply_h} h supply`} sub={<>Avg pressure {x.pressure} m{!isViewer(user?.role) && <> · NRW {x.nrw} %</>}</>} />)}</div>
    {flows.map(s => <div key={s.tag} className="card p-3 mt-2"><TagChart title={`${s.tag} · ${s.label}`} from={now() - 24 * H} to={Math.min(RUN_END, now() + 12 * H)} height={200} exportName={'supply_' + s.dma} specs={[{ name: s.tag + ' · Live', kind: 'live', unit: s.unit, sample: t => liveAt(d.twin, s, t) }, { name: s.tag + ' · Model', kind: 'model', unit: s.unit, sample: t => modelAt(d.twin, s, t), note: RUNS[v.run].label }]} markers={[{ t: now(), label: 'Now' }]} /></div>)}
    <div className="txt s mt-2">Daily demand forecast: <Link to="/water-balance/web-m5-14">Demand forecast</Link>.</div>
  </Page>)
}

/** WEB-DTW-08 Tank outlook (TP-13). */
export function TankOutlook({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const s = SENSORS[7]
  if (!d) return <Page id={screen.id} title={<>Tank outlook <DtwChip /></>}><Loading /></Page>
  const tk = d.twin.tanks[0]; const area = Math.PI * tk.diameter ** 2 / 4; const lv = liveAt(d.twin, s, now()).v ?? 0
  const lvls: number[] = d.twin.runs[v.run].tank_level.OHT; const peakI = lvls.indexOf(Math.max(...lvls)); const minI = lvls.indexOf(Math.min(...lvls))
  const outM3h = 760; const hoursToEmpty = +((lv - tk.min_level) * area / outM3h).toFixed(1)
  return (<Page id={screen.id} title={<>Tank outlook <DtwChip /></>} sub="Live level, the modelled level over the run horizon and time to empty at the current outflow (TP-13). Overflow and empty risks from the model." actions={<RunChip />}>
    <div className="kpis"><Kpi label="OHT level (live)" value={`${lv} m`} sub={`${Math.round(lv / tk.max_level * 100)} % of ${tk.max_level} m`} /><Kpi label="Time to empty (at 760 m³/h out)" value={`${hoursToEmpty} h`} sub={`Volume ${Math.round((lv - tk.min_level) * area).toLocaleString('en-IN')} m³ above minimum`} />
      <Kpi label="Model peak in horizon" value={`${lvls[peakI]} m`} sub={fmtIst(RUN_START + peakI * 900e3)} /><Kpi label="Model minimum in horizon" value={`${lvls[minI]} m`} sub={fmtIst(RUN_START + minI * 900e3)} /></div>
    {lvls[peakI] / tk.max_level > 0.95 && <div className="ban warn mt-2">Overflow risk: model level reaches {Math.round(lvls[peakI] / tk.max_level * 100)} % at {fmtIstTime(RUN_START + peakI * 900e3)}. See <Link to="/gis/web-m4-13">Recommendations</Link> (advice only).</div>}
    <div className="card p-3 mt-2" data-tag="LIT 101"><TagChart title="OHT level: live, model to end of run" from={now() - 24 * H} to={RUN_END} exportName="tank_outlook" refs={[{ y: tk.max_level, label: 'Max level', tone: 'limit' }, { y: tk.min_level, label: 'Min level', tone: 'alarm' }]} markers={[{ t: now(), label: 'Now' }]}
      specs={[{ name: 'LIT 101 · Live', kind: 'live', unit: 'm', sample: t => liveAt(d.twin, s, t) }, { name: 'OHT · Model', kind: 'model', unit: 'm', sample: t => modelAt(d.twin, s, t), note: RUNS[v.run].label }]} /></div>
    <div className="txt s">Other tanks in Jhansi are not in the delivered model; their days-to-empty uses SCADA level only: <Link to="/scada/web-m5-08">Tank days-to-empty</Link>.</div>
  </Page>)
}

/** WEB-DTW-09 Anomalies (twin-detected). */
export function Anomalies({ screen }: { screen: Screen }) {
  const d = useTwin(); const v = useV12(); const nav = useNavigate(); const dma = useTwinDma()
  const hs = useMemo(() => d ? health(d.twin) : [], [d, v.drift, v.tolerance_m])
  const all = [
    { id: 'AN-JHS-0031', at: BURST.at, kind: 'Burst signature', where: 'DMA-03 · near P-471', detail: `Inlet flow +${BURST.flow_pct} %, AZP −${BURST.drop_m} m vs model`, link: BURST.alarm, state: 'Closed (isolated 12:46)' },
    { id: 'AN-JHS-0034', at: istAt(9, 3, 0), kind: 'Data gap', where: `${SENSORS[5].tag} · DMA-02 inlet`, detail: '45 min without data (03:00–03:45); not filled (SEC-19)', link: '', state: 'Closed' },
    { id: 'AN-JHS-0035', at: istAt(9, 9, 0), kind: 'Late values', where: `${SENSORS[1].tag} · DMA-02 AZP`, detail: 'Values arrived up to 25 min late', link: '', state: 'Closed' },
    ...hs.filter(h => h.driftH >= 2).map(h => ({ id: 'AN-JHS-0040', at: now() - h.driftH * H, kind: 'Model drift', where: `${h.s.tag} · ${h.s.label}`, detail: `Residual ${h.residual} ${h.s.unit} for ${h.driftH} h`, link: '', state: 'Open' })),
  ]
  const rows = all.filter(r => !dma || r.where.includes(dma))
  return (<Page id={screen.id} title={<>Anomalies and bursts <DtwChip /></>} sub="Where live departs from the model or from the expected pattern. Each links to the alarm, loss event or playback. Not visible to the Viewer role." actions={<RunChip />}>
    <DmaNote dma={dma} />
    <DataTable rows={rows} exportName="twin_anomalies" empty={dma ? `No anomaly in ${dma}.` : 'No anomalies.'} columns={[{ key: 'id', label: 'ID' }, { key: 'at', label: 'From', render: r => fmtIst(r.at) }, { key: 'kind', label: 'Type' }, { key: 'where', label: 'Where' }, { key: 'detail', label: 'Detail', wrap: true }, { key: 'state', label: 'State', wrap: true },
      { key: 'go', label: '', wrap: true, render: r => <span className="flex flex-col gap-1"><Link to={`/gis/web-m5-15?t=${r.at - 30 * 60e3}${r.link ? '&alarm=' + r.link : ''}`} onClick={e => e.stopPropagation()}>Replay this alarm</Link>{r.link && <a href="#" onClick={e => { e.preventDefault(); e.stopPropagation(); nav(`/alarms/web-m6-02?id=${r.link}`) }}>Alarm</a>}</span> }]} />
  </Page>)
}
const istAt = (day: number, h: number, m: number) => Date.UTC(2026, 11, day, h, m) - IST

/** WEB-DTW-10 Maintenance signals (prompt v1.2 §10.3; BA decision 13-12-2026 Q3, D-40): predictive maintenance
 *  (TP-54, EXP), meter battery depletion (TP-21) and sensor calibration due (TP-22). Leak likelihood (TP-16) stays a
 *  layer on Network state. All three tabs follow the scope bar (ULB / DMA / Sub-DMA). */
export function MaintenanceOutlook({ screen }: { screen: Screen }) {
  const sq = useScopeQ(); const { data, error } = useApi<any>(`/admin/wms/maintenance-signals?${sq}`, [sq]); const [sp, setSp] = useSearchParams()
  const tab = (sp.get('tab') || 'predict') as 'predict' | 'battery' | 'cal'
  const T = (k: typeof tab, l: React.ReactNode) => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setSp(p => { p.set('tab', k); return p }, { replace: true })}>{l}</button>
  const title = <>Maintenance signals <DtwChip /></>
  if (!data) return <Page id={screen.id} title={title}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const pl = (n: number) => `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'}`
  return (<Page id={screen.id} title={title} sub={`${data.ulb_name}: assets and instruments that need attention soon. Advice for the PM plan; nothing here changes the network (SEC-01).`}>
    <div role="tablist" aria-label="Maintenance signals" className="flex gap-2 flex-wrap mb-2">
      {T('predict', <>Predictive maintenance <span className="exptag">EXP</span> ({data.predict.length})</>)}{T('battery', `Meter battery (${data.battery.length})`)}{T('cal', `Sensor calibration due (${data.calibration.filter((r: any) => r.status !== 'ok').length})`)}
    </div>
    {tab === 'predict' && (!data.expansion ? <div className="ban info" role="note">Predictive maintenance (TP-54) is a Phase 1 Expansion feature. EXP features are off for {data.ulb_name}: turn them on in Demo controls (CA-07).</div>
      : <DataTable rows={data.predict} rowKey={(r: any) => r.pump} exportName="maintenance_predictive" empty="No predictive signals in your scope."
        columns={[{ key: 'asset', label: 'Asset', wrap: true, render: (r: any) => <Link to={`/assets/web-m7-02?id=${r.asset_id}`}>{r.asset}</Link>, text: (r: any) => r.asset }, { key: 'signal', label: 'Signal', render: (r: any) => `${r.signal} ${r.drift}` },
          { key: 'issue', label: 'Predicted issue', wrap: true }, { key: 'confidence', label: 'Confidence', render: (r: any) => `${r.confidence} %` }, { key: 'check', label: 'Recommended check', wrap: true }, { key: 'due', label: 'Due', render: (r: any) => fmtDate(r.due) },
          { key: 'wo', label: '', render: (r: any) => <ExpButton label="Raise work order" to={`/work-orders?asset=${r.asset_id}`} /> }]} />)}
    {tab === 'battery' && <><div className="txt s">Meters whose battery voltage trend reaches {data.battery_min_v} V (depletion, Proposed threshold) within 12 months. Trend: last 6 monthly readings.</div>
      <DataTable rows={data.battery} rowKey={(r: any) => r.dev_eui} exportName="maintenance_meter_battery" empty="No meter in your scope is predicted to run out of battery within 12 months."
        columns={[{ key: 'dev_eui', label: 'DevEUI', render: (r: any) => <Link className="mono" to={`/meters/web-m3-02?eui=${r.dev_eui}`}>{r.dev_eui}</Link>, text: (r: any) => r.dev_eui }, { key: 'connection', label: 'Connection', render: (r: any) => <span className="mono">{r.connection}</span>, text: (r: any) => r.connection },
          { key: 'dma', label: 'DMA', render: (r: any) => r.dma_id ? 'DMA-' + r.dma_id.split('_')[2] + (r.sub_dma_id ? ' · ' + r.sub_dma_id.split('_')[3].toUpperCase() : '') : '—' }, { key: 'battery_v', label: 'Battery now', render: (r: any) => `${r.battery_v.toFixed(2)} V` },
          { key: 'trend', label: 'Trend (6 months)', render: (r: any) => <><Spark v={r.trend.map((x: number) => x - r.trend[0])} /> <span className="txt s">−{r.slope.toFixed(3)} V/month</span></>, text: (r: any) => `-${r.slope} V/month` },
          { key: 'depletion', label: 'Predicted depletion', render: (r: any) => <>{fmtDate(r.depletion)} <span className="txt s">({r.months} months)</span></>, text: (r: any) => r.depletion }]} /></>}
    {tab === 'cal' && <DataTable rows={data.calibration} rowKey={(r: any) => r.id} exportName="maintenance_calibration_due" empty="No sensor in your scope."
      columns={[{ key: 'instrument', label: 'Instrument' }, { key: 'tag', label: 'Tag', render: (r: any) => <span className="mono">{r.tag}</span>, text: (r: any) => r.tag }, { key: 'site', label: 'Site' }, { key: 'last', label: 'Last calibrated', render: (r: any) => fmtDate(r.last) }, { key: 'due', label: 'Due', render: (r: any) => fmtDate(r.due) },
        { key: 'status', label: 'Status', text: (r: any) => r.status, render: (r: any) => r.status === 'overdue' ? <Status v="failed" label={`Overdue · ${pl(r.days)}`} /> : r.status === 'due_soon' ? <Status v="pending" label={`Due in ${pl(r.days)}`} /> : <Status v="passed" label="OK" /> },
        { key: 'go', label: '', wrap: true, render: (r: any) => <span className="flex gap-2">{r.asset ? <Link to={`/assets/web-m7-02?id=${r.asset}`}>Asset</Link> : <span className="txt s">No asset record</span>}<a href="#" data-tag={r.tag} onClick={e => e.preventDefault()}>Tag graph</a></span> }]} />}
    <div className="txt s mt-2">Leak likelihood by pipe (TP-16, EXP) is a layer on <Link to="/twin/network?layer=leak">Network state</Link>. Calibrations are recorded on <Link to="/alarms/web-m6-06">Sensor calibration due</Link> (maker-checker).</div>
  </Page>)
}

/** WEB-DTW-11 Pump operating points (EXP). */
export function PumpPoints({ screen }: { screen: Screen }) {
  const exp = useExp(); const { scope } = useSession(); const [all, setAll] = useState(false)
  // The scope bar filters the list (UI-12): only pumps of the selected ULB unless "All ULBs" is chosen here.
  const inScope = scope.ulb ? PUMPS.filter(x => x.ulb_id === scope.ulb) : PUMPS; const rows = all || !scope.ulb ? PUMPS : inScope
  const [pick, setId] = useState<string | null>(null); const id = pick && rows.some(r => r.id === pick) ? pick : (rows[0] || PUMPS[0]).id
  const p = PUMPS.find(x => x.id === id)!; const c = fitCurve(p)
  const live = { q: Math.round(p.duty_lpm * 0.92), h: +(c.H(p.duty_lpm * 0.92) - 1.8).toFixed(1) }; const sim = { q: Math.round(p.duty_lpm * 0.95), h: +c.H(p.duty_lpm * 0.95).toFixed(1) }
  return (<Page id={screen.id} title={<>Pump operating points <span className="exptag">EXP</span> <DtwChip /></>} sub="Live operating point (flow, head) on the datasheet Q–H curve, beside the modelled point. Pump efficiency vs curve is M5-10 (EXP, where a curve is saved).">
    {!exp ? <div className="ban info">Phase 1 Expansion. Turn on “EXP features” in Demo controls.</div> : <>
      {scope.ulb && inScope.length === 0 && !all && <div className="ban warn" role="note">Datasheet awaited for {ULB_DEMAND[scope.ulb]?.name || 'this ULB'}: no pump curve has been received yet (electrical data of 12-12-2026), so there is no operating point to show. <button className="btn btn-secondary btn-sm" onClick={() => setAll(true)}>Show pumps of all ULBs</button></div>}
      {scope.ulb && all && <div className="ban info" role="note">Showing the pumps of all ULBs (datasheet library). <button className="btn btn-secondary btn-sm" onClick={() => setAll(false)}>Back to {ULB_DEMAND[scope.ulb]?.name || 'my scope'}</button></div>}
      {rows.length > 0 && <><DataTable rows={rows} onRow={r => setId(r.id)} columns={[{ key: 'id', label: 'Pump' }, { key: 'ulb', label: 'ULB' }, { key: 'kw', label: 'kW' }, { key: 'duty_lpm', label: 'Duty LPM' }, { key: 'head_m', label: 'Head m' }, { key: 'src', label: 'Curve', render: () => 'Datasheet (3-point fit)' }]} />
      <div className="card p-3 mt-2"><b>{id} · {p.ulb}</b><KindLegend kinds={['live', 'model']} /><PumpCurveChart pumpId={id} live={live} sim={sim} /></div></>}</>}
  </Page>)
}

/** WEB-DTW-12 Water quality (live only; not modelled). */
export function TwinWaterQuality({ screen }: { screen: Screen }) {
  const tags = ['RCA 305', 'NTU 304', 'RCA 333', 'NTU 334']
  return (<Page id={screen.id} title={<>Water quality map <DtwChip /></>} sub="Residual chlorine and turbidity: live values against the allowed band. Water quality is not modelled in Phase 1 (no chlorine decay or water age); Model panels show “Not available”.">
    <div className="grid2">{tags.map(tag => <div key={tag} className="card p-3" data-tag={tag}><div className="tc-h"><b>{tag} · {tagDef(tag)?.label || ''}</b><span className="txt s">{tagDef(tag)?.site === 'TW3' ? 'TW-3 Lahargird' : tagDef(tag)?.site === 'DMA3' ? 'DMA-03 inlet' : tagDef(tag)?.site} · last 24 h</span><KindLegend kinds={['live']} /></div><TagChart title={tag} compact height={180} from={now() - 24 * H} to={now()} specs={[{ name: tag + ' · Live', kind: 'live', unit: tag.startsWith('RCA') ? 'mg/L' : 'NTU', sample: t => liveSample(tag, t) }]}
      bands={tag.startsWith('RCA') ? [{ lo: 0.2, hi: 1.0, label: 'Allowed 0.2–1.0 mg/L', tone: 'ok' }] : []} refs={tag.startsWith('NTU') ? [{ y: 1, label: 'IS 10500: 1 NTU', tone: 'alarm' }] : []} />
      <div className="na-graph txt s">Model: Not available – water quality is not modelled (PRD v2.4.1)</div></div>)}</div>
  </Page>)
}

/** WEB-DTW-13 Scenarios: Phase 2 cards (brief items mapped per prompt §10.6). */
export function Scenarios({ screen }: { screen: Screen }) {
  const cards: [string, string, string][] = [['What-if: pipe failure', 'Close valves around a pipe and see who loses supply and the pressure change.', 'M4-13 · Phase 2'], ['What-if: network expansion', 'Add a colony or a main and size it.', 'M4-13 · Phase 2'], ['Real-time calibration', 'Continuous automatic calibration from live data.', 'M4-31 full network · Phase 2'],
    ['Pump scheduling optimisation', 'Energy-optimal pump schedules from tariffs and demand.', 'Phase 2'], ['Water age and chlorine decay', 'EPANET quality simulation.', 'Not in PRD v2.4.1'], ['Control from the twin', 'Set-points or valve commands from the twin.', 'Out of scope (SEC-01, read-only)'], ['Network editing in the WMS', 'Edit pipes, nodes and valves.', 'M4-12 · Phase 2']]
  return (<Page id={screen.id} title={<>Scenarios <DtwChip /></>} sub="Items in the Digital Twin brief that are not in Phase 1. Shown greyed so the scope is clear; nothing here runs.">
    <div className="grid-cards">{cards.map(([t, d, ph]) => <div key={t} className="card p-3 phase2" aria-disabled="true"><b>{t}</b><div className="txt s">{d}</div><span className="p2-badge">Not in Phase 1</span> <span className="txt s">{ph}</span></div>)}</div>
    <div className="txt s mt-2">Run set-up for Phase 1 simulations (6–48 h on the approved model): <Link to="/gis/web-m4-11">Run set-up</Link>.</div>
  </Page>)
}

/** WEB-DTW-14 Twin settings (SA). */
export function TwinSettings({ screen }: { screen: Screen }) {
  const v = useV12(); const { user } = useSession(); const sa = user?.role === 'SA' || user?.role === 'PA'
  const set = (p: Parameters<typeof setV12>[0], what: string) => { if (!sa) return toast.error('Only the Super Admin changes twin settings'); setV12(p); audit(user!, 'twin_settings', 'dtw', what); toast.success('Saved', { description: 'Audited.' }) }
  return (<Page id={screen.id} title={<>Digital Twin settings <DtwChip /></>} sub="Run used by the twin, model-health tolerance, scheduled refresh and the forecast flag per ULB. Super Admin only; every change is audited.">
    {!sa && <div className="ban info">View only for your role.</div>}
    <div className="card p-4 form2">
      <label>Run shown by the twin<select className="inp" disabled={!sa} value={v.run} onChange={e => set({ run: e.target.value as RunId }, 'run ' + e.target.value)}>{Object.keys(RUNS).map(r => <option key={r}>{r}</option>)}</select></label>
      <label>Model-health tolerance (pressure) <span className="proposed-badge">Proposed</span><input className="inp" type="number" step="0.5" disabled={!sa} value={v.tolerance_m} onChange={e => set({ tolerance_m: +e.target.value }, 'tolerance ' + e.target.value)} /><small>m · SRS gives no value</small></label>
      <label className="sw-l"><Switch disabled={!sa} checked={v.refresh} onCheckedChange={c => set({ refresh: c }, 'scheduled refresh ' + c)} /> Scheduled twin refresh <span className="proposed-badge">Proposed</span> (off by default)</label>
    </div>
    <h3 className="mt-3">Forecast flag per ULB (TP-12)</h3>
    <DataTable rows={Object.entries(ULB_DEMAND).map(([k, u]) => ({ id: k, name: u.name, days: v.readiness[k] ?? 0, on: !!v.forecast_on[k] }))} columns={[{ key: 'name', label: 'ULB' }, { key: 'days', label: 'Clean daily flow', render: r => `${r.days} of ${READY_DAYS} days` },
      { key: 'on', label: 'Forecast', render: r => r.days < READY_DAYS ? <span className="txt s">Not ready (needs {READY_DAYS} days)</span> : <Switch disabled={!sa} checked={r.on} onCheckedChange={c => set({ forecast_on: { ...v.forecast_on, [r.id]: c } }, `forecast ${r.name} ${c}`)} aria-label={'Forecast for ' + r.name} /> }]} />
  </Page>)
}

/** WEB-M5-14 Demand forecast (Prophet + ARIMA) – keeps its ID, now under DTW. */
export function Forecasts({ screen }: { screen: Screen }) {
  const v = useV12(); const { scope } = useSession(); const [ulb, setUlb] = useState(scope.ulb && ULB_DEMAND[scope.ulb] ? scope.ulb : 'ulb_jhs')
  const [area, setArea] = useState('ULB'); const [h, setH] = useState<7 | 30>(7); const [method, setMethod] = useState<'prophet' | 'arima'>('prophet')
  const ready = (v.readiness[ulb] ?? 0) >= READY_DAYS; const on = ready && v.forecast_on[ulb]
  const s = useMemo(() => forecastSeries(ulb, area, h, method), [ulb, area, h, method]); const m = mape(ulb, area, h)
  const u = ULB_DEMAND[ulb]
  return (<Page id={screen.id} title={<>Demand forecast <span className="exptag">EXP</span> <DtwChip /></>} sub="Daily demand per ULB and DMA, 7 or 30 days ahead, by Prophet and ARIMA (TP-12). Forecasts are computed overnight at 02:00 IST from clean daily flow; the page shows precomputed results with their error band and MAPE.">
    <div className="flex gap-2 flex-wrap items-center">
      <select className="inp" aria-label="ULB" value={ulb} onChange={e => { setUlb(e.target.value); setArea('ULB') }}>{Object.entries(ULB_DEMAND).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</select>
      <select className="inp" aria-label="Area" value={area} onChange={e => setArea(e.target.value)}><option value="ULB">Whole ULB</option>{u.dmas.map(([dm]) => <option key={dm}>{dm}</option>)}</select>
      <span role="radiogroup" aria-label="Horizon">{([7, 30] as const).map(x => <button key={x} role="radio" aria-checked={h === x} className={'fpill ' + (h === x ? 'on' : '')} onClick={() => setH(x)}>{x} days</button>)}</span>
      <span role="radiogroup" aria-label="Method">{(['prophet', 'arima'] as const).map(x => <button key={x} role="radio" aria-checked={method === x} className={'fpill ' + (method === x ? 'on' : '')} onClick={() => setMethod(x)}>{x === 'prophet' ? 'Prophet' : 'ARIMA'}</button>)}</span>
    </div>
    {!ready ? <div className="ban warn mt-2" role="status">Forecast not yet available: insufficient history. {u.name} has {v.readiness[ulb] ?? 0} of {READY_DAYS} days of clean daily flow (F-50). The forecast switches on when the Super Admin turns on the flag after 90 days.</div>
      : !on ? <div className="ban info mt-2">Ready ({v.readiness[ulb]} days) but the forecast flag is off for {u.name}. <Link to="/settings/digital-twin">Twin settings</Link></div> : <>
        <div className="kpis mt-2"><Kpi label={`MAPE · Prophet (${h} d)`} value={m.prophet + ' %'} sub={method === 'prophet' ? 'shown' : ''} /><Kpi label={`MAPE · ARIMA (${h} d)`} value={m.arima + ' %'} sub={method === 'arima' ? 'shown' : ''} /><Kpi label="Forecast run" value={fmtIstTime(s.runAt)} sub={`Data up to ${fmtIst(s.dataDate).slice(0, 10)}`} />
          {ulb === 'ulb_jhs' && area === 'ULB' && <Kpi label="Tomorrow" value="42.6 ML ± 6 %" sub="MAPE 7.1 % · Prophet" />}</div>
        <div className="card p-3 mt-2"><TagChart title={`${u.name} ${area === 'ULB' ? '' : area} daily demand (ML)`} aggLabel="Daily values (one bar per day)" from={s.days[0]} to={s.days[s.days.length - 1]} exportName={`forecast_${ulb}_${area}_${method}_${h}d`} markers={[{ t: dayStart(now()), label: 'Today' }]}
          specs={[{ name: 'Daily supply · Live', kind: 'live', unit: 'ML', bars: true, points: s.days.map((t, i) => [t + 12 * H, s.actual[i]]) }, { name: `Forecast · ${method === 'prophet' ? 'Prophet' : 'ARIMA'}`, kind: 'forecast', unit: 'ML', points: s.days.map((t, i) => [t + 12 * H, s.fc[i]]), band: s.days.map((t, i) => [t + 12 * H, s.lo[i], s.hi[i]]), note: `MAPE ${m[method]} % · horizon ${h} days` }]} /></div>
        <div className="txt s">The last 7 days show the back-test (forecast made before the day vs actual). Forecasts never replace measured supply in the water balance.</div></>}
  </Page>)
}

/** WEB-M5-15 Time-slider playback – keeps its ID, now under DTW. */
export function Playback({ screen }: { screen: Screen }) {
  const d = useTwin(); const [sp, setSp] = useSearchParams(); const { user } = useSession()
  const from = istAt(8, 0, 0), to = now()
  const [t, setT] = useState(() => Math.min(to, Math.max(from, +(sp.get('t') || 0) || BURST.at - 30 * 60e3))); const [play, setPlay] = useState(false); const [speed, setSpeed] = useState(15)
  useEffect(() => { if (!play) return; const id = setInterval(() => setT(x => { const n = x + speed * 60e3; if (n >= to) { setPlay(false); return to } return n }), 400); return () => clearInterval(id) }, [play, speed])
  useEffect(() => { const id = setTimeout(() => setSp(p => { p.set('t', String(t)); return p }, { replace: true }), 300); return () => clearTimeout(id) }, [t])
  const alarms = [...new Map((ops().alarms as any[]).map(a => [a.id, a])).values()].filter((a: any) => { const r = Date.parse(a.raised_at); return r >= from && r <= to && (a.dma_id || '').startsWith('dma_jhs') }).sort((a: any, b: any) => Date.parse(a.raised_at) - Date.parse(b.raised_at)).slice(0, 30)
  const [picked, setPicked] = useState<string | null>(null); const focus = picked || sp.get('alarm')
  if (!d) return <Page id={screen.id} title={<>Time-slider playback <DtwChip /></>}><Loading /></Page>
  const hs = SENSORS.map(s => { const L = liveAt(d.twin, s, t); const M = modelAt(d.twin, s, t); return { ...s, live: L, model: M, ok: L.v == null || M == null ? null : Math.abs(L.v - M) <= (s.kind === 'flow' ? Math.max(15, M * 0.12) : s.kind === 'level' ? 0.5 : 3) } })
  const burstOn = t >= BURST.at && t < BURST.isolated
  return (<Page id={screen.id} title={<>Time-slider playback <span className="exptag">EXP</span> <DtwChip /></>} sub="Replay recorded live values with alarms over the network, from 08-12-2026 00:00 IST to now. Model values appear inside the run horizon. Playback shows received data as received: gaps stay gaps (SEC-19).">
    {focus && <div className="ban info">Replaying alarm <b>{focus}</b> from 30 minutes before it was raised.</div>}
    <div className="twin-bar card p-2">
      <Button size="small" onClick={() => setPlay(p => !p)} aria-pressed={play}>{play ? 'Pause' : 'Play'}</Button>
      <select className="inp inp-s" aria-label="Speed" value={speed} onChange={e => setSpeed(+e.target.value)}><option value={5}>5 min per step</option><option value={15}>15 min per step</option><option value={60}>1 h per step</option></select>
      <input type="range" aria-label="Playback time" className="grow" min={from} max={to} step={5 * 60e3} value={t} onChange={e => setT(+e.target.value)} /><b>{fmtIst(t)}</b>
      <Button size="small" variant="secondary" onClick={() => setT(BURST.at - 10 * 60e3)}>Jump to burst</Button>
    </div>
    {burstOn && <div className="ban warn">Burst in DMA-03 · {BURST.alarm} raised {fmtIstTime(BURST.at)} · isolated {fmtIstTime(BURST.isolated)}</div>}
    <div className="twin-grid">
      <div><TwinMap gis={d.gis} colorBy="none" layers={{ dmas: true, pipes: true, nodes: false, valves: true, tanks: true, sensors: true }} sensors={hs} marker={burstOn && !isViewer(user?.role) ? { pipe: BURST_PIPE, label: 'Burst' } : null} height={420} /></div>
      <aside className="card p-3 twin-side"><b>Sensors at {fmtIstTime(t)}</b>
        <table className="mini"><thead><tr><th>Tag</th><th>Live</th><th>Model</th></tr></thead><tbody>{hs.map(s => <tr key={s.tag} data-tag={s.tag} className={s.ok === false ? 'bad' : ''}><td>{s.tag}</td><td>{s.live.v ?? <span className="chip">no data</span>}</td><td className="model-t">{s.model ?? '—'}</td></tr>)}</tbody></table>
        <hr /><b>Alarms in the window</b>
        <ul className="alist">{alarms.map((a: any) => <li key={a.id} className={(a.id === focus ? 'on ' : '') + (Date.parse(a.raised_at) <= t ? '' : 'future')}><button className="linklike" aria-current={a.id === focus || undefined} onClick={() => { setPicked(a.id); setT(Date.parse(a.raised_at) - 30 * 60e3) }}>{fmtIstTime(Date.parse(a.raised_at))} {a.id}</button> <span className="txt s">{a.rule}</span></li>)}</ul>
      </aside>
    </div>
    <div className="card p-3 mt-2"><TagChart title="DMA-03 around the playback time" height={200} from={t - 6 * H} to={t + 6 * H} markers={[{ t, label: 'Playback' }]} specs={[{ name: 'PIT 336 · Live', kind: 'live', unit: 'm', sample: x => liveAt(d.twin, SENSORS[2], x) }, { name: 'PIT 336 · Model', kind: 'model', unit: 'm', sample: x => modelAt(d.twin, SENSORS[2], x) }, { name: SENSORS[6].tag + ' · Live', kind: 'live', unit: 'm³/h', axis: 1, sample: x => liveAt(d.twin, SENSORS[6], x) }]} unit2="m³/h" /></div>
  </Page>)
}
