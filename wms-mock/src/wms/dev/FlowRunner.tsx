// /__flows list + the floating flow-runner bar (step n of N, previous / next) shown while a flow is active.
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { FLOWS } from './flows'
import { byId, screenFor } from '../spec/registry'
import { safeStorage } from '@mock/storage'
import { startTour } from './tours'

const KEY = 'wms-mock-flow'
export function FlowsPage() {
  const nav = useNavigate()
  const start = (id: string) => { safeStorage.set(KEY, JSON.stringify({ id, i: 0 })); window.dispatchEvent(new Event('wms-flow')); nav(byId.get(FLOWS.find(f => f.id === id)!.steps[0])!.route) }
  return (<div className="v12"><div className="app solo" style={{ overflow: 'auto', height: '100vh' }}><div className="pg" style={{ maxWidth: 1100, margin: '0 auto' }}><div className="ctr"><div className="p">
    <div className="ph"><div><h1>Flows</h1><div className="sub">Each flow opens its screens in order. A bar at the bottom steps through them. Tours explain each screen.</div></div><div className="act"><Link className="btn btn-secondary" to="/__screens">Screen index</Link><Link className="btn btn-secondary" to="/__demo">Demo controls</Link></div></div>
    {FLOWS.map(f => <div className="card" key={f.id} style={{ marginBottom: 12 }}><div className="ch">{f.title} <span className="bdg b-grey" style={{ marginLeft: 8 }}>as {f.role}</span><span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{f.tour && <button className="btn btn-secondary" onClick={() => { start(f.id); setTimeout(() => startTour(f.id), 600) }}>Guided tour</button>}<button className="btn btn-primary" onClick={() => start(f.id)}>Start</button></span></div>
      <div className="cb"><ol style={{ margin: 0, paddingLeft: 18, columns: 2 }}>{f.steps.map(id => { const s = byId.get(id); return <li key={id}><Link to={s?.route || '#'}><code>{id}</code> {s?.title}</Link></li> })}</ol></div></div>)}
  </div></div></div></div></div>)
}
export function FlowBar() {
  const loc = useLocation(); const nav = useNavigate()
  const [st, setSt] = useState<{ id: string; i: number } | null>(() => { try { return JSON.parse(safeStorage.get(KEY) || 'null') } catch { return null } })
  useEffect(() => { const f = () => { try { setSt(JSON.parse(safeStorage.get(KEY) || 'null')) } catch { setSt(null) } }; window.addEventListener('wms-flow', f); return () => window.removeEventListener('wms-flow', f) }, [])
  if (!st) return null
  const flow = FLOWS.find(f => f.id === st.id); if (!flow) return null
  const cur = screenFor(loc.pathname, loc.search); const idx = Math.max(0, cur ? flow.steps.indexOf(cur.id) : -1); const i = idx >= 0 && cur && flow.steps.includes(cur.id) ? idx : st.i
  const goto = (k: number) => { const n = { id: st.id, i: k }; safeStorage.set(KEY, JSON.stringify(n)); setSt(n); nav(byId.get(flow.steps[k])!.route) }
  return (<div className="v12 no-print" role="region" aria-label="Flow runner" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 12, zIndex: 85 }}>
    <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', boxShadow: 'var(--shadow-overlay)' }}>
      <b style={{ fontSize: 13 }}>{flow.title}</b><span className="bdg b-blue">Step {i + 1} / {flow.steps.length}</span><code style={{ fontSize: 12 }}>{flow.steps[i]}</code>
      <button className="btn btn-secondary" disabled={i === 0} onClick={() => goto(i - 1)}>‹ Previous</button>
      <button className="btn btn-primary" disabled={i >= flow.steps.length - 1} onClick={() => goto(i + 1)}>Next ›</button>
      <button className="btn btn-transparent" aria-label="End flow" onClick={() => { safeStorage.del(KEY); setSt(null) }}>✕</button>
    </div></div>)
}
