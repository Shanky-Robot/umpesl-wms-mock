// Non-console channels: sign-in pages, operator app, consumer app, citizen portal, printed sheets.
import { useLocation, Link } from 'react-router-dom'
import { SCREENS, screenFor } from '../spec/registry'
import { SpecScreen } from '../spec/SpecScreen'
import { NotFound } from './ErrorPages'
import { ScreenIdBadge } from './ScreenIdBadge'
import { REACT_SCREENS } from '../modules/registry'

export function SoloRoute({ channel }: { channel: string }) {
  const loc = useLocation()
  let s = screenFor(loc.pathname, loc.search)
  if (!s && (loc.pathname === '/m/operator' || loc.pathname === '/m/operator/')) s = SCREENS.find(x => x.id === 'APP-OP-01')
  if (!s && (loc.pathname === '/m/consumer' || loc.pathname === '/m/consumer/')) s = SCREENS.find(x => x.id === 'APP-CN-01')
  if (!s) return <div className="v12"><div className="app solo"><NotFound /></div></div>
  const R = REACT_SCREENS[s.id]
  const siblings = SCREENS.filter(x => x.channel === s!.channel)
  const i = siblings.indexOf(s)
  return (<div className="v12"><div className={'app solo ch-' + channel} style={{ overflow: 'auto', minHeight: '100vh' }}>
    {channel !== 'print' && <nav className="solo-nav no-print" aria-label="Screens in this channel">
      <span className="bdg b-grey">{s.id}</span><b>{s.title}</b>{s.phase !== 'MVP' && <span className="bdg b-purple">{s.phase}</span>}
      <span style={{ flex: 1 }} />
      {i > 0 && <Link className="btn btn-secondary" to={siblings[i - 1].route}>‹ Prev</Link>}
      <select aria-label="Jump to screen" className="inp" value={s.id} onChange={e => { const t = SCREENS.find(x => x.id === e.target.value); if (t) window.dispatchEvent(new CustomEvent('wms-go', { detail: t.route })) }}>{siblings.map(x => <option key={x.id} value={x.id}>{x.id} · {x.title}</option>)}</select>
      {i < siblings.length - 1 && <Link className="btn btn-secondary" to={siblings[i + 1].route}>Next ›</Link>}
      <Link className="btn btn-transparent" to="/__screens">Index</Link>
    </nav>}
    {channel === 'print' && <nav className="solo-nav no-print"><span className="bdg b-grey">{s.id}</span><b>{s.title}</b><span style={{ flex: 1 }} /><button className="btn btn-primary" onClick={() => { try { window.print() } catch { /* blocked in sandbox */ } }}>Print / Save as PDF</button><Link className="btn btn-secondary" to="/__screens">Index</Link></nav>}
    {R ? <R screen={s} /> : <SpecScreen screen={s} />}
    <ScreenIdBadge screen={s} />
  </div></div>)
}
