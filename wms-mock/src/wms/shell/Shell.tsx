import React, { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { DropdownMenu, Drawer, Badge, Button, Tooltip, toast, Popover, Text } from '@medusajs/ui'
import { M2DATA, NAV_ROUTE, screenFor, SCREENS } from '../spec/registry'
import { KitIcon } from './icons'
import { useSession } from '../auth/session'
import { useUi, ui } from '../lib/ui-state'
import { EXP_KEYS, NRW_KEYS, PHASE2_ITEMS, M2_NAV } from '@mock/access'
import { ScopePicker } from './ScopePicker'
import { SearchPalette } from './SearchPalette'
import { api } from '../lib/api'
import { fmtDateTime } from '../lib/format'
import { getDB } from '@mock/db'
import { IdleWarning } from './IdleWarning'

const PARENT: Record<string, string> = { site: 'live', plant: 'live', 'site-detail': 'sites', builder: 'diagrams', dwg: 'diagrams' }

export function useActiveNav() {
  const loc = useLocation()
  return useMemo(() => {
    const s = screenFor(loc.pathname, loc.search)
    if (!s) return { key: '', settings: loc.pathname.startsWith('/settings'), screen: undefined }
    const key = s.m2page ? (PARENT[s.m2page] || s.m2page) : s.nav
    return { key, settings: s.side === 'settings', screen: s }
  }, [loc.pathname, loc.search])
}

function Sidebar() {
  const { user, perms, scope } = useSession()
  const nav = useNavigate()
  const { key, settings } = useActiveNav()
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const expOn = !!getDB().flags.expansion[scope.ulb || 'ulb_jhs']
  const groups: [string, [string, string, string?, number?][]][] = settings ? M2DATA.NAVSET : M2DATA.NAVMAIN
  const lvl = (k: string) => perms?.menus[k] || '-'
  const item = ([id, label, icon, exp]: [string, string, string?, number?]) => {
    if (!id) return (
      <Tooltip key={label} content="Not in Phase 1"><div className="sb-it dis" aria-disabled="true" tabIndex={0}>{icon && <KitIcon name={icon} />}{label}<span className="exptag" style={{ background: 'var(--bg-component)', color: 'var(--fg-muted)', borderColor: 'var(--border-base)' }}>Ph 2</span></div></Tooltip>)
    if (lvl(id) === '-') return null
    if (NRW_KEYS.has(id) && !perms?.nrw) return null
    const isExp = !!exp || EXP_KEYS.has(id)
    const go = () => { if (isExp && !expOn) { toast.info('Expansion is off for this ULB', { description: 'Turn it on in Demo controls › Feature flags, or pick Jhansi / Lakhimpur.' }); return } nav(NAV_ROUTE[id] || '/') }
    return (
      <div key={id} role="link" tabIndex={0} className={'sb-it ' + (key === id ? 'on' : '')} onClick={go} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && go()} data-menu={id}>
        {icon && <KitIcon name={icon} />}{label}{isExp && <span className="exptag">EXP</span>}{lvl(id) === 'V' && <span className="sr-only">(view only)</span>}
      </div>)
  }
  const visibleGroups = groups.map(([g, items]) => [g, items, items.map(item).filter(Boolean)] as const).filter(([, , els]) => els.length)
  const userBlock = (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild><button className="sb-user" style={{ width: '100%', background: 'none', border: 0, borderTop: '1px solid var(--border-base)', textAlign: 'left', cursor: 'pointer', color: 'inherit' }} data-testid="user-menu"><span className="u">{user?.name[0]}</span><b>{user?.name}</b><KitIcon name="EllipsisHorizontal" /></button></DropdownMenu.Trigger>
      <UserMenuContent />
    </DropdownMenu>)
  if (settings) return (
    <aside className="sb" aria-label="Settings menu">
      <div className="sb-back" role="link" tabIndex={0} onClick={() => nav(NAV_ROUTE.dash)} onKeyDown={e => e.key === 'Enter' && nav(NAV_ROUTE.dash)}><KitIcon name="ArrowLeft" />Settings</div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {visibleGroups.map(([g, items, els]) => { const has = items.some(x => x[0] === key); const isOpen = open[g] ?? has; return (
          <div className="sb-sec" key={g}><div className="sb-grp col" role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g]: !isOpen })} onKeyDown={e => e.key === 'Enter' && setOpen({ ...open, [g]: !isOpen })}>{g}<span className="gi">{isOpen ? '—' : '+'}</span></div>{isOpen && els}</div>) })}
      </div>
      {userBlock}
    </aside>)
  const anyActive = groups.some(([, items]) => items.some(x => x[0] === key))
  return (
    <aside className="sb" aria-label="Main menu">
      <ProjectSwitcher />
      <div className="sb-sec"><div className={'sb-it ' + (key === 'inbox' ? 'on' : '')} role="link" tabIndex={0} onClick={() => nav('/inbox')}><KitIcon name="InboxSolid" />Inbox<InboxCount /></div></div>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        {visibleGroups.map(([g, items, els], k) => { const has = items.some(x => x[0] === key); const isOpen = open[g] ?? (has || (!anyActive && k < 3)); return (
          <div className="sb-sec" key={g}><div className="sb-grp col" role="button" tabIndex={0} aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g]: !isOpen })} onKeyDown={e => e.key === 'Enter' && setOpen({ ...open, [g]: !isOpen })}>{g}<span className="gi">{isOpen ? '—' : '+'}</span></div>{isOpen && els}</div>) })}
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
  const { user } = useSession()
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild><div className="sb-proj" role="button" tabIndex={0} aria-label="Project switcher"><span className="sb-av">UA</span><div><b>UMPESL AMRUT 2.0</b><small>Live · UMPESL-run</small></div></div></DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        <DropdownMenu.Label>Projects you can open</DropdownMenu.Label>
        <DropdownMenu.Item onClick={() => toast.success('UMPESL AMRUT 2.0 is already open')}>UMPESL AMRUT 2.0 · UMP <Badge size="2xsmall" color="green" className="ml-2">Live</Badge></DropdownMenu.Item>
        <DropdownMenu.Item disabled>UPJN Demo (sandbox) · Not in Phase 1</DropdownMenu.Item>
        {user?.role === 'SA' && <><DropdownMenu.Separator /><DropdownMenu.Item onClick={() => document.dispatchEvent(new CustomEvent('wms-nav', { detail: '/settings/projects/web-m1-26' }))}>+ New project (onboarding wizard)</DropdownMenu.Item></>}
      </DropdownMenu.Content>
    </DropdownMenu>)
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
      <DropdownMenu.Item onClick={() => nav('/__screens')}>Screen index (271)</DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onClick={async () => { await signOut(); nav('/login'); toast.success('Signed out') }}>Sign out</DropdownMenu.Item>
    </DropdownMenu.Content>)
}

function Topbar() {
  const [inbox, setInbox] = useState(false)
  const [notes, setNotes] = useState<any[]>([])
  const [unread, setUnread] = useState(0)
  const nav = useNavigate(); const u = useUi()
  const load = () => api('/admin/wms/notifications').then(r => { setNotes(r.data); setUnread(r.unread) }).catch(() => {})
  useEffect(() => { load() }, [])
  return (
    <div className="tb" role="banner">
      <button className="tg" aria-label="Toggle sidebar" style={{ background: 'none', border: 0, cursor: 'pointer' }} onClick={() => ui.set({ sidebar: !u.sidebar })}><KitIcon name="SidebarLeft" /></button>
      <ScopePicker />
      <span className="sp" />
      <SearchPalette />
      <Popover>
        <Popover.Trigger asChild><button aria-label="Help" className="tg" style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 14 }}>?</button></Popover.Trigger>
        <Popover.Content className="w-[300px] p-3"><Text size="small" weight="plus">Help</Text><Text size="small" className="text-ui-fg-subtle mt-1">This is a clickable mock with demo data (Jhansi, 08–09 Dec 2026). Every screen carries its v1.2 screen ID; turn on “Show screen IDs” in the user menu. Guided tours are under Flows.</Text><div className="mt-2 flex gap-2"><Button size="small" variant="secondary" onClick={() => nav('/__flows')}>Flows and tours</Button><Button size="small" variant="secondary" onClick={() => nav('/__screens')}>Screen index</Button></div></Popover.Content>
      </Popover>
      <button className="tg" aria-label={`Notifications, ${unread} unread`} style={{ background: 'none', border: 0, cursor: 'pointer', position: 'relative' }} onClick={() => { setInbox(true); load() }} data-testid="bell"><KitIcon name="BellAlert" />{unread > 0 && <span style={{ position: 'absolute', top: -4, right: -6, fontSize: 10, background: 'var(--tag-red-icon)', color: '#fff', borderRadius: 8, padding: '0 4px' }}>{unread}</span>}</button>
      <Drawer open={inbox} onOpenChange={setInbox}>
        <Drawer.Content>
          <Drawer.Header><Drawer.Title>Notifications</Drawer.Title></Drawer.Header>
          <Drawer.Body className="flex flex-col gap-2 overflow-y-auto">
            {notes.length === 0 && <Text size="small" className="text-ui-fg-subtle">No notifications.</Text>}
            {notes.map(n => (
              <button key={n.id} className="text-left rounded-md border border-ui-border-base p-3 hover:bg-ui-bg-base-hover" onClick={async () => { await api(`/admin/wms/notifications/${n.id}/read`, { method: 'POST' }); setInbox(false); if (n.link) nav(n.link); load() }}>
                <div className="flex items-center gap-2"><Badge size="2xsmall" color={n.kind === 'alarm' ? 'red' : n.kind === 'approval' ? 'blue' : n.kind === 'complaint' ? 'orange' : 'grey'}>{n.kind}</Badge>{!n.read && <Badge size="2xsmall" color="purple">New</Badge>}<span className="txt-compact-xsmall text-ui-fg-subtle ml-auto">{fmtDateTime(n.at)}</span></div>
                <Text size="small" weight="plus" className="mt-1">{n.title}</Text><Text size="small" className="text-ui-fg-subtle">{n.body}</Text>
              </button>))}
          </Drawer.Body>
          <Drawer.Footer><Button variant="secondary" onClick={async () => { await api('/admin/wms/notifications/all/read', { method: 'POST' }); load(); toast.success('All marked as read') }}>Mark all read</Button><Button onClick={() => { setInbox(false); nav('/inbox') }}>Open Inbox</Button></Drawer.Footer>
        </Drawer.Content>
      </Drawer>
    </div>)
}

export function Shell({ children }: { children: React.ReactNode }) {
  const u = useUi(); const { user } = useSession()
  const nav = useNavigate()
  useEffect(() => { const f = (e: Event) => nav((e as CustomEvent).detail); document.addEventListener('wms-nav', f); return () => document.removeEventListener('wms-nav', f) }, [nav])
  return (
    <div className="v12"><div className="app">
      {u.sidebar && <Sidebar />}
      <div className="mn">
        <Topbar />
        {user?.role === 'SUP' && <div className="ban warn" role="status" style={{ margin: '8px 24px 0' }}>Support access · ticket {user.support_ticket} · read-only · expires {fmtDateTime(user.support_expires_at!)}</div>}
        {children}
      </div>
      <IdleWarning />
    </div></div>)
}
