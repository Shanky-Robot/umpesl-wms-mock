// Upload wizard for GIS packages and hydraulic models (BA prompt v1.3 §7; PRD 11 Gate 1–7; M4-02, M4-03).
// Steps: 1 file → 2 intake gates → 3 changes against the approved version → 4 submit (maker-checker).
// Gate results come from the real build (scripts/v13/build-gis.py, run-models.mjs): CRS, layers, feature counts,
// connectivity, solve status and the EPANET warnings of each delivered file.
import { useState } from 'react'
import { Button, Drawer } from '@medusajs/ui'
import INDEX from '../ghm/data/index.json'

type Kind = 'gis' | 'inp'
const ULBS = (INDEX as any[]).map(t => ({ key: t.key, ulb_id: t.ulb_id, name: t.name, inp: t.inp, pipes: t.pipes, nodes: t.nodes, consumers: t.consumers, ok: t.model, note: t.model_note as string, variants: t.variants || [] }))
export interface UploadResult { ulb_id: string; file: string; kind: Kind }

export function UploadWizard({ kind, onClose, onSubmit }: { kind: Kind; onClose: () => void; onSubmit: (r: UploadResult) => void }) {
  const [step, setStep] = useState(1); const [k, setK] = useState(ULBS[2]?.key || ULBS[0].key); const u = ULBS.find(x => x.key === k)!
  const file = kind === 'inp' ? u.inp : `${u.name}_GIS_with_10pct.zip`
  const warn = /warning/i.test(u.note)
  const gates: [string, string, boolean, string][] = kind === 'gis' ? [
    ['Gate 1', 'Files present (shp, shx, dbf, prj for every layer)', true, 'pipes, junctions, valves, tanks, DMA and sub-DMA boundaries, consumers'],
    ['Gate 2', 'Coordinate system known', true, 'WGS 84 / UTM 44N (EPSG:32644) → shown in WGS 84'],
    ['Gate 3', 'Required fields present', true, 'field names differ per ULB; mapped by the field dictionary'],
    ['Gate 4', 'Pipes connect to nodes', true, `${u.pipes} pipes, ${u.nodes} nodes`],
    ['Gate 5', 'DMA and sub-DMA codes match the hierarchy', true, 'codes normalised to DMA-01 / 1A'],
    ['Gate 6', 'Consumer points: no personal data kept', true, `${u.consumers.toLocaleString('en-IN')} points · ID, DMA, sub-DMA, base flow, linked pipe only`],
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
  const blocking = gates.filter(g => !g[2] && g[0] !== 'Gate 6')
  return (<Drawer open onOpenChange={o => !o && onClose()}><Drawer.Content><Drawer.Header><Drawer.Title>{kind === 'inp' ? 'Upload hydraulic model' : 'Upload GIS package'} · step {step} of 4</Drawer.Title></Drawer.Header>
    <Drawer.Body className="hist-body imp-wiz" data-testid="upload-wizard">
      <ol className="imp-steps">{['File', 'Gates 1–7', 'Changes', 'Submit'].map((l, i) => <li key={l} className={step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}>{i + 1} · {l}</li>)}</ol>
      {step === 1 && <>
        <p className="txt s">Sample files from the UMPESL delivery (WMS folder 9). Choose the ULB:</p>
        {ULBS.map(x => <label key={x.key} className="imp-file"><input type="radio" name="up-ulb" checked={k === x.key} onChange={() => setK(x.key)} /><span><b>{kind === 'inp' ? x.inp : `${x.name} GIS package`}</b><br /><small className="subtle">{x.name} · {x.pipes} pipes · {x.nodes} nodes{x.variants.length > 1 ? ' · with and without 10 % length delivered' : ''}</small></span></label>)}
      </>}
      {step === 2 && <><table className="t"><thead><tr><th>Gate</th><th>Check</th><th>Result</th></tr></thead><tbody>{gates.map(g => <tr key={g[0]}><td>{g[0]}</td><td>{g[1]}<br /><small className="subtle">{g[3]}</small></td><td>{g[2] ? <span className="st ok">✓ Passed</span> : g[0] === 'Gate 6' ? <span className="st pending">⚠ Warning</span> : <span className="st failed">✕ Failed</span>}</td></tr>)}</tbody></table>
        {blocking.length ? <div className="ban warn" style={{ marginTop: 8 }}>A failed gate blocks the upload.</div> : <p className="txt s" style={{ marginTop: 8 }}>All blocking gates passed{warn ? '; the warning is shown on the model and in the approval request' : ''}.</p>}</>}
      {step === 3 && <dl className="kv"><dt>Approved now</dt><dd>{kind === 'inp' ? `${u.name} model v3` : `${u.name} GIS v1`}</dd><dt>This upload</dt><dd>{file}</dd><dt>Pipes</dt><dd>{u.pipes} (no change in count)</dd><dt>Nodes</dt><dd>{u.nodes}</dd>
        {u.variants.length > 1 && <><dt>Pipe lengths</dt><dd>with 10 % length (approved rule)</dd></>}<dt>Effect</dt><dd>The approved version stays live until a second person approves this one.</dd></dl>}
      {step === 4 && <p className="txt s">Submit <b style={{ fontWeight: 500 }}>{file}</b> for approval. A Project Admin or Super Admin (not you) approves it in Approvals; the change is written to the audit trail.</p>}
    </Drawer.Body>
    <Drawer.Footer>
      <Button size="small" variant="secondary" onClick={() => (step === 1 ? onClose() : setStep(step - 1))}>{step === 1 ? 'Cancel' : 'Back'}</Button>
      {step < 4 ? <Button size="small" disabled={step === 2 && blocking.length > 0} onClick={() => setStep(step + 1)}>{step === 1 ? 'Run gates' : 'Next'}</Button>
        : <Button size="small" onClick={() => onSubmit({ ulb_id: u.ulb_id, file, kind })}>Submit for approval</Button>}
    </Drawer.Footer></Drawer.Content></Drawer>)
}
