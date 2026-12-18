// ADD-13 Analytics overview (Shanky 18-12-2026, D-158): one page under Reports and analytics that brings together the
// reporting, trend and dashboard figures of every module, each section with key numbers, graphs, a CSV and a link to
// the full page; the whole page downloads as a PDF. Data comes from the same mock APIs as the module pages, so the
// numbers match them. NRW stays hidden for the Viewer (AR-05); billing only for the roles that may see it.
import { Link } from 'react-router-dom'
import { Page, useApi, useUlbQ, useScopeQ, Loading } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { fmtNum, fmtLakhCrore, fmtDate } from '../../lib/format'
import { NAV_ROUTE, type Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'
import { useLevels } from '../../lib/levels'
import { download } from '../../spec/interactions'
import { PdfButton } from '../../ui/PdfButton'
import { Icon } from '../../ui/Icon'
import { now } from '@mock/db'
import { OverviewTop } from '../an/Overview'

type Row = (string | number | null | undefined)[]
const csvOf = (head: string[], rows: Row[]) => [head, ...rows].map(r => r.map(v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\n')
/** Last n days as DD-MM, ending yesterday (demo clock). */
const days = (n: number) => Array.from({ length: n }, (_, i) => fmtDate(now() - (n - i) * 86400e3).slice(0, 5))

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return <div className="an-kpi"><span className="an-kpi-l">{label}</span><b className="an-kpi-v">{value}</b>{sub !== undefined && <span className="an-kpi-s">{sub}</span>}</div>
}

function Section({ id, title, note, open, csv, children, full }: { id: string; title: string; note?: string; open?: { to: string; label: string }[]; csv?: () => { name: string; text: string } | null; children: React.ReactNode; full?: boolean }) {
  const { perms } = useSession()
  return <section className={'card an-sec' + (full ? ' an-full' : '')} data-pdf data-pdf-title={title} data-pdf-full={full ? '' : undefined} data-testid={'an-' + id} aria-labelledby={'an-h-' + id}>
    <div className="an-h"><div><b id={'an-h-' + id}>{title}</b>{note && <small>{note}</small>}</div>
      <div className="an-acts no-pdf">{csv && perms?.can_export !== false && <button className="lnk" data-testid={'csv-' + id} onClick={() => { const c = csv(); if (c) download(c.name, c.text) }}><Icon name="download" size={14} />CSV</button>}
        {open?.map(o => <Link key={o.to} className="lnk" to={o.to}>{o.label} ›</Link>)}</div></div>
    {children}
  </section>
}
const Hidden = ({ why }: { why: string }) => <div className="ban info">{why}</div>

export function AnalyticsOverview({ screen }: { screen: Screen }) {
  const sq = useScopeQ(); const uq = useUlbQ(); const { perms } = useSession(); const { L, projectName } = useLevels()
  const role = perms?.role || ''; const nrwOk = perms?.nrw !== false
  const ulb = useApi<any>(`/admin/wms/dashboard/ulb?${sq}`, [sq])
  const bal = useApi<any>(nrwOk ? `/admin/wms/balances?${uq}` : null, [uq, nrwOk])
  const exec = useApi<any>('/admin/wms/dashboard/executive')
  const enOk = !!perms?.menus?.energy && perms.menus.energy !== '-'
  const en = useApi<any>(enOk ? `/admin/wms/energy?${uq}` : null, [uq, enOk])
  const wq = useApi<any>(`/admin/wms/water-quality?${uq}`, [uq])
  const bill = useApi<any>(['SA', 'PA', 'MG', 'UA'].includes(role) ? `/admin/wms/dashboard/billing?${uq}` : null, [uq, role])
  const al = useApi<any>(`/admin/wms/alarms?${uq}`, [uq])
  const cm = useApi<any>(`/admin/wms/complaints?${uq}`, [uq])
  const rp = useApi<any>(`/admin/wms/reports?${uq}`, [uq])
  const u = ulb.data
  if (!u) return <Page id={screen.id} title="Analytics overview"><Loading /></Page>
  const d7 = days(7); const ulbName = u.ulb_name
  const period = `Data up to ${fmtDate(new Date(u.data_to).getTime())} · month to date`
  const menus = perms?.menus || {}; const can = (k: string) => !!menus[k] && menus[k] !== '-'

  const runs: any[] = rp.data?.runs || []; const byCode = new Map<string, number>(); runs.forEach(r => byCode.set(r.code, (byCode.get(r.code) || 0) + 1))
  const alarms: any[] = al.data?.data || []; const openAl = alarms.filter(a => a.state !== 'closed')
  const pri = (p: string) => openAl.filter(a => a.priority === p).length

  return <Page id={screen.id} title="Analytics overview" icon="analytics" sub={`${ulbName} · ${projectName} · ${period}`} actions={<PdfButton title={`Analytics overview – ${ulbName}`} scope={`${ulbName} · ${projectName}`} period={period} />}>
    <OverviewTop />
    <div className="ban info no-pdf" style={{ marginBottom: 12 }}>Key numbers and graphs from every module in one place. Each section links to its full page; <b>CSV</b> downloads the section's figures and <b>Download PDF</b> saves the whole page (A4 landscape, title, scope and IST time on every page).</div>
    <div className="an-grid" data-testid="an-grid">

      <Section id="supply" title="Supply and SCADA" note={`${ulbName} · today and last 7 days`} open={[{ to: '/scada/trends', label: 'Trends' }, { to: '/dashboard', label: 'Dashboard' }]}
        csv={() => ({ name: 'supply-hours.csv', text: csvOf(['Day', 'Supply hours'], d7.map((l, i) => [l, u.hours7[i]])) })}>
        <div className="an-kpis"><Tile label="Water produced" value={`${fmtNum(u.supply.mld, 1)} ML/d`} sub={`plan ${fmtNum(u.supply.planned, 1)}`} /><Tile label="Supply hours" value={`${fmtNum(u.supply.hours, 1)} h`} sub="average, today" /><Tile label="Data uptime" value={`${u.uptime} %`} sub="tags reporting, last hour" /><Tile label="Tanks below L" value={`${u.tanks_low} of ${u.tanks_total}`} /></div>
        <LineChart title="Supply hours, last 7 days" labels={d7} series={[{ name: 'Supply hours', values: u.hours7 }]} unit="h" dec={1} height={170} />
        {u.inflow?.series?.length > 0 && <LineChart title={`Inflow by ${L('dma')} today (m³/h)`} labels={u.inflow.hours} series={u.inflow.series} unit="m³/h" height={170} />}
      </Section>

      <Section id="nrw" title="NRW and water balance" note={nrwOk ? (bal.data?.period?.label || '') : undefined} open={nrwOk ? [{ to: '/water-balance', label: 'NRW overview' }, { to: '/water-balance/iwa', label: 'IWA balance' }] : undefined}
        csv={nrwOk ? () => ({ name: 'nrw-by-dma.csv', text: csvOf([L('dma'), 'Input ML/d', 'NRW %', 'Meters complete %', 'P1 alarms', 'Complaints'], (u.dma_rank || []).map((r: any) => [r.code, r.siv_mld, r.nrw_pct, r.complete_pct, r.p1, r.cmp])) }) : undefined}>
        {!nrwOk || u.nrw_hidden ? <Hidden why="NRW and loss figures are not shown for your role (AR-05)." /> : <>
          <div className="an-kpis"><Tile label="NRW" value={`${fmtNum(u.nrw.pct, 1)} %`} sub={`target ${u.nrw.target} %`} />{bal.data && <><Tile label="Previous period" value={`${fmtNum(bal.data.prev_pct, 1)} %`} /><Tile label="Real losses" value={`${fmtNum(bal.data.real)} m³`} sub="period" /><Tile label="Loss cost / day" value={bal.data.rate ? `₹ ${fmtNum(bal.data.loss_cost_day)}` : 'Rate not set'} /></>}</div>
          <LineChart title="NRW % this month" labels={u.nrw_trend.labels} series={[{ name: 'NRW %', values: u.nrw_trend.values }]} refs={[{ y: u.nrw_trend.target, label: `Target ${u.nrw_trend.target} %`, tone: 'target' }]} unit="%" dec={1} height={170} />
          {bal.data?.trend?.length > 0 && <LineChart title="NRW % by week" labels={bal.data.trend.map((t: any) => t.week)} series={[{ name: 'NRW %', values: bal.data.trend.map((t: any) => t.pct) }]} refs={[{ y: bal.data.target, label: `Target ${bal.data.target} %`, tone: 'target' }]} unit="%" dec={1} height={150} />}
          <BarList title={`NRW by ${L('dma')} (%)`} unit="%" target={u.nrw.target} rows={(u.nrw_by_dma || []).map((r: any) => ({ key: r.key, label: r.label, value: r.value, over: r.value > u.nrw.target }))} />
        </>}
      </Section>

      {exec.data?.any_expansion && exec.data.rows?.length > 1 && <Section id="ulbs" title={`${L('ulb')} comparison`} note={`${exec.data.rows.length} ${L('ulb', true)} · ${projectName}`} open={[{ to: '/dashboard/executive', label: 'Executive dashboard' }]}
        csv={() => ({ name: 'ulb-comparison.csv', text: csvOf([L('ulb'), 'ML/d', 'Supply h', 'NRW %', 'Open alarms', 'Open complaints', 'kWh/m³', 'Data %'], exec.data.rows.map((r: any) => [r.name, r.mld, r.hours, r.nrw, r.alarms, r.complaints, r.kwh_m3, r.data_pct])) })}>
        <div className="an-kpis"><Tile label="Water produced" value={`${fmtNum(exec.data.kpi.mld, 1)} ML/d`} sub="all ULBs" /><Tile label="Supply hours" value={`${fmtNum(exec.data.kpi.hours, 1)} h`} />{nrwOk && exec.data.kpi.nrw !== null && <Tile label="NRW" value={`${fmtNum(exec.data.kpi.nrw, 1)} %`} />}<Tile label="Complaints over SLA" value={exec.data.kpi.over_sla} sub={`${exec.data.kpi.open} open`} /></div>
        <BarList title="Supply hours by ULB (h)" unit="h" rows={exec.data.rows.map((r: any) => ({ key: r.ulb_id, label: r.name, value: r.hours }))} />
        {nrwOk && <BarList title="NRW by ULB (%)" unit="%" target={20} rows={exec.data.rows.filter((r: any) => r.nrw !== null).map((r: any) => ({ key: r.ulb_id, label: r.name, value: r.nrw, over: r.nrw > 20 }))} />}
        <BarList title="Specific energy by ULB (kWh/m³)" unit="" rows={exec.data.rows.map((r: any) => ({ key: r.ulb_id, label: r.name, value: r.kwh_m3 }))} />
      </Section>}

      <Section id="energy" title="Energy" note={en.data ? `${en.data.month} · tariff ₹ ${en.data.tariff}/kWh` : undefined} open={[{ to: '/energy', label: 'Energy analytics' }, { to: '/energy/web-en-03', label: 'Pump energy' }]}
        csv={en.data?.expansion ? () => ({ name: 'energy-daily.csv', text: csvOf(['Day', 'MWh', 'kWh/m³ (actual)', 'kWh/m³ (design)'], d7.map((l, i) => [l, en.data.daily[i], en.data.weekly.actual[i], en.data.weekly.design])) }) : undefined}>
        {!enOk ? <Hidden why="Energy figures are not part of your role." /> : !en.data ? <Loading /> : !en.data.expansion ? <Hidden why="Energy analytics are Phase 1 Expansion and are off for this ULB." /> : <>
          <div className="an-kpis"><Tile label="Energy month to date" value={`${fmtNum(en.data.mtd_mwh)} MWh`} /><Tile label="Cost" value={fmtLakhCrore(en.data.cost)} /><Tile label="Specific energy" value={`${fmtNum(en.data.kwh_m3, 2)} kWh/m³`} /><Tile label="Cost per kL" value={`₹ ${fmtNum(en.data.cost_per_kl, 2)}`} /></div>
          <LineChart title="Specific energy, last 7 days (kWh/m³)" labels={d7} series={[{ name: 'Actual', values: en.data.weekly.actual }]} refs={[{ y: en.data.weekly.design, label: `Design ${en.data.weekly.design}`, tone: 'ref' }]} unit="kWh/m³" dec={2} height={160} />
          <BarList title="Specific energy by site (kWh/m³)" unit="" rows={en.data.sites.map((s: any) => ({ key: s.label, label: s.label, value: s.value }))} />
        </>}
      </Section>

      <Section id="wq" title="Water quality" note={wq.data ? `${wq.data.month} · IS 10500` : undefined} open={[{ to: '/dashboard/web-m8-06', label: 'Compliance dashboard' }, { to: '/scada/water-quality', label: 'Live quality' }]}
        csv={wq.data ? () => ({ name: 'water-quality.csv', text: csvOf(['Site', 'Cl mg/L', 'NTU', 'pH', 'Issues'], wq.data.sites.map((s: any) => [s.site, s.cl, s.ntu, s.ph, s.issues.join('; ') || 'OK'])) }) : undefined}>
        {!wq.data ? <Loading /> : <>
          <div className="an-kpis"><Tile label="Samples within limits" value={`${wq.data.within_pct} %`} /><Tile label="Chlorine exceedances" value={wq.data.cl_exceed} sub={`< ${wq.data.limits.cl_min} mg/L`} /><Tile label="Turbidity > 1 NTU" value={`${wq.data.ntu_hours} h`} /><Tile label="Sites with analysers" value={wq.data.analysers} /></div>
          <LineChart title="Residual chlorine at WTP outlet (mg/L)" labels={wq.data.cl_series.map((x: any) => x.day)} series={[{ name: 'Residual chlorine', values: wq.data.cl_series.map((x: any) => x.v) }]} refs={[{ y: wq.data.limits.cl_min, label: `Min ${wq.data.limits.cl_min}`, tone: 'limit' }, { y: wq.data.limits.cl_max, label: `Max ${wq.data.limits.cl_max}`, tone: 'limit' }]} unit="mg/L" dec={2} zero height={160} />
          <BarList title="Turbidity by site (NTU)" unit="" target={wq.data.limits.ntu} rows={wq.data.sites.map((s: any) => ({ key: s.site, label: s.site, value: s.ntu, over: s.ntu > wq.data.limits.ntu }))} />
        </>}
      </Section>

      <Section id="billing" title="Consumption and billing" note={bill.data ? `cycle ${bill.data.cycle}` : 'smart meters, daily batch'} open={[{ to: '/consumers/web-m3-11', label: 'Consumption' }, ...(bill.data ? [{ to: '/billing/web-m8-12', label: 'Billing dashboard' }] : [])]}
        csv={bill.data?.expansion ? () => ({ name: 'billing-months.csv', text: csvOf(['Month', 'Collected ₹ lakh', 'Outstanding ₹ lakh'], bill.data.months.map((m: any) => [m.m, m.c, m.o])) }) : undefined}>
        <div className="an-kpis"><Tile label="Metered consumption" value={`${fmtNum(u.consumption_kl / 1000, 1)} ML/d`} sub="smart meters, daily batch" /><Tile label="Meters reporting" value={`${fmtNum(u.meter.reporting / u.meter.total * 100, 1)} %`} sub={`${fmtNum(u.meter.reporting)} of ${fmtNum(u.meter.total)}`} />
          {bill.data?.expansion && <><Tile label="Billed" value={fmtLakhCrore(bill.data.billed)} sub={`${fmtNum(bill.data.bills)} bills`} /><Tile label="Collected" value={`${Math.round(bill.data.collected / bill.data.billed * 100)} %`} sub={fmtLakhCrore(bill.data.collected)} /></>}</div>
        {bill.data?.expansion ? <>
          <LineChart title="Collected and outstanding by month (₹ lakh)" labels={bill.data.months.map((m: any) => m.m)} series={[{ name: 'Collected', values: bill.data.months.map((m: any) => m.c) }, { name: 'Outstanding', values: bill.data.months.map((m: any) => m.o), dashed: true }]} unit="₹ lakh" dec={1} zero height={160} />
          <BarList title="Arrears ageing (₹ lakh)" unit="" rows={bill.data.ageing.map((a: any) => ({ key: a.label, label: a.label, value: a.value }))} />
        </> : <Hidden why={bill.data ? 'Billing is Phase 1 Expansion and is off for this ULB.' : 'Billing figures are shown to Super Admin, Project Admin, ULB Admin and Management.'} />}
      </Section>

      <Section id="alarms" title="Alarms and complaints" note="open now" open={[{ to: '/alarms', label: 'Alarms' }, { to: '/complaints', label: 'Complaints' }]}
        csv={() => ({ name: 'alarms-complaints.csv', text: csvOf(['Measure', 'Value'], [['Open P1', pri('P1')], ['Open P2', pri('P2')], ['Open P3', pri('P3')], ['MTTA min', al.data?.kpi?.mtta_min], ...(u.complaints.by_category || []).map((c: any) => ['Complaints · ' + c.label, c.value]), ['Complaints over SLA', cm.data?.kpi?.over_sla]]) })}>
        <div className="an-kpis"><Tile label="Open alarms" value={openAl.length} sub={`${pri('P1')} P1 · ${pri('P2')} P2 · ${pri('P3')} P3`} /><Tile label="Mean time to acknowledge" value={al.data ? `${al.data.kpi.mtta_min} min` : '—'} /><Tile label="Open complaints" value={cm.data?.kpi?.open ?? u.complaints.open} sub={`${cm.data?.kpi?.over_sla ?? u.complaints.over} over SLA`} /><Tile label="Average resolution" value={cm.data?.kpi?.avg_resolution_h != null ? `${fmtNum(cm.data.kpi.avg_resolution_h, 1)} h` : '—'} /></div>
        <BarList title="Open alarms by priority" unit="" rows={['P1', 'P2', 'P3'].map(p => ({ key: p, label: p, value: pri(p), over: p === 'P1' && pri(p) > 0 }))} />
        <BarList title="Open complaints by category" unit="" rows={(u.complaints.by_category || []).map((c: any) => ({ key: c.label, label: c.label, value: c.value }))} />
      </Section>

      <Section id="reports" title="Reports and runs" note={rp.data ? `${(rp.data.data || []).length} templates · last ${runs.length} runs` : undefined} open={[{ to: '/reports', label: 'Reports' }, { to: '/reports/web-m8-04', label: 'Report runs' }]}
        csv={rp.data ? () => ({ name: 'report-runs.csv', text: csvOf(['Run', 'Report', 'Period', 'Started', 'By', 'File', 'Status'], runs.map(r => [r.id, `${r.code} ${r.name}`, r.period, r.started, r.by, r.file, r.status])) }) : undefined}>
        {!rp.data ? <Loading /> : <>
          <div className="an-kpis"><Tile label="Report templates" value={(rp.data.data || []).length} /><Tile label="Runs done" value={runs.filter(r => r.status === 'done').length} sub={`of ${runs.length}`} /><Tile label="Runs failed" value={runs.filter(r => r.status === 'failed').length} /><Tile label="Scheduled" value={runs.filter(r => r.by === 'Schedule').length} sub="by the scheduler" /></div>
          <BarList title="Runs by report" unit="" rows={[...byCode].map(([k, v]) => ({ key: k, label: `${k} ${(rp.data.data || []).find((t: any) => t.code === k)?.name || ''}`.trim(), value: v }))} />
        </>}
      </Section>

      <Section id="pages" title="All reporting, trend and dashboard pages" full note="Every page with figures, graphs or exports, by module">
        <table className="t an-dir"><thead><tr><th>Page</th><th>Module</th><th>What it shows</th></tr></thead><tbody>
          {DIRECTORY.filter(p => !p.key || can(p.key)).filter(p => nrwOk || !p.nrw).map(p => <tr key={p.to}><td><Link to={p.to}>{p.label}</Link>{p.exp && <span className="exptag">EXP</span>}</td><td>{p.mod}</td><td>{p.what}</td></tr>)}
        </tbody></table>
      </Section>
    </div>
  </Page>
}

/** Every page with reporting, trend or dashboard content (menu key decides whether the user sees the row). */
const DIRECTORY: { label: string; to: string; mod: string; what: string; key?: string; exp?: boolean; nrw?: boolean }[] = [
  { label: 'Dashboard', to: '/dashboard', mod: 'Home', what: 'Role-based cards: supply, NRW map, ranking, alarms, tanks, meters', key: 'dash' },
  { label: 'Executive dashboard', to: '/dashboard/executive', mod: 'Home', what: 'All ULBs side by side: supply, NRW, alarms, complaints, energy', key: 'exec', exp: true },
  { label: 'Water-quality compliance', to: '/dashboard/web-m8-06', mod: 'Reports', what: 'Chlorine, turbidity and pH against IS 10500 limits', key: 'dash' },
  { label: 'Trends', to: '/scada/trends', mod: 'SCADA', what: 'Any tag over time, compare tags, export', key: 'trends' },
  { label: 'Water quality (live)', to: '/scada/water-quality', mod: 'SCADA', what: 'Live analyser readings per site', key: 'wq' },
  { label: 'Data quality', to: '/scada/data-quality', mod: 'SCADA', what: 'Tags reporting, gaps, stale data', key: 'quality' },
  { label: 'PLC health', to: '/scada/plc-health', mod: 'SCADA', what: 'Controller and communication status', key: 'health' },
  { label: 'Consumption monitoring', to: '/consumers/web-m3-11', mod: 'Consumers', what: 'Daily consumption by area and consumer type', key: 'consumption' },
  { label: 'Meter health', to: '/meters/web-m3-07', mod: 'Consumers', what: 'Meters reporting, battery, tamper and faults', key: 'meterhealth' },
  { label: 'Billing dashboard', to: '/billing/web-m8-12', mod: 'Billing', what: 'Billed, collected, arrears and ageing', key: 'billing', exp: true },
  { label: 'NRW overview', to: '/water-balance', mod: 'Water balance', what: 'NRW % by DMA, trend, target', key: 'nrw', nrw: true },
  { label: 'IWA water balance', to: '/water-balance/iwa', mod: 'Water balance', what: 'IWA table of input, consumption and losses', key: 'iwa', nrw: true },
  { label: 'Minimum night flow', to: NAV_ROUTE.mnf || '/water-balance', mod: 'Water balance', what: 'Night flow per DMA and leakage estimate', key: 'mnf', nrw: true },
  { label: 'Demand forecast', to: '/water-balance/web-m5-14', mod: 'Digital Twin', what: 'Demand forecast against supply', key: 'forecasts' },
  { label: 'Energy analytics', to: '/energy', mod: 'Energy', what: 'kWh/m³, cost per kL, daily energy, pumps', key: 'energy', exp: true },
  { label: 'Pump energy', to: '/energy/web-en-03', mod: 'Energy', what: 'Each pump against its design efficiency', key: 'energy', exp: true },
  { label: 'Energy loss', to: '/energy/web-en-04', mod: 'Energy', what: 'Energy lost at sites and its cost', key: 'energy', exp: true },
  { label: 'Equipment comparison', to: '/energy/web-en-05', mod: 'Energy', what: 'Pumps compared on energy and running hours', key: 'energy', exp: true },
  { label: 'Alarms', to: '/alarms', mod: 'Alarms', what: 'Open alarms, priority, acknowledge times', key: 'alarms' },
  { label: 'Complaints', to: '/complaints', mod: 'Citizen services', what: 'Complaints by category, SLA, resolution', key: 'complaints' },
  { label: 'Reports', to: '/reports', mod: 'Reports', what: 'Report templates, preview, run and download', key: 'reports' },
  { label: 'Report runs', to: '/reports/web-m8-04', mod: 'Reports', what: 'Run history and downloads', key: 'reports' },
  { label: 'Report builder', to: '/reports/web-m8-11', mod: 'Reports', what: 'Build and schedule a report by email', key: 'reports', exp: true },
  { label: 'Exports', to: '/exports', mod: 'Reports', what: 'Data exports and full ULB export', key: 'exports' },
  { label: 'System health', to: '/settings/system-health', mod: 'Settings', what: 'Platform status and incidents', key: 'syshealth' },
]
