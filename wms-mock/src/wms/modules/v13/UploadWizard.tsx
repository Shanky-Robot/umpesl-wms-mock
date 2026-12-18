// Upload wizard for GIS packages and hydraulic models (BA prompt v1.3 §7; PRD 11 Gate 1–7; M4-02, M4-03).
// Steps: 1 file → 2 intake gates → 3 changes against the approved version → 4 submit (maker-checker).
// Gate results come from the real build (scripts/v13/build-gis.py, run-models.mjs): CRS, layers, feature counts,
// connectivity, solve status and the EPANET warnings of each delivered file.
import { useState } from 'react'
import { Button, Drawer } from '@medusajs/ui'
import INDEX from '../ghm/data/index.json'
import { reportOf, CLS_META } from '../ghm/GisFiles'

type Kind = 'gis' | 'inp'
const ULBS = (INDEX as any[]).map(t => ({ key: t.key, ulb_id: t.ulb_id, name: t.name, inp: t.inp, pipes: t.pipes, nodes: t.nodes, consumers: t.consumers, ok: t.model, note: t.model_note as string, variants: t.variants || [] }))
export interface UploadResult { ulb_id: string; file: string; kind: Kind }

export function UploadWizard({ kind, onClose, onSubmit }: { kind: Kind; onClose: () => void; onSubmit: (r: UploadResult) => void }) {
  const [step, setStep] = useState(1); const [k, setK] = useState(ULBS[2]?.key || ULBS[0].key); const u = ULBS.find(x => x.key === k)!
  const [faulty, setFaulty] = useState(false) // Farrukhabad v2 sample with faults (Voltas report: Blockers refuse the upload)
  const file = kind === 'inp' ? u.inp : faulty ? 'Farrukhabad_GIS_v2.zip' : `${u.name}_GIS_with_10pct.zip`
  const rep = kind === 'gis' ? reportOf(faulty ? 'farrukhabad.v2' : u.key) : undefined
  const warn = /warning/i.test(u.note)
  const gates: [string, string, boolean, string][] = kind === 'gis' ? [
    ['Gate 1', 'Files present (shp, shx, dbf, prj for every layer)', true, 'pipes, junctions, valves, tanks, DMA and sub-DMA boundaries, consumers'],
    ['Gate 2', 'Coordinate system known', !faulty, faulty ? 'P-05: VALVE layer in UTM 43N, the others in UTM 44N' : 'WGS 84 / UTM 44N (EPSG:32644) → shown in WGS 84'],
    ['Gate 3', 'Required fields present', !faulty, faulty ? 'F-06: IDs 211 and 212 used twice' : 'field names differ per ULB; mapped by the field dictionary'],
    ['Gate 4', 'Pipes connect to nodes', !faulty, faulty ? 'T-01: 3 pipe ends not on a node' : `${u.pipes} pipes, ${u.nodes} nodes`],
    ['Gate 5', 'DMA and sub-DMA codes match the hierarchy', true, 'codes normalised to DMA-01 / 1A'],
    ['Gate 6', 'Consumer points: no personal data kept', !faulty, faulty ? 'F-13: field OWNER_NAME holds names (values not shown or stored)' : `${u.consumers.toLocaleString('en-IN')} points · ID, DMA, sub-DMA, base flow, linked pipe only`],
    ['Gate 7', 'Same IDs as the hydraulic model', true, u.inp],
  ] : [
    ['Gate 1', 'File reads as EPANET .inp', true, u.inp],
    ['Gate 2', 'Units and headloss formula', true, 'LPS · Hazen-Williams'],
    ['Gate 3', 'Every junction reaches a tank or reservoir', true, `${u.nodes} nodes`],
    ['Gate 4', 'Element IDs match the GIS', true, `${u.pipes} pipes`],
    ['Gate 5', 'Model solves (24 h extended period)', u.ok, u.ok ? 'solved with epanet-js' : 'did not solve'],
    ['Gate 6', 'No EPANET warnings', !warn, warn ? 'warning 5: valves cannot deliver enough flow (pump-discharge FCVs)' : 'none'],
    ['Gate 7', 'Approved length rule (with 10 % length)', true, u.variants.length > 1 ? 'with-10 % variant picked (V13-Q5)' : 'single file delivered'],
  ]
  // PRD 11.3: hydraulic checks H1–H9 on every .inp upload (reported; H1/H2 block).
  const hchecks: [string, string, boolean | 'warn', string][] = kind === 'inp' ? [
    ['H1', 'Parses without error in EPANET 2.2', u.ok ? true : false, u.ok ? 'parsed' : 'did not parse or solve'],
    ['H2', 'No duplicate node or link IDs', true, '0 duplicates (corrected files, S44)'],
    ['H3', 'Flow units declared', true, 'LPS declared · shown in m³/h by default (M4-18)'],
    ['H4', 'Terminal pressure against the 21 m norm', 'warn', 'nodes below 21 m are reported, not blocked; alarm limit set in the WMS'],
    ['H5', 'Hazen-Williams C reported', true, 'C per material shown beside CPHEEO Table 6.2 and tender values'],
    ['H6', 'Tanks with default 3.048 m diameter', true, 'none flagged'],
    ['H7', 'TCV setting 0 = fully open; FCV setting 0 flagged', warn ? 'warn' : true, warn ? 'pump-discharge FCVs at 0 flagged (C2)' : 'none'],
    ['H8', 'Pipe length difference above 5 % of GIS length', u.variants.length > 1 ? 'warn' : true, u.variants.length > 1 ? 'flagged; with-10 % variant picked (V13-Q5)' : 'none above 5 %'],
    ['H9', 'Intermediate nodes and dead ends left untouched', true, 'kept as delivered'],
  ] : []
  // M4-03: ID changes against the approved version – accept or reject each.
  const idChanges = [['P-1043', 'P-1043A', 'Pipe split at new valve'], ['J-0571', 'J-0571', 'Elevation corrected 212.4 → 213.1 m'], ['V-ISO-88', '—', 'New isolation valve (offer for tag mapping)']]
  const [ids, setIds] = useState<Record<string, 'accept' | 'reject'>>({})
  const [badFile, setBadFile] = useState(false)
  const blocking = gates.filter(g => !g[2] && (g[0] !== 'Gate 6' || kind === 'gis')).concat(hchecks.filter(h => h[2] === false).map(h => [h[0], h[1], false, h[3]] as any))
  return (<Drawer open onOpenChange={o => !o && onClose()}><Drawer.Content><Drawer.Header><Drawer.Title>{kind === 'inp' ? 'Upload hydraulic model' : 'Upload GIS package'} · step {step} of 4</Drawer.Title></Drawer.Header>
    <Drawer.Body className="hist-body imp-wiz" data-testid="upload-wizard">
      <ol className="imp-steps">{['File', kind === 'inp' ? 'G1–G7 + H1–H9' : 'Gates G1–G7', 'Changes', 'Submit'].map((l, i) => <li key={l} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}>{i + 1} · {l}</li>)}</ol>
      {step === 1 && <>
        <p className="txt s">Sample files from the UMPESL delivery (WMS folder 9). Choose the ULB:</p>
        <div className="subtle" style={{ fontSize: 12, margin: '0 0 6px' }} data-testid="upload-formats">Accepted: {kind === 'inp' ? '.inp (EPANET)' : '.shp (with .shx, .dbf, .prj) or .geojson'}, also one .zip holding all layers. DXF is not accepted: UMPESL does not create DXF files (PRD 5.3 #41). A layer with a missing .prj is read as WGS 84 / UTM 44N; a .prj naming no known system is rejected.</div>
        {kind === 'gis' && <label className="imp-file"><input type="radio" name="up-ulb" checked={badFile} onChange={() => { setBadFile(true); setFaulty(false) }} data-testid="upload-dxf" /><span><b>Jhansi_network.dxf</b><br /><small className="subtle">Try a CAD drawing</small></span></label>}
        {kind === 'gis' && <label className="imp-file"><input type="radio" name="up-ulb" checked={!badFile && faulty} onChange={() => { setFaulty(true); setBadFile(false); setK('farrukhabad') }} data-testid="upload-faulty" /><span><b>Farrukhabad_GIS_v2.zip</b><br /><small className="subtle">Sample delivery with faults put in, to see a refused upload</small></span></label>}
        {badFile && <div className="ban err" role="alert" data-testid="upload-dxf-reject">Jhansi_network.dxf rejected: DXF is out of scope. Export the layers as Shapefile or GeoJSON and upload again.</div>}
        {ULBS.map(x => <label key={x.key} className="imp-file"><input type="radio" name="up-ulb" checked={!badFile && !faulty && k === x.key} onChange={() => { setK(x.key); setBadFile(false); setFaulty(false) }} /><span><b>{kind === 'inp' ? x.inp : `${x.name} GIS package`}</b><br /><small className="subtle">{x.name} · {x.pipes} pipes · {x.nodes} nodes{x.variants.length > 1 ? ' · with and without 10 % length delivered' : ''}</small></span></label>)}
      </>}
      {step === 2 && <>{kind === 'inp' && <p className="txt s" style={{ margin: '0 0 6px' }}>Intake gates G1–G7</p>}<table className="t"><thead><tr><th>Gate</th><th>Check</th><th>Result</th></tr></thead><tbody>{gates.map(g => <tr key={g[0]}><td>{g[0]}</td><td>{g[1]}<br /><small className="subtle">{g[3]}</small></td><td>{g[2] ? <span className="st ok">✓ Passed</span> : g[0] === 'Gate 6' ? <span className="st pending">⚠ Warning</span> : <span className="st failed">✕ Failed</span>}</td></tr>)}</tbody></table>
 {hchecks.length > 0 && <><p className="txt s" style={{ margin: '10px 0 6px' }}>Hydraulic checks H1–H9 (PRD 11.3)</p><table className="t" data-testid="upload-hchecks"><thead><tr><th>Check</th><th>Rule</th><th>Result</th></tr></thead><tbody>{hchecks.map(h => <tr key={h[0]}><td>{h[0]}</td><td>{h[1]}<br /><small className="subtle">{h[3]}</small></td><td>{h[2] === true ? <span className="st ok">✓ Passed</span> : h[2] === 'warn' ? <span className="st pending">⚠ Reported</span> : <span className="st failed">✕ Failed</span>}</td></tr>)}</tbody></table></>}
        {rep && <div className="card p-3" style={{ marginTop: 8 }} data-testid="upload-report"><b className="txt s">Report</b><div className="flex gap-2" style={{ flexWrap: 'wrap', marginTop: 4 }}>{(['BLOCKER', 'DEFECT', 'QUERY', 'ADVISORY', 'FIXED'] as const).map(c => <span key={c} className="bdg b-grey">{rep.counts[c].toLocaleString('en-IN')} {CLS_META[c].plural}</span>)}</div>
          {rep.groups.filter(g => g.cls === 'BLOCKER' && !g.fixed).map(g => <div key={g.rule} className="txt s"><code>{g.rule}</code> {g.text} · {g.count}</div>)}
          <div className="subtle" style={{ fontSize: 12, marginTop: 4 }}>{rep.counts.BLOCKER ? 'Blockers refuse the upload: fix them in the GIS, zip the folder again and upload.' : 'Defects and Queries go with the version; the full report opens from the version list.'}</div></div>}
        {blocking.length ? <div className="ban warn" style={{ marginTop: 8 }} data-testid="upload-blocked">A failed gate blocks the upload.</div> : <p className="txt s" style={{ marginTop: 8 }}>All blocking gates passed{warn ? '; the warning is shown on the model and in the approval request' : ''}.</p>}</>}
      {step === 3 && <dl className="kv"><dt>Approved now</dt><dd>{kind === 'inp' ? `${u.name} model v3` : `${u.name} GIS v1`}</dd><dt>This upload</dt><dd>{file}</dd><dt>Pipes</dt><dd>{u.pipes} (no change in count)</dd><dt>Nodes</dt><dd>{u.nodes}</dd>
        {u.variants.length > 1 && <><dt>Pipe lengths</dt><dd>with 10 % length (approved rule)</dd></>}<dt>Effect</dt><dd>The approved version stays live until a second person approves this one.</dd></dl>}
      {step === 3 && <div data-testid="upload-ids"><p className="txt s" style={{ margin: '10px 0 6px' }}>Changed asset IDs: accept or reject each (rejected changes keep the approved value).</p>
        <table className="t"><thead><tr><th>Approved</th><th>Upload</th><th>Change</th><th>Decision</th></tr></thead><tbody>{idChanges.map(([a, b, c]) => <tr key={a}><td>{a}</td><td>{b}</td><td>{c}</td><td><div className="seg" role="group" aria-label={`Decision for ${a}`}>{(['accept', 'reject'] as const).map(d => <button key={d} className={ids[a] === d ? 'on' : ''} aria-pressed={ids[a] === d} onClick={() => setIds({ ...ids, [a]: d })}>{d === 'accept' ? 'Accept' : 'Reject'}</button>)}</div></td></tr>)}</tbody></table>
        {Object.keys(ids).length < idChanges.length && <div className="subtle" style={{ fontSize: 11, marginTop: 4 }}>Decide every change to continue.</div>}</div>}
      {step === 4 && <p className="txt s">Submit <b style={{ fontWeight: 500 }}>{file}</b> ({Object.values(ids).filter(v => v === 'accept').length} ID changes accepted, {Object.values(ids).filter(v => v === 'reject').length} rejected) for approval. A Project Admin or Super Admin (not you) approves it in Approvals; the change is written to the audit trail.</p>}
    </Drawer.Body>
    <Drawer.Footer>
      <Button size="small" variant="secondary" onClick={() => (step === 1 ? onClose() : setStep(step - 1))}>{step === 1 ? 'Cancel' : 'Back'}</Button>
      {step < 4 ? <Button size="small" disabled={(step === 1 && badFile) || (step === 2 && blocking.length > 0) || (step === 3 && Object.keys(ids).length < idChanges.length)} onClick={() => setStep(step + 1)}>{step === 1 ? 'Run gates' : 'Next'}</Button>
        : <Button size="small" onClick={() => onSubmit({ ulb_id: u.ulb_id, file, kind })}>Submit for approval</Button>}
    </Drawer.Footer></Drawer.Content></Drawer>)
}
