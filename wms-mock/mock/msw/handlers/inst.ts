// Instrument-wise graphs and electrical equipment (BA prompt v1.1 §8). Read-only (SEC-01): nothing here writes to a PLC.
// Paths are Proposed (SRS v1.3 has /admin/wms/tags/trend only); noted in the Notes panel.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, scopeIds } from '../util'
import { INSTRUMENTS, instById, findInst, TYPES, liveAt, clean, qualityAt, manualReadings, series, aggFor, AGG_LABEL, OUTAGE, LATE, SIM_RUN, type Faults, type Inst } from '../../instruments'
import { EQUIPMENT, eqById, eqValue, eqQuality, pumpPhases, f36, unb, curveOf, PUMP_DS, AWAITED, MOTOR, KIND_LABEL } from '../../electrical'
import { ops } from '../../seed/ops'
import { tagById, ageAt } from '../../telemetry'

const flags = () => getDB().flags as any
export const faults = (): Faults => flags().elec_faults || {}
const sees = (u: any, ulb: string) => scopeIds(u).has(ulb)
const instView = (i: Inst) => { const ms = now(); const v = liveAt(i, ms, faults()); const tag = i.live_tag ? tagById.get(i.live_tag) : null; const age = tag ? ageAt(tag, ms) : 3
  return { ...i, type_label: TYPES[i.type].label, value: v === null ? null : +v.toFixed(i.type === 'PHA' || i.type === 'RCA' ? 2 : 1), age_s: Math.round(age), state: v === null ? 'nodata' : age > 15 ? 'stale' : 'ok', received_at: new Date(ms - age * 1000).toISOString(), sim: TYPES[i.type].sim && i.model ? true : false } }

/** EN-04 / EN-05 / M2-16 alarms raised from the demo electrical faults once their hold time has passed. */
export function syncElecAlarms() {
  const f = faults(); const st = ops(); const t = now(); let changed = false
  const raise = (key: keyof Faults, hold: number, id: string, rule: string, kind: string, value: string, pri: 'P1' | 'P2' | 'P3', tag: string) => {
    const at = f[key]; const a = st.alarms.find(x => x.id === id)
    if (at && t - at >= hold * 60e3) { if (!a) { st.alarms.unshift({ id, ulb_id: 'ulb_etw', dma_id: null, site: 'Tubewell - 1', tag, rule_id: id.split('-')[0] + '-' + id.split('-')[1], rule, kind, value, priority: pri, condition_active: true, raised_at: new Date(at + hold * 60e3).toISOString(), linked: ['WEB-EN-05'], events: [] } as any); changed = true } }
    else if (!at && a) { st.alarms.splice(st.alarms.indexOf(a), 1); changed = true }
  }
  raise('pf_drop', 15, 'EN05-PF-ETW', 'EN-05 Power factor below 0.95 for more than 15 min', 'Electrical', 'PF 0.88 at LT-1 incomer', 'P2', 'LT-1 PF')
  raise('unbalance', 15, 'EN05-IU-ETW', 'EN-05 Current unbalance above 10 % for more than 15 min (F-41)', 'Electrical', 'Current unbalance 12.2 % on Pump 001', 'P2', 'Pump 001 I1–I3')
  raise('low_flow', 30, 'EN04-Q-ETW', 'EN-04 Flow outside 75–120 % of rated flow for more than 30 min (F-35)', 'Electrical', 'Flow 588 LPM = 60 % of rated 980 LPM', 'P2', 'FIT 001 / Pump 001')
  raise('plc_stop', 5, 'M216-PLC-ETW', 'M2-16 PLC not sending for 5 minutes (15.2)', 'Data loss', 'PLC / RTU/TW/OHT 101 Etawah: no push', 'P1', 'PLC-ETW-101')
  if (changed) persist()
}
/** Alerts shown on the equipment graphs (EN-04, EN-05, R3, R4, M2-13). */
function eqAlerts(id: string) {
  const f = faults(); const t = now(); const out: { code: string; text: string; active: boolean; since?: string }[] = []
  const mins = (k: keyof Faults) => f[k] ? Math.floor((t - f[k]!) / 60e3) : -1
  if (id === 'ETW-LT1' || id === 'ETW-APFC1') { const m = mins('pf_drop'); if (m >= 0) out.push({ code: 'EN-05', text: `PF 0.88 below 0.95 for ${m} min${m < 15 ? ' (alert after 15 min)' : ''}`, active: m >= 15 }) }
  if (id === 'ETW-P1') { const m = mins('unbalance'); if (m >= 0) out.push({ code: 'EN-05', text: `Current unbalance 12.2 % above 10 % for ${m} min${m < 15 ? ' (alert after 15 min)' : ''}`, active: m >= 15 })
    const q = mins('low_flow'); if (q >= 0) { out.push({ code: 'EN-04', text: `Flow at 60 % of rated (outside 75–120 %) for ${q} min${q < 30 ? ' (alert after 30 min)' : ''}`, active: q >= 30 }); out.push({ code: 'R3', text: 'Efficiency more than 10 points below rated at this flow', active: q >= 30 }) } }
  if (id.startsWith('ETW') && mins('plc_stop') >= 0) { const m = mins('plc_stop'); out.push({ code: 'M2-16', text: `PLC not sending for ${m} min${m < 5 ? ' (alarm after 5 min)' : ''}`, active: m >= 5 }) }
  return out
}

export const instHandlers = [
  http.get('*/admin/wms/instruments', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const q = new URL(request.url).searchParams; const ulb = q.get('ulb'); const site = q.get('site'); const tag = q.get('tag')
    const rows = INSTRUMENTS.filter(i => sees(u, i.ulb) && (!ulb || i.ulb === ulb) && (!site || i.site === site) && (!tag || i.tag === tag)).map(instView)
    return HttpResponse.json({ data: rows, types: TYPES, as_of: new Date(now()).toISOString() })
  }),
  http.get('*/admin/wms/instruments/series', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const q = new URL(request.url).searchParams; const i = findInst(q.get('id') || '', q.get('ulb') || undefined)
    if (!i || !sees(u, i.ulb)) return sendError('NOT_FOUND', 'Tag not found in your scope.')
    const to = Number(q.get('to')) || now(); const from = Number(q.get('from')) || to - 24 * 3600e3
    if (to - from > 366 * 86400e3) return sendError('VALIDATION', 'Pick a range of 1 year or less.', { field: 'from' })
    await delay(Math.min(900, 150 + (to - from) / 86400e3 * 8))
    const f = faults(); const agg = aggFor(to - from)
    const live = series(ms => liveAt(i, ms, f), (ms, v) => qualityAt(i, ms, v), from, to, agg)
    const meta = TYPES[i.type]; const simOk = !!meta.sim && !!i.model && !(i.type === 'PIT' && i.site === 'TW7')
    const sim = simOk ? series(ms => clean(i, ms, f) * (i.type === 'FIT' ? 0.96 : i.type === 'PIT' ? 1.03 : 1), () => 'estimate', from, to, agg) : null
    const cmp = q.get('compare') === '1' ? series(ms => liveAt(i, ms - 7 * 86400e3, f), () => 'good', from, to, agg).map(p => ({ ...p, t: p.t })) : null
    const base = i.type === 'VLV' || i.type === 'PUMP' ? null : series(ms => clean(i, ms, f), () => 'estimate', from, to, agg).map(p => ({ t: p.t, lo: p.v === null ? null : p.v - (i.hi - i.lo) * 0.06, hi: p.v === null ? null : p.v + (i.hi - i.lo) * 0.06 }))
    const gaps: [number, number][] = []; let g0: number | null = null
    live.forEach((p, k) => { if (p.v === null && g0 === null) g0 = p.t; if (p.v !== null && g0 !== null) { gaps.push([g0, p.t]); g0 = null } if (k === live.length - 1 && g0 !== null) gaps.push([g0, to]) })
    const alarms = ops().alarms.filter(a => a.ulb_id === i.ulb && (a.tag === i.tag || a.tag?.includes(i.tag))).map(a => ({ t: Date.parse(a.raised_at), label: `${a.priority} ${a.rule}` })).filter(a => a.t >= from && a.t <= to)
    if (i.type === 'NTU' && from <= Date.parse('2026-12-06T08:45:00Z')) alarms.push({ t: Date.parse('2026-12-06T08:45:00Z'), label: 'P2 Turbidity above 1 NTU' })
    const live_stats = (() => { const v = live.map(p => p.v).filter((x): x is number => x !== null); return v.length ? { min: Math.min(...v), max: Math.max(...v), avg: v.reduce((a, b) => a + b) / v.length, last: v[v.length - 1] } : null })()
    return HttpResponse.json({ inst: instView(i), type: meta, agg, agg_label: AGG_LABEL[agg], from, to, live, sim, sim_source: simOk ? SIM_RUN(i.ulb) : null, sim_reason: simOk ? null : i.type === 'HLT' ? 'Not available – wells are not in the model' : meta.sim ? 'Not available – this tag is not linked to a model element' : 'Not available – not in the hydraulic model',
      compare: cmp, baseline: base, manual: manualReadings(i, from, to), gaps, late: LATE[0] < to && LATE[1] > from ? [LATE] : [], alarms, stats: live_stats, outage: OUTAGE })
  }),
  http.post('*/admin/wms/instruments/export', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const b = (await request.json()) as { ids: string[]; from: number; to: number; format: string; rows: number }
    audit(u, 'export_trend', 'tag_trend', `${b.ids.join(', ')} · ${b.format.toUpperCase()} · ${b.rows} rows`); persist()
    return HttpResponse.json({ ok: true, note: 'Exported exactly what is plotted. Personal data: none in tag values (masking not needed).' })
  }),
  // ------------------------------------------------------------------ electrical equipment
  http.get('*/admin/wms/equipment', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    syncElecAlarms(); const ulb = new URL(request.url).searchParams.get('ulb')
    return HttpResponse.json({ data: EQUIPMENT.filter(e => sees(u, e.ulb) && (!ulb || e.ulb === ulb)).map(e => ({ id: e.id, ulb: e.ulb, kind: e.kind, kind_label: KIND_LABEL[e.kind], name: e.name, status: e.status, alerts: eqAlerts(e.id).filter(a => a.active).length })), calc: !!flags().calc_expected })
  }),
  http.get('*/admin/wms/equipment/:id', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const e = eqById.get(String(params.id)); if (!e || !sees(u, e.ulb)) return sendError('NOT_FOUND', 'Equipment not found in your scope.')
    syncElecAlarms(); await delay(200)
    const q = new URL(request.url).searchParams; const to = Number(q.get('to')) || now(); const from = Number(q.get('from')) || to - 24 * 3600e3
    const m = e.measures.find(x => x.key === q.get('m')) || e.measures[0]; const f = faults(); const calc = !!flags().calc_expected; const nowMs = now(); const agg = aggFor(to - from)
    const est = e.kind === 'pump' && e.id !== 'ETW-P1' && m.key === 'kw'
    const mk = (src: 'live' | 'sim' | 'ds') => series(ms => eqValue(e, m.key, src, ms, f, nowMs, calc), (ms, v) => eqQuality(ms, v, src !== 'live' || est), from, to, agg)
    const live = m.live ? mk('live') : null
    const simAvail = m.sim === 'model' || (m.sim === 'proposed' && calc)
    const sim = simAvail ? mk('sim') : null
    const ds = m.ds && (e.kind === 'pump' ? !!e.pump : true) && e.status !== 'Datasheet awaited' ? (e.kind === 'pump' && m.key !== 'iu' ? mk('ds') : []) : null
    const dev = (a: any[] | null, b: any[] | null) => { if (!a || !b || !b.length) return null; let s = 0, n = 0; a.forEach((p, k) => { const r = b[k]?.v; if (p.v !== null && r) { s += (p.v - r) / r * 100; n++ } }); return n ? +(s / n).toFixed(1) : null }
    const dsRef = m.ds_refs?.[0]?.y; const dsFlat = ds && !ds.length && dsRef && live ? live.map(p => ({ t: p.t, v: dsRef })) : ds
    const ph = e.kind === 'pump' ? pumpPhases(e, nowMs, f, nowMs) : null
    let pump: any = null
    if (e.pump) { const c = curveOf(e.pump); const pts: { q: number; h: number; t: number }[] = []
      for (let t = from; t <= to; t += Math.max(900e3, (to - from) / 96)) { const qv = eqValue(e, 'q', 'live', t, f, nowMs, calc); const hv = eqValue(e, 'h', 'live', t, f, nowMs, calc); if (qv && hv) pts.push({ q: +qv.toFixed(0), h: +hv.toFixed(1), t }) }
      const curve = Array.from({ length: 27 }, (_, k) => { const ql = e.pump!.max_lpm * k / 26; const qs = ql / 60; return { q: +ql.toFixed(0), h: +c.H(qs).toFixed(2), hm: +(c.H(qs) * 110 / 108).toFixed(2), eta: +c.eta(qs).toFixed(1), kw: c.kw(qs) === null ? null : +c.kw(qs)!.toFixed(2) } })
      const lq = eqValue(e, 'q', 'live', nowMs, f, nowMs, calc); const lh = eqValue(e, 'h', 'live', nowMs, f, nowMs, calc)
      pump = { ...e.pump, a: c.a, b: +c.b.toFixed(5), qd_ls: +c.qd.toFixed(3), curve, points: pts, now: lq && lh ? { q: Math.round(lq), h: +lh.toFixed(1), pct: Math.round(lq / e.pump.duty_lpm * 100) } : null, eff_flag: !!(flags().eff_flag || {})[e.ulb] } }
    return HttpResponse.json({ equip: { ...e, kind_label: KIND_LABEL[e.kind] }, measure: m, agg, agg_label: AGG_LABEL[agg], from, to, live, sim, ds: dsFlat, calc,
      sim_reason: simAvail ? null : m.sim === 'proposed' ? 'Not available – not in the hydraulic model. Turn on “Calculated expected values (Proposed)” in Demo controls.' : (m.sim_note || 'Not available – not in the hydraulic model'),
      ds_reason: dsFlat ? null : e.status === 'Datasheet awaited' ? 'Datasheet awaited' : 'Not available – no rated value or curve for this measure',
      live_reason: live ? null : 'Not available – no tag for this value in the project tag sheet',
      sources: { live: m.live ? `Tags: ${e.tags.join(', ')}` : null, sim: simAvail ? (m.sim === 'model' ? `Model ${SIM_RUN(e.ulb).model} · run ${SIM_RUN(e.ulb).run}` : `Calculated, not simulated (Proposed): ${m.sim_note}`) : null, ds: dsFlat ? e.src : null },
      deviation: { live_vs_ds: dev(live, dsFlat), live_vs_sim: dev(live, sim) }, phases: ph ? { ...ph, ...f36(ph.V, ph.I, ph.pf), u_v: unb(ph.V), u_i: unb(ph.I), at: new Date(nowMs).toISOString() } : null, pump, alerts: eqAlerts(e.id), motor: MOTOR })
  }),
  http.get('*/admin/wms/datasheets', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const db = getDB() as any; const edits = db.records.pump_curves || {}
    return HttpResponse.json({ pumps: PUMP_DS.map(p => ({ ...p, ...(edits[p.row] || {}), edited: !!edits[p.row] })), equipment: EQUIPMENT.filter(e => e.kind !== 'pump').map(e => ({ id: e.id, ulb: e.ulb, kind: KIND_LABEL[e.kind], name: e.name, make: e.make, rated: e.rated, src: e.src, status: e.status })), awaited: AWAITED, eff_flag: flags().eff_flag || {}, motor: MOTOR,
      can_edit: ['SA', 'PA', 'DE'].includes(u.role) })
  }),
  http.put('*/admin/wms/datasheets/:row', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA', 'DE'].includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin, Project Admin and Design Engineer edit pump curves.')
    const b = (await request.json()) as Record<string, number>; const p = PUMP_DS.find(x => x.row === +String(params.row)); if (!p) return sendError('NOT_FOUND', 'Pump not found.')
    if (!(b.shutoff_m > b.head_m)) return sendError('VALIDATION', 'Shut-off head must be above the duty head.', { field: 'shutoff_m' })
    if (!(b.duty_lpm > 0)) return sendError('VALIDATION', 'Duty flow must be above 0 (F-34: Q_d = 0 is not computed).', { field: 'duty_lpm' })
    const db = getDB() as any; db.records.pump_curves = { ...(db.records.pump_curves || {}), [p.row]: b }
    audit(u, 'pump_curve_edit', 'pump_curve', `${p.ulb} ${p.type}: shut-off ${b.shutoff_m} m, duty ${b.duty_lpm} LPM at ${b.head_m} m, max ${b.max_lpm} LPM`); persist()
    return HttpResponse.json({ ok: true })
  }),
  http.post('*/admin/wms/datasheets/eff-flag', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const b = (await request.json()) as { ulb: string; on: boolean }; const has = EQUIPMENT.some(e => e.ulb === b.ulb && e.kind === 'pump' && e.status === 'Curve saved')
    if (b.on && !has) return sendError('VALIDATION', 'The efficiency flag goes on only where a pump curve is saved (M5-10).')
    const fl = flags(); fl.eff_flag = { ...(fl.eff_flag || {}), [b.ulb]: b.on }; if (u) audit(u, 'efficiency_flag', 'feature_flag', `${b.ulb} ${b.on ? 'on' : 'off'}`); persist()
    return HttpResponse.json({ eff_flag: fl.eff_flag })
  }),
]
export { instById }
