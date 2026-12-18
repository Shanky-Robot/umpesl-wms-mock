// Dashboards, reports, exports, open API, system health, energy, portal content (SRS-M8, EN). Mock paths (OP-46).
import { can, whyNot } from '../../permissions'
import { http, HttpResponse } from 'msw'
import { expFeaturesOn, projectOfNode, ulbDataLive } from '../../projects'
import { userProject } from '../util'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, canSeePersonal, scopeIds } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { ulbFor, seesNode, org } from './ops'
import type { StaffUser } from '../../seed/users'
import { ops, dmaWeeks, ulbWeek, TANKS, tankNow, subDmaBalance } from '../../seed/ops'
import { acw, slaOf } from '../../seed/acw'
import { bills } from '../../seed/ami'
import { pumpRec, pumpLabel } from '../../master'
import { dap, ULB_HEAD, REPORTS, WQ_SITES, WQ_CL, ENERGY_PUMPS, ENERGY_DAILY, type Export } from '../../seed/dap'
import { TAGS } from '../../telemetry'
import { energyTariff } from '../../seed/cfg'

type Sched = { id: string; ulb_id: string; code: string; freq: 'daily' | 'weekly' | 'monthly'; time: string; format: 'PDF' | 'XLSX'; recipients: string[]; active: boolean; created: string; by: string }
/** Report schedules (M8-10), kept in the mock DB; three demo rows for Jhansi on first use. */
function schedules(): Sched[] {
  const r = getDB().records as any; if (!r.rpt_sched) r.rpt_sched = [
    { id: 'SCH-101', ulb_id: 'ulb_jhs', code: 'RPT-01', freq: 'daily', time: '07:00', format: 'PDF', recipients: ['usr_ua_jhs', 'usr_cr_jhs'], active: true, created: '2026-11-01T01:30:00.000Z', by: 'Ravi Sharma' },
    { id: 'SCH-102', ulb_id: 'ulb_jhs', code: 'RPT-08', freq: 'weekly', time: '07:30', format: 'PDF', recipients: ['usr_ua_jhs', 'usr_de'], active: true, created: '2026-11-01T01:30:00.000Z', by: 'Ravi Sharma' },
    { id: 'SCH-103', ulb_id: 'ulb_jhs', code: 'RPT-02', freq: 'monthly', time: '09:00', format: 'PDF', recipients: ['usr_mg'], active: false, created: '2026-10-05T03:30:00.000Z', by: 'Ravi Sharma' }]
  return r.rpt_sched
}
const unauth = () => sendError('UNAUTHENTICATED', 'Sign in to continue.')
const iso = () => new Date(now()).toISOString()
// PRD 16.3.1 / W-33 wireframe layout (D-119): NRW trend for the month, ranking worst NRW first, top alarms.
const wave = (seed: string, i: number) => { let x = 0; for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) % 997; return Math.sin(i * 0.9 + x) * 0.6 + Math.sin(i * 0.37 + x / 7) * 0.9 }
function nrwTrend(seed: string, end: number, target: number) {
  const t = now(); const d0 = new Date(t + 19800e3); const days = Math.max(7, d0.getUTCDate())
  const labels = Array.from({ length: days }, (_, i) => String(i + 1).padStart(2, '0'))
  return { labels, values: labels.map((_, i) => +(end + (days - 1 - i) * 0.08 + wave(seed, i)).toFixed(1)), target }
}
function topAlarms(list: any[]) {
  const P = ['P1', 'P2', 'P3']
  return list.filter(a => !a.closed_at).sort((a, b) => P.indexOf(a.priority) - P.indexOf(b.priority) || Number(!!a.ack_at) - Number(!!b.ack_at) || Date.parse(b.raised_at) - Date.parse(a.raised_at)).slice(0, 4)
    .map(a => ({ id: a.id, ulb_id: a.ulb_id, site: a.site, rule: a.rule, priority: a.priority, acked: !!a.ack_at, age_min: Math.max(1, Math.round((now() - Date.parse(a.raised_at)) / 60000)) }))
}
const expOn = (ulb: string) => expFeaturesOn(ulb)
const wide = (u: StaffUser) => u.scope.includes('prj_ump')
const body = async (r: Request) => (await r.json().catch(() => ({}))) as any
function guard(request: Request, deny = ['SUP', 'CO']) { const u = currentUser(request); if (!u) return { err: unauth() }; if (deny.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role has no access to this page.') }; return { u } }
const openAlarms = (ulb: string) => ops().alarms.filter(a => a.ulb_id === ulb && !a.closed_at)
const openCmp = (ulb: string) => acw().complaints.filter(c => c.ulb_id === ulb && !['resolved', 'closed'].includes(c.status))
const tariff = (ulb: string) => energyTariff(ulb)

ON_APPROVE.portal_content = a => { const p = dap().portal.find(x => x.id === a.entity_id); if (p) { p.status = 'published'; p.publish = iso().slice(0, 10); persist() } }
ON_REJECT.portal_content = a => { const p = dap().portal.find(x => x.id === a.entity_id); if (p) { p.status = 'draft'; persist() } }

/** Diurnal inflow (m³/h) for a DMA from its weekly SIV, 7 points 00…18 h. */
/** UI-30: each DMA has its own supply window, so the curves differ in shape and not only in scale. The morning peak hour
 *  and its width come from the DMA number (deterministic), the volume from the DMA's weekly SIV. */
function inflow(siv: number | null, code = '') { const base = (siv || 0) / 7 / 24; const n = +(code.match(/\d+/)?.[0] || 0); const peak = 5 + (n % 4); const width = 1.4 + (n % 3) * 0.5; const eve = 16 + (n % 3)
  return [0, 3, 6, 9, 12, 15, 18].map(h => Math.round(base * (0.35 + 1.6 * Math.exp(-((h - peak) ** 2) / (2 * width * width)) + 0.8 * Math.exp(-((h - eve) ** 2) / 8)))) }

/** Smart-meter batch time: 06:00 IST today (or yesterday before 06:00) — about 12 h old, never live. */
function meterBatchTo() { const t = now(); const ist = t + 19800e3; const d0 = ist - (ist % 86400e3); let at = d0 + 6 * 3600e3 - 19800e3; if (at > t) at -= 86400e3; return new Date(at).toISOString() }
export const dapHandlers = [
  // ================================================================ ULB dashboard (WEB-M8-01)
  http.get('*/admin/wms/dashboard/ulb', ({ request }) => {
    const { u, err } = guard(request, ['CO']); if (err) return err
    const sp = new URL(request.url).searchParams; const ulb = ulbFor(u!, sp); const hd = ULB_HEAD[ulb]; const wk0 = ulbWeek(ulb)
    // Scope bar DMA / Sub-DMA (UI review §5, UI-15): alarms, complaints, NRW, balance, inflow, tanks and supply follow it.
    // Cards that have no DMA split are listed in ulb_level and say "ULB-level figure".
    const org = getDB().org; const dmaId = sp.get('dma'); const subId = sp.get('sub'); const dmaNode = dmaId ? org.find(n => n.id === dmaId && n.parent_id === ulb) : undefined
    const subNode = subId ? org.find(n => n.id === subId && n.parent_id === dmaNode?.id) : undefined; const dw = dmaNode ? dmaWeeks()[dmaNode.id] : undefined
    const inD = (x: { dma_id?: string | null }) => !dmaNode || x.dma_id === dmaNode.id || x.dma_id === subNode?.id || (!subNode && (x.dma_id || '').startsWith(dmaNode.id + '_'))
    const al = openAlarms(ulb).filter(inD); const oc = openCmp(ulb).filter(inD)
    const wk = dw ? { ...wk0, pct: dw.nrw_pct, siv: dw.siv, nrw: dw.nrw, real_per_day: Math.round(dw.real / 7), dmas: 1, complete: dw.complete ? 1 : 0 } : wk0
    const ws = Object.values(dmaWeeks()).filter(w => w.ulb_id === ulb && seesNode(u!, w.dma_id, ulb) && (!dmaNode || w.dma_id === dmaNode.id)).sort((a, b) => (b.siv || 0) - (a.siv || 0)).slice(0, dmaNode ? 1 : 3)
    const t7 = now() - 7 * 86400e3; const byCat: Record<string, number> = {}
    acw().complaints.filter(c => c.ulb_id === ulb && inD(c) && Date.parse(c.raised_at) >= t7).forEach(c => byCat[c.category] = (byCat[c.category] || 0) + 1)
    const vw = u!.role === 'VW'
    return HttpResponse.json({ ulb_id: ulb, ulb_name: hd?.name || ulb, data_to: iso(),
      scope: dmaNode ? { dma_id: dmaNode.id, dma_code: dmaNode.code, dma_name: dmaNode.name, sub_id: subNode?.id || null, sub_name: subNode ? `${subNode.code} ${subNode.name.replace(/^SDMA-\S+ /, '')}` : null } : null,
      ulb_level: dmaNode ? ['kpi_consumption', 'kpi_meter', 'kpi_hours', 'kpi_uptime', 'kpi_energy', 'chart_hours', 'wq', 'map', 'twin_forecast', 'twin_model_live', 'twin_network', 'scada_value', ...(subNode ? ['kpi_nrw', 'chart_balance', 'chart_inflow', 'kpi_siv', 'kpi_alarms', 'kpi_complaints', 'chart_rank_cmp', 'alarm_list'] : [])] : [],
      supply: dw ? { mld: dw.siv != null ? +(dw.siv / 7 / 1000).toFixed(2) : null, planned: dw.siv != null ? +(dw.siv / 7 / 1000 * 1.08).toFixed(2) : null, hours: hd?.hours ?? null } : { mld: hd?.mld ?? null, planned: hd?.planned ?? null, hours: hd?.hours ?? null },
      alarms: { open: al.length, p1: al.filter(a => a.priority === 'P1').length, latest: al.sort((a, b) => Date.parse(b.raised_at) - Date.parse(a.raised_at)).slice(0, 4).map(a => ({ id: a.id, rule: `${a.site} · ${a.rule}`, priority: a.priority, state: a.ack_at ? 'Ack' : 'Open' })) },
      nrw: vw ? null : { pct: wk.pct ?? hd?.nrw ?? null, target: ops().target[ulb] ?? 20 }, nrw_hidden: vw, data_live: ulbDataLive(ulb),
      complaints: { open: oc.length, over: oc.filter(c => slaOf(c, now()).over).length, by_category: ['No water', 'Low pressure', 'Leakage', 'Dirty water', 'Billing'].map(k => ({ label: k, value: byCat[k] || 0 })) },
      dmas: { total: wk.dmas, reporting: wk.complete, stale: wk.dmas - wk.complete }, alarms_seeded: hd?.alarms ?? 0,
      inflow: { hours: ['00', '03', '06', '09', '12', '15', '18'], series: ws.map(w => ({ name: w.code, values: inflow(w.siv, w.code) })) },
      // Feedback 15-12-2026 (D-113): every tank carries its status against its own bands so the card can colour it; worst first.
      tanks: TANKS.filter(t => t.ulb_id === ulb && inD(t)).map(t => { const n = tankNow(t); const status = n.level < t.LL ? 'critical' : n.level < t.L ? 'low' : n.level > 90 ? 'high' : 'ok'
        return { id: t.id, name: t.name, level: n.level, below_L: n.below_L, L: t.L, LL: t.LL, status, state: n.state, hours_to_empty: n.hours_to_empty } })
        .sort((a, b) => ['critical', 'low', 'high', 'ok'].indexOf(a.status) - ['critical', 'low', 'high', 'ok'].indexOf(b.status) || a.level - b.level).slice(0, 6),
      wq: { cl: 0.62, ntu: 1.4, ph: 7.3 }, expansion: expOn(ulb),
      // Extra fields for the dashboard card catalogue (BA prompt §5, Proposed)
      alarms_by_pri: { p1: al.filter(a => a.priority === 'P1').length, p2: al.filter(a => a.priority === 'P2').length, p3: al.filter(a => a.priority === 'P3').length },
      // Unacknowledged only (what someone still has to act on), plus the acknowledged count, as on the Alarms page (R-04).
      alarms_unack: { p1: al.filter(a => !a.ack_at && a.priority === 'P1').length, p2: al.filter(a => !a.ack_at && a.priority === 'P2').length, p3: al.filter(a => !a.ack_at && a.priority === 'P3').length, acked: al.filter(a => !!a.ack_at).length },
      approvals_waiting: ['SA', 'PA', 'UA'].includes(u!.role) ? getDB().approvals.filter(a => a.status === 'pending' && a.maker_id !== u!.id && (u!.role !== 'UA' || !a.scope_id || a.scope_id === ulb || seesNode(u!, a.scope_id, ulb))).length : null,
      mine: (() => { const wo = acw().work.filter(w => w.assignee === u!.name && !['done', 'verified'].includes(w.status)); const cm = acw().complaints.filter(c => c.assignee_id === u!.id && !['resolved', 'closed'].includes(c.status))
        return { wo: wo.length, wo_overdue: wo.filter(w => Date.parse(w.due) < now()).length, wo_next: wo.sort((a, b) => Date.parse(a.due) - Date.parse(b.due)).slice(0, 4).map(w => ({ id: w.id, title: w.title, due: w.due, status: w.status })), cmp: cm.length, cmp_over: cm.filter(c => slaOf(c, now()).over).length } })(),
      uptime: hd?.data_pct ?? null, kwh_m3: hd?.kwh_m3 ?? null, meter: { reporting: Math.round((hd?.mld || 5) * 240), total: Math.round((hd?.mld || 5) * 244), data_to: meterBatchTo() },
      consumption_kl: hd ? Math.round(hd.mld * 1000 * 0.68) : null,
      hours7: [0, 1, 2, 3, 4, 5, 6].map(i => +((hd?.hours || 8) + Math.sin(i + ulb.length) * 0.9).toFixed(1)),
      balance: vw ? null : dw ? { siv: Math.round(dw.siv || 0), nrw: Math.round(dw.nrw || 0), real: dw.real } : { siv: Math.round(wk.siv || (hd?.mld || 0) * 7000), nrw: Math.round(wk.nrw || (hd?.mld || 0) * 7000 * (hd?.nrw || 25) / 100), real: wk.real_per_day * 7 },
      // Sub-DMA balance for the DMA picked in the scope bar (or the first DMA that has sub-DMAs): M5-03, AC-10.
      sub_balance: vw ? null : (() => { const q = new URL(request.url).searchParams; const d = (dmaNode?.id) || (ulb === 'ulb_jhs' ? 'dma_jhs_03' : getDB().org.find(n => n.kind === 'dma' && n.parent_id === ulb && getDB().org.some(x => x.parent_id === n.id))?.id); if (!d) return null
        return { dma_id: d, dma_code: getDB().org.find(n => n.id === d)?.code, sub: q.get('sub'), rows: subDmaBalance(d).map((r: any) => ({ id: r.id, code: r.code, name: r.name, measurable: r.measurable, nrw_pct: r.nrw_pct ?? null, reason: r.reason || null })) } })(),
      nrw_by_dma: vw ? null : (() => { const all = Object.values(dmaWeeks()).filter(w => w.ulb_id === ulb && w.nrw !== null && w.siv).map(w => ({ key: w.dma_id, label: w.code + (w.dma_id === dmaNode?.id ? ' (selected)' : ''), value: +((w.nrw! / w.siv!) * 100).toFixed(1) })).sort((a, b) => b.value - a.value); const top = all.slice(0, 6); const me = all.find(x => x.key === dmaNode?.id); return me && !top.includes(me) ? [...top.slice(0, 5), me] : top })(),
      dma_rank: (() => { const dmaOf = (x: any) => (x.dma_id || '').split('_').slice(0, 3).join('_')
        return Object.values(dmaWeeks()).filter(w => w.ulb_id === ulb && seesNode(u!, w.dma_id, ulb)).map(w => ({ dma_id: w.dma_id, code: w.code, name: w.name, siv_mld: w.siv == null ? null : +(w.siv / 7 / 1000).toFixed(2), nrw_pct: vw || w.nrw_pct == null ? null : +w.nrw_pct.toFixed(1),
          complete_pct: w.reporting_pct, complete: w.complete, p1: openAlarms(ulb).filter(a => a.priority === 'P1' && !a.ack_at && dmaOf(a) === w.dma_id).length, cmp: openCmp(ulb).filter(c => dmaOf(c) === w.dma_id).length, selected: w.dma_id === dmaNode?.id }))
          .sort((a, b) => (b.nrw_pct ?? -1) - (a.nrw_pct ?? -1)) })(),
      nrw_trend: vw ? null : nrwTrend(ulb + (dmaNode?.id || ''), wk.pct ?? hd?.nrw ?? 25, ops().target[ulb] ?? 20),
      top_alarms: topAlarms(al),
      gis_key: ({ ulb_jhs: 'jhansi', ulb_brl: 'bareilly', ulb_etw: 'etawah', ulb_fkb: 'farrukhabad', ulb_lkp: 'lakhimpur' } as Record<string, string>)[ulb] || null,
      tanks_total: TANKS.filter(t => t.ulb_id === ulb && inD(t)).length, tanks_low: TANKS.filter(t => t.ulb_id === ulb && inD(t)).filter(t => tankNow(t).below_L).length })
  }),
  // ================================================================ Executive dashboard (WEB-M8-09, EXP)
  http.get('*/admin/wms/dashboard/executive', ({ request }) => {
    const { u, err } = guard(request, ['SUP', 'CO', 'FE']); if (err) return err
    const ulbs = Object.keys(ULB_HEAD).filter(id => projectOfNode(id) === userProject(u!) && (u!.scope.some(s => s.startsWith('prj_')) || u!.scope.some(s => s === id || org().find(n => n.id === s)?.parent_id === id)))
    const vw = u!.role === 'VW'
    const rows = ulbs.map(id => { const h = ULB_HEAD[id]; const live = id === 'ulb_jhs'; const wk = ulbWeek(id)
      const al = openAlarms(id); const meters_live = ulbDataLive(id) !== false
      return { ulb_id: id, name: h.name, expansion: expOn(id), mld: h.mld, hours: h.hours, nrw: vw || !meters_live ? null : (live ? wk.pct : h.nrw), alarms: live ? al.length : h.alarms, complaints: live ? openCmp(id).length : h.complaints, kwh_m3: h.kwh_m3, data_pct: h.data_pct, live,
        complete_pct: meters_live ? Math.min(99, Math.round(h.data_pct - 4 + (h.mld % 3))) : null, indicative: meters_live && h.data_pct - 4 + (h.mld % 3) < 90, meters_live, p1: live ? al.filter(a => a.priority === 'P1' && !a.ack_at).length : Math.round(h.alarms / 6),
        p2: live ? al.filter(a => a.priority === 'P2' && !a.ack_at).length : Math.round(h.alarms / 3), p3: live ? al.filter(a => a.priority === 'P3' && !a.ack_at).length : Math.max(0, h.alarms - Math.round(h.alarms / 6) - Math.round(h.alarms / 3)), consumption: +(h.mld * 0.72).toFixed(1) } })
    const supply = rows.reduce((a, r) => a + r.mld, 0); const nrwRows = rows.filter(r => r.nrw !== null)
    return HttpResponse.json({ rows, data_to: iso(), nrw_hidden: vw, any_expansion: rows.some(r => r.expansion), kpi: { mld: +supply.toFixed(1), hours: +(rows.reduce((a, r) => a + r.hours, 0) / (rows.length || 1)).toFixed(1),
      nrw: vw || !nrwRows.length ? null : +(nrwRows.reduce((a, r) => a + r.nrw! * r.mld, 0) / nrwRows.reduce((a, r) => a + r.mld, 0)).toFixed(1), over_sla: openCmp('ulb_jhs').filter(c => slaOf(c, now()).over).length + 12, open: rows.reduce((a, r) => a + r.complaints, 0),
      mwh: +(rows.reduce((a, r) => a + r.mld * 1000 * r.kwh_m3, 0) / 1000).toFixed(1), data_pct: Math.round(rows.reduce((a, r) => a + r.data_pct, 0) / (rows.length || 1)) },
      hours7: rows.slice(0, 3).map((r, i) => ({ name: r.name, values: [0, 1, 2, 3, 4, 5, 6].map(d => +(r.hours + Math.sin(d + i) * 1.1).toFixed(1)) })),
      nrw_trend: vw || !nrwRows.length ? null : nrwTrend(userProject(u!) || 'prj', +(nrwRows.reduce((a, r) => a + r.nrw! * r.mld, 0) / nrwRows.reduce((a, r) => a + r.mld, 0)).toFixed(1), 20),
      top_alarms: topAlarms(ulbs.flatMap(id => openAlarms(id))).map(a => ({ ...a, site: `${ULB_HEAD[a.ulb_id]?.name || ''} · ${a.site}` })) })
  }),
  // ================================================================ Billing dashboard (WEB-M8-12, EXP)
  http.get('*/admin/wms/dashboard/billing', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA', 'MG', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'Billing dashboard is for SA, PA, MG and UA.')
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const bs = bills('2611').filter(b => seesNode(u!, b.dma_id, ulb))
    const billed = bs.reduce((a, b) => a + b.amount, 0); const paid = bs.reduce((a, b) => a + b.paid, 0); const out = bs.filter(b => b.balance > 0)
    return HttpResponse.json({ ulb_name: ULB_HEAD[ulb]?.name, expansion: expOn(ulb), cycle: 'Nov 2026', billed, collected: paid, bills: bs.length, estimated: bs.filter(b => b.estimated).length, arrears: out.reduce((a, b) => a + b.balance, 0) + 865000, arrears_conn: out.length + 1100,
      months: [{ m: 'Sep', c: 8.9, o: 1.4 }, { m: 'Oct', c: 9.2, o: 1.1 }, { m: 'Nov', c: +(paid / 1e5).toFixed(2), o: +((billed - paid) / 1e5).toFixed(2) }], ageing: [{ label: '< 30 days', value: 5.6 }, { label: '30–90 days', value: 4.9 }, { label: '> 90 days', value: 3.8 }] })
  }),
  // ================================================================ Water quality (WEB-M8-06)
  http.get('*/admin/wms/water-quality', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams)
    return HttpResponse.json({ ulb_name: ULB_HEAD[ulb]?.name, month: 'December 2026', within_pct: 96.4, cl_exceed: WQ_CL.filter(v => v < 0.2).length, ntu_hours: 5, analysers: 4, cl_series: WQ_CL.map((v, i) => ({ day: String(1 + i).padStart(2, '0'), v })), limits: { cl_min: 0.2, cl_max: 1.0, ntu: 1 },
      sites: ulb === 'ulb_jhs' ? WQ_SITES.map(s => ({ ...s, issues: [s.cl < 0.2 ? 'Chlorine low' : '', s.cl > 1 ? 'Chlorine high' : '', s.ntu > 1 ? 'Turbidity' : '', s.ph < 6.5 || s.ph > 8.5 ? 'pH' : ''].filter(Boolean) })) : [] })
  }),
  // ================================================================ Reports (WEB-M8-03/04)
  http.get('*/admin/wms/reports', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const vw = u!.role === 'VW'
    return HttpResponse.json({ ulb_name: ULB_HEAD[ulb]?.name, data: REPORTS.filter(r => !(vw && r.nrw) && !(r.sa_only && u!.role !== 'SA')), runs: dap().runs.filter(r => r.ulb_id === ulb && !(vw && ['RPT-02', 'RPT-03'].includes(r.code))), can_run: ['SA', 'PA', 'UA'].includes(u!.role), expansion: expOn(ulb) })
  }),
  http.post('*/admin/wms/report-runs', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'Only SA, PA and UA run reports.')
    const b = await body(request); const rep = REPORTS.find(r => r.code === b.code); if (!rep) return sendError('VALIDATION', 'Choose a report.')
    const ulb = ulbFor(u!, new URL(request.url).searchParams)
    if (rep.sa_only && u!.role !== 'SA') return sendError('FORBIDDEN', 'The full data export is for the Super Admin.')
    if (rep.status === 'placeholder') return sendError('CONFLICT', 'The UPJN format has not been supplied yet (placeholder).')
    if (rep.status === 'expansion' && !expOn(ulb)) return sendError('CONFLICT', `${rep.name} is Phase 1 Expansion and is off for this ULB.`)
    if (rep.code === 'RPT-12') return sendError('CONFLICT', 'Start the full data export from the Export centre (it runs in the background).')
    const s = dap(); const n = Math.max(...s.runs.map(r => Number(r.id.slice(4)))) + 1
    const fail = rep.code === 'RPT-05' && ulb !== 'ulb_jhs'
    const r = { id: 'RUN-' + n, ulb_id: ulb, code: rep.code, name: rep.name.split(' ').slice(0, 2).join(' '), period: b.period || '08-12-2026', started: iso(), by: u!.name, file: fail ? null : `${b.format || 'PDF'} · ${120 + (n % 300)} KB`, status: (fail ? 'failed' : 'done') as 'failed' | 'done', note: fail ? 'No analyser data' : undefined }
    s.runs.unshift(r); audit(u!, 'report_run', 'report', `${r.id} ${rep.code}`); persist(); return HttpResponse.json({ run: r }, { status: 201 })
  }),
  // ================================================================ Report scheduler (M8-10, EXP; analytics prompt v1.7 §7, D-164)
  // Recipients are WMS users only (no outside e-mail); scheduled reports never carry personal data. Sending is simulated:
  // GET returns a "Sent reports (demo)" log built from each active schedule and the demo clock.
  http.get('*/admin/wms/report-schedules', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const list = schedules().filter(x => x.ulb_id === ulb)
    const sids = scopeIds(u!); const users = getDB().users.filter(x => x.scope.some(sc => sids.has(sc)) && x.status === 'active').map(x => ({ id: x.id, name: x.name, role: x.role }))
    const DAY = 86400e3; const t = now(); const sent: any[] = []
    for (const x of list.filter(x => x.active)) { const [hh, mm] = x.time.split(':').map(Number)
      const base = new Date(t); base.setUTCHours(hh - 5, mm - 30, 0, 0); let at = base.getTime(); if (at > t) at -= DAY
      const ist = (ms: number) => new Date(ms + 19800e3); const ok = (ms: number) => x.freq === 'daily' || (x.freq === 'weekly' ? ist(ms).getUTCDay() === 1 : ist(ms).getUTCDate() === 5)
      const prev = (ms: number) => { let m = ms; do m -= DAY; while (!ok(m)); return m }
      if (!ok(at)) at = prev(at)
      for (let i = 0; i < 4 && at > Date.parse(x.created); i++, at = prev(at)) sent.push({ at: new Date(at).toISOString(), id: x.id, code: x.code, name: REPORTS.find(r => r.code === x.code)?.name, to: x.recipients.map(id => users.find(v => v.id === id)?.name || id), format: x.format, status: 'Sent (demo)' }) }
    sent.sort((a, b) => b.at.localeCompare(a.at))
    return HttpResponse.json({ schedules: list, sent: sent.slice(0, 20), users, can_edit: ['SA', 'PA', 'UA'].includes(u!.role), expansion: expOn(ulb) })
  }),
  http.post('*/admin/wms/report-schedules', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'Only SA, PA and UA schedule reports.')
    const ulb = ulbFor(u!, new URL(request.url).searchParams); if (!expOn(ulb)) return sendError('CONFLICT', 'Scheduled reports (M8-10) are Phase 1 Expansion and are off for this ULB.')
    const b = await body(request); const rep = REPORTS.find(r => r.code === b.code); if (!rep || !rep.doc) return sendError('VALIDATION', 'Choose a report that has a document.', { field: 'code' })
    if (rep.status === 'placeholder') return sendError('CONFLICT', 'The UPJN format has not been supplied yet (placeholder).')
    if (!['daily', 'weekly', 'monthly'].includes(b.freq)) return sendError('VALIDATION', 'Choose daily, weekly or monthly.', { field: 'freq' })
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '')) return sendError('VALIDATION', 'Enter the time as HH:MM (IST).', { field: 'time' })
    const ids: string[] = Array.isArray(b.recipients) ? b.recipients : []; if (!ids.length) return sendError('VALIDATION', 'Choose at least one WMS user.', { field: 'recipients' })
    const db = getDB(); const sids = scopeIds(u!); const bad = ids.filter(id => !db.users.some(x => x.id === id && x.scope.some(sc => sids.has(sc))))
    if (bad.length) return sendError('VALIDATION', 'Scheduled reports go to WMS users in your scope only; outside e-mail addresses are not allowed.', { field: 'recipients', bad })
    const list = schedules(); const x = { id: 'SCH-' + (101 + list.length), ulb_id: ulb, code: rep.code, freq: b.freq as Sched['freq'], time: String(b.time), format: (b.format === 'XLSX' ? 'XLSX' : 'PDF') as 'PDF' | 'XLSX', recipients: ids, active: true, created: iso(), by: u!.name }
    list.unshift(x); audit(u!, 'report_schedule', 'report', `${x.id} ${rep.code} ${x.freq} ${x.time} → ${ids.length} users`); persist(); return HttpResponse.json({ schedule: x }, { status: 201 })
  }),
  http.post('*/admin/wms/report-schedules/:id/toggle', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'Only SA, PA and UA change schedules.')
    const x = schedules().find(v => v.id === params.id); if (!x) return sendError('NOT_FOUND', 'Schedule not found.')
    x.active = !x.active; audit(u!, x.active ? 'report_schedule_resume' : 'report_schedule_pause', 'report', x.id); persist(); return HttpResponse.json({ schedule: x })
  }),
  // ================================================================ Export centre (WEB-M8-05)
  http.get('*/admin/wms/exports', ({ request }) => {
    const { u, err } = guard(request, ['CO']); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const t = now()
    const rows = dap().exports.filter(e => e.ulb_id === ulb && (['SA', 'PA'].includes(u!.role) || e.by_id === u!.id || (u!.role === 'UA' && !e.full))).map(e => ({ ...e, status: e.status === 'running' && Date.parse(e.ready_at) <= t ? 'ready' : e.status,
      progress: e.status === 'running' ? Math.min(99, Math.round((t - Date.parse(e.requested)) / (Date.parse(e.ready_at) - Date.parse(e.requested)) * 100)) : 100 }))
    return HttpResponse.json({ data: rows, can_full: u!.role === 'SA', masked: !canSeePersonal(u!), sources: ['Consumers', 'Meter readings', 'Bills', 'Complaints', 'Alarms', 'Water balance'] })
  }),
  http.post('*/admin/wms/exports', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!can(u, 'exports', 'export')) return sendError('FORBIDDEN', whyNot(u, 'exports', 'export'))
    const b = await body(request); const ulb = ulbFor(u!, new URL(request.url).searchParams)
    if (b.full && u!.role !== 'SA') return sendError('FORBIDDEN', 'Full ULB export is for Super Admin only (TP-47).')
    if (!b.full && !b.source) return sendError('VALIDATION', 'Choose what to export.')
    if (b.source === 'Water balance' && u!.role === 'VW') return sendError('FORBIDDEN', 'NRW data is not available to the Viewer.')
    const s = dap(); const pre = 'EXP-' + ulb.slice(4).toUpperCase() + '-'; const n = Math.max(0, ...s.exports.filter(e => e.id.startsWith(pre)).map(e => Number(e.id.slice(pre.length)))) + 1
    const rows = b.full ? 1290000 : ({ Consumers: 4812, 'Meter readings': 48120, Bills: 4812, Complaints: 140, Alarms: 86, 'Water balance': 105 } as Record<string, number>)[b.source] || 100
    const e: Export = { id: pre + String(n).padStart(4, '0'), ulb_id: ulb, source: b.full ? 'Full ULB export (SA) · all tables' : `${b.source}${b.filter ? ` (${b.filter})` : ''}`, rows, format: b.full ? 'ZIP' : b.format === 'CSV' ? 'CSV' : 'XLSX', requested: iso(), by_id: u!.id, status: 'running', ready_at: new Date(now() + (b.full ? 90 : 20) * 1000).toISOString(), masked: !canSeePersonal(u!), full: !!b.full }
    s.exports.unshift(e); audit(u!, 'export_request', 'export', `${e.id} ${e.source} · ${rows} rows${e.masked ? ' · masked' : ''}`); persist(); return HttpResponse.json({ export: e }, { status: 202 })
  }),
  // ================================================================ Open API clients (WEB-M8-08)
  http.get('*/admin/wms/open-api', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA'].includes(u!.role)) return sendError('FORBIDDEN', 'Open API clients are managed by the Super Admin.')
    return HttpResponse.json({ clients: dap().clients, calls: dap().calls, can_edit: u!.role === 'SA' })
  }),
  http.post('*/admin/wms/open-api', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (u!.role !== 'SA') return sendError('FORBIDDEN', 'Only the Super Admin creates API clients.')
    const b = await body(request); if (!b.name || String(b.name).trim().length < 3) return sendError('VALIDATION', 'Name the client.', { field: 'name' })
    const rate = Number(b.rate); if (!Number.isInteger(rate) || rate < 1 || rate > 600) return sendError('VALIDATION', 'Rate limit is 1–600 calls per minute.', { field: 'rate' })
    const key = 'wms_demo_' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10)
    const c = { id: 'cli_' + Date.now().toString(36), name: String(b.name).trim(), scope: b.scope || 'ULB KPIs (all)', rate, key_last4: key.slice(-4), status: 'active' as const, created: iso().slice(0, 10) }
    dap().clients.push(c); audit(u!, 'api_client_create', 'api_client', c.name); persist()
    return HttpResponse.json({ client: c, key, note: 'Shown once. Demo build: this key works only in the mock.' }, { status: 201 })
  }),
  http.post('*/admin/wms/open-api/:id/revoke', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    if (u!.role !== 'SA') return sendError('FORBIDDEN', 'Only the Super Admin revokes API keys.')
    const c = dap().clients.find(x => x.id === params.id); if (!c) return sendError('NOT_FOUND', 'Client not found.')
    c.status = 'revoked'; audit(u!, 'api_client_revoke', 'api_client', c.name); persist(); return HttpResponse.json({ client: c })
  }),
  // ================================================================ System health (WEB-M8-10)
  http.get('*/admin/wms/system-health', ({ request }) => {
    const u = currentUser(request); if (!u) return unauth()
    if (!['SA', 'SUP'].includes(u.role)) return sendError('FORBIDDEN', 'System health is for the Super Admin and Cidroy support.')
    const t = now(); const hrs = Array.from({ length: 25 }, (_, i) => i)
    return HttpResponse.json({ at: iso(), tags: TAGS.length, components: [
      { name: 'Ingestion API', status: 'ok', detail: '2,840 values/s' }, { name: 'Kafka lag', status: 'ok', detail: '0.4 s p95' }, { name: 'TimescaleDB', status: 'ok', detail: 'CPU 41 %' }, { name: 'Notifications (Novu)', status: getDB().flags.sms_enabled ? 'ok' : 'warn', detail: getDB().flags.sms_enabled ? 'SMS + push' : 'Push only · SMS provider off' },
      { name: 'Meter feed (Ripple)', status: 'warn', detail: 'Delayed · last 06:04' }, { name: 'Backup (last)', status: 'ok', detail: '08-12 02:00 · 41 GB' }, { name: 'DR Hyderabad', status: 'ok', detail: 'In sync · lag 12 s' }, { name: 'App EKS', status: 'ok', detail: 'p95 380 ms' }],
      availability: 99.82, target: 99.5, series: hrs.map(i => ({ h: String((18 + i) % 24).padStart(2, '0'), v: Math.round(2800 + 600 * Math.sin((i + 2) / 24 * Math.PI * 2) + ((t / 1000 + i) % 7) * 10) })),
      incidents: [{ at: '2026-12-03T05:10:00.000Z', what: 'Ripple webhook 40 min late', resolved: true }, { at: '2026-11-21T20:00:00.000Z', what: 'Planned DB maintenance 30 min', resolved: true }] })
  }),
  // ================================================================ Energy (WEB-EN-02..05, EXP)
  http.get('*/admin/wms/energy', ({ request }) => {
    const { u, err } = guard(request, ['SUP', 'CO', 'FE', 'VW']); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const tr = tariff(ulb); const mwh = Math.round(ENERGY_DAILY.reduce((a, x) => a + x, 0) + ENERGY_DAILY[ENERGY_DAILY.length - 1] * 2) // UI-25: 01–09 Dec from the daily series (08–09 at the last day's rate)
    return HttpResponse.json({ ulb_name: ULB_HEAD[ulb]?.name, expansion: expOn(ulb), tariff: tr, month: 'December 2026', mtd_mwh: mwh, cost: Math.round(mwh * 1000 * tr), kwh_m3: 0.34, cost_per_kl: +(0.34 * tr).toFixed(2),
      sites: [{ label: 'WTP HSPS', value: 0.34 }, { label: 'BPS-02', value: 0.28 }, { label: 'TW-04', value: 0.23 }, { label: 'TW-09', value: 0.35 }], daily: ENERGY_DAILY, pumps: ENERGY_PUMPS.map(p => ({ ...p, master_id: pumpRec(p.id)?.id ?? p.id, label: pumpLabel(p.id) })),
      loss: [{ site: 'BPS-02', kwh: 5210 }, { site: 'TW-09', kwh: 2880 }].map(x => ({ ...x, cost: Math.round(x.kwh * tr) })), weekly: { actual: [0.33, 0.33, 0.34, 0.34, 0.35, 0.35, 0.36], design: 0.31 },
      curve: { q: [0, 40, 80, 120, 160, 200, 240], head: [68, 67, 65, 62, 57, 50, 41], points: [[118, 58.2], [124, 57.1], [131, 55.4], [109, 59.6], [140, 53.9]] } })
  }),
  // ================================================================ Portal content (WEB-M8-07, EXP)
  http.get('*/admin/wms/portal-content', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams)
    return HttpResponse.json({ ulb_name: ULB_HEAD[ulb]?.name, expansion: expOn(ulb), data: dap().portal.filter(p => p.ulb_id === ulb), can_edit: ['SA', 'PA', 'UA'].includes(u!.role) })
  }),
  http.post('*/admin/wms/portal-content', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the ULB admin writes portal content.')
    const ulb = ulbFor(u!, new URL(request.url).searchParams); if (!expOn(ulb)) return sendError('FORBIDDEN', 'Portal content is Phase 1 Expansion and is off for this ULB.')
    const b = await body(request); if (!b.title || !b.body_en || !b.body_hi) return sendError('VALIDATION', 'Title and text in Hindi and English are required.')
    const s = dap(); const pre = 'PC-' + ulb.slice(4).toUpperCase() + '-'; const n = Math.max(11, ...s.portal.filter(p => p.id.startsWith(pre)).map(p => Number(p.id.slice(pre.length)))) + 1
    const p = { id: pre + String(n).padStart(4, '0'), ulb_id: ulb, title: b.title, type: b.type === 'Approved values' ? 'Approved values' as const : 'Announcement' as const, lang: 'HI / EN', publish: null, status: 'draft' as const, body_en: b.body_en, body_hi: b.body_hi }
    s.portal.unshift(p); audit(u!, 'portal_content_create', 'portal_content', p.id); persist(); return HttpResponse.json({ item: p }, { status: 201 })
  }),
  http.post('*/admin/wms/portal-content/:id/submit', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    if (!['SA', 'PA', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the ULB admin submits portal content.')
    const p = dap().portal.find(x => x.id === params.id); if (!p || !seesNode(u!, null, p.ulb_id)) return sendError('NOT_FOUND', 'Item not found.')
    if (p.status !== 'draft') return sendError('CONFLICT', 'Only a draft can be submitted.')
    p.status = 'pending'; persist()
    return makerChecker(u!, 'portal_content', `Portal: ${p.title}`, 'portal_content', p.id, p.ulb_id, [{ field: 'status', before: 'Draft', after: 'Published' }])
  }),
]
