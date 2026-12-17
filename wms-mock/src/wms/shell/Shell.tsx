import React, { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { DropdownMenu, Drawer, Badge, Button, Tooltip, toast, Popover, Text } from '@medusajs/ui'
import { M2DATA, NAV_ROUTE, screenFor, SCREENS, V13_GROUP_CODE } from '../spec/registry'
import { KitIcon } from './icons'
import { useSession } from '../auth/session'
import { useUi, ui } from '../lib/ui-state'
import { EXP_KEYS, NRW_KEYS, PHASE2_ITEMS, M2_NAV } from '@mock/access'
import { ScopePicker } from './ScopePicker'
import { SearchPalette } from './SearchPalette'
import { DemoTools } from './UatGuide'
import { HeaderStatus, PhaseBadge, Countdown } from './HeaderStatus'
import { api } from '../lib/api'
import { fmtDateTime } from '../lib/format'
import { getDB } from '@mock/db'
import { IdleWarning } from './IdleWarning'
import { projects, projectById, saReadOnly, expFeaturesOn } from '@mock/projects'
import { onDB as getDBListen, now } from '@mock/db'
import { ScopeLogo } from '../brand/Logo'
import { NotesPanel } from './NotesPanel'
import { TagDrawer } from '../modules/graphs/InstrumentGraphs'
// Module codes shown in the menu (prompt v1.2 §9.2: GIS, HYD and DTW replace GHM; Proposed).
const MOD_CODE: Record<string, string> = { map: 'GIS', hyd: 'HYD', uploads: 'GIS', layers: 'GIS', hydmodels: 'HYD', simdefaults: 'HYD', calset: 'HYD', twinset: 'DTW' }
const GROUP_CODE: Record<string, string> = { 'Digital Twin': 'DTW', GIS: 'GIS', 'Hydraulic model': 'HYD' }
import { DataLiveBanner } from './DataLiveBanner'
import { AdminAdd } from './AdminAdd'
import { relabel, relabelPairs } from '../lib/levels'
import { Icon, type IconName } from '../ui/Icon'

const PARENT: Record<string, string> = { site: 'live', plant: 'live', 'site-detail': 'sites', builder: 'diagrams', dwg: 'diagrams' }

const NOTIF_KINDS: [string, string][] = [['all', 'All'], ['alarm', 'Alarms'], ['approval', 'Approvals'], ['assignment', 'Assignments'], ['complaint', 'Complaints'], ['sa_change', 'Super Admin changes'], ['system', 'System']]
const NOTIF_LABEL: Record<string, string> = Object.fromEntries(NOTIF_KINDS)

export function useActiveNav() {
  const loc = useLocation()
  return useMemo(() => {
    const s = screenFor(loc.pathname, loc.search)
    if (!s && loc.pathname === '/inbox') return { key: 'inbox', settings: false, screen: undefined }
    if (!s) return { key: '', settings: loc.pathname.startsWith('/settings'), screen: undefined }
    let key = s.m2page ? (PARENT[s.m2page] || s.m2page) : s.nav
    // One screen, two menu places (prompt v1.2 §9.3): the .inp tab of uploads and the calibration tab of model settings.
    if (s.id === 'WEB-M4-05' && /tab=inp/.test(loc.search)) key = 'hydmodels'
    if (s.id === 'ADD-06' && /tab=cal/.test(loc.search)) key = 'calset'
    if (loc.pathname === '/inbox') key = 'inbox'
    // v1.3 (D-49): a page that is itself a menu item lights that item, not the parent it opens from (e.g. Meter health under Meters).
    const here = loc.pathname + loc.search; const own = Object.entries(NAV_ROUTE).find(([k, r]) => r === here && k !== key) || (!loc.search ? Object.entries(NAV_ROUTE).find(([k, r]) => r === loc.pathname && k !== key && !NAV_ROUTE[key]?.startsWith(loc.pathname + '?')) : undefined)
    if (own && NAV_ROUTE[key] !== here) key = own[0]
    return { key, settings: s.side === 'settings', screen: s }
  }, [loc.pathname, loc.search])
}

/** v1.5: Figma group icons (Material Symbols); the v1.3 grouping and names stay (D-83). */
function groupIcon(g: string): IconName {
  const n = g.replace(/^\d+ · /, '').toLowerCase()
  return /general/.test(n) ? 'tune' : /project/.test(n) ? 'folder_open' : /access/.test(n) ? 'shield_person' : /notif/.test(n) ? 'notifications' : /scada/.test(n) ? 'schema' : /gis|model|map/.test(n) ? 'map'
    : /bill|meter/.test(n) ? 'receipt_long' : /consumer/.test(n) ? 'group' : /operation/.test(n) ? 'engineering' : /monitor|log/.test(n) ? 'monitoring' : /citizen|portal/.test(n) ? 'public' : /data/.test(n) ? 'database' : 'settings'
}
function Sidebar() {
  const { user, perms, scope } = useSession()
  const nav = useNavigate()
  const { key, settings } = useActiveNav()
  // v1.3 §2: the sidebar remembers which groups are open (per menu side) and keeps the active item in view.
  const memKey = 'wms-mock-sb-open:' + (settings ? 'set' : 'main')
  const [open, setOpenRaw] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(memKey) || '{}') } catch { return {} } })
  useEffect(() => { try { setOpenRaw(JSON.parse(localStorage.getItem(memKey) || '{}')) } catch { setOpenRaw({}) } }, [memKey])
  const setOpen = (o: Record<string, boolean>) => { setOpenRaw(o); try { localStorage.setItem(memKey, JSON.stringify(o)) } catch { /* private mode */ } }
  useEffect(() => { const t = setTimeout(() => document.querySelector('.sb .sb-it.on')?.scrollIntoView({ block: 'nearest' }), 50); return () => clearTimeout(t) }, [key])
  const expOn = expFeaturesOn(scope.ulb || 'prj_ump')
  const groups: [string, [string, string, string?, number?][]][] = settings ? M2DATA.NAVSET : M2DATA.NAVMAIN
  const lvl = (k: string) => perms?.menus[k] || '-'
  const item = ([id, label, icon, exp]: [string, string, string?, number?]) => {
    if (!id) return (
      <Tooltip key={label} content="Not in Phase 1"><div className="sb-it dis" aria-disabled="true" tabIndex={0}>{icon && <KitIcon name={icon} />}{label}<span className="exptag" style={{ background: 'var(--bg-component)', color: 'var(--fg-muted)', borderColor: 'var(--border-base)' }}>Ph 2</span></div></Tooltip>)
    if (lvl(id) === '-') return null
    if (NRW_KEYS.has(id) && !perms?.nrw) return null
    const isExp = !!exp || EXP_KEYS.has(id)
    const go = () => { if (isExp && !expOn) { toast.info('EXP features are off for this project', { description: 'Phase 1 Expansion (milestone 6) is switched on project-wide by a feature flag (CA-07). Turn it on in Demo controls.' }); return } nav(NAV_ROUTE[id] || '/') }
    return (
      <div key={id} role="link" tabIndex={0} className={'sb-it ' + (key === id ? 'on' : '')} onClick={go} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && go()} data-menu={id}>
        {icon && <KitIcon name={icon} />}{label}{id === 'inbox' && <InboxCount />}{MOD_CODE[id] && <span className="mcode" title="Module code (prompt v1.2 §9, Proposed)">{MOD_CODE[id]}</span>}{isExp && <span className="exptag">EXP</span>}{lvl(id) === 'V' && <span className="sr-only">(view only)</span>}
      </div>)
  }
  const [q, setQ] = useState('')
  const hit = (label: string, g: string) => !settings || !q.trim() || label.toLowerCase().includes(q.trim().toLowerCase()) || g.toLowerCase().includes(q.trim().toLowerCase())
  const visibleGroups = groups.map(([g, items]) => [g, items, items.filter(x => hit(x[1], g)).map(item).filter(Boolean)] as const).filter(([, , els]) => els.length)
  const userBlock = (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild><button className="sb-user" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--border-base)', textAlign: 'left', cursor: 'pointer', color: 'inherit' }} data-testid="user-menu"><span className="u">{user?.name[0]}</span><b>{user?.name}</b><KitIcon name="EllipsisHorizontal" /></button></DropdownMenu.Trigger>
      <UserMenuContent />
    </DropdownMenu>)
  if (settings) return (
    <aside className="sb" aria-label="Settings menu">
      <div className="sb-back" role="link" tabIndex={0} onClick={() => nav(NAV_ROUTE.dash)} onKeyDown={e => e.key === 'Enter' && nav(NAV_ROUTE.dash)}><Icon name="arrow_back" size={18} />Settings</div>
      <div className="sb-find"><Icon name="search" size={16} /><input aria-label="Search settings" placeholder="Search settings" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Escape' && setQ('')} /></div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {visibleGroups.map(([g, items, els]) => { const has = items.some(x => x[0] === key); const isOpen = q.trim() ? true : open[g] ?? has; return (
          <div className="sb-sec" key={g}><div className="sb-grp col" title={V13_GROUP_CODE[g] ? `Module code ${V13_GROUP_CODE[g]}` : undefined} role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g]: !isOpen })} onKeyDown={e => e.key === 'Enter' && setOpen({ ...open, [g]: !isOpen })}><Icon name={groupIcon(g)} size={18} className="gic" />{g}{GROUP_CODE[g] && <span className="mcode">{GROUP_CODE[g]}</span>}<span className="gi" aria-hidden><Icon name={isOpen ? 'keyboard_arrow_down' : 'chevron_right'} size={16} /></span></div>{isOpen && <div className="sb-kids">{els}</div>}</div>) })}
        {!visibleGroups.length && <p className="sb-none">No settings match “{q}”.</p>}
      </div>
      {userBlock}
    </aside>)
  const anyActive = groups.some(([, items]) => items.some(x => x[0] === key))
  return (
    <aside className="sb" aria-label="Main menu">
      <ProjectSwitcher />
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {visibleGroups.map(([g, items, els], k) => { const has = items.some(x => x[0] === key); const isOpen = open[g] ?? (has || (!anyActive && k < 3)); return (
          <div className="sb-sec" key={g}><div className="sb-grp col" title={V13_GROUP_CODE[g] ? `Module code ${V13_GROUP_CODE[g]}` : undefined} role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g]: !isOpen })} onKeyDown={e => e.key === 'Enter' && setOpen({ ...open, [g]: !isOpen })}><Icon name={groupIcon(g)} size={18} className="gic" />{g}{GROUP_CODE[g] && <span className="mcode">{GROUP_CODE[g]}</span>}<span className="gi" aria-hidden><Icon name={isOpen ? 'keyboard_arrow_down' : 'chevron_right'} size={16} /></span></div>{isOpen && <div className="sb-kids">{els}</div>}</div>) })}
        {!visibleGroups.length && <p className="sb-none">No settings match “{q}”.</p>}
      </div>
      {perms && Object.keys(perms.menus).some(k => ['cfg', 'users', 'sources', 'audit', 'esc', 'log', 'uploads'].includes(k) && perms.menus[k] !== '-') &&
        <div className="sb-sec" style={{ border: 0, borderTop: '1px solid var(--border-base)' }}><div className="sb-it" role="link" tabIndex={0} onClick={() => nav(firstSettings(perms.menus))}><KitIcon name="CogSixTooth" />Settings</div></div>}
      {userBlock}
    </aside>)
}
function firstSettings(m: Record<string, string>) {
  for (const [, items] of M2DATA.NAVSET as [string, [string, string][]][]) for (const [id] of items) if (id && m[id] && m[id] !== '-') return NAV_ROUTE[id]
  return '/settings'
}
function InboxCount() {
  const [n, setN] = useState(0)
  useEffect(() => { let on = true; api('/admin/me/pending-approvals').then(r => on && setN(r.count)).catch(() => {}); return () => { on = false } }, [])
  return n ? <span className="exptag" style={{ background: 'var(--tag-blue-bg)', color: 'var(--tag-blue-text)', borderColor: 'var(--tag-blue-border)' }}>{n}</span> : null
}
function ProjectSwitcher() {
  const { user, project, switchProject, scope } = useSession(); const nav = useNavigate()
  const ps = projects(); const cur = ps.find(p => p.id === project)
  const mode = (p: any) => p.ownership === 'umpesl' ? 'UMPESL-run' : 'Client-owned'
  const state = (p: any) => p.status === 'live' ? 'Live' : p.status === 'setup' ? 'Setup' : 'Draft'
  const head = (<><span className="sb-logo"><ScopeLogo nodeId={scope.ulb || project} h={28} /></span><div><b>{cur?.name}</b><small>{cur && `${state(cur)} · ${mode(cur)}`} · <span className="demo-tag" title="Demo build: mock data only; nothing is sent to a real system">Demo</span></small></div></>)
  // Feedback 15-12-2026 (D-112): one logo only. CA-15: the header shows the logo of the current scope (ULB, else project, else platform).
  // Project Admin and everyone else: fixed project name, no switcher (BA §3.3).
  if (user?.role !== 'SA') return <div className="sb-proj is-fixed" aria-label={`Project: ${cur?.name}`} data-testid="project-fixed">{head}</div>
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild><div className="sb-proj" role="button" tabIndex={0} aria-label={`Project switcher: ${cur?.name}`} data-testid="project-switcher">{head}<KitIcon name="ChevronUpDown" /></div></DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="min-w-[300px]">
        <DropdownMenu.Label>Switch project (Super Admin)</DropdownMenu.Label>
        {ps.map(p => <DropdownMenu.Item key={p.id} disabled={p.status !== 'live'} onClick={async () => { if (p.id === project) return; await switchProject(p.id); nav('/dashboard'); toast.success(`Switched to ${p.name}`, { description: `${state(p)} · ${mode(p)}` }) }} data-project={p.id}>
          <span style={{ flex: 1 }}>{p.id === project ? '✓ ' : ''}{p.name} · {p.code}</span>
          <Badge size="2xsmall" color={p.status === 'live' ? 'green' : 'orange'} className="ml-2">{state(p)}</Badge><Badge size="2xsmall" color={p.ownership === 'umpesl' ? 'blue' : 'purple'} className="ml-1">{mode(p)}</Badge></DropdownMenu.Item>)}
        <DropdownMenu.Separator />
        <DropdownMenu.Item onClick={() => nav('/settings/projects')}>All projects (platform view)</DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => nav('/settings/projects/web-m1-26')}>+ New project (onboarding wizard)</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>)
}
/** Super Admin on a live project: read-only (client-owned, no grant), under a grant, or "changes are notified" (UMPESL-run). */
function AccessBanner() {
  const { user, project } = useSession(); const nav = useNavigate(); const [, setT] = useState(0)
  useEffect(() => getDBListen(() => setT(t => t + 1)), [])
  const p = projectById(project); if (!p || p.status !== 'live' || !user) return null
  if (user.role === 'SA') {
    if (saReadOnly(p, now())) return <div className="ban warn" role="status" data-testid="sa-banner" style={{ margin: '8px 24px 0' }}><b>Read-only:</b> {p.name} is client-owned and live. You can view, report and export; every change is refused until the Project Admin grants time-bound access (M1-16).{p.grant_request ? ` Request sent ${fmtDateTime(p.grant_request.at)}.` : ''} <button className="lnk" onClick={() => nav('/settings/project-access')}>{p.grant_request ? 'View request' : 'Ask for access'}</button></div>
    if (p.ownership === 'client' && p.sa_grant) return <div className="ban info" role="status" data-testid="sa-banner" style={{ margin: '8px 24px 0' }}><b>Write access granted</b> by {p.sa_grant.by} until {fmtDateTime(p.sa_grant.until)} ({(p.sa_grant as any).id}) · <Countdown until={p.sa_grant.until} /> · reason: {p.sa_grant.reason}. Every change is notified to the Project Admin and audited with the grant number.</div>
    return <div className="ban info" role="status" data-testid="sa-banner" style={{ margin: '8px 24px 0' }}>{p.name} is UMPESL-run: you keep write access, and every change you make is notified to the Project Admin and audited (AR-12).</div>
  }
  if (user.role === 'PA' && p.ownership === 'client' && p.grant_request && !p.sa_grant) return <div className="ban warn" role="status" style={{ margin: '8px 24px 0' }}><b>Super Admin asks for write access:</b> {p.grant_request.reason} <button className="lnk" onClick={() => nav('/settings/project-access')}>Review</button></div>
  return null
}
export function UserMenuContent() {
  const { user, signOut, switchRole } = useSession()
  const nav = useNavigate(); const u = useUi()
  const demo = getDB().users.filter(x => x.demo && !['locked', 'invite', 'suspended', 'sup.expired'].some(p => x.email.startsWith(p)))
  return (
    <DropdownMenu.Content align="start" side="top" className="min-w-[260px]">
      <DropdownMenu.Label>{user?.name} · {user?.role}<div className="txt-compact-xsmall text-ui-fg-subtle">{user?.email}</div></DropdownMenu.Label>
      <DropdownMenu.Item onClick={() => nav('/profile')}>My profile</DropdownMenu.Item>
      <DropdownMenu.SubMenu>
        <DropdownMenu.SubMenuTrigger>Theme: {u.theme}</DropdownMenu.SubMenuTrigger>
        <DropdownMenu.SubMenuContent>{(['light', 'dark', 'system'] as const).map(t => <DropdownMenu.Item key={t} onClick={() => ui.set({ theme: t })}>{t === u.theme ? '✓ ' : ''}{t[0].toUpperCase() + t.slice(1)}</DropdownMenu.Item>)}</DropdownMenu.SubMenuContent>
      </DropdownMenu.SubMenu>
      <DropdownMenu.SubMenu>
        <DropdownMenu.SubMenuTrigger>Switch role (demo)</DropdownMenu.SubMenuTrigger>
        <DropdownMenu.SubMenuContent>{demo.map(d => <DropdownMenu.Item key={d.id} onClick={async () => { await switchRole(d.email); nav('/dashboard'); toast.success(`Signed in as ${d.role} · ${d.name}`) }}>{d.id === user?.id ? '✓ ' : ''}{d.role} · {d.scope_label}</DropdownMenu.Item>)}</DropdownMenu.SubMenuContent>
      </DropdownMenu.SubMenu>
      <DropdownMenu.Item onClick={() => ui.set({ showIds: !u.showIds })}>{u.showIds ? '✓ ' : ''}Show screen IDs</DropdownMenu.Item>
      <DropdownMenu.Item onClick={() => nav('/__demo')}>Demo controls</DropdownMenu.Item>
      <DropdownMenu.Item onClick={() => nav('/__screens')}>Screen index ({SCREENS.length})</DropdownMenu.Item>
      <DropdownMenu.Item onClick={() => nav('/__checks')}>Acceptance checks</DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onClick={async () => { await signOut(); nav('/login'); toast.success('Signed out') }}>Sign out</DropdownMenu.Item>
    </DropdownMenu.Content>)
}

function Topbar() {
  const [inbox, setInbox] = useState(false)
  const [notes, setNotes] = useState<any[]>([])
  const [unread, setUnread] = useState(0)
  const nav = useNavigate(); const u = useUi()
  const [nk, setNk] = useState('all')
  const load = () => api('/admin/wms/notifications').then(r => { setNotes(r.data); setUnread(r.unread) }).catch(() => {})
  useEffect(() => { load() }, [])
  return (
    <div className="tb" role="banner">
      <button className="tg" aria-label="Toggle sidebar" style={{ background: 'none', border: 0, cursor: 'pointer' }} onClick={() => ui.set({ sidebar: !u.sidebar })}><KitIcon name="SidebarLeft" /></button>
      <ScopePicker />
      <span className="sp" />
      <SearchPalette />
      <button className={'tg np-toggle' + (u.notes ? ' on' : '')} aria-pressed={u.notes} aria-label="Screen notes" title="Screen notes: ID, phase, roles, requirements, disagreements" onClick={() => ui.set({ notes: !u.notes })} data-testid="notes-toggle">Notes</button>
      <Popover>
        <Popover.Trigger asChild><button aria-label="Help" className="tg" style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 14 }}>?</button></Popover.Trigger>
        <Popover.Content className="w-[340px] p-3"><Text size="small" weight="plus">Help</Text><Text size="small" className="text-ui-fg-subtle mt-1">This is a clickable mock with demo data (Jhansi, 08–09 Dec 2026). Every screen carries its v1.2 screen ID; turn on “Show screen IDs” in the user menu. Guided tours are under Flows.</Text>
          {/* One place that explains every badge used in the mock (UI-33). */}
          <div className="mt-2" aria-label="Badges"><Text size="small" weight="plus">Badges</Text>
            <dl className="badge-legend">
              <dt><span className="exptag">EXP</span></dt><dd>Phase 1 Expansion (milestone 6); switched on per project by a feature flag (CA-07).</dd>
              <dt><span className="exptag" style={{ background: 'var(--bg-component)', color: 'var(--fg-muted)', borderColor: 'var(--border-base)' }}>Ph 2</span> / Not in Phase 1</dt><dd>Phase 2: shown greyed, never usable.</dd>
              <dt><span className="proposed-badge">Proposed</span></dt><dd>Not in PRD v2.4.1; needs a change request.</dd>
              <dt><span className="bdg b-orange">Demo build</span></dt><dd>Mock data only; nothing is sent to a real system.</dd>
              <dt><span className="bdg b-grey">Read-only</span></dt><dd>Telemetry is never edited and no command is sent (SEC-01, SEC-19).</dd>
              <dt><span className="mcode">GIS</span> <span className="mcode">HYD</span> <span className="mcode">DTW</span></dt><dd>Module codes (Proposed).</dd>
            </dl></div><div className="mt-2 flex gap-2"><Button size="small" variant="secondary" onClick={() => nav('/__flows')}>Flows and tours</Button><Button size="small" variant="secondary" onClick={() => nav('/__screens')}>Screen index</Button></div></Popover.Content>
      </Popover>
      <button className="tg" aria-label={`Notifications, ${unread} unread`} style={{ background: 'none', border: 0, cursor: 'pointer', position: 'relative' }} onClick={() => { setInbox(true); load() }} data-testid="bell"><KitIcon name="BellAlert" />{unread > 0 && <span style={{ position: 'absolute', top: -4, right: -6, fontSize: 10, background: 'var(--tag-red-icon)', color: '#fff', borderRadius: 8, padding: '0 4px' }}>{unread}</span>}</button>
      <Drawer open={inbox} onOpenChange={setInbox}>
        <Drawer.Content>
          <Drawer.Header><Drawer.Title>Notifications</Drawer.Title></Drawer.Header>
          <Drawer.Body className="flex flex-col gap-2 overflow-y-auto">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter notifications" data-testid="notif-filters">{NOTIF_KINDS.map(([k, l]) => <button key={k} className={'fpill ' + (nk === k ? 'on' : '')} aria-pressed={nk === k} onClick={() => setNk(k)}>{l} ({k === 'all' ? notes.length : notes.filter(n => n.kind === k).length})</button>)}</div>
            {notes.filter(n => nk === 'all' || n.kind === nk).length === 0 && <Text size="small" className="text-ui-fg-subtle">No notifications.</Text>}
            {notes.filter(n => nk === 'all' || n.kind === nk).map(n => (
              <button key={n.id} className="text-left rounded-md border border-ui-border-base p-3 hover:bg-ui-bg-base-hover" onClick={async () => { await api(`/admin/wms/notifications/${n.id}/read`, { method: 'POST' }); setInbox(false); if (n.link) nav(n.link); load() }}>
                <div className="flex items-center gap-2"><Badge size="2xsmall" color={n.kind === 'alarm' ? 'red' : n.kind === 'approval' ? 'blue' : n.kind === 'complaint' ? 'orange' : n.kind === 'assignment' ? 'purple' : n.kind === 'sa_change' ? 'orange' : 'grey'}>{NOTIF_LABEL[n.kind] || n.kind}</Badge>{!n.read && <Badge size="2xsmall" color="purple">New</Badge>}<span className="txt-compact-xsmall text-ui-fg-subtle ml-auto">{fmtDateTime(n.at)}</span></div>
                <Text size="small" weight="plus" className="mt-1">{n.title}</Text><Text size="small" className="text-ui-fg-subtle">{n.body}</Text>
              </button>))}
          </Drawer.Body>
          <Drawer.Footer><Button variant="secondary" onClick={async () => { await api('/admin/wms/notifications/all/read', { method: 'POST' }); load(); toast.success('All marked as read') }}>Mark all read</Button><Button onClick={() => { setInbox(false); nav('/inbox') }}>Open Inbox</Button></Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </div>)
}

/** Applies the project's level labels to everything rendered in the console (v1.2 content and React pages alike). */
function useRelabel(project: string, epoch: number) {
  useEffect(() => {
    const pairs = relabelPairs(project); if (!pairs.length) return
    const root = document.querySelector('.v12 .mn'); if (!root) return
    let busy = false
    const run = () => { if (busy) return; busy = true; relabel(root, pairs); busy = false }
    run(); const mo = new MutationObserver(() => { mo.disconnect(); run(); mo.observe(root, { subtree: true, childList: true, characterData: true }) })
    mo.observe(root, { subtree: true, childList: true, characterData: true }); return () => mo.disconnect()
  }, [project, epoch])
}
/** v1.3 §2: breadcrumb Module › Page › Record on every console page (menu group › menu item › sub-page › record). */
function Crumbs() {
  const { key, screen } = useActiveNav(); const loc = useLocation()
  if (!key || !screen && key !== 'inbox') return null
  let grp = '', item = '', side = 'main'
  for (const [sd, gs] of [['main', M2DATA.NAVMAIN], ['set', M2DATA.NAVSET]] as [string, [string, [string, string][]][]][]) for (const [g, items] of gs) for (const it of items) if (it[0] === key) { grp = g; item = it[1]; side = sd }
  if (!grp) return null
  const landing = NAV_ROUTE[key]?.split('?')[0] === loc.pathname
  const rec = new URLSearchParams(loc.search).get('id') || (screen?.m2page && /^\/(scada|settings\/scada)\/(sites|plants|diagrams)\/([^/]+)/.exec(loc.pathname)?.[3]) || ''
  return (<div className="crumbs-row"><nav className="crumbs" aria-label="Breadcrumb"><ol>
    {side === 'set' && <li>Settings</li>}<li>{grp.replace(/^\d · /, '')}</li>
    <li>{landing && !rec ? <span aria-current="page">{item}</span> : <Link to={NAV_ROUTE[key]}>{item}</Link>}</li>
    {!landing && screen && <li>{rec ? <Link to={loc.pathname}>{screen.title.replace(/ [–-] .*$/, '')}</Link> : <span aria-current="page">{screen.title.replace(/ [–-] .*$/, '')}</span>}</li>}
    {rec && <li><span aria-current="page">{rec}</span></li>}
  </ol></nav>{side === 'main' && <AdminAdd navKey={key} />}</div>)
}
export function Shell({ children }: { children: React.ReactNode }) {
  const u = useUi(); const { user, epoch, project } = useSession()
  const nav = useNavigate()
  useRelabel(project, epoch)
  useEffect(() => { const f = (e: Event) => nav((e as CustomEvent).detail); document.addEventListener('wms-nav', f); return () => document.removeEventListener('wms-nav', f) }, [nav])
  // Phone (prompt §11): the sidebar is a drawer, closed by default and after each navigation.
  const loc = useLocation()
  useEffect(() => { if (window.innerWidth < 768 && ui.get().sidebar) ui.set({ sidebar: false }) }, [loc.pathname, loc.search])
  return (
    <div className="v12"><div className="app">
      {u.sidebar && <Sidebar />}{u.sidebar && <div className="sb-scrim" aria-hidden onClick={() => ui.set({ sidebar: false })} />}
      <div className="mn">
        <Topbar />
        {/* v1.8 (W-01): status strip under the top bar, always visible: Phase 1 badge, data-age badges, alarm counts. */}
        <div className="tb2" role="region" aria-label="Status"><PhaseBadge /><DemoTools /><span className="sp" /><HeaderStatus /></div>
        {user?.role === 'SUP' && <div className="ban warn" role="status" style={{ margin: '8px 24px 0' }}>Support access · ticket {user.support_ticket} · read-only · expires {fmtDateTime(user.support_expires_at!)}</div>}
        <AccessBanner />
        <DataLiveBanner />
        <div className="shell-body" key={epoch}><div className="shell-main"><Crumbs />{children}</div><NotesPanel /><TagDrawer /></div>
      </div>
      <IdleWarning />
    </div></div>)
}
