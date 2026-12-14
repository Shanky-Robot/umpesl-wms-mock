// SRS-M4-024 · Extended-period simulation, run in the browser (D-60).
// The delivered EPANET model of the chosen version is solved with epanet-js (EPANET 2.2, MIT) for 6–48 h in 6 h steps,
// in the v1.4 simulation worker (until v1.3 this ran on the main thread with the package default engine, 2.3.5: D-63).
// Results: tank level, node pressure and pipe flow over time. Hydraulics only: no water quality, no what-if scenarios
// and no calibration (those are Phase 2). Modelled values, never a measurement; nothing is written back to the model.
import { useMemo, useState } from 'react'
import { Button, Drawer } from '@medusajs/ui'
import { LineChart } from '../shr/charts'
import { useSession } from '../../auth/session'
import { api } from '../../lib/api'

export const EPS_ROLES = ['SA', 'DE']
const DURATIONS = [6, 12, 18, 24, 30, 36, 42, 48]
const r2 = (v: number) => Math.round(v * 100) / 100

export interface EpsResult {
  key: string; hours: number[]; tanks: Record<string, number[]>; pressure: Record<string, number[]>; flow: Record<string, number[]>
  junctions: string[]; service: string[]; ms: number; warnings: string[]; fileDuration: number; hydStep: number
}

/** Runs the model for `hours` and keeps hourly values (0 … hours). v1.4: solved in the simulation worker on EPANET 2.2
 *  (hyd/simClient.ts), so the page stays responsive; the file's own start time and patterns are kept. */
export async function runEps(key: string, hours: number): Promise<EpsResult> {
  const [{ inpText }, { runSimulation }, { parseInp, timeSec }] = await Promise.all([import('../hyd/data'), import('../hyd/simClient'), import('../hyd/inp')])
  const text = await inpText(key); const file = parseInp(text)
  const hydStep = timeSec(file.times['HYDRAULIC TIMESTEP'], 3600) / 3600; const fileDuration = timeSec(file.times.DURATION, 0) / 3600
  const res = await runSimulation('eps-' + key + '-' + Date.now(), text, { hours, hydStepMin: Math.min(60, hydStep * 60 || 60), reportStepMin: 60 })
  const pressure: Record<string, number[]> = {}, flow: Record<string, number[]> = {}, tanks: Record<string, number[]> = {}; const junctions: string[] = []
  res.node_ids.forEach((id, i) => { if (res.node_kind[i] === 0) { junctions.push(id); pressure[id] = res.pressure.map(row => r2(row[i])) } })
  res.link_ids.forEach((id, i) => { flow[id] = res.flow.map(row => r2(row[i])) })
  res.tank_ids.forEach((id, j) => { tanks[id] = res.tank_level.map(row => r2(row[j])) })
  const ends = new Set<string>(); for (const l of [...file.pumps, ...file.valves]) { ends.add(l.n1); ends.add(l.n2) }
  return { key, hours: res.times.map(t => t / 3600), tanks, pressure, flow, junctions, service: junctions.filter(id => !ends.has(id)), ms: res.ms, warnings: [...new Set(res.warnings)].slice(0, 8), fileDuration, hydStep }
}

export function EpsDrawer({ open, onClose, town, variants }: { open: boolean; onClose: () => void; town: string; variants: any[] }) {
  const { user } = useSession(); const can = EPS_ROLES.includes(user?.role || '')
  const [key, setKey] = useState(variants.find(v => v.approved)?.key || variants[0]?.key); const [hours, setHours] = useState(24)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [res, setRes] = useState<EpsResult | null>(null)
  const [hr, setHr] = useState(0); const [tank, setTank] = useState(''); const [node, setNode] = useState(''); const [pipe, setPipe] = useState('')
  const variant = variants.find(v => v.key === key)
  const run = async () => {
    setBusy(true); setErr(''); setRes(null)
    try {
      const r = await runEps(key, hours); setRes(r); setHr(0)
      const minOf = (id: string) => Math.min(...r.pressure[id])
      setTank(Object.keys(r.tanks)[0] || '')
      setNode(r.service.filter(id => r.pressure[id].every(v => Math.abs(v) < 1000)).sort((a, b) => minOf(a) - minOf(b))[0] || r.junctions[0] || '')
      setPipe(Object.keys(r.flow).sort((a, b) => Math.max(...r.flow[b].map(Math.abs)) - Math.max(...r.flow[a].map(Math.abs)))[0] || '')
      api('/admin/wms/audit/event', { method: 'POST', body: { action: 'simulation_run', entity: 'hydraulic_model', record: key, detail: `${town} · ${variant?.inp} · ${hours} h extended period · EPANET 2.2 in the browser` } }).catch(() => {})
    } catch (e: any) { setErr(String(e?.message || e)) } finally { setBusy(false) }
  }
  const labels = useMemo(() => (res?.hours || []).map(h => `${h} h`), [res])
  const lowAt = res ? res.junctions.filter(id => { const v = res.pressure[id][hr]; return v !== undefined && v < 21 && Math.abs(v) < 1000 }).length : 0
  return (<Drawer open={open} onOpenChange={o => !o && onClose()}><Drawer.Content data-screen-id="WEB-M4-24" style={{ maxWidth: 720, width: '100%' }}>
    <Drawer.Header><Drawer.Title>Extended-period simulation · {town}</Drawer.Title></Drawer.Header>
    <Drawer.Body style={{ overflow: 'auto' }}>
      <div className="ban info" role="note">EPANET 2.2 via epanet-js, runs in your browser. Hydraulics only (tank level, node pressure, pipe flow). Modelled, not a measurement. Water quality, what-if scenarios and calibration are not in Phase 1.</div>
      <div className="dwg-row" style={{ marginTop: 10 }}>
        <label className="fld"><span>Model version</span><select className="inp" value={key} onChange={e => { setKey(e.target.value); setRes(null) }} data-testid="eps-model">
          {variants.map(v => <option key={v.key} value={v.key}>{v.label} · {v.inp}{v.approved ? ' (approved)' : ''}</option>)}</select></label>
        <label className="fld" style={{ maxWidth: 160, minWidth: 120 }}><span>Duration</span><select className="inp" value={hours} onChange={e => { setHours(+e.target.value); setRes(null) }} data-testid="eps-hours">
          {DURATIONS.map(h => <option key={h} value={h}>{h} h</option>)}</select></label>
        <Button size="small" onClick={run} disabled={!can || busy || !key} isLoading={busy} data-testid="eps-run">Run simulation</Button>
      </div>
      {!can && <div className="txt s" style={{ marginTop: 4 }} data-testid="eps-denied">Running a simulation needs the simulation:run permission (Design Engineer, Super Admin). You can view the stored base and peak results.</div>}
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>The model did not solve: {err}</div>}
      {res && <div data-testid="eps-result" style={{ marginTop: 12 }}>
        <div className="subtle" style={{ fontSize: 12 }}>Solved {res.hours.length - 1} h in {res.ms} ms · {res.junctions.length} junctions · {Object.keys(res.flow).length} links · {Object.keys(res.tanks).length} tanks · report step 1 h (file: duration {res.fileDuration} h, hydraulic step {res.hydStep} h).</div>
        <label className="fld" style={{ marginTop: 10 }}><span>Time step: <b>{res.hours[hr]} h</b> · {lowAt} junctions below 21 m</span>
          <input type="range" min={0} max={res.hours.length - 1} value={hr} onChange={e => setHr(+e.target.value)} aria-label="Time step" data-testid="eps-step" /></label>
        <dl className="kv" style={{ marginBottom: 10 }}>
          {tank && <><dt>Tank {tank}</dt><dd>{res.tanks[tank][hr]} m level</dd></>}
          {node && <><dt>Node {node}</dt><dd>{res.pressure[node][hr]} m pressure</dd></>}
          {pipe && <><dt>Pipe {pipe}</dt><dd>{res.flow[pipe][hr]} L/s</dd></>}
        </dl>
        {Object.keys(res.tanks).length > 0 ? <>
          <label className="fld"><span>Tank</span><select className="inp" value={tank} onChange={e => setTank(e.target.value)}>{Object.keys(res.tanks).map(t => <option key={t}>{t}</option>)}</select></label>
          <LineChart title={`Tank level · ${tank}`} labels={labels} series={[{ name: tank, values: res.tanks[tank] }]} unit="m" dec={2} height={170} xTicks={8} /></>
          : <div className="subtle" style={{ fontSize: 12 }}>This model has no tanks.</div>}
        <label className="fld"><span>Node (the lowest-pressure service junction is chosen first; pump and valve end nodes are skipped)</span><select className="inp" value={node} onChange={e => setNode(e.target.value)}>{res.junctions.map(t => <option key={t}>{t}</option>)}</select></label>
        <LineChart title={`Node pressure · ${node}`} labels={labels} series={[{ name: node, values: res.pressure[node] || [] }]} refs={[{ y: 21, label: '21 m terminal pressure', tone: 'limit' }]} unit="m" dec={1} height={170} xTicks={8} />
        <label className="fld"><span>Pipe (the highest-flow link is chosen first)</span><select className="inp" value={pipe} onChange={e => setPipe(e.target.value)}>{Object.keys(res.flow).map(t => <option key={t}>{t}</option>)}</select></label>
        <LineChart title={`Pipe flow · ${pipe}`} labels={labels} series={[{ name: pipe, values: res.flow[pipe] || [] }]} unit="L/s" dec={1} height={170} xTicks={8} />
        {res.warnings.length > 0 && <details style={{ marginTop: 8 }}><summary className="txt s">{res.warnings.length} EPANET warning(s)</summary><ul className="txt s">{res.warnings.map(w => <li key={w}>{w}</li>)}</ul></details>}
      </div>}
    </Drawer.Body></Drawer.Content></Drawer>)
}
