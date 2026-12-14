// /__coverage: every requirement ID of PRD v2.4.1 (Section 8, CA, EN, TP, SEC, NFR, AR, AV, WF, AC) and SRS v1.3,
// with its phase, the mock screens that show it and its status (BA prompt v1.1 §10). Computed from the screen index.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import reqs from '../spec/generated/reqs.json'
import { SCREENS, byId } from '../spec/registry'
import { REACT_SCREENS } from '../modules/registry'
import { PlatformLogo } from '../brand/Logo'

/** IDs that no v1.2 screen lists in its requirement column, mapped to the screens that demonstrate them. */
export const EXTRA_MAP: Record<string, string[]> = {
  'AR-02': ['WEB-M1-15'], 'AR-05': ['WEB-M5-01', 'WEB-M8-01'], 'AR-06': ['WEB-M6-01'], 'AR-07': ['WEB-M1-36'], 'AR-08': ['WEB-M1-20'], 'AR-09': ['WEB-M1-16'],
  'M4-11': ['WEB-M6-03'], 'M4-28': ['M2-100', 'M2-092'], 'TP-40': ['M2-100', 'M2-094'], 'TP-48': ['M2-044', 'M2-051'], 'EN-01': ['WEB-EN-05', 'M2-094'],
  'NFR-01': ['M2-087'], 'NFR-02': ['M2-087'], 'NFR-03': ['M2-058'], 'NFR-04': ['WEB-M3-01'], 'NFR-05': ['APP-CN-01'], 'NFR-06': ['WEB-M8-10'], 'NFR-08': ['M2-092'], 'NFR-09': ['WEB-M4-01'], 'NFR-10': ['WEB-M3-07'],
  'SEC-02': ['M2-105'], 'SEC-03': ['M2-051'], 'SEC-04': ['M2-044', 'M2-048'], 'SEC-05': ['M2-046', 'M2-047'], 'SEC-06': ['M2-088'], 'SEC-07': ['M2-105'], 'SEC-08': ['M2-094'], 'SEC-10': ['WEB-M1-05'], 'SEC-11': ['ADD-04'], 'SEC-12': ['WEB-M1-20'],
  'SEC-13': ['WEB-M1-35'], 'SEC-14': ['WEB-M8-10'], 'SEC-15': ['ADD-04'], 'SEC-16': ['ADD-04'], 'SEC-17': ['M2-044'], 'SEC-18': ['M2-051'], 'SEC-19': ['M2-100', 'WEB-M3-09'],
  'AV-01': ['ADD-04'], 'AV-02': ['ADD-04'], 'AV-04': ['M2-087', 'M2-100'], 'AV-07': ['WEB-M8-10'], 'AV-09': ['ADD-04'],
  'WF-01': ['WEB-M1-01'], 'WF-02': ['APP-CN-02'], 'WF-03': ['WEB-M1-09'], 'WF-04': ['WEB-M1-15'], 'WF-05': ['WEB-M1-34'], 'WF-06': ['WEB-M1-36'], 'WF-07': ['M2-046'], 'WF-08': ['M2-087'], 'WF-09': ['WEB-M3-06'], 'WF-10': ['WEB-M3-07'],
  'WF-11': ['WEB-M4-05'], 'WF-12': ['WEB-M4-05'], 'WF-13': ['WEB-M5-02'], 'WF-14': ['WEB-M6-01', 'WEB-M6-02'], 'WF-15': ['WEB-M7-03', 'WEB-M7-04'], 'WF-16': ['WEB-M6-02', 'WEB-M7-10'], 'WF-17': ['WEB-M8-03', 'WEB-M8-05'], 'WF-18': ['WEB-M1-20'],
  'WF-19': ['M2-053'], 'WF-20': ['WEB-M1-17'], 'WF-21': ['WEB-M7-09'], 'WF-22': ['WEB-M8-19'], 'WF-23': ['M2-076'], 'WF-24': ['WEB-M3-13'], 'WF-25': ['WEB-M3-14'], 'WF-26': ['M2-064'], 'WF-27': ['WEB-M1-33'], 'WF-28': ['WEB-M1-26'], 'WF-29': ['M2-046'], 'WF-30': ['WEB-M3-04'],
  'AC-01': ['WEB-M1-05'], 'AC-02': ['WEB-M1-15'], 'AC-03': ['WEB-M5-01'], 'AC-04': ['WEB-M1-35'], 'AC-05': ['APP-CN-03'], 'AC-06': ['WEB-M3-08'], 'AC-07': ['M2-094'], 'AC-08': ['WEB-M4-06'], 'AC-09': ['WEB-M4-08'], 'AC-10': ['WEB-M5-03'],
  'AC-11': ['APP-CN-02'], 'AC-12': ['WEB-M1-36'], 'AC-13': ['WEB-CA-01'], 'AC-14': ['WEB-M1-17'], 'AC-15': ['WEB-M5-01'], 'AC-16': ['M2-086', 'M2-095'], 'AC-17': ['M2-094'], 'AC-18': ['WEB-EN-02'], 'AC-19': ['WEB-EN-05'], 'AC-20': ['WEB-M5-08'],
  'AC-21': ['WEB-M7-09'], 'AC-22': ['WEB-M1-01'], 'AC-23': ['M2-044'], 'AC-24': ['WEB-M8-05'], 'AC-25': ['M2-088'], 'AC-26': ['WEB-M1-33'], 'AC-27': ['WEB-M4-06'], 'AC-28': ['WEB-M3-14'], 'AC-29': ['WEB-M1-27'], 'AC-30': ['M2-088'],
  'AC-31': ['WEB-M3-08'], 'AC-32': ['M2-100'], 'AC-33': ['M2-047'], 'AC-34': ['WEB-M3-04'], 'AC-35': ['M2-086', 'M2-096'],
  'CA-16': ['ADD-05'], 'M5-10': ['ADD-05'], 'EN-09': ['WEB-EN-05'], 'M2-13': ['WEB-EN-05', 'M2-100'], 'M2-06': ['M2-100'], 'CA-14': ['ADD-06', 'WEB-CA-07'],
}
export type CovStatus = 'Interactive' | 'Static' | 'Not in mock' | 'Phase 2 placeholder'
const interactive = (id: string) => !!REACT_SCREENS[id] || !!byId.get(id)?.m2page
export function coverage() {
  const R = reqs as any
  const prd = R.prd.map((q: any) => {
    const re = new RegExp('(^|[^A-Z0-9-])' + q.id + '(?![0-9])'); const ids = Array.from(new Set([...SCREENS.filter(s => re.test(s.reqs)).map(s => s.id), ...(EXTRA_MAP[q.id] || [])])).filter(id => byId.has(id))
    const status: CovStatus = q.phase === 'Phase 2' ? 'Phase 2 placeholder' : !ids.length ? 'Not in mock' : ids.some(interactive) ? 'Interactive' : 'Static'
    return { ...q, screens: ids, status }
  })
  const pm = new Map(prd.map((p: any) => [p.id, p]))
  const srs = R.srs.map((s: any) => { const p: any = s.prd && pm.get(s.prd); return { id: s.id, title: s.text, phase: p?.phase || 'MVP', group: s.group, screens: p?.screens || [], status: (p ? p.status : 'Not in mock') as CovStatus, note: p ? `via ${s.prd}` : 'Back-end requirement (architecture, data or verification): no screen' } })
  return { prd, srs }
}
export function CoveragePage() {
  const { prd, srs } = useMemo(coverage, []); const [src, setSrc] = useState<'prd' | 'srs'>('prd'); const [mod, setMod] = useState(''); const [st, setSt] = useState('')
  const rows = (src === 'prd' ? prd : srs).filter((r: any) => (!mod || r.group === mod) && (!st || r.status === st))
  const tot = (a: any[]) => (['Interactive', 'Static', 'Not in mock', 'Phase 2 placeholder'] as CovStatus[]).map(s => [s, a.filter(r => r.status === s).length] as const)
  const groups = Array.from(new Set((src === 'prd' ? prd : srs).map((r: any) => r.group))) as string[]
  return <div className="v12"><div className="app solo" style={{ overflow: 'auto', height: '100vh' }}><div className="pg" data-screen-id="COVERAGE" style={{ maxWidth: 1200, margin: '0 auto', padding: 24 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><PlatformLogo h={36} /><div><h1 style={{ margin: 0 }}>Requirement coverage</h1><div className="subtle">PRD v2.4.1 ({prd.length} IDs) and SRS v1.3 ({srs.length} IDs) against the {SCREENS.length} screens of this mock · BA prompt v1.1 §10</div></div></div>
    <div className="cov-tot" data-testid="cov-totals">{[['PRD', prd], ['SRS', srs]].map(([l, a]: any) => <div key={l} className="card" style={{ padding: 12 }}><b>{l}</b>{tot(a).map(([s, n]) => <div key={s} data-status={s} data-src={l}>{s}: <b>{n}</b></div>)}<div className="subtle" style={{ fontSize: 12 }}>MVP or EXP “Not in mock”: <b data-testid={'cov-gap-' + l}>{a.filter((r: any) => r.status === 'Not in mock' && r.phase !== 'Phase 2').length}</b></div></div>)}</div>
    <div className="ig-ctl" style={{ marginTop: 12 }}><div role="group" className="ig-pills">{(['prd', 'srs'] as const).map(k => <button key={k} className={'fpill ' + (src === k ? 'on' : '')} onClick={() => { setSrc(k); setMod('') }}>{k.toUpperCase()}</button>)}</div>
      <label className="fld">Module<select className="inp" value={mod} onChange={e => setMod(e.target.value)} data-testid="cov-mod"><option value="">All</option>{groups.map(g => <option key={g}>{g}</option>)}</select></label>
      <label className="fld">Status<select className="inp" value={st} onChange={e => setSt(e.target.value)} data-testid="cov-status"><option value="">All</option>{['Interactive', 'Static', 'Not in mock', 'Phase 2 placeholder'].map(g => <option key={g}>{g}</option>)}</select></label>
      <span className="subtle">{rows.length} rows</span></div>
    <div className="tsc-tbl" style={{ maxHeight: 'none' }}><table className="t" data-testid="cov-table"><thead><tr><th>ID</th><th>Title</th><th>Phase</th><th>Screens</th><th>Status</th></tr></thead><tbody>
      {rows.map((r: any) => <tr key={r.id} data-id={r.id}><td>{r.id}</td><td>{r.title}{r.note && r.status === 'Not in mock' ? <div className="subtle" style={{ fontSize: 12 }}>{r.note}</div> : null}</td><td>{r.phase === 'EXP' ? <span className="exptag">EXP</span> : r.phase}</td>
        <td>{r.screens.slice(0, 6).map((id: string) => <Link key={id} to={byId.get(id)!.route} style={{ marginRight: 6 }}>{id}</Link>)}{r.screens.length > 6 ? ` +${r.screens.length - 6}` : ''}</td>
        <td><span className={'bdg ' + (r.status === 'Interactive' ? 'b-green' : r.status === 'Static' ? 'b-blue' : r.status === 'Not in mock' ? 'b-red' : 'b-grey')}>{r.status}</span></td></tr>)}</tbody></table></div>
    <p><Link to="/__demo">Demo controls</Link> · <Link to="/__checks">Checks</Link> · <Link to="/__screens">Screen index</Link></p>
  </div></div></div>
}
