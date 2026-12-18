// v1.4 §6 · Versions tab (WEB-M4-08): model versions of the ULB, upload with a local check (parse errors with line numbers,
// counts, units / headloss, disconnected nodes, zero lengths / diameters, missing patterns / curves, trial steady-state run),
// CRS choice (EPSG:32644 default or "fit to the current model"), preview on the street map, GIS field mapping with matched /
// unmatched counts, submit for approval (maker-checker, 202), and version compare (side by side, difference map, added /
// removed / changed elements, result differences). The delivered .inp files are offered as samples.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerSrc from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw'
if (!(globalThis as any).__wmsMlWorker) { (globalThis as any).__wmsMlWorker = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })); maplibregl.setWorkerUrl((globalThis as any).__wmsMlWorker) }
import { Button, toast } from '@medusajs/ui'
import { useSession } from '../../auth/session'
import { api } from '../../lib/api'
import { fmtDate, fmtDateTime } from '../../lib/format'
import { Status, Loading } from '../shr/kit'
import { permissionsFor } from '@mock/access'
import { putResult } from '@mock/simResults'
import { useHydStore } from './Shell'
import { MODELS, versionsOf, approvedOf, loadInp, loadBase, loadGis, inpText } from './data'
import { ULB_OF_TOWN } from './view'
import { parseInp, unitsOf, type InpModel } from './inp'
import { utmToLonLat, lonLatToUtm, looksLikeUtm44, fitSimilarity } from './geo'
import { runSimulation } from './simClient'
import { CompareView } from './SimPages'
import { useStreets } from '../ghm/BasemapPicker'
import { VersionActions } from '../ghm/GisFiles'
import DIFF from './data/version-diff.json'
import type { RunResult } from './engine'

const statusOf = (s: string) => <Status v={s === 'approved' ? 'approved' : s === 'awaiting_approval' ? 'pending' : s === 'failed_validation' ? 'failed' : 'closed'} label={s.replace('_', ' ')} />

export function VersionsWorkspace({ town }: { town: string }) {
  const h = useHydStore(); const [sp] = useSearchParams(); const ulb = ULB_OF_TOWN[town]; const rows = h.versions.filter(v => v.ulb_id === ulb)
  const { user } = useSession(); const canUpload = permissionsFor(user?.role || '').menus.hydmodels === 'E'
  return (<div data-testid="versions">
    <div className="tbl-wrap"><table className="t"><thead><tr><th>Version</th><th>File</th><th>Status</th><th>Uploaded</th><th>Approved</th><th>Note</th><th></th><th>Actions</th></tr></thead>
      <tbody>{rows.map(v => <tr key={v.id} data-version={v.id}><td><b>{v.version}</b>{v.locked && <span className="txt s"> · locked</span>}</td><td><code>{v.file}</code></td><td>{statusOf(v.status)}</td><td>{v.uploaded_by}<div className="txt s">{fmtDateTime(v.uploaded_at)}</div></td><td>{v.approved_at ? <>{fmtDate(v.approved_at)}<div className="txt s">{v.approved_by}</div></> : '—'}</td><td className="td-wrap">{v.note}</td>
        <td>{v.key && MODELS.some(m => m.key === v.key) ? <Link to={`/hydraulic-model?town=${town}&v=${v.key}`}>Open on map</Link> : <span className="txt s">{v.key ? 'Uploaded (checked locally)' : 'File not bundled'}</span>}</td>
        <td><VersionActions kind="hyd" v={v} can={['SA', 'PA', 'DE'].includes(user?.role || '')} onDone={() => {}} /></td></tr>)}</tbody></table></div>
    {sp.get('panel') === 'upload' ? (canUpload ? <UploadModel town={town} /> : <div className="ban info mt-3">Uploading models is for Design Engineer, Project Admin and Super Admin (hydmodels).</div>) : <VersionCompare town={town} />}
  </div>)
}

// ── version compare ───────────────────────────────────────────────────────────────────────────────────────────────────
export function VersionCompare({ town }: { town: string }) {
  const vs = versionsOf(town); const pair = (DIFF as any).pairs.find((p: any) => vs.some(v => v.key === p.b))
  const [a, setA] = useState(pair?.a || vs[0].key); const [b, setB] = useState(pair?.b || vs[vs.length - 1].key)
  useEffect(() => { setA(pair?.a || vs[0].key); setB(pair?.b || vs[vs.length - 1].key) }, [town])
  const d = (DIFF as any).pairs.find((p: any) => (p.a === a && p.b === b) || (p.a === b && p.b === a)); const flipped = d && d.a !== a
  const [ra, setRa] = useState<RunResult | null>(null), [rb, setRb] = useState<RunResult | null>(null), [m, setM] = useState<any>(null); const [k, setK] = useState(12)
  useEffect(() => { setRa(null); setRb(null); setM(null); loadBase(a).then(setRa); loadBase(b).then(setRb); loadInp(b).then(setM) }, [a, b])
  const etw = (DIFF as any).etawah_check as { file: string; bytes: number; sha1: string }[]
  return (<section className="card p-3 mt-3" data-testid="version-compare">
    <div className="mm-bar"><b>Compare versions</b>
      <label className="fld-inline">A<select className="inp" value={a} onChange={e => setA(e.target.value)} data-testid="vc-a">{vs.map(v => <option key={v.key} value={v.key}>{v.label} · {v.inp}</option>)}</select></label>
      <label className="fld-inline">B<select className="inp" value={b} onChange={e => setB(e.target.value)} data-testid="vc-b">{vs.map(v => <option key={v.key} value={v.key}>{v.label} · {v.inp}</option>)}</select></label></div>
    {vs.length < 2 && <div className="ban info">{vs[0].town_name} has one delivered model version. Upload a new version to compare it with this one (the upload check shows the differences before it is submitted).</div>}
    {a === b && vs.length > 1 && <div className="ban info">Choose two different versions.</div>}
    {d && a !== b && <>
      <div className="grid2"><table className="t" data-testid="vc-files"><thead><tr><th></th><th>A · {flipped ? d.file_b.file : d.file_a.file}</th><th>B · {flipped ? d.file_a.file : d.file_b.file}</th></tr></thead><tbody>
        {(['bytes', 'lines', 'sha1'] as const).map(f => <tr key={f}><td>{f === 'sha1' ? 'SHA-1 (first 12)' : f[0].toUpperCase() + f.slice(1)}</td><td>{String((flipped ? d.file_b : d.file_a)[f])}</td><td>{String((flipped ? d.file_a : d.file_b)[f])}</td></tr>)}
        <tr><td>Total pipe length (m)</td><td>{(flipped ? d.total_length_m.b : d.total_length_m.a).toLocaleString('en-IN')}</td><td>{(flipped ? d.total_length_m.a : d.total_length_m.b).toLocaleString('en-IN')} ({flipped ? -d.total_length_m.pct : d.total_length_m.pct} %)</td></tr></tbody></table>
        <table className="t" data-testid="vc-sections"><thead><tr><th>Section</th><th className="num">A</th><th className="num">B</th><th className="num">Added</th><th className="num">Removed</th><th className="num">Changed</th><th>Attributes changed</th></tr></thead>
          <tbody>{Object.entries(d.sections).map(([sec, x]: any) => <tr key={sec}><td>{sec}</td><td className="num">{flipped ? x.b : x.a}</td><td className="num">{flipped ? x.a : x.b}</td><td className="num">{(flipped ? x.removed : x.added).length}</td><td className="num">{(flipped ? x.added : x.removed).length}</td><td className="num">{x.changed_count}</td><td>{Object.entries(x.by_attr).map(([k2, n]) => `${k2} ${n}`).join(', ') || '—'}</td></tr>)}
            <tr><td>Patterns / curves / options</td><td colSpan={5} className="num">{d.patterns_changed.length} / {d.curves_changed.length} / {d.options_changed.length} changed</td><td>{d.moved_nodes} nodes moved</td></tr></tbody></table></div>
      <details className="mt-2"><summary className="mm-h">Changed elements (first 40)</summary><table className="t"><thead><tr><th>Element</th><th>Attribute</th><th className="num">A</th><th className="num">B</th></tr></thead><tbody>
        {Object.values(d.sections).flatMap((x: any) => x.changed).slice(0, 40).flatMap((c: any) => c.changes.map((ch: any) => <tr key={c.id + ch.attr}><td><Link to={`/hydraulic-model?town=${town}&v=${b}&el=${encodeURIComponent(c.id)}`}>{c.id}</Link></td><td>{ch.attr}</td><td className="num">{String(flipped ? ch.b : ch.a)}</td><td className="num">{String(flipped ? ch.a : ch.b)}</td></tr>))}</tbody></table></details>
      <div className="txt s mt-1">Result differences (base 24 h EPS, EPANET 2.2): largest pressure change {flipped ? -d.results.pressure_max_diff_m : d.results.pressure_max_diff_m} m at {d.results.pressure_max_at}; mean {flipped ? -d.results.pressure_mean_diff_m : d.results.pressure_mean_diff_m} m; largest flow change {flipped ? -d.results.flow_max_diff : d.results.flow_max_diff} at {d.results.flow_max_at}.</div>
    </>}
    {a !== b && ra && rb && m && <CompareView title={`${a} → ${b} (base results)`} la={`A · ${a}`} lb={`B · ${b}`} ra={ra} rb={rb} m={m} k={Math.min(k, ra.times.length - 1, rb.times.length - 1)} setK={setK} n={Math.min(ra.times.length, rb.times.length)} />}
    {town === 'etawah' && <div className="ban info mt-2" data-testid="etawah-note">BA prompt v1.4 §6.4 says the two Etawah files are identical. They are not: {etw.map(e => `${e.file.split('/').pop()} ${e.bytes.toLocaleString('en-IN')} bytes, SHA-1 ${e.sha1}`).join(' · ')}. The identical pair is Etawah_ULB_10.inp and Etawah_ULB_without10%.inp (DECISIONS D-70).</div>}
  </section>)
}

// ── upload with local check ───────────────────────────────────────────────────────────────────────────────────────────
interface Check { m: InpModel; errors: number; warnings: number; units: ReturnType<typeof unitsOf>; disconnected: string[]; zeroLen: string[]; zeroDia: string[]; missing: string[]; trial?: { ok: boolean; msg: string; pmin?: number; pmax?: number; ms?: number } }
function checkModel(text: string): Check {
  const m = parseInp(text); const u = unitsOf(m)
  const adj = new Map<string, string[]>(); const link = (a: string, b: string, open: boolean) => { if (!open) return; (adj.get(a) || adj.set(a, []).get(a)!).push(b); (adj.get(b) || adj.set(b, []).get(b)!).push(a) }
  m.pipes.forEach(p => link(p.n1, p.n2, !/^closed$/i.test(p.status))); m.pumps.forEach(p => link(p.n1, p.n2, true)); m.valves.forEach(v => link(v.n1, v.n2, true))
  const seen = new Set<string>([...m.reservoirs, ...m.tanks].map(x => x.id)); const q = [...seen]; while (q.length) { const n = q.shift()!; for (const o of adj.get(n) || []) if (!seen.has(o)) { seen.add(o); q.push(o) } }
  const missing = [...m.errors.filter(e => e.code === 205 || e.code === 206).map(e => e.msg)]
  return { m, units: u, errors: m.errors.length, warnings: m.warnings.length, disconnected: m.junctions.filter(j => !seen.has(j.id)).map(j => j.id), zeroLen: m.pipes.filter(p => !(p.len > 0)).map(p => p.id), zeroDia: [...m.pipes, ...m.valves].filter(p => !(p.diam > 0)).map(p => p.id), missing }
}
export function UploadModel({ town }: { town: string }) {
  const [name, setName] = useState(''); const [text, setText] = useState(''); const [chk, setChk] = useState<Check | null>(null); const [busy, setBusy] = useState(false)
  const [crs, setCrs] = useState<'utm' | 'fit'>('utm'); const [cur, setCur] = useState<any>(null); const [gis, setGis] = useState<any>(null); const [note, setNote] = useState(''); const [sent, setSent] = useState<string | null>(null)
  useEffect(() => { loadInp(approvedOf(town).key).then(setCur); loadGis(town).then(setGis) }, [town])
  const read = async (n: string, t: string) => { setName(n); setText(t); setSent(null); setBusy(true); const c = checkModel(t); setChk({ ...c }); setBusy(false)
    if (c.errors) return
    try { const r = await runSimulation('check-' + Date.now(), t, { hours: 0, hydStepMin: 60, reportStepMin: 60 }); const J = r.node_kind.map((k2, i) => k2 === 0 ? i : -1).filter(i => i >= 0); const p = J.map(i => r.pressure[0][i])
      setChk({ ...c, trial: { ok: true, msg: `Steady state solved in ${r.ms < 1000 ? r.ms + ' ms' : (r.ms / 1000).toFixed(1) + ' s'} · ${r.warnings.length} warnings`, pmin: +Math.min(...p).toFixed(2), pmax: +Math.max(...p).toFixed(2), ms: r.ms } })
    } catch (e: any) { setChk({ ...c, trial: { ok: false, msg: String(e?.message || e) } }) } }
  const onFile = (f?: File) => { if (!f) return; if (!/\.inp$/i.test(f.name)) return toast.error('Choose an EPANET .inp file'); if (f.size > 20e6) return toast.error('File over 20 MB'); const r = new FileReader(); r.onload = () => read(f.name, String(r.result)); r.readAsText(f, 'latin1') }
  // coordinates: UTM 44N (default) or a similarity fit to the current approved model on shared node IDs
  const geo = useMemo(() => { if (!chk) return null; const co = chk.m.coords; const ids = Object.keys(co); if (!ids.length) return { ll: {} as Record<string, [number, number]>, note: 'No [COORDINATES] in the file: no map preview.' }
    const utm = ids.every(id => looksLikeUtm44(co[id][0], co[id][1]))
    if (crs === 'fit' && cur) { const pairs = ids.filter(id => cur.ll[id]).map(id => ({ src: co[id], dst: lonLatToUtm(cur.ll[id][0], cur.ll[id][1]) })); const f = fitSimilarity(pairs.map(p => ({ src: p.src, dst: p.dst })))
      if (!f) return { ll: {}, note: 'Fewer than 2 node IDs are shared with the current model: cannot fit.' }
      return { ll: Object.fromEntries(ids.map(id => { const q = f.apply(co[id][0], co[id][1]); return [id, utmToLonLat(q[0], q[1])] })) as Record<string, [number, number]>, note: `Fitted to ${approvedOf(town).inp} on ${f.n} shared node IDs: scale ${f.scale.toFixed(4)}, rotation ${f.rotation_deg.toFixed(3)}°, RMS ${f.rms.toFixed(2)} m` }
    }
    if (!utm) return { ll: {}, note: 'Coordinates are not EPSG:32644 metres; choose “Fit to the current model”.' }
    return { ll: Object.fromEntries(ids.map(id => [id, utmToLonLat(co[id][0], co[id][1])])) as Record<string, [number, number]>, note: 'EPSG:32644 (WGS 84 / UTM 44N), as the delivered models and the GIS' } }, [chk, crs, cur])
  const gisMatch = useMemo(() => { if (!chk || !gis) return null; const gn = new Map<string, any>(gis.nodes.features.map((f: any) => [f.properties.id, f.properties])); const gp = new Map<string, any>(gis.pipes.features.map((f: any) => [f.properties.id, f.properties]))
    const jm = chk.m.junctions.filter(j => gn.has(j.id)), pm = chk.m.pipes.filter(p => gp.has(p.id))
    const agree = (n: number, d: number) => `${n} of ${d}`
    return { nodes: { matched: jm.length, unmatched: chk.m.junctions.length - jm.length, gisOnly: gn.size - jm.length, sample: chk.m.junctions.filter(j => !gn.has(j.id)).slice(0, 6).map(j => j.id) },
      pipes: { matched: pm.length, unmatched: chk.m.pipes.length - pm.length, gisOnly: gp.size - pm.length, sample: chk.m.pipes.filter(p => !gp.has(p.id)).slice(0, 6).map(p => p.id) },
      fields: [['Pipe ID', 'LABEL / id', agree(pm.length, chk.m.pipes.length)], ['Diameter', 'D → diam (mm)', agree(pm.filter(p => Math.abs(gp.get(p.id).dia - p.diam) < 0.5).length, pm.length)], ['Length', 'len (GIS) → len', agree(pm.filter(p => Math.abs(gp.get(p.id).len - p.len) <= Math.max(0.5, 0.01 * p.len)).length, pm.length)],
        ['Roughness', 'C → rough', agree(pm.filter(p => gp.get(p.id).rough == null || Math.abs(gp.get(p.id).rough - p.rough) < 0.5).length, pm.length)], ['Node elevation', 'elev → elev', agree(jm.filter(j => Math.abs((gn.get(j.id).elev ?? j.elev) - j.elev) < 0.01).length, jm.length)], ['Start / end node', 'from, to → n1, n2', agree(pm.filter(p => gp.get(p.id).from === p.n1 && gp.get(p.id).to === p.n2).length, pm.length)]] } }, [chk, gis])
  const submit = async () => { if (!chk) return; const id = 'upload-' + Date.now(); await putResult('inp:' + id, text)
    try { const r = await api<any>('/admin/wms/model-versions', { method: 'POST', body: { ulb_id: ULB_OF_TOWN[town], file: name, note: note || 'Uploaded for approval', crs: crs === 'utm' ? 'EPSG:32644' : 'fitted to the current model', text_ref: id, check: { errors: chk.errors, summary: `${chk.m.junctions.length} junctions, ${chk.m.pipes.length} pipes, trial run ${chk.trial?.ok ? 'passed' : 'failed'}` } } })
      setSent(r.approval_request?.id || 'sent'); toast.success('Submitted for approval', { description: `${r.approval_request?.id} · a second person approves (maker-checker, 202). Audited.` })
    } catch (e: any) { toast.error('Not submitted', { description: e?.message || String(e) }) } }
  const okToSend = chk && !chk.errors && chk.trial?.ok
  return (<section className="card p-3 mt-3" data-testid="upload-model"><b className="mm-h">Upload a model version for {MODELS.find(x => x.town === town)?.town_name}</b>
    <div className="flex gap-2 items-center" style={{ flexWrap: 'wrap' }}>
      <input type="file" accept=".inp" onChange={e => onFile(e.target.files?.[0])} aria-label="Choose an .inp file" data-testid="upload-file" />
      <span className="txt s">or a delivered sample:</span>{MODELS.map(x => <button key={x.key} className="fpill" onClick={async () => read(x.inp, await inpText(x.key))} data-testid={'sample-' + x.key}>{x.inp}</button>)}</div>
    <div className="txt s mt-1">The file is checked in your browser; nothing is sent until you submit. Personal data in comments is not kept (same filter as the bundled samples).</div>
    {busy && <Loading />}
    {chk && <div className="mt-2" data-testid="upload-check">
      <div className={'ban ' + (chk.errors ? 'err' : 'ok')}>{name}: {chk.errors ? `${chk.errors} errors – fix them and upload again` : 'parsed without errors'} · {chk.warnings} warnings · {chk.m.lines.toLocaleString('en-IN')} lines</div>
      {chk.errors > 0 && <table className="t"><thead><tr><th className="num">Line</th><th>Code</th><th>Problem</th></tr></thead><tbody>{chk.m.errors.slice(0, 30).map((e, i) => <tr key={i}><td className="num">{e.line}</td><td>{e.code}</td><td>{e.msg}</td></tr>)}</tbody></table>}
      <div className="grid2"><dl className="mm-dl">{[['Junctions', chk.m.junctions.length], ['Reservoirs / tanks', `${chk.m.reservoirs.length} / ${chk.m.tanks.length}`], ['Pipes', chk.m.pipes.length], ['Pumps / valves', `${chk.m.pumps.length} / ${chk.m.valves.length}`], ['Patterns / curves', `${Object.keys(chk.m.patterns).length} / ${Object.keys(chk.m.curves).length}`], ['Units', `${chk.units.flow} · ${chk.units.si ? 'SI' : 'US'}`], ['Headloss formula', chk.units.headloss_formula]].map(([a, b]) => <div key={String(a)}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
        <dl className="mm-dl">{[['Disconnected junctions', chk.disconnected.length ? `${chk.disconnected.length}: ${chk.disconnected.slice(0, 5).join(', ')}` : 'none'], ['Zero length', chk.zeroLen.length ? chk.zeroLen.slice(0, 5).join(', ') : 'none'], ['Zero diameter', chk.zeroDia.length ? chk.zeroDia.slice(0, 5).join(', ') : 'none'], ['Missing patterns / curves', chk.missing.length ? chk.missing.slice(0, 3).join('; ') : 'none'],
          ['Trial steady-state run', chk.errors ? 'not run (errors)' : !chk.trial ? 'running…' : chk.trial.ok ? `${chk.trial.msg} · pressure ${chk.trial.pmin}–${chk.trial.pmax} m` : chk.trial.msg]].map(([a, b]) => <div key={String(a)}><dt>{a}</dt><dd data-testid={a === 'Trial steady-state run' ? 'upload-trial' : undefined}>{b}</dd></div>)}</dl></div>
      {!chk.errors && <>
        <b className="mm-h">Coordinate system</b>
        <label className="mm-chk"><input type="radio" checked={crs === 'utm'} onChange={() => setCrs('utm')} /> EPSG:32644 (WGS 84 / UTM 44N) – default, as the delivered models</label>
        <label className="mm-chk"><input type="radio" checked={crs === 'fit'} onChange={() => setCrs('fit')} data-testid="upload-fit" /> Fit to the current model ({approvedOf(town).inp}) on shared node IDs</label>
        <div className="txt s">{geo?.note}</div>
        {geo && Object.keys(geo.ll).length > 0 && <PreviewMap town={town} m={chk.m} ll={geo.ll} gisPipes={gis?.pipes} />}
        <b className="mm-h">GIS field mapping</b>
        {gisMatch ? <><div className="txt s" data-testid="upload-gis">Junctions: {gisMatch.nodes.matched} matched, {gisMatch.nodes.unmatched} not in the GIS{gisMatch.nodes.sample.length ? ` (e.g. ${gisMatch.nodes.sample.join(', ')})` : ''}, {gisMatch.nodes.gisOnly} GIS nodes not in the model · Pipes: {gisMatch.pipes.matched} matched, {gisMatch.pipes.unmatched} not in the GIS, {gisMatch.pipes.gisOnly} GIS pipes not in the model</div>
          <table className="t"><thead><tr><th>Model attribute</th><th>GIS field → model</th><th>Agree</th></tr></thead><tbody>{gisMatch.fields.map(f => <tr key={f[0]}><td>{f[0]}</td><td>{f[1]}</td><td>{f[2]}</td></tr>)}</tbody></table></> : <Loading />}
        <label className="fld-inline mt-2" style={{ width: '100%' }}>Note for the checker<input className="inp" style={{ flex: 1, maxWidth: 'none' }} value={note} onChange={e => setNote(e.target.value)} maxLength={200} /></label>
        <div className="flex gap-2 mt-2 items-center"><Button onClick={submit} disabled={!okToSend || !!sent} data-testid="upload-submit">Submit for approval</Button>{sent && <span className="txt s" data-testid="upload-sent">Request {sent} is waiting for a second person in <Link to="/approvals">Approvals</Link>.</span>}{!okToSend && !sent && <span className="txt s">Submit needs a file without errors and a trial run that solves.</span>}</div>
      </>}
    </div>}
  </section>)
}

function PreviewMap({ town, m, ll, gisPipes }: { town: string; m: InpModel; ll: Record<string, [number, number]>; gisPipes: any }) {
  const box = useRef<HTMLDivElement>(null); const [mp, setMp] = useState<MLMap | null>(null)
  useEffect(() => { if (!box.current) return; const pts = Object.values(ll); const xs = pts.map(p => p[0]).sort((a, b) => a - b), ys = pts.map(p => p[1]).sort((a, b) => a - b); const q = (a: number[], f: number) => a[Math.round(f * (a.length - 1))]
    const map = new maplibregl.Map({ container: box.current, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f4f4f5' } }] }, bounds: [q(xs, 0.02), q(ys, 0.02), q(xs, 0.98), q(ys, 0.98)], fitBoundsOptions: { padding: 20 }, attributionControl: { compact: true, customAttribution: 'Uploaded model (preview) · Streets © OpenStreetMap contributors (ODbL)' } })
    map.on('load', () => { const lines = [...m.pipes, ...m.pumps, ...m.valves].filter(l => ll[l.n1] && ll[l.n2]).map(l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [ll[l.n1], ll[l.n2]] } }))
      map.addSource('up', { type: 'geojson', data: { type: 'FeatureCollection', features: lines } as any }); map.addLayer({ id: 'up', type: 'line', source: 'up', paint: { 'line-color': '#dc2626', 'line-width': 1.6 } }); setMp(map) })
    return () => { map.remove(); setMp(null) } }, [ll])
  const streets = useStreets(mp, !!mp, town, gisPipes, 'up')
  return <div className="mm-mapwrap" style={{ minHeight: 320, marginTop: 6 }} data-testid="upload-preview"><div ref={box} className="mm-map" role="region" aria-label="Preview of the uploaded model on the street map" />{!streets && null}</div>
}
