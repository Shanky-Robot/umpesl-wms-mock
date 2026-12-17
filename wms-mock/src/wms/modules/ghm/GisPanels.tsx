// Side panels for the GIS map (v1.3 update from the Voltas-main PoC): style by attribute, map filter, GIS data checks,
// trace with direction, DMA details and the map print sheet. State lives in GisMap; these only render and report back.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@medusajs/ui'
import { THEMES, facets, filterActive, EMPTY_FILTER } from './gisTools'
import type { Band, Check, Filter, Issue, Theme, ThemeKey } from './gisTools'

const H = ({ children }: { children: React.ReactNode }) => <b style={{ fontWeight: 500 }}>{children}</b>
const Sub = ({ children }: { children: React.ReactNode }) => <div className="subtle" style={{ fontSize: 11, margin: '4px 0' }}>{children}</div>

/** M4-05 / M4-33: colour pipes or nodes by any attribute; the legend is built from the same bands as the map. */
export function ThemePanel({ theme, setTheme, method, setMethod, bands, hasModel }: { theme: ThemeKey | ''; setTheme: (t: ThemeKey | '') => void; method: 'count' | 'interval'; setMethod: (m: 'count' | 'interval') => void; bands: Band[]; hasModel: boolean }) {
  const t = THEMES.find(x => x.key === theme)
  return (<div data-testid="gis-theme">
    <select className="inp" aria-label="Colour the network by" data-testid="gis-theme-select" value={theme} onChange={e => setTheme(e.target.value as ThemeKey | '')} style={{ width: '100%', margin: '6px 0' }}>
      <option value="">Default (pipes by diameter)</option>
      <optgroup label="Pipes">{THEMES.filter(x => x.on === 'pipes').map(x => <option key={x.key} value={x.key} disabled={x.model && !hasModel}>{x.label}{x.model ? ' (model)' : ''}</option>)}</optgroup>
      <optgroup label="Nodes">{THEMES.filter(x => x.on === 'nodes').map(x => <option key={x.key} value={x.key} disabled={x.model && !hasModel}>{x.label}{x.model ? ' (model)' : ''}</option>)}</optgroup>
    </select>
    {t?.kind === 'num' && !['dia', 'pressure'].includes(t.key) && <div className="seg" role="group" aria-label="Band method" style={{ marginBottom: 6 }}>
      <button className={method === 'count' ? 'on' : ''} aria-pressed={method === 'count'} onClick={() => setMethod('count')}>Equal count</button>
      <button className={method === 'interval' ? 'on' : ''} aria-pressed={method === 'interval'} onClick={() => setMethod('interval')}>Equal interval</button></div>}
    {t && <Legend theme={t} bands={bands} />}
  </div>)
}
export function Legend({ theme, bands }: { theme: Theme; bands: Band[] }) {
  return (<div style={{ fontSize: 12, lineHeight: '20px' }} data-testid="gis-theme-legend">
    <div className="subtle" style={{ fontSize: 11 }}>{theme.label}{theme.model ? ' · modelled (EPANET 2.2)' : ''}</div>
    {bands.map(b => <div key={b.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden style={{ width: theme.on === 'pipes' ? 16 : 10, height: theme.on === 'pipes' ? 4 : 10, borderRadius: theme.on === 'pipes' ? 2 : 5, background: b.color, flex: 'none' }} /><span style={{ flex: 1 }}>{b.label}</span><span className="subtle">{b.count.toLocaleString('en-IN')}</span></div>)}
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: '#94a3b8' }} /><span className="subtle">No value</span></div>
  </div>)
}

/** M4-08: facets from the delivered data; always says how much of the network is shown. */
export function FilterPanel({ g, f, setF, matched, total, hasModel }: { g: any; f: Filter; setF: (f: Filter) => void; matched: number; total: number; hasModel: boolean }) {
  const fc = useMemo(() => facets(g), [g])
  const tog = (list: string[], v: string) => list.includes(v) ? list.filter(x => x !== v) : [...list, v]
  const num = (v: string) => v === '' ? undefined : Number(v)
  return (<div data-testid="gis-filter">
    <div className="ban info" role="status" style={{ margin: '6px 0', fontSize: 12 }} data-testid="gis-filter-count">{filterActive(f) ? <>Showing <b>{matched.toLocaleString('en-IN')}</b> of {total.toLocaleString('en-IN')} pipes</> : <>All {total.toLocaleString('en-IN')} pipes shown</>}</div>
    <div style={{ fontSize: 12 }}>Diameter (mm)</div>
    <div style={{ display: 'flex', gap: 4, margin: '4px 0 8px' }}>
      <select className="inp sm" aria-label="Minimum diameter" value={f.diaMin ?? ''} onChange={e => setF({ ...f, diaMin: num(e.target.value) })} style={{ flex: 1 }}><option value="">Any</option>{fc.dias.map(d => <option key={d} value={d}>≥ {Math.round(d)}</option>)}</select>
      <select className="inp sm" aria-label="Maximum diameter" value={f.diaMax ?? ''} onChange={e => setF({ ...f, diaMax: num(e.target.value) })} style={{ flex: 1 }}><option value="">Any</option>{fc.dias.map(d => <option key={d} value={d}>≤ {Math.round(d)}</option>)}</select></div>
    <div style={{ fontSize: 12 }}>Material</div>
    <div style={{ margin: '4px 0 8px' }}>{fc.mats.map(([m, n]) => <label key={m} className="chk" style={{ display: 'flex', gap: 6, fontSize: 12 }}><input type="checkbox" checked={f.mats.includes(m)} onChange={() => setF({ ...f, mats: tog(f.mats, m) })} /> <span style={{ flex: 1 }}>{m}</span><span className="subtle">{n}</span></label>)}</div>
    <div style={{ fontSize: 12 }}>DMA</div>
    <div style={{ margin: '4px 0 8px' }}>{fc.dmas.map(([m, n]) => <label key={m} className="chk" style={{ display: 'flex', gap: 6, fontSize: 12 }}><input type="checkbox" checked={f.dmas.includes(m)} onChange={() => setF({ ...f, dmas: tog(f.dmas, m) })} /> <span style={{ flex: 1 }}>{m}</span><span className="subtle">{n}</span></label>)}</div>
    <div style={{ fontSize: 12 }}>Modelled pressure range (m)</div>
    <div style={{ display: 'flex', gap: 4, alignItems: 'center', margin: '4px 0 8px' }} data-testid="gis-pressure-range">
      <input type="number" className="inp sm" aria-label="Minimum modelled pressure" disabled={!hasModel} min={0} max={70} placeholder="0" value={f.pMin ?? ''} onChange={e => setF({ ...f, pMin: num(e.target.value) })} style={{ flex: 1, minWidth: 0 }} />
      <span className="subtle">to</span>
      <input type="number" className="inp sm" aria-label="Maximum modelled pressure" disabled={!hasModel} min={0} max={70} placeholder="70" value={f.pMax ?? ''} onChange={e => setF({ ...f, pMax: num(e.target.value) })} style={{ flex: 1, minWidth: 0 }} /></div>
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '-4px 0 8px' }}>{[[0, 12, '< 12'], [0, 21, '< 21 norm'], [21, 70, '21–70']].map(([a, b, l]) => <button key={l} className="fpill" disabled={!hasModel} style={{ fontSize: 11 }} onClick={() => setF({ ...f, pMin: a as number, pMax: b as number })}>{l}</button>)}</div>
    {filterActive(f) && <button className="lnk" onClick={() => setF(EMPTY_FILTER)} data-testid="gis-filter-clear">Clear filter</button>}
    <SavedFilters f={f} setF={setF} />
  </div>)
}

/** M4-08: named filter sets, saved per browser (the real system keeps them per user). */
type Saved = { name: string; f: Filter }
const SF_KEY = 'wms-gis-filters'
function SavedFilters({ f, setF }: { f: Filter; setF: (f: Filter) => void }) {
  const [list, setList] = useState<Saved[]>(() => { try { return JSON.parse(localStorage.getItem(SF_KEY) || '[]') } catch { return [] } })
  const [name, setName] = useState('')
  const put = (l: Saved[]) => { setList(l); localStorage.setItem(SF_KEY, JSON.stringify(l)) }
  const save = () => { const n = name.trim(); if (!n || !filterActive(f)) return; put([...list.filter(x => x.name !== n), { name: n, f }]); setName('') }
  return (<div style={{ borderTop: '1px solid var(--border-base)', marginTop: 8, paddingTop: 8 }} data-testid="gis-saved-filters">
    <div style={{ fontSize: 12 }}>Saved filter sets</div>
    <div style={{ display: 'flex', gap: 4, margin: '4px 0' }}><input className="inp sm" aria-label="Name for this filter set" placeholder={filterActive(f) ? 'Name, e.g. Old CI mains' : 'Set a filter first'} disabled={!filterActive(f)} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} style={{ flex: 1, minWidth: 0 }} />
      <button className="btn btn-secondary btn-sm" disabled={!filterActive(f) || !name.trim()} onClick={save} data-testid="gis-filter-save">Save</button></div>
    {list.length === 0 ? <Sub>None saved yet.</Sub> : list.map(x => <div key={x.name} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, padding: '2px 0' }}>
      <button className="lnk" style={{ flex: 1, textAlign: 'left' }} onClick={() => setF(x.f)} data-saved-filter={x.name}>{x.name}</button>
      <button className="lnk" aria-label={`Delete filter set ${x.name}`} onClick={() => put(list.filter(y => y.name !== x.name))}>Delete</button></div>)}
  </div>)
}

/** M4-17: computed checks; each finding can be shown on the map. */
export function QaPanel({ checks, onShow }: { checks: Check[]; onShow: (c: Check, i?: Issue) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const bad = checks.filter(c => c.issues.length).length
  return (<div data-testid="gis-qa">
    <Sub>Run on the delivered layers each time the map opens. {bad ? `${bad} of ${checks.length} checks have findings.` : 'All checks pass.'}</Sub>
    {checks.map(c => <div key={c.key} style={{ borderTop: '1px solid var(--border-base)', padding: '6px 0' }} data-check={c.key}>
      <button className="lnk" style={{ display: 'flex', width: '100%', textAlign: 'left', gap: 6, color: 'inherit' }} aria-expanded={open === c.key} onClick={() => setOpen(open === c.key ? null : c.key)} title={c.help}>
        <span aria-hidden style={{ color: c.issues.length ? '#d97706' : '#16a34a' }}>{c.issues.length ? '●' : '✓'}</span><span style={{ flex: 1, fontSize: 12 }}>{c.label}</span><b style={{ fontWeight: 500, fontSize: 12 }}>{c.issues.length}</b></button>
      {open === c.key && <div style={{ fontSize: 12, marginTop: 4 }}><Sub>{c.help}</Sub>
        {c.issues.length > 0 && <button className="lnk" onClick={() => onShow(c)} data-testid="gis-qa-showall">Show all on the map</button>}
        {c.issues.slice(0, 30).map(i => <div key={i.id}><button className="lnk" onClick={() => onShow(c, i)}>{i.id}</button> <span className="subtle">{i.note}</span></div>)}
        {c.issues.length > 30 && <Sub>First 30 of {c.issues.length} shown; export the attribute table for the full list.</Sub>}</div>}
    </div>)}
  </div>)
}

/** M4-14: direction switch (Voltas trace.js); says whether the trace follows modelled flow or connectivity only. */
export function TraceTool({ dir, setDir, onRun, onSource, r, note }: { dir: 'down' | 'up'; setDir: (d: 'down' | 'up') => void; onRun: () => void; onSource: () => void; r: any; note?: string }) {
  return (<div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid var(--border-base)' }}>
    <H>Source-to-end trace</H><Sub>Select a tank, node, pipe, valve, pump or service point, then trace.</Sub>
    <div className="seg" role="group" aria-label="Trace direction" style={{ margin: '4px 0 8px' }}>
      <button className={dir === 'down' ? 'on' : ''} aria-pressed={dir === 'down'} onClick={() => setDir('down')} data-testid="trace-down">Downstream</button>
      <button className={dir === 'up' ? 'on' : ''} aria-pressed={dir === 'up'} onClick={() => setDir('up')} data-testid="trace-up">Upstream</button></div>
    <div style={{ display: 'flex', gap: 6 }}><Button size="small" onClick={onRun} data-testid="trace-run">Trace {dir === 'down' ? 'downstream' : 'upstream'}</Button><Button size="small" variant="secondary" onClick={onSource} data-testid="trace-source">Path to source</Button></div>
    {note && <Sub>{note}</Sub>}
    {r?.kind === 'trace' && <dl className="kv" style={{ marginTop: 8 }} aria-live="polite" data-testid="trace-result"><dt>From</dt><dd>{r.from}</dd><dt>{r.dir === 'up' ? 'Upstream' : 'Downstream'} pipes</dt><dd>{r.pipes} · {r.len.toLocaleString('en-IN')} m</dd><dt>Nodes</dt><dd>{r.nodes}</dd><dt>Service points</dt><dd>{r.consumers.toLocaleString('en-IN')}</dd><dt>Method</dt><dd>{r.directional ? 'Follows modelled flow (EPANET, base demand)' : 'Connectivity only (no model run)'}</dd></dl>}
    {r?.kind === 'source' && <dl className="kv" style={{ marginTop: 8 }} aria-live="polite" data-testid="trace-result"><dt>From</dt><dd>{r.from}</dd><dt>Nearest source</dt><dd>{r.to}</dd><dt>Path</dt><dd>{r.pipes} links · {r.len.toLocaleString('en-IN')} m</dd><dt>Method</dt><dd>Shortest path by pipe length</dd></dl>}
  </div>)
}

/** DMA click: summary from the delivered GIS plus links to the existing water-balance pages (M5-01). */
export function DmaCard({ g, label, pres }: { g: any; label: string; pres: any }) {
  const s = useMemo(() => {
    const isSub = !label.startsWith('DMA-'); const inD = (p: any) => isSub ? 'Sub-DMA' + p.sub === label || p.sub === label.replace(/^Sub-DMA/, '') : p.dma === label
    const pipes = g.pipes.features.filter((f: any) => inD(f.properties)); const nodes = g.nodes.features.filter((f: any) => inD(f.properties))
    const ps = nodes.map((f: any) => pres?.pressure[f.properties.id]).filter((v: any) => typeof v === 'number')
    return { pipes: pipes.length, len: Math.round(pipes.reduce((a: number, f: any) => a + (f.properties.len || 0), 0)), nodes: nodes.length, cons: (g.consumers?.features || []).filter((f: any) => inD(f.properties)).length,
      pMean: ps.length ? ps.reduce((a: number, b: number) => a + b, 0) / ps.length : null, low: ps.filter((v: number) => v < 21).length }
  }, [g, label, pres])
  return (<div data-testid="gis-dma-card"><H>{label.replace('Sub-DMA', 'Sub-DMA ')}</H>
    <dl className="kv" style={{ marginTop: 8 }}><dt>Pipes</dt><dd>{s.pipes} · {s.len.toLocaleString('en-IN')} m</dd><dt>Nodes</dt><dd>{s.nodes}</dd><dt>Service points</dt><dd>{s.cons.toLocaleString('en-IN')}</dd>
      {s.pMean !== null && <><dt>Mean modelled pressure</dt><dd>{s.pMean.toFixed(1)} m · {s.low} below 21 m</dd></>}</dl>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8, fontSize: 12 }}><Link to="/water-balance">Water balance and NRW</Link><Link to="/water-balance/mnf">Night flow (MNF)</Link><Link to="/water-balance/loss-events">Loss events</Link></div>
    <Sub>Balance and night flow come from the meters, not the GIS.</Sub></div>)
}

/** TP-10 / M8: printable map sheet (A4 / A3), true scale, legend, north arrow; printed with the browser (Save as PDF). */
export function PrintSheet({ img, title, sub, groundW, legend, notes, onClose }: { img: string; title: string; sub: string; groundW: number; legend: React.ReactNode; notes: string[]; onClose: () => void }) {
  const [paper, setPaper] = useState<'a4l' | 'a4p' | 'a3l' | 'a3p'>('a4l')
  // printed map width (mm) for each sheet, less 20 mm margins; ratio = ground width / printed width
  const mm = { a4l: 277, a4p: 190, a3l: 400, a3p: 277 }[paper]; const ratio = Math.round(groundW * 1000 / mm / 50) * 50
  const nice = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000].reduce((a, v) => v <= groundW / 5 ? v : a, 10)
  return (<div className="gis-print-wrap" role="dialog" aria-label="Print map" data-testid="gis-print">
    <div className="gis-print-bar"><b>Print map</b>
      <select className="inp sm" aria-label="Paper" value={paper} onChange={e => setPaper(e.target.value as any)}><option value="a4l">A4 landscape</option><option value="a4p">A4 portrait</option><option value="a3l">A3 landscape</option><option value="a3p">A3 portrait</option></select>
      <Button size="small" onClick={() => window.print()} data-testid="gis-print-go">Print or save as PDF</Button><Button size="small" variant="secondary" onClick={onClose}>Close</Button></div>
    <style>{`@page { size: ${paper.startsWith('a3') ? 'A3' : 'A4'} ${paper.endsWith('l') ? 'landscape' : 'portrait'}; margin: 10mm }`}</style>
    <div className={'gis-sheet ' + paper}>
      <div className="gs-h"><div><div className="gs-t">{title}</div><div className="gs-s">{sub}</div></div><div className="gs-n" aria-label="North">▲<br />N</div></div>
      <div className="gs-map"><img src={img} alt={`Map: ${title}`} /></div>
      <div className="gs-f">
        <div className="gs-leg">{legend}</div>
        <div><div className="gs-bar"><span style={{ width: `${(nice / groundW) * mm}mm` }} /></div><div className="gs-s">{nice.toLocaleString('en-IN')} m · scale about 1:{ratio.toLocaleString('en-IN')} on {paper.startsWith('a3') ? 'A3' : 'A4'}</div>
          {notes.map(n => <div key={n} className="gs-s">{n}</div>)}</div>
      </div>
    </div>
  </div>)
}
