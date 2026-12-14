// v1.4 §5 · Simulations tab: run set-up (WEB-M4-11), runs and results (WEB-M4-22). Runs are solved in the browser's simulation
// worker on EPANET 2.2 and recorded through POST /admin/wms/simulations (simulation:run = DE, SA; audited). Results: time bar
// with play, summary, up to 8 series (Model vs Live), advice-only recommendations (no Apply), run comparison with a
// difference map, and downloads (CSV, Excel, EPANET report, run .inp, PDF report; V14-Q4). Every value is Model with run ID.
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { now } from '@mock/db'
import type { SimRun } from '@mock/hyd'
import { useSession } from '../../auth/session'
import { api } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import { Status, Loading } from '../shr/kit'
import { LineChart } from '../shr/charts'
import { loadTwin, SENSORS, liveAt } from '../dtw/twin'
import { useHydStore } from './Shell'
import { versionsOf, approvedOf, loadInp, inpText, stepLabel } from './data'
import { ULB_OF_TOWN } from './view'
import { startSimulation, resolveLocally } from './simRun'
import { onQueue, queueState, cancelSimulation } from './simClient'
import { getResult } from './runs'
import { summarise, recommend, runInp, linkEnds, P_MIN, V_MAX, type RunSummary } from './summary'
import { auditedDownload, auditPrint, canDownload, csvOf, xlsOf, NO_DOWNLOAD } from './exports'
import { TimeBar } from './ModelMap'
import { rampOf, RAMP_DIVERGING } from './modelGeo'
import type { RunResult, RunSetup } from './engine'

export const SIM_ROLES = ['SA', 'DE']
const DURATIONS = [6, 12, 18, 24, 30, 36, 42, 48]
const istDate = (ms: number) => new Date(ms + 330 * 60e3).toISOString().slice(0, 10)
const ddmmyyyy = (iso: string) => iso.split('-').reverse().join('-')
export const runStatus = (r: SimRun) => <Status v={r.status === 'done' ? 'passed' : r.status === 'failed' ? 'failed' : r.status === 'running' ? 'acknowledged' : 'pending'} label={r.status === 'running' ? `Running ${r.progress ?? 0} %` : r.status[0].toUpperCase() + r.status.slice(1)} />
function useQueue() { const [q, setQ] = useState(queueState()); useEffect(() => onQueue(() => setQ(queueState())), []); return q }

// ── WEB-M4-11 run set-up ───────────────────────────────────────────────────────────────────────────────────────────────
export function RunSetupForm({ town }: { town: string }) {
  const { user } = useSession(); const nav = useNavigate(); const h = useHydStore(); const q = useQueue()
  const versions = versionsOf(town); const [key, setKey] = useState(approvedOf(town).key); useEffect(() => setKey(approvedOf(town).key), [town])
  const [hours, setHours] = useState(h.defaults.horizon_h || 24); const [date, setDate] = useState(istDate(now())); const [clock, setClock] = useState('06:00')
  const [hyd, setHyd] = useState(h.defaults.step_min || 15); const [rep, setRep] = useState(Math.max(60, h.defaults.step_min || 15)); const [mult, setMult] = useState(1)
  const [tankMode, setTankMode] = useState<'model' | 'live'>('model'); const [scen, setScen] = useState('Base demand, diurnal pattern'); const [m, setM] = useState<any>(null); const [twin, setTwin] = useState<any>(null)
  useEffect(() => { setM(null); loadInp(key).then(setM) }, [key]); useEffect(() => { if (town === 'jhansi') loadTwin().then(d => setTwin(d.twin)) }, [town])
  const liveLevels = useMemo(() => { if (!m || !twin) return {} as Record<string, { v: number; t: number }>; const out: Record<string, { v: number; t: number }> = {}
    for (const s of SENSORS.filter(x => x.kind === 'level' && x.tank)) { if (!m.tanks.some((t: any) => t.id === s.tank)) continue; for (let back = 0; back < 72; back++) { const t = Math.min(now(), Date.parse('2026-12-10T06:00:00+05:30')) - back * 3600e3; const l = liveAt(twin, s, t); if (l.v != null) { out[s.tank!] = { v: +l.v.toFixed(2), t }; break } } }
    return out }, [m, twin])
  const can = SIM_ROLES.includes(user?.role || ''); const ver = versions.find(v => v.key === key)!
  const [hh, mm] = clock.split(':').map(Number); const startSec = hh * 3600 + mm * 60
  const errs: string[] = []; if (rep < hyd) errs.push('The report step cannot be shorter than the hydraulic step.'); if (!(mult > 0 && mult <= 5)) errs.push('Demand multiplier must be above 0 and at most 5.')
  const submit = async () => {
    const setup: RunSetup = { hours, hydStepMin: hyd, reportStepMin: rep, startSec, multiplier: mult, ...(tankMode === 'live' ? { tankLevels: Object.fromEntries(Object.entries(liveLevels).map(([k2, v]) => [k2, v.v])) } : {}) }
    const boundary = tankMode === 'live' ? `Live tank levels (${Object.entries(liveLevels).map(([k2, v]) => `${k2} ${v.v} m at ${fmtDateTime(new Date(v.t).toISOString())}`).join(', ')})` : 'Model tank levels'
    try { const r = await startSimulation({ ulb_id: ULB_OF_TOWN[town], model_key: key, version: (h.versions.find(v => v.key === key)?.version) || ver.label, setup, scenario: scen, start_ist: `${ddmmyyyy(date)} ${clock}`, boundary })
      toast.success(`Run ${r.id} queued`, { description: 'Solving in your browser with EPANET 2.2 · audited (POST /admin/wms/simulations, 202).' }); nav(`/hydraulic-model/runs?town=${town}&id=${r.id}`)
    } catch (e: any) { toast.error('Run not started', { description: e?.message || String(e) }) }
  }
  return (<div data-testid="sim-setup">
    <div className="card p-4 form2">
      <label>Model version<select className="inp" value={key} onChange={e => setKey(e.target.value)} data-testid="sim-version">{versions.map(v => <option key={v.key} value={v.key}>{v.label} · {v.inp}{v.approved ? ' (approved)' : ' (not approved)'}</option>)}</select>{!ver?.approved && <small className="err-t">Not the approved version: results are for comparison only.</small>}</label>
      <label>Duration<select className="inp" value={hours} onChange={e => setHours(+e.target.value)} data-testid="sim-hours">{DURATIONS.map(x => <option key={x} value={x}>{x} h</option>)}</select><small>6 to 48 h (SRS-M4-024)</small></label>
      <label>Start date (IST)<input className="inp" type="date" value={date} onChange={e => setDate(e.target.value)} data-testid="sim-date" /></label>
      <label>Start time (IST)<input className="inp" type="time" step={900} value={clock} onChange={e => setClock(e.target.value)} data-testid="sim-time" /><small>Patterns start at this clock time</small></label>
      <label>Hydraulic step<select className="inp" value={hyd} onChange={e => setHyd(+e.target.value)} data-testid="sim-hyd">{[5, 15, 30, 60].map(x => <option key={x} value={x}>{x} min</option>)}</select></label>
      <label>Report step<select className="inp" value={rep} onChange={e => setRep(+e.target.value)} data-testid="sim-rep">{[15, 30, 60].map(x => <option key={x} value={x}>{x} min</option>)}</select></label>
      <label>Demand multiplier<input className="inp" type="number" min={0.1} max={5} step={0.05} value={mult} onChange={e => setMult(+e.target.value)} data-testid="sim-mult" /><small>1 = the model's demand; file value {m?.options['DEMAND MULTIPLIER'] || '1.0'}</small></label>
      <fieldset className="sim-tanks"><legend>Initial tank levels</legend>
        <label className="mm-chk"><input type="radio" name="tl" checked={tankMode === 'model'} onChange={() => setTankMode('model')} /> From the model file (V14-Q3 default){m ? ': ' + m.tanks.map((t: any) => `${t.id} ${t.init.toFixed(2)} m`).join(', ') || ' (no tanks)' : ''}</label>
        <label className="mm-chk"><input type="radio" name="tl" checked={tankMode === 'live'} disabled={!Object.keys(liveLevels).length} onChange={() => setTankMode('live')} data-testid="sim-live-tanks" /> Latest SCADA level <span className="live-chip">Live</span>{Object.keys(liveLevels).length ? ': ' + Object.entries(liveLevels).map(([k2, v]) => `${k2} ${v.v} m (${fmtDateTime(new Date(v.t).toISOString())})`).join(', ') : ' – no level tag mapped to a tank of this model'}</label></fieldset>
      <label>Scenario label<input className="inp" value={scen} onChange={e => setScen(e.target.value)} maxLength={80} /></label>
      <label>Engine<input className="inp" readOnly value="EPANET 2.2 (epanet-js 0.9.0, WebAssembly) · in your browser" /></label>
    </div>
    {errs.map(e => <div key={e} className="ban err mt-2">{e}</div>)}
    <div className="flex gap-2 mt-3 items-center">{can ? <Button onClick={submit} disabled={!!errs.length} data-testid="sim-run">Run simulation</Button> : <><Button disabled data-testid="sim-run">Run simulation</Button><span className="txt s">You do not have simulation:run. Design Engineer or Super Admin starts runs; you can open saved results.</span></>}
      {(q.running || q.queued.length > 0) && <span className="txt s" data-testid="sim-queue">Queue in this tab: {q.running ? `running ${q.running.replace(':local', '')}` : ''}{q.queued.length ? ` · ${q.queued.length} waiting` : ''}</span>}</div>
    <div className="txt s mt-2">Only run set-up changes (duration, steps, start time, demand multiplier, initial tank levels); pipes, valves and pumps are never changed. Not in Phase 1: what-if scenarios (M4-13), fire flow, pump optimisation, water quality.</div>
  </div>)
}

// ── WEB-M4-22 runs and results ─────────────────────────────────────────────────────────────────────────────────────────
export function RunsWorkspace({ town }: { town: string }) {
  const h = useHydStore(); const [sp, setSp] = useSearchParams(); const ulb = ULB_OF_TOWN[town]
  const rows = h.runs.filter(r => r.ulb_id === ulb); const sel = rows.find(r => r.id === sp.get('id')) || null
  const [cmp, setCmp] = useState<string[]>([]); const q = useQueue()
  const pick = (id: string) => { const n = new URLSearchParams(sp); n.set('id', id); setSp(n, { replace: true }) }
  return (<div data-testid="sim-runs">
    <div className="tbl-wrap"><table className="t"><thead><tr><th>Compare</th><th>Run</th><th>Model version</th><th>Duration</th><th>Step</th><th>Start (IST)</th><th>Set-up</th><th>Status</th><th>Started by</th><th></th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.id} className={'cl' + (sel?.id === r.id ? ' sel' : '')} onClick={() => pick(r.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && pick(r.id)} data-run={r.id}>
        <td onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={'Compare ' + r.id} disabled={r.status !== 'done' || (!cmp.includes(r.id) && cmp.length >= 2)} checked={cmp.includes(r.id)} onChange={e => setCmp(e.target.checked ? [...cmp, r.id] : cmp.filter(x => x !== r.id))} /></td>
        <td><code>{r.id}</code></td><td>{r.model}{r.model_key && !approvedOf(town).key.includes(r.model_key) && r.model_key !== approvedOf(town).key ? ' (not approved)' : ''}</td><td>{r.horizon_h} h</td><td>{r.step_min} min</td><td>{r.start_ist || fmtDateTime(r.at)}</td><td>{r.scenario}{r.setup?.multiplier && r.setup.multiplier !== 1 ? ` · × ${r.setup.multiplier}` : ''}</td>
        <td>{runStatus(r)}{r.status === 'running' && <progress max={100} value={r.progress || 0} className="sim-prog" aria-label={`${r.id} progress`} />}{r.error && <div className="txt s">{r.error}</div>}</td><td>{r.by}<div className="txt s">{fmtDateTime(r.at)}</div></td>
        <td onClick={e => e.stopPropagation()}>{r.status === 'done' && town === 'jhansi' && <Link to={`/twin/network?run=${r.id}`} className="lnk" data-testid="run-view-twin">View in twin</Link>}{(r.status === 'running' || r.status === 'queued') && (q.running === r.id || q.queued.includes(r.id) ? <button className="lnk" onClick={() => cancelSimulation(r.id)}>Stop</button> : <span className="txt s">Not running in this tab · <button className="lnk" onClick={() => api(`/admin/wms/simulations/${r.id}`, { method: 'PATCH', body: { status: 'failed', error: 'Interrupted: the browser tab that ran it was closed or reloaded' } }).catch(() => {})}>Mark as stopped</button></span>)}</td></tr>)}
        {!rows.length && <tr><td colSpan={10} className="txt s" style={{ textAlign: 'center', padding: 18 }}>No runs for this ULB yet.</td></tr>}</tbody></table></div>
    {cmp.length === 2 && <CompareRuns a={rows.find(r => r.id === cmp[0])!} b={rows.find(r => r.id === cmp[1])!} town={town} onClose={() => setCmp([])} />}
    {sel && cmp.length < 2 && <RunResults key={sel.id + sel.status} run={sel} town={town} />}
  </div>)
}

function useRunResult(run: SimRun): [RunResult | null, string, boolean] {
  const [res, setRes] = useState<RunResult | null>(null); const [err, setErr] = useState(''); const [solving, setSolving] = useState(false)
  useEffect(() => { let live = true; setRes(null); setErr('')
    if (run.status !== 'done') return
    getResult(run.id).then(r => { if (!live) return; if (r) { setRes(r); return } if (!run.model_key || !run.setup) { setErr('This run has no stored set-up.'); return }
      setSolving(true); resolveLocally(run).then(x => { if (live) setRes(x) }, e => { if (live) setErr(String(e?.message || e)) }).finally(() => live && setSolving(false)) })
    return () => { live = false } }, [run.id, run.status])
  return [res, err, solving]
}

export function RunResults({ run, town }: { run: SimRun; town: string }) {
  const { user } = useSession(); const [res, err, solving] = useRunResult(run); const [m, setM] = useState<any>(null); const [k, setK] = useState(0); const [playing, setPlaying] = useState(false); const [speed, setSpeed] = useState(1)
  const [twin, setTwin] = useState<any>(null); const [printing, setPrinting] = useState(false)
  useEffect(() => { if (run.model_key) loadInp(run.model_key).then(setM) }, [run.model_key]); useEffect(() => { if (town === 'jhansi') loadTwin().then(d => setTwin(d.twin)) }, [town])
  useEffect(() => { if (!playing || !res) return; const t = setInterval(() => setK(x => (x + 1) % res.times.length), 900 / speed); return () => clearInterval(t) }, [playing, res, speed])
  const ends = useMemo(() => m ? linkEnds(m) : new Set<string>(), [m]); const s: RunSummary | null = useMemo(() => res && m ? summarise(res, ends) : null, [res, ends]); const advice = useMemo(() => res && s && m ? recommend(res, s, Object.fromEntries(m.tanks.map((t: any) => [t.id, t.max])), ends) : [], [res, s, m])
  const label = `${run.id} · ${run.model} · ${run.horizon_h} h`
  // series: defaults are the lowest-pressure junction, every mapped sensor (Model vs Live) and each tank
  const options = useMemo(() => { if (!res) return [] as { id: string; label: string }[]; const o: { id: string; label: string }[] = []
    res.tank_ids.forEach(t => o.push({ id: 'T:' + t, label: `${t} level` }))
    if (s?.p_min_node) o.push({ id: 'P:' + s.p_min_node, label: `${s.p_min_node} pressure (lowest)` })
    if (town === 'jhansi') for (const x of SENSORS) { if (x.node) o.push({ id: 'P:' + x.node, label: `${x.node} pressure · ${x.base}` }); if (x.link) o.push({ id: 'F:' + x.link, label: `${x.link} flow · ${x.base}` }) }
    res.energy.forEach(e => o.push({ id: 'F:' + e.id, label: `${e.id} flow` }))
    return o.filter((x, i, a) => a.findIndex(y => y.id === x.id) === i) }, [res, s])
  const [picked, setPicked] = useState<string[]>([]); useEffect(() => { setPicked(options.slice(0, 4).map(o => o.id)) }, [options.length])
  const [custom, setCustom] = useState('')
  if (run.status !== 'done') return <div className="card p-3 mt-3" data-testid="sim-result-pending"><b>{run.id}</b> · {runStatus(run)} {run.status === 'running' && <progress max={100} value={run.progress || 0} className="sim-prog" />}{run.error && <div className="ban err mt-2">{run.error}</div>}</div>
  if (err) return <div className="ban err mt-3">{err}</div>
  if (!res || !s || !m) return <div className="card p-3 mt-3">{solving ? <>Solving {run.id} again from its stored set-up in your browser (EPANET 2.2)…</> : <Loading />}</div>
  const startMs = (() => { const [d, t] = (run.start_ist || '').split(' '); if (!d) return null; const [dd, mo, yy] = d.split('-').map(Number); const [hh, mi] = (t || '0:0').split(':').map(Number); return Date.UTC(yy, mo - 1, dd, hh, mi) - 330 * 60e3 })()
  const labels = res.times.map((_, i) => stepLabel(res, i)); const u = m.units
  const seriesOf = (id: string) => { const [kind, el] = [id.slice(0, 1), id.slice(2)]
    if (kind === 'T') { const j = res.tank_ids.indexOf(el); return { unit: u.len, q: 'Tank level', values: j < 0 ? [] : res.tank_level.map(r => r[j]) } }
    if (kind === 'P') { const i = res.node_ids.indexOf(el); return { unit: u.pressure, q: 'Pressure', values: i < 0 ? [] : res.pressure.map(r => r[i]) } }
    const i = res.link_ids.indexOf(el); return { unit: u.flow, q: 'Flow', values: i < 0 ? [] : res.flow.map(r => r[i]) } }
  const liveOf = (id: string) => { if (!twin || startMs == null) return null; const el = id.slice(2); const sn = SENSORS.find(x => x.node === el || x.link === el || x.tank === el); if (!sn) return null
    const v = res.times.map(t => { const l = liveAt(twin, sn, startMs + t * 1000); return l.v == null ? null : sn.kind === 'flow' ? +(l.v / 3.6).toFixed(2) : l.v }); return v.some(x => x != null) ? { tag: sn.base, values: v } : { tag: sn.base, values: v, empty: true } }
  const groups = new Map<string, { name: string; values: (number | null)[]; color?: 1 | 2; dashed?: boolean }[]>()
  for (const id of picked) { const sr = seriesOf(id); const gk = `${sr.q} (${sr.unit})`; const g = groups.get(gk) || []; g.push({ name: `${id.slice(2)} · Model`, values: sr.values, color: 1 }); const lv = liveOf(id); if (lv && !lv.empty) g.push({ name: `${lv.tag} · Live`, values: lv.values, color: 2, dashed: true }); groups.set(gk, g) }
  const nSeries = [...groups.values()].reduce((a, g) => a + g.length, 0)
  // downloads
  const junctions = res.node_ids.map((id, i) => ({ id, i })).filter(x => res.node_kind[x.i] === 0 && !ends.has(x.id))
  const tableCsv = () => csvOf(['Junction', ...labels.map(l => l + ' IST')], junctions.map(x => [x.id, ...res.pressure.map(r => r[x.i])]))
  const dl = (what: string) => {
    if (what === 'csv') return auditedDownload(user?.role, `${run.id}_pressure.csv`, `# ${label} · Model pressure (${u.pressure}) · EPANET 2.2\n` + tableCsv(), 'text/csv', 'junction pressure × time', run.id)
    if (what === 'xls') return auditedDownload(user?.role, `${run.id}_results.xls`, xlsOf('Pressure', ['Junction', ...labels], junctions.map(x => [x.id, ...res.pressure.map(r => r[x.i])])), 'application/vnd.ms-excel', 'junction pressure × time', run.id)
    if (what === 'rpt') return auditedDownload(user?.role, `${run.id}.rpt`, res.report || 'No report text.', 'text/plain', 'EPANET report', run.id)
    if (what === 'inp') return inpText(run.model_key!).then(t => auditedDownload(user?.role, `${run.id}.inp`, runInp(t, run.setup, `${run.id} · run set-up written by UMPESL WMS (network unchanged) · ${run.start_ist || ''} IST`), 'text/plain', 'run .inp', run.id))
  }
  const pdf = () => { if (!canDownload(user?.role)) return toast.error('Not allowed', { description: NO_DOWNLOAD }); setPrinting(true); setTimeout(() => { window.print(); setPrinting(false) }, 300); auditPrint(`${run.id} PDF report (print)`, run.id) }
  const mapLink = (el?: string) => `/hydraulic-model?town=${town}&v=${run.model_key}&run=${run.id}${el ? '&el=' + encodeURIComponent(el) : ''}`
  const warnEls = (w: string) => { const ids = (m ? [...m.junctions, ...m.pipes, ...m.pumps, ...m.valves, ...m.tanks, ...m.reservoirs].map((x: any) => x.id) : []).filter((id: string) => new RegExp('\\b' + id.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&') + '\\b').test(w)); return ids.slice(0, 3) }
  return (<section className={'card p-3 mt-3 sim-res' + (printing ? ' sim-printing' : '')} data-testid="sim-result">
    <div className="mm-bar"><b>{run.id}</b><span className="model-chip">Model · {run.model} ({m.inp}) · {res.engine.split(' (')[0]} · start {run.start_ist || '—'} IST</span><span className="sp" />
      <Link className="btn btn-secondary btn-sm" to={mapLink()} data-testid="sim-open-map">Open on Model map</Link>
      {(['csv', 'xls', 'rpt', 'inp'] as const).map(x => <Button key={x} size="small" variant="secondary" onClick={() => dl(x)} disabled={!canDownload(user?.role)} title={canDownload(user?.role) ? undefined : NO_DOWNLOAD} data-testid={'sim-dl-' + x}>{{ csv: 'CSV', xls: 'Excel', rpt: 'EPANET report', inp: 'Run .inp' }[x]}</Button>)}
      <Button size="small" variant="secondary" onClick={pdf} disabled={!canDownload(user?.role)} data-testid="sim-dl-pdf">PDF report</Button></div>
    <div className="txt s">Set-up: {run.horizon_h} h · hydraulic step {run.setup?.hydStepMin} min · report {run.setup?.reportStepMin} min · demand × {run.setup?.multiplier ?? 1} · {run.boundary} · solved in {((res.ms || 0) / 1000).toFixed(1)} s · {run.by}</div>
    <TimeBarStatic res={res} k={k} setK={setK} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} label={label} />
    <div className="sim-kpis" data-testid="sim-summary">
      <Kp l="Minimum pressure" v={`${s.p_min} ${u.pressure}`} sub={`${s.p_min_node} at ${stepLabel(res, res.times.indexOf(s.p_min_t))}`} />
      <Kp l="Maximum pressure" v={`${s.p_max} ${u.pressure}`} sub={s.p_max_node} />
      <Kp l={`Junctions below ${P_MIN} m (assumed)`} v={String(s.low_nodes)} sub={`up to ${s.low_hours} h`} tone={s.low_nodes ? 'warn' : ''} />
      <Kp l={`Pipes above ${V_MAX} m/s (assumed)`} v={String(s.fast_pipes)} sub={`max ${s.v_max} m/s ${s.v_max_pipe}`} tone={s.fast_pipes ? 'warn' : ''} />
      {s.tanks.map(t => <Kp key={t.id} l={`${t.id} level`} v={`${t.min.toFixed(2)}–${t.max.toFixed(2)} ${u.len}`} sub={`start ${t.start.toFixed(2)} · end ${t.end.toFixed(2)}`} />)}
      <Kp l="Pump energy" v={`${s.energy_kwh.toLocaleString('en-IN')} kWh`} sub={s.pumps.map(p => `${p.id} ${p.hours} h`).join(' · ') || 'no pumps'} />
    </div>
    <div className="sim-now txt s">At {stepLabel(res, k)} IST: lowest pressure {Math.min(...junctions.map(x => res.pressure[k][x.i])).toFixed(2)} {u.pressure}{res.tank_ids.map((t, j) => ` · ${t} ${res.tank_level[k][j].toFixed(2)} ${u.len}`).join('')}</div>
    <div className="sim-series"><b className="mm-h">Charts · {nSeries} of 8 series</b>
      <div className="flex gap-1" style={{ flexWrap: 'wrap' }}>{options.map(o => <label key={o.id} className="fpill"><input type="checkbox" checked={picked.includes(o.id)} disabled={!picked.includes(o.id) && nSeries >= 8} onChange={e => setPicked(e.target.checked ? [...picked, o.id] : picked.filter(x => x !== o.id))} /> {o.label}</label>)}
        <form onSubmit={e => { e.preventDefault(); const id = custom.trim(); const key = res.node_ids.includes(id) ? 'P:' + id : res.link_ids.includes(id) ? 'F:' + id : ''; if (!key) toast.error('Not in this model', { description: id }); else if (nSeries < 8 && !picked.includes(key)) setPicked([...picked, key]); setCustom('') }}><input className="inp" placeholder="Add node or link ID" value={custom} onChange={e => setCustom(e.target.value)} style={{ width: 160 }} aria-label="Add series" /></form></div>
      {town === 'jhansi' && <div className="txt s">Live series come from the mapped SCADA tags at the same clock time; they exist for 08-12-2026 06:00 to 10-12-2026 06:00 IST in the demo data. Outside that window only Model is drawn.</div>}
      <div className="grid2">{[...groups.entries()].map(([gk, g]) => <LineChart key={gk} title={`${gk} · Model${g.some(x => x.color === 2) ? ' vs Live' : ''}`} labels={labels} series={g} unit={gk.match(/\(([^)]+)\)$/)?.[1] || ''} dec={2} height={200} refs={gk.startsWith('Pressure') ? [{ y: P_MIN, label: `${P_MIN} m (assumed)`, tone: 'target' }] : []} />)}</div></div>
    <div className="sim-adv" data-testid="sim-advice"><b className="mm-h">Recommendations · advice only</b>
      <ul>{advice.map(a => <li key={a.id}><b>{a.area}:</b> {a.finding} <i>{a.advice}</i>{a.elements.length > 0 && <> · <Link to={mapLink(a.elements[0])}>Show on map</Link> <span className="txt s">({a.elements.join(', ')})</span></>}</li>)}</ul>
      <div className="txt s">There is no Apply: the WMS sends no command to pumps or valves (SEC-01). Acting on advice is a field decision.</div></div>
    <details className="sim-warn" open={res.warnings.length > 0 && res.warnings.length < 6}><summary>EPANET warnings · {res.warnings.length}</summary>
      <ul className="txt s">{res.warnings.slice(0, 60).map((w, i) => <li key={i}>{w} {warnEls(w).map(id => <Link key={id} to={mapLink(id)} className="ml-1">{id}</Link>)}</li>)}</ul></details>
  </section>)
}
const Kp = ({ l, v, sub, tone = '' }: { l: string; v: string; sub?: string; tone?: string }) => <div className={'sim-kpi ' + tone}><span className="k">{l}</span><b>{v}</b>{sub && <span className="txt s">{sub}</span>}</div>
function TimeBarStatic(p: Parameters<typeof TimeBar>[0]) { return <div className="sim-timebar"><TimeBar {...p} /></div> }

// ── compare two runs (same or different versions) ──────────────────────────────────────────────────────────────────
export function CompareRuns({ a, b, town, onClose }: { a: SimRun; b: SimRun; town: string; onClose: () => void }) {
  const [ra] = useRunResult(a); const [rb] = useRunResult(b); const [m, setM] = useState<any>(null); useEffect(() => { loadInp(b.model_key!).then(setM) }, [b.model_key])
  const n = ra && rb ? Math.min(ra.times.length, rb.times.length) : 0; const [k, setK] = useState(0)
  if (!ra || !rb || !m) return <div className="card p-3 mt-3">Loading both runs…</div>
  return <CompareView title={`${a.id} → ${b.id}`} la={`${a.id} (${a.model})`} lb={`${b.id} (${b.model})`} ra={ra} rb={rb} m={m} k={Math.min(k, n - 1)} setK={setK} n={n} onClose={onClose} />
}
export function CompareView({ title, la, lb, ra, rb, m, k, setK, n, onClose }: { title: string; la: string; lb: string; ra: RunResult; rb: RunResult; m: any; k: number; setK: (k: number) => void; n: number; onClose?: () => void }) {
  const ends = linkEnds(m); const sa = summarise(ra, ends), sb = summarise(rb, ends)
  const ia = new Map(ra.node_ids.map((id, i) => [id, i])); const la2 = new Map(ra.link_ids.map((id, i) => [id, i]))
  const dn = rb.node_ids.map((id, i) => ({ id, i, a: ia.get(id) })).filter(x => x.a != null && rb.node_kind[x.i] === 0).map(x => ({ id: x.id, va: ra.pressure[k][x.a!], vb: rb.pressure[k][x.i], d: +(rb.pressure[k][x.i] - ra.pressure[k][x.a!]).toFixed(3) }))
  const dl = rb.link_ids.map((id, i) => ({ id, i, a: la2.get(id) })).filter(x => x.a != null).map(x => ({ id: x.id, va: ra.flow[k][x.a!], vb: rb.flow[k][x.i], d: +(rb.flow[k][x.i] - ra.flow[k][x.a!]).toFixed(3) }))
  const onlyA = ra.node_ids.filter(id => !rb.node_ids.includes(id)).length, onlyB = rb.node_ids.filter(id => !ia.has(id)).length
  const top = [...dn].sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 15); const topL = [...dl].sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 10)
  const row = (l: string, x: any, y: any) => <tr key={l}><td>{l}</td><td className="num">{x}</td><td className="num">{y}</td></tr>
  return (<section className="card p-3 mt-3" data-testid="sim-compare">
    <div className="mm-bar"><b>Compare {title}</b><span className="model-chip">Model vs Model</span><span className="sp" /><label className="fld-inline">Time<select className="inp" value={k} onChange={e => setK(+e.target.value)}>{Array.from({ length: n }, (_, i) => <option key={i} value={i}>{stepLabel(rb, i)}</option>)}</select></label>{onClose && <Button size="small" variant="secondary" onClick={onClose}>Close</Button>}</div>
    <div className="grid2">
      <div><table className="t"><thead><tr><th></th><th className="num">{la}</th><th className="num">{lb}</th></tr></thead><tbody>
        {row('Minimum pressure (m)', sa.p_min, sb.p_min)}{row('Maximum pressure (m)', sa.p_max, sb.p_max)}{row(`Junctions below ${P_MIN} m`, sa.low_nodes, sb.low_nodes)}{row(`Pipes above ${V_MAX} m/s`, sa.fast_pipes, sb.fast_pipes)}{row('Pump energy (kWh)', sa.energy_kwh, sb.energy_kwh)}{row('EPANET warnings', sa.warnings, sb.warnings)}
        {onlyA + onlyB > 0 && row('Nodes only in one', onlyA, onlyB)}</tbody></table>
        <b className="mm-h">Largest pressure differences at {stepLabel(rb, k)} (B − A)</b>
        <table className="t" data-testid="cmp-table"><thead><tr><th>Junction</th><th className="num">A (m)</th><th className="num">B (m)</th><th className="num">Δ (m)</th></tr></thead><tbody>{top.map(r => <tr key={r.id}><td>{r.id}</td><td className="num">{r.va}</td><td className="num">{r.vb}</td><td className="num">{r.d}</td></tr>)}</tbody></table>
        <b className="mm-h">Largest flow differences ({m.units.flow})</b>
        <table className="t"><thead><tr><th>Link</th><th className="num">A</th><th className="num">B</th><th className="num">Δ</th></tr></thead><tbody>{topL.map(r => <tr key={r.id}><td>{r.id}</td><td className="num">{r.va}</td><td className="num">{r.vb}</td><td className="num">{r.d}</td></tr>)}</tbody></table></div>
      <DeltaMap m={m} values={new Map(dn.map(x => [x.id, x.d]))} title={`Δ pressure (m), B − A, ${stepLabel(rb, k)}`} />
    </div>
  </section>)
}
/** Difference map: junctions coloured by Δ (diverging, colour-blind safe) over the pipe network. SVG, offline. */
export function DeltaMap({ m, values, title, links }: { m: any; values: Map<string, number>; title: string; links?: Map<string, string> }) {
  const pts = Object.values(m.ll) as number[][]; const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); const sorted = (a: number[]) => [...a].sort((p, q) => p - q)
  const sx = sorted(xs), sy = sorted(ys); const pc = (a: number[], f: number) => a[Math.round(f * (a.length - 1))]
  const [x0, x1, y0, y1] = [pc(sx, 0.01), pc(sx, 0.99), pc(sy, 0.01), pc(sy, 0.99)]; const kx = Math.cos((y0 + y1) / 2 * Math.PI / 180)
  const W = 520, H = Math.max(260, Math.min(560, W * (y1 - y0) / ((x1 - x0) * kx || 1)))
  const X = (x: number) => 10 + (x - x0) / (x1 - x0 || 1) * (W - 20), Y = (y: number) => H - 10 - (y - y0) / (y1 - y0 || 1) * (H - 20)
  const mx = Math.max(0.01, ...[...values.values()].map(Math.abs)); const br = [-mx * 0.5, -mx * 0.05, mx * 0.05, mx * 0.5]
  const col = (d: number) => d < br[0] ? RAMP_DIVERGING[0] : d < br[1] ? RAMP_DIVERGING[1] : d <= br[2] ? '#d1d5db' : d <= br[3] ? RAMP_DIVERGING[3] : RAMP_DIVERGING[4]
  const geoms = Object.entries(m.geom) as [string, number[][]][]
  return <figure className="dmap" data-testid="delta-map"><figcaption className="mm-h">{title}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title}>{geoms.map(([id, c]) => <polyline key={id} points={c.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')} fill="none" stroke={links?.get(id) || '#94a3b8'} strokeWidth={links?.get(id) ? 2.2 : 0.8} />)}
      {[...values.entries()].map(([id, d]) => { const p = m.ll[id]; return p ? <circle key={id} cx={X(p[0])} cy={Y(p[1])} r={Math.abs(d) > br[2] ? 2.6 : 1.4} fill={col(d)}><title>{id}: {d}</title></circle> : null })}</svg>
    <div className="mm-legend" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{[[RAMP_DIVERGING[0], `< ${br[0].toFixed(2)}`], [RAMP_DIVERGING[1], `${br[0].toFixed(2)} – ${br[1].toFixed(2)}`], ['#d1d5db', `±${br[2].toFixed(2)}`], [RAMP_DIVERGING[3], `${br[2].toFixed(2)} – ${br[3].toFixed(2)}`], [RAMP_DIVERGING[4], `> ${br[3].toFixed(2)}`]].map(([c, l]) => <span key={l} className="mm-leg-row"><i style={{ background: c }} />{l}</span>)}</div>
    {rampOf('pressure') && null}</figure>
}
