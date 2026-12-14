// Instrument-wise graphs (BA prompt v1.2 §8): the tag drawer opened from any live value, the graph set on site, plant,
// asset and twin pages, and the Trends workspace (M2-06, W-15: up to 8 tags, 2 y-axes, period compare, export).
import { useEffect, useMemo, useState } from 'react'
import { Drawer, Button } from '@medusajs/ui'
import { Link } from 'react-router-dom'
import { now } from '@mock/db'
import { useSession } from '../../auth/session'
import { TagChart, RangePicker, KindLegend, type Spec } from './TagChart'
import { INSTRUMENT_TYPES, typeOf, tagDef, liveSample, modelSample, dailyVolumes, ALL_TAGS } from './instruments'
import { EQUIPMENT } from './equipment'
import { ThreeGraphs } from './Electrical'
import { Page } from '../shr/kit'
import type { Screen } from '../../spec/registry'

const GKEY: Record<number, string> = { 1: 'live', 2: 'sim', 3: 'ds' }
type Unit = 'm3h' | 'lps' | 'bar' | 'm' | 'pct'
const conv = (unit: string, u: Unit | undefined) => (v: number | null) => v == null ? null : unit === 'm³/h' && u === 'lps' ? +(v / 3.6).toFixed(2) : unit === 'm' && u === 'bar' ? +(v / 10.197).toFixed(3) : v
const unitLabel = (unit: string, u?: Unit) => unit === 'm³/h' && u === 'lps' ? 'L/s' : unit === 'm' && u === 'bar' ? 'bar' : unit

/** Graph set for one tag: Graph 1 Live, Graph 2 Model (or "Not available"), Graph 3 Datasheet range, plus Overlay. */
export function InstrumentGraphs({ tag, hoursInit = 24, compact = false, inDrawer = false }: { tag: string; hoursInit?: number; compact?: boolean; inDrawer?: boolean }) {
  const { perms } = useSession()
  const def = INSTRUMENT_TYPES[typeOf(tag)]; const td = tagDef(tag)
  const [hours, setHours] = useState(hoursInit); const [custom, setCustom] = useState<[string, string]>(['2026-12-01', '2026-12-09'])
  const [overlay, setOverlay] = useState(false); const [compare, setCompare] = useState(false); const [tab, setTab] = useState<1 | 2 | 3>(1)
  const [u, setU] = useState<Unit | undefined>(() => (localStorage.getItem('wms-unit-' + def.unit) as Unit) || undefined)
  useEffect(() => { if (u) localStorage.setItem('wms-unit-' + def.unit, u) }, [u, def.unit])
  const [from, to] = useMemo(() => hours === -1 ? [Date.parse(custom[0] + 'T00:00:00+05:30'), Math.min(now(), Date.parse(custom[1] + 'T23:59:00+05:30'))] : [now() - hours * 3600e3, now()], [hours, custom])
  if (typeOf(tag) === 'ELEC') { const eq = EQUIPMENT.find(e => e.tags.includes(tag)) || EQUIPMENT.find(e => e.id === 'EQ-JHS-PMP-03')!; return <ThreeGraphs eq={eq} compact={compact} /> }
  if (!td) return <div className="na-graph"><b>{tag}</b><div>No data received yet</div><small>The instrument is configured but no value has arrived (M2-15).</small></div>
  const c = conv(def.unit, u); const unit = unitLabel(td.unit || def.unit, u)
  const isState = def.type === 'VALVE' || def.type === 'PUMP'
  const live: Spec = { name: `${tag} · ${td.label}`, kind: 'live', unit, step: isState, sample: t => { const r = liveSample(tag, t); return { v: c(r.v), q: r.q } } }
  const prev: Spec = { name: `${tag} · last week`, kind: 'live', unit, color: '#94a3b8', sample: t => { const r = liveSample(tag, t - 7 * 864e5); return { v: c(r.v), q: r.q } } }
  const model: Spec | null = def.model && modelSample(tag, Math.min(to, Date.parse('2026-12-09T12:00:00+05:30'))) != null ? { name: `${tag} · Model`, kind: 'model', unit, step: isState, sample: t => c(modelSample(tag, t)), note: 'Run R-JHS-0412 · model JHS v3 · 48 h EPS from 08-12-2026 06:00 IST' } : null
  const range = def.range ? { lo: c(def.range[0])!, hi: c(def.range[1])!, label: `Datasheet range ${def.range[0]}–${def.range[1]} ${def.unit}`, tone: 'range' as const } : null
  const baseline = !isState && def.type !== 'TOT' ? { lo: c(td.lo)!, hi: c(td.hi)!, label: '30-day baseline band (M2-13)', tone: 'baseline' as const } : null
  const refs = def.refs.map(r => ({ ...r, y: c(r.y)! }))
  const bands = [...def.bands, ...(baseline ? [baseline] : [])]
  const markers = typeOf(tag) === 'PIT' && /33\d/.test(tag) ? [{ t: Date.parse('2026-12-09T17:42:00+05:30'), label: 'ALM-JHS-2301' }] : []
  const units = def.unit === 'm³/h' ? [['m3h', 'm³/h'], ['lps', 'L/s']] : def.unit === 'm' && def.type === 'PIT' ? [['m', 'm head'], ['bar', 'bar']] : []
  const masked = !perms?.personal_data
  const cell = (n: number, el: React.ReactNode, src: React.ReactNode) => <div className="g3-cell" data-graph={GKEY[n]}>{el}<div className="g-src">Source: {src}</div></div>
  const g1 = cell(1, <TagChart title={`1 · Live${compare ? ' vs last week' : ''}`} specs={compare ? [live, prev] : [live]} from={from} to={to} refs={refs} bands={bands} markers={markers} height={compact ? 180 : 220} compact={compact} exportName={tag + '_live'} masked={masked} now={now()} />, <>tag {tag} · site {td.site} · PLC push every {td.interval_s} s</>)
  const g2 = model ? cell(2, <TagChart title="2 · Simulated / Model" specs={[model]} from={from} to={to} refs={refs} height={compact ? 180 : 220} compact={compact} exportName={tag + '_model'} />, <>model JHS v3 · run <Link to="/hydraulic-model/runs">R-JHS-0412</Link> · linked element (M4-35)</>)
    : <div className="g3-cell" data-graph="sim"><div className="na-graph" role="note"><b>2 · Simulated / Model</b><div>Not available</div><small>{def.modelNote}{def.model ? ' (outside the run horizon)' : ''}</small></div></div>
  const g3 = range ? cell(3, <TagChart title="3 · Datasheet range" specs={[live]} bands={[range]} from={from} to={to} height={compact ? 180 : 220} compact={compact} exportName={tag + '_datasheet'} />, def.rangeNote)
    : <div className="g3-cell" data-graph="ds"><div className="na-graph" role="note"><b>3 · Datasheet</b><div>{def.type === 'VALVE' || def.type === 'PUMP' ? 'Not applicable' : 'Not available'}</div><small>{def.rangeNote || 'No datasheet range for this tag.'}</small></div></div>
  return (<section className={'inst-graphs' + (inDrawer ? ' in-drawer' : '')} data-tag-graphs={tag}>
    <div className="tg-head"><b>{tag}</b> <span className="bdg b-grey">{def.label}</span> <KindLegend kinds={model ? ['live', 'model'] : ['live']} /><span className="sp" />
      {!compact && <RangePicker hours={hours} setHours={setHours} custom={custom} setCustom={setCustom} />}</div>
    {!compact && <div className="flex flex-wrap gap-3 items-center txt s">
      {units.length > 0 && <span role="group" aria-label="Unit">Unit {units.map(([k, l]) => <button key={k} className={'fpill ' + ((u || units[0][0]) === k ? 'on' : '')} onClick={() => setU(k as Unit)}>{l}</button>)}</span>}
      <label className="sw-l"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} /> Compare with last week</label>
      <label className="sw-l"><input type="checkbox" role="switch" checked={overlay} onChange={e => setOverlay(e.target.checked)} /> Overlay</label>
      <span>{def.extra}</span></div>}
    {overlay ? <TagChart title={`${tag} · Live, Model and datasheet range on one chart`} specs={[live, ...(model ? [model] : [])]} refs={refs} bands={[...(range ? [range] : []), ...bands]} markers={markers} from={from} to={to} height={260} exportName={tag + '_overlay'} masked={masked} now={now()} />
      : <><div className="g3-tabs" role="tablist" aria-label="Graph">{([1, 2, 3] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{k === 1 ? 'Live' : k === 2 ? 'Simulated' : 'Datasheet'}</button>)}</div>
        <div className={'g3 g3-show-' + (tab === 1 ? 'live' : tab === 2 ? 'sim' : 'ds')}>{g1}{g2}{g3}</div></>}
    {def.type === 'FIT' && !compact && <TagChart title={`${tag} · daily volume (from the totaliser)`} specs={[{ name: 'Daily volume', kind: 'live', unit: 'm³', bars: true, points: dailyVolumes(tag) }]} from={now() - 8 * 864e5} to={now()} height={160} exportName={tag + '_daily'} />}
    {def.type === 'RLT' && !compact && (() => { const l = liveSample(tag, now()).v; const ago = liveSample(tag, now() - 3600e3).v; const fall = l != null && ago != null ? ago - l : null
      return <div className="txt s" data-extra="days-to-empty">Level {l ?? '—'} m ({l != null ? Math.round(l * 10) : '—'} %) · {fall && fall > 0 ? <>falling {fall.toFixed(2)} m/h → empty in about <b>{(l! / fall / 24).toFixed(1)} days</b> at this rate (TP-13)</> : 'not falling: no days-to-empty'}</div> })()}
    {def.type === 'CDS' && !compact && (() => { const lph = liveSample(tag, now()).v; const q = liveSample('FIT 302', now()).v
      return <div className="txt s" data-extra="dose">Dose per m³ (Proposed): {lph != null && q ? <b>{(lph / q * 1000).toFixed(1)} mL/m³</b> : '—'} = dosing {lph ?? '—'} LPH ÷ flow {q ?? '—'} m³/h (FIT 302)</div> })()}
    {def.type === 'PUMP' && !compact && <div className="txt s">Starts today 2 · run hours today {((now() % 864e5) / 3600e3 > 10 ? 5 : 2.4).toFixed(1)} h · total run hours 18,412 h (PMP_RUN_HR) · no control from WMS (SEC-01).</div>}
  </section>)
}

/** Global tag drawer: any element with data-tag inside the console opens the graphs for that tag. */
export function TagDrawer() {
  const [tag, setTag] = useState<string | null>(null)
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest?.('[data-tag]') as HTMLElement | null
      // A live value inside an element that opens its own card (P&ID symbol, engine overlay) is handled by that card:
      // opening the drawer as well stacked two right-hand panels (UI-01).
      if (!el || el.closest('.tag-drawer') || el.closest('[data-no-drawer]') || el.closest('[data-open], .m2-root .ov')) return
      const id = el.getAttribute('data-tag'); if (!id || !(tagDef(id) || EQUIPMENT.some(x => x.tags.includes(id)))) return
      setTag(id)
    }
    document.addEventListener('click', f); const g = (e: Event) => setTag((e as CustomEvent).detail); window.addEventListener('wms-tag', g)
    return () => { document.removeEventListener('click', f); window.removeEventListener('wms-tag', g) }
  }, [])
  return (<Drawer open={!!tag} onOpenChange={o => !o && setTag(null)}>
    <Drawer.Content className="tag-drawer">
      <Drawer.Header><Drawer.Title>Tag graphs · {tag}{tag && tagDef(tag) ? ` · ${tagDef(tag)!.label}` : ''}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="overflow-y-auto">{/* The drawer renders in a portal outside the shell, so the chart styles (scoped under .v12) need their own scope (UI-05). */}<div className="v12 in-drawer" style={{ height: 'auto', background: 'transparent' }}>{tag && <InstrumentGraphs key={tag} tag={tag} inDrawer />}</div></Drawer.Body>
      <Drawer.Footer><Link className="btn btn-secondary" to={`/scada/trends?tags=${encodeURIComponent(tag || '')}`} onClick={() => setTag(null)}>Open in Trends</Link><Button onClick={() => setTag(null)}>Close</Button></Drawer.Footer>
    </Drawer.Content>
  </Drawer>)
}
export const openTag = (id: string) => window.dispatchEvent(new CustomEvent('wms-tag', { detail: id }))

/** Trends workspace (replaces the generic Trends screen M2-100): instrument-wise graphs and a multi-tag chart. */
export function TrendsWorkspace({ screen }: { screen: Screen }) {
  const init = new URLSearchParams(location.search).get('tags')?.split(',').filter(Boolean) || ['PIT 331', 'FIT 332']
  const [tags, setTags] = useState<string[]>(init.slice(0, 8)); const [hours, setHours] = useState(24); const [focus, setFocus] = useState(init[0])
  const from = now() - hours * 3600e3, to = now()
  const units = [...new Set(tags.map(t => tagDef(t)?.unit || ''))]
  const tooMany = units.length > 2
  const specs: Spec[] = tags.filter(t => tagDef(t)).map(t => { const td = tagDef(t)!; return { name: `${t} · ${td.label}`, kind: 'live', unit: td.unit, axis: units.indexOf(td.unit) === 1 ? 1 : 0, step: ['VALVE', 'PUMP'].includes(typeOf(t)), sample: (x: number) => liveSample(t, x) } })
  const add = (t: string) => { if (tags.includes(t)) return; if (tags.length >= 8) return; const u2 = [...new Set([...tags, t].map(x => tagDef(x)?.unit || ''))]; if (u2.length > 2) return; setTags([...tags, t]) }
  return (<Page id={screen.id} title="Trends" sub="Instrument-wise graphs for every tag: 1 day to 1 year, up to 8 tags on one time axis, at most 2 y-axes (M2-06, W-15). Click any live value anywhere to open its graphs.">
    <div className="card p-3 mb-3"><div className="flex flex-wrap gap-2 items-center"><b>Tags ({tags.length}/8)</b>{tags.map(t => <span key={t} className="chip">{t}<button aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter(x => x !== t))}>×</button></span>)}
      <select className="inp" aria-label="Add a tag" value="" onChange={e => add(e.target.value)}><option value="">+ Add tag…</option>{ALL_TAGS.filter(t => !tags.includes(t.id)).map(t => { const u2 = [...new Set([...tags, t.id].map(x => tagDef(x)?.unit || ''))]; return <option key={t.id} value={t.id} disabled={u2.length > 2}>{t.id} · {t.label} ({t.unit || 'state'}){u2.length > 2 ? ' – a 3rd unit needs a 3rd axis' : ''}</option> })}</select>
      <span className="sp" /><RangePicker hours={hours} setHours={h => setHours(h === -1 ? 720 : h)} /></div>
      {tooMany && <div className="ban warn">At most 2 y-axes: remove a tag with a third unit.</div>}</div>
    <TagChart title="Multi-tag chart" specs={specs} from={from} to={to} height={300} exportName="trends_multi_tag" now={now()} />
    <div className="flex gap-2 items-center mt-4 mb-2 flex-wrap"><b>Graph set for</b>{tags.map(t => <button key={t} className={'fpill ' + (focus === t ? 'on' : '')} onClick={() => setFocus(t)}>{t}</button>)}</div>
    {focus && <InstrumentGraphs key={focus} tag={focus} />}
    <div className="card p-3 mt-4"><b>Every instrument type</b><div className="txt s">One example tag per type in §8.2; each opens its own graph set.</div>
      <div className="flex flex-wrap gap-2 mt-2" data-no-drawer>{[['FIT 302', 'FIT'], ['PIT 301', 'PIT'], ['LIT 901', 'RLT'], ['HLT 303', 'HLT'], ['NTU 304', 'NTU'], ['RCA 305', 'RCA'], ['PHA 106', 'PHA'], ['CDS 107', 'CDS'], ['MOV 311', 'MOV'], ['FCV 330', 'FCV'], ['Pump 001.RUN', 'Pump'], ['Pump 001.IR', 'Electrical']].map(([t, l]) => <button key={t} className="btn btn-secondary btn-sm" data-tag={t} onClick={() => { if (!tags.includes(t)) add(t); setFocus(t) }}>{l} · {t}</button>)}</div></div>
  </Page>)
}
