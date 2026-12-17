// BA prompt v1.2 Batch E: static v1.2 screens made interactive. Each keeps its screen ID, route and side panel.
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Switch, toast } from '@medusajs/ui'
import { getDB, persist, persistQuiet, audit, now, onDB } from '@mock/db'
import { hyd, saveHyd } from '@mock/hyd'
import { expFeaturesOn } from '@mock/projects'
import { useSession } from '../../auth/session'
import { api } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import { download } from '../../spec/interactions'
import { Page, DataTable, Status, Kpi, Loading } from '../shr/kit'
import { TwinMap, ColorLegend } from '../dtw/TwinMap'
import { loadTwin, leakLikelihood, SENSORS, liveAt, modelAt, ULB_DEMAND, forecastSeries, dayStart } from '../dtw/twin'
import { TagChart } from '../graphs/TagChart'
import { BURST_PIPE } from '../dtw/Dtw'
import INDEX from '../ghm/data/index.json'
import { GIS_FIELDS } from '../ghm/fields'
import { projectOfNode } from '@mock/projects'
import { UploadWizard } from '../v13/UploadWizard'
import type { Screen } from '../../spec/registry'

const H = 3600e3
function useRev() { const [, s] = useState(0); useEffect(() => onDB(() => s(x => x + 1)), []) }
function store<T>(key: string, seed: () => T): T { const d = getDB() as any; if (!d.records[key]) { d.records[key] = seed(); persistQuiet() } return d.records[key] }
const ULB_NAME: Record<string, string> = { ulb_jhs: 'Jhansi', ulb_lkp: 'Lakhimpur', ulb_brl: 'Bareilly', ulb_fkb: 'Farrukhabad', ulb_etw: 'Etawah' }

/** WEB-M4-05 Uploads and versions: GIS packages and hydraulic models (.inp) on separate tabs (prompt §9.3). */
export function GisModelUploads({ screen }: { screen: Screen }) {
  useRev(); const [sp, setSp] = useSearchParams(); const tab = sp.get('tab') === 'inp' ? 'inp' : 'gis'; const { user, perms } = useSession(); const nav = useNavigate()
  const h = hyd(); const gis = store('gis_uploads', () => (INDEX as any[]).map((t, i) => ({ id: `GP-${t.key.slice(0, 3).toUpperCase()}-1`, ulb_id: t.ulb_id, file: `${t.name}_GIS_package.zip`, version: 'v1', layers: 'pipes, nodes, valves, tanks, DMAs, consumers', features: t.pipes + t.nodes + t.consumers, status: 'approved', by: 'Pooja Mishra (DE)', at: new Date(Date.UTC(2026, 10, 20 + i, 5, 0)).toISOString() })))
  const can = perms?.menus.uploads === 'E' || perms?.menus.hydmodels === 'E' || ['DE', 'SA', 'PA'].includes(user?.role || '')
  const [wiz, setWiz] = useState<'gis' | 'inp' | null>(sp.get('sample') === 'gis' ? 'gis' : sp.get('sample') === 'model' ? 'inp' : null)
  const upload = (kind: 'gis' | 'inp', ulb = 'ulb_jhs', fileName?: string) => {
    if (!can) return toast.error('View only for your role')
    const code = ulb.slice(4).toUpperCase(); const town = ULB_NAME[ulb] || code
    if (kind === 'inp') {
      // M4-02: latest 5 versions kept; a 6th removes the oldest unlocked one; refused while all 5 are locked.
      const mine = h.versions.filter(v => v.ulb_id === ulb)
      if (mine.length >= 5 && mine.every(v => v.locked)) return toast.error('Upload refused: all 5 kept versions are locked', { description: 'Unlock or delete a version first (M4-02).' })
      const drop = mine.length >= 5 ? [...mine].filter(v => !v.locked && v.status !== 'approved').pop() || [...mine].filter(v => !v.locked).pop() : undefined
      const n = Math.max(0, ...mine.map(v => +String(v.version).replace(/\D/g, '') || 0)) + 1; const id = `MV-${code}-${n}`
      if (drop) { saveHyd(x => { x.versions = x.versions.filter(v => v.id !== drop.id) }); audit(user!, 'model.version_pruned', drop.id, 'oldest unlocked version removed: 5 kept (M4-02)'); toast.info(`${drop.version} removed`, { description: 'Only the latest 5 versions are kept; locked versions are never removed.' }) }
      saveHyd(x => x.versions.unshift({ id, ulb_id: ulb, version: 'v' + n, file: fileName || `${town}_v${n}.inp`, uploaded_by: `${user!.name} (${user!.role})`, uploaded_at: new Date(now()).toISOString(), status: 'awaiting_approval', locked: false, note: 'Gate 1–7 passed (demo upload); awaiting approval' }))
      audit(user!, 'model.upload', id, 'POST /admin/wms/models · Gate 1–7 passed'); api(`/admin/wms/governed/model_version/${id}`, { method: 'POST', body: { title: `Hydraulic model ${town} v${n}`, scope_id: ulb, diff: [{ field: 'Approved model', before: `${code} current`, after: `${code} v${n} (on approval)` }] } }).catch(() => {})
      toast.success(`Submitted for approval · ${id}`, { description: 'Gates 1–7 passed. The approved model stays live until a second person approves.' })
    } else { const id = `GP-${code}-${gis.filter((g: any) => g.ulb_id === ulb).length + 1}`; gis.unshift({ id, ulb_id: ulb, file: fileName || `${town}_GIS_package.zip`, version: 'v' + (gis.filter((g: any) => g.ulb_id === ulb).length + 1), layers: 'pipes, nodes, valves, tanks, DMAs, consumers', features: 4182, status: 'awaiting_approval', by: `${user!.name} (${user!.role})`, at: new Date(now()).toISOString() }); persist(); audit(user!, 'gis.upload', id, 'GIS package uploaded; gate results ready'); api(`/admin/wms/governed/gis_package/${id}`, { method: 'POST', body: { title: `GIS package ${town}`, scope_id: ulb, diff: [{ field: 'Approved GIS', before: `${code} current`, after: `${id} (on approval)` }] } }).catch(() => {}); toast.success(`Submitted for approval · ${id}`, { description: 'Gates 1–7 passed. A second person approves it in Approvals.' }) }
  }
  const lock = (id: string) => { if (!can) return; saveHyd(x => { const v = x.versions.find(y => y.id === id); if (v) v.locked = !v.locked }); audit(user!, 'model.lock', id, 'baseline lock toggled (M4-30)') }
  const T = (k: string, l: string) => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setSp({ tab: k })}>{l}</button>
  return (<Page id={screen.id} title="Uploads and versions" sub="GIS packages (GIS module) and hydraulic models (.inp, Hydraulic model module) are uploaded, gated (PRD 11: G1–G7, and H1–H9 for .inp), versioned and approved separately (M4-02, M4-03, M4-30). The latest 5 versions per ULB are kept; a locked version is never removed." actions={can ? <Button size="small" onClick={() => setWiz(tab)}>{tab === 'inp' ? 'Upload .inp' : 'Upload GIS package'}</Button> : null}>
    {wiz && <UploadWizard kind={wiz} onClose={() => setWiz(null)} onSubmit={r => { upload(r.kind, r.ulb_id, r.file); setWiz(null); setSp({ tab: r.kind }) }} />}
    <div role="tablist" className="flex gap-1 mb-2">{T('gis', 'GIS packages')}{T('inp', 'Hydraulic models (.inp)')}<span className="mod-chip">{tab === 'inp' ? 'HYD' : 'GIS'}</span></div>
    {tab === 'gis' ? <DataTable rows={gis} exportName="gis_packages" columns={[{ key: 'id', label: 'ID' }, { key: 'ulb_id', label: 'ULB', render: (r: any) => ULB_NAME[r.ulb_id] }, { key: 'file', label: 'File' }, { key: 'version', label: 'Version' }, { key: 'features', label: 'Features' }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status === 'approved' ? 'approved' : 'pending'} label={r.status.replace('_', ' ')} /> }, { key: 'by', label: 'Uploaded by' }, { key: 'at', label: 'At', render: (r: any) => fmtDateTime(r.at) }, { key: 'g', label: '', render: () => <Link to="/settings/gis-uploads/web-m4-06">Gate results</Link> }]} />
      : <DataTable rows={h.versions} exportName="model_versions" columns={[{ key: 'id', label: 'ID' }, { key: 'ulb_id', label: 'ULB', render: r => ULB_NAME[r.ulb_id] }, { key: 'file', label: 'File' }, { key: 'version', label: 'Version' }, { key: 'status', label: 'Status', render: r => <Status v={r.status === 'approved' ? 'approved' : r.status === 'failed_validation' ? 'failed' : r.status === 'archived' ? 'closed' : 'pending'} label={r.status.replace('_', ' ')} /> },
        { key: 'locked', label: 'Baseline lock', render: r => can ? <Switch checked={r.locked} onCheckedChange={() => lock(r.id)} aria-label={'Lock ' + r.id} /> : r.locked ? 'Locked' : '—' }, { key: 'note', label: 'Note' }, { key: 'uploaded_at', label: 'Uploaded', render: r => fmtDateTime(r.uploaded_at) }, { key: 'v', label: '', render: r => <a href="#" onClick={e => { e.preventDefault(); e.stopPropagation(); nav('/gis/web-m4-07') }}>Validation</a> }]} />}
  </Page>)
}

/** WEB-M4-06 Data intake gate results (Gate 1–7, PRD 11). */
export function IntakeGates({ screen }: { screen: Screen }) {
  const [ulb, setUlb] = useState('ulb_jhs'); const t = (INDEX as any[]).find(x => x.ulb_id === ulb)
  const g = (n: number, what: string, ok: boolean, f: string) => ({ id: 'Gate ' + n, what, ok, f })
  const rows = [g(1, 'Package complete (all mandatory layers present)', true, '6 of 6 layers'), g(2, 'Coordinate system and extent inside the ULB boundary', true, 'EPSG:32644 → WGS 84'), g(3, 'Attribute completeness (diameter, material, install year)', ulb === 'ulb_jhs', ulb === 'ulb_jhs' ? '97 % complete (warnings)' : '81 % complete; install year missing on 19 %'),
    g(4, 'Topology: pipes connect at nodes, no duplicates', true, '0 duplicates; 3 dangling ends (warnings)'), g(5, 'Hydraulic solve of the model (.inp)', !!t.model, t.model_note), g(6, 'GIS vs model IDs reconcile', !!t.model, t.model ? 'All model links found in GIS' : 'not checked'), g(7, 'Approval by a second person', !!t.model, t.model ? 'UMPESL design cell' : 'blocked by Gate 5')]
  return (<Page id={screen.id} title="Data intake gate results" sub="Gate 1–7 per PRD Section 11 for the latest GIS package and model of each ULB. A failed gate blocks approval; warnings do not.">
    <div className="flex gap-1 mb-2">{Object.entries(ULB_NAME).map(([k, l]) => <button key={k} className={'fpill ' + (ulb === k ? 'on' : '')} onClick={() => setUlb(k)}>{l}</button>)}</div>
    <div className={'ban ' + (rows.every(r => r.ok) ? 'ok' : 'err')}>{rows.filter(r => r.ok).length} of 7 gates passed for {t.name}</div>
    <DataTable rows={rows} exportName={'gates_' + ulb} columns={[{ key: 'id', label: 'Gate' }, { key: 'what', label: 'Check' }, { key: 'ok', label: 'Result', render: r => <Status v={r.ok ? 'passed' : 'failed'} label={r.ok ? 'Passed' : 'Failed'} />, text: r => r.ok ? 'Passed' : 'Failed' }, { key: 'f', label: 'Finding' }]} />
  </Page>)
}

/** WEB-M4-02 Layer style and dependency settings. */
export function LayerSettings({ screen }: { screen: Screen }) {
  useRev(); const { user, perms } = useSession(); const can = perms?.menus.layers === 'E' || ['DE', 'SA', 'PA'].includes(user?.role || '')
  const L: any[] = store<any[]>('gis_layers', () => [['Pipes', 'Diameter ramp', '#2563eb', '—', true], ['Nodes', 'Pressure (model) or plain', '#0f172a', 'Pipes', true], ['Valves', 'By type', '#7c3aed', 'Pipes', true], ['Tanks', 'Single colour', '#0284c7', '—', true], ['DMAs', 'Dashed outline', '#6366f1', '—', true], ['Consumers', 'Grey points from zoom 15', '#64748b', 'Pipes (service line)', false], ['Treatment plants', 'Single colour', '#15803d', '—', true]].map(([n, s, c, dep, on]) => ({ id: n as string, style: s, color: c, dep, on })))
  const set = (id: string, p: any) => { const x = L.find((y: any) => y.id === id); Object.assign(x, p); persist(); audit(user!, 'gis.layer', id, JSON.stringify(p)) }
  return (<Page id={screen.id} title="GIS layers" sub="Layers and fields: default style, colour, visibility and dependencies of each GIS layer (M4-05, M4-33, M4-34), and the field dictionary of the delivered data. Changes are audited and apply to all users of the project (CA-14).">
    <DataTable rows={L} columns={[{ key: 'id', label: 'Layer' }, { key: 'style', label: 'Style' }, { key: 'color', label: 'Colour', render: (r: any) => <input type="color" value={r.color} disabled={!can} aria-label={'Colour ' + r.id} onChange={e => set(r.id, { color: e.target.value })} /> }, { key: 'dep', label: 'Depends on' }, { key: 'on', label: 'Visible by default', render: (r: any) => <Switch checked={r.on} disabled={!can} aria-label={'Visible ' + r.id} onCheckedChange={c => set(r.id, { on: c })} /> }]} />
    <FieldDictionary />
  </Page>)
}

/** WEB-M4-17 GIS and model export. */
export function GisExport({ screen }: { screen: Screen }) {
  const { user } = useSession(); const [busy, setBusy] = useState(false)
  const go = async (fmt: 'geojson' | 'inp' | 'csv') => {
    setBusy(true); const d = await loadTwin(); setBusy(false); const g = d.gis
    if (fmt === 'geojson') download('jhansi_network.geojson', JSON.stringify({ type: 'FeatureCollection', features: [...g.pipes.features, ...g.nodes.features, ...g.valves.features, ...g.tanks.features] }), 'application/geo+json')
    if (fmt === 'csv') download('jhansi_pipes.csv', 'id,from,to,dia_mm,material,length_m,dma\n' + g.pipes.features.map((f: any) => { const p = f.properties; return [p.id, p.from, p.to, p.dia, p.mat, p.len, p.dma].join(',') }).join('\n'))
    if (fmt === 'inp') download('jhansi_network_export.inp', `[TITLE]\nJhansi export from WMS (approved model JHS v3)\n\n[JUNCTIONS]\n${g.nodes.features.filter((f: any) => f.properties.kind === 'junction').map((f: any) => `${f.properties.id}\t${f.properties.elev}\t${f.properties.demand}`).join('\n')}\n\n[PIPES]\n${g.pipes.features.map((f: any) => { const p = f.properties; return `${p.id}\t${p.from}\t${p.to}\t${p.len}\t${p.dia}\t${p.rough}\t0\tOpen` }).join('\n')}\n\n[END]\n`, 'text/plain')
    audit(user || undefined, 'gis.export', 'ulb_jhs', fmt); toast.success('Export ready', { description: 'Downloaded and recorded in the audit log.' })
  }
  return (<Page id={screen.id} title="GIS and model export" sub="Export the network as GeoJSON, CSV or EPANET .inp (M4-23). OGC layer publishing (WMS/WFS, TP-09, TP-10) is shown as configuration only; the mock publishes nothing.">
    <div className="grid-cards"><div className="card p-3"><b>GeoJSON</b><div className="txt s">Pipes, nodes, valves, tanks</div><Button size="small" variant="secondary" disabled={busy} onClick={() => go('geojson')}>Download</Button></div><div className="card p-3"><b>CSV</b><div className="txt s">Pipe attribute table</div><Button size="small" variant="secondary" disabled={busy} onClick={() => go('csv')}>Download</Button></div><div className="card p-3"><b>EPANET .inp</b><div className="txt s">Junctions and pipes of the approved model</div><Button size="small" variant="secondary" disabled={busy} onClick={() => go('inp')}>Download</Button></div>
      <div className="card p-3"><b>OGC publishing</b><div className="txt s">WMS / WFS endpoint for the GIS cell</div><div className="txt s"><code>/ogc/wms?layers=jhansi:pipes</code> (configured, not running in the mock)</div></div></div>
  </Page>)
}

/** WEB-M5-13 Leak-likelihood heatmap (TP-16, EXP). */
export function LeakHeatmap({ screen }: { screen: Screen }) {
  const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, []); const { scope } = useSession(); const exp = expFeaturesOn(scope.ulb || 'prj_ump')
  const pv = useMemo(() => d ? Object.fromEntries(d.gis.pipes.features.map((f: any) => [f.properties.id, leakLikelihood(f.properties, BURST_PIPE)])) : undefined, [d])
  const [sel, setSel] = useState<any>(null)
  return (<Page id={screen.id} title={<>Leak-likelihood heatmap <span className="exptag">EXP</span></>} sub="Likelihood of a leak per pipe from material, age, pressure and recent events (TP-16). Precomputed; colours are a ranking aid, not a measurement.">
    {!exp ? <div className="ban info">Phase 1 Expansion. Turn on “EXP features” in Demo controls.</div> : !d ? <Loading /> : <div className="twin-grid">
      <div><TwinMap gis={d.gis} colorBy="leak" pipeVal={pv} layers={{ dmas: true, pipes: true, nodes: false, valves: false, tanks: true, sensors: false }} onPick={(k, p) => k === 'pipes' && setSel(p)} /><ColorLegend by="leak" /></div>
      <aside className="card p-3 twin-side">{sel ? <><b>{sel.id}</b><dl className="kv"><dt>Leak likelihood</dt><dd>{Math.round(leakLikelihood(sel, BURST_PIPE) * 100)} %</dd><dt>Material</dt><dd>{sel.mat}</dd><dt>Diameter</dt><dd>{sel.dia} mm</dd><dt>DMA</dt><dd>{sel.dma}</dd></dl><Link to="/twin/maintenance">Maintenance outlook</Link></> : <span className="txt s">Select a pipe.</span>}</aside></div>}
  </Page>)
}

/** WEB-M5-07 Supply-demand balance view (TP-14). */
export function SupplyDemandBalance({ screen }: { screen: Screen }) {
  const { scope } = useSession(); const ulb = scope.ulb && ULB_DEMAND[scope.ulb] ? scope.ulb : 'ulb_jhs'; const u = ULB_DEMAND[ulb]
  const s = useMemo(() => forecastSeries(ulb, 'ULB', 7, 'prophet'), [ulb])
  const supply = s.days.map((t, i) => [t + 12 * H, s.actual[i] == null ? null : +(s.actual[i]! * 1.04).toFixed(2)] as [number, number | null])
  const demand = s.days.map((t, i) => [t + 12 * H, s.actual[i]] as [number, number | null])
  return (<Page id={screen.id} title="Supply-demand balance" sub={`${u.name}: daily supply into the network (measured at inlets) against billed plus estimated demand (TP-14). Last 28 days, ML/day.`}>
    <div className="kpis"><Kpi label="Avg supply" value={`${(supply.filter(x => x[1] != null).reduce((a, x) => a + x[1]!, 0) / 28).toFixed(1)} ML/d`} /><Kpi label="Avg demand" value={`${(demand.filter(x => x[1] != null).reduce((a, x) => a + x[1]!, 0) / 28).toFixed(1)} ML/d`} /><Kpi label="Per DMA" value={u.dmas.length} sub={u.dmas.map(d => d[0]).join(', ')} /></div>
    <div className="card p-3 mt-2"><TagChart title="Supply vs demand (ML/day)" from={s.days[0]} to={dayStart(now())} exportName={'supply_demand_' + ulb} specs={[{ name: 'Supply · Live', kind: 'live', unit: 'ML', points: supply }, { name: 'Demand (billed + estimated)', kind: 'estimate', unit: 'ML', points: demand }]} /></div>
    <div className="txt s">Forecast of demand: <Link to="/water-balance/web-m5-14">Demand forecast</Link> · DMA inlet flows vs model: <Link to="/twin/supply-demand">Twin supply and demand</Link>.</div>
  </Page>)
}

/** WEB-M5-10 Anomaly review: statistical (MVP) and ML (EXP, M6-11). */
export function AnomalyReview({ screen }: { screen: Screen }) {
  useRev(); const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, []); const { user, scope } = useSession(); const [tab, setTab] = useState<'stat' | 'ml'>('stat'); const exp = expFeaturesOn(scope.ulb || 'prj_ump')
  const rev = store<Record<string, string>>('anomaly_review', () => ({}))
  const rows = useMemo(() => !d ? [] : SENSORS.flatMap(s => { const out: any[] = []; for (let k = 0; k < 48; k++) { const t = now() - k * H; const L = liveAt(d.twin, s, t).v, M = modelAt(d.twin, s, t); if (L == null || M == null) continue; const z = (L - M) / (s.kind === 'flow' ? Math.max(8, M * 0.05) : 0.8); if (Math.abs(z) > 3) out.push({ id: `${s.tag}@${t}`, tag: s.tag, t, live: L, model: M, z: +z.toFixed(1) }) } return out.slice(0, 4) }), [d])
  const mark = (id: string, v: string) => { rev[id] = v; persist(); audit(user!, 'anomaly.review', id, v) }
  return (<Page id={screen.id} title="Anomaly review" sub="Statistical anomalies (|z| > 3 against the expected value) for review (TP-15). The ML tab (M6-11) is Phase 1 Expansion. Reviewing records a label; it never changes the received value (SEC-19).">
    <div role="tablist" className="flex gap-1 mb-2"><button role="tab" aria-selected={tab === 'stat'} className={'fpill ' + (tab === 'stat' ? 'on' : '')} onClick={() => setTab('stat')}>Statistical</button><button role="tab" aria-selected={tab === 'ml'} className={'fpill ' + (tab === 'ml' ? 'on' : '')} onClick={() => setTab('ml')}>ML <span className="exptag">EXP</span></button></div>
    <div className="ban info" role="note" data-testid="anomaly-not-alarm"><span className="bdg b-orange">For review · Not an alarm</span> A flag is never an alarm on its own. It raises the burst alarm (M6-07) only through the burst rule (F-21: pressure drop with a flow surge).</div>
    {tab === 'ml' ? (exp ? <div className="ban info">ML anomaly model (isolation forest, trained nightly on 90 days) found no anomaly beyond the statistical list in the last 48 h.</div> : <div className="ban info">Phase 1 Expansion. Turn on “EXP features” in Demo controls.</div>)
      : !d ? <Loading /> : <DataTable rows={rows} empty="No statistical anomaly in the last 48 h. Inject model drift in Demo controls to see one." exportName="anomaly_review" columns={[{ key: 'tag', label: 'Tag', render: r => <span data-tag={r.tag}>{r.tag}</span> }, { key: 't', label: 'Time', render: r => fmtDateTime(r.t) }, { key: 'live', label: 'Live' }, { key: 'model', label: 'Expected (model)' }, { key: 'z', label: 'z' }, { key: 'kind', label: 'Flag', text: () => 'For review – not an alarm', render: () => <span className="bdg b-orange">For review · Not an alarm</span> },
        { key: 'rv', label: 'Review', render: r => rev[r.id] ? <Status v={rev[r.id] === 'Real event' ? 'failed' : 'closed'} label={rev[r.id]} /> : <span className="flex gap-1"><Button size="small" variant="secondary" onClick={() => mark(r.id, 'Real event')}>Real event</Button><Button size="small" variant="transparent" onClick={() => mark(r.id, 'Sensor issue')}>Sensor issue</Button></span> }]} />}
  </Page>)
}

/** WEB-M1-36 Recycle bin. */
export function RecycleBin({ screen }: { screen: Screen }) {
  useRev(); const { user } = useSession(); const can = user?.role === 'SA' || user?.role === 'PA' || user?.role === 'UA'
  const bin = store('recycle_bin', () => [{ id: 'RB-0012', kind: 'Alarm rule', name: 'Old DMA-02 low pressure', by: 'Amit Verma (CR)', at: new Date(Date.UTC(2026, 11, 2, 6, 0)).toISOString(), purge: '01-01-2027' }, { id: 'RB-0013', kind: 'Report template', name: 'Weekly NRW (draft)', by: 'Pooja Mishra (DE)', at: new Date(Date.UTC(2026, 11, 5, 9, 0)).toISOString(), purge: '04-01-2027' }, { id: 'RB-0014', kind: 'Asset', name: 'Duplicate pump P-7', by: 'Pooja Mishra (DE)', at: new Date(Date.UTC(2026, 11, 7, 11, 0)).toISOString(), purge: '06-01-2027' }] as any[])
  const restore = (id: string) => { const i = bin.findIndex((b: any) => b.id === id); const [b] = bin.splice(i, 1); persist(); audit(user!, 'recycle.restore', id, b.name); toast.success('Restored', { description: `${b.kind} “${b.name}” is back where it was.` }) }
  return (<Page id={screen.id} title="Recycle bin" sub="Deleted items stay 30 days and can be restored (M1-09). After 30 days they are purged; audit entries are never deleted.">
    <DataTable rows={bin} empty="The recycle bin is empty." columns={[{ key: 'id', label: 'ID' }, { key: 'kind', label: 'Type' }, { key: 'name', label: 'Name' }, { key: 'by', label: 'Deleted by' }, { key: 'at', label: 'Deleted', render: (r: any) => fmtDateTime(r.at) }, { key: 'purge', label: 'Purged on' }, { key: 'r', label: '', render: (r: any) => can ? <Button size="small" variant="secondary" onClick={() => restore(r.id)}>Restore</Button> : null }]} />
  </Page>)
}

/** WEB-M1-21 Support access grants. */
export function SupportAccess({ screen }: { screen: Screen }) {
  useRev(); const { user } = useSession(); const can = user?.role === 'SA'
  const g = store('support_grants', () => [{ id: 'SUP-0007', to: 'Vendor support (Cidroy)', ticket: 'TCK-3381', scope: 'Jhansi · read only', from: new Date(Date.UTC(2026, 11, 9, 4, 0)).toISOString(), until: new Date(Date.UTC(2026, 11, 11, 4, 0)).toISOString(), state: 'active' }] as any[])
  const revoke = (id: string) => { const x = g.find((y: any) => y.id === id); x.state = 'revoked'; persist(); audit(user!, 'support.revoke', id, 'revoked'); toast.success('Access revoked') }
  const grant = () => { const id = 'SUP-' + String(8 + g.length).padStart(4, '0'); g.unshift({ id, to: 'Vendor support (Cidroy)', ticket: 'TCK-' + (3390 + g.length), scope: 'Jhansi · read only', from: new Date(now()).toISOString(), until: new Date(now() + 48 * H).toISOString(), state: 'active' }); persist(); audit(user!, 'support.grant', id, '48 h read only'); toast.success('Granted for 48 h', { description: 'Every action by support is audited (M1-10).' }) }
  return (<Page id={screen.id} title="Support access grants" sub="Time-boxed, read-only access for vendor support against a ticket (M1-10). Super Admin grants and revokes; everything support does is audited." actions={can ? <Button size="small" onClick={grant}>Grant 48 h access</Button> : null}>
    <DataTable rows={g} columns={[{ key: 'id', label: 'ID' }, { key: 'to', label: 'Granted to' }, { key: 'ticket', label: 'Ticket' }, { key: 'scope', label: 'Scope' }, { key: 'from', label: 'From', render: (r: any) => fmtDateTime(r.from) }, { key: 'until', label: 'Until', render: (r: any) => fmtDateTime(r.until) }, { key: 'state', label: 'State', render: (r: any) => <Status v={r.state === 'active' ? 'approved' : 'closed'} label={r.state} /> }, { key: 'x', label: '', render: (r: any) => can && r.state === 'active' ? <Button size="small" variant="secondary" onClick={() => revoke(r.id)}>Revoke</Button> : null }]} />
  </Page>)
}

/** WEB-M1-19 Access review. */
export function AccessReview({ screen }: { screen: Screen }) {
  useRev(); const { user } = useSession(); const can = ['SA', 'PA', 'UA'].includes(user?.role || '')
  const rv = store<Record<string, string>>('access_review', () => ({}))
  // UI-27: only accounts of the project being worked in (Purnia zone accounts belong to the Purnia demo project).
  const pid = projectOfNode(user?.scope?.[0] || '') || 'prj_ump'
  const users = getDB().users.filter(u => !u.demo && (u.role === 'SA' || (projectOfNode(u.scope[0]) || 'prj_ump') === pid)).slice(0, 40)
  const set = (id: string, v: string) => { rv[id] = v; persist(); audit(user!, 'access.review', id, v) }
  return (<Page id={screen.id} title="Access review" sub="Quarterly review of who has which role and scope (M1-05, M1-13). Mark each account Keep or Revoke; revocations go through maker-checker.">
    <div className="kpis"><Kpi label="Accounts in review" value={users.length} /><Kpi label="Reviewed" value={Object.keys(rv).length} /><Kpi label="To revoke" value={Object.values(rv).filter(x => x === 'Revoke').length} /></div>
    <DataTable rows={users} search="Search users" columns={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'scope_label', label: 'Scope' }, { key: 'status', label: 'Status' }, { key: 'last_login', label: 'Last sign-in', render: u => u.last_login ? fmtDateTime(u.last_login) : 'Never' },
      { key: 'rv', label: 'Decision', render: u => rv[u.id] ? <Status v={rv[u.id] === 'Keep' ? 'approved' : 'failed'} label={rv[u.id]} /> : can ? <span className="flex gap-1"><Button size="small" variant="secondary" onClick={() => set(u.id, 'Keep')}>Keep</Button><Button size="small" variant="transparent" onClick={() => set(u.id, 'Revoke')}>Revoke</Button></span> : '—' }]} />
  </Page>)
}

/** v1.3 §7 "Layers and fields": field dictionary built from the delivered GIS (scripts/v13/build-gis.py → ghm/fields.ts). */
function FieldDictionary() {
  const layers = Object.keys(GIS_FIELDS) as (keyof typeof GIS_FIELDS)[]; const [l, setL] = useState<string>(layers[0])
  const rows = (GIS_FIELDS as any)[l].map((f: any) => ({ ...f, id: f.field, ...Object.fromEntries(Object.entries(f.source_field_by_ulb).map(([k, v]) => ['u_' + k, v || '—'])) }))
  return (<div className="card p-3" style={{ marginTop: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><h3 className="h" style={{ margin: 0 }}>Fields</h3>
      <label className="fld" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>Layer<select className="inp" value={l} onChange={e => setL(e.target.value)}>{layers.map(x => <option key={x} value={x}>{x.replace(/_/g, ' ')}</option>)}</select></label>
      <span className="subtle" style={{ fontSize: 12 }}>Mock field name, label and unit, and the raw field name in each ULB delivery (“—” = not delivered).</span></div>
    <DataTable rows={rows} exportName={`gis_fields_${l}`} columns={[{ key: 'field', label: 'Field' }, { key: 'label', label: 'Label' }, { key: 'unit', label: 'Unit', render: (r: any) => r.unit || '—' }, { key: 'description', label: 'Meaning', wrap: true },
      ...['jhansi', 'bareilly', 'lakhimpur', 'farrukhabad', 'etawah'].map(u => ({ key: 'u_' + u, label: u[0].toUpperCase() + u.slice(1) }))]} />
  </div>)
}
