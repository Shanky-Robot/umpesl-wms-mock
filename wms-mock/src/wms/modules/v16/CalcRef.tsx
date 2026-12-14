// BA prompt v1.6 §10.4: Settings › Calculation reference. F-01..F-50 from PRD v2.4.1 16.4 with inputs, the settings
// they use, edge cases, the worked example and the screens that use them; plus the PRD 15.2 defaults (Appendix B).
// Read-only for every role: the values themselves are changed on Settings › Thresholds (maker-checker).
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Page } from '../shr/kit'
import { byId, pathOf } from '../../spec/registry'
import { FORMULAS, DEFAULTS, prettyFormula, type Formula } from '../../../requirements/registry'
import type { Screen } from '../../spec/registry'

const routeOf = (id: string) => { const s = byId.get(id); return s ? pathOf(s) : null }
const linkIds = (text: string) => text.split(/\b(F-\d{2})\b/).map((part, i) => /^F-\d{2}$/.test(part)
  ? <Link key={i} to={`?f=${part}`}>{part}</Link> : <span key={i}>{part}</span>)

function FormulaCard({ f, open, onToggle }: { f: Formula; open: boolean; onToggle: () => void }) {
  return <section className="card calc-card" id={f.id} data-formula={f.id} style={{ padding: 0 }}>
    <h2 style={{ margin: 0 }}><button className="calc-head" aria-expanded={open} aria-controls={f.id + '-body'} onClick={onToggle}>
      <span className="mono calc-id">{f.id}</span><span className="calc-title">{f.title}</span><span className="subtle calc-group">{f.group}</span></button></h2>
    {open && <div id={f.id + '-body'} className="calc-body">
      <p style={{ margin: 0 }}>{f.purpose}</p>
      <div className="calc-formula" role="math" aria-label={`Formula ${f.id}`}>{f.formula.map((t, i) => <div key={i}>{prettyFormula(t)}</div>)}</div>
      {f.symbols.length > 0 && <div className="th-wrap"><table className="t"><thead><tr><th>Symbol</th><th>Meaning</th><th>Unit</th></tr></thead>
        <tbody>{f.symbols.map(s => <tr key={s.s}><td className="mono">{s.s}</td><td>{linkIds(s.meaning)}</td><td>{s.unit}</td></tr>)}</tbody></table></div>}
      <dl className="calc-dl">
        <dt>Settings used</dt><dd>{f.settings || '—'} {f.settings && <Link to="/settings/thresholds">Open thresholds</Link>}</dd>
        <dt>Inputs</dt><dd>{linkIds(f.data || '—')}</dd>
        <dt>Edge cases</dt><dd>{linkIds(f.edge || '—')}</dd>
        <dt>Worked example</dt><dd data-testid="calc-example">{f.example}</dd>
        <dt>Requirements</dt><dd className="req-chips" style={{ marginTop: 0 }}>{f.reqs.map(r => <Link key={r} className="req-chip" to={`/__coverage?q=${r}`}>{r}</Link>)}</dd>
        <dt>Screens that use it</dt><dd>{f.screens.length ? f.screens.map(s => { const r = routeOf(s); const t = byId.get(s)?.title; return r ? <Link key={s} to={r} style={{ marginRight: 12 }} title={s}>{t || s}</Link> : <span key={s} style={{ marginRight: 12 }}>{s}</span> }) : '—'}</dd>
        <dt>Sources</dt><dd className="subtle">{f.sources || '—'}</dd>
      </dl>
    </div>}
  </section>
}

export function CalcReference({ screen }: { screen: Screen }) {
  const loc = useLocation(); const nav = useNavigate()
  const qs = new URLSearchParams(loc.search); const pick = qs.get('f') || ''
  const [tab, setTab] = useState<'f' | 'd'>(qs.get('tab') === 'defaults' ? 'd' : 'f')
  const [q, setQ] = useState(''); const [grp, setGrp] = useState('')
  const [open, setOpen] = useState<Set<string>>(() => new Set(pick ? [pick] : ['F-01']))
  useEffect(() => { if (!pick) return; setTab('f'); setQ(''); setGrp(''); setOpen(o => new Set([...o, pick])); requestAnimationFrame(() => document.getElementById(pick)?.scrollIntoView({ block: 'start' })) }, [pick])
  const groups = useMemo(() => [...new Set(FORMULAS.map(f => f.group))], [])
  const rows = FORMULAS.filter(f => (!grp || f.group === grp) && (!q || (f.id + ' ' + f.title + ' ' + f.purpose + ' ' + f.reqs.join(' ')).toLowerCase().includes(q.toLowerCase())))
  const toggle = (id: string) => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })
  return <Page id={screen.id} title="Calculation reference" icon="description" sub="Every calculated value in the WMS follows one of these formulas (PRD v2.4.1 section 16.4). Values in Settings › Thresholds feed them; changing a value goes to approval.">
    <div className="seg-tabs" role="tablist" aria-label="Reference" style={{ display: 'flex', gap: 8, margin: '4px 0 12px' }}>
      <button role="tab" aria-selected={tab === 'f'} className={'fpill' + (tab === 'f' ? ' on' : '')} onClick={() => setTab('f')}>Formulas F-01 to F-50</button>
      <button role="tab" aria-selected={tab === 'd'} className={'fpill' + (tab === 'd' ? ' on' : '')} onClick={() => setTab('d')}>Configurable defaults (PRD 15.2)</button>
    </div>
    {tab === 'f' ? <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <input className="inp" placeholder="Search formula, ID or requirement" aria-label="Search formulas" value={q} onChange={e => setQ(e.target.value)} />
        <select className="inp" aria-label="Group" value={grp} onChange={e => setGrp(e.target.value)}><option value="">All groups</option>{groups.map(g => <option key={g}>{g}</option>)}</select>
        <button className="btn btn-secondary" onClick={() => setOpen(new Set(rows.map(f => f.id)))}>Expand all</button>
        <button className="btn btn-secondary" onClick={() => { setOpen(new Set()); if (pick) nav(loc.pathname, { replace: true }) }}>Collapse all</button>
        <span className="subtle" role="status">{rows.length} of {FORMULAS.length}</span></div>
      <div style={{ display: 'grid', gap: 8 }}>{rows.map(f => <FormulaCard key={f.id} f={f} open={open.has(f.id)} onToggle={() => toggle(f.id)} />)}</div>
      {!rows.length && <div className="card" style={{ padding: 16 }}>No formula matches. Clear the search or the group.</div>}
    </> : <div className="th-wrap"><table className="t" data-testid="defaults-table"><thead><tr><th>Setting</th><th>Default</th><th>Basis</th></tr></thead>
      <tbody>{DEFAULTS.map(d => <tr key={d.id}><td>{d.setting}</td><td>{d.default}</td><td className="subtle">{d.basis}</td></tr>)}</tbody></table>
      <p className="subtle">Change any of these on <Link to="/settings/thresholds">Settings › Thresholds</Link> (Super Admin or Project Admin; ULB Admin for own ULB where allowed). Every change is audited and goes to approval.</p></div>}
  </Page>
}
