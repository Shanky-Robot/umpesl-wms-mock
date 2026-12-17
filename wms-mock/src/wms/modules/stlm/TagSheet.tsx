// Settings › SCADA set-up › Tags › Upload tag sheet (UI review Q7 / Q8, BA decision 13-12-2026, DECISIONS D-44).
// Upload a .csv or .xlsx tag and pump list, preview how it re-maps the master register, submit through maker-checker.
// Read-only towards the network (SEC-01); IDs and labels change, received values never do (SEC-19).
import { useState } from 'react'
import { Drawer, Button, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { download } from '../../spec/interactions'
import { parseCsv, previewSheet, templateCsv, masterState, SAMPLE_V2, SHEET_COLUMNS, type SheetRow, type SheetPreview } from '@mock/master'

/** Minimal .xlsx reader (first sheet): unzip with the browser's DecompressionStream, read shared strings and cells. */
async function readXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const v = new DataView(buf); const u8 = new Uint8Array(buf); let eocd = -1
  for (let i = u8.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('Not an .xlsx file')
  const files = new Map<string, Uint8Array>(); let p = v.getUint32(eocd + 16, true); const n = v.getUint16(eocd + 10, true)
  for (let k = 0; k < n; k++) {
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true)
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl
    const lnl = v.getUint16(off + 26, true), lel = v.getUint16(off + 28, true); const data = u8.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + csize)
    if (!/^xl\/(sharedStrings|worksheets\/sheet1)\.xml$/.test(name)) continue
    files.set(name, method === 0 ? data : new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()))
  }
  const xml = (f: string) => files.has(f) ? new DOMParser().parseFromString(new TextDecoder().decode(files.get(f)), 'application/xml') : null
  const ss = [...(xml('xl/sharedStrings.xml')?.getElementsByTagName('si') || [])].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent || '').join(''))
  const sheet = xml('xl/worksheets/sheet1.xml'); if (!sheet) throw new Error('No first sheet in the workbook')
  return [...sheet.getElementsByTagName('row')].map(r => { const out: string[] = []
    for (const c of [...r.getElementsByTagName('c')]) { const ref = c.getAttribute('r') || ''; const col = [...ref.replace(/\d+/g, '')].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1
      const t = c.getAttribute('t'); const val = c.getElementsByTagName('v')[0]?.textContent ?? c.getElementsByTagName('t')[0]?.textContent ?? ''
      out[col] = t === 's' ? ss[+val] ?? '' : val }
    return Array.from(out, x => x ?? '') })
}
const toCsv = (rows: string[][]) => rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n')

export function TagSheetUpload({ open, onClose, sample }: { open: boolean; onClose: () => void; sample?: boolean }) {
  const [file, setFile] = useState<string>(sample ? 'Sample tag list v2.csv' : '')
  const [rows, setRows] = useState<SheetRow[] | null>(sample ? parseCsv(SAMPLE_V2) : null)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [sent, setSent] = useState<string | null>(null)
  const pv: SheetPreview | null = rows ? previewSheet(rows) : null
  const load = async (f: File) => {
    setErr(''); setSent(null)
    try { const csv = /\.xlsx$/i.test(f.name) ? toCsv(await readXlsx(await f.arrayBuffer())) : await f.text(); const r = parseCsv(csv)
      if (!r.length) throw new Error('No rows found. Expected columns: ' + SHEET_COLUMNS.join(', ')); setFile(f.name); setRows(r) }
    catch (e: any) { setErr(e.message || 'Could not read the file'); setRows(null) }
  }
  const submit = async () => {
    if (!rows) return; setBusy(true); setErr('')
    try { const r = await api<any>('/admin/wms/master/tag-sheet', { body: { rows, file } }); setSent(r.approval_request.id); toast.success('Tag sheet submitted for approval', { description: `${r.approval_request.id} · a second person approves it in the Approval inbox` }) }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const st = masterState()
  return (<Drawer open={open} onOpenChange={o => !o && onClose()}><Drawer.Content className="max-w-[760px]" data-feature="tag-sheet-upload">
    <Drawer.Header><Drawer.Title>Upload tag sheet</Drawer.Title></Drawer.Header>
    <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
      <div className="txt s">Upload a .xlsx or .csv tag and pump list. Columns: {SHEET_COLUMNS.join(' · ')}. Approved changes re-map the master register: every page shows the new IDs and the old IDs stay as aliases, so search still finds them. Received values are never edited (SEC-19).</div>
      <div className="txt s">Master register now: <b>{st.version}</b>{st.request && <> · applied by {st.request}</>}</div>
      <div className="flex gap-2 flex-wrap items-center">
        <label className="btn btn-secondary">Choose file<input type="file" accept=".csv,.xlsx" className="sr-only" aria-label="Tag sheet file" onChange={e => e.target.files?.[0] && load(e.target.files[0])} /></label>
        <Button size="small" variant="secondary" onClick={() => { setFile('Sample tag list v2.csv'); setRows(parseCsv(SAMPLE_V2)); setSent(null); setErr('') }}>Use sample tag list v2</Button>
        <Button size="small" variant="secondary" onClick={() => { download('master_tag_and_pump_list.csv', templateCsv()); toast.success('Template downloaded', { description: 'Current master list of tags and pumps' }) }}>Download template (current master list)</Button>
        {file && <span className="txt s">{file} · {rows?.length ?? 0} rows</span>}
      </div>
      {err && <div className="ban err" role="alert">{err}</div>}
      {pv && <div data-feature="tag-sheet-preview">
        <dl className="sheet-counts"><div><dt>Re-mapped IDs</dt><dd>{pv.changes.length}</dd></div><div><dt>New tags</dt><dd>{pv.added.length}</dd></div><div><dt>Changed</dt><dd>{pv.changed.length}</dd></div><div><dt>Unmatched</dt><dd>{pv.unmatched.length}</dd></div><div><dt>Duplicate IDs</dt><dd>{pv.duplicates.length}</dd></div></dl>
        {pv.changes.length > 0 && <><h3 className="mt-2">ID changes</h3><ul className="np-notes">{pv.changes.map(c => <li key={c.from} data-change={c.from}>{c.what}: <span className="mono">{c.from}</span> → <b className="mono">{c.to}</b></li>)}</ul></>}
        {pv.added.length > 0 && <><h3 className="mt-2">New</h3><ul className="np-notes">{pv.added.map(r => <li key={r.tag_id}><span className="mono">{r.tag_id}</span> · {r.type} · {r.site} {r.role && `· ${r.role}`}</li>)}</ul></>}
        {pv.changed.length > 0 && <><h3 className="mt-2">Changed</h3><ul className="np-notes">{pv.changed.map(c => <li key={c.row.tag_id}><span className="mono">{c.row.tag_id}</span>: {c.fields.map(f => `${f} → ${(c.row as any)[f]}`).join(', ')}</li>)}</ul></>}
        {pv.unmatched.length > 0 && <><h3 className="mt-2">Unmatched (not applied)</h3><ul className="np-notes">{pv.unmatched.map(r => <li key={r.master_pump_id || r.tag_id}><span className="mono">{r.master_pump_id || r.tag_id}</span> · {r.site}: no pump or tag in the master register has these IDs or aliases ({r.aliases || '—'})</li>)}</ul></>}
        {pv.duplicates.length > 0 && <div className="ban warn mt-2" role="note">Duplicate IDs in the sheet: {pv.duplicates.join(', ')}. Only the first row of each is read.</div>}
        {rows && <TemplateCheck rows={rows} dups={pv.duplicates} />}
        <div className="txt s mt-2">{pv.unchanged} row(s) match the register and change nothing.</div>
      </div>}
      {sent && <div className="ban ok" role="status">Submitted: <b>{sent}</b> is waiting for a second person in the <a href="/approvals">Approval inbox</a>. Nothing changes until it is approved.</div>}
    </Drawer.Body>
    <Drawer.Footer><Button variant="secondary" onClick={onClose}>Close</Button><Button disabled={!pv || busy || !!sent || (!pv.changes.length && !pv.added.length && !pv.changed.length)} isLoading={busy} onClick={submit}>Submit for approval</Button></Drawer.Footer>
  </Drawer.Content></Drawer>)
}

/** v1.8 (M2-02, W-52): unit and range auto-filled from the instrument type template; rows still missing a range, and
 *  duplicate IDs, go to the correction queue (quarantine) instead of the register. Tags with history are retired, never deleted. */
const TEMPLATES: Record<string, { unit: string; range: string }> = { PIT: { unit: 'm', range: '0–60' }, FIT: { unit: 'm³/h', range: '0–600' }, LIT: { unit: 'm', range: '0–20' },
  HLT: { unit: 'm', range: '0–20' }, RLT: { unit: 'm', range: '0–20' }, NTU: { unit: 'NTU', range: '0–10' }, RCA: { unit: 'mg/L', range: '0–5' }, PH: { unit: 'pH', range: '0–14' } }
function TemplateCheck({ rows, dups }: { rows: SheetRow[]; dups: string[] }) {
  const tagRows = rows.filter(r => r.tag_id && !r.master_pump_id)
  const typeOf = (r: SheetRow) => (r.tag_id.split(/[\s_]/)[0] || '').toUpperCase()
  const filled = tagRows.filter(r => (!r.unit || !r.range) && TEMPLATES[typeOf(r)])
  const quarantine = [...tagRows.filter(r => !r.range && !TEMPLATES[typeOf(r)]).map(r => ({ id: r.tag_id, why: 'Missing range; no template for type ' + (typeOf(r) || '—') })), ...dups.map(d => ({ id: d, why: 'Duplicate ID in the sheet' }))]
  return <div className="card mt-2" style={{ padding: 12 }} data-testid="tag-template-check"><b style={{ fontWeight: 600 }}>Template auto-fill and correction queue</b>
    <p className="txt s" style={{ margin: '4px 0 8px' }}>{filled.length} row{filled.length === 1 ? '' : 's'} auto-filled from the instrument type template (unit, range, storage mode) · {quarantine.length} row{quarantine.length === 1 ? '' : 's'} held in the correction queue. Tags that already have history are retired, never deleted.</p>
    {filled.length > 0 && <table className="t sm"><thead><tr><th>Tag</th><th>Type</th><th>Unit</th><th>Range</th></tr></thead><tbody>{filled.slice(0, 8).map(r => { const t = TEMPLATES[typeOf(r)]; return <tr key={'f' + r.tag_id}><td>{r.tag_id}</td><td>{typeOf(r)}</td><td>{r.unit || <>{t.unit} <span className="bdg b-blue">template</span></>}</td><td>{r.range || <>{t.range} <span className="bdg b-blue">template</span></>}</td></tr> })}</tbody></table>}
    {quarantine.length > 0 && <table className="t sm" style={{ marginTop: 8 }}><thead><tr><th>Tag</th><th>Held because</th></tr></thead><tbody>{quarantine.map(q => <tr key={'q' + q.id + q.why}><td>{q.id}</td><td><span className="bdg b-orange">Correction queue</span> {q.why}</td></tr>)}</tbody></table>}
  </div>
}
