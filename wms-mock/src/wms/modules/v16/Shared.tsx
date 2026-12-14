// BA prompt v1.6 batch 5a: shared patterns that were static v1.2 pages (shell, scope, search, notifications, export,
// share link, pending change, error states, help links, idle warning). Each keeps its screen ID and route, and uses the
// same mock API and components as the live shell, so what the page shows is what the console does.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { getDB, persist, persistQuiet, audit, now, onDB } from '@mock/db'
import { projects } from '@mock/projects'
import { whyNot } from '@mock/permissions'
import { useSession } from '../../auth/session'
import { api } from '../../lib/api'
import { fmtDateTime } from '../../lib/format'
import { menuIndex, SCREENS } from '../../spec/registry'
import { useScopeTree, scopeLabel } from '../../shell/ScopePicker'
import { Page, DataTable, Status, Kpi, Loading, ErrorBanner, useApi, useUlbQ } from '../shr/kit'
import type { Screen } from '../../spec/registry'

export function useRev() { const [, s] = useState(0); useEffect(() => onDB(() => s(x => x + 1)), []) }
export function store<T>(key: string, seed: () => T): T { const d = getDB() as any; if (!d.records[key]) { d.records[key] = seed(); persistQuiet() } return d.records[key] }
const ROLE_NAME: Record<string, string> = { SA: 'Super Admin', PA: 'Project Admin', UA: 'ULB Admin', DE: 'Design Engineer', MG: 'Management', CR: 'Control Room', FE: 'Field Engineer', VW: 'Viewer', SUP: 'Support' }
const setFlags = (f: Record<string, unknown>) => fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) })

/** Cascading scope selects (SHR-03, CA-04): each level lists only the children of the level above and only nodes in the user's scope. */
function ScopeSelects({ onApplied }: { onApplied?: (label: string) => void }) {
  const nodes = useScopeTree(); const { scope, setScope } = useSession(); const [s, set] = useState(scope)
  useEffect(() => set(scope), [scope.circle, scope.ulb, scope.dma, scope.sub])
  const kids = (kind: string, parent: string | null) => nodes.filter(n => n.kind === kind && (!parent || n.parent_id === parent))
  const sel = (label: string, kind: string, parent: string | null, val: string | null, on: (v: string | null) => void, disabled = false) => {
    const items = kids(kind, parent)
    return <label className="fld" style={{ minWidth: 170 }}><span>{label}</span><select className="inp" aria-label={label} disabled={disabled || !items.length} value={val || ''} onChange={e => on(e.target.value || null)}>
      <option value="">All {label.toLowerCase()}s</option>{items.map(n => <option key={n.id} value={n.id} disabled={!n.selectable}>{n.name}{n.selectable ? '' : ' (not in your scope)'}</option>)}</select></label>
  }
  const hasCircle = nodes.some(n => n.kind === 'circle')
  const apply = () => { setScope(s); const l = scopeLabel(nodes, s); toast.success('Scope applied', { description: `${l.circle} › ${l.ulb} › ${l.dma}` }); onApplied?.(`${l.ulb} · ${l.dma}`) }
  if (!nodes.length) return <Loading />
  return <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
    {hasCircle && sel('Circle', 'circle', null, s.circle, v => set({ circle: v, ulb: null, dma: null, sub: null }))}
    {sel('ULB', 'ulb', hasCircle ? s.circle : null, s.ulb, v => set({ ...s, ulb: v, dma: null, sub: null }))}
    {sel('DMA', 'dma', s.ulb, s.dma, v => set({ ...s, dma: v, sub: null }), !s.ulb)}
    {sel('Sub-DMA', 'sub_dma', s.dma, s.sub, v => set({ ...s, sub: v }), !s.dma)}
    <Button size="small" onClick={apply} data-testid="scope-apply">Apply scope</Button>
    <button className="btn btn-secondary" onClick={() => set({ circle: null, ulb: null, dma: null, sub: null })}>Clear</button>
  </div>
}

/** WEB-M1-05 and SHR-02 Console shell: Project switcher, scope bar, role-based menu and user menu. */
export function ConsoleShell({ screen }: { screen: Screen }) {
  const { user, perms, project, switchProject, scope } = useSession(); const nodes = useScopeTree(); const nav = useNavigate()
  const menus = perms?.menus || {}; const items = menuIndex()
  const open = items.filter(i => (menus[i.key] ?? '-') !== '-'); const groups = [...new Set(open.map(i => i.group))]
  const list = user?.role === 'SA' ? projects() : projects().filter(p => p.id === project)
  const l = scopeLabel(nodes, scope)
  return <Page id={screen.id} title="Console shell" sub="Project switcher, scope bar, role-based menu and user menu (M1-01, M1-16, CA-04)">
    <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
      <section className="card" style={{ padding: 16 }}><h2 className="hub-h">Project</h2>
        <p className="subtle" style={{ margin: '0 0 8px' }}>{user?.role === 'SA' ? 'Super Admin works in one project at a time. Switching reloads menus, scope and data.' : 'Your account belongs to one project; the switcher shows only it.'}</p>
        <DataTable rows={list} pageSize={10} columns={[{ key: 'name', label: 'Project' }, { key: 'status', label: 'State', render: (r: any) => <Status v={r.status} /> },
          { key: 'act', label: '', render: (r: any) => r.id === project ? <span className="bdg b-green">Current</span> : <button className="lnk" onClick={() => switchProject(r.id).then(() => toast.success('Project switched', { description: r.name }))}>Switch</button> }]} />
      </section>
      <section className="card" style={{ padding: 16 }}><h2 className="hub-h">Scope bar</h2>
        <p className="subtle" style={{ margin: '0 0 8px' }}>Now: {l.circle} › {l.ulb} › {l.dma}. Lists, maps, KPIs and exports filter to it.</p>
        <ScopeSelects />
      </section>
      <section className="card" style={{ padding: 16 }}><h2 className="hub-h">Menu for {ROLE_NAME[user?.role || ''] || user?.role}</h2>
        <p className="subtle" style={{ margin: '0 0 8px' }}>{open.length} of {items.length} items. The menu lists only what this role may open (v1.6 §4.1).</p>
        <ul style={{ margin: 0, paddingLeft: 18, columns: 2 }}>{groups.map(g => <li key={g}>{g} ({open.filter(i => i.group === g).length})</li>)}</ul>
      </section>
      <section className="card" style={{ padding: 16 }}><h2 className="hub-h">User menu</h2>
        <p className="subtle" style={{ margin: '0 0 8px' }}>{user?.name} · {ROLE_NAME[user?.role || '']}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-secondary" onClick={() => nav('/profile')}>Profile and password</button><button className="btn btn-secondary" onClick={() => nav('/settings/session-policy')}>Session policy</button><button className="btn btn-secondary" onClick={() => nav('/inbox')}>Notifications</button></div>
      </section>
    </div>
  </Page>
}

/** SHR-03 Cascading scope picker. */
export function ScopePickerPage({ screen }: { screen: Screen }) {
  const nodes = useScopeTree(); const [last, setLast] = useState('')
  const counts = ['circle', 'ulb', 'dma', 'sub_dma'].map(k => [k, nodes.filter(n => n.kind === k && n.selectable).length, nodes.filter(n => n.kind === k).length] as const)
  return <Page id={screen.id} title="Scope picker" sub="Project › Circle › ULB › DMA › Sub-DMA. Each list shows the children of the level above; nodes outside your scope are listed but cannot be picked (AR-01, CA-04).">
    <ScopeSelects onApplied={setLast} />
    {last && <div className="ban ok" role="status" style={{ marginTop: 12 }}>Applied: {last}. Every page now reads this scope.</div>}
    <div className="kpis" style={{ marginTop: 16 }}>{counts.map(([k, a, b]) => <Kpi key={k} label={k === 'sub_dma' ? 'Sub-DMAs' : k === 'ulb' ? 'ULBs' : k[0].toUpperCase() + k.slice(1) + 's'} value={`${a} / ${b}`} sub="in your scope / listed" />)}</div>
  </Page>
}

/** SHR-09 Session timeout and idle warning. */
export function IdleTimeoutPage({ screen }: { screen: Screen }) {
  useRev(); const f = getDB().flags; const [preview, setPreview] = useState<number | null>(null)
  useEffect(() => { if (preview === null) return; if (preview <= 0) { setPreview(null); toast.info('In the console you would now be signed out and sent to the sign-in page.'); return } const t = setTimeout(() => setPreview(p => (p ?? 1) - 1), 1000); return () => clearTimeout(t) }, [preview])
  const set = async (s: number) => { await setFlags({ idle_timeout_s: s }); getDB().flags.idle_timeout_s = s; persist(); toast.success('Idle timeout set', { description: `${s} s (demo control)` }) }
  return <Page id={screen.id} title="Session timeout and idle warning" sub="After the idle time a 60-second warning appears; Stay signed in resets it, otherwise the user is signed out (CA-05, TP-03)."
    actions={<Button size="small" onClick={() => setPreview(60)} data-testid="idle-preview">Preview the warning</Button>}>
    <div className="kpis"><Kpi label="Idle time before warning" value={`${f.idle_timeout_s} s`} sub="Set in Session policy; demo control below" /><Kpi label="Warning countdown" value="60 s" sub="Then sign-out" /></div>
    <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn btn-secondary" onClick={() => set(20)}>Use 20 s (demo)</button><button className="btn btn-secondary" onClick={() => set(600)}>Use 10 min (default)</button></div>
    {preview !== null && <div className="ov" role="alertdialog" aria-modal="true" aria-labelledby="idle-p"><div className="dim" /><div className="prm"><div className="pb"><b id="idle-p">You will be signed out soon</b><p>You have been inactive. For security you will be signed out in <b>{preview} s</b>. Unsaved changes on this page are kept as a draft.</p></div>
      <div className="of" style={{ border: 0 }}><button className="btn btn-secondary" onClick={() => { setPreview(null); toast.info('Preview: signed out') }}>Sign out</button><button className="btn btn-primary" autoFocus onClick={() => { setPreview(null); toast.success('Still signed in') }}>Stay signed in</button></div></div></div>}
  </Page>
}

/** SHR-04 Global search results (TP-32, AR-01, AR-03). */
export function SearchResults({ screen }: { screen: Screen }) {
  const [sp, setSp] = useSearchParams(); const [q, setQ] = useState(sp.get('q') || ''); const nav = useNavigate(); const { perms } = useSession()
  const { data, error, reload } = useApi<any>('/admin/wms/search?q=' + encodeURIComponent((sp.get('q') || '').trim()), [sp.get('q')])
  const scr = useMemo(() => { const t = (sp.get('q') || '').toLowerCase(); if (t.length < 2) return []; const m = perms?.menus || {}
    return menuIndex().filter(i => (m[i.key] ?? '-') !== '-' && (i.label + ' ' + i.key).toLowerCase().includes(t)).slice(0, 8).map(i => ({ k: 'Screen', l: `${i.label} · ${i.group}`, to: i.route })) }, [sp.get('q'), perms])
  const go = (to: string) => { if (to.startsWith('/')) return nav(to); const [id, qs] = to.split('?'); const s = SCREENS.find(x => x.id === id); nav((s?.route || '/dashboard') + (qs ? '?' + qs : '')) }
  const rows = [...scr, ...(data?.results || [])].map((r: any, i: number) => ({ ...r, i }))
  return <Page id={screen.id} title="Search" sub="Screens, sites, tags, pumps, alarms, complaints, consumers and meters, only inside your project and scope. Consumer names are masked unless your role may see them.">
    <form onSubmit={e => { e.preventDefault(); if (q.trim().length < 2) { toast.info('Type at least 2 letters to search.'); return } setSp({ q: q.trim() }) }} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
      <input className="inp" style={{ flex: 1, maxWidth: 480 }} aria-label="Search text" placeholder="Search by name, ID, consumer number, serial…" value={q} onChange={e => setQ(e.target.value)} />
      <Button size="small" type="submit">Search</Button></form>
    {error ? <ErrorBanner e={error} onRetry={reload} /> : !data ? <Loading /> : <>
      {data.masked && <div className="ban info" style={{ marginBottom: 8 }}>Consumer names are masked for your role (AR-03). Search consumers by consumer number.</div>}
      <DataTable rows={rows} rowKey={(r: any) => String(r.i)} onRow={(r: any) => go(r.to)} pills={undefined} empty={sp.get('q') ? `Nothing in your scope matches “${sp.get('q')}”.` : 'Type at least 2 letters to search.'}
        columns={[{ key: 'k', label: 'Type', render: (r: any) => <span className="bdg b-grey">{r.k}</span> }, { key: 'l', label: 'Result', wrap: true } as any, { key: 'go', label: '', render: (r: any) => <button className="lnk" onClick={e => { e.stopPropagation(); go(r.to) }}>Open</button> }]} />
    </>}
  </Page>
}

/** SHR-05 Notification centre (M6-09). */
export function NotificationCentre({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/wms/notifications'); const nav = useNavigate(); const [kind, setKind] = useState('all'); const [unread, setUnread] = useState(false)
  if (!data) return <Page id={screen.id} title="Notifications">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const read = async (id: string) => { await api(`/admin/wms/notifications/${id}/read`, { method: 'POST' }); reload() }
  const kinds = [...new Set((data.data as any[]).map(n => n.kind))]
  const rows = (data.data as any[]).filter(n => (kind === 'all' || n.kind === kind) && (!unread || !n.read))
  return <Page id={screen.id} title="Notifications" sub={`${data.unread} unread · alarms, approvals, complaints and system messages for your scope`} actions={data.unread > 0 && <Button size="small" variant="secondary" onClick={() => read('all')}>Mark all as read</Button>}>
    <DataTable rows={rows} rowClass={(r: any) => r.read ? '' : 'unread'} onRow={(r: any) => { read(r.id); if (r.link) nav(r.link) }}
      filters={[{ label: 'Type', value: kind, options: [['all', 'All types'], ...kinds.map(k => [k, k.replace('_', ' ')] as [string, string])], onChange: setKind }, { label: 'Show', value: unread ? 'u' : 'a', options: [['a', 'All'], ['u', 'Unread only']], onChange: v => setUnread(v === 'u') }]}
      empty="No notifications." columns={[{ key: 'at', label: 'When', render: (r: any) => fmtDateTime(r.at) }, { key: 'kind', label: 'Type', render: (r: any) => <Status v={r.kind === 'alarm' ? 'critical' : r.kind === 'approval' ? 'pending' : 'info'} label={r.kind.replace('_', ' ')} /> },
        { key: 'title', label: 'Title', render: (r: any) => r.read ? r.title : <b>{r.title}</b> }, { key: 'body', label: 'Detail', wrap: true } as any,
        { key: 'r', label: '', render: (r: any) => !r.read && <button className="lnk" onClick={e => { e.stopPropagation(); read(r.id) }}>Mark read</button> }]} />
  </Page>
}

/** SHR-06 Export dialog (M8-07, AR-04, TP-50). */
export function ExportDialogPage({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { user, perms } = useSession(); const { data, error, reload } = useApi<any>(`/admin/wms/exports?${uq}`, [uq]); const nav = useNavigate()
  const [f, setF] = useState({ source: 'Consumers', format: 'CSV', from: '', to: '', note: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const allowed = perms?.can_export !== false
  const submit = async () => { setErr(''); if (f.note.trim().length < 5) { setErr('Add a reason for the audit trail (at least 5 characters).'); return } setBusy(true)
    try { const r = await api<any>(`/admin/wms/exports?${uq}`, { method: 'POST', body: { source: f.source, format: f.format, note: f.note, from: f.from, to: f.to } }); toast.success('Export queued', { description: `${r.id || r.export?.id || ''} · you will be notified when it is ready` }); reload() } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  if (!data) return <Page id={screen.id} title="Export">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  return <Page id={screen.id} title="Export" sub="Format, filters, masking notice and audit note. Export is for Super Admin, Project Admin and ULB Admin, or a user the Super Admin granted (AR-04).">
    {!allowed && <div className="ban warn" role="status" data-testid="export-blocked" style={{ marginBottom: 12 }}>{whyNot(user as any, 'exports', 'export') || 'Your role cannot export.'}</div>}
    <fieldset disabled={!allowed} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12, maxWidth: 760 }}>
      <label className="fld"><span>What</span><select className="inp" value={f.source} onChange={e => setF({ ...f, source: e.target.value })}>{(data.sources as string[]).filter(s => !(s === 'Water balance' && perms?.nrw === false)).map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="fld"><span>Format</span><select className="inp" value={f.format} onChange={e => setF({ ...f, format: e.target.value })}>{['CSV', 'Excel', 'PDF'].map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="fld"><span>From (DD-MM-YYYY)</span><input className="inp" placeholder="01-12-2026" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></label>
      <label className="fld"><span>To (DD-MM-YYYY)</span><input className="inp" placeholder="14-12-2026" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></label>
      <label className="fld" style={{ gridColumn: '1 / -1' }}><span>Reason (kept in the audit trail)</span><input className="inp" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="e.g. monthly billing review" /></label>
    </fieldset>
    <div className={'ban ' + (data.masked ? 'info' : 'warn')} style={{ margin: '12px 0', maxWidth: 760 }}>{data.masked ? 'Personal data (name, mobile, address) will be masked in the file, as on screen (AR-03).' : 'This file will contain personal data in clear. Store it safely; the download is logged.'} Filters follow your current scope.</div>
    {err && <div className="ban err" role="alert" style={{ maxWidth: 760 }}>{err}</div>}
    <div style={{ display: 'flex', gap: 8 }}><Button size="small" disabled={!allowed || busy} onClick={submit} data-testid="export-submit">Queue export</Button><button className="btn btn-secondary" onClick={() => nav('/reports/exports')}>Export centre</button></div>
    <h2 className="hub-h" style={{ marginTop: 20 }}>Your recent exports</h2>
    <DataTable rows={data.data} pageSize={5} empty="No exports yet." columns={[{ key: 'id', label: 'ID' }, { key: 'source', label: 'What', render: (r: any) => r.full ? 'Full ULB export' : r.source }, { key: 'requested', label: 'Requested', render: (r: any) => fmtDateTime(r.requested) }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status} label={r.status === 'running' ? `Running ${r.progress} %` : undefined} /> }]} />
  </Page>
}

/** SHR-07 Dashboard share link (TP-52): uptime and supply tiles, read-only, expiring, revocable, audited. */
export function ShareLinkPage({ screen }: { screen: Screen }) {
  useRev(); const { user, perms } = useSession(); const can = ['SA', 'PA', 'UA'].includes(user?.role || '')
  const links = store<any[]>('share_links', () => [{ id: 'SHL-0003', dash: 'ULB dashboard · Jhansi', tiles: 'Uptime, supply hours', by: 'Ravi Sharma (UA)', at: new Date(Date.UTC(2026, 11, 8, 5, 0)).toISOString(), until: new Date(Date.UTC(2026, 11, 15, 5, 0)).toISOString(), state: 'active', views: 14 }])
  const [f, setF] = useState({ dash: 'ULB dashboard · Jhansi', days: 7, pdf: true })
  const create = () => { const id = 'SHL-' + String(links.length + 4).padStart(4, '0'); links.unshift({ id, dash: f.dash, tiles: 'Uptime, supply hours' + (f.pdf ? ', PDF' : ''), by: `${user!.name} (${user!.role})`, at: new Date(now()).toISOString(), until: new Date(now() + f.days * 86400e3).toISOString(), state: 'active', views: 0 }); persist(); audit(user!, 'share.create', id, `${f.dash} · ${f.days} days`); toast.success('Link created', { description: `https://wms.umpesl.in/s/${id.toLowerCase()} · read only, no personal data` }) }
  const revoke = (id: string) => { const l = links.find(x => x.id === id); l.state = 'revoked'; persist(); audit(user!, 'share.revoke', id, 'revoked'); toast.success('Link revoked') }
  return <Page id={screen.id} title="Share dashboard" sub="A read-only link with uptime and supply tiles for people without an account. No personal data, no NRW for public links; it expires and can be revoked (TP-52).">
    {can ? <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 16 }}>
      <label className="fld"><span>Dashboard</span><select className="inp" value={f.dash} onChange={e => setF({ ...f, dash: e.target.value })}>{['ULB dashboard · Jhansi', 'Executive dashboard', 'Water quality · Jhansi'].map(x => <option key={x}>{x}</option>)}</select></label>
      <label className="fld"><span>Expires after</span><select className="inp" value={f.days} onChange={e => setF({ ...f, days: +e.target.value })}>{[1, 7, 30].map(d => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}</select></label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={f.pdf} onChange={e => setF({ ...f, pdf: e.target.checked })} /> Allow PDF download</label>
      <Button size="small" onClick={create}>Create link</Button></div> : <div className="ban info" style={{ marginBottom: 12 }}>Only admins create share links. You can see the links that exist.</div>}
    <DataTable rows={links} columns={[{ key: 'id', label: 'ID' }, { key: 'dash', label: 'Dashboard' }, { key: 'tiles', label: 'Shows' }, { key: 'by', label: 'Created by' }, { key: 'until', label: 'Expires', render: (r: any) => fmtDateTime(r.until) }, { key: 'views', label: 'Views' },
      { key: 'state', label: 'State', render: (r: any) => <Status v={r.state === 'active' && Date.parse(r.until) < now() ? 'expired' : r.state} /> },
      { key: 'x', label: '', render: (r: any) => can && r.state === 'active' && <button className="lnk" onClick={() => revoke(r.id)}>Revoke</button> }]} />
    {perms?.nrw === false && <p className="subtle">NRW tiles are never offered in share links.</p>}
  </Page>
}

/** SHR-08 "Submitted for approval" state and pending-change banner (M1-12, CA-11). */
export function PendingChangePage({ screen }: { screen: Screen }) {
  useRev(); const nav = useNavigate(); const { user } = useSession()
  const pend = getDB().approvals.filter(a => a.status === 'pending')
  return <Page id={screen.id} title="Pending changes" sub="A change that needs a checker is saved as “Submitted for approval”. The page shows a banner; the current values stay in force until a checker approves (M1-12, CA-11)."
    banner={pend.length ? <div className="ban warn" style={{ margin: '12px 24px 0' }}>{pend.length} change{pend.length > 1 ? 's are' : ' is'} waiting for approval. Current values stay in force until then.</div> : undefined}>
    <DataTable rows={pend} onRow={() => nav('/approvals')} empty="Nothing is waiting for approval in your scope." columns={[{ key: 'id', label: 'Request' }, { key: 'title', label: 'Change', wrap: true } as any, { key: 'maker_name', label: 'Submitted by' }, { key: 'created_at', label: 'Submitted', render: (r: any) => fmtDateTime(r.created_at) },
      { key: 'expires_at', label: 'Expires', render: (r: any) => r.expires_at ? fmtDateTime(r.expires_at) : '—' }, { key: 'who', label: 'Checker', render: (r: any) => r.maker_id === user?.id ? <span className="subtle">Not you (maker)</span> : 'You or another admin' }]} />
    <p className="subtle" style={{ fontSize: 12 }}>The maker cannot approve their own change. Approvals expire after 72 h by default, or a custom duration or date (OP-14).</p>
  </Page>
}

/** SHR-10 / SHR-11 / SHR-12 Error and maintenance states (AR-01, AV-03). */
export function ErrorStatesPage({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const def = screen.id === 'SHR-11' ? '404' : screen.id === 'SHR-12' ? '5xx' : '403'; const [tab, setTab] = useState(def); const [e, setE] = useState<any>(null); const [busy, setBusy] = useState(false)
  useEffect(() => setTab(def), [def])
  const tryFail = async () => { setBusy(true); setE(null); await setFlags({ inject_error: true }); try { await api('/admin/wms/alarms') } catch (x: any) { setE(x) } finally { setBusy(false) } }
  const retry = async () => { setE(null); try { await api('/admin/wms/alarms'); toast.success('Loaded again') } catch (x: any) { setE(x) } }
  const up = [99.82, 99.61, 99.9, 99.47, 99.71]; const months = ['08-2026', '09-2026', '10-2026', '11-2026', '12-2026 (to date)']
  return <Page id={screen.id} title="Error and maintenance states" sub="The same pattern on every page: what happened, what you can do, and a request ID for support.">
    <div role="tablist" className="seg" style={{ display: 'flex', gap: 6, marginBottom: 16 }}>{[['403', 'No permission (403)'], ['404', 'Not found (404)'], ['5xx', 'Service unavailable (5xx)']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === '403' && <div className="card" style={{ padding: 24, maxWidth: 640 }}><b>Access denied (403)</b><p>You don’t have permission to open this page with your role or scope. Ask your Project Admin for access.</p>
      <p className="subtle">Data from another project or ULB is never sent to the browser; the server refuses it (AR-01).</p><button className="btn btn-secondary" onClick={() => nav('/dashboard')}>Go to dashboard</button></div>}
    {tab === '404' && <div className="card" style={{ padding: 24, maxWidth: 640 }}><b>Page not found (404)</b><p>The link may be old, or the record was moved to the recycle bin.</p>
      <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-secondary" onClick={() => nav('/dashboard')}>Go to dashboard</button><button className="btn btn-secondary" onClick={() => nav('/settings/recycle-bin')}>Open recycle bin</button></div></div>}
    {tab === '5xx' && <div style={{ maxWidth: 760 }}>
      <div className="card" style={{ padding: 24 }}><b>Service unavailable</b><p>Something went wrong on our side. Your data is safe. Try again; if it keeps failing, give support the request ID.</p>
        <Button size="small" variant="secondary" disabled={busy} onClick={tryFail} data-testid="try-5xx">Make the next call fail</Button>
        {e && <div style={{ marginTop: 12 }}><ErrorBanner e={e} onRetry={retry} /></div>}</div>
      <h2 className="hub-h" style={{ marginTop: 20 }}>Availability (AV-03 target 99.5 % a month, excluding agreed maintenance)</h2>
      <DataTable rows={months.map((m, i) => ({ m, v: up[i] }))} columns={[{ key: 'm', label: 'Month' }, { key: 'v', label: 'Availability', render: (r: any) => r.v.toFixed(2) + ' %' }, { key: 's', label: 'Target', render: (r: any) => <Status v={r.v >= 99.5 ? 'ok' : 'breach'} label={r.v >= 99.5 ? 'Met' : 'Missed'} /> }]} />
      <div className="ban info" style={{ marginTop: 12 }}>Planned maintenance: 21-12-2026 01:00–03:00 IST. A banner shows on every page 48 h before.</div></div>}
  </Page>
}

/** SHR-14 Help link pattern: every page header has a “?” that opens help for that screen. */
const HELP: [string, string, string][] = [
  ['Alarms', '/alarms', 'Acknowledge an alarm, add a note, and see who was notified. Field Engineers see alarms but cannot acknowledge (AR-06).'],
  ['Water balance', '/water-balance', 'How system input, billed and unbilled volumes give NRW for a DMA or Sub-DMA, and why a period can be provisional.'],
  ['Thresholds', '/settings/thresholds', 'Every PRD 15.2 default, who changes it and how ULB overrides work. Changes go through approval.'],
  ['Meters', '/meters', 'Meter states, last read, battery and gateway; how gaps are filled from the meter buffer.'],
  ['Exports', '/reports/exports', 'Who may export, what is masked and where the file appears.'],
  ['GIS map', '/gis', 'Layers, filters, attribute table and network trace.'],
]
export function HelpLinksPage({ screen }: { screen: Screen }) {
  const [open, setOpen] = useState<string | null>(null); const nav = useNavigate(); const [q, setQ] = useState('')
  const rows = HELP.filter(h => !q || (h[0] + h[2]).toLowerCase().includes(q.toLowerCase())); const cur = HELP.find(h => h[0] === open)
  return <Page id={screen.id} title="Help" sub="Each page header has a help link that opens short help for that page, in English or Hindi, without leaving the page.">
    <input className="inp" aria-label="Search help" placeholder="Search help" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 360, marginBottom: 12 }} />
    <DataTable rows={rows.map(([t, to, d]) => ({ t, to, d }))} rowKey={(r: any) => r.t} empty="No help topic matches." columns={[{ key: 't', label: 'Page' }, { key: 'd', label: 'Help', wrap: true } as any,
      { key: 'h', label: '', render: (r: any) => <span style={{ display: 'flex', gap: 8 }}><button className="lnk" aria-label={`Help for ${r.t}`} onClick={() => setOpen(r.t)}>? Help</button><button className="lnk" onClick={() => nav(r.to)}>Open page</button></span> }]} />
    {cur && <div className="ov" role="dialog" aria-modal="true" aria-labelledby="help-t"><div className="dim" onClick={() => setOpen(null)} /><div className="prm"><div className="pb"><b id="help-t">Help · {cur[0]}</b><p>{cur[2]}</p><p className="subtle">Contact: your ULB Admin, or support with the request ID shown on any error.</p></div>
      <div className="of" style={{ border: 0 }}><button className="btn btn-secondary" onClick={() => nav(cur[1])}>Open {cur[0]}</button><button className="btn btn-primary" autoFocus onClick={() => setOpen(null)}>Close</button></div></div></div>}
  </Page>
}
