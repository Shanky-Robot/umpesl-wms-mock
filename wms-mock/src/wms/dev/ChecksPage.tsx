// /__checks: results of the BA build prompt v1.0 §9 acceptance checks (tests/scripts/ba.cjs writes checks.json
// at build time), plus the disagreements recorded in screen Notes. Static: it shows the last run, it does not re-run.
import { Link } from 'react-router-dom'
import data from './checks.json'
import v12 from './checks-v12.json'
import { ALL_NOTES, NOTES } from '../spec/notes'
import { PlatformLogo } from '../brand/Logo'

type Step = { what: string; ok: boolean; detail: string }
type Res = { id: number | string; title: string; pass: boolean; steps: Step[] }
const fmt = (iso: string | null) => { if (!iso) return 'not run'; const d = new Date(Date.parse(iso) + 330 * 60e3); const p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} IST` }
export function ChecksPage() {
  const res = (data as any).results as Res[]; const pass = res.filter(r => r.pass).length
  return <div className="v12"><div className="app solo"><div className="pg" data-screen-id="CHECKS" style={{ maxWidth: 980, margin: '0 auto', padding: 24 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><PlatformLogo h={36} /><div><h1 style={{ margin: 0 }}>Acceptance checks</h1><div className="subtle">BA build prompt v1.0 §9 · last run {fmt((data as any).run_at)} · {(data as any).screens || '–'} screens</div></div></div>
    <div className={'ban ' + (pass === res.length && res.length ? 'ok' : 'warn')} role="status" style={{ marginTop: 16 }} data-testid="checks-summary"><b>{pass} of {res.length} checks pass.</b> Run by tests/scripts/ba.cjs in a real browser against this build's code; the page shows the last run.</div>
    {res.map(r => <section key={r.id} className="card" style={{ padding: 14, marginTop: 10 }} data-check={r.id} data-pass={r.pass}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={'bdg ' + (r.pass ? 'b-green' : 'b-red')}>{r.pass ? 'Pass' : 'Fail'}</span><b style={{ fontWeight: 500 }}>{r.id}. {r.title}</b></div>
      <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>{r.steps.map((s, i) => <li key={i}>{s.ok ? '✓' : '✗'} {s.what}{s.detail ? <span className="subtle"> · {s.detail}</span> : null}</li>)}</ul>
    </section>)}
    <section data-feature="checks-v12" style={{ marginTop: 28 }}>
      <h2 style={{ margin: 0 }}>BA prompt v1.2 §14 checks</h2>
      <div className="subtle">tests/scripts/checks-v12.cjs · last run {fmt((v12 as any).run_at)} · also in docs/CHECKS.md · <Link to="/__coverage">Coverage</Link></div>
      {(() => { const r12 = (v12 as any).results as (Res & { group: string; id: string })[]; const p12 = r12.filter(r => r.pass).length
        return <><div className={'ban ' + (r12.length && p12 === r12.length ? 'ok' : 'warn')} role="status" style={{ marginTop: 10 }}><b>{p12} of {r12.length} v1.2 checks pass.</b>{!r12.length && ' Not run yet.'}</div>
          {r12.map(r => <section key={r.id} className="card" style={{ padding: 14, marginTop: 10 }} data-check={r.id} data-pass={r.pass}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className={'bdg ' + (r.pass ? 'b-green' : 'b-red')}>{r.pass ? 'Pass' : 'Fail'}</span><span className="bdg b-grey">{r.group}</span><b style={{ fontWeight: 500 }}>{r.id}. {r.title}</b></div>
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>{r.steps.map((s, i) => <li key={i}>{s.ok ? '✓' : '✗'} {s.what}{s.detail ? <span className="subtle"> · {s.detail}</span> : null}</li>)}</ul></section>)}</> })()}
    </section>
    <h2 style={{ marginTop: 24 }}>Disagreements and assumptions ({ALL_NOTES.length})</h2>
    <div className="subtle" style={{ fontSize: 13 }}>Each is also shown in the Notes panel of the screens it affects. Source order: PRD v2.4.1, SRS v1.3, DB Baseline 1.3, v1.2 screens, mock.</div>
    <ul style={{ fontSize: 13 }}>{ALL_NOTES.map((n, i) => <li key={i} style={{ margin: '6px 0' }}><span className="bdg b-grey">{n.kind}</span> {n.text} <span className="subtle">({n.sources}; screens {Object.entries(NOTES).filter(([, v]) => v.includes(n)).map(([k]) => k).join(', ')})</span></li>)}</ul>
    <p><Link to="/__screens">Screen index</Link> · <Link to="/__demo">Demo controls</Link> · <Link to="/login">Sign in</Link></p>
  </div></div></div>
}
