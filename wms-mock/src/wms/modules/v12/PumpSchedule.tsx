// ADD-07 Pump run status and schedule (TP-40, MVP). View only: no start/stop (SEC-01); pump control and ML pump
// scheduling are Phase 2. Run status from the pump run DI and current (liveElec); schedule from S57 (Etawah) and the
// ULB pump run schedules (demo: 05:00–10:00 and 16:30–21:00 IST).
import { useEffect, useState } from 'react'
import { now } from '@mock/db'
import { useV12 } from '@mock/v12'
import { Page, DataTable, Status, Kpi } from '../shr/kit'
import { EQUIPMENT, liveElec, pumpOn } from '../graphs/equipment'
import { TagChart } from '../graphs/TagChart'
import type { Screen } from '../../spec/registry'

const H = 3600e3
const SCHEDULE = [['05:00', '10:00'], ['16:30', '21:00']]
function runHoursToday(eq: typeof EQUIPMENT[number]) { const d0 = Math.floor((now() + 330 * 60e3) / (24 * H)) * 24 * H - 330 * 60e3; let on = 0; for (let t = d0; t < now(); t += 5 * 60e3) if (liveElec(eq, t).on) on += 5; return +(on / 60).toFixed(1) }
export function PumpSchedule({ screen }: { screen: Screen }) {
  useV12(); const [, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick(x => x + 1), 15000); return () => clearInterval(i) }, [])
  const pumps = EQUIPMENT.filter(e => e.type === 'pump'); const [sel, setSel] = useState(pumps[0]?.id)
  const rows = pumps.map(e => { const l = liveElec(e, now()); return { id: e.id, name: e.name, ulb: e.ulb, on: l.on, stale: l.stale, kw: l.on ? +l.kw.toFixed(1) : 0, hours: runHoursToday(e), next: pumpOn(now()) ? 'Stops ' + (new Date(now() + 330 * 60e3).getUTCHours() < 12 ? '10:00' : '21:00') : 'Starts ' + (new Date(now() + 330 * 60e3).getUTCHours() < 5 || new Date(now() + 330 * 60e3).getUTCHours() >= 21 ? '05:00' : '16:30') } })
  const eq = pumps.find(p => p.id === sel)
  return (<Page id={screen.id} title="Pump run status and schedule" sub="Run status now, today's run hours and the configured supply schedule per pump set (TP-40). View only: there is no start or stop button (SEC-01); pump control and ML pump scheduling are Phase 2.">
    <div className="kpis"><Kpi label="Running now" value={`${rows.filter(r => r.on).length} of ${rows.length}`} /><Kpi label="Schedule" value={SCHEDULE.map(s => s.join('–')).join(' · ')} sub="IST · Etawah from S57" /><Kpi label="Not sending" value={rows.filter(r => r.stale).length} sub="PLC not sending (M2-16)" /></div>
    <DataTable rows={rows} onRow={r => setSel(r.id)} exportName="pump_run_status" columns={[{ key: 'name', label: 'Pump set', render: r => <span data-tag={r.id}>{r.name}</span> }, { key: 'ulb', label: 'ULB' }, { key: 'on', label: 'Status', render: r => r.stale ? <Status v="closed" label="No data (stale)" /> : r.on ? <Status v="passed" label="Running" /> : <Status v="pending" label="Stopped" />, text: r => r.on ? 'Running' : 'Stopped' }, { key: 'kw', label: 'kW now' }, { key: 'hours', label: 'Run hours today' }, { key: 'next', label: 'Schedule' }]} />
    {eq && <div className="card p-3 mt-3"><TagChart title={`${eq.name}: run status, 48 h`} from={now() - 48 * H} to={now()} exportName={'pump_run_' + eq.id} specs={[{ name: 'Run (1 = on) · Live', kind: 'live', unit: 'state', step: true, sample: t => { const l = liveElec(eq, t); return l.stale ? null : l.on ? 1 : 0 } }, { name: 'Schedule', kind: 'manual', unit: 'state', step: true, sample: t => pumpOn(t) ? 1 : 0 }]} /></div>}
  </Page>)
}
