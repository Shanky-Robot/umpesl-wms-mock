// Phase 1 Expansion energy screens: WEB-EN-02 dashboard · EN-03 pump energy detail · EN-04 loss vs design · EN-05 equipment comparison.
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { fmtNum, fmtLakhCrore } from '../../lib/format'
import type { Screen } from '../../spec/registry'

const Exp = () => <span className="exptag">EXP</span>
function useEnergy(screen: Screen, title: string) {
  const uq = useUlbQ(); const r = useApi<any>(`/admin/wms/energy?${uq}`, [uq])
  const wrap = (body: (d: any) => React.ReactNode, sub?: (d: any) => string, actions?: React.ReactNode) => !r.data
    ? <Page id={screen.id} title={<>{title} <Exp /></>}>{r.error ? <ErrorBanner e={r.error} /> : <Loading />}</Page>
    : <Page id={screen.id} title={<>{title} <Exp /></>} sub={sub ? sub(r.data) : `Expansion · ${r.data.ulb_name}`} actions={actions}>{r.data.expansion ? body(r.data) : <div className="ban info">Energy analytics are Phase 1 Expansion and are off for this ULB.</div>}</Page>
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
    <DataTable rows={d.pumps} onRow={() => nav('/energy/web-en-03')} columns={[{ key: 'id', label: 'Pump' }, { key: 'kwh_m3', label: 'kWh/m³' }, { key: 'eff', label: 'Efficiency', render: (r: any) => `${r.eff} % (design ${r.design} %)` },
      { key: 'state', label: 'State', render: (r: any) => r.state === 'OK' ? <Status v="ok" label="OK" /> : <Status v="pending" label={'⚠ ' + r.state} /> }]} />
  </>, d => `Expansion · ${d.ulb_name} · ${d.month}`, <Button size="small" variant="secondary" onClick={() => toast.success('Share link copied')}>Share</Button>)
}

export function PumpEnergy({ screen }: { screen: Screen }) {
  const wrap = useEnergy(screen, 'Pump energy – P-2 BPS-02')
  return wrap(d => <div className="g2">
    <div className="card" style={{ padding: 16 }}><LineChart title="Pump curve: head (m) against flow (m³/h)" labels={d.curve.q.map(String)} series={[{ name: 'Design curve', values: d.curve.head }]} unit="m" />
      <h3 className="h" style={{ marginTop: 12 }}>Measured operating points</h3><table className="t"><thead><tr><th>Flow m³/h</th><th>Head m</th><th>Design head at that flow</th></tr></thead>
        <tbody>{d.curve.points.map(([q, hd]: number[]) => { const i = Math.min(5, Math.floor(q / 40)); const des = d.curve.head[i] + (d.curve.head[i + 1] - d.curve.head[i]) * ((q - i * 40) / 40); return <tr key={q}><td>{q}</td><td>{hd}</td><td>{des.toFixed(1)} ({(hd - des).toFixed(1)})</td></tr> })}</tbody></table></div>
    <div className="card" style={{ padding: 16 }}><h3 className="h">Efficiency</h3><dl className="kv"><dt>Wire-to-water now</dt><dd>62 %</dd><dt>Design</dt><dd>70 %</dd><dt>Degradation</dt><dd>−8 pts in 6 months</dd><dt>Excess energy</dt><dd>~ 1,840 kWh/month (₹ {fmtNum(Math.round(1840 * d.tariff))})</dd></dl>
      <div className="ban warn" style={{ marginTop: 8 }}>⚠ Efficiency below the degradation band since 25-11-2026.</div></div>
  </div>, () => 'Expansion · 45 kW · KSB UPA')
}

export function EnergyLoss({ screen }: { screen: Screen }) {
  const wrap = useEnergy(screen, 'Energy loss vs design')
  return wrap(d => <>
    <div className="card" style={{ padding: 16, marginBottom: 16 }}><LineChart title="Actual vs design kWh/m³ (weekly)" labels={['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7']} series={[{ name: 'Actual', values: d.weekly.actual }]} refs={[{ y: d.weekly.design, label: `Design ${d.weekly.design}`, tone: 'target' }]} unit="kWh/m³" dec={2} /></div>
    <DataTable rows={d.loss} rowKey={(r: any) => r.site} columns={[{ key: 'site', label: 'Site' }, { key: 'kwh', label: 'Excess kWh (month)', render: (r: any) => fmtNum(r.kwh) }, { key: 'cost', label: 'Cost ₹', render: (r: any) => fmtNum(r.cost) }]} />
  </>)
}

export function EquipmentComparison({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const wrap = useEnergy(screen, 'Equipment comparison')
  return wrap(d => <div className="card" style={{ padding: 16 }}><BarList title="Efficiency by pump (%)" rows={[...d.pumps].sort((a: any, b: any) => b.eff - a.eff).map((p: any) => ({ key: p.id, label: p.id, value: p.eff, note: `design ${p.design} %`, over: p.eff < p.design - 5 }))} max={100} onClick={() => nav('/energy/web-en-03')} />
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Pumps more than 5 points below design are marked. Links to the pump card comparison tab (US2-25).</div></div>, () => 'Expansion · pumps compared on efficiency')
}
