// v1.4 §4.7 · Read-only model panels from the .inp: Patterns, Curves, Controls / Rules in plain English, Options / Times,
// Energy, Quality ("Shown for reference – water quality is not simulated in Phase 1"). Nothing here can be edited (M4-12).
import { useMemo, useState } from 'react'
import { LineChart } from '../shr/charts'
import { controlText, timeSec } from './inp'
import { buildFeatures } from './modelGeo'

const P = (k: string, l: string) => ({ k, l })
export const PANELS = [P('patterns', 'Patterns'), P('curves', 'Curves'), P('controls', 'Controls and rules'), P('options', 'Options and times'), P('energy', 'Energy'), P('quality', 'Quality')]

export function ModelPanels({ m }: { m: any }) {
  const [p, setP] = useState('patterns')
  return (<section className="card p-3 mm-panels" data-testid="mm-panels">
    <div className="gis-tabs" role="tablist" aria-label="Model data">{PANELS.map(x => <button key={x.k} role="tab" aria-selected={p === x.k} onClick={() => setP(x.k)} data-testid={'panel-' + x.k}>{x.l}</button>)}</div>
    <div className="txt s" style={{ margin: '6px 0' }}>Read-only, from {m.inp}. Editing the model is not in Phase 1 (M4-12).</div>
    {p === 'patterns' && <Patterns m={m} />}{p === 'curves' && <Curves m={m} />}{p === 'controls' && <Controls m={m} />}{p === 'options' && <Options m={m} />}{p === 'energy' && <Energy m={m} />}{p === 'quality' && <Quality m={m} />}
  </section>)
}
function Patterns({ m }: { m: any }) {
  const ids = Object.keys(m.patterns); const [id, setId] = useState(ids[0]); const step = timeSec(m.times['PATTERN TIMESTEP'] || '1:00') / 3600
  const used = useMemo(() => { const c: Record<string, number> = {}; for (const j of m.junctions) for (const d of j.demands || [[0, j.pattern]]) { const k = d[1] || m.options.PATTERN || '1'; c[k] = (c[k] || 0) + 1 } for (const pu of m.pumps) if (pu.pattern) c[pu.pattern] = (c[pu.pattern] || 0) + 1; return c }, [m])
  if (!ids.length) return <div className="txt s">No patterns in the model.</div>
  const v: number[] = m.patterns[id]; const labels = v.map((_, i) => { const h = i * step; return `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}` })
  return <div className="grid2"><table className="t"><thead><tr><th>Pattern</th><th className="num">Steps</th><th className="num">Average</th><th className="num">Min</th><th className="num">Max</th><th className="num">Used by</th></tr></thead>
    <tbody>{ids.map(k => { const a: number[] = m.patterns[k]; return <tr key={k} className={'cl' + (k === id ? ' sel' : '')} onClick={() => setId(k)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setId(k)}><td>{k}</td><td className="num">{a.length}</td><td className="num">{(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3)}</td><td className="num">{Math.min(...a)}</td><td className="num">{Math.max(...a)}</td><td className="num">{used[k] || 0}</td></tr> })}</tbody></table>
    <LineChart title={`${id} · multiplier (step ${step} h)`} labels={labels} series={[{ name: id, values: v }]} unit="×" dec={2} height={200} /></div>
}
function Curves({ m }: { m: any }) {
  const ids = Object.keys(m.curves); const [id, setId] = useState(ids[0]); if (!ids.length) return <div className="txt s">No curves in the model.</div>
  const c = m.curves[id]; const ax: Record<string, [string, string]> = { PUMP: [`Flow (${m.units.flow})`, `Head (${m.units.head})`], EFFICIENCY: [`Flow (${m.units.flow})`, 'Efficiency (%)'], VOLUME: [`Depth (${m.units.len})`, `Volume (${m.units.volume})`], HEADLOSS: [`Flow (${m.units.flow})`, `Head loss (${m.units.head})`] }
  const [xl, yl] = ax[c.type] || ['X', 'Y']; const usedBy = [...m.pumps.filter((p: any) => p.head === id || p.efficiency === id).map((p: any) => p.id), ...m.tanks.filter((t: any) => t.curve === id).map((t: any) => t.id), ...m.valves.filter((v: any) => v.type === 'GPV' && v.setting === id).map((v: any) => v.id)]
  return <div className="grid2"><table className="t"><thead><tr><th>Curve</th><th>Type</th><th className="num">Points</th></tr></thead><tbody>{ids.map(k => <tr key={k} className={'cl' + (k === id ? ' sel' : '')} onClick={() => setId(k)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setId(k)}><td>{k}</td><td>{m.curves[k].type}</td><td className="num">{m.curves[k].pts.length}</td></tr>)}</tbody></table>
    <div><b>{id}</b> · {c.type} · used by {usedBy.join(', ') || 'nothing'}<table className="t mt-1"><thead><tr><th className="num">{xl}</th><th className="num">{yl}</th></tr></thead><tbody>{c.pts.map((p: number[], i: number) => <tr key={i}><td className="num">{+p[0].toFixed(3)}</td><td className="num">{+p[1].toFixed(3)}</td></tr>)}</tbody></table>
      {c.pts.length === 1 && c.type === 'PUMP' && <div className="txt s">One-point pump curve: EPANET builds the curve through this design point, 133 % of its head at zero flow and zero head at twice its flow.</div>}</div></div>
}
function Controls({ m }: { m: any }) {
  const f = useMemo(() => buildFeatures(m), [m])
  return <div><h4 className="mm-h">[CONTROLS] · {m.controls.length}</h4>{m.controls.length ? <ol className="txt">{m.controls.map((c: string, i: number) => <li key={i}>{controlText(c, f.kindOf)} <code className="txt s">{c}</code></li>)}</ol> : <div className="txt s">No simple controls.</div>}
    <h4 className="mm-h">[RULES] · {m.rules.length}</h4>{m.rules.length ? <ol className="txt">{m.rules.map((r: string, i: number) => <li key={i}><pre className="code">{r}</pre></li>)}</ol> : <div className="txt s">No rule-based controls.</div>}
    <div className="txt s">Controls run inside the model only. The WMS sends no command to any pump or valve (SEC-01).</div></div>
}
const KV = ({ o }: { o: Record<string, any> }) => <dl className="mm-dl">{Object.entries(o).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
function Options({ m }: { m: any }) {
  const u = m.units
  return <div className="grid2"><div><h4 className="mm-h">[OPTIONS]</h4><KV o={m.options} /><div className="txt s">Units: flow {u.flow}, length {u.len}, diameter {u.diam}, pressure {u.pressure} · headloss {u.headloss_formula} · roughness {u.roughness}.</div></div>
    <div><h4 className="mm-h">[TIMES]</h4><KV o={m.times} /><h4 className="mm-h">[REPORT]</h4>{Object.keys(m.report || {}).length ? <KV o={m.report} /> : <div className="txt s">Defaults.</div>}</div></div>
}
function Energy({ m }: { m: any }) {
  return <div><h4 className="mm-h">[ENERGY]</h4><KV o={m.energy.global} />{Object.keys(m.energy.pumps).length > 0 && <table className="t mt-1"><thead><tr><th>Pump</th><th>Setting</th></tr></thead><tbody>{Object.entries(m.energy.pumps).map(([k, v]: any) => <tr key={k}><td>{k}</td><td>{Object.entries(v).map(([a, b]) => `${a} ${b}`).join(' · ')}</td></tr>)}</tbody></table>}
    <div className="txt s mt-1">Pump energy per run is in Simulations › results (Model). Global price 0 means cost is not modelled.</div></div>
}
function Quality({ m }: { m: any }) {
  return <div><div className="ban info" data-testid="quality-note">Shown for reference – water quality is not simulated in Phase 1.</div>
    <h4 className="mm-h">Quality options</h4><KV o={m.quality.options || {}} />
    <h4 className="mm-h">[QUALITY] initial values · {m.quality.initial?.length || 0}</h4><h4 className="mm-h">[SOURCES] · {m.quality.sources?.length || 0}</h4>
    <h4 className="mm-h">[REACTIONS]</h4><pre className="code">{(m.quality.reactions || []).join('\n') || '—'}</pre></div>
}
