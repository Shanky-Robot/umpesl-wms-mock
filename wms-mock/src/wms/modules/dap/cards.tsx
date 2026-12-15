// Card catalogue for the editable dashboards (Proposed). Every card shows its data date; smart-meter data is never "live".
import React, { useEffect, useState } from 'react'
import { BarList, LineChart } from '../shr/charts'
import { fmtDateTime, fmtNum } from '../../lib/format'
import { api } from '../../lib/api'
import type { Card, CardDef, Ctx } from './DashEditor'
import { Sparkline } from './Spark'
import { loadTwin, health, agreementPct, tomorrow, ULB_DEMAND, SENSORS, liveAt, modelAt } from '../dtw/twin'
import { useV12, v12, READY_DAYS } from '@mock/v12'
import { now } from '@mock/db'
import { pumpLabel } from '@mock/master'
import { KpiTiles, DmaNrwMap, UlbNrwMap, RankTable, NrwTrend, TopAlarms, band, type Tile } from './Wire'

// PRD 16.3.1 / W-33 headline tiles (D-119). ULB dashboard: one ULB, per DMA. Executive: all ULBs.
function ulbTiles(ctx: Ctx): Tile[] {
  const d = ctx.data; const a = d.alarms_unack || { p1: 0, p2: 0, p3: 0 }; const m = d.meter; const mp = m.total ? m.reporting / m.total * 100 : null
  const t = d.nrw?.target ?? 20; const est = d.dmas?.stale > 0
  return [
    { key: 'siv', label: 'System input volume', value: nd(d.supply.mld) ? '–' : fmtNum(d.supply.mld, 1), unit: 'ML/d', sub: d.supply.planned ? `planned ${fmtNum(d.supply.planned, 1)} ML/d` : undefined, to: '/water-balance' },
    { key: 'cons', label: 'Metered consumption', value: nd(d.consumption_kl) ? '–' : fmtNum(d.consumption_kl / 1000, 1), unit: 'ML/d', sub: 'smart meters, daily batch', to: '/consumption' },
    { key: 'nrw', label: 'NRW (7 days)', hidden: !!d.nrw_hidden, value: nd(d.nrw?.pct) ? '–' : fmtNum(d.nrw.pct, 1), unit: '%', cls: nd(d.nrw?.pct) ? '' : d.nrw.pct > t ? 'band-warn' : 'band-ok', to: '/water-balance',
      chips: <><span className="st-chip st-info">target {t} %</span>{est && <span className="st-chip st-warn" title="Some meters did not report a full day; missing reads are estimated (F-05)">includes estimates</span>}{mp != null && <span className="st-chip st-info" title="Share of meters that reported a full day">completeness {fmtNum(mp, 1)} %</span>}</> },
    { key: 'meters', label: 'Meters reporting', value: mp == null ? '–' : fmtNum(mp, 1), unit: '%', cls: mp != null && mp < 95 ? 'band-warn' : '', sub: `${fmtNum(m.reporting)} of ${fmtNum(m.total)}`, to: '/meters/web-m3-07' },
    { key: 'alarms', label: 'Active alarms', value: <>{a.p1} · {a.p2} · {a.p3}</>, cls: (a.p1 ? 'band-bad' : '') + ' kt-sm', sub: 'P1 · P2 · P3 not yet acknowledged', to: '/alarms' },
    { key: 'cmp', label: 'Open complaints', value: d.complaints.open, sub: `${d.complaints.over} past SLA`, cls: d.complaints.over ? 'band-warn' : '', to: '/complaints' },
    ...(d.expansion && d.kwh_m3 != null ? [{ key: 'energy', label: 'Energy · pumps', value: fmtNum(d.kwh_m3, 2), unit: 'kWh/m³', sub: 'specific energy, yesterday', to: '/energy', exp: true }] : []),
  ]
}
function execTiles(ctx: Ctx): Tile[] {
  const d = ctx.data; const k = d.kpi; const rows: any[] = d.rows; const live = rows.filter(r => r.meters_live)
  const rep = live.length ? live.reduce((s, r) => s + (r.complete_pct || 0) * r.mld, 0) / live.reduce((s, r) => s + r.mld, 0) : null
  const p = (f: string) => rows.reduce((s, r) => s + (r[f] || 0), 0)
  return [
    { key: 'siv', label: 'System input volume', value: fmtNum(k.mld, 1), unit: 'ML/d', sub: `${live.length} live ${ctx.L('ulb', live.length !== 1)}` },
    { key: 'cons', label: 'Metered consumption', value: fmtNum(rows.reduce((s, r) => s + r.consumption, 0), 1), unit: 'ML/d', sub: 'smart meters, daily batch' },
    { key: 'nrw', label: 'NRW (7 days)', hidden: !!d.nrw_hidden, value: nd(k.nrw) ? '–' : fmtNum(k.nrw, 1), unit: '%', cls: nd(k.nrw) ? '' : k.nrw > 20 ? 'band-warn' : 'band-ok',
      chips: <><span className="st-chip st-info">target 20 %</span>{rows.some(r => r.indicative) && <span className="st-chip st-warn" title="At least one ULB is below the completeness threshold">includes estimates</span>}{rep != null && <span className="st-chip st-info">completeness {fmtNum(rep, 1)} %</span>}</> },
    { key: 'meters', label: 'Meters reporting', value: rep == null ? '–' : fmtNum(rep, 1), unit: '%', sub: `${live.length} of ${rows.length} ${ctx.L('ulb', true)} live` },
    { key: 'alarms', label: 'Active alarms', value: <>{p('p1')} · {p('p2')} · {p('p3')}</>, cls: (p('p1') ? 'band-bad' : '') + ' kt-sm', sub: 'P1 · P2 · P3 not yet acknowledged', to: '/alarms' },
    { key: 'cmp', label: 'Open complaints', value: k.open, sub: `${k.over_sla} past SLA`, to: '/complaints' },
    { key: 'energy', label: 'Energy · pumps', value: fmtNum(rows.reduce((s, r) => s + r.kwh_m3 * r.mld, 0) / (k.mld || 1), 2), unit: 'kWh/m³', sub: `${fmtNum(k.mwh, 1)} MWh yesterday`, to: '/energy', exp: true },
  ]
}

const V = ({ v, u, cls }: { v: React.ReactNode; u?: string; cls?: string }) => <div className={'dc-v ' + (cls || '')}>{v}{u && <small style={{ fontSize: 12, marginLeft: 4 }}>{u}</small>}</div>
// Feedback 15-12-2026 (D-115): the data time is not printed on every card. It shows when the card is hovered or focused
// (and to screen readers); the page header says how fresh the data is. Only tags that change how to read the number stay,
// each with its meaning on hover: Estimated, Batch. "SCADA" (the default source) and "Forecast" (the title says it) are gone.
const Foot = ({ ctx, at, tags }: { ctx: Ctx; at?: string; tags?: React.ReactNode }) => ctx.showDate && (at || tags) ? <div className="dc-f">{tags}{at && <span className="dc-at">Data up to {fmtDateTime(at)}</span>}</div> : null
const Batch = () => <span className="bdg b-grey" title="Smart-meter data arrives in batches about every 12 hours. It is never live." tabIndex={0}>Batch</span>
const Est = () => <span className="bdg b-purple" title="Includes estimated values: missing meter reads are filled from each meter's 90-day average (F-05) until real reads arrive." tabIndex={0}>Estimated</span>
type Tone = 'bad' | 'warn' | 'ok' | 'info'
export const Chip = ({ tone, children, title }: { tone: Tone; children: React.ReactNode; title?: string }) => <span className={'st-chip st-' + tone} title={title}>{children}</span>
const nd = (x: any) => x === null || x === undefined
const NoData = () => <div className="txt s" role="note">No data received yet.</div>
const warn = (c: Card, v: number | null) => v != null && c.cfg?.warn != null && v >= c.cfg.warn ? 'band-warn' : ''
/** Card link with a verb that says where it goes (feedback 15-12-2026: "Open" was unclear). */
const go = (ctx: Ctx, to: string, label = 'View details') => <button className="lnk dc-go" onClick={() => ctx.nav(to)}>{label} ›</button>

function LiveTag({ tag }: { tag: string }) {
  const [r, setR] = useState<any>(null); const [e, setE] = useState<any>(null)
  useEffect(() => { let on = true; const f = () => api<any>('/admin/wms/dashboard/query', { body: { source: 'scada', measure: 'latest', period: 'today', tag } }).then(x => on && setR(x)).catch(x => on && setE(x)); f(); const t = setInterval(f, 15000); return () => { on = false; clearInterval(t) } }, [tag])
  if (e) return <div className="txt s">{e.message}</div>; if (!r) return <div className="txt s">Loading…</div>
  return <><V v={fmtNum(r.value, 1)} u={r.unit} cls={r.stale ? 'stale' : ''} /><div className="txt s">{r.label}</div><div className="dc-f">{r.stale && <span className="bdg b-grey" title="No new value within 3 push intervals; the last value is shown greyed.">Stale</span>}<span className="dc-at">Received {fmtDateTime(r.data_to)}</span></div></>
}
function Recent() {
  const [r, setR] = useState<any>(null)
  useEffect(() => { api<any>('/admin/audit?limit=5').then(setR).catch(() => setR({ data: [] })) }, [])
  if (!r) return <div className="txt s">Loading…</div>; if (!r.data.length) return <NoData />
  return <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 12.5 }}>{r.data.map((a: any) => <li key={a.id} style={{ padding: '3px 0', borderBottom: '1px solid var(--border-base)' }}>{a.action} · <span className="txt s">{a.actor} · {fmtDateTime(a.at)}</span></li>)}</ul>
}

// BA prompt v1.2 §5/§10.4: Digital Twin and forecast cards (data from the precomputed run; never "live" for model values).
function ForecastCard({ ctx }: { ctx: Ctx }) {
  const ulb = (ctx as any).ulb || 'ulb_jhs'; const t = tomorrow(ULB_DEMAND[ulb] ? ulb : 'ulb_jhs')
  return <div data-feature="card-forecast">{t.ready ? <><V v={`${t.ml} ML ± ${t.band} %`} /><div className="txt s">Tomorrow · {t.method} · MAPE {t.mape} %</div><div className="dc-f"><span className="dc-at">Forecast run 02:00 IST</span></div></>
    : <div className="txt s" role="note">Forecast not yet available: insufficient history ({t.days} of {READY_DAYS} days).</div>}{go(ctx, '/water-balance/web-m5-14', 'View forecast')}</div>
}
function ModelLiveCard({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, []); useV12()
  if (!d) return <div className="txt s">Loading…</div>; const hs = health(d.twin); const ag = agreementPct(hs); const drift = hs.filter(h => h.driftH >= 2)
  return <div data-feature="card-model-live"><V v={ag == null ? '—' : ag + ' %'} /><div className="txt s">Model agreement · {hs.filter(h => h.ok).length} of {hs.filter(h => h.ok != null).length} sensors{drift.length ? ` · drift at ${drift.map(h => h.s.tag).join(', ')}` : ''}</div><div className="dc-f"><span className="bdg b-grey">Model {v12().run}</span></div>{go(ctx, '/twin/model-health', 'View model health')}</div>
}
function NetworkStateCard({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, [])
  if (!d) return <div className="txt s">Loading…</div>; const s = SENSORS[3]; const L = liveAt(d.twin, s, now()).v, M = modelAt(d.twin, s, now())
  return <div data-feature="card-network-state"><V v={L == null ? '—' : L} u="m" /><div className="txt s">DMA-03 critical point (PIT 339) · Model {M ?? '—'} m</div><div className="dc-f"><span className="bdg b-grey">Live vs Model</span></div>{go(ctx, '/twin/network', 'View network state')}</div>
}

/** Feedback 15-12-2026 (D-116): each card says for which roles it is actionable (someone can act on it today) and why.
 *  Role defaults below use only actionable cards; the full review is in docs/v17/DASHBOARD_ROLES.md. */
export const ACTIONABLE: Record<string, { roles: string[]; why: string }> = {
  kpi_alarms: { roles: ['CR', 'UA', 'PA', 'SA', 'FE'], why: 'Unacknowledged alarms need acknowledging or a work order' },
  alarm_list: { roles: ['CR', 'UA'], why: 'Each row opens the alarm to acknowledge it' },
  kpi_tanks_low: { roles: ['CR', 'UA', 'FE'], why: 'A tank below its low band needs inflow checked or refilling planned' },
  tbl_tanks: { roles: ['CR', 'UA', 'DE'], why: 'Tanks below their bands are red and listed first' },
  kpi_complaints: { roles: ['UA', 'FE', 'MG'], why: 'Complaints over SLA need escalation or assignment' },
  kpi_nrw: { roles: ['UA', 'DE', 'MG', 'PA'], why: 'NRW above target starts a DMA investigation' },
  chart_sub_balance: { roles: ['UA', 'DE'], why: 'Sub-DMAs above target are where leak detection goes next' },
  chart_rank_nrw: { roles: ['DE', 'MG'], why: 'Ranks DMAs for leak detection' },
  kpi_dma: { roles: ['DE', 'UA'], why: 'Incomplete DMAs need meter or inlet data chased' },
  kpi_uptime: { roles: ['SA', 'PA', 'CR', 'DE'], why: 'Low data uptime means sites are offline or tags misconfigured' },
  kpi_approvals: { roles: ['SA', 'PA', 'UA'], why: 'Changes waiting for a second person' },
  my_work: { roles: ['FE'], why: 'Work orders assigned to me, overdue first' },
  kpi_my_complaints: { roles: ['FE'], why: 'Complaints assigned to me' },
  twin_model_live: { roles: ['DE'], why: 'Low agreement means the model needs recalibration' },
  kpi_meter: { roles: ['UA', 'DE'], why: 'Meters not reporting need the vendor or a field visit' },
  wq: { roles: ['UA', 'CR'], why: 'An out-of-limit value needs dosing checked' },
  recent: { roles: ['SA', 'PA'], why: 'Who changed what, for follow-up' },
  kpi_row: { roles: ['SA', 'PA', 'UA', 'DE', 'MG'], why: 'Each headline figure opens the page where it is acted on (PRD 16.3.1)' },
  nrw_map: { roles: ['UA', 'DE', 'MG'], why: 'Shows where losses are highest; a DMA opens its water balance' },
  tbl_rank: { roles: ['UA', 'DE', 'MG'], why: 'Worst NRW first: where leak detection and meter checks go next' },
  chart_nrw_trend: { roles: ['MG', 'UA'], why: 'Shows whether NRW is moving towards the target this month' },
  top_alarms: { roles: ['UA', 'SA', 'PA', 'MG'], why: 'The most urgent open alarms, each opens the alarm' },
  kpi_hours: { roles: ['MG', 'UA'], why: 'Hours of supply below the service level need follow-up with the ULB' },
  twin_forecast: { roles: ['UA', 'CR'], why: 'Tomorrow\'s demand sets pumping hours and tanker plans' },
  chart_hours: { roles: ['MG'], why: 'Shows which ULBs or DMAs miss the hours-of-supply target' },
}
export const isActionable = (type: string, role: string) => !!ACTIONABLE[type]?.roles.includes(role)

/** Shared cards (any dashboard). */
const COMMON: CardDef[] = [
  { type: 'twin_forecast', group: 'Digital Twin', title: 'Demand forecast (tomorrow)', size: 'S', help: 'TP-12 forecast tile; shows readiness when history is short', render: (c, ctx) => <ForecastCard ctx={ctx} /> },
  { type: 'twin_model_live', group: 'Digital Twin', title: 'Model vs live', size: 'S', help: 'Agreement of the approved model with live sensors', render: (c, ctx) => <ModelLiveCard ctx={ctx} /> },
  { type: 'twin_network', group: 'Digital Twin', title: 'Network state', size: 'S', help: 'Critical-point pressure, live beside model', render: (c, ctx) => <NetworkStateCard ctx={ctx} /> },
  { type: 'scada_value', group: 'SCADA', title: 'SCADA live value', size: 'S', help: 'One tag, refreshed every 15 s', render: c => <LiveTag tag={c.cfg?.tag || 'PIT 301'} /> },
  { type: 'recent', group: 'Other', title: 'Recent activity', size: 'M', help: 'Latest audit entries in your project', render: () => <Recent /> },
  { type: 'note', group: 'Other', title: 'Text or link note', size: 'S', help: 'Free text set in card settings', render: (c, ctx) => <><p style={{ fontSize: 13 }}>{c.cfg?.text || 'Shift handover: check OHT-03 level before 06:00 supply.'}</p>{go(ctx, '/inbox', 'View inbox')}</> },
]

/** ULB dashboard (WEB-M8-01) and operator home cards — data from GET /admin/wms/dashboard/ulb. */
export const ULB_CARDS: CardDef[] = [
  { type: 'kpi_row', group: 'Wireframe layout', title: 'Headline figures', size: 'F', bare: true, help: 'PRD 16.3.1: input, consumption, NRW, meters, alarms, complaints', render: (c, ctx) => <KpiTiles tiles={ulbTiles(ctx)} ctx={ctx} /> },
  { type: 'nrw_map', group: 'Wireframe layout', title: 'NRW by DMA (map)', size: 'L', tall: true, nrw: true, help: 'DMA boundaries from the GIS delivery, filled by NRW band', render: (c, ctx) => <DmaNrwMap ctx={ctx} /> },
  { type: 'tbl_rank', group: 'Wireframe layout', title: 'DMA ranking (worst NRW first)', size: 'L', render: (c, ctx) => <><RankTable rows={ctx.data.dma_rank || []} ctx={ctx} level="dma" />{go(ctx, '/water-balance', 'View NRW overview')}</> },
  { type: 'chart_nrw_trend', group: 'Wireframe layout', title: 'NRW % this month', size: 'S', nrw: true, render: (c, ctx) => <NrwTrend ctx={ctx} /> },
  { type: 'top_alarms', group: 'Wireframe layout', title: 'Top alarms', size: 'S', render: (c, ctx) => <><TopAlarms ctx={ctx} />{go(ctx, '/alarms', 'View all alarms')}</> },
  { type: 'kpi_siv', group: 'KPI tiles', title: 'Supply (SIV) today', size: 'S', render: (c, ctx) => { const d = ctx.data; return nd(d.supply.mld) ? <NoData /> : <><V v={fmtNum(d.supply.mld, 1)} u="MLD" cls={warn(c, d.supply.mld)} /><div className="txt s">vs {fmtNum(d.supply.planned, 1)} planned</div><Foot ctx={ctx} at={d.data_to} /></> } },
  { type: 'kpi_consumption', group: 'KPI tiles', title: 'Consumption (billed)', size: 'S', render: (c, ctx) => { const d = ctx.data; return nd(d.consumption_kl) ? <NoData /> : <><V v={fmtNum(d.consumption_kl)} u="kL/day" /><Foot ctx={ctx} at={d.meter.data_to} tags={<Batch />} /></> } },
  { type: 'kpi_nrw', group: 'KPI tiles', title: 'NRW (7 days)', size: 'S', nrw: true, render: (c, ctx) => { const d = ctx.data; return !d.nrw || nd(d.nrw.pct) ? <NoData /> : <><V v={fmtNum(d.nrw.pct, 1)} u="%" cls={d.nrw.pct > d.nrw.target ? 'band-warn' : 'band-ok'} /><div className="txt s">target {d.nrw.target} %{d.nrw.pct > d.nrw.target ? ' · above target ▲' : ''}</div><Foot ctx={ctx} at={d.data_to} tags={d.dmas.stale ? <Est /> : undefined} /></> } },
  { type: 'kpi_meter', group: 'KPI tiles', title: 'Meter completeness', size: 'S', render: (c, ctx) => { const m = ctx.data.meter; const p = m.reporting / m.total * 100; return <><V v={fmtNum(p, 1)} u="%" cls={p < 95 ? 'band-warn' : ''} /><div className="txt s">{fmtNum(m.reporting)} of {fmtNum(m.total)} meters</div><Foot ctx={ctx} at={m.data_to} tags={<Batch />} /></> } },
  { type: 'kpi_alarms', group: 'KPI tiles', title: 'Alarms to acknowledge', size: 'S', render: (c, ctx) => { const a = ctx.data.alarms_unack || { ...ctx.data.alarms_by_pri, acked: 0 }; const n = a.p1 + a.p2 + a.p3
    return <><V v={n} cls={a.p1 ? 'band-bad' : n ? 'band-warn' : 'band-ok'} /><div className="txt s">{n ? <>{a.p1} P1 · {a.p2} P2 · {a.p3} P3</> : 'None waiting'}{a.acked ? ` · ${a.acked} acknowledged` : ''}</div><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/alarms', 'View alarms')} /></> } },
  { type: 'kpi_approvals', group: 'KPI tiles', title: 'Approvals waiting for you', size: 'S', render: (c, ctx) => { const n = ctx.data.approvals_waiting; return n == null ? <div className="txt s">Your role does not approve changes.</div> : <><V v={n} cls={n ? 'band-warn' : 'band-ok'} /><div className="txt s">{n ? 'changes made by someone else' : 'Nothing waiting'}</div><Foot ctx={ctx} tags={n ? go(ctx, '/inbox', 'Review') : undefined} /></> } },
  { type: 'my_work', group: 'My work', title: 'My work orders', size: 'L', render: (c, ctx) => { const m = ctx.data.mine; if (!m) return <NoData />; if (!m.wo) return <div className="txt s">No open work orders assigned to you.</div>
    return <><div className="txt s" style={{ marginBottom: 6 }}>{m.wo} open{m.wo_overdue ? <> · <span className="band-bad">{m.wo_overdue} overdue</span></> : ''}</div><table className="t sm"><thead><tr><th>Work order</th><th>Due</th><th>Status</th></tr></thead><tbody>{m.wo_next.map((w: any) => { const late = Date.parse(w.due) < now()
      return <tr key={w.id} className="cl" tabIndex={0} onClick={() => ctx.nav(`/work-orders/web-m7-11?id=${w.id}`)} onKeyDown={e => e.key === 'Enter' && ctx.nav(`/work-orders/web-m7-11?id=${w.id}`)}><td>{w.id} · {w.title}</td><td>{late ? <Chip tone="bad">Overdue</Chip> : fmtDateTime(w.due)}</td><td><Chip tone={w.status === 'in_progress' ? 'warn' : 'info'}>{w.status === 'in_progress' ? 'In progress' : w.status === 'assigned' ? 'Assigned' : w.status.replace('_', ' ')}</Chip></td></tr> })}</tbody></table><Foot ctx={ctx} tags={go(ctx, '/work-orders', 'All my work orders')} /></> } },
  { type: 'kpi_my_complaints', group: 'My work', title: 'Complaints assigned to me', size: 'S', render: (c, ctx) => { const m = ctx.data.mine; return !m ? <NoData /> : <><V v={m.cmp} cls={m.cmp_over ? 'band-bad' : ''} /><div className="txt s">{m.cmp_over ? `${m.cmp_over} over SLA` : m.cmp ? 'all within SLA' : 'None assigned'}</div><Foot ctx={ctx} tags={m.cmp ? go(ctx, '/complaints', 'View complaints') : undefined} /></> } },
  { type: 'kpi_complaints', group: 'KPI tiles', title: 'Open complaints and SLA', size: 'S', render: (c, ctx) => { const x = ctx.data.complaints; return <><V v={x.open} /><div className="txt s">{x.over} over SLA{x.over ? ' ▲' : ''}</div><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/complaints', 'View complaints')} /></> } },
  { type: 'kpi_hours', group: 'KPI tiles', title: 'Supply hours', size: 'S', render: (c, ctx) => { const d = ctx.data; return nd(d.supply.hours) ? <NoData /> : <><V v={fmtNum(d.supply.hours, 1)} u="h/day" /><div className="txt s">target 24</div><Foot ctx={ctx} at={d.data_to} /></> } },
  { type: 'kpi_uptime', group: 'KPI tiles', title: 'Data uptime (TP-49)', size: 'S', render: (c, ctx) => nd(ctx.data.uptime) ? <NoData /> : <><V v={ctx.data.uptime} u="%" cls={ctx.data.uptime < 90 ? 'band-warn' : ''} /><div className="txt s">tags reporting in the last hour</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'kpi_tanks_low', group: 'KPI tiles', title: 'Tanks below L band', size: 'S', render: (c, ctx) => <><V v={ctx.data.tanks_low} cls={ctx.data.tanks_low ? 'band-warn' : ''} /><div className="txt s">{ctx.data.tanks_low ? `of ${ctx.data.tanks_total ?? ctx.data.tanks.length} tanks · refill or check inflow` : `all ${ctx.data.tanks_total ?? ctx.data.tanks.length} ${(ctx.data.tanks_total ?? ctx.data.tanks.length) === 1 ? 'tank is' : 'tanks are'} above L`}</div><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/scada/web-m5-08', 'View tanks')} /></> },
  { type: 'kpi_dte', group: 'KPI tiles', title: 'Days to empty (lowest tank)', size: 'S', render: (c, ctx) => { const t = [...ctx.data.tanks].sort((a: any, b: any) => a.level - b.level)[0]; return !t ? <NoData /> : <><V v={fmtNum(t.level * 0.012, 1)} u="days" cls={t.level < 20 ? 'band-warn' : ''} /><div className="txt s">{t.name} at {t.level} %</div><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> } },
  { type: 'kpi_energy', group: 'KPI tiles', title: 'Energy kWh/m³', size: 'S', exp: true, render: (c, ctx) => nd(ctx.data.kwh_m3) ? <NoData /> : <><V v={fmtNum(ctx.data.kwh_m3, 2)} u="kWh/m³" /><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/energy', 'View energy')} /></> },
  { type: 'kpi_dma', group: 'KPI tiles', title: 'DMAs reporting', size: 'S', level: 'dma', render: (c, ctx) => { const x = ctx.data.dmas; return <><V v={`${x.reporting} / ${x.total}`} /><div className="txt s">{x.stale ? `${x.stale} incomplete` : 'all complete'}</div><Foot ctx={ctx} at={ctx.data.data_to} /></> } },
  { type: 'chart_inflow', group: 'Charts', title: 'Inflow by DMA today (trend)', size: 'L', level: 'dma', render: (c, ctx) => ctx.data.inflow.series.length ? <><LineChart title="m³/h" labels={ctx.data.inflow.hours} series={ctx.data.inflow.series} unit="m³/h" height={160} /><Foot ctx={ctx} at={ctx.data.data_to} /></> : <NoData /> },
  { type: 'chart_hours', group: 'Charts', title: 'Supply hours, last 7 days (trend)', size: 'M', render: (c, ctx) => <><Sparkline values={ctx.data.hours7} label="Supply hours per day" /><div className="txt s">Latest {ctx.data.hours7[6]} h/day</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'chart_rank_cmp', group: 'Charts', title: 'Complaints by category (bar ranking)', size: 'L', render: (c, ctx) => <><BarList title="Last 7 days" unit="" rows={ctx.data.complaints.by_category.map((x: any) => ({ key: x.label, label: x.label, value: x.value }))} onClick={() => ctx.nav('/complaints')} /><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'chart_sub_balance', group: 'Charts', title: 'NRW by Sub-DMA', size: 'L', nrw: true, level: 'sub', render: (c, ctx) => { const b = ctx.data.sub_balance; if (!b || !b.rows.length) return <NoData />
    return <><div className="txt s" style={{ marginBottom: 6 }}>{b.dma_code} · 7 days</div><table className="t" style={{ tableLayout: 'fixed', width: '100%' }}><thead><tr><th style={{ width: '40%' }}>Sub-DMA</th><th>NRW %</th></tr></thead><tbody>{b.rows.map((r: any) => <tr key={r.id} style={b.sub === r.id ? { fontWeight: 600 } : undefined}><td>{r.name}</td><td style={{ whiteSpace: 'normal' }}>{r.measurable && r.nrw_pct != null ? <Chip tone={r.nrw_pct > 30 ? 'bad' : r.nrw_pct > 20 ? 'warn' : 'ok'} title="Target 20 %">{fmtNum(r.nrw_pct, 1)} %</Chip> : <span className="txt s" title={r.reason || ''}>not measurable{r.reason ? ' · ' + r.reason : ''}</span>}</td></tr>)}</tbody></table>
      <Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/water-balance/web-m5-03?dma=' + b.dma_id, 'View DMA balance')} /></> } },
  { type: 'chart_rank_nrw', group: 'Charts', title: 'NRW by DMA (bar ranking)', size: 'L', nrw: true, level: 'dma', render: (c, ctx) => !ctx.data.nrw_by_dma?.length ? <NoData /> : <><BarList title="NRW %" target={20} rows={ctx.data.nrw_by_dma.map((r: any) => ({ ...r, over: r.value > 20 }))} onClick={() => ctx.nav('/water-balance')} /><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> },
  { type: 'chart_balance', group: 'Charts', title: 'Water balance (7 days)', size: 'M', nrw: true, render: (c, ctx) => { const b = ctx.data.balance; if (!b) return <NoData />; const billed = b.siv - b.nrw
    return <><BarList title="m³ (7 days)" unit="" rows={[{ key: 'siv', label: 'System input', value: b.siv }, { key: 'billed', label: 'Billed (authorised)', value: billed }, { key: 'nrw', label: 'Non-revenue water', value: b.nrw, over: true }]} max={b.siv} /><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> } },
  // Feedback 15-12-2026 (D-113): every tank coloured by its own bands, worst first; the bar shows the low band mark.
  { type: 'tbl_tanks', group: 'Tables', title: 'Tank levels', size: 'L', render: (c, ctx) => { const ts = ctx.data.tanks as any[]; if (!ts.length) return <NoData />; const bad = ts.filter(t => t.status === 'critical' || t.status === 'low').length
    const chip = (t: any) => t.status === 'critical' ? <Chip tone="bad" title={`Below the low-low band (${t.LL} %)`}>Below LL</Chip> : t.status === 'low' ? <Chip tone="bad" title={`Below the low band (${t.L} %)`}>Below L</Chip> : t.status === 'high' ? <Chip tone="warn" title="Above 90 %: check for overflow">High</Chip> : <Chip tone="ok">Normal</Chip>
    return <><div className="txt s" style={{ marginBottom: 6 }}>{bad ? <span className="band-bad">{bad} of {ts.length} below the required level</span> : `All ${ts.length} tanks within their bands`}</div>
      <table className="t sm tank-t"><thead><tr><th>Tank</th><th style={{ width: '38%' }}>Level</th><th>Status</th></tr></thead><tbody>{ts.map(t => <tr key={t.id} className={t.status === 'critical' || t.status === 'low' ? 'row-bad' : ''}><td>{t.name}</td>
        <td><span className="lvl" role="img" aria-label={`${t.level} %, low band ${t.L} %`}><i className={'lvl-f st-' + (t.status === 'ok' ? 'ok' : t.status === 'high' ? 'warn' : 'bad')} style={{ width: Math.min(100, t.level) + '%' }} /><i className="lvl-l" style={{ left: t.L + '%' }} /></span> <b className="tnum">{fmtNum(t.level, 0)} %</b></td><td>{chip(t)}{t.hours_to_empty != null && t.status !== 'ok' ? <span className="txt s"> · {fmtNum(t.hours_to_empty, 1)} h to empty</span> : null}</td></tr>)}</tbody></table>
      <Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/scada/web-m5-08', 'View tanks')} /></> } },
  { type: 'alarm_list', group: 'Alarms', title: 'Alarm list', size: 'L', render: (c, ctx) => !ctx.data.alarms.latest.length ? <div className="txt s">No open alarms.</div> : <><table className="t sm"><thead><tr><th>Alarm</th><th>Pri</th><th>State</th></tr></thead><tbody>{ctx.data.alarms.latest.map((a: any) => <tr key={a.id} className="cl" tabIndex={0} onClick={() => ctx.nav(`/alarms/web-m6-02?id=${a.id}`)} onKeyDown={e => e.key === 'Enter' && ctx.nav(`/alarms/web-m6-02?id=${a.id}`)}><td>{a.rule}</td><td><Chip tone={a.priority === 'P1' ? 'bad' : a.priority === 'P2' ? 'warn' : 'info'}>{a.priority}</Chip></td><td>{a.state === 'Ack' ? 'Acknowledged' : <b>Open</b>}</td></tr>)}</tbody></table><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/alarms', 'View all alarms')} /></> },
  { type: 'map', group: 'Map', title: 'Map', size: 'M', help: 'Network map preview', render: (c, ctx) => <><svg viewBox="0 0 200 90" width="100%" height="90" role="img" aria-label="Network map preview"><rect width="200" height="90" rx="8" fill="var(--bg-component)" /><path d="M10 70 C40 20 80 80 120 30 S180 40 190 20" stroke="var(--fg-interactive)" strokeWidth="2" fill="none" /><circle cx="120" cy="30" r="4" fill="var(--tag-red-icon)" /><circle cx="60" cy="52" r="4" fill="var(--tag-green-icon)" /></svg><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/gis', 'View map')} /></> },
  { type: 'wq', group: 'Tables', title: 'Water quality (WTP outlet)', size: 'M', render: (c, ctx) => <><dl className="kv"><dt>Residual chlorine</dt><dd>{ctx.data.wq.cl} mg/L {ctx.data.wq.cl >= 0.2 && ctx.data.wq.cl <= 1 ? <Chip tone="ok">Within 0.2–1.0</Chip> : <Chip tone="bad">Outside 0.2–1.0</Chip>}</dd><dt>Turbidity</dt><dd>{ctx.data.wq.ntu} NTU {ctx.data.wq.ntu > 5 ? <Chip tone="bad">Above 5 (P1)</Chip> : ctx.data.wq.ntu > 1 ? <Chip tone="warn">Above 1 (P2)</Chip> : <Chip tone="ok">Within 1</Chip>}</dd><dt>pH</dt><dd>{ctx.data.wq.ph} {ctx.data.wq.ph >= 6.5 && ctx.data.wq.ph <= 8.5 ? <Chip tone="ok">Within 6.5–8.5</Chip> : <Chip tone="bad">Outside 6.5–8.5</Chip>}</dd></dl><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/dashboard/web-m8-06', 'View water quality')} /></> },
  ...COMMON,
]
export function ulbDefaults(role: string, has: (k: 'dma' | 'sub') => boolean): Card[] {
  const c = (type: string, size: Card['size'] = 'S'): Card => ({ id: type, type, size })
  // Feedback 15-12-2026 (D-116): each role starts with only the cards it can act on (docs/v17/DASHBOARD_ROLES.md).
  // Context cards (supply, inflow, forecast, complaint categories) stay in the catalogue and can be added in Edit dashboard.
  const sub = has('dma') && has('sub') ? [c('chart_sub_balance', 'L')] : []
  // PRD 16.3.1 wireframe (D-119): management, ULB Admin, design and admin roles start from the wireframe layout
  // (headline figures, NRW map and ranking, NRW trend, top alarms), then the cards they act on. Control Room and Field
  // Engineer keep their operational layouts (W-28 alarm console and W-31 work orders are their main screens).
  const wire = [c('kpi_row', 'F'), ...(has('dma') ? [c('nrw_map', 'L'), c('tbl_rank', 'L')] : []), c('chart_nrw_trend'), c('top_alarms')]
  switch (role) {
    case 'CR': return [c('kpi_alarms'), c('kpi_tanks_low'), c('kpi_uptime'), c('twin_forecast'), c('wq'), c('alarm_list', 'L'), c('tbl_tanks', 'L')]
    case 'FE': return [c('kpi_my_complaints'), c('kpi_alarms'), c('kpi_tanks_low'), c('my_work', 'L')]
    case 'UA': return [...wire, c('kpi_approvals'), c('kpi_tanks_low'), c('kpi_dma'), c('twin_forecast'), c('tbl_tanks', 'L'), ...sub]
    case 'DE': return [...wire, c('twin_model_live'), c('kpi_uptime'), c('kpi_dma'), c('kpi_tanks_low'), ...sub]
    case 'MG': return [...wire, c('kpi_hours'), c('kpi_uptime'), c('chart_hours', 'L')]
    case 'SA': case 'PA': return [...wire, c('kpi_approvals'), c('kpi_uptime'), c('recent', 'L')]
    case 'VW': return [c('kpi_row', 'F'), ...(has('dma') ? [c('tbl_rank', 'L')] : []), c('top_alarms'), c('kpi_hours'), c('wq', 'L')]
    default: return [c('kpi_alarms'), c('kpi_complaints'), c('tbl_tanks', 'L')]
  }
}
/** Narrow, one-column card layout (formerly the operator app home). */
export function opDefaults(role: string): Card[] { const c = (type: string): Card => ({ id: type, type, size: 'F' }); return [c('kpi_alarms'), c('kpi_tanks_low'), c('scada_value'), c('note')] }

/** Executive dashboard (WEB-M8-09, EXP) — data from GET /admin/wms/dashboard/executive. */
export const EXEC_CARDS: CardDef[] = [
  { type: 'x_row', group: 'Wireframe layout', title: 'Headline figures', size: 'F', bare: true, render: (c, ctx) => <KpiTiles tiles={execTiles(ctx)} ctx={ctx} /> },
  { type: 'x_map', group: 'Wireframe layout', title: 'NRW by ULB (schematic map)', size: 'L', tall: true, nrw: true, render: (c, ctx) => <UlbNrwMap ctx={ctx} /> },
  { type: 'x_rank', group: 'Wireframe layout', title: 'ULB ranking (worst NRW first)', size: 'L', render: (c, ctx) => <RankTable rows={[...ctx.data.rows].sort((a: any, b: any) => (b.nrw ?? -1) - (a.nrw ?? -1))} ctx={ctx} level="ulb" /> },
  { type: 'x_trend', group: 'Wireframe layout', title: 'NRW % this month (project)', size: 'S', nrw: true, render: (c, ctx) => <NrwTrend ctx={ctx} /> },
  { type: 'x_top_alarms', group: 'Wireframe layout', title: 'Top alarms', size: 'S', render: (c, ctx) => <><TopAlarms ctx={ctx} />{go(ctx, '/alarms', 'View all alarms')}</> },
  { type: 'x_supply', group: 'KPI tiles', title: 'Water supplied (today)', size: 'S', render: (c, ctx) => <><V v={fmtNum(ctx.data.kpi.mld, 1)} u="MLD" /><div className="txt s">{ctx.data.rows.length} {ctx.L('ulb', true)}</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_hours', group: 'KPI tiles', title: 'Avg supply hours', size: 'S', render: (c, ctx) => <><V v={ctx.data.kpi.hours} u="h" /><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_nrw', group: 'KPI tiles', title: 'NRW (7 d)', size: 'S', nrw: true, render: (c, ctx) => nd(ctx.data.kpi.nrw) ? <NoData /> : <><V v={ctx.data.kpi.nrw} u="%" /><div className="txt s">supply-weighted</div><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> },
  { type: 'x_sla', group: 'KPI tiles', title: 'Complaints over SLA', size: 'S', render: (c, ctx) => <><V v={ctx.data.kpi.over_sla} /><div className="txt s">of {ctx.data.kpi.open} open</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_energy', group: 'KPI tiles', title: 'Energy today (all pilot ULBs)', size: 'S', exp: true, render: (c, ctx) => <><V v={ctx.data.kpi.mwh} u="MWh" /><div className="txt s" data-feature="energy-top-pump">Largest pump sets: {pumpLabel('HSPS-1')}, {pumpLabel('HSPS-2')} (110 kW each)</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_uptime', group: 'KPI tiles', title: 'Data uptime (TP-49)', size: 'S', render: (c, ctx) => <><V v={ctx.data.kpi.data_pct} u="%" /><div className="txt s">tags reporting</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_rank_nrw', group: 'Charts', title: 'NRW by ULB (bar ranking)', size: 'L', nrw: true, render: (c, ctx) => <><BarList title="NRW % vs target 20 %" target={20} rows={ctx.data.rows.map((r: any) => ({ key: r.ulb_id, label: r.name, value: r.nrw, over: r.nrw > 20 }))} onClick={() => ctx.nav('/water-balance')} /><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_hours7', group: 'Charts', title: 'Supply hours by ULB (7 days)', size: 'L', render: (c, ctx) => <><LineChart title="h/day" labels={['01', '02', '03', '04', '05', '06', '07']} series={ctx.data.hours7} unit="h" dec={1} height={160} /><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'x_table', group: 'Tables', title: 'ULB comparison (table)', size: 'F', render: (c, ctx) => <><table className="t sm"><thead><tr><th>{ctx.L('ulb')}</th><th>Supply MLD</th><th>Supply h</th>{ctx.role !== 'VW' && <th>NRW %</th>}<th>Open alarms</th><th>Complaints</th><th>kWh/m³</th><th>Data</th></tr></thead>
    <tbody>{ctx.data.rows.map((r: any) => <tr key={r.ulb_id}><td>{r.name}</td><td>{r.mld}</td><td>{r.hours}</td>{ctx.role !== 'VW' && <td>{r.nrw ?? '—'}</td>}<td>{r.alarms}</td><td>{r.complaints}</td><td>{r.kwh_m3}</td><td>{r.data_pct} %</td></tr>)}</tbody></table><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  ...COMMON,
]
export function execDefaults(role: string): Card[] { const c = (type: string, size: Card['size'] = 'S'): Card => ({ id: type, type, size }); return [c('x_row', 'F'), c('x_map', 'L'), c('x_rank', 'L'), c('x_trend'), c('x_top_alarms'), c('x_hours7', 'L'), c('x_uptime')].filter(x => role !== 'VW' || !['x_map', 'x_trend'].includes(x.type)) }
