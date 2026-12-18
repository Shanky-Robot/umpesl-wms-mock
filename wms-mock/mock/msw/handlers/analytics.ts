// Analytics API (BA prompt "Reports and Analytics v1.7", D-161…). GET /admin/wms/analytics/:topic, aggregates pre-computed
// on the server side of the mock so 30 days of hourly data loads fast (M2-06). Rules (§9): Viewer gets no NRW topic and
// no NRW field (AR-05, M5-07); billing only SA, PA, UA, MG; EXP and flag-gated topics say what is missing and send no
// figure (CA-07, M5-10); every figure follows the user's scope (AR-01). Read-only: no control actions (SEC-01).
import { http, HttpResponse } from 'msw'
import { currentUser, sendError, scopeIds } from '../util'
import { ulbFor } from './ops'
import { ops } from '../../seed/ops'
import { cfg, costRate, energyTariff } from '../../seed/cfg'
import { expFeaturesOn } from '../../projects'
import { pumpLabel } from '../../master'
import * as A from '../../analytics'
import { f06, f43, f44, f49, f40 } from '../../formulas'

const r1 = (v: number) => Math.round(v * 10) / 10
const fmtD = (d: string) => d.split('-').reverse().join('-')
const NRW_TOPICS = ['balance', 'mnf', 'leak', 'loss']
const NRW_KEYS = ['nrw', 'pct', 'nrw_pct', 'real', 'apparent', 'loss_cost', 'nrw_m', 'nrw_ly', 'nrw_trend', 'prev_pct', 'pct_prev', 'spark_pct', 'pct7', 'prev7', 'nrw_conn', 'ili', 'ili_note']
const strip = (o: any): any => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !NRW_KEYS.includes(k)).map(([k, v]) => [k, strip(v)])) : o
const ulbsInScope = (u: any) => { const ids = scopeIds(u); return A.ULBS.filter(id => ids.has(id)) }
/** Days with a valid balance (gap days are left out of the averages, never counted as 0). */
const dv = (b: { siv: number; days: number; valid?: number }) => Math.max(1, (b as any).n_bal ?? b.days)
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }

/** Pressure samples in supply time (p ≥ 3 m) for an area, last n days, split into CPP (inlet side) and AZP (−2.5 m). */
function pressure(areaId: string, days = 30) {
  const H = A.hourlyOf(areaId).slice(-days * 24).filter(h => h.p != null && h.p >= 3).map(h => h.p!)
  const pts = [['CPP', 0], ['AZP', -2.5]].map(([k, off]) => { const v = H.map(p => r1(p + (off as number))).sort((a, b) => a - b); const q = (f: number) => v[Math.min(v.length - 1, Math.floor(f * v.length))] ?? null
    return { point: k as string, n: v.length, min: v[0] ?? null, q1: q(0.25), med: q(0.5), q3: q(0.75), max: v[v.length - 1] ?? null, pc: f49(v.filter(p => p >= 21).length * 60, v.length * 60), last: H.length ? r1(H[H.length - 1] + (off as number)) : null } })
  return pts
}
function wqCompliance(sites: string[], a: number, b: number) {
  const L = A.WQ_LIMITS; const rows = sites.flatMap(s => A.wqDays(s).filter(x => x.t >= a && x.t <= b))
  const per = { cl: rows.filter(x => x.cl != null), ntu: rows.filter(x => x.ntu != null), ph: rows.filter(x => x.ph != null) }
  return f43([{ ok: per.cl.filter(x => x.cl! >= L.cl[0] && x.cl! <= L.cl[1]).length, valid: per.cl.length }, { ok: per.ntu.filter(x => x.ntu! <= L.ntu).length, valid: per.ntu.length }, { ok: per.ph.filter(x => x.ph! >= L.ph[0] && x.ph! <= L.ph[1]).length, valid: per.ph.length }])
}
const wqSites = (ulb: string) => A.WQ_POINTS.filter(p => p[1] === ulb).map(p => p[0] as string)
function slaOf(ulb: string) { const s = A.service(ulb); const c = s.byType.reduce((t, x) => t + x.closed, 0); return f44(c, s.byType.reduce((t, x) => t + x.in_sla, 0), s.byType.reduce((t, x) => t + x.hours, 0)) }
function energyOf(ulb: string | null, a: number, b: number) { const ps = A.PUMPS13.filter(p => !ulb || p.ulb_id === ulb); return ps.map(p => A.pumpSummary(p.id, a, b)) }

function overviewRow(ulb: string, pr: ReturnType<typeof A.periodRange>) {
  const ds = A.ulbDays(ulb); const cur = A.sumBal(A.inRange(ds, pr.from, pr.to)); const prev = A.sumBal(A.inRange(ds, pr.prev[0], pr.prev[1])); const days = dv(cur)
  const m = A.monthly(A.inRange(ds, A.lastDay() - (A.M13 - 1) * A.DAY, A.lastDay()))
  const press = A.areasOf(ulb).flatMap(x => pressure(x.id, 30)); const pc = avg(press.map(p => p.pc))
  const wq = wqCompliance(wqSites(ulb), pr.from - 29 * A.DAY, pr.to).overall
  const en = energyOf(ulb, pr.from - (days < 7 ? 6 : 0) * A.DAY, pr.to); const kwh = en.reduce((s, x) => s + x.kwh, 0), m3 = en.reduce((s, x) => s + x.m3, 0)
  const ckl = m3 ? f40(kwh / m3, energyTariff(ulb))?.perKl ?? null : null; const sla = slaOf(ulb); const lp = A.lpcd(ulb, A.inRange(ds, pr.from, pr.to))
  const conns = A.areasOf(ulb).reduce((s, x) => s + x.conns, 0)
  return { ulb_id: ulb, name: A.ulbName(ulb), siv: Math.round(cur.siv / days), bac: Math.round(cur.bac / days), nrw: cur.nrw == null ? null : Math.round(cur.nrw / days), pct: cur.pct, prev_pct: prev.pct, comp: cur.comp, indicative: cur.indicative, estimates: cur.estimates,
    hours: cur.hours, prev_hours: prev.hours, lpcd: lp?.supply ?? null, lpcd_c: lp?.consumption ?? null, pc: pc == null ? null : r1(pc), wq, cost_kl: ckl, sla: sla?.sla ?? null, mttr: sla?.mttr ?? null,
    nrw_conn: cur.nrw != null ? f06(cur.nrw / days, conns, null).perConn : null, ili: null, ili_note: 'Not computed: CPP/AZP pressure and mains length per DMA not confirmed (F-09)',
    p1: ops().alarms.filter(x => x.ulb_id === ulb && !x.closed_at && x.priority === 'P1').length, open_alarms: ops().alarms.filter(x => x.ulb_id === ulb && !x.closed_at).length,
    nrw_m: m.map(x => x.pct), hours_m: m.map(x => x.hours), months: m.map(x => x.label), exp: expFeaturesOn(ulb) }
}
function insights(rows: any[], areaRows: any[], nrwOk: boolean) {
  const out: { text: string; to: string }[] = []
  if (nrwOk) {
    const w = areaRows.filter(x => x.pct7 != null && x.prev7 != null).sort((a, b) => (b.pct7 - b.prev7) - (a.pct7 - a.prev7))[0]
    if (w && w.pct7 - w.prev7 > 0.5) out.push({ text: `${w.ulb} ${w.code} NRW rose from ${w.prev7.toFixed(1)} % to ${w.pct7.toFixed(1)} % (last 7 d vs previous 7 d).`, to: '#an-nrw' })
    const best = rows.filter(r => r.pct != null && r.prev_pct != null).sort((a, b) => (a.pct - a.prev_pct) - (b.pct - b.prev_pct))[0]
    if (best && best.pct < best.prev_pct) out.push({ text: `${best.name} NRW fell from ${best.prev_pct.toFixed(1)} % to ${best.pct.toFixed(1)} % against the previous period.`, to: '#an-rank' })
  }
  const low = rows.filter(r => r.hours != null).sort((a, b) => a.hours - b.hours)[0]; if (low) out.push({ text: `${low.name} has the fewest supply hours: ${low.hours.toFixed(1)} h/day on average.`, to: '#an-score' })
  const ind = rows.filter(r => r.indicative); if (ind.length) out.push({ text: `${ind.map(r => r.name).join(', ')}: meter completeness below 90 %, figures are indicative.`, to: '#an-score' })
  else { const sla = rows.filter(r => r.sla != null).sort((a, b) => a.sla - b.sla)[0]; if (sla) out.push({ text: `${sla.name} resolves the fewest complaints within SLA: ${sla.sla.toFixed(1)} % (benchmark 80 %).`, to: '#an-score' }) }
  return out.slice(0, 4)
}
const areaRow = (a: A.Area, pr: ReturnType<typeof A.periodRange>) => {
  const ds = A.daysOf(a.id); const cur = A.sumBal(A.inRange(ds, pr.from, pr.to)); const l7 = A.sumBal(ds.slice(-7)), p7 = A.sumBal(ds.slice(-14, -7)); const days = dv(cur)
  const mnf = avg(A.inRange(ds, pr.from, pr.to).map(x => x.mnf))
  return { id: a.id, code: a.code, ulb: a.ulb, metered: a.metered, conns: a.conns, siv: a.metered ? Math.round(cur.siv / days) : null, bac: Math.round(cur.bac / days), nrw: a.metered && cur.nrw != null ? Math.round(cur.nrw / days) : null, pct: a.metered ? cur.pct : null,
    comp: cur.comp, indicative: cur.indicative, estimates: cur.estimates, hours: cur.hours, mnf: mnf == null ? null : r1(mnf), mnf_conn: mnf == null ? null : r1(mnf * 1000 / a.conns), pct7: a.metered ? l7.pct : null, prev7: a.metered ? p7.pct : null,
    note: a.metered ? '' : 'Not measurable: no inlet meter (M5-03)', spark_pct: ds.slice(-30).map(x => a.metered ? x.pct : null) }
}

export const analyticsHandlers = [
  http.get('*/admin/wms/analytics/:topic', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (['SUP', 'CO', 'FE'].includes(u.role)) return sendError('FORBIDDEN', 'Analytics are not part of your role.')
    const topic = String(params.topic); const q = new URL(request.url).searchParams; const nrwOk = u.role !== 'VW'
    if (!nrwOk && NRW_TOPICS.includes(topic)) return sendError('FORBIDDEN', 'Not available for your role (AR-05): NRW and loss figures are hidden for the Viewer.')
    if (topic === 'billing' && !['SA', 'PA', 'UA', 'MG'].includes(u.role)) return sendError('FORBIDDEN', 'Billing analytics are shown to Super Admin, Project Admin, ULB Admin and Management.')
    const inScope = ulbsInScope(u); const want = ulbFor(u, q); const ulb = inScope.includes(want) ? want : inScope[0]
    const pr = A.periodRange(q.get('period') || (topic === 'overview' ? '30d' : '30d'), q.get('from'), q.get('to'))
    const base = { topic, ulb_id: ulb || null, ulb_name: ulb ? A.ulbName(ulb) : null, ulbs: inScope.map(id => ({ id, name: A.ulbName(id) })), period: { label: pr.label, from: A.ymd(pr.from), to: A.ymd(pr.to) }, data_to: fmtD(A.ymd(A.lastDay())), nrw_hidden: !nrwOk }
    if (!ulb) return HttpResponse.json({ ...base, empty: 'No analytics data in your scope yet: the ULBs in your scope are still onboarding.' })
    const areas = A.areasOf(ulb); const dmaQ = q.get('dma'); const area = areas.find(a => a.id === dmaQ) || areas.find(a => a.metered && (a.leak || a.worsening)) || areas.find(a => a.metered) || areas[0]
    const exp = expFeaturesOn(ulb); let body: any = {}

    if (topic === 'overview') {
      const rows = inScope.map(id => overviewRow(id, pr)); const ar = inScope.flatMap(id => A.areasOf(id)).map(a => areaRow(a, pr))
      const proj = A.inRange(inScope.map(id => A.ulbDays(id)).reduce((acc, ds) => ds.map((d, i) => acc[i] ? { ...d, siv: acc[i].siv == null || d.siv == null ? null : acc[i].siv! + d.siv, bac: acc[i].bac == null || d.bac == null ? null : acc[i].bac! + d.bac, comp: (acc[i].comp + d.comp) / 2 } : d), [] as A.Day[]), A.lastDay() - (A.N_DAYS - 1) * A.DAY, A.lastDay())
      const m = A.monthly(proj); const m13 = m.slice(-13), ly = m.slice(-25, -12)
      const cur = A.sumBal(A.inRange(proj, pr.from, pr.to)); const prev = A.sumBal(A.inRange(proj, pr.prev[0], pr.prev[1])); const d = cur.days || 1
      const alarms = ops().alarms.filter(x => inScope.includes(x.ulb_id) && !x.closed_at)
      const sla = rows.filter(r => r.sla != null)
      body = { rows, areas: ar.filter(x => inScope.includes(A.AREAS.find(a => a.id === x.id)!.ulb_id)), insights: insights(rows, ar, nrwOk),
        tiles: { siv: Math.round(cur.siv / dv(cur)), siv_prev: Math.round(prev.siv / dv(prev)), bac: Math.round(cur.bac / dv(cur)), bac_prev: Math.round(prev.bac / dv(prev)), pct: cur.pct, pct_prev: prev.pct, comp: cur.comp, comp_prev: prev.comp, indicative: cur.indicative, estimates: cur.estimates,
          hours: cur.hours, hours_prev: prev.hours, p1: alarms.filter(x => x.priority === 'P1').length, p2: alarms.filter(x => x.priority === 'P2').length, sla: sla.length ? r1(avg(sla.map(r => r.sla))!) : null, open_cmp: 0,
          sec: (() => { const e = inScope.flatMap(id => energyOf(id, pr.from, pr.to)); const k = e.reduce((s, x) => s + x.kwh, 0), v = e.reduce((s, x) => s + x.m3, 0); return v ? Math.round(k / v * 1000) / 1000 : null })(),
          sec30: (() => { const e = inScope.flatMap(id => energyOf(id, pr.from - 30 * A.DAY, pr.from - A.DAY)); const k = e.reduce((s, x) => s + x.kwh, 0), v = e.reduce((s, x) => s + x.m3, 0); return v ? Math.round(k / v * 1000) / 1000 : null })(),
          spark_siv: proj.slice(-30).map(x => x.siv), spark_bac: proj.slice(-30).map(x => x.bac), spark_pct: proj.slice(-30).map(x => x.siv ? r1((x.siv - (x.bac || 0)) / x.siv * 100) : null), spark_comp: proj.slice(-30).map(x => r1(x.comp)) },
        nrw_trend: { labels: m13.map(x => x.label), values: m13.map(x => x.pct), ly: ly.map(x => x.pct), target: 20, refs: [15, 10] },
        siv_bac: { labels: m13.map(x => x.label), siv: m13.map(x => Math.round(x.siv / (x.days || 1))), bac: m13.map(x => Math.round(x.bac / (x.days || 1))) }, any_exp: inScope.some(id => expFeaturesOn(id)) }
    } else if (topic === 'balance') {
      const sel = dmaQ === 'ulb' ? null : area; const ds = sel ? A.daysOf(sel.id) : A.ulbDays(ulb); const win = A.inRange(ds, pr.from, pr.to); const cur = A.sumBal(win); const d = dv(cur)
      const uac = Math.round(cur.siv * 0.004); const apparent = Math.round(cur.bac * 0.03); const nrw = cur.nrw ?? 0; const real = nrw - uac - apparent
      const conns = sel ? sel.conns : areas.reduce((s, a) => s + a.conns, 0); const km = sel ? sel.km : areas.reduce((s, a) => s + (a.km || 0), 0); const rate = costRate(ulb)
      const m = A.monthly(A.inRange(ds, A.lastDay() - (A.M13 - 1) * A.DAY, A.lastDay()))
      const measurable = !sel || sel.metered
      body = { areas: areas.map(a => areaRow(a, pr)), selected: sel ? { id: sel.id, code: sel.code, metered: sel.metered } : { id: 'ulb', code: A.ulbName(ulb), metered: true }, measurable,
        iwa: measurable ? { siv: cur.siv, bac: cur.bac, billed_unmetered: 0, uac, apparent, real, nrw, pct: cur.pct, comp: cur.comp, est: cur.est, days: cur.days, valid: cur.valid, method: 'IWA standard balance; apparent losses at 3 % of billed (CA-14 default); unbilled authorised = flushing and fire-fighting entered in the WMS; real losses = NRW − unbilled − apparent (F-01, F-08).' } : null,
        daily: win.map(x => ({ d: x.d, pct: measurable ? x.pct : null, siv: x.siv, bac: x.bac, comp: x.comp, indicative: x.indicative, estimates: x.estimates, recalc: x.recalc })),
        monthly: m.map(x => ({ label: x.label, real: Math.round(x.real), apparent: Math.round(x.apparent), pct: x.pct })), target: 20,
        loss_cost: measurable && rate != null && cur.nrw != null ? { rate, per_day: Math.round(cur.nrw / d * rate), period: Math.round(cur.nrw * rate) } : null, rate,
        norm: measurable && cur.nrw != null ? f06(cur.nrw / d, conns, km) : null, ili: null, ili_note: 'Not computed: average zone pressure (CPP/AZP) and confirmed mains length are missing (F-09).',
        subs: (sel ? [sel] : areas).flatMap(a => a.subs.map(s => { const sb = A.sumBal(A.inRange(A.daysOf(a.id), pr.from, pr.to)); const ok = s.metered && a.metered
          return { id: s.id, code: s.code, dma: a.code, metered: ok, siv: ok ? Math.round(sb.siv / dv(sb) * s.share) : null, pct: ok && sb.pct != null ? r1(sb.pct + (s.share - 0.5) * 6) : null, comp: sb.comp, note: ok ? '' : 'Not measurable: no sub-DMA inlet meter' } })) }
    } else if (topic === 'mnf') {
      const ds = A.daysOf(area.id).slice(-90); const ev = A.lossEvents().filter(e => e.dma_id === area.id && e.t >= ds[0].t)
      const nights = A.hourlyOf(area.id).filter(h => { const hr = new Date(h.t + 19800e3).getUTCHours(); return hr >= 22 || hr < 6 })
      body = { area: { id: area.id, code: area.code, conns: area.conns }, areas: areas.filter(a => a.metered).map(a => ({ id: a.id, code: a.code })), window: '02:00–04:00 IST', qln: 5, hdf: 20,
        daily: ds.map(x => ({ d: x.d, mnf: x.mnf, nnf: x.nnf, leak: x.leak })), calendar: A.daysOf(area.id).slice(-365).map(x => ({ d: x.d, v: x.mnf })),
        nights: nights.map(h => ({ t: h.t, q: h.q })), events: ev.map(e => ({ id: e.id, d: A.ymd(e.t), repair: A.ymd(e.t + e.repair_h * 3600e3), category: e.category, volume: e.volume })),
        rank: areas.filter(a => a.metered).map(a => { const l = A.daysOf(a.id).slice(-7); const v = avg(l.map(x => x.mnf)); return { code: a.code, id: a.id, mnf: v == null ? null : r1(v), per_conn: v == null ? null : r1(v * 1000 / a.conns), nnf: r1(avg(l.map(x => x.nnf)) || 0), leak: r1(avg(l.map(x => x.leak)) || 0) } }).sort((a, b) => (b.per_conn || 0) - (a.per_conn || 0)) }
    } else if (topic === 'leak') {
      if (!exp) return HttpResponse.json({ ...base, gated: 'Leak-likelihood map is Phase 1 Expansion and is off for this ULB.' })
      const sc = (a: A.Area, off: number) => { const ds = A.daysOf(a.id); const w = ds.slice(ds.length - 7 - off, ds.length - off); const mnf = avg(w.map(x => x.mnf)) || 0; const adf = (avg(w.map(x => x.siv)) || a.base) / 24
        const n = avg(w.map(x => x.pct)) ?? a.nrw1; const drops = Math.round(w.filter(x => (x.p_avg || 20) < 19).length); const i1 = Math.min(1, mnf / adf / 0.5), i2 = Math.min(1, n / 50), i3 = Math.min(1, drops / 5)
        return { score: Math.round((0.5 * i1 + 0.3 * i2 + 0.2 * i3) * 100), inputs: [{ k: 'MNF / average flow', v: r1(mnf / adf * 100), w: 0.5, s: Math.round(i1 * 100) }, { k: 'NRW %', v: r1(n), w: 0.3, s: Math.round(i2 * 100) }, { k: 'Pressure drops (7 d)', v: drops, w: 0.2, s: Math.round(i3 * 100) }] } }
      body = { rows: areas.filter(a => a.metered).map((a, i) => { const s = sc(a, 0), p = sc(a, 7); return { id: a.id, code: a.code, ...s, change: s.score - p.score, open_wo: (i * 3 + 1) % 4 } }).sort((a, b) => b.score - a.score), method: 'F-17: 0.5 × MNF/ADF + 0.3 × NRW % + 0.2 × pressure drops, each scaled 0–100 (weights proposed, CA-14).' }
    } else if (topic === 'loss') {
      const ev = A.lossEvents().filter(e => e.ulb_id === ulb && e.t >= pr.from && e.t <= pr.to + A.DAY)
      const m = new Map<string, Record<string, number>>(); ev.forEach(e => { const k = A.ymd(e.t).slice(0, 7); const o = m.get(k) || {}; o[e.category] = (o[e.category] || 0) + e.volume; m.set(k, o) })
      body = { events: ev.map(e => ({ ...e, d: A.ymd(e.t) })), cats: A.LOSS_CATS, monthly: [...m].sort().map(([k, v]) => ({ k, ...v })),
        mttd: ev.length ? r1(avg(ev.map(e => e.detect_h))!) : null, mttr: ev.length ? r1(avg(ev.map(e => e.repair_h - e.detect_h))!) : null, volume: ev.reduce((s, e) => s + e.volume, 0) }
    } else if (topic === 'supply') {
      const day = A.lastDay(); const hrs = Array.from({ length: 24 }, (_, h) => h)
      const sup = hrs.map(h => areas.reduce((s, a) => { const x = A.hourlyOf(a.id).find(y => y.t >= day + h * 3600e3 && y.t < day + (h + 1) * 3600e3); return s + (x?.q || 0) }, 0))
      const nrw = (A.sumBal(A.ulbDays(ulb).slice(-1)).pct ?? 30) / 100
      const dem = sup.map((v, h) => Math.round(v * (1 - nrw) * (h >= 2 && h < 4 ? 0.4 : 1)))
      body = { day: fmtD(A.ymd(day)), hours: hrs.map(h => String(h).padStart(2, '0')), supply: sup.map(Math.round), demand_metered: dem.map(v => Math.round(v * 0.93)), demand_est: dem.map(v => Math.round(v * 0.07)),
        by_dma: areas.map(a => { const d = A.daysOf(a.id).slice(-1)[0]; return { code: a.code, supply: a.metered ? d.siv : null, demand: d.bac, metered: a.metered } }),
        continuity: areas.map(a => ({ code: a.code, days: A.daysOf(a.id).slice(-90).map(x => ({ d: x.d, v: x.hours })) })),
        pressure: areas.map(a => ({ code: a.code, points: pressure(a.id, 30) })), p_term: 21,
        lpcd: inScope.map(id => ({ name: A.ulbName(id), ...(A.lpcd(id, A.inRange(A.ulbDays(id), pr.from, pr.to)) || {}) })), norm: 172.5, ref: 135 }
    } else if (topic === 'maps') {
      body = { gis_key: ({ ulb_jhs: 'jhansi', ulb_brl: 'bareilly', ulb_etw: 'etawah', ulb_fkb: 'farrukhabad', ulb_lkp: 'lakhimpur' } as Record<string, string>)[ulb] || null,
        pressure: areas.map(a => ({ code: a.code, points: pressure(a.id, 1).map(p => ({ point: p.point, last: p.last, pc: p.pc })) })),
        consumption: areas.map(a => { const R = (i: number) => ((Math.sin(i * 12.9898 + a.conns) * 43758.5453) % 1 + 1) % 1; const n = Math.min(160, Math.round(a.conns / 9)); return { code: a.code, values: Array.from({ length: n }, (_, i) => Math.round((0.25 + R(i) * 0.6 + (R(i + 99) > 0.96 ? 1.4 : 0)) * 100) / 100), xy: Array.from({ length: n }, (_, i) => [R(i + 7), R(i + 13)]) } }),
        alarms: ops().alarms.filter(x => x.ulb_id === ulb && !x.closed_at && ['P1', 'P2'].includes(x.priority)).map(x => ({ id: x.id, site: x.site, priority: x.priority, dma_id: x.dma_id })), exp }
    } else if (topic === 'quality') {
      const sites = wqSites(ulb); const L = A.WQ_LIMITS
      body = { limits: L, compliance: inScope.map(id => ({ name: A.ulbName(id), ...wqCompliance(wqSites(id), pr.from, pr.to) })).filter(x => x.overall != null),
        series: sites.map(s => ({ site: s, days: A.wqDays(s).filter(x => x.t >= Math.min(pr.from, A.lastDay() - 29 * A.DAY)) })),
        points: sites.map((s, i) => { const l = A.wqDays(s).slice(-1)[0]; const st = l.ntu != null && l.ntu > L.ntu_p1 ? 'critical' : (l.cl != null && (l.cl < L.cl[0] || l.cl > L.cl[1])) || (l.ntu != null && l.ntu > L.ntu) ? 'warning' : l.cl == null ? 'nodata' : 'good'; return { site: s, ...l, status: st, x: 0.2 + (i % 2) * 0.5, y: 0.25 + Math.floor(i / 2) * 0.45 } }),
        exceed: sites.flatMap(s => { const out: any[] = []; let run: any = null; A.wqDays(s).forEach(x => { const bad = x.cl != null && x.cl < L.cl[0] ? 'Residual chlorine below 0.2 mg/L' : x.ntu != null && x.ntu > L.ntu ? (x.ntu > L.ntu_p1 ? 'Turbidity above 5 NTU (P1)' : 'Turbidity above 1 NTU (P2)') : null
          if (bad && run && run.what === bad) { run.to = x.d; run.days++ } else { if (run) out.push(run); run = bad ? { site: s, what: bad, from: x.d, to: x.d, days: 1 } : null } }); if (run) out.push(run); return out }) }
    } else if (topic === 'energy') {
      if (!exp) return HttpResponse.json({ ...base, gated: 'Energy analytics are Phase 1 Expansion and are off for this ULB.' })
      const wide = inScope.length > 1; const pumps = energyOf(wide ? null : ulb, pr.from, pr.to).filter(p => !p.ulb_id || inScope.includes(p.ulb_id) || wide); const tar = energyTariff(ulb)
      const ids = pumps.map(p => p.id); const daily = A.inRange(A.pumpDays(ids[0]) as any, pr.from, pr.to).map((x: any) => x.d).map((d: string) => { const rows = ids.map(id => A.pumpDays(id).find(y => y.d === d)!); const k = rows.reduce((s, y) => s + y.kwh, 0), v = rows.reduce((s, y) => s + y.m3, 0); return { d, kwh: k, sec: Math.round(k / v * 1000) / 1000 } })
      const mon = new Map<string, { kwh: number; m3: number }>(); ids.forEach(id => A.pumpDays(id).slice(-A.M13).forEach(y => { const k = y.d.slice(0, 7); const o = mon.get(k) || { kwh: 0, m3: 0 }; o.kwh += y.kwh; o.m3 += y.m3; mon.set(k, o) }))
      const kwh = pumps.reduce((s, p) => s + p.kwh, 0), m3 = pumps.reduce((s, p) => s + p.m3, 0); const base30 = pumps.filter(p => p.sec30).reduce((s, p) => s + p.sec30! * p.m3, 0) / (pumps.filter(p => p.sec30).reduce((s, p) => s + p.m3, 0) || 1)
      body = { tariff: tar, wide, tiles: { kwh, sec: m3 ? Math.round(kwh / m3 * 1000) / 1000 : null, sec30: Math.round(base30 * 1000) / 1000, cost_kl: m3 ? f40(kwh / m3, tar)?.perKl ?? null : null, loss_kwh: pumps.reduce((s, p) => s + p.loss_kwh, 0), etawah: [0.16, 0.17] },
        daily, monthly: [...mon].sort().map(([k, o]) => ({ k, kwh: o.kwh, sec: Math.round(o.kwh / o.m3 * 1000) / 1000 })),
        pumps: pumps.map(p => ({ ...p, label: pumpLabel(p.id) || `${p.id} · ${p.ulb}`, flow: p.hours ? r1(p.m3 / p.hours) : null, cost_kl: p.sec ? f40(p.sec, tar)?.perKl ?? null : null, eff: p.sec ? Math.min(86, Math.round(p.design / p.sec * 74)) : null })),
        recs: pumps.filter(p => p.rule || (p.sec && p.sec > p.design * 1.25)).map(p => ({ id: p.id, rule: p.rule ? 'R4' : 'R3', text: p.rule ? `${p.id} (${p.ulb}): specific energy ${p.sec} kWh/m³ is ${p.above} % above its 30-day baseline ${p.sec30} (rule margin 20 %). Check the impeller and valves at the next visit.` : `${p.id} (${p.ulb}): specific energy ${p.sec} kWh/m³ against a design ${p.design}. Efficiency below the design band; plan a field test.`, data: { sec: p.sec, sec30: p.sec30, design: p.design, hours: p.hours } })) }
    } else if (topic === 'billing') {
      if (!exp) return HttpResponse.json({ ...base, gated: 'The billing dashboard is Phase 1 Expansion and is off for this ULB.' })
      body = A.billing(ulb)
    } else if (topic === 'service') {
      const s = A.service(ulb); const ev = A.lossEvents().filter(e => e.ulb_id === ulb && e.t >= A.lastDay() - 180 * A.DAY); const f = slaOf(ulb)
      body = { ...s, sla: f, types: A.CMP_TYPES, by_ulb: inScope.map(id => ({ name: A.ulbName(id), sla: slaOf(id)?.sla ?? null })), benchmark: 80,
        loss: { mttd: ev.length ? r1(avg(ev.map(e => e.detect_h))!) : null, mttr: ev.length ? r1(avg(ev.map(e => e.repair_h - e.detect_h))!) : null, n: ev.length, target_repair_h: 24 } }
    } else if (topic === 'dq') {
      const R = (i: number) => ((Math.sin(i * 78.233 + ulb.length) * 43758.5453) % 1 + 1) % 1
      const sources = [...areas.map((a, i) => ({ source: `PLC ${a.code} inlet`, kind: 'PLC', expected: '1 min', uptime: r1(93 + R(i) * 6.8), late: r1(R(i + 5) * 4), flagged: r1(R(i + 9) * 2.5), last: `${fmtD(A.ymd(A.lastDay() + A.DAY))} ${String(17 + (i % 2)).padStart(2, '0')}:${String(10 + i * 7).slice(0, 2)}` })),
        { source: 'Meter vendor A (NB-IoT)', kind: 'Meters', expected: '12 h', uptime: 97.4, late: 3.1, flagged: 0.8, last: `${fmtD(A.ymd(A.lastDay() + A.DAY))} 06:00` }, { source: 'Meter vendor B (LoRaWAN)', kind: 'Meters', expected: '12 h', uptime: 88.6, late: 9.4, flagged: 1.9, last: `${fmtD(A.ymd(A.lastDay()))} 18:00` }]
        .map(s => ({ ...s, status: s.uptime >= 95 ? 'good' : s.uptime >= 90 ? 'warning' : 'critical' }))
      body = { refresh_h: 4, sources, calendar: areas.map(a => ({ code: a.code, days: A.daysOf(a.id).slice(-90).map(x => ({ d: x.d, v: x.comp })) })), c_min: 90,
        meters_down: Array.from({ length: 7 }, (_, i) => ({ meter: `MTR-${ulb.slice(4, 7).toUpperCase()}-${String(20140 + Math.floor(R(i) * 900))}`, dma: areas[i % areas.length].code, down_h: Math.round(26 + R(i + 3) * 90), vendor: i % 3 ? 'Vendor A' : 'Vendor B' })),
        no_data: [{ tag: 'PIT 331B', site: 'DMA-03 inlet', configured: '02-12-2026' }, { tag: 'LIT 205', site: 'OHT-05', configured: '28-11-2026' }].filter(() => ulb === 'ulb_jhs') }
    } else if (topic === 'forecast') {
      const tog = cfg().toggles.demand_forecast[ulb]; const clean = A.FORECAST_HISTORY[ulb] ?? 0
      const fc = !exp ? { gated: 'Demand forecast is Phase 1 Expansion and is off for this ULB.' } : clean < 90 ? { gated: `Forecast not yet available: insufficient history (${clean} of 90 clean days).`, clean } : !tog ? { gated: `Forecast switched off for this ULB (Settings › Feature toggles). History is ready: ${clean} clean days.`, clean } : { ...A.forecast(ulb, (q.get('h') === '30' ? 30 : 7) as 7 | 30), on: true }
      const an = A.anomalySeries(area.id)
      body = { forecast: fc, anomaly: { area: area.code, areas: areas.map(a => ({ id: a.id, code: a.code })), series: an, flags: an.filter(x => x.flag).map(x => ({ t: x.t, v: x.v })) },
        ml: exp ? an.filter(x => x.flag).map((x, i) => ({ t: x.t, v: x.v, score: Math.round(70 + ((i * 37) % 28)), model: 'Isolation forest (demo)' })) : null }
    } else return sendError('NOT_FOUND', 'Unknown analytics topic.')
    const out = { ...base, exp, ...body }
    return HttpResponse.json(nrwOk ? out : strip(out))
  }),
]
