// v1.4 §4.6 · Element tables per type (junctions, reservoirs, tanks, pipes, pumps, valves): sort, filter, column chooser,
// search, CSV / Excel export (V14-Q4: DE/PA/SA, audited). Map and table selection stay in sync: rows selected on the map are
// highlighted and can be shown alone; clicking a row selects and zooms to the element. Read-only.
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@medusajs/ui'
import { useSession } from '../../auth/session'
import { statusText, type ModelFeatures } from './modelGeo'
import { stepLabel } from './data'
import { auditedDownload, canDownload, csvOf, xlsOf, NO_DOWNLOAD } from './exports'
import type { RunResult } from './engine'
import type { LoadedRun } from './runs'

type T = 'junctions' | 'reservoirs' | 'tanks' | 'pipes' | 'pumps' | 'valves'
interface ColDef { key: string; label: string; unit?: string; num?: boolean; model?: boolean; get: (e: any, i: number) => any; on?: boolean }
const PAGE = 50

export function tableCols(t: T, m: any, res: RunResult | null, k: number): ColDef[] {
  const u = m.units; const ni = (id: string) => res ? res.node_ids.indexOf(id) : -1; const li = (id: string) => res ? res.link_ids.indexOf(id) : -1
  const r = (arr: number[][] | undefined, i: number, d = 2) => res && arr && i >= 0 ? +arr[k][i].toFixed(d) : null
  const base: ColDef[] = [{ key: 'id', label: 'ID', get: e => e.id, on: true }]
  if (t === 'junctions') return [...base, { key: 'elev', label: 'Elevation', unit: u.len, num: true, get: e => e.elev, on: true }, { key: 'demand', label: 'Base demand', unit: u.flow, num: true, get: e => +(+e.demand).toFixed(4), on: true }, { key: 'pattern', label: 'Pattern', get: e => e.pattern || '', on: true }, { key: 'cats', label: 'Demand categories', num: true, get: e => e.demands?.length || 0 }, { key: 'emitter', label: 'Emitter', num: true, get: e => e.emitter }, { key: 'tag', label: 'Tag', get: e => e.tag },
    { key: 'r_demand', label: 'Demand', unit: u.flow, num: true, model: true, get: e => r(res?.demand, ni(e.id), 3), on: true }, { key: 'r_head', label: 'Head', unit: u.head, num: true, model: true, get: e => r(res?.head, ni(e.id)) }, { key: 'r_pressure', label: 'Pressure', unit: u.pressure, num: true, model: true, get: e => r(res?.pressure, ni(e.id)), on: true }, { key: 'line', label: '.inp line', num: true, get: e => e.line }]
  if (t === 'reservoirs') return [...base, { key: 'head', label: 'Total head', unit: u.head, num: true, get: e => e.head, on: true }, { key: 'pattern', label: 'Head pattern', get: e => e.pattern, on: true }, { key: 'r_demand', label: 'Net inflow', unit: u.flow, num: true, model: true, get: e => r(res?.demand, ni(e.id), 2), on: true }, { key: 'line', label: '.inp line', num: true, get: e => e.line }]
  if (t === 'tanks') { const ti = (id: string) => res ? res.tank_ids.indexOf(id) : -1
    return [...base, { key: 'elev', label: 'Bottom elevation', unit: u.len, num: true, get: e => e.elev, on: true }, { key: 'init', label: 'Initial level', unit: u.len, num: true, get: e => +e.init.toFixed(2), on: true }, { key: 'min', label: 'Min level', unit: u.len, num: true, get: e => +e.min.toFixed(2), on: true }, { key: 'max', label: 'Max level', unit: u.len, num: true, get: e => +e.max.toFixed(2), on: true }, { key: 'diam', label: 'Diameter', unit: u.len, num: true, get: e => e.diam, on: true }, { key: 'curve', label: 'Volume curve', get: e => e.curve },
      { key: 'r_level', label: 'Level', unit: u.len, num: true, model: true, get: e => r(res?.tank_level, ti(e.id)), on: true }, { key: 'r_vol', label: 'Volume', unit: u.volume, num: true, model: true, get: e => r(res?.tank_volume, ti(e.id), 1) }, { key: 'r_demand', label: 'Net inflow', unit: u.flow, num: true, model: true, get: e => r(res?.demand, ni(e.id)), on: true }, { key: 'line', label: '.inp line', num: true, get: e => e.line }] }
  const lr = (key: string, label: string, unit: string, arr: keyof RunResult, d = 2, on = true): ColDef => ({ key, label, unit, num: true, model: true, on, get: e => r(res?.[arr] as number[][], li(e.id), d) })
  const ends: ColDef[] = [{ key: 'n1', label: 'Start node', get: e => e.n1, on: true }, { key: 'n2', label: 'End node', get: e => e.n2, on: true }]
  if (t === 'pipes') return [...base, ...ends, { key: 'len', label: 'Length', unit: u.len, num: true, get: e => +e.len.toFixed(2), on: true }, { key: 'diam', label: 'Diameter', unit: u.diam, num: true, get: e => e.diam, on: true }, { key: 'rough', label: 'Roughness', num: true, get: e => e.rough, on: true }, { key: 'minor', label: 'Minor loss', num: true, get: e => e.minor }, { key: 'status', label: 'Initial status', get: e => e.status, on: true }, { key: 'cv', label: 'Check valve', get: e => e.cv ? 'Yes' : 'No' }, { key: 'tag', label: 'Tag', get: e => e.tag },
    lr('r_flow', 'Flow', u.flow, 'flow', 3), lr('r_vel', 'Velocity', u.velocity, 'velocity', 3), lr('r_hl', 'Unit headloss', u.headloss, 'headloss', 3, false), { key: 'r_status', label: 'Status', model: true, get: e => res && li(e.id) >= 0 ? statusText(res.status[k][li(e.id)]) : null }, { key: 'line', label: '.inp line', num: true, get: e => e.line }]
  if (t === 'pumps') return [...base, ...ends, { key: 'head', label: 'Pump curve', get: e => e.head, on: true }, { key: 'power', label: 'Power', unit: u.power, num: true, get: e => e.power }, { key: 'speed', label: 'Speed', num: true, get: e => e.speed, on: true }, { key: 'pattern', label: 'Speed pattern', get: e => e.pattern, on: true }, { key: 'eff', label: 'Efficiency curve', get: e => e.efficiency },
    lr('r_flow', 'Flow', u.flow, 'flow', 2), { key: 'r_gain', label: 'Head gain', unit: u.head, num: true, model: true, on: true, get: e => { if (!res) return null; const a = ni(e.n1), b = ni(e.n2); return a >= 0 && b >= 0 ? +(res.head[k][b] - res.head[k][a]).toFixed(2) : null } }, { key: 'r_status', label: 'Status', model: true, on: true, get: e => res && li(e.id) >= 0 ? statusText(res.status[k][li(e.id)]) : null },
    { key: 'r_kwh', label: 'Energy over run', unit: 'kWh', num: true, model: true, on: true, get: e => res?.energy.find(x => x.id === e.id)?.kwh ?? null }, { key: 'line', label: '.inp line', num: true, get: e => e.line }]
  return [...base, ...ends, { key: 'type', label: 'Type', get: e => e.type, on: true }, { key: 'diam', label: 'Diameter', unit: u.diam, num: true, get: e => e.diam, on: true }, { key: 'setting', label: 'Setting', num: true, get: e => +(+e.setting).toFixed(3), on: true }, { key: 'minor', label: 'Minor loss', num: true, get: e => e.minor }, { key: 'fixed', label: 'Fixed status', get: e => e.fixed_status, on: true },
    lr('r_flow', 'Flow', u.flow, 'flow', 2), lr('r_hl', 'Head loss', u.head, 'headloss', 2), { key: 'r_status', label: 'Status', model: true, on: true, get: e => res && li(e.id) >= 0 ? statusText(res.status[k][li(e.id)], e.type) : null }, { key: 'line', label: '.inp line', num: true, get: e => e.line }]
}

export function ModelTables({ m, feats, res, k, sel, onPick, town, run }: { m: any; feats: ModelFeatures; res: RunResult | null; k: number; sel: string[]; onPick: (id: string) => void; town: string; run: LoadedRun | null }) {
  const { user } = useSession()
  const types: T[] = (['junctions', 'reservoirs', 'tanks', 'pipes', 'pumps', 'valves'] as T[]).filter(t => m[t].length)
  const selSet = useMemo(() => new Set(sel), [sel])
  const firstSel = useMemo(() => sel.length ? types.find(t => m[t].some((e: any) => selSet.has(e.id))) : undefined, [sel])
  const [t, setT] = useState<T>(firstSel || 'pipes'); const [q, setQ] = useState(''); const [sort, setSort] = useState<{ key: string; asc: boolean }>({ key: 'id', asc: true })
  const [onlySel, setOnlySel] = useState(false); const [page, setPage] = useState(0); const [chooser, setChooser] = useState(false); const [filt, setFilt] = useState<{ key: string; op: '>' | '<' | '='; v: string }>({ key: '', op: '>', v: '' })
  useEffect(() => { if (firstSel) { setT(firstSel); setOnlySel(sel.length > 1) } }, [firstSel, sel.length])
  const cols = useMemo(() => tableCols(t, m, res, k), [t, m, res, k])
  const [shown, setShown] = useState<Record<string, Set<string>>>({})
  const vis = shown[t] || new Set(cols.filter(c => c.on).map(c => c.key)); const vcols = cols.filter(c => vis.has(c.key))
  const rows = useMemo(() => { const ql = q.trim().toLowerCase(); const fc = cols.find(c => c.key === filt.key); const fv = +filt.v
    let r = (m[t] as any[]).map((e, i) => ({ e, i }))
    if (onlySel) r = r.filter(x => selSet.has(x.e.id))
    if (ql) r = r.filter(x => cols.some(c => String(c.get(x.e, x.i) ?? '').toLowerCase().includes(ql)))
    if (fc && filt.v !== '') r = r.filter(x => { const v = fc.get(x.e, x.i); if (fc.num) { if (v == null || !Number.isFinite(fv)) return false; return filt.op === '>' ? v > fv : filt.op === '<' ? v < fv : v === fv } return String(v ?? '').toLowerCase() === filt.v.toLowerCase() })
    const sc = cols.find(c => c.key === sort.key) || cols[0]
    r.sort((a, b) => { const x = sc.get(a.e, a.i), y = sc.get(b.e, b.i); const d = x == null ? 1 : y == null ? -1 : sc.num ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true }); return sort.asc ? d : -d })
    return r }, [m, t, cols, q, sort, onlySel, selSet, filt])
  useEffect(() => setPage(0), [t, q, onlySel, filt, sort])
  const view = rows.slice(page * PAGE, page * PAGE + PAGE); const pages = Math.ceil(rows.length / PAGE)
  const head = vcols.map(c => c.label + (c.unit ? ` (${c.unit})` : '') + (c.model ? ' · Model' : ''))
  const data = () => rows.map(x => vcols.map(c => c.get(x.e, x.i)))
  const stamp = res && run ? `${run.label} · ${stepLabel(res, k)} IST` : 'model file only'
  const exp = (fmt: 'csv' | 'xls') => auditedDownload(user?.role, `${m.key}_${t}${res ? '_' + stepLabel(res, k).replace(/\D/g, '') : ''}.${fmt}`, fmt === 'csv' ? `# ${m.town_name} · ${m.inp} · ${stamp}\n` + csvOf(head, data()) : xlsOf(t, head, data()), fmt === 'csv' ? 'text/csv' : 'application/vnd.ms-excel', `${rows.length} ${t} · ${stamp}`)
  return (<section className="card mm-tables" aria-label="Element tables" data-testid="mm-table">
    <div className="mm-tbar">
      <div className="gis-tabs" role="tablist">{types.map(x => <button key={x} role="tab" aria-selected={t === x} onClick={() => setT(x)} data-testid={'tbl-' + x}>{x[0].toUpperCase() + x.slice(1)} <small>{m[x].length}</small></button>)}</div>
      <input className="inp" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} aria-label="Search the table" style={{ width: 160 }} />
      <select className="inp" value={filt.key} onChange={e => setFilt({ ...filt, key: e.target.value })} aria-label="Filter column"><option value="">Filter…</option>{cols.filter(c => c.key !== 'id').map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
      {filt.key && <><select className="inp" value={filt.op} onChange={e => setFilt({ ...filt, op: e.target.value as any })} aria-label="Filter operator" style={{ width: 52 }}><option>&gt;</option><option>&lt;</option><option>=</option></select><input className="inp" value={filt.v} onChange={e => setFilt({ ...filt, v: e.target.value })} aria-label="Filter value" style={{ width: 80 }} /></>}
      <label className="mm-chk"><input type="checkbox" checked={onlySel} onChange={e => setOnlySel(e.target.checked)} disabled={!sel.length} data-testid="tbl-only-sel" /> Only selected ({sel.length})</label>
      <span className="sp" />
      <div style={{ position: 'relative' }}><Button size="small" variant="secondary" onClick={() => setChooser(!chooser)} aria-expanded={chooser} data-testid="tbl-columns">Columns</Button>
        {chooser && <div className="mm-chooser" role="dialog" aria-label="Columns">{cols.map(c => <label key={c.key}><input type="checkbox" checked={vis.has(c.key)} disabled={c.key === 'id'} onChange={e => { const n = new Set(vis); e.target.checked ? n.add(c.key) : n.delete(c.key); setShown({ ...shown, [t]: n }) }} /> {c.label}{c.model ? ' · Model' : ''}</label>)}</div>}</div>
      <Button size="small" variant="secondary" onClick={() => exp('csv')} disabled={!canDownload(user?.role)} title={canDownload(user?.role) ? 'CSV of the filtered rows and shown columns' : NO_DOWNLOAD} data-testid="tbl-csv">CSV</Button>
      <Button size="small" variant="secondary" onClick={() => exp('xls')} disabled={!canDownload(user?.role)} title={canDownload(user?.role) ? 'Excel of the filtered rows and shown columns' : NO_DOWNLOAD} data-testid="tbl-xls">Excel</Button>
    </div>
    <div className="txt s mm-tnote">{rows.length.toLocaleString('en-IN')} of {m[t].length.toLocaleString('en-IN')} · Model columns: {stamp} · {town ? m.town_name : ''}</div>
    <div className="tbl-wrap"><table className="t mm-t"><thead><tr>{vcols.map(c => <th key={c.key} aria-sort={sort.key === c.key ? (sort.asc ? 'ascending' : 'descending') : 'none'} className={c.num ? 'num' : ''}><button className="th-sort" onClick={() => setSort({ key: c.key, asc: sort.key === c.key ? !sort.asc : true })}>{c.label}{c.unit ? <small> {c.unit}</small> : null}{c.model ? <span className="vk vk-model">Model</span> : null}{sort.key === c.key ? (sort.asc ? ' ▲' : ' ▼') : ''}</button></th>)}</tr></thead>
      <tbody>{view.map(x => <tr key={x.e.id} className={'cl' + (selSet.has(x.e.id) ? ' sel' : '')} tabIndex={0} aria-selected={selSet.has(x.e.id)} onClick={() => onPick(x.e.id)} onKeyDown={e => e.key === 'Enter' && onPick(x.e.id)}>{vcols.map(c => { const v = c.get(x.e, x.i); return <td key={c.key} className={c.num ? 'num' : ''}>{v == null || v === '' ? '–' : typeof v === 'number' ? v.toLocaleString('en-IN', { maximumFractionDigits: 4 }) : String(v)}</td> })}</tr>)}
        {!view.length && <tr><td colSpan={vcols.length} style={{ textAlign: 'center', padding: 18 }} className="txt s">No rows.</td></tr>}</tbody></table></div>
    {pages > 1 && <div className="mm-pager"><Button size="small" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button><span className="txt s">Page {page + 1} of {pages}</span><Button size="small" variant="secondary" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button></div>}
  </section>)
}
