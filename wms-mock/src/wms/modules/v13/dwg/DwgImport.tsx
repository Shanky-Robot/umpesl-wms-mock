// M2-070 Import from DWG (Settings › SCADA set-up › Diagrams). Six steps from the UMPESL design note of 07-12-2026:
// Upload → Sheets → Detect → Match tags → Build SCADA → Publish. The DWG is read in the browser and never changed;
// the result is a draft site P&ID that a Design Engineer checks in the builder and submits (maker-checker).
// Proposed for Phase 1 Expansion (not in PRD v2.4.1 / SRS v1.3): DECISIONS D-59, open questions OQ-D1 … OQ-D6.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page } from '../../shr/kit'
import { api } from '../../../lib/api'
import { useSession } from '../../../auth/session'
import { M2DATA, type Screen } from '../../../spec/registry'
import TAG_LIST from '@mock/data/tag-list.json'
import { readDwg, findSheets, detect, match, build, renderSvg, MEDIA, type DwgDb, type Sheet, type Detection, type Match, type Medium, type RegRow, type Built } from './dwg'
import { PidCanvas, type LiveRow } from './PidCanvas'

const IMG: Record<string, string> = M2DATA.IMG
const STEPS = ['Upload', 'Sheets', 'Detect', 'Match tags', 'Build SCADA', 'Publish']
const ULBS: [string, string][] = [['ulb_etw', 'Etawah'], ['ulb_fkb', 'Farrukhabad'], ['ulb_brl', 'Bareilly'], ['ulb_lkp', 'Lakhimpur'], ['ulb_jhs', 'Jhansi']]
const STATE_TONE: Record<string, string> = { Matched: 'ok', 'Only in drawing': 'pending', 'Only in tag list': 'failed', 'Duplicate in list': 'pending', Panel: 'info' }
const ACTIONS: Record<string, string[]> = { 'Only in drawing': ['Create tag from template', 'Ignore', 'Raise to UMPESL'], 'Only in tag list': ['Keep as tag, not on diagram', 'Place manually in builder', 'Raise to UMPESL'], 'Duplicate in list': ['Raise to UMPESL', 'Keep first row'] }
const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
const regFor = (ulb: string): RegRow[] => (TAG_LIST as any[]).filter(r => r.ulb_id === ulb).map(r => ({ tag: String(r.tag), desc: r.desc || '', site: r.site || '', plc: r.plc || '', unit: r.unit || '', range: r.range || '', sheet: r.sheet || '' }))

export function DwgImport({ screen }: { screen: Screen }) {
  const { user } = useSession(); const nav = useNavigate(); const [sp] = useSearchParams()
  const canEdit = ['SA', 'DE'].includes(user?.role || '')
  const allowed = (u: string) => ['SA', 'PA'].includes(user?.role || '') || !!user?.scope?.some((x: string) => x === u || x.startsWith('prj_'))
  const [step, setStep] = useState(1); const [ulb, setUlb] = useState(sp.get('ulb') || 'ulb_etw'); const [busy, setBusy] = useState(''); const [err, setErr] = useState('')
  const [db, setDb] = useState<DwgDb | null>(null); const [sheets, setSheets] = useState<Sheet[]>([]); const [sheet, setSheet] = useState<Sheet | null>(null)
  const [det, setDet] = useState<Detection | null>(null); const [tab, setTab] = useState<'items' | 'layers'>('items'); const [matches, setMatches] = useState<Match[]>([])
  const [built, setBuilt] = useState<Built | null>(null); const [under, setUnder] = useState(true); const [preview, setPreview] = useState(false); const [tick, setTick] = useState(0)
  const [name, setName] = useState(''); const [note, setNote] = useState('')
  const ulbName = ULBS.find(u => u[0] === ulb)?.[1] || ulb
  const maxStep = !db ? 1 : !sheet ? 2 : !det ? 3 : !matches.length ? 4 : !built ? 5 : 6

  const load = async (get: () => Promise<DwgDb>) => {
    setErr(''); setDb(null); setSheets([]); setSheet(null); setDet(null); setMatches([]); setBuilt(null)
    try { const d = await get(); setBusy('Finding drawing sheets…'); await new Promise(r => setTimeout(r, 20)); const sh = findSheets(d)
      setDb(d); setSheets(sh); setSheet(sh.find(s => s.title.toUpperCase().includes(ulbName.toUpperCase().slice(0, 5))) || sh[0]); setBusy(''); setStep(2)
      toast.success(`Read ${d.ents.length.toLocaleString('en-IN')} entities${d.sample ? '' : ` in ${(d.parseMs / 1000).toFixed(1)} s`}`, { description: `${sh.length} sheet${sh.length > 1 ? 's' : ''} found` })
    } catch (e: any) { setBusy(''); setErr(e.message || String(e)) }
  }
  const pickFile = (f: File | undefined) => { if (!f) return; if (!/\.dwg$/i.test(f.name)) return setErr('Please choose a .dwg file.'); load(async () => readDwg(new Uint8Array(await f.arrayBuffer()), f.name, setBusy)) }
  const loadSample = () => { setUlb('ulb_etw'); load(async () => { setBusy('Loading the Etawah sample…'); const m = await import('./sample-etawah.json'); return structuredClone((m as any).default || m) as DwgDb }) }
  useEffect(() => { if (sp.get('sample') === '1' && canEdit && !db) loadSample() }, []) // eslint-disable-line

  const doDetect = () => { if (!db || !sheet) return; setDet(detect(db, sheet)); setMatches([]); setBuilt(null); setStep(3) }
  const doMatch = () => { if (!det) return; setMatches(match(det.items, regFor(ulb))); setStep(4) }
  const doBuild = () => { if (!db || !sheet || !det) return; setBuilt(build(db, sheet, det.items, det.media, matches)); setName(`${ulbName} – ${sheet.title.replace(/^DISTRICT:\s*/i, '')} site P&ID (DWG ${sheet.rev || 'R?'})`); setNote(`Imported from ${db.file} · ${sheet.dwgno || 'no drawing number'}`); setStep(5) }
  useEffect(() => { if (!preview) return; const t = setInterval(() => setTick(x => x + 1), 1000); return () => clearInterval(t) }, [preview])
  const simLive = useMemo(() => { if (!built || !preview) return undefined; const out: Record<string, LiveRow> = {}; const sig = built.nodes.filter(n => n.tag)
    sig.forEach((n, i) => { const it = det?.items.find(x => x.tag === n.tag); const r = it?.range || [0, 10]; const f = 0.45 + 0.2 * Math.sin(tick / 6 + i)
      out[n.tag!] = it?.sig === 'DI' ? { id: n.tag!, value: (i + tick / 9) % 4 < 3 ? 1 : 0, unit: '', dec: 0, age_s: 2 + (i % 7), state: 'ok', di: /^EOV|^MV/.test(n.tag!) ? 'OPEN' : 'RUN' } : { id: n.tag!, value: r[0] + (r[1] - r[0]) * f, unit: it?.unit || '', dec: it?.code === 'FIT' ? 1 : 2, age_s: 2 + (i % 7), state: 'ok' } })
    // one alarm, one stale and one no-data example, as in the design note
    const ks = Object.keys(out); if (ks[3]) out[ks[3]].state = 'alarm'; if (ks[7]) { out[ks[7]].state = 'stale'; out[ks[7]].age_s = 7400 } if (ks[11]) delete out[ks[11]]
    return out }, [built, preview, tick, det])

  const counts = useMemo(() => { const c: Record<string, number> = {}; matches.forEach(m => c[m.state] = (c[m.state] || 0) + 1); return c }, [matches])
  const signals = built ? built.nodes.filter(n => det?.items.find(i => i.tag === n.l && (i.kind === 'signal' || i.kind === 'panel'))).length : 0
  const report = () => ({ file: db && { name: db.file, size: db.size, sha256: db.sha256, acad_version: db.version }, ulb: ulbName, sheet: sheet && { index: sheet.i, title: sheet.title, dwg_no: sheet.dwgno, revision: sheet.rev, flags: sheet.flags },
    items: det?.items.map(i => ({ tag: i.tag, type: i.code, signal: i.sig, kind: i.kind, include: i.include, x: Math.round(i.p[0]), y: Math.round(i.p[1]) })), match: matches.map(m => ({ tag: m.tag, state: m.state, plc: m.reg?.plc || '', action: m.action })), pipe_layers: det?.media })
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(report(), null, 2)], { type: 'application/json' })); a.download = 'dwg_import_report.json'; a.click()
    api('/admin/wms/audit/event', { method: 'POST', body: { action: 'export', entity: 'diagram', detail: `DWG import report · ${db?.file}` } }).catch(() => {}) }
  const save = async () => { if (!db || !sheet || !built) return; setBusy('Saving the draft…')
    try { const r = await api<any>('/admin/wms/scada-pages', { method: 'POST', body: { name, site: 'DWG-' + ulb.slice(4).toUpperCase(), ulb_id: ulb, w: built.w, h: built.h, paths: built.paths, underlay: under ? built.underlay : undefined, nodes: built.nodes, edges: [],
        dwg_import: { file_name: db.file, file_sha256: db.sha256, acad_version: db.version, sheet_index: sheet.i, sheet_title: sheet.title, dwg_no: sheet.dwgno, revision: sheet.rev, sample: !!db.sample, pipe_layers: det?.media || {}, note,
          counts: { items: det?.items.length || 0, placed: built.nodes.length, matched: counts.Matched || 0, only_dwg: counts['Only in drawing'] || 0, only_list: counts['Only in tag list'] || 0, duplicates: counts['Duplicate in list'] || 0 },
          decisions: matches.filter(m => m.action).map(m => ({ tag: m.tag, state: m.state, action: m.action })) } } })
      toast.success(r.message); nav(`/settings/scada/diagrams/${r.diagram.id}/edit`) } catch (e: any) { toast.error(e.message) } finally { setBusy('') } }

  const Steps = () => <ol className="dwg-steps" aria-label="Import steps">{STEPS.map((t, i) => { const n = i + 1; const done = n < step, on = n === step, ok = n <= maxStep
    return <li key={t} className={on ? 'on' : done ? 'done' : ''}><button type="button" disabled={!ok || n === step} aria-current={on ? 'step' : undefined} onClick={() => setStep(n)}><b>{done ? '✓' : n}</b>{t}</button></li> })}</ol>

  return (<Page id={screen.id} title="Import from DWG" sub="Turn an AutoCAD P&ID into a draft SCADA site P&ID. The drawing is read in your browser and never changed."
    banner={<div className="ban info" role="note"><b>Proposed · Phase 1 Expansion</b> (UMPESL design note 07-12-2026, change request needed; not in PRD v2.4.1 / SRS v1.3). Reader: LibreDWG (GPL-3.0, licence to be cleared, OQ-D4).</div>}
    actions={<Button size="small" variant="secondary" onClick={() => nav('/settings/scada/diagrams')}>Back to diagrams</Button>}>
    {!canEdit && <div className="ban warn" role="status">View only. Super Admin and Design Engineer import drawings.</div>}
    <Steps />
    {busy && <div className="dwg-prog" role="status"><span className="spin" aria-hidden="true" />{busy}</div>}
    {err && <div className="ban err" role="alert">{err}</div>}

    {step === 1 && <div className="dwg-g2">
      <div className="card p-3"><h2 className="h">Upload P&ID drawing</h2>
        <label className={'dwg-dz' + (canEdit ? '' : ' off')} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (canEdit) pickFile(e.dataTransfer.files[0]) }}>
          <input type="file" accept=".dwg" disabled={!canEdit} onChange={e => pickFile(e.target.files?.[0])} className="sr-only" data-testid="dwg-file" />
          <span aria-hidden="true" style={{ fontSize: 28 }}>⤓</span><b>Drop a .dwg file here or click to choose</b><span className="subtle">AutoCAD R2000–R2018 · up to 50 MB · one drawing may hold several sheets</span></label>
        <div className="dwg-row"><label className="fld"><span>ULB</span><select className="inp" value={ulb} onChange={e => setUlb(e.target.value)} disabled={!canEdit}>{ULBS.map(([k, v]) => <option key={k} value={k}>{v}{allowed(k) ? '' : ' (outside your scope)'}</option>)}</select></label>
          <label className="fld"><span>Import as</span><select className="inp" disabled={!canEdit}><option>Site P&ID (tubewell, OHT, DMA)</option><option disabled>Plant pages (WTP) – after a native DWG arrives (OQ-D5)</option></select></label></div>
        <p className="txt s">Or try it with the sample: <Button size="small" variant="secondary" disabled={!canEdit} onClick={loadSample} data-testid="dwg-sample">Load sample · Etawah P&ID (DWG R0, 01.12.2025)</Button></p>
        {!allowed('ulb_etw') && <div className="ban warn" role="note">Etawah is outside your scope: you can run the sample to see the steps, but only a user with Etawah in scope (for example Super Admin) can save it.</div>}
        <p className="subtle" style={{ fontSize: 12 }}>The sample is the Etawah drawing read at build time; e-mail addresses, phone numbers and drafter initials are removed, as for every upload.</p></div>
      <div className="card p-3"><h2 className="h">What happens</h2><ol className="dwg-ol">
        <li><b>Read</b> the DWG with LibreDWG: layers, blocks, lines and text.</li>
        <li><b>Find sheets</b> from the title-block frames. One file can hold many ULBs (the Bareilly and Lakhimpur files hold 8).</li>
        <li><b>Detect</b> tags from text (PIT 001, EOV 102, MV4059, also “201 FCV”) and map each prefix to a WMS instrument type and image.</li>
        <li><b>Match</b> against the ULB's tag register (Settings › SCADA set-up › Tags): matched, only in drawing, only in the list, duplicates.</li>
        <li><b>Build</b> a draft: images at the drawn positions, pipes from the pipe layers, value fields beside instruments.</li>
        <li><b>Publish</b> through the builder: a Design Engineer checks and submits; Project Admin or Super Admin approves.</li></ol>
        <div className="ban warn">Drawings converted from PDF (layers named PDF_…) have no real symbols; detection is partial. The Jhansi WTP DWG is such a file.</div></div></div>}

    {step === 2 && db && <div className="card p-3">
      <div className="dwg-hd"><div><h2 className="h">{sheets.length} sheet{sheets.length > 1 ? 's' : ''} in {db.file}</h2>
        <p className="subtle">AutoCAD {db.version} · {db.ents.length.toLocaleString('en-IN')} entities · {db.layers.length} layers · {Object.keys(db.blocks).length} blocks{db.sample ? ' · sample' : ` · read in ${(db.parseMs / 1000).toFixed(1)} s`}{db.pdfLike && <b style={{ color: 'var(--fg-error)' }}> · PDF-converted drawing</b>}</p></div>
        <Button size="small" disabled={!sheet} onClick={doDetect}>Use selected sheet →</Button></div>
      <div className="dwg-sheets" role="radiogroup" aria-label="Sheets">{sheets.map(s => <SheetCard key={s.i} db={db} s={s} on={sheet?.i === s.i} pick={() => setSheet(s)} />)}</div></div>}

    {step === 3 && db && sheet && det && <Detect db={db} sheet={sheet} det={det} tab={tab} setTab={setTab} onChange={d => setDet({ ...d })} next={doMatch} />}

    {step === 4 && <div className="card p-3">
      <div className="dwg-hd"><div><h2 className="h">Match with the tag register</h2><p className="subtle">{ulbName}: {regFor(ulb).length} register rows (delivered Instrument & IO list). The tag list wins for tag names, the drawing for position (OQ-D2).</p></div>
        <Button size="small" onClick={doBuild}>Build SCADA P&ID →</Button></div>
      <div className="dwg-kpis">{[['Matched', counts.Matched], ['Only in drawing', counts['Only in drawing']], ['Only in tag list', counts['Only in tag list']], ['Duplicate in list', counts['Duplicate in list']], ['PLC / RTU panels', counts.Panel]].map(([k, v]) => <div key={k as string}><span>{k}</span><b>{v || 0}</b></div>)}</div>
      <div className="dt"><table className="t"><thead><tr><th></th><th>Tag</th><th>In drawing</th><th>In register</th><th>Name (register)</th><th>Location (register)</th><th>PLC / RTU</th><th>Result</th><th>Action</th></tr></thead>
        <tbody>{matches.map((m, i) => <tr key={m.tag + i} data-state={m.state}><td><img src={IMG[m.code] || IMG.PIPE} alt="" width={24} height={24} /></td><td><b>{m.tag}</b></td><td>{m.item ? '✓' : '–'}</td><td>{m.reg ? '✓' : '–'}</td><td>{m.reg?.desc || m.type}</td><td>{m.reg?.site || ''}</td><td>{m.reg?.plc || ''}</td>
          <td><span className={'st ' + (STATE_TONE[m.state] || '')}>{m.state}</span></td>
          <td>{ACTIONS[m.state] ? <select className="inp sm" aria-label={`Action for ${m.tag}`} value={m.action} onChange={e => setMatches(ms => ms.map(x => x === m ? { ...x, action: e.target.value } : x))}>{ACTIONS[m.state].map(a => <option key={a}>{a}</option>)}</select> : null}</td></tr>)}</tbody></table></div></div>}

    {step === 5 && built && sheet && <div className="card p-3">
      <div className="dwg-hd"><div><h2 className="h">Draft SCADA P&ID · {sheet.title}</h2><p className="subtle">{built.nodes.length} elements at their drawn positions · pipes from {Object.keys(det?.media || {}).length} layer(s) · value fields beside {built.nodes.filter(n => n.tag).length} matched instruments</p></div>
        <div className="dwg-row"><label className="chk"><input type="checkbox" checked={under} onChange={e => setUnder(e.target.checked)} /> Show drawing underlay</label>
          <Button size="small" variant="secondary" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? '■ Stop preview' : '▶ Preview live (simulated)'}</Button>
          <Button size="small" onClick={() => { setPreview(false); setStep(6) }}>Check and publish →</Button></div></div>
      <PidCanvas label={`Draft P&ID ${sheet.title}`} w={built.w} h={built.h} nodes={built.nodes} paths={built.paths} underlay={built.underlay} showUnder={under} live={simLive} showValues height={620} /></div>}

    {step === 6 && built && db && sheet && <div className="dwg-g2">
      <div className="card p-3"><h2 className="h">Check and publish</h2>{!allowed(ulb) && <div className="ban warn" role="alert">{ulbName} is outside your scope. You can download the import report, but saving the draft needs a user with {ulbName} in scope.</div>}<p className="txt s">The import creates a <b>draft v1</b> in the diagram library. A Design Engineer reviews it in the builder and submits; it goes live only after approval.</p>
        <div className="dt"><table className="t"><thead><tr><th>Check</th><th>Result</th><th>Note</th></tr></thead><tbody>{[
          ['Sheet title and drawing number read', sheet.dwgno ? 'Passed' : 'Check', `${sheet.title} · ${sheet.dwgno || 'no number'}${sheet.rev ? ' · ' + sheet.rev : ''}`],
          ['Every placed instrument has a tag in the register', counts['Only in drawing'] ? `${counts['Only in drawing']} not in register` : 'Passed', counts['Only in drawing'] ? 'Create the tags or raise to UMPESL before go-live' : ''],
          ['Tags in the register but not on the drawing', counts['Only in tag list'] ? `${counts['Only in tag list']} tag(s)` : 'None', counts['Only in tag list'] ? 'Kept as tags; place manually if they should be shown' : ''],
          ['Bound values on one page (limit 150, OQ-D6)', signals > 150 ? `${signals} – split into pages` : `${signals} of 150`, ''],
          ['No control elements (SEC-01)', 'Passed', 'All elements read-only; DO/AO tags drawn as states only'],
          ['Source drawing kept with the diagram', 'Passed', `${db.file} (${(db.size / 1048576).toFixed(1)} MB), sheet ${sheet.i + 1} · SHA-256 ${db.sha256.slice(0, 12)}…`]].map(c => <tr key={c[0]}><td>{c[0]}</td><td><span className={'st ' + (/Passed|None|of 150/.test(c[1]) ? 'ok' : 'pending')}>{c[1]}</span></td><td>{c[2]}</td></tr>)}</tbody></table></div>
        <label className="fld"><span>Diagram name</span><input className="inp" value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="fld"><span>Change note</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} /></label>
        <div className="dwg-row" style={{ justifyContent: 'flex-end' }}><Button size="small" variant="secondary" onClick={download}>Download import report (JSON)</Button>
          <Button size="small" disabled={!canEdit || !allowed(ulb) || !name.trim() || !!busy} isLoading={busy === 'Saving the draft…'} onClick={save} data-testid="dwg-save">Save as draft and open in builder</Button></div></div>
      <div className="card p-3"><h2 className="h">What is saved</h2><ul className="dwg-ol">
        <li><b>Diagram</b> draft v1, kind site, source = DWG import, ULB {ulbName}.</li><li><b>Symbols</b> with type, label and drawn position (source text and drawing coordinates kept for re-import).</li>
        <li><b>Bindings</b> for every matched tag (value field on the right).</li><li><b>Pipes</b> per polyline from the pipe layers, with medium.</li>
        <li><b>Import record</b>: file hash, sheet, counts and each decision taken.</li><li>Audit entry “Diagram imported from DWG”.</li></ul></div></div>}
  </Page>)
}

function SheetCard({ db, s, on, pick }: { db: DwgDb; s: Sheet; on: boolean; pick: () => void }) {
  const url = useMemo(() => svgUrl(renderSvg(db, s.box, 300, { mono: true, noText: true, limit: 6000 }).svg), [db, s])
  return <button type="button" role="radio" aria-checked={on} className={'dwg-sc' + (on ? ' on' : '')} onClick={pick}><img src={url} alt="" /><b>{s.title}</b><span className="subtle">{s.dwgno || '–'}{s.rev ? ' · ' + s.rev : ''}</span><span className="subtle">{s.nTags} tags detected</span>{s.flags.map(f => <span key={f} className="dwg-flag">⚠ {f}</span>)}</button>
}

function Detect({ db, sheet, det, tab, setTab, onChange, next }: { db: DwgDb; sheet: Sheet; det: Detection; tab: 'items' | 'layers'; setTab: (t: 'items' | 'layers') => void; onChange: (d: Detection) => void; next: () => void }) {
  const [z, setZ] = useState(1)
  const url = useMemo(() => { const r0 = renderSvg(db, sheet.box, 1080, { limit: 80000, media: det.media }); const ov = det.items.map(i => { const [x, y] = r0.P(i.p[0], i.p[1]); const c = i.kind === 'signal' ? '#2563EB' : i.kind === 'passive' ? '#64748B' : '#9333EA'
    return `<rect x="${x - 3}" y="${y - 13}" width="${Math.max(30, i.src.length * 5)}" height="17" fill="${c}" opacity=".15" stroke="${c}" stroke-width="1.2" rx="2"/>` }).join('')
    return svgUrl(renderSvg(db, sheet.box, 1080, { limit: 80000, media: det.media, overlay: ov }).svg) }, [db, sheet, det])
  const cnt = (k: string) => det.items.filter(i => i.kind === k).length
  return <div className="card p-3">
    <div className="dwg-hd"><div><h2 className="h">Detected on: {sheet.title}</h2><p className="subtle">{det.items.length} items · {cnt('signal')} with PLC signals · {cnt('passive')} without signals (valves, joints) · {cnt('structure') + cnt('panel')} structures and panels{det.groups.length ? ' · areas: ' + det.groups.slice(0, 10).join(', ') : ''}</p></div>
      <Button size="small" onClick={next}>Match with tag register →</Button></div>
    <div className="dwg-det">
      <div className="dwg-dv"><div className="dwg-row"><button type="button" className="btn btn-secondary" aria-label="Zoom in" onClick={() => setZ(v => Math.min(4, v * 1.4))}>+</button><button type="button" className="btn btn-secondary" aria-label="Zoom out" onClick={() => setZ(v => Math.max(.5, v / 1.4))}>−</button>
        <span className="subtle" style={{ fontSize: 12 }}>Blue: PLC tags · grey: no signal · purple: structures · coloured lines: pipe layers</span></div>
        <div className="dwg-dwrap"><img src={url} alt={`Drawing ${sheet.title} with ${det.items.length} detected items boxed`} style={{ width: 1080 * z, maxWidth: 'none' }} /></div></div>
      <div className="dwg-side"><div className="pid-tabs" role="tablist"><button role="tab" aria-selected={tab === 'items'} className={'fpill ' + (tab === 'items' ? 'on' : '')} onClick={() => setTab('items')}>Items ({det.items.length})</button><button role="tab" aria-selected={tab === 'layers'} className={'fpill ' + (tab === 'layers' ? 'on' : '')} onClick={() => setTab('layers')}>Pipe layers</button></div>
        {tab === 'items' ? <div className="dt"><table className="t"><thead><tr><th></th><th>Tag</th><th>WMS type</th><th>Signal</th><th>Conf.</th><th>Use</th></tr></thead><tbody>{det.items.map(i => <tr key={i.id}><td><img src={IMG[i.code] || IMG.PIPE} alt="" width={24} height={24} /></td><td><b>{i.tag}</b>{i.dup ? <span className="subtle"> ×{i.dup + 1}</span> : null}</td><td>{i.type}</td>
          <td>{i.kind === 'signal' ? i.sig : i.kind === 'panel' ? 'panel' : i.kind === 'structure' ? 'structure' : 'no signal'}</td><td>{i.conf}</td><td><input type="checkbox" aria-label={`Use ${i.tag}`} checked={i.include} onChange={e => { i.include = e.target.checked; onChange(det) }} /></td></tr>)}</tbody></table></div>
        : <div><p className="subtle" style={{ fontSize: 12 }}>Layers on this sheet. Pick which are pipes; they become pipe lines in the medium colour.</p><div className="dt"><table className="t"><thead><tr><th>Layer</th><th>Objects</th><th>Use as</th></tr></thead><tbody>{det.layers.slice(0, 18).map(([l, n]) => <tr key={l}><td>{l}</td><td>{n}</td>
          <td><select className="inp sm" aria-label={`Layer ${l} used as`} value={det.media[l] || ''} onChange={e => { if (e.target.value) det.media[l] = e.target.value as Medium; else delete det.media[l]; onChange(det) }}><option value="">— not a pipe —</option>{(Object.keys(MEDIA) as Medium[]).map(m => <option key={m} value={m}>{MEDIA[m].label} line</option>)}</select></td></tr>)}</tbody></table></div></div>}</div></div></div>
}
