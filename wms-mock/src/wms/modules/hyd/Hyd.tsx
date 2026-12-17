// Hydraulic model (EPANET) module – HYD (BA prompt v1.2 §9). Requirement IDs stay M4-xx and v1.2 screen IDs stay WEB-M4-nn.
// WEB-M4-21 home · WEB-M4-22 simulation runs · WEB-M4-23 model elements · WEB-M4-07 validation · WEB-M4-08 version
// comparison · WEB-M4-11 run set-up · WEB-M4-13 recommendations · WEB-M4-14 pilot calibration · ADD-06 model settings.
// v1.4: one workspace with six tabs (Shell.tsx); EPANET 2.2 runs in a Web Worker in the browser (simClient.ts). Advice only (SEC-01).
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { onDB, audit, now } from '@mock/db'
import { hyd, saveHyd } from '@mock/hyd'
import { useSession } from '../../auth/session'
import { api } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import { Page, DataTable, Status } from '../shr/kit'
import { loadTwin, SENSORS, modelAt, liveAt } from '../dtw/twin'
import type { Screen } from '../../spec/registry'
import { Loading } from '../shr/kit'
import { HydTabs, useHydTown } from './Shell'
import { ModelMap } from './ModelMap'
import { ModelTables } from './Tables'
import { ModelPanels } from './Panels'
import { useRuns } from './runs'
import { buildFeatures } from './modelGeo'
import { loadInp, versionsOf, approvedOf, stepLabel } from './data'
import { RunSetupForm, RunsWorkspace, SIM_ROLES } from './SimPages'
import { VersionsWorkspace } from './Versions'
import { summarise, recommend, linkEnds } from './summary'
import { MODEL_QA } from './data'
import { LiveRecs } from './LiveRecs'

export function useHyd() { const [, setT] = useState(0); useEffect(() => onDB(() => setT(t => t + 1)), []); return hyd() }
function useTwinData() { const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, []); return d }
/** v1.4 §1.2: every hydraulic page shows the per-ULB header strip and the six workspace tabs (was a row of pills). */
export function HydNav({ here }: { here: string }) { const [town, setTown] = useHydTown(); return <HydTabs here={here} town={town} setTown={setTown} /> }

/** WEB-M4-21 Hydraulic model workspace (v1.4 §1.2, §4): header strip, tabs, and the Model map (default tab). */
export function HydHome({ screen }: { screen: Screen }) {
  const [town] = useHydTown()
  return (<Page id={screen.id} title="Hydraulic model" sub="The approved EPANET model of each ULB on the street map, with base results and every simulation run (M4-24, M4-28). Read-only: network editing is not in Phase 1 (M4-12); advice only, no command to the network (SEC-01).">
    <HydNav here={screen.id} />
    <ModelMap key={town} town={town} />
  </Page>)
}

/** WEB-M4-22 Simulations tab › Runs: status, progress, results and comparison (v1.4 §5.2–5.6). */
export function SimRuns({ screen }: { screen: Screen }) {
  const [town] = useHydTown(); const nav = useNavigate(); const { user } = useSession()
  return (<Page id={screen.id} title="Simulation runs" sub="Runs of 6–48 h on a model version (M4-24), solved in your browser with EPANET 2.2. POST /admin/wms/simulations · GET /admin/wms/simulations/{id}/results. Every run is audited (M1-10)." actions={SIM_ROLES.includes(user?.role || '') ? <Button size="small" onClick={() => nav('/gis/web-m4-11?town=' + town)}>New run</Button> : null}>
    <HydNav here={screen.id} />
    <RunsWorkspace town={town} />
  </Page>)
}

/** WEB-M4-11 Simulations tab › Run set-up (v1.4 §5.3). */
export function RunSetup({ screen }: { screen: Screen }) {
  const [town] = useHydTown()
  return (<Page id={screen.id} title="Simulation run set-up" sub="Extended-period simulation of 6 to 48 hours on a model version (SRS-M4-024). Only run set-up changes; the network is never edited (M4-12).">
    <HydNav here={screen.id} />
    <RunSetupForm town={town} />
  </Page>)
}

/** WEB-M4-07 Versions tab › Validation: the checks of v1.4 §2.5 for the chosen version (parser, connectivity, solve, EPyT). */
export function Validation({ screen }: { screen: Screen }) {
  const [town] = useHydTown(); const versions = versionsOf(town); const [key, setKey] = useState(approvedOf(town).key); useEffect(() => setKey(approvedOf(town).key), [town])
  const v = versions.find(x => x.key === key) || versions[0]; const q = MODEL_QA[v.key] || {}; const tc = q.toolkit_check || {}; const e2 = q.engine_22_vs_23 || {}
  const gates: [string, string, boolean, string][] = [
    ['1', 'File parses (every section, EPANET error codes with line numbers)', !v.errors, v.errors ? `${v.errors} errors` : `0 errors · ${v.warnings} parser warnings`],
    ['2', 'Element counts agree with an independent reader (EPyT)', !!q.counts_match, q.counts_match ? `${v.counts.junctions} junctions, ${v.counts.pipes} pipes, ${v.counts.pumps} pumps, ${v.counts.valves} valves` : 'counts differ'],
    ['3', 'Coordinates match the GIS (EPSG:32644)', (v as any).georef_median_m <= 1, `median offset ${(v as any).georef_median_m ?? '–'} m (docs/v14/MODEL_GEOREF.md)`],
    ['4', 'Every junction reaches a tank or reservoir', !q.disconnected_count, q.disconnected_count ? `${q.disconnected_count} disconnected (${(q.disconnected_nodes || []).slice(0, 5).join(', ')})` : '0 disconnected'],
    ['5', '24 h EPS solves on EPANET 2.2 (no unbalanced hours)', !(q.unbalanced || []).length, (q.unbalanced || []).length ? `unbalanced at ${(q.unbalanced || []).join(', ')}` : `${q.warnings ?? 0} warnings (e.g. ${(q.warning_sample || [])[0] || 'none'})`],
    ['6', 'No negative pressure at any junction', !(q.negative_pressure_hours || []).length, (q.negative_pressure_hours || []).length ? `negative at hours ${(q.negative_pressure_hours || []).join(', ')}` : 'none'],
    ['7', `Independent solve agrees (EPyT ${q.epyt || ''} vs epanet-js, same engine; tolerance 0.01 m head, 0.1 % flow)`, q.result === 'pass', `max Δ head ${tc.head_m ?? '–'} m, flow ${tc.flow_rel_pct ?? '–'} % · ${tc.outside ?? '–'} of ${tc.compared ?? '–'} values outside`]]
  return (<Page id={screen.id} title="Model validation report" sub="Checks run on the delivered model file at build time (scripts/v14/read-inp.mjs, run-base.mjs, check-models.py); the same checks run in the browser when a new version is uploaded (M4-10, M4-17, W-23).">
    <HydNav here={screen.id} />
    <div className="mm-bar"><label className="fld-inline">Version<select className="inp" value={key} onChange={e => setKey(e.target.value)}>{versions.map(x => <option key={x.key} value={x.key}>{x.label} · {x.inp}</option>)}</select></label></div>
    <div className={'ban ' + (gates.every(g => g[2]) ? 'ok' : 'warn')} role="status">{v.town_name} · {v.inp}: {gates.filter(g => g[2]).length} of {gates.length} checks passed</div>
    <DataTable rows={gates.map(([g, what, ok, note]) => ({ id: g, g, what, ok, note }))} exportName={'validation_' + v.key} columns={[{ key: 'g', label: 'Check' }, { key: 'what', label: 'What is checked', wrap: true }, { key: 'ok', label: 'Result', render: r => <Status v={r.ok ? 'passed' : 'failed'} label={r.ok ? 'Passed' : 'Needs review'} />, text: r => r.ok ? 'Passed' : 'Needs review' }, { key: 'note', label: 'Finding', wrap: true }]} />
    <div className="txt s mt-2">EPANET 2.2 vs 2.3.5 on the same file: pressure differs by up to {e2.pressure_m ?? '–'} m (2.3 divides SI pressure by the specific gravity {q.specific_gravity ? (+q.specific_gravity).toFixed(3) : ''}); head by up to {e2.head_m ?? '–'} m. The mock pins 2.2 (V14-Q6). Full report: docs/v14/MODEL_QA.md.</div>
  </Page>)
}

/** WEB-M4-08 Versions tab: versions, upload with local check (?panel=upload) and version compare (v1.4 §6). */
export function VersionCompare({ screen }: { screen: Screen }) {
  const [town] = useHydTown()
  return (<Page id={screen.id} title="Model versions" sub="Every model version of the ULB with its status; upload a new .inp (checked in your browser, then maker-checker approval) and compare versions element by element and by result (M4-02, M4-17).">
    <HydNav here={screen.id} />
    <VersionsWorkspace town={town} />
  </Page>)
}

/** WEB-M4-13 Recommendations panel – rule-based, advice only (M4-27). */
export function Recommendations({ screen }: { screen: Screen }) {
  const [town] = useHydTown(); const key = approvedOf(town).key; const runs = useRuns(town, key)
  const [runId, setRunId] = useState(''); const [m, setM] = useState<any>(null); useEffect(() => { setM(null); loadInp(key).then(setM) }, [key])
  const choices = runs.filter(r => r.kind !== 'steady' && r.res); const run = choices.find(r => r.id === runId) || choices[choices.length - 1]
  const ends = useMemo(() => m ? linkEnds(m) : new Set<string>(), [m])
  const advice = useMemo(() => { if (!run?.res || !m) return []; const sm = summarise(run.res, ends); return recommend(run.res, sm, Object.fromEntries(m.tanks.map((t: any) => [t.id, t.max])), ends) }, [run?.id, run?.res, m])
  const [done, setDone] = useState<Record<string, string>>({})
  const act = (id: string, what: 'Accepted' | 'Dismissed') => { setDone({ ...done, [id]: what }); api('/admin/wms/audit/event', { method: 'POST', body: { action: 'recommendation.' + what.toLowerCase(), entity: 'recommendation', detail: `${run?.id} ${id} ${what.toLowerCase()} (advice only, no command sent)`, record: `${run?.id}/${id}` } }).catch(() => {}); toast.success(`${id} ${what.toLowerCase()}`, { description: 'Recorded in the audit trail. No command is sent to the network (SEC-01).' }) }
  return (<Page id={screen.id} title="Recommendations" sub="Rule-based advice from a model run of the approved version (M4-27): pressure below 21 m, velocity above 2 m/s (both assumed, V14-Q2), tank near overflow or empty, pump energy. Advice only: there is no Apply, Send to SCADA or set-point button (SEC-01).">
    <HydNav here={screen.id} />
    <div className="ban info" role="note">Read-only Phase 1: the WMS never sends a command to a PLC, SCADA system or valve. A recommendation is recorded as accepted or dismissed, and the field team acts on site.</div>
    <LiveRecs />
    <h2 className="hub-h">From a model run (M4-27)</h2>
    <div className="mm-bar"><label className="fld-inline">Run<select className="inp" value={run?.id || ''} onChange={e => setRunId(e.target.value)} data-testid="rec-run">{choices.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
      {run && <span className="model-chip"><span className="vk vk-model">Model</span> {approvedOf(town).label} · {run.id === 'base' ? 'base run' : run.id}{run.startIst ? ' · from ' + run.startIst + ' IST' : ''}</span>}</div>
    {!run || !m ? <Loading /> : advice.length === 0 ? <div className="ban ok">No rule fires for this run.</div> : advice.map(r => <div key={r.id} className="card p-3 mt-2" data-rec={r.id}><div className="flex gap-2 items-center"><code>{r.id}</code><b>{r.area}</b><span className="sp" />{done[r.id] ? <Status v={done[r.id] === 'Accepted' ? 'approved' : 'closed'} label={done[r.id]} /> : null}</div>
      <div className="mt-1">{r.finding}</div><div className="mt-1"><b>Advice:</b> {r.advice}</div>
      {r.elements.length > 0 && <div className="txt s">Elements: {r.elements.slice(0, 8).map((e, i) => <span key={e}>{i ? ', ' : ''}<Link to={`/hydraulic-model?town=${town}&v=${key}${run.id !== 'base' ? '&run=' + run.id : ''}&el=${encodeURIComponent(e)}`}>{e}</Link></span>)}</div>}
      {!done[r.id] && <div className="flex gap-2 mt-2"><Button size="small" variant="secondary" onClick={() => act(r.id, 'Accepted')}>Accept (field team acts)</Button><Button size="small" variant="transparent" onClick={() => act(r.id, 'Dismissed')}>Dismiss</Button></div>}</div>)}
    <div className="flex gap-2 mt-3"><button className="btn btn-secondary" disabled title="Not in Phase 1 – pump optimisation">Pump schedule optimisation <span className="txt s">Not in Phase 1</span></button><button className="btn btn-secondary" disabled title="Not in Phase 1 – fire flow">Fire-flow analysis <span className="txt s">Not in Phase 1</span></button></div>
  </Page>)
}

function CalTownNote() { const [town] = useHydTown(); return <>
  {town !== 'jhansi' && <div className="ban warn" role="note">Calibration needs mapped live sensors. Only Jhansi has them in Phase 1 (the twin pilot); {approvedOf(town).town_name} shows Jhansi below.</div>}
  <div className="ban info" role="note">Calibration is run on request and its result goes through maker-checker as a new model version. Continuous live calibration is <b>Not in Phase 1</b>.</div></> }
/** WEB-M4-14 Pressure sensors and pilot model calibration (M4-31, M4-35). */
export function Calibration({ screen }: { screen: Screen }) {
  const h = useHyd(); const { user } = useSession(); const tw = useTwinData()
  const [running, setRunning] = useState(false)
  const start = () => {
    if (user?.role !== 'DE' && user?.role !== 'SA' && user?.role !== 'PA') return toast.error('Not allowed', { description: 'calibration:run is held by DE (and SA/PA project-wide).' })
    setRunning(true); const id = 'CAL-JHS-' + String(8 + h.calibrations.length).padStart(3, '0')
    saveHyd(x => x.calibrations.unshift({ id, ulb_id: 'ulb_jhs', base: 'JHS v3', status: 'running', by: `${user!.name} (${user!.role})`, at: new Date(now()).toISOString(), days: 28, fits: [] }))
    audit(user!, 'calibration.run', id, 'POST /admin/wms/calibrations · base JHS v3 · 28 days of live data')
    setTimeout(() => { saveHyd(x => { const c = x.calibrations.find(y => y.id === id); if (c) { c.status = 'awaiting_approval'; c.result_version = 'JHS v4 (calibrated)'; c.fits = [{ sensor: 'PIT 216', before: 0.9, after: 0.7 }, { sensor: 'PIT 226', before: 1.1, after: 0.8 }, { sensor: 'PIT 336', before: 1.4, after: 1.0 }, { sensor: 'PIT 339', before: 1.9, after: 1.2 }, { sensor: 'FIT 330', before: 6.2, after: 4.8 }] } }); setRunning(false)
      api(`/admin/wms/governed/calibration/${id}`, { method: 'POST', body: { title: `Calibrated model JHS v4 from ${id}`, scope_id: 'ulb_jhs', diff: [{ field: 'Model version', before: 'JHS v3 (approved)', after: 'JHS v4 (calibrated, awaiting approval)' }] } }).catch(() => {})
      toast.success(`${id} done`, { description: 'Fit per sensor before and after shown. The calibrated model is a new version awaiting approval (maker-checker).' }) }, 2500)
  }
  const cur = h.calibrations[0]
  return (<Page id={screen.id} title="Pressure sensors and pilot model calibration" sub="WNTR-based calibration of the approved model against recorded live pressure and flow at mapped sensors (M4-31, M4-35, M2-17). The calibrated model becomes a new version awaiting approval (calibration:run | approve). Full-network and live calibration are Phase 2." actions={<Button size="small" onClick={start} disabled={running}>{running ? 'Running…' : 'Run calibration'}</Button>}>
    <HydNav here={screen.id} />
    <CalTownNote />
    <div className="grid-cards">{SENSORS.map(s => <div key={s.tag} className="card p-2"><b>{s.tag}</b> <span className="txt s">{s.label}</span><div className="txt s">{s.node ? 'Node ' + s.node : s.link ? 'Link ' + s.link : 'Tank ' + s.tank} · mapped (M4-35)</div>
      {tw && <div className="txt s">Now: Live {liveAt(tw.twin, s, now()).v ?? '—'} · Model {modelAt(tw.twin, s, now()) ?? '—'} {s.unit}</div>}</div>)}</div>
    {cur && <div className="card p-3 mt-3"><div className="flex gap-2 items-center"><b>{cur.id}</b><Status v={cur.status === 'approved' ? 'approved' : cur.status === 'running' ? 'acknowledged' : 'pending'} label={cur.status.replace('_', ' ')} /><span className="txt s">base {cur.base} · {cur.days} days of live data · by {cur.by} · {fmtDateTime(cur.at)}{cur.result_version ? ' · result ' + cur.result_version : ''}</span></div>
      {cur.fits.length > 0 && <DataTable rows={cur.fits.map(f => ({ id: f.sensor, ...f }))} columns={[{ key: 'sensor', label: 'Sensor' }, { key: 'before', label: 'RMSE before', render: f => f.before + (f.sensor.startsWith('FIT') ? ' m³/h' : ' m') }, { key: 'after', label: 'RMSE after', render: f => f.after + (f.sensor.startsWith('FIT') ? ' m³/h' : ' m') }, { key: 'ok', label: 'Fit target', render: f => f.sensor.startsWith('PIT') ? (f.after <= h.cal.target_rmse_m ? 'Met' : 'Not met') : '—' }]} />}
      {cur.status === 'awaiting_approval' && <div className="ban info mt-2">Waiting for approval by a second person (UMPESL design cell). <Link to="/approvals">Approvals</Link></div>}</div>}
    <FieldLimits tw={tw} />
    <div className="flex gap-2 mt-2"><Link className="btn btn-secondary" to="/twin/model-health">Model health</Link><Link className="btn btn-secondary" to="/settings/hydraulic-model?tab=cal">Calibration settings</Link></div>
  </Page>)
}

/** M4-11 Alarm limits from field data (MVP, later in Phase 1): limits come from recorded live data, not from the model
 *  alone. Suggested low / high from the 5th and 95th percentile of 28 days at each mapped sensor; proposing one creates
 *  an alarm-rule change that goes through maker-checker. */
function FieldLimits({ tw }: { tw: any }) {
  const { user } = useSession(); const [done, setDone] = useState<Record<string, boolean>>({})
  if (!tw) return null
  const rows = SENSORS.filter(s => s.kind !== 'level').map(s => { const xs: number[] = []; for (let k = 0; k < 28 * 24; k += 2) { const v = liveAt(tw.twin, s, now() - k * 3600e3).v; if (v != null) xs.push(v) } xs.sort((a, b) => a - b); const q = (f: number) => xs[Math.floor(f * (xs.length - 1))]; return { id: s.tag, s, n: xs.length, lo: +(q(0.05) ?? 0).toFixed(s.kind === 'flow' ? 0 : 1), hi: +(q(0.95) ?? 0).toFixed(s.kind === 'flow' ? 0 : 1) } })
  const propose = (r: typeof rows[number]) => { if (!['DE', 'SA', 'PA'].includes(user?.role || '')) return toast.error('Design Engineer proposes limits'); setDone({ ...done, [r.id]: true })
    api(`/admin/wms/governed/alarm_rule/${encodeURIComponent(r.id)}`, { method: 'POST', body: { title: `Field-data limits for ${r.id}`, scope_id: 'ulb_jhs', diff: [{ field: 'Low limit', before: '—', after: `${r.lo} ${r.s.unit}` }, { field: 'High limit', before: '—', after: `${r.hi} ${r.s.unit}` }] } }).catch(() => {})
    toast.success('Sent for approval', { description: 'The alarm rule changes only after a second person approves (maker-checker).' }) }
  return <div className="card p-3 mt-3"><b>Alarm limits from field data</b> <span className="bdg b-orange">MVP · later in Phase 1</span> <span className="txt s">M4-11: set after a few months of recorded data, never from the model alone. 5th–95th percentile of the last 28 days.</span>
    <DataTable rows={rows} columns={[{ key: 'id', label: 'Sensor' }, { key: 'l', label: 'Location', render: r => r.s.label }, { key: 'n', label: 'Samples' }, { key: 'lo', label: 'Suggested low', render: r => `${r.lo} ${r.s.unit}` }, { key: 'hi', label: 'Suggested high', render: r => `${r.hi} ${r.s.unit}` }, { key: 'p', label: '', render: r => done[r.id] ? <Status v="pending" label="Awaiting approval" /> : <Button size="small" variant="secondary" onClick={() => propose(r)}>Propose as alarm limits</Button> }]} /></div>
}

/** WEB-M4-23 Elements tab (v1.4 §4.6–4.7): every element of the chosen model version in tables, and the read-only panels. */
export function ModelElements({ screen }: { screen: Screen }) {
  const [town] = useHydTown(); const [sp, setSp] = useSearchParams(); const nav = useNavigate()
  const versions = versionsOf(town); const key = versions.some(v => v.key === sp.get('v')) ? sp.get('v')! : approvedOf(town).key
  const [m, setM] = useState<any>(null); useEffect(() => { setM(null); loadInp(key).then(setM) }, [key])
  const runs = useRuns(town, key); const [runId, setRunId] = useState('base'); const run = runs.find(r => r.id === runId) || runs[0] || null
  const [k, setK] = useState(0); useEffect(() => setK(0), [run?.res])
  const feats = useMemo(() => m ? buildFeatures(m) : null, [m]); const [sel, setSel] = useState<string[]>([])
  return (<Page id={screen.id} title="Model elements" sub="Every element of the model file with its properties and Model results; patterns, curves, controls, options, energy and quality as read-only panels (M4-24, M4-28, TP-13).">
    <HydNav here={screen.id} />
    <div className="mm-bar"><label className="fld-inline">Version<select className="inp" value={key} onChange={e => { const n = new URLSearchParams(sp); n.set('v', e.target.value); setSp(n, { replace: true }); setRunId('base') }} data-testid="el-version">{versions.map(v => <option key={v.key} value={v.key}>{v.label} · {v.inp}</option>)}</select></label>
      <label className="fld-inline">Results<select className="inp" value={run?.id || ''} onChange={e => setRunId(e.target.value)}>{runs.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
      {run?.res && run.res.times.length > 1 && <label className="fld-inline">Time<select className="inp" value={k} onChange={e => setK(+e.target.value)} aria-label="Time step">{run.res.times.map((_, i) => <option key={i} value={i}>{stepLabel(run.res!, i)} IST</option>)}</select></label>}
      <span className="model-chip">Model · {run?.label || 'model file only'}</span></div>
    {!m || !feats ? <Loading /> : <><ModelTables m={m} feats={feats} res={run?.res || null} k={k} sel={sel} onPick={id => { setSel([id]); nav(`/hydraulic-model?town=${town}&v=${key}&el=${encodeURIComponent(id)}`) }} town={town} run={run} />
      <ModelPanels m={m} /></>}
  </Page>)
}

/** ADD-06 Hydraulic model settings: simulation defaults and calibration settings. */
export function HydSettings({ screen }: { screen: Screen }) {
  const h = useHyd(); const { user, perms } = useSession(); const [sp, setSp] = useSearchParams(); const tab = sp.get('tab') || 'sim'
  const can = perms?.menus.simdefaults === 'E'
  const [d, setD] = useState(h.defaults); const [c, setC] = useState(h.cal)
  const save = () => { saveHyd(x => { x.defaults = d; x.cal = c }); audit(user || undefined, 'hydraulic_settings', tab, JSON.stringify(tab === 'sim' ? d : c)); toast.success('Saved', { description: 'Audited. Applies to new runs only.' }) }
  return (<Page id={screen.id} title="Hydraulic model settings" sub="Simulation defaults and calibration settings. PRD 15.2 gives no simulation default; values here are Proposed defaults (DECISIONS D-09)." actions={can ? <Button size="small" onClick={save}>Save</Button> : null}>
    <div role="tablist" className="flex gap-1 mb-2"><button role="tab" aria-selected={tab === 'sim'} className={'fpill ' + (tab === 'sim' ? 'on' : '')} onClick={() => setSp({ tab: 'sim' })}>Simulation defaults</button><button role="tab" aria-selected={tab === 'cal'} className={'fpill ' + (tab === 'cal' ? 'on' : '')} onClick={() => setSp({ tab: 'cal' })}>Calibration settings</button></div>
    {tab === 'sim' ? <div className="card p-4 form2"><label>Default horizon <span className="proposed-badge">Proposed</span><select className="inp" disabled={!can} value={d.horizon_h} onChange={e => setD({ ...d, horizon_h: +e.target.value })}>{[6, 12, 24, 48].map(x => <option key={x} value={x}>{x} h</option>)}</select><small>Allowed 6–48 h (M4-24)</small></label>
      <label>Default time step <span className="proposed-badge">Proposed</span><select className="inp" disabled={!can} value={d.step_min} onChange={e => setD({ ...d, step_min: +e.target.value })}>{[5, 15, 30, 60].map(x => <option key={x} value={x}>{x} min</option>)}</select></label>
      <label>Boundary conditions<input className="inp" readOnly value={d.boundary} /></label><label>Who may edit<input className="inp" readOnly value="DE, SA (audited)" /></label></div>
      : <div className="card p-4 form2"><label>Minimum live data<input className="inp" type="number" disabled={!can} value={c.min_days} onChange={e => setC({ ...c, min_days: +e.target.value })} /><small>days (SRS: UAT calibration on ≥ 28 days)</small></label>
        <label>Fit target (pressure RMSE) <span className="proposed-badge">Proposed</span><input className="inp" type="number" step="0.1" disabled={!can} value={c.target_rmse_m} onChange={e => setC({ ...c, target_rmse_m: +e.target.value })} /><small>m</small></label>
        <label>Sensors used<input className="inp" readOnly value={c.sensors} /></label><label>Approval<input className="inp" readOnly value="calibration:approve · UMPESL design cell (maker-checker)" /></label></div>}
  </Page>)
}
