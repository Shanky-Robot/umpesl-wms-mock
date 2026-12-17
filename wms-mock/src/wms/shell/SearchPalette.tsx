// ⌘K search across sites, tags, alarms, complaints, local bodies and screens. Objects come from the
// scoped search API (TP-32), so nothing outside the user's project or scope is ever listed.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Kbd } from '@medusajs/ui'
import { SCREENS, menuIndex } from '../spec/registry'
import { KitIcon } from './icons'
import { useSession } from '../auth/session'
import { m2Route } from '../spec/registry'
import { api } from '../lib/api'

const JHS_OBJECTS = [
  { k: 'Site', l: 'TW-3 Lahargird', to: m2Route('site', 'TW3') }, { k: 'Site', l: 'OHT (Lahargird campus)', to: m2Route('site', 'OHT7') },
  { k: 'Site', l: 'CWR Lahargird', to: m2Route('site', 'CWR') }, { k: 'Plant', l: 'Jhansi WTP 225 MLD', to: m2Route('plant', 'WTP') },
  { k: 'Meter', l: 'RPL-JHS-0045121 · JHS/03/004512', to: '/meters/web-m3-02' }, { k: 'Consumer', l: 'JHS/03/004512', to: '/consumers/web-m1-34' },
]
export function SearchPalette() {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [i, setI] = useState(0)
  const nav = useNavigate(); const { perms } = useSession(); const inp = useRef<HTMLInputElement>(null)
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o) } if (e.key === 'Escape') setOpen(false) }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  useEffect(() => { if (open) { setQ(''); setI(0); setTimeout(() => inp.current?.focus(), 0) } }, [open])
  const [found, setFound] = useState<{ jhansi: boolean; results: { k: string; l: string; to: string }[] }>({ jhansi: false, results: [] })
  useEffect(() => { if (!open) return; let live = true
    const t = setTimeout(() => api<any>('/admin/wms/search?q=' + encodeURIComponent(q.trim())).then(r => { if (live && r && r.results) setFound(r) }).catch(() => {}), 120)
    return () => { live = false; clearTimeout(t) } }, [q, open])
  const res = useMemo(() => {
    const t = q.trim().toLowerCase()
    const toRoute = (to: string) => { if (to.startsWith('/')) return to; const [id, qs] = to.split('?'); const s = SCREENS.find(x => x.id === id); return s ? s.route.split('?')[0] + (qs ? '?' + qs : '') : '/' }
    const api = found.results.map(r => ({ ...r, to: toRoute(r.to) }))
    const fixed = found.jhansi ? JHS_OBJECTS : []
    if (!t) return [...fixed.slice(0, 3), ...api].slice(0, 6)
    const objs = [...fixed.filter(o => (o.k + ' ' + o.l).toLowerCase().includes(t)), ...api]
    const scr = SCREENS.filter(s => s.channel === 'console' && (s.id.toLowerCase().includes(t) || s.title.toLowerCase().includes(t)) && (!perms || !s.nav || (perms.menus[s.nav] ?? 'V') !== '-'))
      .slice(0, 8).map(s => ({ k: 'Screen ' + s.id, l: s.title, to: s.route }))
    const menu = menuIndex().filter(m => (perms?.menus[m.key] ?? 'V') !== '-' && [m.label, ...m.old].some(x => x.toLowerCase().includes(t)))
      .slice(0, 5).map(m => { const was = m.old.find(x => x.toLowerCase().includes(t) && !m.label.toLowerCase().includes(t)); return { k: 'Menu · ' + m.side, l: `${m.group} › ${m.label}${was ? ` (was “${was}”)` : ''}`, to: m.route } })
    return [...menu, ...objs, ...scr].slice(0, 12)
  }, [q, perms, found])
  const go = (to: string) => { setOpen(false); nav(to) }
  return (<>
    <button onClick={() => setOpen(true)} aria-label="Search (Ctrl or Cmd + K)" className="inp srch" style={{ width: 220, cursor: 'pointer', height: 30, display: 'flex', alignItems: 'center', gap: 6 }} data-testid="search"><KitIcon name="MagnifyingGlass" /><span className="ph" style={{ flex: 1, textAlign: 'left' }}>Search</span><Kbd>⌘K</Kbd></button>
    {open && <div className="ov" role="dialog" aria-modal="true" aria-label="Search" style={{ zIndex: 80 }}>
      <div className="dim" onClick={() => setOpen(false)} />
      <div className="prm" style={{ width: 560, top: 90, transform: 'translateX(-50%)', padding: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--border-base)' }}><KitIcon name="MagnifyingGlass" />
          <input ref={inp} value={q} onChange={e => { setQ(e.target.value); setI(0) }} onKeyDown={e => { if (e.key === 'ArrowDown') setI(x => Math.min(res.length - 1, x + 1)); if (e.key === 'ArrowUp') setI(x => Math.max(0, x - 1)); if (e.key === 'Enter' && res[i]) go(res[i].to) }}
            placeholder="Sites, tags, assets, consumers, alarms, tickets, screen IDs… (your scope only)" aria-label="Search text" style={{ flex: 1, border: 0, outline: 0, background: 'transparent', color: 'var(--fg-base)', fontSize: 14 }} /><Kbd>esc</Kbd></div>
        <div role="listbox" style={{ maxHeight: 380, overflowY: 'auto', padding: 6 }}>
          {res.length === 0 && <div style={{ padding: 16, color: 'var(--fg-muted)' }}>No results in your scope.</div>}
          {res.map((r, k) => <div key={r.k + r.l} role="option" aria-selected={k === i} onMouseEnter={() => setI(k)} onClick={() => go(r.to)} style={{ display: 'flex', gap: 10, padding: '8px 10px', borderRadius: 6, cursor: 'pointer', background: k === i ? 'var(--bg-component)' : 'transparent' }}><span className="bdg b-grey">{r.k}</span><span>{r.l}</span></div>)}
        </div>
      </div></div>}
  </>)
}
