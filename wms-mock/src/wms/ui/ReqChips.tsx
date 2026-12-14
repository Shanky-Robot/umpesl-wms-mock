// BA prompt v1.6 §4.2: requirement chips and phase badge in every page header. Each chip links to the Coverage page.
// React pages render <ReqChips>; v1.2 content and Module 2 engine pages get the same markup through injectReqChips().
import { Link } from 'react-router-dom'
import type { Screen } from '../spec/registry'
import { lookupId, formulaHref } from '../../requirements/registry'

const ID_RE = /\b(?:M[1-8]-\d{2}|CA-\d{2}|EN-\d{2}|TP-\d{2}|SEC-\d{2}|NFR-\d{2}|AR-\d{2}|AV-\d{2}|F-\d{2}|W-\d{2})\b/g
export const reqIds = (s?: Pick<Screen, 'reqs'>) => [...new Set((s?.reqs || '').match(ID_RE) || [])].slice(0, 8)
const phaseLabel = (p?: string) => !p || /^MVP/.test(p) ? null : /EXP|Expansion/i.test(p) ? 'EXP' : /Phase 2|P2/.test(p) ? 'Phase 2' : /Proposed/i.test(p) ? 'Proposed' : null
const covHref = (id: string) => /^F-\d{2}$/.test(id) ? formulaHref(id) : `/__coverage?q=${encodeURIComponent(id)}`
/** v1.6 §10.2: the chip reads its title and status from the requirement registry; an unknown ID is marked (reqs-unit U1 fails on it). */
const chipTitle = (id: string) => { const r = lookupId(id); return r ? `${id}: ${r.title}${r.status ? ' · ' + r.status : ''}` : `${id}: not in the requirement registry` }
const chipClass = (id: string) => 'req-chip' + (lookupId(id) ? '' : ' unknown')

export function ReqChips({ screen }: { screen?: Screen }) {
  const ids = reqIds(screen); const ph = phaseLabel(screen?.phase)
  if (!ids.length && !ph) return null
  return <div className="req-chips" aria-label="Requirements on this screen">
    {ph && <span className={'phase-badge ph-' + ph.replace(/\s/g, '').toLowerCase()} title={ph === 'EXP' ? 'Phase 1 Expansion' : ph}>{ph}</span>}
    {ids.map(id => <Link key={id} className={chipClass(id)} to={covHref(id)} title={chipTitle(id)} data-req={id}>{id}</Link>)}
  </div>
}
/** Same chips for HTML pages (v1.2 content, Module 2 engine): appended once under the first page title. */
export function injectReqChips(root: HTMLElement | null, screen: Screen | undefined, go: (to: string) => void) {
  if (!root || !screen) return
  const ph = root.querySelector('.ph > div, .ph'); if (!ph || ph.querySelector('.req-chips')) return
  const ids = reqIds(screen); const p = phaseLabel(screen.phase); if (!ids.length && !p) return
  const box = document.createElement('div'); box.className = 'req-chips'; box.setAttribute('aria-label', 'Requirements on this screen')
  if (p) { const b = document.createElement('span'); b.className = 'phase-badge ph-' + p.replace(/\s/g, '').toLowerCase(); b.textContent = p; box.append(b) }
  for (const id of ids) { const a = document.createElement('a'); a.className = chipClass(id); a.href = covHref(id); a.textContent = id; a.title = chipTitle(id); a.dataset.req = id
    a.addEventListener('click', e => { e.preventDefault(); go(covHref(id)) }); box.append(a) }
  ph.append(box)
}
