// /__screens — all 271 v1.2 screens: ID, title, module, channel, phase, roles, route, requirements, build state.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { SCREENS, CHAPTERS } from '../spec/registry'
import { REACT_SCREENS } from '../modules/registry'

export function buildState(id: string, source: string) { return REACT_SCREENS[id] ? 'React (data-driven)' : source.includes('Module 2') ? 'Built · M2 engine' : 'Built · v1.2 content' }
export function ScreensIndex() {
  const [q, setQ] = useState(''); const [ch, setCh] = useState(''); const [mod, setMod] = useState('')
  const rows = useMemo(() => SCREENS.filter(s => (!ch || s.channel === ch) && (!mod || s.module === mod) && (!q || (s.id + ' ' + s.title + ' ' + s.reqs + ' ' + s.route).toLowerCase().includes(q.toLowerCase()))), [q, ch, mod])
  const mods = [...new Set(SCREENS.map(s => s.module))].sort(); const chans = [...new Set(SCREENS.map(s => s.channel))]
  const react = SCREENS.filter(s => REACT_SCREENS[s.id]).length
  return (<div className="v12"><div className="app solo" style={{ overflow: 'auto', height: '100vh' }}><div className="pg" style={{ maxWidth: 1400, margin: '0 auto' }}><div className="ctr"><div className="p">
    <div className="ph"><div><h1>Screen index · v1.2</h1><div className="sub">{SCREENS.length} screens · {react} rebuilt as data-driven React, the rest rendered from v1.2 content with the mock interaction layer · {CHAPTERS.length} chapters</div></div>
      <div className="act"><Link className="btn btn-secondary" to="/__flows">Flows</Link><Link className="btn btn-secondary" to="/__demo">Demo controls</Link><Link className="btn btn-secondary" to="/__checks">Checks</Link><Link className="btn btn-primary" to="/login">Sign in</Link></div></div>
    <div className="ftb" style={{ display: 'flex', gap: 8, margin: '12px 0', flexWrap: 'wrap' }}>
      <input className="inp" aria-label="Search by ID, title, requirement or route" placeholder="Search ID, title, requirement (e.g. M1-02) or route" value={q} onChange={e => setQ(e.target.value)} style={{ width: 380 }} />
      <select className="inp" aria-label="Channel" value={ch} onChange={e => setCh(e.target.value)}><option value="">All channels</option>{chans.map(c => <option key={c}>{c}</option>)}</select>
      <select className="inp" aria-label="Module" value={mod} onChange={e => setMod(e.target.value)}><option value="">All modules</option>{mods.map(c => <option key={c}>{c}</option>)}</select>
      <span style={{ alignSelf: 'center', color: 'var(--fg-muted)' }}>{rows.length} shown</span></div>
    <div className="dt"><table className="t sm" data-testid="screens-table"><thead><tr><th>#</th><th>Screen ID</th><th>Title</th><th>Module</th><th>Channel</th><th>Phase</th><th>Roles</th><th>Requirements</th><th>Route</th><th>State</th></tr></thead>
      <tbody>{rows.map(s => <tr key={s.id}><td>{s.no}</td><td><code>{s.id}</code></td><td><Link to={s.route} data-screen-link={s.id}>{s.title}</Link></td><td>{s.module}</td><td>{s.channel}</td>
        <td><span className={'bdg ' + (s.phase === 'MVP' ? 'b-green' : s.phase === 'EXP' ? 'b-purple' : 'b-orange')}>{s.phase}</span></td><td style={{ maxWidth: 220 }}>{s.roles}</td><td style={{ maxWidth: 160 }}>{s.reqs}</td><td><code style={{ fontSize: 11 }}>{s.route}</code></td><td>{buildState(s.id, s.source)}</td></tr>)}</tbody></table></div>
  </div></div></div></div></div>)
}
