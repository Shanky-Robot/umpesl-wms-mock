// Electrical equipment: three graphs side by side for the same period – Live, Simulated, Datasheet – plus an Overlay
// switch with the deviation in % (BA prompt v1.2 §8.3; PRD EN-09 (EXP), M2-13 (MVP), M4-26). Read-only (SEC-01).
import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts/core'
import { LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, MarkAreaComponent, MarkPointComponent, LegendComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { Link } from 'react-router-dom'
import { now } from '@mock/db'
import { useV12 } from '@mock/v12'
import { TagChart, KindLegend, type Spec } from './TagChart'
import { EQUIPMENT, PUMPS, EQ_LABEL, fitCurve, effAt, hydKw, liveElec, elecAlerts, ETAWAH_KW, ETAWAH_EXAMPLE, type Equipment } from './equipment'
import { pumpLabel, pumpRec } from '@mock/master'
echarts.use([LineChart, ScatterChart, GridComponent, TooltipComponent, MarkAreaComponent, MarkPointComponent, LegendComponent, SVGRenderer])

export function FormulaTip({ id, text }: { id: string; text: string }) {
  return <span className="ftip" tabIndex={0} role="note" aria-label={`${id}: ${text}`} title={`${id}: ${text}`}>ⓘ<span className="ftip-pop"><b>{id}</b> {text}</span></span>
}
export const F36_TIP = `P = √3 × V × I × PF ÷ 1000. Worked example (PRD 16.4, Etawah): V ${ETAWAH_EXAMPLE.v.join('/')}, I ${ETAWAH_EXAMPLE.i.join('/')}, PF ${ETAWAH_EXAMPLE.pf} → ${ETAWAH_KW.toFixed(3)} kW. PF 0.85 is used as an estimate when the PF is not sent.`
function NotAvailable({ title, why }: { title: string; why: string }) {
  return <div className="na-graph" role="note"><b>{title}</b><div>Not available</div><small>{why}</small></div>
}
/** Pump Q–H, efficiency and power curves from the datasheet (F-34, F-35) with the live operating point and the
 *  75–120 % operating window shaded; optional model curve and simulated point (M4-26). */
export function PumpCurveChart({ pumpId, live, sim, height = 240 }: { pumpId: string; live?: { q: number; h: number } | null; sim?: { q: number; h: number } | null; height?: number }) {
  const v = useV12(); const p = PUMPS.find(x => x.id === pumpId)!; const c = fitCurve(p, v.curves[p.id])
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const ch = echarts.init(box.current, undefined, { renderer: 'svg' }); const ro = new ResizeObserver(() => ch.resize()); ro.observe(box.current)
    const qs = Array.from({ length: 41 }, (_, i) => Math.round(c.qMax * i / 40))
    const fg = getComputedStyle(document.documentElement).getPropertyValue('--fg-subtle').trim() || '#52525b'
    const model = fitCurve(p, [{ q: 0, h: p.shutoff_m * 0.985 }, { q: p.duty_lpm, h: p.head_m * 0.97 }])
    ch.setOption({
      animation: false, textStyle: { fontSize: 12 }, grid: { left: 46, right: 46, top: 30, bottom: 36 },
      legend: { top: 0, textStyle: { fontSize: 11, color: fg }, itemWidth: 16 },
      tooltip: { trigger: 'axis', confine: true },
      xAxis: { type: 'value', name: 'Q (LPM)', nameLocation: 'middle', nameGap: 22, max: c.qMax, axisLabel: { fontSize: 11, color: fg } },
      yAxis: [{ type: 'value', name: 'H (m)', axisLabel: { fontSize: 11, color: fg } }, { type: 'value', name: 'η (%)', max: 100, axisLabel: { fontSize: 11, color: fg }, splitLine: { show: false } }],
      series: [
        { name: 'Datasheet Q–H (3-point fit)', type: 'line', data: qs.map(q => [q, +c.H(q).toFixed(2)]), showSymbol: false, lineStyle: { width: 2, color: '#7c3aed' }, itemStyle: { color: '#7c3aed' },
          markArea: { silent: true, itemStyle: { color: 'rgba(34,197,94,0.08)' }, label: { fontSize: 11, color: fg }, data: [[{ xAxis: 0.75 * p.duty_lpm, name: '75–120 % of rated' }, { xAxis: Math.min(1.2 * p.duty_lpm, c.qMax) }]] } },
        { name: 'Datasheet η (F-35)', type: 'line', yAxisIndex: 1, data: qs.map(q => [q, +effAt(p, q).toFixed(1)]), showSymbol: false, lineStyle: { width: 1.5, color: '#a16207', type: 'dashed' }, itemStyle: { color: '#a16207' } },
        { name: 'Datasheet points', type: 'scatter', data: c.points.map(x => [x.q, x.h]), symbol: 'rect', symbolSize: 8, itemStyle: { color: '#7c3aed' } },
        ...(sim !== undefined ? [{ name: 'Model pump curve', type: 'line', data: qs.map(q => [q, +model.H(q).toFixed(2)]), showSymbol: false, lineStyle: { width: 2, type: [6, 4], color: '#0d9488' }, itemStyle: { color: '#0d9488' } }] : []),
        ...(sim ? [{ name: 'Simulated operating point', type: 'scatter', data: [[Math.round(sim.q), +sim.h.toFixed(1)]], symbol: 'emptyCircle', symbolSize: 12, itemStyle: { color: '#0d9488', borderWidth: 2 } }] : []),
        ...(live ? [{ name: 'Live operating point', type: 'scatter', data: [[Math.round(live.q), +live.h.toFixed(1)]], symbolSize: 12, itemStyle: { color: '#dc2626' } }] : []),
      ],
    }, true)
    return () => { ro.disconnect(); ch.dispose() }
  }, [pumpId, live?.q, live?.h, sim?.q, sim?.h, v.curves])
  return <div style={{ height }} ref={box} role="img" aria-label={`Pump curve ${p.ulb} ${p.type}: shut-off ${p.shutoff_m} m, duty ${p.duty_lpm} LPM at ${p.head_m} m`} />
}

/** Three graphs + overlay for one equipment item. */
export function ThreeGraphs({ eq, hours = 24, compact = false }: { eq: Equipment; hours?: number; compact?: boolean }) {
  const v = useV12(); const [overlay, setOverlay] = useState(false); const [tab, setTab] = useState<'live' | 'sim' | 'ds'>('live')
  const to = now(), from = to - hours * 3600e3
  const pump = PUMPS.find(p => p.id === eq.pump)
  const L = liveElec(eq, now())
  const alerts = elecAlerts(eq)
  const simKw = (t: number) => { const l = liveElec(eq, t); if (!pump || !l.on) return 0; const q = pump.duty_lpm * 0.99, h = fitCurve(pump, [{ q: 0, h: pump.shutoff_m * 0.985 }, { q: pump.duty_lpm, h: pump.head_m * 0.97 }]).H(q); return +(hydKw(q, h) / (effAt(pump, q) / 100) / (pump.motor_eff / 100)).toFixed(2) }
  const dsKw = (t: number) => { const l = liveElec(eq, t); if (!pump || !l.on) return 0; const c = fitCurve(pump, v.curves[pump.id]); return +(hydKw(l.q, c.H(l.q)) / Math.max(0.05, effAt(pump, l.q) / 100) / (pump.motor_eff / 100)).toFixed(2) }
  const liveSpecs: Spec[] = eq.type === 'pump' || eq.type === 'vfd' || eq.type === 'soft' || eq.type === 'mfm'
    ? [{ name: 'kW', kind: L.pfEstimate ? 'estimate' : 'live', unit: 'kW', sample: t => { const l = liveElec(eq, t); return l.stale ? null : +l.kw.toFixed(2) }, note: L.pfEstimate ? 'F-36 with PF 0.85 estimate (PF not sent)' : 'F-36 from V, I and PF tags' },
       { name: 'Current (avg)', kind: 'live', unit: 'A', axis: 1, sample: t => { const l = liveElec(eq, t); return l.stale ? null : +(l.I.reduce((a, b) => a + b, 0) / 3).toFixed(1) } }]
    : eq.type === 'apfc' ? [{ name: 'PF after APFC', kind: 'live', unit: 'PF', sample: t => +liveElec(eq, t).pf.toFixed(3) }, { name: 'PF before', kind: 'live', unit: 'PF', sample: t => +(liveElec(eq, t).pf - 0.12).toFixed(3) }]
    : eq.type === 'transformer' ? [{ name: 'LV load', kind: 'live', unit: 'kVA', sample: t => +(52 + 18 * Math.sin(t / 3600e3 / 3.8) + (liveElec(eq, t).on ? 6 : 0)).toFixed(1) }]
    : eq.type === 'servo' ? [{ name: 'Input V', kind: 'live', unit: 'V', sample: t => +(398 + 14 * Math.sin(t / 3600e3 / 2.1)).toFixed(1) }, { name: 'Output V', kind: 'live', unit: 'V', sample: t => +(415 + 1.8 * Math.sin(t / 3600e3 / 1.3)).toFixed(1) }]
    : eq.type === 'dg' ? [{ name: 'DG load', kind: 'live', unit: 'kW', sample: t => { const m = ((t / 60e3 + 330) % 1440); return m > 840 && m < 960 ? +(9.6 + Math.sin(t / 6e5)).toFixed(1) : 0 }, step: true }]
    : [{ name: 'HT voltage', kind: 'live', unit: 'kV', sample: t => +(11.05 + 0.08 * Math.sin(t / 3600e3)).toFixed(2) }]
  const ratedRefs = eq.type === 'pump' && pump ? [{ y: pump.kw, label: `Rated ${pump.kw} kW`, tone: 'target' as const }] : eq.type === 'transformer' ? [{ y: 100, label: 'Rated 100 kVA', tone: 'limit' as const }] : eq.type === 'servo' ? [{ y: 415, label: '415 V', tone: 'target' as const }] : eq.type === 'apfc' ? [{ y: 0.95, label: 'PF 0.95 (EN-05)', tone: 'limit' as const }] : eq.type === 'dg' ? [{ y: 12, label: 'Rated 15 kVA × PF 0.8 = 12 kW', tone: 'limit' as const }] : []
  const proposedCalc = v.calc_expected && eq.sim === 'proposed'
  const calcSpecs: Spec[] = eq.type === 'transformer' ? [{ name: 'Expected losses (calculated)', kind: 'estimate', unit: 'W', sample: t => { const kva = 52 + 18 * Math.sin(t / 3600e3 / 3.8); const x = kva / 100; return +(150 + (1650 - 150) * x * x).toFixed(0) } }]
    : eq.type === 'servo' ? [{ name: 'Expected output 415 V ± 1 %', kind: 'estimate', unit: 'V', sample: () => 415 }]
    : eq.type === 'vfd' ? [{ name: 'Expected speed at simulated duty (affinity laws)', kind: 'estimate', unit: 'Hz', sample: t => liveElec(eq, t).on ? 47.6 : 0, step: true }]
    : [{ name: 'Expected load from simulated pump schedule', kind: 'estimate', unit: 'kW', sample: t => liveElec(eq, t).on ? 33.8 : 3.2, step: true }]
  const live = pump && L.on ? { q: L.q, h: L.h } : null
  const simPt = pump ? { q: pump.duty_lpm * 0.99, h: pump.head_m * 0.97 * 1.0 } : null
  const devDs = pump && L.on ? ((L.kw - dsKw(now())) / dsKw(now()) * 100) : null
  const devSim = pump && L.on ? ((L.kw - simKw(now())) / simKw(now()) * 100) : null
  const src = (s: React.ReactNode) => <div className="g-src">Source: {s}</div>
  const g1 = <div className="g3-cell" data-graph="live"><TagChart title="1 · Live" specs={liveSpecs} from={from} to={to} refs={[]} height={compact ? 180 : 220} compact={compact} exportName={eq.id + '_live'} />{src(<>tags {eq.tags.slice(0, 4).join(', ')}{eq.tags.length > 4 ? '…' : ''} · <Link to="/scada/trends">Trends</Link></>)}</div>
  const g2 = eq.type === 'pump' ? <div className="g3-cell" data-graph="sim"><TagChart title="2 · Simulated" specs={[{ name: 'Expected kW at simulated duty', kind: 'model', unit: 'kW', sample: t => simKw(t), note: 'Run R-JHS-0412 pattern · model pump curve (M4-26) · F-37 ÷ η' }]} from={from} to={to} height={compact ? 180 : 220} compact={compact} exportName={eq.id + '_sim'} />{src(<>model {v.run === 'R-JHS-0412' ? 'JHS v3 · run R-JHS-0412' : 'JHS v2 · run R-JHS-0398'} (active model; pump curve = model element) · <Link to="/hydraulic-model/elements?tab=pumps">Model elements</Link></>)}</div>
    : proposedCalc ? <div className="g3-cell" data-graph="sim"><div className="g-badges"><span className="proposed-badge">Proposed</span><span className="bdg b-orange">Calculated, not simulated</span></div><TagChart title="2 · Calculated expected (Proposed)" specs={calcSpecs} from={from} to={to} height={compact ? 160 : 200} compact={compact} exportName={eq.id + '_calc'} />{src('calculated from datasheet values and the live inputs; not a hydraulic model result (EN-09: the model does not model this equipment)')}</div>
    : <div className="g3-cell" data-graph="sim"><NotAvailable title="2 · Simulated" why={eq.sim === 'proposed' ? 'Not available – not in the hydraulic model. A calculated expected curve is Proposed: switch it on in Demo controls.' : 'Not available – not in the hydraulic model.'} /></div>
  const g3 = eq.rated.length === 0 ? <div className="g3-cell" data-graph="ds"><NotAvailable title="3 · Datasheet" why="Datasheet awaited: no electrical data received for this ULB (12-12-2026)." /></div>
    : pump ? <div className="g3-cell" data-graph="ds"><div className="tc-h"><b>3 · Datasheet</b><span className="sp" /><small>3-point fit · live point marked</small></div><PumpCurveChart pumpId={pump.id} live={live} height={compact ? 180 : 240} />{src(<>{pump.source} · <Link to="/settings/equipment-datasheets">Datasheet library</Link></>)}</div>
    : <div className="g3-cell" data-graph="ds"><TagChart title="3 · Datasheet (rated)" specs={[{ name: 'Rated reference', kind: 'live', unit: liveSpecs[0].unit, points: [[from, ratedRefs[0]?.y ?? null], [to, ratedRefs[0]?.y ?? null]], color: '#7c3aed' }]} refs={ratedRefs} from={from} to={to} height={compact ? 160 : 200} compact={compact} exportName={eq.id + '_ds'} />{src(eq.source)}</div>
  return (<section className="three-graphs" data-feature="three-graphs" data-eq={eq.id}>
    <div className="tg-head"><b>{pumpRec(eq.pump || eq.id) ? pumpLabel(eq.pump || eq.id) : eq.name}</b>{pumpRec(eq.pump || eq.id) && <span className="txt s" title="Equipment ID (alias)">{eq.id}</span>} <span className="bdg b-grey">{EQ_LABEL[eq.type]}</span> {eq.type === 'pump' && <span className="exptag" title="EN-09 is Phase 1 Expansion">EXP</span>}
      <KindLegend kinds={['live', 'model', 'estimate']} /><span className="sp" />
      <label className="sw-l"><input type="checkbox" role="switch" checked={overlay} onChange={e => setOverlay(e.target.checked)} aria-label="Overlay all three on one chart" /> Overlay</label></div>
    {alerts.length > 0 && <div className="ban warn" role="alert">{alerts.map((a, i) => <div key={i}><b>{a.id}</b> {a.rule}: {a.text} <span className="bdg b-red">{a.priority}</span></div>)}</div>}
    <div className="tg-meta">
      {eq.type === 'pump' && <><span>kW {L.kw.toFixed(3)} {L.pfEstimate ? <span className="vk vk-estimate">Estimate</span> : null} <FormulaTip id="F-36" text={F36_TIP} /></span>
        <span>V {L.V.map(x => x.toFixed(0)).join('/')} · I {L.I.map(x => x.toFixed(1)).join('/')} · PF {L.pf.toFixed(2)}{!L.pfEstimate && L.on && L.pf < 0.95 && <> <span className="bdg b-orange" data-testid="pf-low" title="EN-05: alert when PF stays below 0.95 for more than 15 minutes (CPHEEO §5.24.2)">PF &lt; 0.95</span></>}</span>
        <span>Unbalance V {L.vUnb.toFixed(1)} % · I {L.iUnb.toFixed(1)} % <FormulaTip id="F-41" text="Unbalance % = largest deviation from the average ÷ average × 100. EN-05: voltage > 2 %, current > 10 % for more than 15 min." /></span>
        {pump && L.on && <span>Q {L.q.toFixed(0)} LPM · H {L.h.toFixed(1)} m · wire-to-water {(100 * hydKw(L.q, L.h) / Math.max(0.1, L.kw)).toFixed(1)} % <FormulaTip id="F-38" text="Wire-to-water η = hydraulic power (F-37: ρgQH) ÷ electrical input (F-36). Shown only where a saved pump curve exists (M5-10 flag)." /></span>}</>}
      {!L.on && eq.type === 'pump' && <span className="txt s">Pump off now (outside supply hours); last run values in the graph.</span>}
      {L.stale && <span className="bdg b-red">PLC not sending · values greyed</span>}
    </div>
    {overlay ? <div className="g3-overlay"><TagChart title="Overlay · Live vs Simulated vs Datasheet" specs={[liveSpecs[0], ...(eq.type === 'pump' ? [{ name: 'Simulated expected kW', kind: 'model' as const, unit: 'kW', sample: (t: number) => simKw(t) }, { name: 'Datasheet expected kW at live Q', kind: 'live' as const, unit: 'kW', color: '#7c3aed', sample: (t: number) => dsKw(t) }] : proposedCalc ? calcSpecs : [])]} refs={ratedRefs} from={from} to={to} height={260} exportName={eq.id + '_overlay'}
      footerExtra={eq.type === 'pump' ? <>deviation now: live vs datasheet {devDs == null ? '—' : (devDs >= 0 ? '+' : '') + devDs.toFixed(1) + ' %'} · live vs simulated {devSim == null ? '—' : (devSim >= 0 ? '+' : '') + devSim.toFixed(1) + ' %'}</> : <>simulated graph not available for this equipment</>} />
      {pump && <PumpCurveChart pumpId={pump.id} live={live} sim={simPt} height={240} />}</div>
      : <><div className="g3-tabs" role="tablist" aria-label="Graph">{(['live', 'sim', 'ds'] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{k === 'live' ? 'Live' : k === 'sim' ? 'Simulated' : 'Datasheet'}</button>)}</div>
        <div className={'g3 g3-show-' + tab}>{g1}{g2}{g3}</div></>}
  </section>)
}
/** Equipment picker + three graphs (used on the energy page, the equipment card and the twin's pump page). */
export function EquipmentGraphs({ initial, filter }: { initial?: string; filter?: (e: Equipment) => boolean }) {
  const list = useMemo(() => EQUIPMENT.filter(filter || (() => true)), [filter])
  const [id, setId] = useState(initial || list[0]?.id); const eq = list.find(e => e.id === id) || list[0]
  const [hours, setHours] = useState(24)
  return (<div>
    <div className="flex flex-wrap gap-2 items-center mb-2"><select className="inp" aria-label="Equipment" value={eq?.id} onChange={e => setId(e.target.value)}>{list.map(e => <option key={e.id} value={e.id}>{e.type === 'pump' && pumpRec(e.pump || e.id) ? pumpLabel(e.pump || e.id) : e.name} · {EQ_LABEL[e.type]}</option>)}</select>
      {[['24 h', 24], ['7 d', 168], ['30 d', 720]].map(([l, h]) => <button key={l} className={'fpill ' + (hours === h ? 'on' : '')} onClick={() => setHours(h as number)}>{l}</button>)}</div>
    {eq && <ThreeGraphs key={eq.id} eq={eq} hours={hours} />}
  </div>)
}
