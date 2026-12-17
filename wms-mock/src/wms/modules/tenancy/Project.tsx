// Settings › Project: WEB-M1-33 Project access (M1-16, AR-12) · WEB-M1-07 Hierarchy and levels (M1-01, M1-18)
// ADD-02 Local bodies (M1-19) · ADD-01 Logos per level (CA-15) · ADD-04 Data retention (AV-08).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, Switch, Text, toast } from '@medusajs/ui'
import { Page, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { fmtDateTime } from '../../lib/format'
import { getDB, now } from '@mock/db'
import { logos, chainOf } from '@mock/logos'
import { LogoView, ScopeLogo } from '../../brand/Logo'
import { useLevels } from '../../lib/levels'
import { Countdown } from '../../shell/HeaderStatus'
import type { Screen } from '../../spec/registry'

const usePid = () => { const [sp] = useSearchParams(); const { project } = useSession(); return sp.get('project') || project }

// ------------------------------------------------------------------ WEB-M1-33 Project access
export function ProjectAccess({ screen }: { screen: Screen }) {
  const pid = usePid(); const { user, refresh } = useSession()
  const { data, error, loading, reload } = useApi<any>(`/admin/tenancy/tenants/${pid}/access`, [pid])
  const [dur, setDur] = useState('24'); const [until, setUntil] = useState(''); const [reason, setReason] = useState(''); const [err, setErr] = useState(''); const [ask, setAsk] = useState('')
  if (loading && !data) return <Page id={screen.id} title="Project access"><Loading /></Page>
  if (error) return <Page id={screen.id} title="Project access"><ErrorBanner e={error} /></Page>
  const p = data.project; const g = data.grant
  const grant = async () => { setErr(''); try { const body = dur === 'until' ? { until, reason } : dur === 'revoked' ? { hours: 24 * 365, reason } : { hours: +dur, reason }; const r = await api<any>(`/admin/tenancy/tenants/${pid}/grant`, { body }); toast.success(`Grant ${r.grant.id} given`, { description: `Super Admin may change ${p.name} until ${fmtDateTime(r.grant.until)}` }); setReason(''); reload(); refresh() } catch (e: any) { setErr(e.message) } }
  const revoke = async () => { try { await api(`/admin/tenancy/tenants/${pid}/grant/revoke`, { method: 'POST' }); toast.success('Grant revoked'); reload(); refresh() } catch (e: any) { toast.error(e.message) } }
  const request = async () => { setErr(''); try { await api(`/admin/tenancy/tenants/${pid}/grant-request`, { body: { reason: ask } }); toast.success('Request sent to the Project Admin'); setAsk(''); reload() } catch (e: any) { setErr(e.message) } }
  const mode = p.ownership === 'umpesl' ? 'UMPESL-run' : 'Client-owned'
  return (<Page id={screen.id} title="Project access" sub={`${p.name} · ${p.status === 'live' ? 'Live since ' + fmtDateTime(p.went_live) : 'Setup'} · ${mode}`}>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 16 }}>
      <div className="card"><div className="ch">Ownership mode</div><div className="cb">
        <p><Status v={p.ownership === 'umpesl' ? 'active' : 'pending'} label={mode} /></p>
        <p className="txt s" style={{ marginTop: 8 }}>{p.ownership === 'umpesl' ? 'After go-live Super Admin keeps write access. Every Super Admin change is notified to the Project Admin in-app and by email, and audited (AR-12).' : 'After go-live Super Admin is read-only (view, reports, exports). Every change is refused with a message naming the grant rule, unless the Project Admin has given a time-bound grant (M1-16, AR-12).'}</p>
        <p className="txt s">Changing the mode after go-live needs the Project Admin’s approval. No mode lets anyone change a received value (SEC-19).</p>
        {user?.role === 'SA' && p.status === 'live' && <Button size="small" variant="secondary" onClick={async () => { try { const r = await api<any>(`/admin/tenancy/tenants/${pid}/ownership-mode`, { method: 'PUT', body: { mode: p.ownership === 'umpesl' ? 'client' : 'umpesl' } }); toast.success('Sent to the Project Admin for approval', { description: r.approval_request?.id }) } catch (e: any) { toast.error(e.message) } }}>Request change to {p.ownership === 'umpesl' ? 'Client-owned' : 'UMPESL-run'}</Button>}
      </div></div>
      <div className="card"><div className="ch">Super Admin write access</div><div className="cb">
        {p.ownership === 'umpesl' && <p>Not needed: this project is UMPESL-run.</p>}
        {p.ownership === 'client' && (g ? <div className="ban info" role="status" data-testid="grant-active"><b>Grant {g.id} active</b> until {fmtDateTime(g.until)} · <Countdown until={g.until} /> · given by {g.by} · reason: {g.reason}</div>
          : <div className="ban warn" role="status" data-testid="grant-none">No active grant: Super Admin is read-only on this project.{data.expired_grant ? ` Last grant ${data.expired_grant.id} ended ${fmtDateTime(data.expired_grant.until)}.` : ''}</div>)}
        {data.request && !g && <p style={{ marginTop: 8 }}><b>Request from {data.request.by}</b> ({fmtDateTime(data.request.at)}): {data.request.reason}</p>}
        {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
        {data.can_grant && p.ownership === 'client' && (g ? <Button size="small" variant="danger" style={{ marginTop: 8 }} onClick={revoke}>Revoke grant now</Button> : <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          <label className="fld">Grant write access for<select className="inp" value={dur} onChange={e => setDur(e.target.value)}><option value="2">2 hours</option><option value="24">24 hours</option><option value="until">Custom end time</option><option value="revoked">Until I revoke it</option></select></label>
          {dur === 'until' && <label className="fld">End time<input className="inp" type="datetime-local" value={until} onChange={e => setUntil(e.target.value)} /></label>}
          <label className="fld">Reason (mandatory)<input className="inp" value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: fix alarm limits for Zone 2" /></label>
          <div><Button size="small" onClick={grant} data-testid="grant-btn">Grant access</Button></div></div>)}
        {user?.role === 'SA' && data.sa_read_only && <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          <label className="fld">Ask the Project Admin for write access<input className="inp" value={ask} onChange={e => setAsk(e.target.value)} placeholder="Why you need write access" /></label>
          <div><Button size="small" onClick={request}>Send request</Button></div></div>}
      </div></div>
      <div className="card" style={{ gridColumn: '1 / -1' }}><div className="ch">Grants, requests, refused attempts and changes (audit)</div><div className="cb">
        {data.history.length === 0 ? <p className="txt s">Nothing recorded yet.</p> : <table className="t sm"><thead><tr><th>Time</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>{data.history.map((a: any) => <tr key={a.id}><td>{fmtDateTime(a.at)}</td><td>{a.actor} ({a.role})</td><td>{a.action.replace(/_/g, ' ')}</td><td>{a.detail}</td></tr>)}</tbody></table>}
      </div></div>
    </div>
  </Page>)
}

// ------------------------------------------------------------------ WEB-M1-07 Hierarchy and levels
export function HierarchyLevels({ screen }: { screen: Screen }) {
  const pid = usePid(); const { refresh, scope } = useSession(); const lvh = useLevels()
  const { data, error, reload } = useApi<any>(`/admin/tenancy/tenants/${pid}/levels`, [pid])
  const [lv, setLv] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [tab, setTab] = useState<'levels' | 'tree'>('levels')
  useEffect(() => { if (data) setLv(structuredClone(data.levels)) }, [data])
  const org = getDB().org
  const tree = useMemo(() => { const kids = (id: string) => org.filter(n => n.parent_id === id); return { kids } }, [org])
  if (error) return <Page id={screen.id} title="Hierarchy and levels"><ErrorBanner e={error} /></Page>
  if (!lv) return <Page id={screen.id} title="Hierarchy and levels"><Loading /></Page>
  const set = (i: number, k: string, v: any) => setLv(lv.map((x, j) => j === i ? { ...x, [k]: v } : x))
  const save = async () => { setErr(''); try { await api(`/admin/tenancy/tenants/${pid}/levels`, { method: 'PUT', body: { levels: lv } }); toast.success('Level labels saved', { description: 'They show on every screen now; audited (M1-18).' }); reload(); await refresh() } catch (e: any) { setErr(e.message) } }
  const label = (k: string) => (lv.find(x => x.key === k) || {}).en || k
  return (<Page id={screen.id} title="Hierarchy and levels" sub={`${lvh.projectName} · Project → ${lv.filter(l => l.on).map(l => l.en).join(' → ')}`}
    actions={data.can_edit && tab === 'levels' && <Button size="small" onClick={save}>Save labels</Button>}>
    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>{(['levels', 'tree'] as const).map(t => <button key={t} className={'fpill ' + (tab === t ? 'on' : '')} aria-pressed={tab === t} onClick={() => setTab(t)}>{t === 'levels' ? 'Levels and labels' : 'Tree'}</button>)}</div>
    {err && <div className="ban err" role="alert">{err}</div>}
    {tab === 'levels' ? <><table className="t"><thead><tr><th>Level (data model)</th><th>Used</th><th>English (singular)</th><th>English (plural)</th><th>Hindi (singular)</th><th>Hindi (plural)</th><th>Records</th></tr></thead><tbody>
      <tr><td>Project</td><td>Always</td><td colSpan={4}>{lvh.projectName}</td><td>1</td></tr>
      {lv.map((l, i) => <tr key={l.key}><td>{['Zone / Circle', 'Local body (ULB)', 'DMA', 'Sub-DMA'][i]}</td>
        <td>{l.key === 'ulb' ? 'Always' : <Switch aria-label={`Use level ${l.en}`} checked={l.on} disabled={!data.can_edit} onCheckedChange={v => set(i, 'on', v)} />}</td>
        {(['en', 'en_pl', 'hi', 'hi_pl'] as const).map(k => <td key={k}><input className="inp" lang={k.startsWith('hi') ? 'hi' : 'en'} aria-label={`${l.key} ${k}`} disabled={!data.can_edit || !l.on} value={l[k]} onChange={e => set(i, k, e.target.value)} style={{ width: 130 }} /></td>)}
        <td>{(data.counts as any)[l.key]}</td></tr>)}</tbody></table>
      <p className="txt s" style={{ marginTop: 8 }}>Labels change only what users see (header selectors, breadcrumbs, filters, tables, reports, exports, notifications, consumer app); the data model and APIs keep the fixed level names (M1-18). An unused level is hidden from every screen, filter and report (M1-01). A level that holds records cannot be hidden.</p></>
      : <HierarchyTree pid={pid} levels={lv} canEdit={data.can_edit} />}
    <p className="txt s">Current view: {scope.ulb ? org.find(n => n.id === scope.ulb)?.name : 'all'}</p>
  </Page>)
}

// W-09 hierarchy editor: full tree down to Sub-DMA with codes, selected-item panel, DMA and sub-DMA codes card.
function HierarchyTree({ pid, levels, canEdit }: { pid: string; levels: any[]; canEdit: boolean }) {
  const [, force] = useState(0); const org = getDB().org; const on = (k: string) => k === 'ulb' || !!levels.find(l => l.key === k)?.on
  const label = (k: string) => (levels.find(x => x.key === k) || {}).en || k
  const h = useApi<any>(`/admin/tenancy/tenants/${pid}/hierarchy`, [pid])
  const [sel, setSel] = useState<string>(pid === 'prj_ump' ? 'dma_jhs_02' : pid)
  const [open, setOpen] = useState<Record<string, boolean>>(() => { const o: Record<string, boolean> = { [pid]: true, dma_jhs_03: true }; let n = org.find(x => x.id === sel); while (n) { o[n.id] = true; n = org.find(x => x.id === n!.parent_id) } return o })
  const [f, setF] = useState<any>(null); const [pat, setPat] = useState<any>(null); const [add, setAdd] = useState<{ name: string; name_hi: string } | null>(null); const [err, setErr] = useState('')
  const node = org.find(n => n.id === sel) as any
  useEffect(() => { if (node) setF({ name: node.name, name_hi: node.name_hi || '' }); setAdd(null); setErr('') }, [sel])
  useEffect(() => { if (h.data) setPat(h.data.patterns) }, [h.data])
  const keyOf = (n: any) => n.kind === 'sub_dma' ? 'sub' : n.kind
  // Hidden levels are skipped: their children hang from the level above (16.2.35).
  const kids = (id: string): any[] => org.filter(n => n.parent_id === id).flatMap(n => n.kind === 'project' || on(keyOf(n)) ? [n] : kids(n.id)).filter(n => on(keyOf(n)))
  const Row = ({ n, depth }: { n: any; depth: number }) => { const ks = kids(n.id); const isOpen = !!open[n.id]
    return <><div role="treeitem" aria-level={depth + 1} aria-expanded={ks.length ? isOpen : undefined} aria-selected={sel === n.id} className={'htree-row' + (sel === n.id ? ' on' : '')} style={{ paddingLeft: 8 + depth * 18 }} onClick={() => setSel(n.id)} data-node={n.id}>
      <button className="htree-tg" aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={e => { e.stopPropagation(); setOpen({ ...open, [n.id]: !isOpen }) }} style={{ visibility: ks.length ? 'visible' : 'hidden' }}>{isOpen ? '▾' : '▸'}</button>
      <span style={{ flex: 1 }}>{n.name}{n.status === 'onboarding' ? <span className="txt s"> · onboarding</span> : null}</span><code className="txt s">{n.code}</code></div>
      {isOpen && ks.map(k => <Row key={k.id} n={k} depth={depth + 1} />)}</> }
  const root = org.find(n => n.id === pid)
  const lvlName = node ? (node.kind === 'project' ? 'Project' : label(keyOf(node))) : ''
  const dmaOfSel = node?.kind === 'dma' ? node.id : node?.kind === 'sub_dma' ? node.parent_id : null
  const ulbOfSel = node?.kind === 'ulb' ? node.id : dmaOfSel ? org.find(n => n.id === dmaOfSel)?.parent_id : null
  const subRows = (h.data?.subs || []).filter((x: any) => dmaOfSel ? x.dma_id === dmaOfSel : ulbOfSel ? x.ulb_id === ulbOfSel : x.ulb_id === 'ulb_jhs')
  const saveNode = async () => { setErr(''); try { await api(`/admin/tenancy/nodes/${sel}`, { method: 'PUT', body: f }); toast.success('Saved', { description: 'Name changed; code and history unchanged (audited).' }); force(x => x + 1) } catch (e: any) { setErr(e.message) } }
  const addNode = async () => { setErr(''); try { const r = await api<any>(`/admin/tenancy/tenants/${pid}/nodes`, { method: 'POST', body: { parent_id: sel, ...add } }); toast.success(`${r.node.code} added`, { description: `${label(keyOf(r.node))} ${r.node.name} under ${node.name}` }); setOpen({ ...open, [sel]: true }); setAdd(null); h.reload(); setSel(r.node.id) } catch (e: any) { setErr(e.message) } }
  const savePat = async () => { setErr(''); try { await api(`/admin/tenancy/tenants/${pid}/code-patterns`, { method: 'PUT', body: pat }); toast.success('Code patterns saved', { description: 'They apply to new items only.' }) } catch (e: any) { setErr(e.message) } }
  const childKind = node?.kind === 'dma' && on('sub') ? 'sub' : node?.kind === 'ulb' && on('dma') ? 'dma' : null
  return <div className="g2" style={{ alignItems: 'start', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }} data-testid="hierarchy-tree">
    <div className="card" style={{ padding: 12, minWidth: 0 }}><h3 className="h">Scope hierarchy</h3><div role="tree" aria-label="Scope hierarchy" className="htree">{root && <Row n={root} depth={0} />}</div></div>
    <div style={{ display: 'grid', gap: 12, minWidth: 0 }}>
      {node && f && <div className="card" style={{ padding: 16 }} data-testid="hierarchy-selected"><h3 className="h">Selected · {node.name} ({lvlName})</h3>
        <dl className="kv"><dt>Level</dt><dd>{lvlName}</dd><dt>Code</dt><dd><code>{node.code}</code></dd></dl>
        {node.kind !== 'project' && <div className="fld"><label>Name (EN)<input className="inp" value={f.name} disabled={!canEdit} onChange={e => setF({ ...f, name: e.target.value })} /></label>
          <label>Name (हिंदी)<input className="inp" lang="hi" value={f.name_hi} disabled={!canEdit} onChange={e => setF({ ...f, name_hi: e.target.value })} placeholder="हिंदी नाम" /></label></div>}
        {node.kind !== 'project' && <p className="txt s">Codes cannot change once used; rename only (codes are keys in data, M4-21).</p>}
        {err && <div className="ban err" role="alert">{err}</div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {canEdit && node.kind !== 'project' && <Button size="small" onClick={saveNode}>Save</Button>}
          {canEdit && childKind && !add && <Button size="small" variant="secondary" onClick={() => setAdd({ name: '', name_hi: '' })} data-testid="add-child">+ Add {label(childKind)}</Button>}</div>
        {add && <div className="fld" style={{ marginTop: 8 }}><b>New {label(childKind!)} under {node.name}</b>
          <label>Name (EN)<input className="inp" value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} aria-label="New item name" /></label>
          <label>Name (हिंदी)<input className="inp" lang="hi" value={add.name_hi} onChange={e => setAdd({ ...add, name_hi: e.target.value })} /></label>
          <p className="txt s">Code is set from the pattern: {childKind === 'sub' ? pat?.sub : pat?.dma}.</p>
          <div style={{ display: 'flex', gap: 8 }}><Button size="small" onClick={addNode}>Add</Button><Button size="small" variant="secondary" onClick={() => setAdd(null)}>Cancel</Button></div></div>}
      </div>}
      {on('dma') && pat && <div className="card" style={{ padding: 16 }} data-testid="sub-dma-codes"><h3 className="h">{label('dma')}{on('sub') ? ' and ' + label('sub') : ''} codes</h3>
        <div className="fld"><label>{label('dma')} code pattern<input className="inp" value={pat.dma} disabled={!canEdit} onChange={e => setPat({ ...pat, dma: e.target.value })} /></label>
          {on('sub') && <label>{label('sub')} code pattern<input className="inp" value={pat.sub} disabled={!canEdit} onChange={e => setPat({ ...pat, sub: e.target.value })} /></label>}</div>
        <dl className="kv"><dt>Code change after use</dt><dd>Not allowed; rename only (M4-21)</dd></dl>
        {canEdit && <Button size="small" variant="secondary" onClick={savePat}>Save patterns</Button>}
        {on('sub') && <table className="t" style={{ marginTop: 10 }}><thead><tr><th>{label('sub')}</th><th>Code</th><th>Inlet meter</th><th>Boundary from GIS</th></tr></thead><tbody>
          {subRows.slice(0, 30).map((x: any) => <tr key={x.id}><td>{x.name}</td><td><code>{x.code}</code></td><td>{x.inlet_meter || <span className="txt s">none · NRW not measurable (M5-03)</span>}</td><td><span className={'bdg ' + (x.boundary.startsWith('v5') ? 'b-green' : 'b-grey')}>{x.boundary}</span></td></tr>)}
          {!subRows.length && <tr><td colSpan={4} className="txt s">No {label('sub').toLowerCase()}s here yet. Select a {label('dma')} and use “+ Add {label('sub')}”.</td></tr>}</tbody></table>}
      </div>}
    </div></div>
}

// ------------------------------------------------------------------ ADD-02 Local bodies (data-live, go-live checklist)
export function LocalBodies({ screen }: { screen: Screen }) {
  const pid = usePid(); const { L, projectName } = useLevels(); const [sel, setSel] = useState<any>(null)
  const { data, error, loading, reload } = useApi<any>(`/admin/tenancy/tenants/${pid}/local-bodies`, [pid])
  const flip = async (r: any) => { try { await api(`/admin/tenancy/local-bodies/${r.id}/data-live`, { method: 'PUT', body: { on: !r.data_live } }); toast.success(`${r.name}: data-live ${!r.data_live ? 'on' : 'off'}`, { description: !r.data_live ? 'Alarms, notifications and KPIs start now.' : 'Screens stay viewable for testing; alarms, notifications and KPIs stop.' }); reload() } catch (e: any) { toast.error(e.message) } }
  return (<Page id={screen.id} title={`${L('ulb', true)}: data-live and go-live`} sub={`${projectName} · each ${L('ulb')} goes live on its own when it passes the Section 11 gate and its acceptance (M1-19, 14.6)`}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <table className="t" data-testid="local-bodies"><thead><tr><th>{L('ulb')}</th><th>Under</th><th>Wave</th><th>Checklist</th><th>Data-live</th><th></th></tr></thead><tbody>
      {data.data.map((r: any) => <tr key={r.id}><td>{r.name} <code>{r.code}</code></td><td>{r.parent}</td><td>{r.phase === 'pilot' ? 'MVP (pilot)' : 'Phase 1 Expansion'}</td>
        <td>{r.checks.filter((c: any) => c.ok).length} of {r.checks.length} <button className="lnk" onClick={() => setSel(r)}>View</button></td>
        <td><Status v={r.data_live ? 'live' : 'pending'} label={r.data_live ? 'Data live' : 'Not live'} /></td>
        <td>{data.can_edit && <Button size="small" variant="secondary" disabled={!r.data_live && !r.ready} onClick={() => flip(r)}>{r.data_live ? 'Switch off' : r.ready ? 'Switch on' : 'Checklist open'}</Button>}</td></tr>)}</tbody></table>}
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}><Drawer.Content><Drawer.Header><Drawer.Title>{sel?.name}: go-live checklist</Drawer.Title></Drawer.Header>
      <Drawer.Body><ul className="chk">{sel?.checks.map((c: any) => <li key={c.label}><Status v={c.ok ? 'passed' : 'pending'} label={c.ok ? 'Done' : 'Open'} /> {c.label}</li>)}</ul>
        <p className="txt s" style={{ marginTop: 12 }}>The project status (Setup or Live) drives the Super Admin access rule (M1-16); the local-body flag does not.</p></Drawer.Body>
      <Drawer.Footer><Button variant="secondary" onClick={() => setSel(null)}>Close</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>)
}

// ------------------------------------------------------------------ ADD-01 Logos per level (CA-15)
export function Logos({ screen }: { screen: Screen }) {
  const pid = usePid(); const { user } = useSession(); const { L, projectName, on } = useLevels(); const [, setT] = useState(0); const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState<{ node: string; src: string; name: string; size: number } | null>(null)
  const org = getDB().org; const l = logos()
  const nodes = [{ id: 'platform', name: 'Platform (UMPESL)', kind: 'platform' }, ...org.filter(n => n.id === pid), ...org.filter(n => n.kind === 'circle' && n.parent_id === pid), ...org.filter(n => n.kind === 'ulb' && (n.parent_id === pid || org.find(c => c.id === n.parent_id)?.parent_id === pid) && n.status === 'live')]
  const canEdit = (id: string) => id === 'platform' ? user?.role === 'SA' : ['SA', 'PA'].includes(user?.role || '')
  const pick = (node: string) => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/svg+xml'; inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => setPreview({ node, src: String(r.result), name: f.name, size: f.size }); r.readAsDataURL(f) }; inp.click() }
  const save = async (node: string, body: any) => { setBusy(node); try { await api(`/admin/wms/logos/${node}`, { method: 'PUT', body }); toast.success(body.inherit ? 'Now uses the logo of the level above' : 'Logo saved', { description: 'Shows everywhere without a release; audited (CA-11).' }); setPreview(null); setT(t => t + 1) } catch (e: any) { toast.error(e.message) } finally { setBusy('') } }
  const kindLabel = (n: any) => n.kind === 'platform' ? 'Platform' : n.kind === 'project' ? 'Project' : n.kind === 'circle' ? L('circle') : L('ulb')
  return (<Page id={screen.id} title="Logos per level" sub={`${projectName} · a level without its own logo shows the logo of the level above (CA-15)`}>
    <table className="t" data-testid="logos-table"><thead><tr><th>Level</th><th>Name</th><th>Logo shown</th><th>Source</th><th>Use the logo above</th><th></th></tr></thead><tbody>
      {nodes.filter(n => n.kind !== 'circle' || on('circle')).map((n: any) => { const own = !!l[n.id]; return <tr key={n.id}><td>{kindLabel(n)}</td><td>{n.name}</td>
        <td>{n.id === 'platform' ? <LogoView logo={l.platform.logo} h={30} /> : <ScopeLogo nodeId={n.id} h={30} />}</td>
        <td className="txt s">{own ? `Own logo · ${l[n.id].by} · ${fmtDateTime(l[n.id].at)}` : `Inherited from ${org.find(x => x.id === chainOf(n.id).find(c => l[c]))?.name || 'platform'}`}</td>
        <td>{n.id === 'platform' ? '—' : <Switch aria-label={`${n.name}: use the logo above`} checked={!own} disabled={!canEdit(n.id) || busy === n.id || !own} onCheckedChange={v => v && save(n.id, { inherit: true })} />}</td>
        <td>{canEdit(n.id) && <Button size="small" variant="secondary" onClick={() => pick(n.id)}>Upload PNG or SVG</Button>}</td></tr> })}</tbody></table>
    <p className="txt s" style={{ marginTop: 8 }}>The sign-in page, header, dashboards, reports, exports and bill PDFs show the logo of the scope they belong to: a ULB report shows the ULB logo; a project-wide report shows the project logo. Logos of other organisations are never drawn by the system; seeded ULB and project logos are neutral placeholders.</p>
    <Drawer open={!!preview} onOpenChange={o => !o && setPreview(null)}><Drawer.Content><Drawer.Header><Drawer.Title>Preview before saving</Drawer.Title></Drawer.Header>
      <Drawer.Body>{preview && <><p>{preview.name} · {(preview.size / 1024).toFixed(0)} KB {preview.size > 1024 * 1024 && <b>· too large (1 MB max)</b>}</p>
        <div className="logo-preview"><div><small>Header (36 px)</small><LogoView logo={{ kind: 'image', src: preview.src, name: preview.name }} h={36} /></div><div><small>Report (56 px)</small><LogoView logo={{ kind: 'image', src: preview.src, name: preview.name }} h={56} /></div><div className="dark-sample"><small>Dark mode chip</small><LogoView logo={{ kind: 'image', src: preview.src, name: preview.name }} h={36} /></div></div></>}</Drawer.Body>
      <Drawer.Footer><Button variant="secondary" onClick={() => setPreview(null)}>Cancel</Button><Button disabled={!!busy} onClick={() => preview && save(preview.node, { src: preview.src, name: preview.name, size: preview.size })}>Save logo</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>)
}

// ------------------------------------------------------------------ ADD-04 Data retention (AV-08), read-only information
export function DataRetention({ screen }: { screen: Screen }) {
  const rows: [string, string, string, string][] = [
    ['Raw push log (PLC, town SCADA, meter vendors)', '7 days in the database', '5 years in object storage (S3, India)', 'AV-08'],
    ['Telemetry (analogue as received; digital on change + 60 s heartbeat)', '5 years online', 'Hourly and daily aggregates kept with it', 'AV-08'],
    ['Meter reads (smart-meter batches, manual readings kept separate)', '5 years online', '—', 'AV-08, TP-06, TP-24'],
    ['Alarms and acknowledgements', '5 years online', '—', 'AV-08'],
    ['Registry records (sites, tags, assets, consumers)', '5 years online', 'Retired records stay readable', 'AV-08'],
    ['Audit trail', '5 years', 'Hash-chained, append-only; nobody can edit or delete', 'M1-10, SEC-12'],
    ['Water quality history', 'Trends up to 1 year on screen', '5 years retained', 'PRD 5.4 #39'],
  ]
  return (<Page id={screen.id} title="Data retention" sub={`Read-only information · data stays in India (Mumbai, Hyderabad DR) · as of ${fmtDateTime(now())}`}>
    <table className="t"><thead><tr><th>Data</th><th>Kept in the database</th><th>Then</th><th>Requirement</th></tr></thead><tbody>{rows.map(r => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody></table>
    <Text size="small" className="text-ui-fg-subtle mt-2">Received values are never edited (SEC-19). Retention periods are set by the platform and cannot be changed on this screen.</Text>
  </Page>)
}
