// Phase 1 Expansion energy screens: WEB-EN-02 dashboard · EN-03 pump energy detail · EN-04 loss vs design · EN-05 equipment comparison.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { fmtNum, fmtLakhCrore } from '../../lib/format'
import type { Screen } from '../../spec/registry'
import { EquipmentGraphs, FormulaTip, F36_TIP } from '../graphs/Electrical'
import { pumpLabel, pumpRec } from '@mock/master'
import { PdfButton } from '../../ui/PdfButton'

const Exp = () => <span className="exptag">EXP</span>
function useEnergy(screen: Screen, title: string) {
  const uq = useUlbQ(); const r = useApi<any>(`/admin/wms/energy?${uq}`, [uq])
  const wrap = (body: (d: any) => React.ReactNode, sub?: (d: any) => string, actions?: React.ReactNode) => !r.data
    ? <Page id={screen.id} title={<>{title} <Exp /></>}>{r.error ? <ErrorBanner e={r.error} /> : <Loading />}</Page>
    : <Page id={screen.id} title={<>{title} <Exp /></>} sub={sub ? sub(r.data) : `Expansion · ${r.data.ulb_name}`} actions={<>{actions}{r.data.expansion && <PdfButton />}</>}>{r.data.expansion ? body(r.data) : <div className="ban info">Energy analytics are Phase 1 Expansion and are off for this ULB.</div>}</Page>
  return wrap
}

export function EnergyDashboard({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const wrap = useEnergy(screen, 'Energy and efficiency')
  return wrap(d => <>
    <div className="kpis"><Kpi label="Energy (month to date)" value={<>{fmtNum(d.mtd_mwh / 1000, 2)} <u>GWh</u></>} /><Kpi label="Cost" value={fmtLakhCrore(d.cost)} sub={`at ₹ ${d.tariff.toFixed(2)}/kWh (CA-07)`} /><Kpi label="Specific energy" value={<>{d.kwh_m3} <u>kWh/m³</u></>} sub="▲ 0.01 vs Nov" /><Kpi label="Cost per kL" value={`₹ ${d.cost_per_kl.toFixed(2)}`} /></div>
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><BarList title="kWh/m³ by site" unit="" rows={d.sites.map((s: any) => ({ key: s.label, label: s.label, value: s.value }))} /></div>
      <div className="card" style={{ padding: 16 }}><LineChart title="Daily energy (MWh)" labels={['01', '02', '03', '04', '05', '06', '07']} series={[{ name: 'MWh', values: d.daily }]} unit="MWh" dec={1} zero /></div>
    </div>
    <DataTable rows={d.pumps} onRow={() => nav('/energy/web-en-03')} columns={[{ key: 'label', label: 'Pump (master ID · local name)' }, { key: 'kwh_m3', label: 'kWh/m³' }, { key: 'eff', label: 'Efficiency', render: (r: any) => `${r.eff} % (design ${r.design} %)` },
      { key: 'state', label: 'State', render: (r: any) => r.state === 'OK' ? <Status v="ok" label="OK" /> : <Status v="pending" label={'⚠ ' + r.state} /> }]} />
  </>, d => `Expansion · ${d.ulb_name} · ${d.month}`, <Button size="small" variant="secondary" onClick={() => toast.success('Share link copied')}>Share</Button>)
}

export function PumpEnergy({ screen }: { screen: Screen }) {
  const wrap = useEnergy(screen, 'Pump energy – ' + pumpLabel('P-2 BPS-02'))
  return wrap(d => <><div className="card" style={{ padding: 16, marginBottom: 16 }}><b>Pump sets with datasheet curves</b> <FormulaTip id="F-36" text={F36_TIP} /><EquipmentGraphs filter={e => e.type === 'pump'} /></div><div className="g2">
    <div className="card" style={{ padding: 16 }}><LineChart title="Pump curve: head (m) against flow (m³/h)" labels={d.curve.q.map(String)} series={[{ name: 'Design curve', values: d.curve.head }]} unit="m" />
      <h3 className="h" style={{ marginTop: 12 }}>Measured operating points</h3><table className="t"><thead><tr><th>Flow m³/h</th><th>Head m</th><th>Design head at that flow</th></tr></thead>
        <tbody>{d.curve.points.map(([q, hd]: number[]) => { const i = Math.min(5, Math.floor(q / 40)); const des = d.curve.head[i] + (d.curve.head[i + 1] - d.curve.head[i]) * ((q - i * 40) / 40); return <tr key={q}><td>{q}</td><td>{hd}</td><td>{des.toFixed(1)} ({(hd - des).toFixed(1)})</td></tr> })}</tbody></table></div>
    <div className="card" style={{ padding: 16 }}><h3 className="h">Efficiency</h3><dl className="kv"><dt>Wire-to-water now</dt><dd>62 %</dd><dt>Design</dt><dd>70 %</dd><dt>Degradation</dt><dd>−8 pts in 6 months</dd><dt>Excess energy</dt><dd>~ 1,840 kWh/month (₹ {fmtNum(Math.round(1840 * d.tariff))})</dd></dl>
      <div className="ban warn" style={{ marginTop: 8 }}>⚠ Efficiency below the degradation band since 25-11-2026.</div></div>
  </div></>, () => 'Expansion · 45 kW · KSB UPA')
}

export function EnergyLoss({ screen }: { screen: Screen }) {
  const wrap = useEnergy(screen, 'Energy loss vs design')
  return wrap(d => <>
    <div className="card" style={{ padding: 16, marginBottom: 16 }}><LineChart title="Actual vs design kWh/m³ (weekly)" labels={['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']} series={[{ name: 'Actual', values: d.weekly.actual }]} refs={[{ y: d.weekly.design, label: `Design ${d.weekly.design}`, tone: 'target' }]} unit="kWh/m³" dec={2} /></div>
    <DataTable rows={d.loss} rowKey={(r: any) => r.site} columns={[{ key: 'site', label: 'Site' }, { key: 'kwh', label: 'Excess kWh (month)', render: (r: any) => fmtNum(r.kwh) }, { key: 'cost', label: 'Cost ₹', render: (r: any) => fmtNum(r.cost) }]} />
  </>)
}

// EN-09 (WEB-EN-05): compare two pieces of equipment on three graphs (flow, pressure, power) plus one overlay
// indexed to design so both fit one axis. Simulation (affinity laws, speed change) is offered for pumps only.
const EQUIP = [
  { id: 'P-1 TW-04', kind: 'pump', q: 62, h: 48, kw: 30 }, { id: 'P-2 BPS-02', kind: 'pump', q: 95, h: 36, kw: 45 },
  { id: 'HSPS-1', kind: 'pump', q: 260, h: 42, kw: 110 }, { id: 'P-2 TW-09', kind: 'pump', q: 70, h: 52, kw: 37 },
  { id: 'FCV-3 DMA-03 inlet', kind: 'valve', q: 85, h: 24, kw: 0 }, { id: 'OHT-7 outlet', kind: 'tank', q: 120, h: 18, kw: 0 },
]
/** Pumps by master ID first (UI review Q8, D-43); valves and tanks keep their names. */
const eqLabel = (id: string) => pumpRec(id) ? pumpLabel(id) : id
const HRS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ':00')
function prof(e: typeof EQUIP[number], what: 'q' | 'h' | 'kw', seed: number) {
  const base = e[what]; return HRS.map((_, i) => { const on = e.kind !== 'pump' || (i >= 4 && i <= 10) || (i >= 16 && i <= 21); if (!on) return what === 'h' ? +(base * 0.2).toFixed(1) : 0
    return +(base * (0.9 + 0.1 * Math.sin((i + seed) / 3)) * (what === 'kw' && e.id === 'P-2 BPS-02' ? 1.08 : 1)).toFixed(1) })
}
export function EquipmentComparison({ screen }: { screen: Screen }) {
  const wrap = useEnergy(screen, 'Equipment comparison')
  const [a, setA] = useState(EQUIP[1].id); const [b, setB] = useState(EQUIP[0].id); const [view, setView] = useState<'three' | 'overlay'>('three')
  const [sim, setSim] = useState<number | null>(null); const [measure, setMeasure] = useState<'q' | 'h' | 'kw'>('q')
  const A = EQUIP.find(e => e.id === a)!; const B = EQUIP.find(e => e.id === b)!
  const M = { q: ['Flow', 'm³/h'], h: ['Pressure / head', 'm'], kw: ['Power', 'kW'] } as const
  const simOf = (vals: number[], k: 'q' | 'h' | 'kw') => sim == null ? [] : [{ name: `${A.id} simulated at ${sim} % speed`, values: vals.map(v => +(v * Math.pow(sim / 100, k === 'q' ? 1 : k === 'h' ? 2 : 3)).toFixed(1)), color: 1 as const, dashed: true }]
  const graph = (k: 'q' | 'h' | 'kw') => { const va = prof(A, k, 1), vb = prof(B, k, 4)
    return <LineChart key={k} title={`${M[k][0]} (${M[k][1]}), 08-12-2026`} unit={' ' + M[k][1]} labels={HRS} xTicks={6} dec={1} series={[{ name: eqLabel(A.id), values: va, color: 1 }, { name: eqLabel(B.id), values: vb, color: 2 }, ...(A.kind === 'pump' ? simOf(va, k) : [])]} /> }
  const idx = (e: typeof EQUIP[number], seed: number) => prof(e, measure, seed).map(v => e[measure] ? +(100 * v / e[measure]).toFixed(1) : null)
  return wrap(() => <div className="card" style={{ padding: 16 }} data-testid="equip-compare">
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 12 }}>
      <label className="fld">Equipment A<select className="inp" value={a} onChange={e => { setA(e.target.value); setSim(null) }} data-testid="eq-a">{EQUIP.map(e => <option key={e.id} value={e.id}>{eqLabel(e.id)} ({e.kind})</option>)}</select></label>
      <label className="fld">Equipment B<select className="inp" value={b} onChange={e => setB(e.target.value)}>{EQUIP.map(e => <option key={e.id} value={e.id}>{eqLabel(e.id)} ({e.kind})</option>)}</select></label>
      <div role="group" aria-label="View" style={{ display: 'flex', gap: 4 }}>{([['three', 'Three graphs'], ['overlay', 'Overlay']] as const).map(([k, l]) => <button key={k} className={'fpill ' + (view === k ? 'on' : '')} aria-pressed={view === k} onClick={() => setView(k)} data-testid={'eq-view-' + k}>{l}</button>)}</div>
      <Button size="small" variant="secondary" disabled={A.kind !== 'pump'} onClick={() => setSim(sim == null ? 90 : null)} data-testid="eq-sim">{sim == null ? 'Simulate A at 90 % speed' : 'Clear simulation'}</Button>
    </div>
    {A.kind !== 'pump' && <div className="ban info" role="note">Simulation is for pumps only. {A.id} is a {A.kind}: compare measured values.</div>}
    {sim != null && <div className="ban warn" role="note">Simulated with the pump affinity laws (flow × speed, head × speed², power × speed³). Not a measurement.</div>}
    {view === 'three' ? <div style={{ display: 'grid', gap: 12 }}>{graph('q')}{graph('h')}{graph('kw')}</div> : <>
      <div role="group" aria-label="Measure" style={{ display: 'flex', gap: 4, marginBottom: 8 }}>{(['q', 'h', 'kw'] as const).map(k => <button key={k} className={'fpill ' + (measure === k ? 'on' : '')} aria-pressed={measure === k} onClick={() => setMeasure(k)}>{M[k][0]}</button>)}</div>
      <LineChart title={`${M[measure][0]}, % of design (both on one axis)`} unit=" %" labels={HRS} xTicks={6} dec={1} refs={[{ y: 100, label: 'Design', tone: 'target' }]} series={[{ name: A.id, values: idx(A, 1), color: 1 }, { name: B.id, values: idx(B, 4), color: 2 }]} />
      {(!A[measure] || !B[measure]) && <div className="subtle" style={{ fontSize: 12 }}>No design value for power on valves and tanks, so that line is empty.</div>}
    </>}
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Data date 08-12-2026, hourly averages, IST. Values received from SCADA are shown as received (SEC-19).</div>
    <h3 style={{ marginTop: 20 }}>Electrical equipment: Live, Simulated and Datasheet (BA prompt v1.2 §8.3)</h3>
    <EquipmentGraphs />
  </div>, () => 'Expansion · compare equipment on flow, pressure and power')
}
