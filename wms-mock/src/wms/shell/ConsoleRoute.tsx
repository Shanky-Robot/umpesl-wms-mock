import { projectOfNode } from '@mock/projects'
// Resolves the console URL to a v1.2 screen, applies role / scope access (403) and renders it.
import { Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import { screenFor } from '../spec/registry'
import { SpecScreen } from '../spec/SpecScreen'
import { M2Screen } from '../spec/M2Screen'
import { useSession } from '../auth/session'
import { Forbidden, NotFound } from './ErrorPages'
import { ScreenIdBadge } from './ScreenIdBadge'
import { M2_NAV, NRW_KEYS } from '@mock/access'
import { REACT_SCREENS } from '../modules/registry'

export function ConsoleRoute() {
  const loc = useLocation(); const { perms, user } = useSession()
  const s = screenFor(loc.pathname, loc.search)
  if (!s || s.channel !== 'console') return <NotFound />
  const key = s.m2page ? M2_NAV[s.m2page] : s.nav
  const lvl = key ? perms?.menus[key] ?? 'V' : 'V'
  // S2-08 (hand-off v1.1): the builder needs edit rights on diagrams (SA, DE; PA by decision 12-12-2026); viewers open published diagrams only.
  if (lvl === '-' || (s.m2page === 'builder' && lvl !== 'E') || (NRW_KEYS.has(key) && !perms?.nrw)) return <><Forbidden what={s.title} /><ScreenIdBadge screen={s} /></>
  // ULB isolation: a ULB-scoped user opening another ULB's record by URL.
  const ulbParam = new URLSearchParams(loc.search).get('ulb')
  if (ulbParam && user && !user.scope.some(x => x.includes(ulbParam) || (x.startsWith('prj_') && projectOfNode('ulb_' + ulbParam.replace(/^ulb_/, '')) === x))) return <Forbidden what={`records of ${ulbParam.toUpperCase()}`} />
  const R = REACT_SCREENS[s.id]
  const proposed = s.phase === 'Proposed' ? <div className="ban warn proposed-pill" role="note">Proposed · not in the Phase 1 MVP baseline. Shown for review only; its API is marked Proposed in SRS v1.3.</div> : null
  return (<>{proposed}{R ? <Suspense fallback={<div className="pg" aria-busy="true" style={{ padding: 24 }}>Loading…</div>}><R screen={s} /></Suspense> : s.m2page ? <M2Screen screen={s} /> : <SpecScreen screen={s} />}<ScreenIdBadge screen={s} /></>)
}
