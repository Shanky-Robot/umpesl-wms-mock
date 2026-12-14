// M2-065 Diagrams (Settings › SCADA set-up › Diagrams) and ADD-11 Site P&IDs (Main menu › 2 · Water sources and SCADA).
// The library lists every diagram with its version, binding and source (drawn in the builder or imported from DWG);
// the viewer shows a published diagram with live values, drawing underlay and an instrument card. Read-only (SEC-01).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Badge, Drawer, toast } from '@medusajs/ui'
import { Page } from '../../shr/kit'
import { api } from '../../../lib/api'
import type { Screen } from '../../../spec/registry'
import { PidCanvas, valueText, type CanvasNode, type LiveRow } from './PidCanvas'

interface Row { id: string; name: string; site: string; ulb: string; kind: string; version: number; published: number; pending: string | null; source: string; symbols: number; bound: number; unbound: number; updated_at: string; updated_by: string; dwg: null | { file: string; sheet: string; dwg_no: string; rev: string } }
const fmt = (s: string) => new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const status = (r: Row) => r.pending ? 'Waiting for approval' : r.published === 0 ? 'Draft' : r.version > r.published ? `Published v${r.published} · draft v${r.version}` : `Published v${r.published}`

export function Diagrams({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [rows, setRows] = useState<Row[] | null>(null); const [canImport, setCanImport] = useState(false); const [q, setQ] = useState('')
  useEffect(() => { api<any>('/admin/wms/scada-pages').then(r => { setRows(r.data); setCanImport(r.can_import) }).catch(e => toast.error(e.message)) }, [])
  const list = (rows || []).filter(r => !q || (r.name + r.ulb + (r.dwg?.file || '')).toLowerCase().includes(q.toLowerCase()))
  return (<Page id={screen.id} title="Diagrams" sub="Versioned site P&IDs and ULB layouts. A published diagram is read-only; edits make a new draft that goes through approval."
    actions={<><Button size="small" variant="secondary" disabled={!canImport} onClick={() => nav('/settings/scada/diagrams/import-dwg')}>Import from DWG</Button><Button size="small" disabled={!canImport} onClick={() => nav('/settings/scada/diagrams/D-TW3/edit')}>Open builder</Button></>}>
    <div className="dwg-row" style={{ marginBottom: 8 }}><input className="inp" style={{ maxWidth: 320 }} placeholder="Search diagram, ULB or DWG file" aria-label="Search diagrams" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="dt"><table className="t"><thead><tr><th>Diagram</th><th>ULB</th><th>Kind</th><th>Source</th><th>Version</th><th>Bound values</th><th>Status</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{rows === null ? <tr><td colSpan={9}><span className="skl" style={{ width: '40%' }} /></td></tr> : list.length === 0 ? <tr><td colSpan={9}>No diagrams match.</td></tr> : list.map(r => <tr key={r.id} data-id={r.id}>
        <td><b>{r.name}</b><div className="subtle" style={{ fontSize: 11 }}>{r.id}</div></td><td>{r.ulb}</td><td>{r.kind === 'ulb' ? 'ULB layout' : 'Site P&ID'}</td>
        <td>{r.source === 'dwg_import' ? <span title={`${r.dwg?.file} · ${r.dwg?.dwg_no}`}><Badge size="2xsmall" color="blue">Imported from DWG</Badge><div className="subtle" style={{ fontSize: 11 }}>{r.dwg?.dwg_no || r.dwg?.file}{r.dwg?.rev ? ' · ' + r.dwg.rev : ''}</div></span> : 'Builder'}</td>
        <td>v{r.version}</td><td>{r.kind === 'ulb' ? `${r.symbols} sites` : `${r.bound} / ${r.bound + r.unbound}`}</td><td><span className={'st ' + (r.pending ? 'pending' : r.published ? 'ok' : '')}>{status(r)}</span></td><td>{fmt(r.updated_at)} · {r.updated_by}</td>
        <td className="nowrap"><Button size="small" variant="transparent" onClick={() => nav(r.kind === 'ulb' ? '/settings/scada/diagrams/D-TW3/edit?mode=ULB+layout' : `/settings/scada/diagrams/${r.id}/edit`)}>{canImport ? 'Edit' : 'Open'}</Button>
          {r.published > 0 && r.kind !== 'ulb' && <Button size="small" variant="transparent" onClick={() => nav(`/scada/site-pids?d=${r.id}`)}>View live</Button>}</td></tr>)}</tbody></table></div>
  </Page>)
}

export function SitePids({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [sp, setSp] = useSearchParams(); const [rows, setRows] = useState<Row[]>([]); const [doc, setDoc] = useState<any>(null); const [live, setLive] = useState<Record<string, LiveRow>>({})
  const [under, setUnder] = useState(true); const [pick, setPick] = useState<CanvasNode | null>(null); const [err, setErr] = useState('')
  const id = sp.get('d') || rows[0]?.id
  useEffect(() => { api<any>('/admin/wms/scada-pages?published=1').then(r => setRows(r.data.filter((x: Row) => x.kind !== 'ulb' && x.published > 0))).catch(e => setErr(e.message)) }, [])
  useEffect(() => { if (!id) return; setDoc(null); setPick(null); api<any>(`/admin/wms/scada-pages/${id}`).then(r => setDoc(r.diagram)).catch(e => setErr(e.message)) }, [id])
  useEffect(() => { if (!id) return; let on = true; const load = () => api<any>(`/admin/wms/scada-pages/${id}/live`).then(r => on && setLive(Object.fromEntries(r.data.map((x: LiveRow) => [x.id, x])))).catch(() => {})
    load(); const t = setInterval(load, 3000); return () => { on = false; clearInterval(t) } }, [id])
  // the viewer shows the published version, not a newer draft
  const pub = useMemo(() => { if (!doc) return null; const v = doc.version > doc.published ? (doc.versions || []).find((x: any) => x.version === doc.published) : null; return { nodes: v?.nodes || doc.nodes, edges: v?.edges || doc.edges } }, [doc])
  const w = doc?.w || Math.max(1000, ...(pub?.nodes || []).map((n: any) => n.x + 160)), h = doc?.h || Math.max(560, ...(pub?.nodes || []).map((n: any) => n.y + 120))
  const r = pick?.tag ? live[pick.tag] : undefined; const vt = valueText(r)
  const counts = useMemo(() => { const c = { ok: 0, stale: 0, alarm: 0, nd: 0 }; (pub?.nodes || []).filter((n: any) => n.tag).forEach((n: any) => { const x = live[n.tag]; if (!x) c.nd++; else if (x.state === 'stale') c.stale++; else if (x.state === 'alarm') c.alarm++; else c.ok++ }); return c }, [pub, live])
  return (<Page id={screen.id} title="Site P&IDs" sub="Published site P&IDs with live values: drawn in the builder or imported from DWG. Read-only monitoring, no control buttons (SEC-01)."
    actions={<Button size="small" variant="secondary" onClick={() => nav('/scada')}>SCADA viewer</Button>}>
    {err && <div className="ban err" role="alert">{err}</div>}
    <div className="dwg-row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
      <label className="fld" style={{ minWidth: 320 }}><span>Diagram</span><select className="inp" value={id || ''} onChange={e => setSp({ d: e.target.value })} aria-label="Published diagram">{rows.map(x => <option key={x.id} value={x.id}>{x.ulb} · {x.name} (v{x.published})</option>)}</select></label>
      {doc?.underlay && <label className="chk"><input type="checkbox" checked={under} onChange={e => setUnder(e.target.checked)} /> Drawing underlay</label>}
      <span className="subtle" role="status" aria-live="polite" style={{ fontSize: 12 }}>{counts.ok} live · {counts.alarm} in alarm · {counts.stale} stale · {counts.nd} no data · refreshes every 3 s</span>
      {doc?.dwg_import && <span className="subtle" style={{ fontSize: 12 }}>Source: {doc.dwg_import.file_name} · {doc.dwg_import.dwg_no} {doc.dwg_import.revision}</span>}</div>
    {!rows.length && !err && <div className="ban info">No published site P&ID in your scope yet. Import one from DWG or draw one in the builder, then publish.</div>}
    {doc && pub && <PidCanvas label={`${doc.name}, published v${doc.published}`} w={w} h={h} nodes={pub.nodes} edges={pub.edges.map((e: any) => ({ ...e, m: e.medium }))} paths={doc.paths} underlay={doc.underlay} showUnder={under} live={live} onPick={setPick} picked={pick?.id} height={660} />}
    <Drawer open={!!pick} onOpenChange={o => !o && setPick(null)}><Drawer.Content><Drawer.Header><Drawer.Title>{pick?.l}</Drawer.Title></Drawer.Header>
      <Drawer.Body><dl className="kv">
        <dt>Tag</dt><dd>{pick?.tag || <span className="subtle">Not bound to a tag</span>}</dd>
        {pick?.tag && <><dt>Value</dt><dd><b>{vt.v}</b> {vt.u}</dd><dt>State</dt><dd>{r ? (r.state === 'ok' ? 'Good' : r.state === 'stale' ? 'Stale' : 'Alarm') : 'No data'} · {vt.age}</dd>
          {r?.label && <><dt>Description</dt><dd>{r.label}</dd></>}{r && r.lo !== undefined && !r.di && <><dt>Range</dt><dd>{r.lo} – {r.hi} {r.unit}</dd></>}</>}
        <dt>Symbol</dt><dd>{pick?.t}</dd></dl>
        <div className="ban info" style={{ marginTop: 10 }}>Read-only. Values are never edited (SEC-19) and there is no start, stop or setpoint (SEC-01).</div>
        {pick?.tag && doc?.ulb_id === 'ulb_jhs' && <Button size="small" variant="secondary" style={{ marginTop: 8 }} onClick={() => nav(`/scada/trends?tag=${encodeURIComponent(pick.tag!)}`)}>Open trend</Button>}</Drawer.Body></Drawer.Content></Drawer>
  </Page>)
}
