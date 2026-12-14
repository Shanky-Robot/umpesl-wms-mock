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

const V = ({ v, u, cls }: { v: React.ReactNode; u?: string; cls?: string }) => <div className={'dc-v ' + (cls || '')}>{v}{u && <small style={{ fontSize: 12, marginLeft: 4 }}>{u}</small>}</div>
const Foot = ({ ctx, at, tags }: { ctx: Ctx; at?: string; tags?: React.ReactNode }) => ctx.showDate ? <div className="dc-f">{at && <span>Data up to {fmtDateTime(at)}</span>}{tags}</div> : null
const Batch = () => <span className="bdg b-grey">Batch · not live (~12 h)</span>
const Est = () => <span className="bdg b-purple">Estimated</span>
const nd = (x: any) => x === null || x === undefined
const NoData = () => <div className="txt s" role="note">No data received yet.</div>
const warn = (c: Card, v: number | null) => v != null && c.cfg?.warn != null && v >= c.cfg.warn ? 'band-warn' : ''
const go = (ctx: Ctx, to: string) => <button className="lnk" style={{ fontSize: 12 }} aria-label={'Open ' + to.replace(/^\//, '').split(/[/?]/)[0].replace(/-/g, ' ')} onClick={() => ctx.nav(to)}>Open</button>

function LiveTag({ tag }: { tag: string }) {
  const [r, setR] = useState<any>(null); const [e, setE] = useState<any>(null)
  useEffect(() => { let on = true; const f = () => api<any>('/admin/wms/dashboard/query', { body: { source: 'scada', measure: 'latest', period: 'today', tag } }).then(x => on && setR(x)).catch(x => on && setE(x)); f(); const t = setInterval(f, 15000); return () => { on = false; clearInterval(t) } }, [tag])
  if (e) return <div className="txt s">{e.message}</div>; if (!r) return <div className="txt s">Loading…</div>
  return <><V v={fmtNum(r.value, 1)} u={r.unit} cls={r.stale ? 'stale' : ''} /><div className="txt s">{r.label}</div><div className="dc-f"><span>Received {fmtDateTime(r.data_to)}</span>{r.stale ? <span className="bdg b-grey">Stale · greyed</span> : <span className="bdg b-green">Live (SCADA)</span>}</div></>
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
  return <div data-feature="card-forecast">{t.ready ? <><V v={`${t.ml} ML ± ${t.band} %`} /><div className="txt s">Tomorrow · {t.method} · MAPE {t.mape} %</div><div className="dc-f"><span className="bdg b-purple">Forecast</span><span>Run 02:00 IST</span></div></>
    : <div className="txt s" role="note">Forecast not yet available: insufficient history ({t.days} of {READY_DAYS} days).</div>}{go(ctx, '/water-balance/web-m5-14')}</div>
}
function ModelLiveCard({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, []); useV12()
  if (!d) return <div className="txt s">Loading…</div>; const hs = health(d.twin); const ag = agreementPct(hs); const drift = hs.filter(h => h.driftH >= 2)
  return <div data-feature="card-model-live"><V v={ag == null ? '—' : ag + ' %'} /><div className="txt s">Model agreement · {hs.filter(h => h.ok).length} of {hs.filter(h => h.ok != null).length} sensors{drift.length ? ` · drift at ${drift.map(h => h.s.tag).join(', ')}` : ''}</div><div className="dc-f"><span className="bdg b-grey">Model {v12().run}</span></div>{go(ctx, '/twin/model-health')}</div>
}
function NetworkStateCard({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<any>(null); useEffect(() => { loadTwin().then(setD) }, [])
  if (!d) return <div className="txt s">Loading…</div>; const s = SENSORS[3]; const L = liveAt(d.twin, s, now()).v, M = modelAt(d.twin, s, now())
  return <div data-feature="card-network-state"><V v={L == null ? '—' : L} u="m" /><div className="txt s">DMA-03 critical point (PIT 339) · Model {M ?? '—'} m</div><div className="dc-f"><span className="bdg b-grey">Live vs Model</span></div>{go(ctx, '/twin/network')}</div>
}

/** Shared cards (any dashboard). */
const COMMON: CardDef[] = [
  { type: 'twin_forecast', group: 'Digital Twin', title: 'Demand forecast (tomorrow)', size: 'S', help: 'TP-12 forecast tile; shows readiness when history is short', render: (c, ctx) => <ForecastCard ctx={ctx} /> },
  { type: 'twin_model_live', group: 'Digital Twin', title: 'Model vs live', size: 'S', help: 'Agreement of the approved model with live sensors', render: (c, ctx) => <ModelLiveCard ctx={ctx} /> },
  { type: 'twin_network', group: 'Digital Twin', title: 'Network state', size: 'S', help: 'Critical-point pressure, live beside model', render: (c, ctx) => <NetworkStateCard ctx={ctx} /> },
  { type: 'scada_value', group: 'SCADA', title: 'SCADA live value', size: 'S', help: 'One tag, refreshed every 15 s', render: c => <LiveTag tag={c.cfg?.tag || 'PIT 301'} /> },
  { type: 'recent', group: 'Other', title: 'Recent activity', size: 'M', help: 'Latest audit entries in your project', render: () => <Recent /> },
  { type: 'note', group: 'Other', title: 'Text or link note', size: 'S', help: 'Free text set in card settings', render: (c, ctx) => <><p style={{ fontSize: 13 }}>{c.cfg?.text || 'Shift handover: check OHT-03 level before 06:00 supply.'}</p>{go(ctx, '/inbox')}</> },
]

/** ULB dashboard (WEB-M8-01) and operator home cards — data from GET /admin/wms/dashboard/ulb. */
export const ULB_CARDS: CardDef[] = [
  { type: 'kpi_siv', group: 'KPI tiles', title: 'Supply (SIV) today', size: 'S', render: (c, ctx) => { const d = ctx.data; return nd(d.supply.mld) ? <NoData /> : <><V v={fmtNum(d.supply.mld, 1)} u="MLD" cls={warn(c, d.supply.mld)} /><div className="txt s">vs {fmtNum(d.supply.planned, 1)} planned</div><Foot ctx={ctx} at={d.data_to} tags={<span className="bdg b-green">SCADA</span>} /></> } },
  { type: 'kpi_consumption', group: 'KPI tiles', title: 'Consumption (billed)', size: 'S', render: (c, ctx) => { const d = ctx.data; return nd(d.consumption_kl) ? <NoData /> : <><V v={fmtNum(d.consumption_kl)} u="kL/day" /><Foot ctx={ctx} at={d.meter.data_to} tags={<Batch />} /></> } },
  { type: 'kpi_nrw', group: 'KPI tiles', title: 'NRW (7 days)', size: 'S', nrw: true, render: (c, ctx) => { const d = ctx.data; return !d.nrw || nd(d.nrw.pct) ? <NoData /> : <><V v={fmtNum(d.nrw.pct, 1)} u="%" cls={d.nrw.pct > d.nrw.target ? 'band-warn' : 'band-ok'} /><div className="txt s">target {d.nrw.target} %{d.nrw.pct > d.nrw.target ? ' · above target ▲' : ''}</div><Foot ctx={ctx} at={d.data_to} tags={d.dmas.stale ? <Est /> : undefined} /></> } },
  { type: 'kpi_meter', group: 'KPI tiles', title: 'Meter completeness', size: 'S', render: (c, ctx) => { const m = ctx.data.meter; const p = m.reporting / m.total * 100; return <><V v={fmtNum(p, 1)} u="%" cls={p < 95 ? 'band-warn' : ''} /><div className="txt s">{fmtNum(m.reporting)} of {fmtNum(m.total)} meters</div><Foot ctx={ctx} at={m.data_to} tags={<Batch />} /></> } },
  { type: 'kpi_alarms', group: 'KPI tiles', title: 'Open alarms P1 / P2 / P3', size: 'S', render: (c, ctx) => { const a = ctx.data.alarms_by_pri; return <><V v={<>{a.p1} <small>P1</small> · {a.p2} <small>P2</small> · {a.p3} <small>P3</small></>} cls={a.p1 ? 'band-bad' : ''} /><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/alarms')} /></> } },
  { type: 'kpi_complaints', group: 'KPI tiles', title: 'Open complaints and SLA', size: 'S', render: (c, ctx) => { const x = ctx.data.complaints; return <><V v={x.open} /><div className="txt s">{x.over} over SLA{x.over ? ' ▲' : ''}</div><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/complaints')} /></> } },
  { type: 'kpi_hours', group: 'KPI tiles', title: 'Supply hours', size: 'S', render: (c, ctx) => { const d = ctx.data; return nd(d.supply.hours) ? <NoData /> : <><V v={fmtNum(d.supply.hours, 1)} u="h/day" /><div className="txt s">target 24</div><Foot ctx={ctx} at={d.data_to} /></> } },
  { type: 'kpi_uptime', group: 'KPI tiles', title: 'Data uptime (TP-49)', size: 'S', render: (c, ctx) => nd(ctx.data.uptime) ? <NoData /> : <><V v={ctx.data.uptime} u="%" cls={ctx.data.uptime < 90 ? 'band-warn' : ''} /><div className="txt s">tags reporting in the last hour</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'kpi_tanks_low', group: 'KPI tiles', title: 'Tanks below L band', size: 'S', render: (c, ctx) => <><V v={ctx.data.tanks_low} cls={ctx.data.tanks_low ? 'band-warn' : ''} /><div className="txt s">of {ctx.data.tanks.length} tanks shown</div><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/scada/web-m5-08')} /></> },
  { type: 'kpi_dte', group: 'KPI tiles', title: 'Days to empty (lowest tank)', size: 'S', render: (c, ctx) => { const t = [...ctx.data.tanks].sort((a: any, b: any) => a.level - b.level)[0]; return !t ? <NoData /> : <><V v={fmtNum(t.level * 0.012, 1)} u="days" cls={t.level < 20 ? 'band-warn' : ''} /><div className="txt s">{t.name} at {t.level} %</div><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> } },
  { type: 'kpi_energy', group: 'KPI tiles', title: 'Energy kWh/m³', size: 'S', exp: true, render: (c, ctx) => nd(ctx.data.kwh_m3) ? <NoData /> : <><V v={fmtNum(ctx.data.kwh_m3, 2)} u="kWh/m³" /><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/energy')} /></> },
  { type: 'kpi_dma', group: 'KPI tiles', title: 'DMAs reporting', size: 'S', level: 'dma', render: (c, ctx) => { const x = ctx.data.dmas; return <><V v={`${x.reporting} / ${x.total}`} /><div className="txt s">{x.stale ? `${x.stale} incomplete` : 'all complete'}</div><Foot ctx={ctx} at={ctx.data.data_to} /></> } },
  { type: 'chart_inflow', group: 'Charts', title: 'Inflow by DMA today (trend)', size: 'L', level: 'dma', render: (c, ctx) => ctx.data.inflow.series.length ? <><LineChart title="m³/h" labels={ctx.data.inflow.hours} series={ctx.data.inflow.series} unit="m³/h" height={160} /><Foot ctx={ctx} at={ctx.data.data_to} /></> : <NoData /> },
  { type: 'chart_hours', group: 'Charts', title: 'Supply hours, last 7 days (trend)', size: 'M', render: (c, ctx) => <><Sparkline values={ctx.data.hours7} label="Supply hours per day" /><div className="txt s">Latest {ctx.data.hours7[6]} h/day</div><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'chart_rank_cmp', group: 'Charts', title: 'Complaints by category (bar ranking)', size: 'L', render: (c, ctx) => <><BarList title="Last 7 days" unit="" rows={ctx.data.complaints.by_category.map((x: any) => ({ key: x.label, label: x.label, value: x.value }))} onClick={() => ctx.nav('/complaints')} /><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'chart_sub_balance', group: 'Charts', title: 'NRW by Sub-DMA', size: 'L', nrw: true, level: 'sub', render: (c, ctx) => { const b = ctx.data.sub_balance; if (!b || !b.rows.length) return <NoData />
    return <><div className="txt s" style={{ marginBottom: 6 }}>{b.dma_code} · 7 days</div><table className="t" style={{ tableLayout: 'fixed', width: '100%' }}><thead><tr><th style={{ width: '40%' }}>Sub-DMA</th><th>NRW %</th></tr></thead><tbody>{b.rows.map((r: any) => <tr key={r.id} style={b.sub === r.id ? { fontWeight: 600 } : undefined}><td>{r.name}</td><td style={{ whiteSpace: 'normal' }}>{r.measurable && r.nrw_pct != null ? <span className={r.nrw_pct > 20 ? 'band-warn' : 'band-ok'}>{fmtNum(r.nrw_pct, 1)} %</span> : <span className="txt s" title={r.reason || ''}>not measurable{r.reason ? ' · ' + r.reason : ''}</span>}</td></tr>)}</tbody></table>
      <Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/water-balance/web-m5-03?dma=' + b.dma_id)} /></> } },
  { type: 'chart_rank_nrw', group: 'Charts', title: 'NRW by DMA (bar ranking)', size: 'L', nrw: true, level: 'dma', render: (c, ctx) => !ctx.data.nrw_by_dma?.length ? <NoData /> : <><BarList title="NRW %" target={20} rows={ctx.data.nrw_by_dma.map((r: any) => ({ ...r, over: r.value > 20 }))} onClick={() => ctx.nav('/water-balance')} /><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> },
  { type: 'chart_balance', group: 'Charts', title: 'Water balance (7 days)', size: 'M', nrw: true, render: (c, ctx) => { const b = ctx.data.balance; if (!b) return <NoData />; const billed = b.siv - b.nrw
    return <><BarList title="m³ (7 days)" unit="" rows={[{ key: 'siv', label: 'System input', value: b.siv }, { key: 'billed', label: 'Billed (authorised)', value: billed }, { key: 'nrw', label: 'Non-revenue water', value: b.nrw, over: true }]} max={b.siv} /><Foot ctx={ctx} at={ctx.data.data_to} tags={<Est />} /></> } },
  { type: 'tbl_tanks', group: 'Tables', title: 'Tank levels (table)', size: 'L', render: (c, ctx) => !ctx.data.tanks.length ? <NoData /> : <><table className="t sm"><thead><tr><th>Tank</th><th>Level</th><th>State</th></tr></thead><tbody>{ctx.data.tanks.map((t: any) => <tr key={t.id}><td>{t.name}</td><td>{t.level} %</td><td>{t.below_L ? '⚠ below L' : 'OK'}</td></tr>)}</tbody></table><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'alarm_list', group: 'Alarms', title: 'Alarm list', size: 'L', render: (c, ctx) => !ctx.data.alarms.latest.length ? <div className="txt s">No open alarms.</div> : <><table className="t sm"><thead><tr><th>Alarm</th><th>Pri</th><th>State</th></tr></thead><tbody>{ctx.data.alarms.latest.map((a: any) => <tr key={a.id} className="cl" tabIndex={0} onClick={() => ctx.nav(`/alarms/web-m6-02?id=${a.id}`)}><td>{a.rule}</td><td>{a.priority}</td><td>{a.state}</td></tr>)}</tbody></table><Foot ctx={ctx} at={ctx.data.data_to} /></> },
  { type: 'map', group: 'Map', title: 'Map', size: 'M', help: 'Network map preview', render: (c, ctx) => <><svg viewBox="0 0 200 90" width="100%" height="90" role="img" aria-label="Network map preview"><rect width="200" height="90" rx="8" fill="var(--bg-component)" /><path d="M10 70 C40 20 80 80 120 30 S180 40 190 20" stroke="var(--fg-interactive)" strokeWidth="2" fill="none" /><circle cx="120" cy="30" r="4" fill="var(--tag-red-icon)" /><circle cx="60" cy="52" r="4" fill="var(--tag-green-icon)" /></svg><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/gis')} /></> },
  { type: 'wq', group: 'Tables', title: 'Water quality (WTP outlet)', size: 'M', render: (c, ctx) => <><dl className="kv"><dt>Residual chlorine</dt><dd>{ctx.data.wq.cl} mg/L · OK</dd><dt>Turbidity</dt><dd>{ctx.data.wq.ntu} NTU · ⚠ above 1</dd><dt>pH</dt><dd>{ctx.data.wq.ph} · OK</dd></dl><Foot ctx={ctx} at={ctx.data.data_to} tags={go(ctx, '/dashboard/web-m8-06')} /></> },
  ...COMMON,
]
export function ulbDefaults(role: string, has: (k: 'dma' | 'sub') => boolean): Card[] {
  const c = (type: string, size: Card['size'] = 'S'): Card => ({ id: type, type, size })
  const base = [c('kpi_siv'), c('kpi_hours'), c('kpi_alarms'), c('kpi_nrw'), c('kpi_complaints'), c('twin_forecast'), has('dma') ? c('kpi_dma') : c('kpi_uptime'), has('dma') ? c('chart_inflow', 'L') : c('chart_hours', 'L'), ...(has('dma') && has('sub') ? [c('chart_sub_balance', 'L')] : []), c('tbl_tanks', 'L'), c('alarm_list', 'L'), c('chart_rank_cmp', 'L'), c('wq', 'M')]
  if (role === 'VW') return base.filter(x => x.type !== 'kpi_nrw')
  if (role === 'CR') return [c('kpi_alarms'), c('scada_value'), c('kpi_tanks_low'), c('kpi_complaints'), c('alarm_list', 'L'), c('tbl_tanks', 'L'), ...(has('dma') ? [c('chart_inflow', 'F')] : [])]
  return base
}
/** Narrow, one-column card layout (formerly the operator app home). */
export function opDefaults(role: string): Card[] { const c = (type: string): Card => ({ id: type, type, size: 'F' }); return [c('kpi_alarms'), c('kpi_tanks_low'), c('scada_value'), c('note')] }

/** Executive dashboard (WEB-M8-09, EXP) — data from GET /admin/wms/dashboard/executive. */
export const EXEC_CARDS: CardDef[] = [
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
export function execDefaults(role: string): Card[] { const c = (type: string, size: Card['size'] = 'S'): Card => ({ id: type, type, size }); return [c('x_supply'), c('x_hours'), c('x_nrw'), c('x_sla'), c('x_energy'), c('x_uptime'), c('x_rank_nrw', 'L'), c('x_hours7', 'L'), c('x_table', 'F')].filter(x => role !== 'VW' || !['x_nrw', 'x_rank_nrw'].includes(x.type)) }
