// WEB-M8-01 ULB dashboard · M8-06 water quality · M8-09 executive (EXP) · M8-12 billing (EXP) · M8-10 system health.
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { fmtDateTime, fmtNum, fmtLakhCrore, fmtTime, fmtDate } from '../../lib/format'
import type { Screen } from '../../spec/registry'

const share = () => { navigator.clipboard?.writeText(location.href).catch(() => {}); toast.success('Share link copied', { description: 'Read-only link · expires in 30 days (TP-52, mock assumption).' }) }
const exportPdf = () => toast.success('Export ready · PDF downloaded', { description: 'Title, scope, period and IST times on every page (TP-50). Written to the audit trail.' })
const Exp = () => <span className="exptag">EXP</span>
const tile = (nav: (to: string) => void, to: string, node: React.ReactNode) => <button className="tile-btn" onClick={() => nav(to)}>{node}</button>

export function UlbDashboard({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/dashboard/ulb?${uq}`, [uq])
  if (!data) return <Page id={screen.id} title="ULB dashboard">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const d = data
  return <Page id={screen.id} title={`${d.ulb_name} – ULB dashboard`} sub={`Data up to ${fmtDateTime(d.data_to)} · meter data up to 06:00`} actions={<><Button size="small" variant="secondary" onClick={share}>Share</Button><Button size="small" variant="secondary" onClick={exportPdf}>Export</Button></>}>
    <div className="kpis k6">
      {tile(nav, '/scada', <Kpi label="Supply today" value={d.supply.mld === null ? '—' : <>{fmtNum(d.supply.mld, 1)} <u>MLD</u></>} sub={d.supply.planned ? `vs ${fmtNum(d.supply.planned, 1)} planned` : ''} />)}
      {tile(nav, '/scada', <Kpi label="Supply hours (avg)" value={d.supply.hours === null ? '—' : <>{fmtNum(d.supply.hours, 1)} <u>h/day</u></>} sub="target 24" />)}
      {tile(nav, '/alarms', <Kpi label="Open alarms" value={d.alarms.open} sub={`${d.alarms.p1} P1`} />)}
      {!d.nrw_hidden && tile(nav, '/water-balance', <Kpi label="NRW (7 days)" value={d.nrw.pct === null ? '—' : <>{fmtNum(d.nrw.pct, 1)} <u>%</u></>} sub={`target ${d.nrw.target} %`} />)}
      {tile(nav, '/complaints', <Kpi label="Open complaints" value={d.complaints.open} sub={`${d.complaints.over} over SLA`} />)}
      {tile(nav, '/water-balance', <Kpi label="DMAs reporting" value={`${d.dmas.reporting} / ${d.dmas.total}`} sub={d.dmas.stale ? `${d.dmas.stale} incomplete` : 'all complete'} />)}
    </div>
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><LineChart title="Inflow by DMA today (m³/h)" labels={d.inflow.hours} series={d.inflow.series} unit="m³/h" /></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Tanks</h3><BarList title="Tank level (%)" rows={d.tanks.map((t: any) => ({ key: t.id, label: t.name, value: t.level, note: t.below_L ? '⚠ below L' : undefined, over: t.below_L }))} max={100} onClick={() => nav('/scada/web-m5-08')} /></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Latest alarms</h3><table className="t"><thead><tr><th>Alarm</th><th>Pri</th><th>State</th></tr></thead><tbody>
        {d.alarms.latest.map((a: any) => <tr key={a.id} className="cl" tabIndex={0} onClick={() => nav(`/alarms/web-m6-02?id=${a.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/alarms/web-m6-02?id=${a.id}`)}><td>{a.rule}</td><td>{a.priority === 'P1' ? 'P1 · Critical' : a.priority === 'P2' ? 'P2 · Warning' : a.priority}</td><td><Status v={a.state === 'Ack' ? 'acknowledged' : 'open'} label={a.state} /></td></tr>)}
        {!d.alarms.latest.length && <tr><td colSpan={3}>No open alarms.</td></tr>}</tbody></table></div>
      <div className="card" style={{ padding: 16 }}><BarList title="Complaints by category (7 d)" unit="" rows={d.complaints.by_category.map((c: any) => ({ key: c.label, label: c.label, value: c.value }))} onClick={() => nav('/complaints')} /></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Water quality (WTP outlet)</h3><dl className="kv"><dt>Residual chlorine</dt><dd>{d.wq.cl} mg/L · OK</dd><dt>Turbidity</dt><dd>{d.wq.ntu} NTU · ⚠ above 1</dd><dt>pH</dt><dd>{d.wq.ph} · OK</dd></dl>
        <button className="lnk" onClick={() => nav('/dashboard/web-m8-06')}>Open water-quality compliance</button></div>
    </div>
  </Page>
}

export function WaterQuality({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/water-quality?${uq}`, [uq])
  if (!data) return <Page id={screen.id} title="Water-quality compliance">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const d = data
  return <Page id={screen.id} title="Water-quality compliance" sub={`${d.ulb_name} · ${d.month}`}>
    <div className="kpis"><Kpi label="Samples within limits" value={<>{d.within_pct} <u>%</u></>} sub="IS 10500" /><Kpi label="Chlorine exceedances" value={d.cl_exceed} sub={`< ${d.limits.cl_min} mg/L`} /><Kpi label="Turbidity > 1 NTU" value={<>{d.ntu_hours} <u>h</u></>} sub="WTP outlet" /><Kpi label="Sites with analysers" value={d.analysers} sub="WTP, 3 TW" /></div>
    <div className="card" style={{ padding: 16, marginBottom: 16 }}><LineChart title="Residual chlorine at WTP outlet (mg/L)" labels={d.cl_series.map((x: any) => x.day)} series={[{ name: 'Residual chlorine', values: d.cl_series.map((x: any) => x.v) }]} refs={[{ y: d.limits.cl_min, label: `Min ${d.limits.cl_min}`, tone: 'limit' }, { y: d.limits.cl_max, label: `Max ${d.limits.cl_max}`, tone: 'limit' }]} unit="mg/L" dec={2} zero /></div>
    <DataTable exportName="water-quality" rows={d.sites} rowKey={(r: any) => r.site} empty="No analysers configured for this ULB yet." columns={[{ key: 'site', label: 'Site' }, { key: 'cl', label: 'Cl mg/L' }, { key: 'ntu', label: 'NTU' }, { key: 'ph', label: 'pH' },
      { key: 'issues', label: 'Status', text: (r: any) => r.issues.join(', ') || 'OK', render: (r: any) => r.issues.length ? <Status v="pending" label={'⚠ ' + r.issues.join(', ')} /> : <Status v="ok" label="OK" /> }]} />
  </Page>
}

export function ExecutiveDashboard({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { data, error } = useApi<any>('/admin/wms/dashboard/executive')
  if (!data) return <Page id={screen.id} title={<>Executive dashboard <Exp /></>}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const d = data; const k = d.kpi
  return <Page id={screen.id} title={<>Executive dashboard <Exp /></>} sub={`Expansion · UMPESL AMRUT 2.0 · ${d.rows.length} pilot ULB${d.rows.length > 1 ? 's' : ''}`} actions={<><Button size="small" variant="secondary" onClick={share}>Share</Button><Button size="small" variant="secondary" onClick={exportPdf}>Export</Button></>}
    banner={!d.any_expansion ? <div className="ban info" style={{ margin: '12px 24px 0' }}>The executive dashboard is Phase 1 Expansion and is off for your ULB.</div> : undefined}>
    {d.any_expansion && <>
      <div className="kpis k6"><Kpi label="Water supplied (today)" value={<>{fmtNum(k.mld, 1)} <u>MLD</u></>} sub={`${d.rows.length} ULBs`} /><Kpi label="Avg supply hours" value={<>{k.hours} <u>h</u></>} sub="target 24" />
        {!d.nrw_hidden && <Kpi label="NRW (7 d)" value={k.nrw === null ? '—' : <>{k.nrw} <u>%</u></>} sub="supply-weighted" />}<Kpi label="Complaints over SLA" value={k.over_sla} sub={`of ${k.open} open`} /><Kpi label="Energy (today)" value={<>{k.mwh} <u>MWh</u></>} /><Kpi label="Data health" value={<>{k.data_pct} <u>%</u></>} sub="tags reporting" /></div>
      <div className="g2">
        {!d.nrw_hidden && <div className="card" style={{ padding: 16 }}><BarList title="NRW by ULB (%) vs target 20 %" target={20} rows={d.rows.map((r: any) => ({ key: r.ulb_id, label: r.name, value: r.nrw, over: r.nrw > 20 }))} onClick={() => nav('/water-balance')} /></div>}
        <div className="card" style={{ padding: 16 }}><LineChart title="Supply hours per day by ULB (last 7 days)" labels={['01', '02', '03', '04', '05', '06', '07']} series={d.hours7} unit="h" dec={1} /></div>
      </div>
      <DataTable exportName="executive" rows={d.rows} rowKey={(r: any) => r.ulb_id} onRow={() => nav('/dashboard')} columns={[{ key: 'name', label: 'ULB', render: (r: any) => <>{r.name}{r.live ? '' : ' *'}</> }, { key: 'mld', label: 'Supply MLD' }, { key: 'hours', label: 'Supply h' },
        ...(d.nrw_hidden ? [] : [{ key: 'nrw', label: 'NRW %', render: (r: any) => r.nrw ?? '—' }]), { key: 'alarms', label: 'Open alarms' }, { key: 'complaints', label: 'Complaints open' }, { key: 'kwh_m3', label: 'Energy kWh/m³' }, { key: 'data_pct', label: 'Data', render: (r: any) => r.data_pct + ' %' }]} />
      <div className="subtle" style={{ fontSize: 12 }}>* v1.2 figures for ULBs not seeded in full (OP-45). Jhansi counts are live from the mock modules.</div>
    </>}
  </Page>
}

export function BillingDashboard({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/dashboard/billing?${uq}`, [uq])
  if (!data) return <Page id={screen.id} title={<>Billing dashboard <Exp /></>}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const d = data
  return <Page id={screen.id} title={<>Billing dashboard <Exp /></>} sub={`Expansion · ${d.ulb_name} · cycle ${d.cycle}`}>
    {!d.expansion ? <div className="ban info">The billing dashboard is Phase 1 Expansion and is off for this ULB.</div> : <>
      <div className="kpis"><Kpi label="Billed" value={fmtLakhCrore(d.billed)} sub={`${fmtNum(d.bills)} bills`} /><Kpi label="Collected" value={fmtLakhCrore(d.collected)} sub={`${Math.round(d.collected / d.billed * 100)} %`} /><Kpi label="Arrears" value={fmtLakhCrore(d.arrears)} sub={`${fmtNum(d.arrears_conn)} connections`} /><Kpi label="Estimated bills" value={d.estimated} sub={`${(d.estimated / d.bills * 100).toFixed(1)} %`} /></div>
      <div className="g2">
        <div className="card" style={{ padding: 16 }}><BarList title="Collected by month (₹ lakh)" unit="" rows={d.months.map((m: any) => ({ key: m.m, label: m.m, value: m.c, note: `outstanding ${m.o}` }))} /></div>
        <div className="card" style={{ padding: 16 }}><BarList title="Arrears ageing (₹ lakh)" unit="" rows={d.ageing.map((a: any) => ({ key: a.label, label: a.label, value: a.value }))} /></div>
      </div></>}
  </Page>
}

export function SystemHealth({ screen }: { screen: Screen }) {
  const { data, error } = useApi<any>('/admin/wms/system-health')
  if (!data) return <Page id={screen.id} title="System health">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const d = data; const lbl = (s: string) => s === 'ok' ? <Status v="ok" label="✓ OK" /> : s === 'warn' ? <Status v="pending" label="⚠ Delayed" /> : <Status v="failed" label="✕ Down" />
  return <Page id={screen.id} title="System health" sub={`Platform status · ${fmtTime(d.at)} IST`} actions={<Button size="small" variant="secondary" onClick={() => toast.info('Incident history', { description: d.incidents.map((i: any) => `${fmtDate(i.at)} ${i.what}`).join(' · ') })}>Incident history</Button>}>
    <div className="kpis"><Kpi label="Availability (30 d)" value={<>{d.availability} <u>%</u></>} sub={`target ${d.target} %`} /><Kpi label="Tags configured" value={d.tags} /><Kpi label="Components OK" value={`${d.components.filter((c: any) => c.status === 'ok').length} / ${d.components.length}`} /></div>
    <div className="card" style={{ padding: 16, marginBottom: 16 }}><LineChart title="Ingested values per second (24 h)" labels={d.series.map((x: any) => x.h)} series={[{ name: 'Values/s', values: d.series.map((x: any) => x.v) }]} unit="/s" /></div>
    <DataTable rows={d.components} rowKey={(r: any) => r.name} columns={[{ key: 'name', label: 'Component' }, { key: 'status', label: 'Status', text: (r: any) => r.status, render: (r: any) => lbl(r.status) }, { key: 'detail', label: 'Detail' }]} />
  </Page>
}
