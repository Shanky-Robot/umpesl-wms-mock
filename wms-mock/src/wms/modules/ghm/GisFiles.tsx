// GIS package and hydraulic model files (Shanky 18-12-2026, features of the Voltas-main importer):
// baseline lock / unlock, delete to the recycle bin (the live version gives way to the one before it), whole-network removal,
// and the validation report of a GIS package with Blockers, Defects, Queries, Advisories and auto-fixes (Voltas rule catalogue),
// CSV of every finding, a layer and field check, and the importer's correction choices (apply or keep as delivered).
import { useMemo, useState } from 'react'
import { toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { download } from '../../spec/interactions'
import { Dialog, UiButton, Field, Segmented } from '../../ui/kit'
import { Icon } from '../../ui/Icon'
import { Status } from '../shr/kit'
import FINDINGS from './data/gis-findings.json'

export type FileKind = 'gis' | 'hyd'
export interface FileVer { id: string; ulb_id: string; version: string; file: string; status: string; locked: boolean }
const base = (k: FileKind) => k === 'gis' ? '/admin/wms/gis/packages/' : '/admin/wms/models/'
const NOUN: Record<FileKind, string> = { gis: 'GIS package', hyd: 'hydraulic model' }

/** Lock / Unlock and Delete for one version row (M4-02: a locked version is never deleted). */
export function VersionActions({ kind, v, can, onDone }: { kind: FileKind; v: FileVer; can: boolean; onDone: () => void }) {
  const [dlg, setDlg] = useState<'lock' | 'unlock' | 'delete' | null>(null); const [reason, setReason] = useState(''); const [confirm, setConfirm] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (!can) return v.locked ? <span className="bdg b-grey" data-testid={`lock-ro-${v.id}`}><Icon name="lock" size={14} /> Locked</span> : null
  const live = v.status === 'approved'; const lockable = v.status === 'approved' || v.status === 'archived'
  const open = (d: typeof dlg) => { setDlg(d); setReason(''); setConfirm(''); setErr('') }
  const go = async () => {
    setBusy(true); setErr('')
    try {
      const r: any = dlg === 'delete' ? await api(base(kind) + v.id, { method: 'DELETE', body: { reason, confirm } }) : await api(base(kind) + v.id + '/' + dlg, { method: 'POST', body: dlg === 'lock' ? { confirm: true } : { reason } })
      toast.success(r.message); setDlg(null); onDone()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return <span className="ver-acts" onClick={e => e.stopPropagation()}>
    {v.locked ? <UiButton size="sm" kind="ghost" icon="lock" onClick={() => open('unlock')} data-testid={`unlock-${v.id}`} aria-label={`Unlock ${v.version}`}>Locked</UiButton>
      : <UiButton size="sm" kind="ghost" icon="lock_open" onClick={() => open('lock')} disabled={!lockable} title={lockable ? 'Lock as the baseline: never deleted' : 'Only an approved or kept version can be locked'} data-testid={`lock-${v.id}`} aria-label={`Lock ${v.version}`}>Lock</UiButton>}
    <UiButton size="sm" kind="ghost" icon="delete" onClick={() => open('delete')} disabled={v.locked} title={v.locked ? 'Locked: unlock it first' : 'Move to the recycle bin'} data-testid={`del-${v.id}`} aria-label={`Delete ${v.version}`}>Delete</UiButton>
    {dlg === 'lock' && <Dialog title={`Lock ${v.version} as the baseline?`} onClose={() => setDlg(null)} testid="lock-dialog" footer={<><UiButton onClick={() => setDlg(null)}>Cancel</UiButton><UiButton kind="pri" icon="lock" busy={busy} onClick={go} data-testid="lock-confirm">Lock {v.version}</UiButton></>}>
      <p className="txt">{v.file}. A locked version is never deleted, by a person or by the 5-version rule. If all 5 kept versions are locked, a new upload is refused (M4-02).</p>{err && <div className="ban err" role="alert">{err}</div>}</Dialog>}
    {dlg === 'unlock' && <Dialog title={`Unlock ${v.version}?`} onClose={() => setDlg(null)} testid="unlock-dialog" footer={<><UiButton onClick={() => setDlg(null)}>Cancel</UiButton><UiButton kind="pri" icon="lock_open" busy={busy} disabled={reason.trim().length < 5} onClick={go} data-testid="unlock-confirm">Unlock</UiButton></>}>
      <p className="txt">Once unlocked, {v.version} can be deleted and the 5-version rule can remove it.</p>
      <Field label="Reason" htmlFor="unlock-reason" error={err || undefined}><input id="unlock-reason" className="ui-in" value={reason} onChange={e => setReason(e.target.value)} placeholder="New baseline agreed with the design cell" /></Field></Dialog>}
    {dlg === 'delete' && <Dialog title={`Delete ${NOUN[kind]} ${v.version}?`} onClose={() => setDlg(null)} testid="delete-dialog" footer={<><UiButton onClick={() => setDlg(null)}>Cancel</UiButton><UiButton kind="danger" icon="delete" busy={busy} disabled={reason.trim().length < 5 || (live && confirm.trim().toLowerCase() !== v.version.toLowerCase())} onClick={go} data-testid="delete-confirm">Move to recycle bin</UiButton></>}>
      <p className="txt">{v.file} goes to the recycle bin for 30 days and can be restored from there. {live ? 'This is the live version: the version before it becomes live again.' : v.status === 'awaiting_approval' ? 'Its approval request is withdrawn.' : 'The live version does not change.'}</p>
      <Field label="Reason" htmlFor="del-reason"><input id="del-reason" className="ui-in" value={reason} onChange={e => setReason(e.target.value)} placeholder="Superseded by the corrected delivery" /></Field>
      {live && <Field label={`Type ${v.version} to confirm`} htmlFor="del-confirm"><input id="del-confirm" className="ui-in" value={confirm} onChange={e => setConfirm(e.target.value)} data-testid="delete-type" /></Field>}
      {err && <div className="ban err" role="alert" data-testid="delete-error">{err}</div>}</Dialog>}
  </span>
}

/** Remove every GIS package and model of one ULB (SA/PA), the ULB code typed again; refused while any version is locked. */
export function RemoveNetwork({ ulb, code, town, onClose, onDone }: { ulb: string; code: string; town: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(''); const [confirm, setConfirm] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const go = async () => { setBusy(true); setErr(''); try { const r: any = await api(`/admin/wms/gis/ulbs/${ulb}/network`, { method: 'DELETE', body: { reason, confirm } }); toast.success(r.message); onDone(); onClose() } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  return <Dialog title={`Remove the network of ${town}?`} onClose={onClose} testid="remove-network" footer={<><UiButton onClick={onClose}>Cancel</UiButton><UiButton kind="danger" icon="delete" busy={busy} disabled={confirm.trim().toUpperCase() !== code || reason.trim().length < 5} onClick={go} data-testid="remove-network-confirm">Remove the network</UiButton></>}>
    <p className="txt">Every GIS package and hydraulic model version of {town} goes to the recycle bin. {town} then has no network until a version is restored or uploaded. Refused while any version is locked. Live telemetry and the asset register are not touched.</p>
    <Field label="Reason" htmlFor="rn-reason"><input id="rn-reason" className="ui-in" value={reason} onChange={e => setReason(e.target.value)} /></Field>
    <Field label={`Type ${code} to confirm`} htmlFor="rn-confirm"><input id="rn-confirm" className="ui-in" value={confirm} onChange={e => setConfirm(e.target.value)} data-testid="remove-network-type" /></Field>
    {err && <div className="ban err" role="alert" data-testid="remove-network-error">{err}</div>}</Dialog>
}

// ── validation report ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Cls = 'BLOCKER' | 'DEFECT' | 'QUERY' | 'ADVISORY' | 'FIXED'
interface Group { rule: string; cls: Exclude<Cls, 'FIXED'>; text: string; layer: string; field: string; count: number; items: { id: string; detail: string }[]; real?: boolean; fixed?: boolean; need?: string; ask?: { apply: string; keep: string } }
interface Report { key: string; name: string; groups: Group[]; files: { name: string; layer: string; format: string; features: number; crs: string }[]; fields: Record<string, [string, string, string, string][]>; counts: Record<Cls, number>; demo_faults?: boolean }
const REPORTS = (FINDINGS as any).reports as Record<string, Report>
export const reportOf = (key: string): Report | undefined => REPORTS[key]
export const CLS_META: Record<Cls, { word: string; plural: string; tag: string; st: string }> = {
  BLOCKER: { word: 'Blocker', plural: 'Blockers', tag: 'Fix before import', st: 'failed' }, DEFECT: { word: 'Defect', plural: 'Defects', tag: 'Fix in the next delivery', st: 'pending' },
  QUERY: { word: 'Query', plural: 'Queries', tag: 'Please confirm', st: 'invited' }, ADVISORY: { word: 'Advisory', plural: 'Advisories', tag: 'For information', st: 'draft' }, FIXED: { word: 'Auto-fixed', plural: 'Auto-fixed', tag: 'Corrected by the importer', st: 'estimated' },
}
const classOf = (g: Group): Cls => g.fixed ? 'FIXED' : g.cls

export function GisReport({ pkg, can, onClose, onDone }: { pkg: { id: string; ulb_id: string; version: string; file: string; status: string; report: string; fixes?: Record<string, 'apply' | 'keep'> }; can: boolean; onClose: () => void; onDone: () => void }) {
  const rep = reportOf(pkg.report); const [only, setOnly] = useState<Cls | 'ALL'>('ALL'); const [tab, setTab] = useState<'findings' | 'layers'>('findings')
  const [fixes, setFixes] = useState<Record<string, 'apply' | 'keep'>>(pkg.fixes || {}); const [open, setOpen] = useState<Record<string, boolean>>({})
  const groups = useMemo(() => rep ? rep.groups.filter(g => only === 'ALL' || classOf(g) === only) : [], [rep, only])
  if (!rep) return <div className="ban info">No report for this version.</div>
  const c = rep.counts; const refused = c.BLOCKER > 0; const pending = pkg.status === 'awaiting_approval'
  const asked = rep.groups.filter(g => g.ask)
  const csv = () => download(`${pkg.id}_findings.csv`, 'rule,class,layer,field,feature,detail\n' + rep.groups.flatMap(g => g.items.map(i => [g.rule, classOf(g), g.layer, g.field, i.id, `"${i.detail.replace(/"/g, '""')}"`].join(','))).join('\n'))
  const saveFixes = async () => { try { const r: any = await api(`/admin/wms/gis/packages/${pkg.id}/fixes`, { method: 'PUT', body: { fixes } }); toast.success(r.message); onDone() } catch (e: any) { toast.error(e.message) } }
  return <section className="card p-3 mt-3 gis-rep" data-testid="gis-report" aria-label={`Report ${pkg.id}`}>
    <div className="flex gap-2 items-center" style={{ flexWrap: 'wrap' }}><b>Report · {rep.name} {pkg.version}</b><code className="txt s">{pkg.file}</code>{rep.demo_faults && <span className="bdg b-grey">Sample faults for the demo</span>}<span className="sp" />
      <UiButton size="sm" icon="download" onClick={csv} data-testid="report-csv">CSV</UiButton><UiButton size="sm" icon="close" onClick={onClose}>Close</UiButton></div>
    <div className={'ban mt-2 ' + (refused ? 'err' : 'ok')} role="status" data-testid="report-verdict">{refused ? `Refused: ${c.BLOCKER} Blocker finding(s). Nothing was written to the network. Fix them in the GIS, zip the folder again and upload.` : `Accepted: no Blockers. ${c.DEFECT} Defect(s) and ${c.QUERY} Query(ies) go with the version for the next delivery.`}</div>
    <div className="rep-tiles" role="group" aria-label="Filter findings by class">{(['BLOCKER', 'DEFECT', 'QUERY', 'ADVISORY', 'FIXED'] as Cls[]).map(k => <button key={k} className={'rep-tile' + (only === k ? ' on' : '')} aria-pressed={only === k} onClick={() => setOnly(only === k ? 'ALL' : k)} data-testid={`tile-${k}`}>
      <span className="n">{c[k].toLocaleString('en-IN')}</span><span className="w">{CLS_META[k].plural}</span><span className="t">{CLS_META[k].tag}</span></button>)}</div>
    {asked.length > 0 && <div className="card p-3 mt-2" data-testid="report-fixes"><b>The importer corrected the data.</b> {pending && can ? 'Choose for each, before approval:' : 'Choices:'}
      {asked.map(g => <div key={g.rule} className="mt-1"><code>{g.rule}</code> {g.text} · {g.count} feature(s)
        <div role="radiogroup" aria-label={g.rule} className="flex gap-3" style={{ flexWrap: 'wrap' }}>{(['apply', 'keep'] as const).map(v => <label key={v} className="txt s"><input type="radio" name={`fix-${pkg.id}-${g.rule}`} disabled={!pending || !can} checked={fixes[g.rule] === v} onChange={() => setFixes({ ...fixes, [g.rule]: v })} /> {g.ask![v]}</label>)}</div></div>)}
      {rep.groups.filter(g => g.fixed && !g.ask).map(g => <div key={g.rule} className="txt s mt-1"><code>{g.rule}</code> {g.text}: applied, not asked. {g.need}</div>)}
      {pending && can ? <UiButton size="sm" kind="pri" className="mt-2" disabled={asked.some(g => !fixes[g.rule])} onClick={saveFixes} data-testid="fixes-save">Save choices</UiButton> : <div className="txt s mt-1">{pending ? 'View only for your role.' : 'Chosen before approval; this version is ' + pkg.status.replace('_', ' ') + '.'}</div>}</div>}
    <div className="mt-2"><Segmented label="Report view" value={tab} onChange={setTab} options={[['findings', `Findings · ${rep.groups.reduce((s, g) => s + g.count, 0).toLocaleString('en-IN')}`], ['layers', `Layers and fields · ${rep.files.length}`]]} /></div>
    {tab === 'findings' ? <div className="rep-groups" data-testid="report-findings">{groups.length === 0 ? <div className="txt s mt-2">No findings of this class.</div> : groups.map(g => { const k = classOf(g); const isOpen = open[g.rule] ?? k === 'BLOCKER'
      return <div key={g.rule} className="rep-g" data-rule={g.rule}><button className="rep-gh" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g.rule]: !isOpen })}><Icon name={isOpen ? 'keyboard_arrow_down' : 'chevron_right'} size={16} /><code>{g.rule}</code><Status v={CLS_META[k].st} label={CLS_META[k].word} /><span className="rep-tx">{g.text}</span><span className="txt s">{g.layer}: {g.field} · {g.count.toLocaleString('en-IN')}</span></button>
        {isOpen && <div className="rep-items"><table className="t"><thead><tr><th>Feature</th><th>Finding</th></tr></thead><tbody>{g.items.slice(0, 50).map((i, n) => <tr key={i.id + n}><td><code>{i.id}</code></td><td className="td-wrap">{i.detail}</td></tr>)}</tbody></table>
          <div className="txt s">{g.count > 50 ? `First 50 of ${g.count.toLocaleString('en-IN')}; the CSV has ${Math.min(g.count, g.items.length)}. ` : ''}{g.real ? 'Computed from the delivered network.' : 'Sample finding for the demo.'}</div></div>}</div> })}</div>
      : <div data-testid="report-layers"><table className="t mt-2"><thead><tr><th>File</th><th>Read as</th><th>Format</th><th>Features</th><th>Coordinate system</th></tr></thead><tbody>{rep.files.map(f => <tr key={f.name}><td><code>{f.name}</code></td><td>{f.layer}</td><td>{f.format}</td><td>{f.features.toLocaleString('en-IN')}</td><td>{f.crs}{!/32644/.test(f.crs) && <> <Status v="failed" label="Mixed zones" /></>}</td></tr>)}</tbody></table>
        {Object.entries(rep.fields).map(([layer, rows]) => <div key={layer} className="mt-2"><b className="txt s">{layer}</b><table className="t"><thead><tr><th>Field</th><th>Must be</th><th>Delivered</th><th>Need</th><th>Result</th></tr></thead><tbody>
          {rows.map(([f, must, got, need]) => <tr key={f}><td><code>{f}</code></td><td>{must}</td><td>{got}</td><td>{need === 'M' ? 'Mandatory' : 'Optional'}</td><td><Status v="passed" label="OK" /></td></tr>)}
          {rep.demo_faults && layer === 'CONSUMER' && <tr><td><code>OWNER_NAME</code></td><td>not allowed</td><td>String</td><td>—</td><td><Status v="failed" label="Personal data (F-13)" /></td></tr>}</tbody></table></div>)}</div>}
    <div className="txt s mt-2">Rules and classes from the GIS importer catalogue: Blocker = fix before import, Defect = fix in the next delivery, Query = please confirm, Advisory = for information.</div>
  </section>
}

/** How the GIS and model import works, step by step (Voltas-main Documentation panel). */
export function HowItWorks() {
  return <details className="card p-3 mb-2" data-testid="gis-howto"><summary><b>How uploads, reports, locks and deletes work</b></summary><ol className="txt s" style={{ paddingLeft: 18, marginTop: 6 }}>
    <li>Upload the delivery folder as one .zip (layers and the .inp) or a single .inp. Checking writes nothing to the network.</li>
    <li>The report sorts every finding: a Blocker refuses the upload; Defects, Queries and Advisories go with the version. Auto-fixes that change the delivery are asked: apply, or keep as delivered.</li>
    <li>An accepted upload waits for a second person in Approvals. On approval it becomes live and the previous one is kept.</li>
    <li>The latest 5 versions per ULB are kept; a 6th removes the oldest unlocked one. Lock a version to make it the baseline: it is never deleted. If all 5 are locked, uploads are refused.</li>
    <li>Delete moves a version to the recycle bin for 30 days. Deleting the live version puts the one before it back; the only usable version cannot be deleted. Super Admin and Project Admin can remove a ULB's whole network.</li></ol></details>
}
