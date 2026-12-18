// ADD-23 Report document (BA prompt "Reports and Analytics v1.7" §7, D-164): one page per report template with a cover
// strip (scope logo CA-15, title, scope, period, data date), the template's sections built from the same analytics API
// as the Analytics pages (so the numbers match), "Generate PDF" (A4 portrait by default, landscape for wide tables; long
// tables split over pages with the header repeated), "Run now" and "Schedule" (M8-10, EXP). The Viewer never gets NRW
// sections (AR-05); UPJN formats are placeholders until supplied.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page, useApi, useUlbQ, Loading, ErrorBanner } from '../shr/kit'
import type { Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'
import { PdfButton } from '../../ui/PdfButton'
import { api } from '../../lib/api'
import { EChart, useTok, useFilters, FilterBar, lineOpt, barOpt, inr, pct } from './viz'
import { ScheduleDrawer } from './Schedules'

type Sec = { topic: string; kind: string }
/** Sections per template, in reading order. */
const TPL: Record<string, { period: string; secs: Sec[]; note?: string }> = {
  'RPT-01': { period: 'yesterday', secs: [{ topic: 'overview', kind: 'kpis' }, { topic: 'supply', kind: 'hourly' }, { topic: 'supply', kind: 'pressure' }, { topic: 'quality', kind: 'exceed' }, { topic: 'dq', kind: 'down' }] },
  'RPT-08': { period: '7d', secs: [{ topic: 'overview', kind: 'kpis' }, { topic: 'service', kind: 'types' }, { topic: 'energy', kind: 'pumps' }, { topic: 'dq', kind: 'sources' }, { topic: 'dq', kind: 'down' }] },
  'RPT-02': { period: 'lastmonth', secs: [{ topic: 'balance', kind: 'iwa' }, { topic: 'balance', kind: 'daily' }, { topic: 'balance', kind: 'dmas' }] },
  'RPT-03': { period: 'lastmonth', secs: [{ topic: 'balance', kind: 'iwa' }, { topic: 'balance', kind: 'dmas' }, { topic: 'balance', kind: 'subs' }, { topic: 'dq', kind: 'sources' }] },
  'RPT-04': { period: '30d', secs: [{ topic: 'service', kind: 'tiles' }, { topic: 'service', kind: 'types' }, { topic: 'service', kind: 'byulb' }] },
  'RPT-05': { period: '30d', secs: [{ topic: 'quality', kind: 'compliance' }, { topic: 'quality', kind: 'exceed' }] },
  'RPT-06': { period: 'lastmonth', note: 'UPJN has not supplied the monthly progress format yet. This is the proposed layout; "Run now" stays off until the format is agreed.', secs: [{ topic: 'overview', kind: 'kpis' }, { topic: 'overview', kind: 'score' }, { topic: 'balance', kind: 'dmas' }, { topic: 'service', kind: 'tiles' }] },
  'RPT-09': { period: 'quarter', note: 'UPJN has not supplied the quarterly performance format yet. This is the proposed layout.', secs: [{ topic: 'overview', kind: 'kpis' }, { topic: 'overview', kind: 'trend' }, { topic: 'overview', kind: 'score' }] },
  'RPT-07': { period: 'lastmonth', secs: [{ topic: 'energy', kind: 'etiles' }, { topic: 'energy', kind: 'pumps' }, { topic: 'energy', kind: 'recs' }] },
  'RPT-10': { period: 'lastmonth', secs: [{ topic: 'balance', kind: 'dmas' }, { topic: 'supply', kind: 'pressure' }, { topic: 'quality', kind: 'exceed' }] },
  'RPT-11': { period: 'lastmonth', secs: [{ topic: 'billing', kind: 'cycles' }, { topic: 'billing', kind: 'zones' }] },
}
const NRW_SECS = new Set(['iwa', 'daily', 'dmas', 'subs', 'trend'])

/** A plain table block; `split` lets the PDF carry every row over pages with the header repeated. */
function T({ title, head, rows, split, note }: { title: string; head: string[]; rows: (string | number | null | undefined)[][]; split?: boolean; note?: string }) {
  return <section className="an-panel an-full" data-pdf data-pdf-title={title} data-pdf-split={split ? '' : undefined} data-pdf-full="">
    <div className="an-ph"><b className="an-pt">{title}</b>{note && <small className="an-ps">{note}</small>}</div>
    {rows.length ? <div className="an-tw"><table className="an-at"><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'num' : undefined}>{v == null ? '—' : typeof v === 'number' ? inr(v, Number.isInteger(v) ? 0 : Math.abs(v) < 1 ? Math.min(3, (String(v).split('.')[1] || '').length) : 1) : v}</td>)}</tr>)}</tbody></table></div>
      : <p className="an-empty">Nothing to report for this period.</p>}
  </section>
}
function C({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return <section className="an-panel an-full" data-pdf data-pdf-title={title} data-pdf-full=""><div className="an-ph"><b className="an-pt">{title}</b>{sub && <small className="an-ps">{sub}</small>}</div>{children}</section>
}

function Section({ s, d, t }: { s: Sec; d: any; t: any }) {
  if (!d) return <Loading />
  if (d.gated || d.empty) return <div className="ban info an-full">{d.gated || d.empty}</div>
  const T0 = d.tiles || {}
  switch (s.kind) {
    case 'kpis': return <T title="Key numbers" head={['Measure', 'This period', 'Previous period']} rows={[['System input volume, m³/day', T0.siv, T0.siv_prev], ['Billed metered consumption, m³/day', T0.bac, T0.bac_prev],
      ...(d.nrw_hidden ? [] : [['NRW %', T0.pct, T0.pct_prev]]), ['Meter completeness %', T0.comp, T0.comp_prev], ['Supply hours per day', T0.hours, T0.hours_prev], ['Open P1 / P2 alarms', `${T0.p1} / ${T0.p2}`, null], ['Complaints within SLA %', T0.sla, null]]} note={T0.estimates ? '* Billed consumption includes estimates for missing reads.' : undefined} />
    case 'score': return <T title="ULB scorecard" split head={['ULB', ...(d.nrw_hidden ? [] : ['NRW %']), 'Complete %', 'Supply h/day', 'LPCD', 'Pressure OK %', 'WQ %', 'SLA %', 'P1 open']} rows={d.rows.map((x: any) => [x.name, ...(d.nrw_hidden ? [] : [x.pct]), x.comp, x.hours, Math.round(x.lpcd), x.pc, x.wq, x.sla, x.p1])} />
    case 'trend': return d.nrw_trend ? <C title="NRW %, last 13 months" sub="Last year dashed; 20 % target"><EChart height={230} label="NRW trend" option={lineOpt(t, { x: d.nrw_trend.labels, unit: '%', dec: 1, series: [{ name: 'NRW %', data: d.nrw_trend.values }, { name: 'Last year', dashed: true, data: d.nrw_trend.ly }], refs: [{ y: 20, label: 'Target 20 %', tone: 'target' }] })} /></C> : null
    case 'iwa': { const w = d.iwa; return w ? <T title={`IWA water balance, ${d.selected?.code || ''}`} head={['Component', 'm³', 'Share of input']} rows={[['System input volume', w.siv, '100 %'], ['Billed metered consumption', w.bac, pct(w.bac / w.siv * 100)], ['Billed unmetered', w.billed_unmetered, null], ['Unbilled authorised', w.uac, null], ['Apparent losses', w.apparent, pct(w.apparent / w.siv * 100)], ['Real losses', w.real, pct(w.real / w.siv * 100)], ['Non-revenue water', w.nrw, pct(w.pct)]]} note={w.method} /> : null }
    case 'daily': return <C title="Daily NRW %" sub="Days below 90 % meter completeness are indicative"><EChart height={220} label="Daily NRW" option={lineOpt(t, { x: d.daily.map((x: any) => x.d.slice(8, 10) + '-' + x.d.slice(5, 7)), unit: '%', dec: 1, series: [{ name: 'NRW %', data: d.daily.map((x: any) => x.pct) }], refs: [{ y: d.target, label: `Target ${d.target} %`, tone: 'target' }], shade: d.daily.filter((x: any) => x.indicative).map((x: any) => x.d.slice(8, 10) + '-' + x.d.slice(5, 7)) })} /></C>
    case 'dmas': return <T title="DMA balance" split head={['DMA', 'SIV m³/day', 'NRW %', 'Complete %', 'MNF m³/h', 'Supply h/day']} rows={d.areas.map((r: any) => [r.code, r.siv, r.metered ? r.pct : 'Not measurable', r.comp, r.mnf, r.hours])} note="Not measurable: the DMA has no inlet meter; its NRW is never shown as 0." />
    case 'subs': return <T title="Sub-DMA balance" split head={['Sub-DMA', 'DMA', 'SIV m³/day', 'NRW %', 'Complete %']} rows={d.subs.map((r: any) => [r.code, r.dma, r.metered ? r.siv : null, r.metered ? r.pct : 'Not measurable', r.comp])} />
    case 'hourly': return <C title={`Source supply by hour, ${d.day}`} sub="m³/h"><EChart height={220} label="Supply by hour" option={lineOpt(t, { x: d.hours, unit: 'm³/h', series: [{ name: 'Source supply', data: d.supply }] })} /></C>
    case 'pressure': return <T title="Pressure at CPP and AZP (F-49)" head={['DMA', 'Point', 'Median m', 'Latest m', 'Time ≥ 21 m %']} rows={d.pressure.flatMap((a: any) => a.points.map((p: any) => [a.code, p.point, p.med, p.last, p.pc]))} />
    case 'exceed': return <T title="Water-quality exceedances" head={['Site', 'Exceedance', 'From', 'To', 'Days']} rows={d.exceed.map((x: any) => [x.site, x.what, x.from, x.to, x.days])} />
    case 'compliance': return <C title="Readings within IS 10500 limits, by ULB" sub="%"><EChart height={50 + d.compliance.length * 30} label="WQ compliance" option={barOpt(t, { unit: '%', dec: 1, target: 95, rows: d.compliance.map((x: any) => ({ label: x.name, value: x.overall })) })} /></C>
    case 'down': return <T title="Meters down for more than 24 hours" split head={['Meter', 'DMA', 'Vendor', 'Down h']} rows={d.meters_down.map((x: any) => [x.meter, x.dma, x.vendor, x.down_h])} />
    case 'sources': return <T title="Data sources" head={['Source', 'Kind', 'Expected', 'Uptime %', 'Late %', 'Flagged %', 'Last received (IST)']} rows={d.sources.map((x: any) => [x.source, x.kind, x.expected, x.uptime, x.late, x.flagged, x.last])} />
    case 'tiles': return <T title="Service levels" head={['Measure', 'Value']} rows={[['Complaints within SLA %', d.sla.sla], ['Mean time to resolve, h', d.sla.mttr], ['Loss events', d.loss.n], ['Loss events: time to detect, h', d.loss.mttd], ['Loss events: time to repair, h', d.loss.mttr]]} />
    case 'types': return <T title="Complaints by type" head={['Type', 'Closed', 'Within SLA', 'SLA %']} rows={d.byType.map((x: any) => [x.type, x.closed, x.in_sla, x.closed ? Math.round(x.in_sla / x.closed * 1000) / 10 : null])} />
    case 'byulb': return <T title="Complaints within SLA by ULB" head={['ULB', 'SLA %']} rows={d.by_ulb.map((x: any) => [x.name, x.sla])} />
    case 'etiles': return <T title="Energy" head={['Measure', 'Value']} rows={[['Energy, kWh', T0.kwh], ['Specific energy, kWh/m³', T0.sec], ['30-day baseline, kWh/m³', T0.sec30], ['Energy cost per kL', T0.cost_kl != null ? `₹ ${T0.cost_kl.toFixed(2)}` : null], ['Loss against design, kWh', T0.loss_kwh]]} note={`Tariff ₹ ${d.tariff}/kWh (CA-14)`} />
    case 'pumps': return d.pumps ? <T title="Pumps" split head={['Pump', 'ULB', 'Run h', 'kWh', 'kWh/m³', 'PF', 'Efficiency %']} rows={d.pumps.map((p: any) => [p.id, p.ulb, p.hours, p.kwh, p.sec, p.pf, p.eff])} /> : null
    case 'recs': return <T title="Recommendations (rule-based, advice only)" head={['Pump', 'Rule', 'Advice']} rows={(d.recs || []).map((r: any) => [r.id, r.rule, r.text])} note="The WMS never starts, stops or sets a pump (SEC-01)." />
    case 'cycles': return <T title="Billed and collected by cycle" head={['Cycle', 'Billed ₹', 'Collected ₹', 'Collection %']} rows={d.months.map((m: any) => [m.cycle, m.billed, m.collected, m.pct])} />
    case 'zones': return <T title="Zones" split head={['Zone', 'Connections', 'Billed ₹', 'Collected ₹', 'Outstanding ₹', 'Oldest dues, days']} rows={d.zones.map((z: any) => [z.zone, z.connections, z.billed, z.collected, z.outstanding, z.oldest_days])} />
  }
  return null
}

function useTopic(topic: string | null, q: string, ulbQ: string) {
  return useApi<any>(topic ? `/admin/wms/analytics/${topic}?${[ulbQ, q].filter(Boolean).join('&')}` : null, [topic, q, ulbQ])
}

export function ReportDocument({ screen }: { screen: Screen }) {
  const [sp] = useSearchParams(); const code = sp.get('code') || 'RPT-01'; const uq = useUlbQ(); const { perms } = useSession(); const t = useTok()
  const lib = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const tpl = TPL[code]; const fl = useFilters(tpl?.period || '30d')
  const [orient, setOrient] = useState<'portrait' | 'landscape'>('portrait'); const [sched, setSched] = useState(false)
  const ulbQ = fl.f.ulb ? `ulb=${fl.f.ulb}` : uq
  const topics = ['overview', 'balance', 'supply', 'quality', 'dq', 'service', 'energy', 'billing'] as const
  const need = new Set((tpl?.secs || []).filter(s => !(perms?.nrw === false && NRW_SECS.has(s.kind))).map(s => s.topic))
  const R: Record<string, ReturnType<typeof useTopic>> = {}
  for (const tp of topics) R[tp] = useTopic(need.has(tp) ? tp : null, fl.q, ulbQ) // fixed order of hooks
  const rep = lib.data?.data?.find((r: any) => r.code === code)
  if (!lib.data) return <Page id={screen.id} title="Report">{lib.error ? <ErrorBanner e={lib.error} /> : <Loading />}</Page>
  if (!rep || !tpl) return <Page id={screen.id} title="Report"><div className="ban info" data-testid="rpt-missing">{rep && !rep.doc ? <>The full data export has no document; start it from the <Link to="/exports">Export centre</Link>.</> : 'This report is not available for your role.'}</div></Page>
  const first = Object.values(R).find(r => r.data)?.data; const dataTo = first?.data_to; const period = first?.period?.label
  const off = rep.status === 'expansion' && !lib.data.expansion
  const run = async () => { try { const r = await api<any>(`/admin/wms/report-runs?${uq}`, { body: { code, period, format: 'PDF' } }); r.run.status === 'failed' ? toast.error(`${r.run.id} failed`, { description: r.run.note }) : toast.success(`${r.run.id} ready`, { description: r.run.file }) } catch (e: any) { toast.error(e.message) } }
  const secs = tpl.secs.filter(s => !(perms?.nrw === false && NRW_SECS.has(s.kind)))
  return <Page id={screen.id} title={rep.name} icon="analytics" sub={`${rep.code} · ${lib.data.ulb_name}${period ? ' · ' + period : ''}${dataTo ? ' · data to ' + dataTo : ''}`}
    actions={<>{lib.data.can_run && rep.status !== 'placeholder' && !off && <Button size="small" variant="secondary" onClick={run} data-testid="rpt-run">Run now</Button>}
      {lib.data.can_run && rep.status !== 'placeholder' && <Button size="small" variant="secondary" onClick={() => setSched(true)} data-testid="rpt-schedule">Schedule <span className="exptag">EXP</span></Button>}
      <select className="inp" aria-label="Page orientation" value={orient} onChange={e => setOrient(e.target.value as any)} data-testid="rpt-orient"><option value="portrait">A4 portrait</option><option value="landscape">A4 landscape (wide tables)</option></select>
      {!off && <PdfButton label="Generate PDF" variant="primary" title={`${rep.name} – ${lib.data.ulb_name}`} scope={lib.data.ulb_name} period={period} dataTo={dataTo} orientation={orient} cover />}</>}>
    <div className="an-wrap" data-testid="rpt-doc">
      <FilterBar fl={fl} ulbs={first?.ulbs} note="The report uses these filters; the PDF repeats the scope, period and data date on every page." />
      <div className="an-full an-cover" data-testid="rpt-cover"><b>{rep.name}</b><span>{lib.data.ulb_name}{period ? ` · ${period}` : ''}{dataTo ? ` · data to ${dataTo}` : ''}</span>
        <span className="an-cover-r">{rep.phase === 'EXP' && <span className="exptag">EXP</span>} {rep.reqs}</span></div>
      {tpl.note && <div className="ban info an-full" data-testid="rpt-placeholder">{tpl.note}</div>}
      {off ? <div className="ban info an-full" data-testid="rpt-off">{rep.name} is Phase 1 Expansion and is off for this ULB.</div>
        : secs.map((s, i) => { const r = R[s.topic]; return <div key={i} className="an-full">{r.error ? <div className="ban info">{r.error.message}</div> : <Section s={s} d={r.data} t={t} />}</div> })}
      {perms?.nrw === false && tpl.secs.some(s => NRW_SECS.has(s.kind)) && <div className="ban info an-full">NRW and loss sections are left out for the Viewer (AR-05).</div>}
      <p className="an-full subtle" style={{ fontSize: 12 }}>No consumer names, addresses or mobile numbers are in this report{perms?.personal_data ? '' : '; personal data is masked for your role'}. Generated reports are written to the audit trail.</p>
    </div>
    {sched && <ScheduleDrawer code={code} onClose={() => setSched(false)} />}
  </Page>
}
