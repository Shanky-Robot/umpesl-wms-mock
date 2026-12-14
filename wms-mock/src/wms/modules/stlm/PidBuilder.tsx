// M2-076…083, M2-085 P&ID builder on @xyflow/react (MIT): palette drag-and-drop, snap 16 px, connect pipes,
// bind tags, live preview on mock telemetry, undo, save draft, check and publish. Read-only for SCADA — no control (SEC-01).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ReactFlow, ReactFlowProvider, Background, MiniMap, Handle, Position, useReactFlow, ConnectionMode, ViewportPortal,
  type Node, type Edge, type Connection, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Button, Drawer, Prompt, Badge, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { M2DATA, type Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'
import { useLive, LiveValue, type Reading } from './live'
import { KitIcon } from '../../shell/icons'
import { MEDIA, type Medium } from '../v13/dwg/dwg'
import TAG_LIST from '@mock/data/tag-list.json'

const IMG: Record<string, string> = M2DATA.IMG
const PAL = ['PIT', 'FIT', 'HLT', 'RLT', 'NTU', 'RCA', 'PHA', 'TDS', 'PS', 'PG', 'SBP', 'VTP', 'CFP', 'EOV', 'FCV', 'NRV', 'ARV', 'TCV', 'CDS', 'PLC', 'MFM', 'VFD', 'OHT', 'CWR', 'TW', 'RSF', 'CLF', 'PIPE']
const UNBINDABLE = new Set(['NRV', 'OHT', 'TW', 'PIPE', 'PLC', 'site'])
const MODES = ['Site P&ID', 'Plant pages', 'ULB layout'] as const
const SITE_STATE: Record<string, string> = { np: 'No P&ID yet – site card', al: 'P1 alarm', st: 'Stale value', off: 'PLC not sending', '': 'Published v3 · live' }
type D = { l: string; t: string; tag?: string; s?: string; site?: string; z?: number; src?: string; src_x?: number; src_y?: number; live?: Reading; showLive: boolean; conn: boolean; unbound: boolean }

function Sym({ data, selected }: NodeProps<Node<D>>) {
  const h = <>{(['Left', 'Right', 'Top', 'Bottom'] as const).map(p => <Handle key={p} id={p} type="source" position={Position[p]} className={data.conn ? 'pid-h on' : 'pid-h'} isConnectableStart isConnectableEnd />)}</>
  if (data.t === 'site') return <div className={'pid-site ' + (data.s || '') + (selected ? ' sel' : '')}>{h}<b>{data.l}</b><small>{SITE_STATE[data.s || '']}</small></div>
  return <div className={'pid-sym' + (selected ? ' sel' : '') + (data.unbound ? ' unb' : '')} title={data.unbound ? 'Not bound to a tag' : data.tag}>
    {h}<img src={IMG[data.t] || IMG.PIPE} alt="" draggable={false} style={data.z ? { width: data.z, height: data.z } : undefined} /><span className="nl" style={data.z && data.z < 40 ? { fontSize: 9 } : undefined}>{data.l}{data.unbound && <span className="sr-only"> (unbound)</span>}</span>
    {data.showLive && data.tag && <span className="pid-lv"><LiveValue id={data.tag} r={data.live} /></span>}</div>
}
const nodeTypes = { sym: Sym }

export function PidBuilder(props: { screen: Screen }) { return <ReactFlowProvider><Builder {...props} /></ReactFlowProvider> }
function Builder({ screen }: { screen: Screen }) {
  const loc = useLocation(); const nav = useNavigate(); const [sp, setSp] = useSearchParams(); const { user } = useSession(); const rf = useReactFlow()
  const mode = (sp.get('mode') || 'Site P&ID') as typeof MODES[number]
  const pathId = loc.pathname.match(/diagrams\/([^/]+)\/edit/)?.[1] || 'D-TW3'; const id = mode === 'ULB layout' ? 'D-JHS' : pathId
  const [doc, setDoc] = useState<any>(null); const [canEdit, setCanEdit] = useState(false); const [pub, setPub] = useState({ can: false, direct: false })
  const [nodes, setNodes] = useState<Node<D>[]>([]); const [edges, setEdges] = useState<Edge[]>([])
  const [selId, setSel] = useState<string | null>(null); const [selEdge, setSelEdge] = useState<string | null>(null)
  const [conn, setConn] = useState(sp.has('conn')); const [first, setFirst] = useState<string | null>(null); const [showLive, setShowLive] = useState(true)
  const [tab, setTab] = useState(sp.get('tab.bt') || 'Binding'); const [ov, setOv] = useState<string | null>(sp.get('ov')); const [custom, setCustom] = useState<string[]>(sp.get('llg') ? ['LLG'] : [])
  const [tags, setTags] = useState<any[]>([]); const [medium, setMedium] = useState<Medium>('clear'); const [under, setUnder] = useState(true); const [q, setQ] = useState(''); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false)
  const undo = useRef<{ n: Node<D>[]; e: Edge[] }[]>([]); const redo = useRef<{ n: Node<D>[]; e: Edge[] }[]>([]); const wrap = useRef<HTMLDivElement>(null)
  const site = doc?.site === 'JHS' ? null : doc?.site || null
  const imported = doc?.source === 'dwg_import'
  // dense imported drawings start with the live preview off (value boxes would cover the symbols); one click turns it on
  useEffect(() => { if (imported) setShowLive(false) }, [imported, id])
  const { data: live0 } = useLive(imported ? null : site, showLive && mode === 'Site P&ID')
  const [live1, setLive1] = useState<Record<string, Reading>>({})
  useEffect(() => { if (!imported || !showLive) return; let on = true; const load = () => api<any>(`/admin/wms/scada-pages/${id}/live`).then(r => on && setLive1(Object.fromEntries(r.data.map((x: Reading) => [x.id, x])))).catch(() => {})
    load(); const t = setInterval(load, 3000); return () => { on = false; clearInterval(t) } }, [imported, showLive, id])
  const live = imported ? live1 : live0
  const ghost = sp.has('ghost')
  useEffect(() => { document.body.classList.add('pid-open'); return () => document.body.classList.remove('pid-open') }, [])

  const toFlow = useCallback((d: any) => {
    setNodes(d.nodes.map((n: any) => ({ id: n.id, type: 'sym', position: { x: n.x, y: n.y }, data: { l: n.l, t: n.t, tag: n.tag, s: n.s, site: n.site, z: n.z, src: n.src, src_x: n.src_x, src_y: n.src_y } as D })))
    setEdges(d.edges.map((e: any) => ({ ...e, type: 'smoothstep', data: { dn: e.dn, material: e.material, label: e.label } })))
  }, [])
  useEffect(() => {
    api<any>(`/admin/wms/scada-pages/${id}`).then(r => {
      const d = r.diagram; setDoc(d); setCanEdit(r.can_edit); setPub({ can: !!r.can_publish, direct: !!r.publish_direct }); toFlow(d)
      if (sp.get('llg')) setNodes(ns => [...ns, { id: 'n11', type: 'sym', position: { x: 600, y: 300 }, data: { l: 'LLG 01', t: 'LLG' } as D }])
      setSel(mode === 'Site P&ID' && d.id === 'D-TW3' ? (sp.get('llg') ? 'n11' : 'n4') : null)
      // imported diagrams bind to the tag register of their ULB; the TW-3 demo site binds to its simulator tags
      if (mode === 'Site P&ID' && d.source === 'dwg_import') setTags((TAG_LIST as any[]).filter(r => r.ulb_id === d.ulb_id && /^[A-Z]/.test(String(r.tag))).map(r => ({ id: String(r.tag).replace(/\s+/g, ' ').toUpperCase(), label: r.desc || r.site })).filter((t, i, a) => a.findIndex(x => x.id === t.id) === i))
      else if (mode === 'Site P&ID') api<any>(`/admin/wms/tags?site_id=${d.site}`).then(r => setTags(r.data))
    }).catch(e => toast.error(e.message))
  }, [id])
  useEffect(() => { setOv(sp.get('ov')); setConn(sp.has('conn')); if (sp.get('tab.bt')) setTab(sp.get('tab.bt')!) }, [sp])

  const snap = () => { redo.current = []; undo.current.push({ n: structuredClone(nodes), e: structuredClone(edges) }); if (undo.current.length > 50) undo.current.shift(); setDirty(true) }
  // @xyflow/react 13: change sets apply themselves (changes.applyTo). Undo snapshots are taken at drag start.
  const onNodesChange = useCallback((c: any) => setNodes(ns => c.applyTo(ns)), [])
  const onEdgesChange = useCallback((c: any) => setEdges(es => c.applyTo(es)), [])
  const addEdge = (a: string, b: string) => { if (a === b || edges.some(e => (e.source === a && e.target === b) || (e.source === b && e.target === a))) return; snap(); const eid = 'e' + Date.now(); setEdges(es => [...es, { id: eid, source: a, target: b, type: 'smoothstep', data: { dn: 'DN 200', material: 'DI (ductile iron)', medium } }]); setSelEdge(eid) }
  const onConnect = (c: Connection) => c.source && c.target && addEdge(c.source, c.target)
  const onNodeClick = (_: any, n: Node) => { setSelEdge(null); if (conn) { if (!first) { setFirst(n.id); toast.info('Now click the target symbol') } else { addEdge(first, n.id); setFirst(null) } } setSel(n.id) }
  const del = () => { if (!selId) return; snap(); setNodes(ns => ns.filter(n => n.id !== selId)); setEdges(es => es.filter(e => e.source !== selId && e.target !== selId)); setSel(null) }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (/INPUT|SELECT|TEXTAREA/.test((document.activeElement as HTMLElement)?.tagName)) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selId && canEdit) { e.preventDefault(); del() }
      if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey) && e.shiftKey || (e.key === 'y' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); doRedo() }
      else if (e.key === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); doUndo() }
      if (e.key === 'Escape') { if (ov) closeOv(); else if (conn) setConn(false) } }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  const doUndo = () => { const s = undo.current.pop(); if (!s) return toast.info('Nothing to undo'); redo.current.push({ n: structuredClone(nodes), e: structuredClone(edges) }); setNodes(s.n); setEdges(s.e) }
  const doRedo = () => { const s = redo.current.pop(); if (!s) return toast.info('Nothing to redo'); undo.current.push({ n: structuredClone(nodes), e: structuredClone(edges) }); setNodes(s.n); setEdges(s.e); setDirty(true) }
  const restore = async (version: number) => { setBusy(true); try { const r = await api<any>(`/admin/wms/scada-pages/${id}/restore`, { method: 'POST', body: { version } }); setDoc(r.diagram); toFlow(r.diagram); setDirty(false); closeOv(); toast.success(r.message) } catch (e: any) { toast.error(e.message) } finally { setBusy(false) } }
  const onDrop = (e: React.DragEvent) => { e.preventDefault(); const t = e.dataTransfer.getData('application/x-pid'); if (!t || !canEdit) return
    const p = rf.screenToFlowPosition({ x: e.clientX - 32, y: e.clientY - 32 }); snap(); const nid = 'n' + Date.now().toString(36)
    setNodes(ns => [...ns, { id: nid, type: 'sym', position: { x: Math.round(p.x / 16) * 16, y: Math.round(p.y / 16) * 16 }, data: { l: `${t} ${300 + ns.length}`, t } as D }]); setSel(nid); setTab('Binding') }
  const patch = (nid: string, d: Partial<D>) => { snap(); setNodes(ns => ns.map(n => n.id === nid ? { ...n, data: { ...n.data, ...d } } : n)) }
  const patchEdge = (eid: string, d: any) => { snap(); setEdges(es => es.map(e => e.id === eid ? { ...e, data: { ...e.data, ...d } } : e)) }
  const body = () => ({ nodes: nodes.map(n => ({ id: n.id, t: n.data.t, x: Math.round(n.position.x), y: Math.round(n.position.y), l: n.data.l, tag: n.data.tag, s: n.data.s, site: n.data.site, z: n.data.z, src: n.data.src, src_x: n.data.src_x, src_y: n.data.src_y })), edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target, ...(e.data as any) })) })
  const save = async () => { setBusy(true); try { const r = await api<any>(`/admin/wms/scada-pages/${id}`, { method: 'PUT', body: body() }); setDoc(r.diagram); setDirty(false); toast.success(`Draft v${r.diagram.version} saved`, { description: 'Written to the audit trail.' }) } catch (e: any) { toast.error(e.message, { description: 'Request ID ' + e.requestId }) } finally { setBusy(false) } }
  const publish = async (force = false) => { setBusy(true); try { if (dirty) await api(`/admin/wms/scada-pages/${id}`, { method: 'PUT', body: body() }); const r = await api<any>(`/admin/wms/scada-pages/${id}/publish`, { method: 'POST', body: { force } }); if (r.diagram) setDoc(r.diagram); else setDoc((d: any) => ({ ...d, pending: r.approval_request?.id })); setDirty(false); closeOv(); toast.success(r.diagram ? r.message : `Sent for approval (${r.approval_request?.id})`, { description: r.diagram ? undefined : 'Project Admin or Super Admin publishes it from Approvals (maker-checker).' }) } catch (e: any) { toast.error(e.message, { description: 'Request ID ' + e.requestId }) } finally { setBusy(false) } }
  const closeOv = () => { setOv(null); if (sp.get('ov')) { const n = new URLSearchParams(sp); n.delete('ov'); n.delete('ovp'); setSp(n, { replace: true }) } }

  const unbound = nodes.filter(n => !n.data.tag && !UNBINDABLE.has(n.data.t))
  const view = useMemo(() => nodes.map(n => ({ ...n, selected: n.id === selId, data: { ...n.data, live: n.data.tag ? live[n.data.tag] : undefined, showLive: showLive && mode === 'Site P&ID', conn, unbound: canEdit && mode === 'Site P&ID' && !n.data.tag && !UNBINDABLE.has(n.data.t) } })), [nodes, selId, live, showLive, conn, canEdit, mode])
  const pos = useMemo(() => Object.fromEntries(nodes.map(n => [n.id, n.position])), [nodes])
  /** Orthogonal pipes leave from the side facing the other symbol (like the M2 prototype's H-V-H routing). */
  const sides = (a: string, b: string) => { const A = pos[a], B = pos[b]; if (!A || !B) return {}; const dx = B.x - A.x, dy = B.y - A.y
    return Math.abs(dx) >= Math.abs(dy) * 0.6 ? (dx >= 0 ? { sourceHandle: 'Right', targetHandle: 'Left' } : { sourceHandle: 'Left', targetHandle: 'Right' }) : (dy >= 0 ? { sourceHandle: 'Bottom', targetHandle: 'Top' } : { sourceHandle: 'Top', targetHandle: 'Bottom' }) }
  const eview = useMemo(() => edges.map(e => ({ ...e, ...sides(e.source, e.target), selected: e.id === selEdge, style: mode === 'ULB layout' ? { stroke: 'var(--fg-interactive)', strokeWidth: 2 } : { stroke: MEDIA[((e.data as any)?.medium as Medium) || 'clear'].c[1], strokeWidth: e.id === selEdge ? 5 : 4, filter: `drop-shadow(0 0 1px ${MEDIA[((e.data as any)?.medium as Medium) || 'clear'].c[0]})` } })), [edges, selEdge, mode, pos])
  const sel = nodes.find(n => n.id === selId); const edge = edges.find(e => e.id === selEdge)
  const setMode = (m: string) => { const n = new URLSearchParams(); n.set('mode', m); nav(`/settings/scada/diagrams/${m === 'ULB layout' ? 'D-TW3' : pathId}/edit?${n}`) }
  const title = mode === 'ULB layout' ? 'Jhansi ULB layout' : doc?.name || 'Site P&ID'
  const draftLbl = doc ? (doc.version > doc.published ? `Draft v${doc.version}` : `Published v${doc.published}`) : ''
  const nodeName = (nid: string) => nodes.find(n => n.id === nid)?.data.l || nid

  return (<div className="pid-fm" role="dialog" aria-modal="true" aria-label={title} data-screen-id={screen.id}>
    <div className="pid-hd">
      <button className="pid-x" aria-label="Close builder" onClick={() => nav('/settings/scada/diagrams')}><KitIcon name="XMark" /></button>
      <b>{title}</b><Badge size="2xsmall" color={doc && doc.version > doc.published ? 'grey' : 'green'}>{draftLbl}{dirty ? ' · unsaved' : ''}</Badge>
      <div className="pid-tabs" role="tablist">{MODES.map(m => <button key={m} role="tab" aria-selected={mode === m} className={'fpill ' + (mode === m ? 'on' : '')} onClick={() => setMode(m)}>{m}</button>)}</div>
      <span style={{ flex: 1 }} />
      <button className="pid-ib" aria-label="Undo" title="Undo (Ctrl+Z)" onClick={doUndo}><KitIcon name="ArrowUturnLeft" /></button>
      <button className="pid-ib" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" onClick={doRedo}><span style={{ display: "inline-flex", transform: "scaleX(-1)" }}><KitIcon name="ArrowUturnLeft" /></span></button>
      <button className="pid-ib" aria-label="Zoom out" onClick={() => rf.zoomOut()}><KitIcon name="ArrowsReduceDiagonal" /></button>
      <button className="pid-ib" aria-label="Zoom in" onClick={() => rf.zoomIn()}><KitIcon name="ArrowsPointingOut" /></button>
      <button className="pid-ib" aria-label="Fit to screen" onClick={() => rf.fitView({ padding: 0.1 })}><KitIcon name="Focus" /></button>
      {mode === 'Site P&ID' && <>
        <Button size="small" variant="secondary" aria-pressed={conn} className={conn ? 'pid-on' : ''} disabled={!canEdit} onClick={() => { setConn(!conn); setFirst(null) }}><KitIcon name="CodeBranch" />Connect</Button>
        <Button size="small" variant="secondary" aria-pressed={showLive} className={showLive ? 'pid-on' : ''} onClick={() => setShowLive(!showLive)}><KitIcon name="Eye" />Preview live</Button></>}
      {mode === 'Site P&ID' && <label className="pid-med" title="Medium of new pipes"><i style={{ background: MEDIA[medium].c[1], borderColor: MEDIA[medium].c[0] }} /><select className="inp sm" value={medium} disabled={!canEdit} onChange={e => setMedium(e.target.value as Medium)} aria-label="Medium of new pipes">{(Object.keys(MEDIA) as Medium[]).map(m => <option key={m} value={m}>{MEDIA[m].label}</option>)}</select></label>}
      {doc?.underlay && <Button size="small" variant="secondary" aria-pressed={under} className={under ? 'pid-on' : ''} onClick={() => setUnder(!under)}>Drawing underlay</Button>}
      <Button size="small" variant="secondary" onClick={() => setOv('versions')}>Versions</Button>
      <Button size="small" variant="secondary" onClick={() => setOv('json')}>Diagram JSON</Button>
      <Button size="small" variant="secondary" disabled={!canEdit} onClick={() => nav('/settings/scada/diagrams/import-dwg')}>Import from DWG</Button>
      <Button size="small" variant="secondary" disabled={!canEdit} isLoading={busy && !ov} onClick={save}>Save draft</Button>
      <Button size="small" disabled={!pub.can || !!doc?.pending} onClick={() => setOv('publish')}><KitIcon name="RocketLaunch" />{pub.direct || !pub.can ? 'Check and publish' : 'Check and submit'}</Button>
    </div>
    {!canEdit && doc && <div className="ban info" role="status" style={{ margin: 8 }}>{pub.can ? 'Project Admin publishes layouts but does not edit them (OP-17, OP-71). Super Admin and Design Engineer edit.' : 'View only. Super Admin and Design Engineer edit layouts.'}</div>}
    {doc?.pending && <div className="ban warn" role="status" style={{ margin: 8 }}>Draft v{doc.version} is waiting for approval ({doc.pending}). Project Admin or Super Admin publishes it from Approvals.</div>}
    <Drawer open={ov === 'versions'} onOpenChange={o => !o && closeOv()}><Drawer.Content><Drawer.Header><Drawer.Title>Versions · {title}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="hist-body"><ol className="hist">{[...(doc?.versions || [])].reverse().map((v: any) => <li key={v.version} className={v.version === doc.published ? 'cur' : ''}>
        <div className="hist-h"><b>v{v.version}{v.version === doc.published ? ' · published' : ''}</b><span>{new Date(v.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })} IST</span></div>
        <div className="hist-m">Maker {v.by}{v.checker ? ` · checker ${v.checker}` : ''} · {v.nodes.length} symbols, {v.edges.length} pipes</div>
        {canEdit && v.version !== doc.published && <Button size="small" variant="secondary" style={{ marginTop: 4 }} onClick={() => restore(v.version)}>Restore as draft</Button>}</li>)}</ol>
        {doc && doc.version > doc.published && <p className="subtle" style={{ fontSize: 12 }}>Draft v{doc.version} (not published) by {doc.updated_by}.</p>}</Drawer.Body></Drawer.Content></Drawer>
    <Drawer open={ov === 'json'} onOpenChange={o => !o && closeOv()}><Drawer.Content><Drawer.Header><Drawer.Title>Diagram JSON · {title}</Drawer.Title></Drawer.Header>
      <Drawer.Body><p className="subtle" style={{ fontSize: 12 }}>Proposed shape (pid_diagram · pid_symbol · pid_binding · pid_connector), read-only.</p>
        <pre className="pid-json">{ov === 'json' ? JSON.stringify({ pid_diagram: { id: doc?.id, name: doc?.name, ulb_id: doc?.ulb_id || 'ulb_jhs', site: doc?.site, version: doc?.version, published: doc?.published, source: doc?.source || 'manual', dwg_import_id: doc?.dwg_import?.import_id },
          pid_symbol: body().nodes.map(n => ({ id: n.id, type: n.t, x: n.x, y: n.y, label: n.l, size: n.z || 64 })), pid_binding: body().nodes.filter(n => n.tag).map(n => ({ symbol_id: n.id, tag_id: n.tag })),
          pid_connector: body().edges.map((e: any) => ({ id: e.id, from: e.source, to: e.target, medium: e.medium || 'clear', dn: e.dn, material: e.material })), pipe_lines_from_dwg: doc?.paths?.length || 0 }, null, 2) : ''}</pre></Drawer.Body></Drawer.Content></Drawer>
    <div className="pid-body" style={{ gridTemplateColumns: mode === 'Site P&ID' ? '210px 1fr 290px' : '1fr 290px' }}>
      {mode === 'Site P&ID' && <aside className="pid-pal" aria-label="Instrument palette">
        <input className="inp" placeholder="Search" aria-label="Search symbols" value={q} onChange={e => setQ(e.target.value)} />
        <div className="subtle" style={{ fontSize: 11, margin: '8px 0 6px' }}>Drag onto the canvas</div>
        <div className="pal">{PAL.filter(c => c.toLowerCase().includes(q.toLowerCase())).map(c => <div key={c} draggable={canEdit} tabIndex={0} role="button" aria-label={`Add ${c}`} onDragStart={e => e.dataTransfer.setData('application/x-pid', c)}
          onKeyDown={e => { if (e.key === 'Enter' && canEdit) { snap(); const nid = 'n' + Date.now().toString(36); setNodes(ns => [...ns, { id: nid, type: 'sym', position: { x: 608, y: 208 }, data: { l: `${c} ${300 + ns.length}`, t: c } as D }]); setSel(nid) } }}>
          <img src={IMG[c]} alt="" style={{ width: 36, height: 36 }} /><span>{c}</span></div>)}</div>
        {custom.length > 0 && <><div className="subtle" style={{ fontSize: 11, margin: '10px 0 6px' }}>Custom</div><div className="pal">{custom.map(c => <div key={c} draggable onDragStart={e => e.dataTransfer.setData('application/x-pid', c)}><img src={IMG[c]} alt="" style={{ width: 36, height: 36 }} /><span>{c}</span></div>)}</div></>}
        <div style={{ marginTop: 10 }}><Button size="small" variant="secondary" disabled={user?.role !== 'SA'} onClick={() => setOv('customel')}>Custom element</Button>{user?.role !== 'SA' && <div className="txt s" style={{ marginTop: 4 }} data-testid="ask-sa-type">Ask a Super Admin to add a type (CA-16, hand-off OQ2-15).</div>}</div>
      </aside>}
      <div className="pid-cv" ref={wrap} onDragOver={e => e.preventDefault()} onDrop={onDrop}>
        <div className="pid-canvas" data-c="PidCanvas (@xyflow/react)">
          <ReactFlow nodes={view} edges={eview} nodeTypes={nodeTypes} onNodesChange={canEdit ? onNodesChange : undefined} onEdgesChange={canEdit ? onEdgesChange : undefined} onConnect={canEdit ? onConnect : undefined}
            onNodeDragStart={() => snap()} onNodeClick={onNodeClick} onEdgeClick={(_, e) => { setSelEdge(e.id); setSel(null) }} onPaneClick={() => { setSel(null); setSelEdge(null) }}
            connectionMode={ConnectionMode.Loose} nodesDraggable={canEdit && !conn} nodesConnectable={canEdit} snapToGrid snapGrid={[16, 16]} fitView fitViewOptions={{ padding: 0.12 }} minZoom={0.3} maxZoom={2.5}
            deleteKeyCode={null} proOptions={{ hideAttribution: false }} aria-label="P&ID canvas">
            <Background gap={16} size={1} />
            {(doc?.paths?.length || (doc?.underlay && under)) ? <ViewportPortal><div className="pid-under" style={{ width: doc.w, height: doc.h }} aria-hidden="true">
              {doc.underlay && under && <img src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(doc.underlay)} alt="" width={doc.w} height={doc.h} draggable={false} />}
              <svg width={doc.w} height={doc.h}>{(doc.paths || []).map((p: any, i: number) => { const c = MEDIA[p.m as Medium]?.c || MEDIA.clear.c; return <g key={i}><path d={p.d} fill="none" stroke={c[0]} strokeWidth={6} /><path d={p.d} fill="none" stroke={c[1]} strokeWidth={3.4} /></g> })}</svg></div></ViewportPortal> : null}
            <MiniMap pannable zoomable ariaLabel="Mini map" style={{ width: 140, height: 90 }} />
          </ReactFlow>
          {ghost && <div className="pid-ghost" aria-hidden><img src={IMG.PIT} alt="" /><span className="bdg b-blue">Snap to pipe · x 608 y 208</span></div>}
          {conn && <div className="pid-hint" role="status">Connect mode: {first ? `from ${nodeName(first)} – now click the target` : 'click the source, then the target (or drag from a dot)'}</div>}
        </div>
        <div className="subtle" style={{ fontSize: 11.5, marginTop: 6 }}>{unbound.length} unbound symbols · {nodes.filter(n => n.data.tag).length} bound values · Delete removes the selected symbol · grid snap 16 px · drag the background to pan, scroll to zoom</div>
      </div>
      <aside className="pid-props" aria-label="Properties">
        {edge || (conn && mode === 'Site P&ID') ? <>
          <b style={{ fontWeight: 500 }}>{edge ? `Pipe ${edges.indexOf(edge) + 1}` : `Pipe ${edges.length + 1}`}</b>
          {!edge ? <div className="subtle" style={{ fontSize: 12, margin: '4px 0 10px' }}>{first ? 'Now click the target symbol.' : 'Click a source symbol, then a target.'}</div> : <div className="frm1">
            <Fld label="From → to"><input className="inp" readOnly value={`${nodeName(edge.source)} → ${nodeName(edge.target)}`} /></Fld>
            <Fld label="Medium" hint="Colour of the pipe"><select className="inp" disabled={!canEdit} value={(edge.data as any)?.medium || 'clear'} onChange={e => patchEdge(edge.id, { medium: e.target.value })}>{(Object.keys(MEDIA) as Medium[]).map(m => <option key={m} value={m}>{MEDIA[m].label}</option>)}</select></Fld>
            <Fld label="Diameter" hint="pid_symbol.props.dn"><select className="inp" disabled={!canEdit} value={(edge.data as any)?.dn || 'DN 200'} onChange={e => patchEdge(edge.id, { dn: e.target.value })}>{['DN 100', 'DN 150', 'DN 200', 'DN 250', 'DN 300'].map(x => <option key={x}>{x}</option>)}</select></Fld>
            <Fld label="Material"><select className="inp" disabled={!canEdit} value={(edge.data as any)?.material || 'DI (ductile iron)'} onChange={e => patchEdge(edge.id, { material: e.target.value })}>{['DI (ductile iron)', 'HDPE', 'MS (mild steel)', 'CI (cast iron)', 'PVC'].map(x => <option key={x}>{x}</option>)}</select></Fld>
            <Fld label="Flow direction"><select className="inp" disabled={!canEdit}><option>Source → target (arrow)</option><option>Both ways</option></select></Fld>
            <Fld label="Label"><input className="inp" disabled={!canEdit} value={(edge.data as any)?.label || ''} placeholder="Rising main 200 mm" onChange={e => patchEdge(edge.id, { label: e.target.value })} /></Fld>
            {canEdit && <div><Button size="small" variant="secondary" onClick={() => { snap(); setEdges(es => es.filter(x => x.id !== edge.id)); setSelEdge(null) }}>Delete pipe</Button></div>}</div>}
        </> : sel && mode === 'Site P&ID' ? <>
          <b style={{ fontWeight: 500 }}>{sel.data.l}</b>
          <div style={{ display: 'flex', gap: 6, margin: '10px 0' }}>{['Attributes', 'Binding'].map(t => <button key={t} className={'fpill ' + (tab === t ? 'on' : '')} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
          {tab === 'Attributes' ? <div className="frm1">
            <Fld label="Label"><input className="inp" disabled={!canEdit} value={sel.data.l} onChange={e => patch(sel.id, { l: e.target.value })} /></Fld>
            <Fld label="Type" hint="From the instrument-type library"><input className="inp" readOnly value={sel.data.t} /></Fld>
            <Fld label="Size"><select className="inp" disabled={!canEdit} value={String(sel.data.z || 64)} onChange={e => patch(sel.id, { z: Number(e.target.value) === 64 ? undefined : Number(e.target.value) })}>{[28, 36, 48, 56, 64, 96].map(z => <option key={z} value={z}>{z} px</option>)}</select></Fld>
            {sel.data.src && <Fld label="From the drawing" hint="Source text and DWG position, kept for re-import"><input className="inp" readOnly value={`${sel.data.src} · x ${sel.data.src_x} y ${sel.data.src_y}`} /></Fld>}
            <Fld label="Show value field"><select className="inp" disabled={!canEdit}><option>Right of symbol</option><option>Below symbol</option><option>Hidden</option></select></Fld>
          </div> : <div className="frm1">
            {UNBINDABLE.has(sel.data.t) ? <div className="subtle" style={{ fontSize: 12 }}>{sel.data.t} symbols carry no live value.</div> : <>
              <Fld label={doc?.source === 'dwg_import' ? 'Tag (ULB register)' : 'Tag (this site only)'} hint={doc?.source === 'dwg_import' ? 'Settings › SCADA set-up › Tags · pid_binding.tag_id' : `GET /admin/wms/tags?site_id=${doc?.site || 'TW3'} · pid_binding.tag_id`}><select className="inp" disabled={!canEdit} value={sel.data.tag || ''} onChange={e => patch(sel.id, { tag: e.target.value || undefined })}>
                <option value="">— not bound —</option>{tags.map(t => <option key={t.id} value={t.id}>{t.id} · {t.label}</option>)}{sel.data.tag && !tags.some(t => t.id === sel.data.tag) && <option value={sel.data.tag}>{sel.data.tag}</option>}</select></Fld>
              <Fld label="GIS asset" hint="From the tag-to-GIS mapping (M2-17)"><input className="inp" readOnly value={sel.data.tag ? 'VLV-JHS-1182' : '—'} /></Fld>
              {sel.data.tag && <div><LiveValue id={sel.data.tag} r={live[sel.data.tag]} /></div>}
              {sel.data.t === 'LLG' && !sel.data.tag && <Button size="small" variant="secondary" onClick={() => setOv('fromtpl')}>Create tags from template</Button>}</>}
          </div>}
          {canEdit && <div style={{ display: 'flex', gap: 8, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-base)' }}><Button size="small" variant="secondary" onClick={() => setOv('savecomp')}>Save as component</Button><Button size="small" variant="transparent" onClick={del}>Delete</Button></div>}
        </> : <><b style={{ fontWeight: 500 }}>{mode === 'ULB layout' && sel ? sel.data.l : 'Properties'}</b><div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>
          {mode === 'ULB layout' ? (sel ? `${SITE_STATE[sel.data.s || '']}. Site cards open the site's live page from the viewer.` : 'Site cards and links between them. Drag to arrange; drag from a dot to link two sites.') : 'Select a symbol to edit its attributes and bind a tag.'}</div></>}
      </aside>
    </div>
    <Prompt open={ov === 'publish'} onOpenChange={o => !o && closeOv()}><Prompt.Content data-screen-id="M2-083">
      <Prompt.Header><Prompt.Title>Check and publish v{doc?.version > doc?.published ? doc?.version : (doc?.version || 0) + 1}</Prompt.Title>
        <Prompt.Description asChild><div><table className="t"><tbody>
          <tr><td>Every instrument bound to a tag</td><td>{unbound.length ? <Badge size="2xsmall" color="orange">{unbound.length} unbound</Badge> : <Badge size="2xsmall" color="green">OK</Badge>}</td></tr>
          <tr><td>Pipes connected at both ends</td><td><Badge size="2xsmall" color="green">OK</Badge></td></tr>
          <tr><td>Live values on the page</td><td><Badge size="2xsmall" color={nodes.filter(n => n.data.tag).length > 150 ? 'red' : 'green'}>{nodes.filter(n => n.data.tag).length} / 150</Badge></td></tr>
          <tr><td>Publisher role (SA, PA, DE)</td><td><Badge size="2xsmall" color={canEdit ? 'green' : 'red'}>{canEdit ? 'OK' : 'Not allowed'}</Badge></td></tr></tbody></table>
          <p style={{ marginTop: 8 }}>Publishing replaces v{doc?.published} for every viewer. The change is audited.</p></div></Prompt.Description></Prompt.Header>
      <Prompt.Footer><Prompt.Cancel>Back to editing</Prompt.Cancel><Prompt.Action onClick={e => { e.preventDefault(); publish(unbound.length > 0) }}>{unbound.length ? 'Publish anyway' : 'Publish'}</Prompt.Action></Prompt.Footer></Prompt.Content></Prompt>
    <Prompt open={ov === 'savecomp'} onOpenChange={o => !o && closeOv()}><Prompt.Content data-screen-id="M2-082">
      <Prompt.Header><Prompt.Title>Save selection as a component</Prompt.Title><Prompt.Description asChild><div className="frm1">
        <Fld label="Name" hint="Shown under “My components” in the palette"><input className="inp" defaultValue="Pump set + NRV + PIT" /></Fld>
        <Fld label="Selected"><input className="inp" readOnly value="3 symbols · 2 pipes" /></Fld>
        <p>A component keeps symbols and pipes but no tag bindings; tags are bound after it is placed (OQ2-16).</p></div></Prompt.Description></Prompt.Header>
      <Prompt.Footer><Prompt.Cancel>Cancel</Prompt.Cancel><Prompt.Action onClick={() => { closeOv(); toast.success('Component saved to My components') }}>Save component</Prompt.Action></Prompt.Footer></Prompt.Content></Prompt>
    <Drawer open={ov === 'customel'} onOpenChange={o => !o && closeOv()}><Drawer.Content data-screen-id="M2-080">
      <Drawer.Header><Drawer.Title>Add custom element</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <div className="ban info" role="status">Super Admin only (OQ2-15). The element is added to the instrument-type library and this palette.</div>
        <div className="emp" style={{ padding: 18, border: '1px dashed var(--border-strong)', borderRadius: 8, textAlign: 'center' }}><img src={IMG.LLG} alt="" style={{ width: 64, height: 64, margin: '0 auto' }} /><b>leak-logger.svg</b><div className="subtle">PNG or SVG ≤ 1 MB · SVG sanitised</div></div>
        <div className="frm2"><Fld label="Code"><input className="inp" defaultValue="LLG" /></Fld><Fld label="Name"><input className="inp" defaultValue="Leak logger" /></Fld><Fld label="Family"><select className="inp"><option>Instrument</option></select></Fld><Fld label="Shown size"><select className="inp"><option>64 px</option></select></Fld></div>
        <h3 className="h">Signal template</h3><table className="t"><thead><tr><th>Signal</th><th>Type</th><th>Unit / states</th></tr></thead><tbody><tr><td>LEAK</td><td>DI</td><td>Normal / Leak</td></tr><tr><td>NOISE</td><td>AI</td><td>dB · 0–120</td></tr><tr><td>BATT</td><td>AI</td><td>% · 0–100</td></tr></tbody></table>
      </Drawer.Body>
      <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" disabled={user?.role !== 'SA'} onClick={() => { setCustom(c => c.includes('LLG') ? c : [...c, 'LLG']); closeOv(); toast.success('LLG added to the palette') }}>Add to palette</Button></Drawer.Footer></Drawer.Content></Drawer>
    <Prompt open={ov === 'fromtpl'} onOpenChange={o => !o && closeOv()}><Prompt.Content data-screen-id="M2-081">
      <Prompt.Header><Prompt.Title>Create tags from template · LLG 01</Prompt.Title><Prompt.Description asChild><div>
        <table className="t"><thead><tr><th>Create</th><th>Tag name</th><th>Signal</th><th>Type</th><th>Unit / states</th></tr></thead><tbody>
          {[['LEAK', 'Leak', 'DI', 'Normal / Leak'], ['NOISE', 'Noise', 'AI', 'dB · 0–120'], ['BATT', 'Battery', 'AI', '% · 0–100']].map(([k, s, t, u]) => <tr key={k}><td><input type="checkbox" defaultChecked aria-label={`Create LLG 01.${k}`} /></td><td className="mono">LLG 01.{k}</td><td>{s}</td><td>{t}</td><td>{u}</td></tr>)}</tbody></table>
        <p style={{ marginTop: 8 }}>The new tags are bound to the symbol automatically.</p></div></Prompt.Description></Prompt.Header>
      <Prompt.Footer><Prompt.Cancel>Cancel</Prompt.Cancel><Prompt.Action onClick={() => { const n = nodes.find(x => x.data.t === 'LLG'); if (n) patch(n.id, { tag: 'LLG 01.LEAK' }); closeOv(); toast.success('3 tags created and bound') }}>Create 3 tags and bind</Prompt.Action></Prompt.Footer></Prompt.Content></Prompt>
  </div>)
}
function Fld({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="fld" style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}><span style={{ fontSize: 12.5, fontWeight: 500 }}>{label}</span>{children}{hint && <span className="subtle" style={{ fontSize: 11 }}>{hint}</span>}</label>
}
