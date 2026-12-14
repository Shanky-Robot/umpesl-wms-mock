// /__coverage — BA prompt v1.2 §12. Built from the same data as docs/gap.csv (src/wms/dev/coverage.json, written by
// scripts/gap-audit.ts): every PRD/SRS requirement ID with its phase, module, screens and coverage status.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import data from './coverage.json'
import { REQUIREMENTS, WIREFRAMES, FORMULAS, formulaHref } from '../../requirements/registry'
import { SCREENS } from '../spec/registry'
import { download } from '../spec/interactions'

const ORDER = ['Interactive', 'Linked (interactive)', 'Linked (static)', 'Static', 'Back-end only', 'Not in mock', 'Removed by client decision (D-60)', 'Phase 2 placeholder', 'Phase 2 placeholder (none)']
const TONE: Record<string, string> = { Interactive: 'b-green', 'Linked (interactive)': 'b-green', 'Linked (static)': 'b-blue', Static: 'b-blue', 'Back-end only': 'b-grey', 'Not in mock': 'b-red', 'Phase 2 placeholder': 'b-grey', 'Phase 2 placeholder (none)': 'b-grey', 'Removed by client decision (D-60)': 'b-grey' }
const fmt = (s?: string) => s ? new Date(s).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\//g, '-').replace(',', '') + ' IST' : '–'

export function CoveragePage() {
  const d = data as any; const nav = useNavigate()
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') || ''); const [st, setSt] = useState(''); const [ph, setPh] = useState(''); const [mod, setMod] = useState(''); const [wf, setWf] = useState('')
  const routeOf = useMemo(() => new Map((SCREENS as any[]).map(s => [s.id, s.route])), [])
  const regOf = useMemo(() => new Map(REQUIREMENTS.map(r => [r.id, r])), [])
  const rows = (d.rows as any[]).map(r => ({ ...r, w: regOf.get(r.id)?.wireframes || [], pw: regOf.get(r.id)?.proposed_w, notes: regOf.get(r.id)?.notes || '' })).filter(r => (!wf || r.w.includes(wf) || r.pw === wf) && (!st || r.status === st) && (!ph || r.phase === ph) && (!mod || r.module === mod) && (!q || (r.id + ' ' + r.title).toLowerCase().includes(q.toLowerCase())))
  const mods = [...new Set((d.rows as any[]).map(r => r.module))].sort(); const phases = [...new Set((d.rows as any[]).map(r => r.phase))]
  const csv = () => download('gap.csv', 'id,source,module,phase,status,screens,title\n' + (d.rows as any[]).map(r => [r.id, r.source, r.module, r.phase, r.status, r.screens.join(' '), '"' + String(r.title).replace(/"/g, '""') + '"'].join(',')).join('\n'))
  return <div className="v12"><div className="app solo" style={{ overflow: 'auto', height: '100vh' }}><div className="pg" data-screen-id="COVERAGE" data-feature="coverage" style={{ maxWidth: 1200, margin: '0 auto', padding: 24 }}>
    <div className="ph" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><div style={{ flex: 1 }}><h1 style={{ margin: 0 }}>Coverage</h1><div className="subtle">PRD v2.4.1 and SRS v1.3 requirement IDs against the mock · last audit {fmt(d.run_at)} · same data as docs/gap.csv and docs/GAP_REPORT.md</div></div>
      <button className="btn btn-secondary" onClick={csv}>Download gap.csv</button><button className="btn btn-secondary" onClick={() => nav(-1)}>Back</button><Link className="btn btn-secondary" to="/__demo">Demo controls</Link><Link className="btn btn-secondary" to="/__checks">Checks</Link></div>
    <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', marginTop: 16 }}>
      {ORDER.filter(k => (d.totals[k] || 0) + (d.before?.[k] || 0) > 0).map(k => <button key={k} className={'card kpi' + (st === k ? ' on' : '')} style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => setSt(st === k ? '' : k)} aria-pressed={st === k}><small>{k}</small><div className="v">{d.totals[k] || 0}</div><div className="kps">before v1.2: {d.before?.[k] ?? 0}</div></button>)}
    </div>
    <div className="card" style={{ padding: 16, marginTop: 8 }}><b>Prompt v1.2 features</b> · {d.features.filter((f: any) => f.ok).length} of {d.features.length} present
      <table className="t" style={{ marginTop: 8 }}><thead><tr><th>#</th><th>Batch</th><th>Feature</th><th>State</th></tr></thead><tbody>{d.features.map((f: any) => <tr key={f.id}><td>{f.id}</td><td>{f.batch}</td><td>{f.title}</td><td>{f.ok ? <span className="bdg b-green">Present</span> : <span className="bdg b-red" title={f.miss?.join('; ')}>Missing</span>}</td></tr>)}</tbody></table></div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0 8px', alignItems: 'center' }}>
      <input className="inp" placeholder="Search ID or title" aria-label="Search requirements" value={q} onChange={e => setQ(e.target.value)} />
      <select className="inp" aria-label="Status" value={st} onChange={e => setSt(e.target.value)}><option value="">All statuses</option>{ORDER.map(k => <option key={k}>{k}</option>)}</select>
      <select className="inp" aria-label="Phase" value={ph} onChange={e => setPh(e.target.value)}><option value="">All phases</option>{phases.map(k => <option key={k}>{k}</option>)}</select>
      <select className="inp" aria-label="Module" value={mod} onChange={e => setMod(e.target.value)}><option value="">All modules</option>{mods.map(k => <option key={k}>{k}</option>)}</select>
      <select className="inp" aria-label="Wireframe" value={wf} onChange={e => setWf(e.target.value)}><option value="">All wireframes</option>{WIREFRAMES.map(w => <option key={w.id} value={w.id}>{w.id} {w.title}</option>)}</select>
      <span className="subtle">{rows.length} of {d.rows.length}</span></div>
    <div className="dt"><table className="t"><thead><tr><th>ID</th><th>Source</th><th>Module</th><th>Phase</th><th>Status</th><th>Wireframe</th><th>Screens</th><th>Title</th></tr></thead>
      <tbody>{rows.slice(0, 400).map((r: any) => <tr key={r.id}><td data-label="ID" className="mono">{r.id}</td><td data-label="Source">{r.source}</td><td data-label="Module">{r.module}</td><td data-label="Phase">{r.phase}</td><td data-label="Status"><span className={'bdg ' + TONE[r.status]} title={r.notes || undefined}>{r.status}</span></td>
        <td data-label="Wireframe" className="mono">{r.w.length ? r.w.join(' ') : r.pw ? <span title="Proposed placement: no wireframe in SRS v1.3 Table 37">{r.pw} (proposed)</span> : '–'}</td>
        <td data-label="Screens">{r.screens.slice(0, 6).map((s: string) => routeOf.get(s) ? <Link key={s} to={routeOf.get(s)!} style={{ marginRight: 6 }}>{s}</Link> : <span key={s} style={{ marginRight: 6 }}>{s}</span>)}{r.screens.length > 6 ? `+${r.screens.length - 6}` : ''}</td><td data-label="Title">{r.title}</td></tr>)}</tbody></table>
      {rows.length > 400 && <div className="subtle">Showing the first 400; narrow the filter.</div>}</div>
    <div className="card" style={{ padding: 16, marginTop: 16 }} data-testid="cov-reasons"><b>Missing, Back-end only and removed, with reasons</b>
      <p className="subtle" style={{ margin: '4px 0 8px' }}>{(d.rows as any[]).filter(r => r.status === 'Not in mock').length} missing · {REQUIREMENTS.filter(r => r.notes).length} with a reason below</p>
      <div className="dt"><table className="t"><thead><tr><th>ID</th><th>Status</th><th>Reason</th><th>Title</th></tr></thead><tbody>
        {[...(d.rows as any[]).filter(r => r.status === 'Not in mock').map(r => ({ ...r, notes: 'Missing: no screen yet.' })), ...REQUIREMENTS.filter(r => r.notes && !/Phase 2/.test(r.status))].map(r => <tr key={r.id}><td className="mono" data-label="ID">{r.id}</td><td data-label="Status">{r.status}</td><td data-label="Reason">{r.notes}</td><td data-label="Title">{r.title}</td></tr>)}</tbody></table></div></div>
    <div className="card" style={{ padding: 16, marginTop: 16 }}><b>Formulas F-01 to F-50</b> · <Link to="/settings/calculation-reference">Calculation reference</Link>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>{FORMULAS.map(f => <Link key={f.id} className="req-chip" to={formulaHref(f.id)} title={f.title}>{f.id}</Link>)}</div></div>
    {d.phaseIssues?.length > 0 && <div className="card" style={{ padding: 16, marginTop: 16 }}><b>Phase badge mismatches</b><ul>{d.phaseIssues.map((p: any) => <li key={p.id}>{p.id} {p.title}: screen {p.screen}, PRD {p.prd}</li>)}</ul></div>}
    {d.smoke && <div className="subtle" style={{ marginTop: 12 }}>Smoke test {fmt(d.smoke.run_at)} · {d.smoke.screens} screens · {d.smoke.errors} console errors · {d.smoke.deadClicks} dead clicks · {d.smoke.brokenLinks} broken links · {d.smoke.hscroll} with horizontal scroll</div>}
  </div></div></div>
}
