// WEB-M8-01 ULB dashboard · M8-06 water quality · M8-09 executive (EXP) · M8-12 billing (EXP) · M8-10 system health.
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ, useScopeQ } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { fmtDateTime, fmtNum, fmtLakhCrore, fmtTime, fmtDate } from '../../lib/format'
import type { Screen } from '../../spec/registry'
import { DashEditor } from './DashEditor'
import { ULB_CARDS, ulbDefaults, EXEC_CARDS, execDefaults } from './cards'
import { useLevels } from '../../lib/levels'
import { useSession } from '../../auth/session'
import { Freshness } from './Fresh'

const share = () => { navigator.clipboard?.writeText(location.href).catch(() => {}); toast.success('Share link copied', { description: 'Read-only link · expires in 30 days (TP-52, mock assumption).' }) }
const exportPdf = () => toast.success('Export ready · PDF downloaded', { description: 'Title, scope, period and IST times on every page (TP-50). Written to the audit trail.' })
/** R-13: Export only for roles with the export right or the Super Admin grant (AR-04). */
function ExportBtn() { const { perms } = useSession(); return perms?.can_export === false ? null : <Button size="small" variant="secondary" onClick={exportPdf}>Export</Button> }
const Exp = () => <span className="exptag">EXP</span>
const tile = (nav: (to: string) => void, to: string, node: React.ReactNode) => <button className="tile-btn" onClick={() => nav(to)}>{node}</button>

export function UlbDashboard({ screen }: { screen: Screen }) {
  const uq = useScopeQ(); const { data, error, loading, reload } = useApi<any>(`/admin/wms/dashboard/ulb?${uq}`, [uq]); const { L } = useLevels()
  if (!data) return <Page id={screen.id} title={`${L('ulb')} dashboard`}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  return <div data-screen-id={screen.id} style={{ display: 'contents' }}><DashEditor dash="ulb" defs={ULB_CARDS} defaults={ulbDefaults} data={data} title={data.scope ? `${data.ulb_name} · ${data.scope.dma_name}${data.scope.sub_name ? ' · ' + data.scope.sub_name : ''} – dashboard` : `${data.ulb_name} – ${L('ulb')} dashboard`}
    sub={<>{data.scope ? <>Cards follow the {L('dma')} chosen in the scope bar; cards marked “ULB-level figure” show the whole {L('ulb')}. </> : null}<Freshness at={data.data_to} meterAt={data.meter?.data_to} loading={loading} onRefresh={reload} /></>} actions={<ExportBtn />} /></div>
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
  const { data, error, loading, reload } = useApi<any>('/admin/wms/dashboard/executive'); const { projectName, L } = useLevels(); const { scope } = useSession()
  if (!data) return <Page id={screen.id} title={<>Executive dashboard <Exp /></>}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  if (!data.any_expansion) return <Page id={screen.id} title={<>Executive dashboard <Exp /></>}><div className="ban info">The executive dashboard is a Phase 1 Expansion (EXP) feature and is off for this project. Turn on “EXP features” in Demo controls.</div></Page>
  return <div data-screen-id={screen.id} style={{ display: 'contents' }}><DashEditor dash="exec" defs={EXEC_CARDS} defaults={execDefaults} data={data} title={<>Executive dashboard <Exp /></>}
    sub={<>{`Expansion · ${projectName} · ${data.rows.length} ${L('ulb', data.rows.length !== 1)}${scope.dma ? ` · stays at project and ${L('ulb')} level: the ${L('dma')} chosen in the scope bar does not filter this dashboard (open the ${L('ulb')} dashboard for ${L('dma')} figures)` : ''}`}<br /><Freshness at={data.data_to} loading={loading} onRefresh={reload} /></>} actions={<ExportBtn />} /></div>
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
