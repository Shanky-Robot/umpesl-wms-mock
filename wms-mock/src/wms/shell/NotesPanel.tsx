// Notes side panel (kept from the v1.2 screens): screen ID, phase, menu place, purpose, roles with the access grid,
// requirement IDs, next screen, source, and the source disagreements for this screen.
import { Link } from 'react-router-dom'
import { useActiveNav } from './Shell'
import { useUi, ui } from '../lib/ui-state'
import { ACCESS, M2_NAV } from '@mock/access'
import { NOTES, HANDOFF } from '../spec/notes'
import { byId, nextId } from '../spec/registry'
import { REACT_SCREENS } from '../modules/registry'

const ROLES = ['SA', 'PA', 'MG', 'DE', 'UA', 'CR', 'FE', 'VW', 'SUP']
const LVL: Record<string, string> = { E: 'Edit', V: 'View', A: 'Approve', O: 'Own', '-': 'None' }
export function NotesPanel() {
  const u = useUi(); const { screen } = useActiveNav()
  if (!u.notes || !screen) return null
  const key = screen.m2page ? M2_NAV[screen.m2page] : screen.nav
  const notes = NOTES[screen.id] || []
  const nx = nextId(screen)
  return (<aside className="notes-panel" aria-label="Screen notes" data-testid="notes-panel">
    <div className="np-h"><b>Notes</b><button className="btn btn-transparent" aria-label="Close notes" onClick={() => ui.set({ notes: false })}>×</button></div>
    <dl className="np-dl">
      <dt>Screen</dt><dd><code>{screen.id}</code> · {screen.title}</dd>
      <dt>Phase</dt><dd><span className={'bdg ' + (screen.phase === 'MVP' ? 'b-green' : screen.phase === 'EXP' ? 'b-purple' : 'b-orange')}>{screen.phase}</span></dd>
      <dt>Menu place</dt><dd>{screen.where || '—'}</dd>
      <dt>Purpose</dt><dd>{screen.purpose}</dd>
      <dt>Roles</dt><dd>{screen.roles}</dd>
      <dt>Requirements</dt><dd>{screen.reqs || '—'}</dd>
      {HANDOFF[screen.id] && <><dt>M2 hand-off v1.1</dt><dd data-testid="handoff-id"><b>{HANDOFF[screen.id].id}</b> {HANDOFF[screen.id].title}<br /><span className="txt s">Access: {HANDOFF[screen.id].access}</span></dd></>}
      <dt>Next</dt><dd>{nx ? <Link to={byId.get(nx)!.route}>{screen.next}</Link> : screen.next || '—'}</dd>
      <dt>Source</dt><dd>{screen.source}{REACT_SCREENS[screen.id] ? ' · rebuilt as a data-driven page' : screen.m2page ? ' · M2 engine' : ' · v1.2 content'}</dd>
    </dl>
    {key && ACCESS.SA[key] !== undefined && <><div className="np-sub">Access grid ({key})</div>
      <table className="t sm np-grid"><thead><tr>{ROLES.map(r => <th key={r}>{r}</th>)}</tr></thead><tbody><tr>{ROLES.map(r => { const l = ACCESS[r]?.[key] || '-'; return <td key={r} title={LVL[l]}>{l === '-' ? '–' : l}</td> })}</tr></tbody></table>
      <div className="txt s">E edit · V view · A approve · O own records · – none. Viewer never sees NRW.</div></>}
    <div className="np-sub">Disagreements and decisions ({notes.length})</div>
    {notes.length === 0 ? <p className="txt s">No disagreement found between the sources for this screen.</p> :
      <ul className="np-notes">{notes.map((n, i) => <li key={i} className={'np-' + n.kind}><span className="bdg b-grey">{n.kind}</span> {n.text}<div className="txt s">{n.sources}</div></li>)}</ul>}
  </aside>)
}
