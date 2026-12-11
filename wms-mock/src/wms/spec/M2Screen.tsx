// Module 2 Final UI page states, rendered by the ported prototype engine inside the React shell.
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { createM2Engine } from './generated/m2engine.js'
import { M2DATA, Screen, m2PageForPath, m2Route, byId, SCREENS } from './registry'
import { showToast } from './SpecScreen'
import { useUi } from '../lib/ui-state'
import { now } from '@mock/db'
import { tagById, valueAt, ageAt } from '@mock/telemetry'

export function M2Screen({ screen }: { screen: Screen }) {
  const ref = useRef<HTMLDivElement>(null); const eng = useRef<any>(null)
  const loc = useLocation(); const nav = useNavigate(); const u = useUi()
  useEffect(() => {
    if (!ref.current) return
    eng.current = createM2Engine(ref.current, M2DATA, {
      toast: (m: string) => showToast(m, 'success'),
      go: (page: string, p?: string, mode?: string) => { if (byId.has(page)) nav(byId.get(page)!.route); else nav(m2Route(page, p, mode)) },
      dataMode: () => u.dataMode,
      // Mock clock + deterministic telemetry (same values the SCADA API serves)
      now,
      reading: (id: string) => { const t = tagById.get(id); if (!t) return null; const ms = now(); return { value: valueAt(t, ms), age_s: ageAt(t, ms) } },
    })
    return () => eng.current?.destroy()
  }, [])
  useEffect(() => {
    const m = m2PageForPath(loc.pathname); const q = new URLSearchParams(loc.search)
    const st: any = { page: m?.page || screen.m2page, p: m?.param || null, tabs: {} }
    q.forEach((v, k) => { if (k.startsWith('tab.')) st.tabs[k.slice(4)] = v; else if (k === 'step') st.step = +v; else if (k === 'llg' || k === 'ghost') st[k] = 1; else st[k] = v })
    if (u.pageState !== 'live' && !q.get('pst')) st.pst = u.pageState
    if (!q.get('data')) st.data = u.dataMode
    eng.current?.setState(st)
  }, [loc.pathname, loc.search, u.pageState, u.dataMode])
  return <div ref={ref} className="m2-root" data-screen-id={screen.id} style={{ display: 'contents' }} />
}
