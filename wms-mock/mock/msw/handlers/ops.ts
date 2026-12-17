// Water balance / NRW (SRS-M5, TP-11..19) and alarms (SRS-M6, TP-22/38/39).
// SRS v1.3 paths where they exist: /admin/wms/balances (Proposed), /alarm-rules, /alarms/{id}/acknowledge|close, /calibrations.
// Other paths are mock paths (OP-36).
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { homeUlb } from '../util'
import { sendError, currentUser, scopeIds, scopeMatch } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import type { StaffUser } from '../../seed/users'
import { costRate } from '../../seed/cfg'
import { remapText } from '../../master'
import { ops, dmaWeeks, ulbWeek, subDmaBalance, mnf, TANKS, tankNow, tankLevel24h, PERIOD, COST_RATE, COMPLETENESS_MIN, APPARENT_RATE, escalation, stateOf, limitsText, KIND_LABEL, lostVolume, typeCategory, LOSS_TYPES, nameFor,
  type Rule, type Alarm, type LossEvent } from '../../seed/ops'

export const org = () => getDB().org
export const ulbOf = (id: string | null): string | null => { let n = org().find(x => x.id === id); while (n && n.kind !== 'ulb') n = org().find(x => x.id === n!.parent_id); return n?.id || null }
/** ULB from ?ulb= when in scope, else the user's first ULB (SA/PA/MG: Jhansi). */
export function ulbFor(u: StaffUser, q: URLSearchParams) {
  const ids = scopeIds(u); const want = q.get('ulb'); const wide = u.scope.includes('prj_ump') && ids.has(want || '')
  if (want && (wide || ids.has(want) || u.scope.some(s => ulbOf(s) === want))) return want
  return homeUlb(u)
}
export const seesNode = (u: StaffUser, id: string | null, ulb: string) => { const ids = scopeIds(u); return ids.has(ulb) || (!!id && ids.has(id)) }
const can = (u: StaffUser, roles: string[]) => roles.includes(u.role)
/** D-120: alarm rules can also be changed by a user given settings access. */
const canRules = (u: StaffUser) => can(u, ['SA', 'PA', 'DE', 'UA']) || !!(u as any).settings_grant
const NRW_FIELDS = ['nrw', 'nrw_pct', 'real', 'apparent', 'loss_cost_day', 'vs_target']
/** SRS-M5-007: NRW volumes, % and loss cost removed for the Viewer in API responses too. */
const stripNrw = (u: StaffUser, o: any) => { if (u.role !== 'VW') return o; const c = { ...o }; NRW_FIELDS.forEach(f => delete c[f]); return c }
const auth = (request: Request) => { const u = currentUser(request); return u }
const unauth = () => sendError('UNAUTHENTICATED', 'Sign in to continue.')
const fmtPri = (p: string) => p === 'P1' ? 'P1 · Critical' : p === 'P2' ? 'P2 · Warning' : p === 'P3' ? 'P3 · Advisory' : 'Low'

function alarmView(a: Alarm) {
  const esc = escalation(a); const st = stateOf(a); const ulb = a.ulb_id
  const events = [{ at: a.raised_at, what: `Raised · ${a.value}` }]
  esc.steps.forEach((s, i) => events.push({ at: new Date(Date.parse(s.at) + 60e3).toISOString(), what: i === 0 ? `${(esc.channels || []).filter(c => c !== 'SMS' || getDB().flags.sms_enabled).join(' + ')} sent to ${nameFor(ulb, s.role)} (${s.role} on shift)` : `Escalated to ${nameFor(ulb, s.role)} (${s.role}) · not acknowledged in ${Math.round((Date.parse(s.at) - Date.parse(a.raised_at)) / 60e3)} min` }))
  if (a.ack_at) events.push({ at: a.ack_at, what: 'Acknowledged' + (a.ack_note ? ` · “${a.ack_note}”` : ''), who: a.ack_by } as any)
  if (a.cleared_at) events.push({ at: a.cleared_at, what: 'Condition cleared (back inside limit + deadband)' })
  if (a.closed_at) events.push({ at: a.closed_at, what: 'Closed' + (a.close_note ? ` · “${a.close_note}”` : ''), who: a.closed_by } as any)
  a.events.forEach(e => events.push(e as any))
  events.sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
  // Tag IDs shown under their current ID from the master register (D-41); the received value is untouched (SEC-19).
  return { ...a, tag: remapText(a.tag), rule: remapText(a.rule), state: st, priority_label: fmtPri(a.priority), escalation_level: esc.level, events }
}

ON_APPROVE.alarm_rule = a => { const r = ops().rules.find(x => x.id === a.entity_id); if (!r) return
  if (a.payload) { r.params = a.payload.params; r.priority = a.payload.priority; r.schedule = a.payload.schedule || r.schedule; if (a.payload.name) r.name = a.payload.name }
  else for (const d of a.diff) { const v = parseFloat(d.after); if (d.field === 'threshold_low' || d.field === 'low_limit') r.params.limit = v; if (d.field === 'delay_s') r.params.on_delay = v; if (d.field === 'band_low') r.params.L = v }
  r.version = r.state === 'pending' && r.history.length === 0 && a.payload?.isNew ? 1 : r.version + 1; r.state = 'active'; r.pending_request = undefined; r.updated_at = new Date(now()).toISOString(); r.updated_by = a.maker_name
  r.history.unshift({ version: r.version, at: r.updated_at, by: a.maker_name, note: `Approved ${a.id}` }); persist() }
ON_APPROVE.alarm_limit = ON_APPROVE.alarm_rule
ON_REJECT.alarm_rule = a => { const r = ops().rules.find(x => x.id === a.entity_id); if (!r) return; if (a.payload?.isNew) ops().rules.splice(ops().rules.indexOf(r), 1); else { r.state = 'active'; r.pending_request = undefined } persist() }
ON_REJECT.alarm_limit = ON_REJECT.alarm_rule
ON_APPROVE.calibration = a => { const s = ops().sensors.find(x => x.id === a.entity_id); if (!s) return; s.last = a.payload.date; const d = new Date(a.payload.date); d.setUTCMonth(d.getUTCMonth() + (a.payload.interval_months || 12)); s.due = d.toISOString().slice(0, 10); s.cert = a.payload.cert; s.pending_request = undefined; persist() }
ON_REJECT.calibration = a => { const s = ops().sensors.find(x => x.id === a.entity_id); if (s) { s.pending_request = undefined; persist() } }

function validateRule(kind: string, p: any): string | null {
  const num = (v: any) => v !== '' && v !== null && v !== undefined && !isNaN(Number(v))
  if (['threshold', 'tank'].includes(kind)) { if (!num(p.deadband) || Number(p.deadband) < 0) return 'Deadband must be 0 or more.'; if (!Number.isInteger(Number(p.on_delay)) || !Number.isInteger(Number(p.off_delay)) || p.on_delay < 0 || p.off_delay < 0) return 'Delays are whole seconds, 0 or more.' }
  if (kind === 'threshold' && !num(p.limit)) return 'Enter a limit.'
  if (kind === 'tank') { const b = ['LL', 'L', 'H', 'HH'].map(k => Number(p[k])); if (b.some(x => isNaN(x) || x < 0 || x > 100)) return 'Bands are 0–100 %.'; if (!(b[0] < b[1] && b[1] < b[2] && b[2] <= b[3])) return 'Bands must rise: LL < L < H ≤ HH.' }
  if (kind === 'burst' && (!num(p.flow_pct) || !num(p.p_drop) || !num(p.window_min) || p.window_min <= 0)) return 'Enter flow rise, pressure drop and window.'
  if (kind === 'days_to_empty' && (!num(p.hours) || p.hours <= 0)) return 'Hours must be more than 0.'
  if (kind === 'stale' && (!Number.isInteger(Number(p.intervals)) || p.intervals < 1)) return 'Missed intervals must be 1 or more.'
  return null
}

export const opsHandlers = [
  // v1.8 (W-01, M8-12): header data-age badges and the alarm bell. Unacknowledged open alarms in the user's whole scope by priority,
  // SCADA data time (live feed) and the smart-meter batch time (daily, 06:00 IST).
  http.get('*/admin/wms/shell-status', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const ids = scopeIds(u)
    const open = ops().alarms.filter(a => (ids.has(a.ulb_id) || (!!a.dma_id && ids.has(a.dma_id))) && stateOf(a) === 'open')
    const t = now(); const ist = t + 19800e3; const d0 = ist - (ist % 86400e3); let mt = d0 + 6 * 3600e3 - 19800e3; if (mt > t) mt -= 86400e3
    return HttpResponse.json({ scada_at: new Date(t - 40e3).toISOString(), meter_at: new Date(mt).toISOString(),
      alarms: { p1: open.filter(a => a.priority === 'P1').length, p2: open.filter(a => a.priority === 'P2').length, p3: open.filter(a => a.priority === 'P3').length } })
  }),
  // ------------------------------------------------------------------ water balance
  http.get('*/admin/wms/balances', ({ request }) => {
    const u = auth(request); if (!u) return unauth()
    if (u.role === 'SUP' || u.role === 'CO') return sendError('FORBIDDEN', 'Your role has no access to water balance.')
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u, q); const st = ops(); const rate = costRate(ulb); const target = st.target[ulb] ?? 20
    const dma = q.get('dma')
    if (dma) {
      const w = dmaWeeks()[dma]; if (!w) return sendError('NOT_FOUND', 'DMA not found.')
      if (!seesNode(u, dma, w.ulb_id)) return sendError('FORBIDDEN', 'This DMA is outside your scope.')
      const versions = w.days.filter(d => d.version > 1).map(d => ({ day: d.day, versions: [{ version: 1, computed_at: d.day === '2026-12-06' ? '2026-12-07T04:30:00.000Z' : '', state: 'superseded', note: 'Cutoff 10:00 IST d+1' }, { version: 2, computed_at: '2026-12-08T00:35:00.000Z', state: 'current', note: 'Late meter push 08-12 06:00 (214 meters)' }] }))
      const body = { period: PERIOD, target, rate, completeness_min: COMPLETENESS_MIN, apparent_rate: APPARENT_RATE, ...w, days: w.days.map(d => stripNrw(u, { ...d, nrw: d.siv === null ? null : d.siv - d.billed, nrw_pct: d.siv ? +((d.siv - d.billed) / d.siv * 100).toFixed(1) : null })),
        loss_cost_day: rate && w.nrw !== null ? Math.round((w.nrw / 7) * rate) : null, versions, nrw_hidden: u.role === 'VW' }
      return HttpResponse.json(stripNrw(u, body))
    }
    const rows = Object.values(dmaWeeks()).filter(w => w.ulb_id === ulb && seesNode(u, w.dma_id, ulb)).map(w => stripNrw(u, { dma_id: w.dma_id, code: w.code, name: w.name, siv: w.siv, billed: w.billed, nrw: w.nrw, nrw_pct: w.nrw_pct, vs_target: w.nrw_pct === null ? null : +(w.nrw_pct - target).toFixed(1), reporting_pct: w.reporting_pct, complete: w.complete, inlet: w.inlet, trend: w.trend, excluded_days: w.excluded_days }))
    const k = ulbWeek(ulb)
    return HttpResponse.json(stripNrw(u, { period: PERIOD, ulb_id: ulb, ulb_name: org().find(n => n.id === ulb)?.name, target, rate, nrw_pct: k.pct, prev_pct: k.prev_pct, real: k.real_per_day, loss_cost_day: rate ? Math.round(k.real_per_day * rate) : null, dmas: k.dmas, complete: k.complete, trend: u.role === 'VW' ? [] : k.trend, data: rows, can_set_target: can(u, ['SA', 'PA']), nrw_hidden: u.role === 'VW' }))
  }),
  http.get('*/admin/wms/balances/:id/versions', ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); const [dma, day] = String(params.id).split('@'); const w = dmaWeeks()[dma]; if (!w) return sendError('NOT_FOUND', 'Balance not found.')
    const d = w.days.find(x => x.day === day) || w.days[0]
    return HttpResponse.json({ data: Array.from({ length: d.version }, (_, i) => ({ version: i + 1, state: i + 1 === d.version ? 'current' : 'superseded' })) })
  }),
  http.put('*/admin/wms/nrw-target', async ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA'])) return sendError('FORBIDDEN', 'Only Super Admin or Project Admin sets the NRW target (SRS-M5-008, OP-39).')
    const b = await request.json().catch(() => ({})) as any; const v = Number(b.target)
    if (!(v > 0 && v < 100)) return sendError('VALIDATION', 'Target must be between 0 and 100 %.')
    const old = ops().target[b.ulb]; ops().target[b.ulb] = v; audit(u, 'nrw_target_changed', 'nrw_target', `${b.ulb} ${old} % → ${v} %`); persist()
    return HttpResponse.json({ target: v })
  }),
  http.get('*/admin/wms/sub-dma-balances', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const dma = new URL(request.url).searchParams.get('dma') || 'dma_jhs_03'; const w = dmaWeeks()[dma]
    if (!w) return sendError('NOT_FOUND', 'DMA not found.'); if (!seesNode(u, dma, w.ulb_id)) return sendError('FORBIDDEN', 'This DMA is outside your scope.')
    return HttpResponse.json({ period: PERIOD, dma: { id: dma, code: w.code, name: w.name }, data: subDmaBalance(dma).map(s => stripNrw(u, s)) })
  }),
  http.get('*/admin/wms/mnf', ({ request }) => {
    const INTERMITTENT: Record<string, [number, number][]> = { dma_brl_02: [[5, 9], [17, 21]] }
    const u = auth(request); if (!u) return unauth(); if (u.role === 'VW') return sendError('FORBIDDEN', 'Minimum night flow is hidden for the Viewer role (OP-ACC-02).')
    const q = new URL(request.url).searchParams; const dma = q.get('dma') || 'dma_jhs_03'; const w = dmaWeeks()[dma]; if (!w) return sendError('NOT_FOUND', 'DMA not found.')
    if (!seesNode(u, dma, w.ulb_id)) return sendError('FORBIDDEN', 'This DMA is outside your scope.')
    const win = ops().mnf_window[w.ulb_id] || { from: 2, to: 4 }; const r = mnf(dma, win)
    if (!r) return HttpResponse.json({ dma: { id: dma, code: w.code, name: w.name }, unavailable: 'No inlet flow meter: MNF cannot be computed for this DMA.' })
    // F-11 edge case: intermittent supply with the supply off in the night window → MNF not applicable, never 0.
    if (INTERMITTENT[dma]) return HttpResponse.json({ ...r, mnf: null, net: null, real_losses_day: null, nights: r.nights.map(n => ({ ...n, mnf: null })), hourly: r.hourly.map(x => ({ ...x, v: INTERMITTENT[dma].some(([a, b]) => x.hour >= a && x.hour < b) ? x.v : 0 })), not_applicable: `N/A – supply off: ${w.code} is supplied ${INTERMITTENT[dma].map(([a, b]) => `${String(a).padStart(2, '0')}:00–${String(b).padStart(2, '0')}:00`).join(' and ')} IST, so there is no flow in the night window. MNF is not applicable, never 0 (F-11).`, dma: { id: dma, code: w.code, name: w.name }, can_edit_window: can(u, ['SA', 'PA', 'UA', 'DE']) })
    return HttpResponse.json({ ...r, dma: { id: dma, code: w.code, name: w.name }, can_edit_window: can(u, ['SA', 'PA', 'UA', 'DE']) })
  }),
  http.put('*/admin/wms/mnf-window', async ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA', 'UA', 'DE'])) return sendError('FORBIDDEN', 'Your role cannot change the night window.')
    const b = await request.json().catch(() => ({})) as any; const from = Number(b.from), to = Number(b.to)
    if (!(from >= 0 && to <= 6 && to - from >= 1)) return sendError('VALIDATION', 'Night window must be at least 1 hour between 00:00 and 06:00.')
    ops().mnf_window[b.ulb] = { from, to }; audit(u, 'mnf_window_changed', 'setting', `${b.ulb} ${from}:00–${to}:00`); persist(); return HttpResponse.json({ ok: true })
  }),
  // ------------------------------------------------------------------ loss events
  http.get('*/admin/wms/loss-events', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (u.role === 'VW') return sendError('FORBIDDEN', 'Loss events are hidden for the Viewer role.')
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u, q); const rate = costRate(ulb)
    const rows = ops().loss.filter(e => e.ulb_id === ulb && seesNode(u, e.dma_id, ulb) && scopeMatch(q, { dma_id: e.dma_id, sub_dma_id: (e as any).sub_dma_id }, true)).map(e => { const lv = lostVolume(e); return { ...e, lost: lv, cost: rate ? Math.round(lv.m3 * rate) : null, dma_code: dmaWeeks()[e.dma_id]?.code } })
    const byCat = LOSS_TYPES.map(t => ({ type: t, m3: rows.filter(r => r.type === t && r.status === 'closed').reduce((a, r) => a + r.lost.m3, 0), n: rows.filter(r => r.type === t).length }))
    return HttpResponse.json({ data: rows, rate, by_type: byCat, can_edit: can(u, ['SA', 'PA', 'UA', 'CR', 'DE']), types: LOSS_TYPES })
  }),
  http.get('*/admin/wms/loss-events/:id', ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); if (u.role === 'VW') return sendError('FORBIDDEN', 'Loss events are hidden for the Viewer role.')
    const e = ops().loss.find(x => x.id === params.id); if (!e) return sendError('NOT_FOUND', 'Loss event not found.'); if (!seesNode(u, e.dma_id, e.ulb_id)) return sendError('FORBIDDEN', 'This event is outside your scope.')
    const rate = costRate(e.ulb_id); const lv = lostVolume(e); const w = dmaWeeks()[e.dma_id]
    const t0 = Date.parse(e.detected_at) - 4 * 3600e3; const series = Array.from({ length: 41 }, (_, i) => { const t = t0 + i * 15 * 60e3; const on = t >= Date.parse(e.detected_at) && t < (e.isolated_at ? Date.parse(e.isolated_at) : now())
      return { t: new Date(t).toISOString(), flow: Math.round(180 + Math.sin(i / 6) * 60 + (on ? e.excess_m3h * 4 : 0)), base: Math.round(180 + Math.sin(i / 6) * 60) /* same-hour 7-day baseline */, pressure: +(8.5 - (on ? 4.1 : 0) + Math.cos(i / 5) * 0.6).toFixed(1) } })
    return HttpResponse.json({ ...e, lost: lv, cost: rate ? Math.round(lv.m3 * rate) : null, rate, dma_code: w?.code, dma_name: w?.name, series, can_edit: can(u, ['SA', 'PA', 'UA', 'CR', 'DE']), types: LOSS_TYPES })
  }),
  http.post('*/admin/wms/loss-events', async ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA', 'UA', 'CR', 'DE'])) return sendError('FORBIDDEN', 'Your role cannot record loss events.')
    const b = await request.json().catch(() => ({})) as any
    if (!b.dma_id || !dmaWeeks()[b.dma_id]) return sendError('VALIDATION', 'Pick a DMA.'); if (!LOSS_TYPES.includes(b.type)) return sendError('VALIDATION', 'Pick a type.')
    if (!seesNode(u, b.dma_id, ulbOf(b.dma_id)!)) return sendError('FORBIDDEN', 'This DMA is outside your scope.')
    const det = b.detected_at ? new Date(b.detected_at).toISOString() : new Date(now()).toISOString(); if (Date.parse(det) > now() + 60e3) return sendError('VALIDATION', 'Detection time cannot be in the future.')
    const st = ops(); const n = 413 + st.loss.filter(x => x.id.startsWith('LE-JHS-04') && +x.id.slice(-4) >= 413).length
    const e: LossEvent = { id: (ulbOf(b.dma_id) === 'ulb_jhs' ? 'LE-JHS-' : 'LE-' + ulbOf(b.dma_id)!.slice(4).toUpperCase() + '-') + String(n).padStart(4, '0'), ulb_id: ulbOf(b.dma_id)!, dma_id: b.dma_id, type: b.type, category: typeCategory(b.type), detected_at: det, source: b.source || 'Manual entry', location: b.location || '—',
      excess_m3h: Math.max(0, Number(b.excess_m3h) || 0), status: 'open', linked: b.linked || [], events: [{ at: new Date(now()).toISOString(), what: 'Created', who: `${u.name} (${u.role})` }], created_by: u.name }
    st.loss.unshift(e); audit(u, 'loss_event_created', 'loss_event', e.id); persist(); return HttpResponse.json({ loss_event: e }, { status: 201 })
  }),
  http.patch('*/admin/wms/loss-events/:id', async ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA', 'UA', 'CR', 'DE'])) return sendError('FORBIDDEN', 'Your role cannot change loss events.')
    const e = ops().loss.find(x => x.id === params.id); if (!e) return sendError('NOT_FOUND', 'Loss event not found.'); if (e.status === 'closed') return sendError('CONFLICT', 'Closed events are read-only.')
    const b = await request.json().catch(() => ({})) as any
    if (b.type && b.type !== e.type) { if (!LOSS_TYPES.includes(b.type)) return sendError('VALIDATION', 'Unknown type.'); e.events.push({ at: new Date(now()).toISOString(), what: `Category changed ${e.type} → ${b.type}`, who: `${u.name} (${u.role})` }); e.type = b.type; e.category = typeCategory(b.type) }
    if (b.isolated_at) { const t = Date.parse(b.isolated_at); if (t < Date.parse(e.detected_at) || t > now() + 60e3) return sendError('VALIDATION', 'Isolation time must be after detection and not in the future.'); e.isolated_at = new Date(t).toISOString(); e.events.push({ at: e.isolated_at, what: 'Isolated on site', who: `${u.name} (${u.role})` }) }
    if (b.status === 'repair_pending') { e.status = 'repair_pending'; e.events.push({ at: new Date(now()).toISOString(), what: 'Marked repair pending', who: `${u.name} (${u.role})` }) }
    audit(u, 'loss_event_updated', 'loss_event', e.id); persist(); return HttpResponse.json({ loss_event: e })
  }),
  http.post('*/admin/wms/loss-events/:id/close', async ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA', 'UA', 'CR', 'DE'])) return sendError('FORBIDDEN', 'Your role cannot close loss events.')
    const e = ops().loss.find(x => x.id === params.id); if (!e) return sendError('NOT_FOUND', 'Loss event not found.'); if (e.status === 'closed') return sendError('CONFLICT', 'Already closed.')
    const b = await request.json().catch(() => ({})) as any
    if (!b.note?.trim()) return sendError('VALIDATION', 'Add a closing note (what was repaired).')
    if (e.type === 'Unknown' && !b.type) return sendError('VALIDATION', 'Pick a category before closing (TP-17): burst, leak, theft, meter error or unknown.')
    if (b.type) { e.type = b.type; e.category = typeCategory(b.type) }
    if (!e.isolated_at) e.isolated_at = new Date(now()).toISOString()
    e.closed_at = new Date(now()).toISOString(); e.status = 'closed'; e.note = b.note; const lv = lostVolume(e)
    e.events.push({ at: e.closed_at, what: `Closed · ${b.note} · lost volume ${lv.m3} m³ recorded`, who: `${u.name} (${u.role})` })
    audit(u, 'loss_event_closed', 'loss_event', `${e.id} · ${lv.m3} m³`); persist(); return HttpResponse.json({ loss_event: e, lost: lv })
  }),
  // ------------------------------------------------------------------ tanks
  http.get('*/admin/wms/tanks', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const q = new URL(request.url).searchParams; const ulb = ulbFor(u, q); const st = ops()
    const rows = TANKS.filter(t => t.ulb_id === ulb && seesNode(u, t.dma_id, ulb)).map(t => { const v = tankNow(t); return { ...v, alert: v.hours_to_empty !== null && v.hours_to_empty < st.dte_hours, dma_code: dmaWeeks()[t.dma_id]?.code } })
    const sel = q.get('tank'); const tk = TANKS.find(t => t.id === (sel || rows[0]?.id))
    return HttpResponse.json({ data: rows, dte_hours: st.dte_hours, as_of: new Date(now()).toISOString(), level24h: tk ? { id: tk.id, name: tk.name, L: tk.L, LL: tk.LL, points: tankLevel24h(tk) } : null })
  }),
  // ------------------------------------------------------------------ alarms
  http.get('*/admin/wms/alarms', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (u.role === 'CO') return sendError('FORBIDDEN', 'No access.')
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u, q)
    const all = ops().alarms.filter(a => a.ulb_id === ulb && seesNode(u, a.dma_id, ulb) && scopeMatch(q, { dma_id: a.dma_id, sub_dma_id: (a as any).sub_dma_id }, true)).map(alarmView)
    const todayStart = Date.parse('2026-12-08T18:30:00.000Z') + Math.floor((now() - Date.parse('2026-12-08T18:30:00.000Z')) / 86400e3) * 86400e3
    const acked = all.filter(a => a.ack_at && Date.parse(a.ack_at) >= todayStart); const mtta = acked.length ? Math.round(acked.reduce((s, a) => s + (Date.parse(a.ack_at!) - Date.parse(a.raised_at)), 0) / acked.length / 60e3) : null
    return HttpResponse.json({ data: all, ulb_id: ulb, updated_at: new Date(now()).toISOString(), kpi: { p1_open: all.filter(a => a.priority === 'P1' && a.state === 'open').length, p2_open: all.filter(a => a.priority === 'P2' && a.state === 'open').length, acknowledged: all.filter(a => a.state === 'acknowledged').length, mtta_min: mtta, today: all.filter(a => Date.parse(a.raised_at) >= todayStart).length },
      can_act: can(u, ['SA', 'PA', 'UA', 'CR']), sms_enabled: getDB().flags.sms_enabled })
  }),
  http.get('*/admin/wms/alarms/:id', ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); const a = ops().alarms.find(x => x.id === params.id); if (!a) return sendError('NOT_FOUND', 'Alarm not found.')
    if (!seesNode(u, a.dma_id, a.ulb_id)) return sendError('FORBIDDEN', 'This alarm is outside your scope.')
    const r = ops().rules.find(x => x.id === a.rule_id); const m = (ops().matrix[a.ulb_id] || []).find(x => x.priority === a.priority)
    return HttpResponse.json({ ...alarmView(a), rule_detail: r ? { id: r.id, name: r.name, kind: KIND_LABEL[r.kind], limits: limitsText(r), params: r.params, version: r.version } : null, escalation_row: m, can_act: can(u, ['SA', 'PA', 'UA', 'CR']) })
  }),
  http.post('*/admin/wms/alarms/:id/:action', async ({ request, params }) => {
    await delay(200)
    const u = auth(request); if (!u) return unauth(); const a = ops().alarms.find(x => x.id === params.id); if (!a) return sendError('NOT_FOUND', 'Alarm not found.')
    if (!seesNode(u, a.dma_id, a.ulb_id)) return sendError('FORBIDDEN', 'This alarm is outside your scope.')
    if (!can(u, ['SA', 'PA', 'UA', 'CR'])) return sendError('FORBIDDEN', u.role === 'FE' ? 'Field Engineers view alarms but cannot acknowledge or close them (AR-06).' : 'Your role cannot acknowledge or close alarms.', { rule: 'AR-06' })
    const b = await request.json().catch(() => ({})) as any; const who = `${u.name} (${u.role})`; const t = new Date(now()).toISOString()
    if (params.action === 'acknowledge') { if (a.closed_at) return sendError('CONFLICT', 'Alarm already closed.'); if (a.ack_at) return sendError('CONFLICT', `Already acknowledged by ${a.ack_by}.`); a.ack_at = t; a.ack_by = who; a.ack_note = b.note || undefined; audit(u, 'alarm_acknowledged', 'alarm', a.id) }
    else if (params.action === 'close') {
      if (a.closed_at) return sendError('CONFLICT', 'Alarm already closed.')
      if (a.condition_active) return sendError('CONFLICT', 'The condition is still present, so the alarm cannot close (SRS-M6-003). It can close once the value is back inside the limit.', { reason: 'condition_active' })
      if (!b.note?.trim()) return sendError('VALIDATION', 'Add a closing note.')
      if (!a.ack_at) { a.ack_at = t; a.ack_by = who } a.closed_at = t; a.closed_by = who; a.close_note = b.note; audit(u, 'alarm_closed', 'alarm', a.id)
    } else if (params.action === 'report-fault') { a.events.push({ at: t, what: 'Field fault reported' + (b.note ? ` · ${b.note}` : ''), who } as any); audit(u, 'field_fault_reported', 'alarm', a.id) }
    else return sendError('NOT_FOUND', 'Unknown action.')
    persist(); return HttpResponse.json({ alarm: alarmView(a) })
  }),
  // ------------------------------------------------------------------ alarm rules
  http.get('*/admin/wms/alarm-rules', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const q = new URL(request.url).searchParams; const ulb = ulbFor(u, q)
    const rows = ops().rules.filter(r => r.ulb_id === ulb && seesNode(u, r.dma_id, ulb)).map(r => ({ ...r, tag: remapText(r.tag || ''), target: remapText(r.target || ''), kind_label: KIND_LABEL[r.kind], limits: limitsText(r) }))
    return HttpResponse.json({ data: rows, ulb_id: ulb, can_edit: canRules(u) })
  }),
  http.get('*/admin/wms/alarm-rules/:id', ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); const r = ops().rules.find(x => x.id === params.id); if (!r) return sendError('NOT_FOUND', 'Rule not found.')
    if (!seesNode(u, r.dma_id, r.ulb_id)) return sendError('FORBIDDEN', 'This rule is outside your scope.')
    return HttpResponse.json({ ...r, kind_label: KIND_LABEL[r.kind], limits: limitsText(r), can_edit: canRules(u) })
  }),
  http.post('*/admin/wms/alarm-rules', async ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (!canRules(u)) return sendError('FORBIDDEN', 'Your role cannot create alarm rules.')
    const b = await request.json().catch(() => ({})) as any; if (!b.name?.trim() || !b.tag?.trim()) return sendError('VALIDATION', 'Name and tag are required.')
    const err = validateRule(b.kind, b.params || {}); if (err) return sendError('VALIDATION', err)
    const ulb = b.ulb_id || ulbFor(u, new URLSearchParams()); const id = `AR-${ulb.slice(4).toUpperCase()}-N${String(ops().rules.length + 1).padStart(3, '0')}`
    const r: Rule = { id, ulb_id: ulb, name: b.name, target: b.target || b.tag, tag: b.tag, dma_id: b.dma_id || null, kind: b.kind, priority: b.priority, version: 1, state: 'pending', params: b.params, schedule: b.schedule || 'Always', updated_at: new Date(now()).toISOString(), updated_by: u.name, history: [] }
    ops().rules.unshift(r)
    const res = makerChecker(u, 'alarm_rule', `New alarm rule: ${r.name} (${r.target})`, 'alarm_rule', id, ulb, [{ field: 'rule', before: '—', after: `${KIND_LABEL[r.kind]} · ${limitsText(r)} · ${r.priority}` }], { params: r.params, priority: r.priority, schedule: r.schedule, isNew: true })
    const j = await res.clone().json(); r.pending_request = j.approval_request.id; persist(); return res
  }),
  http.put('*/admin/wms/alarm-rules/:id', async ({ request, params }) => {
    const u = auth(request); if (!u) return unauth(); if (!canRules(u)) return sendError('FORBIDDEN', 'Your role cannot change alarm rules.')
    const r = ops().rules.find(x => x.id === params.id); if (!r) return sendError('NOT_FOUND', 'Rule not found.'); if (!seesNode(u, r.dma_id, r.ulb_id)) return sendError('FORBIDDEN', 'This rule is outside your scope.')
    if (r.state === 'pending') return sendError('CONFLICT', `A change to this rule is already waiting for approval (${r.pending_request}).`)
    const b = await request.json().catch(() => ({})) as any; const err = validateRule(r.kind, { ...r.params, ...(b.params || {}) }); if (err) return sendError('VALIDATION', err)
    const before = { ...r, params: { ...r.params } }; const after = { ...r, params: { ...r.params, ...b.params } }
    const diff = Object.keys(after.params).filter(k => String(after.params[k]) !== String(before.params[k])).map(k => ({ field: k, before: String(before.params[k] ?? '—'), after: String(after.params[k]) }))
    if (b.priority && b.priority !== r.priority) diff.push({ field: 'priority', before: r.priority, after: b.priority }); if (b.schedule && b.schedule !== r.schedule) diff.push({ field: 'schedule', before: r.schedule, after: b.schedule })
    if (!diff.length) return sendError('VALIDATION', 'Nothing changed.')
    const res = makerChecker(u, 'alarm_rule', `Alarm rule: ${r.name} (${r.target}) v${r.version} → v${r.version + 1}`, 'alarm_rule', r.id, r.ulb_id, diff, { params: after.params, priority: b.priority || r.priority, schedule: b.schedule || r.schedule })
    const j = await res.clone().json(); r.state = 'pending'; r.pending_request = j.approval_request.id; persist(); return res
  }),
  // ------------------------------------------------------------------ escalation matrix + delivery log
  http.get('*/admin/wms/escalation-matrix', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const ulb = ulbFor(u, new URL(request.url).searchParams)
    return HttpResponse.json({ ulb_id: ulb, data: ops().matrix[ulb], sms_enabled: getDB().flags.sms_enabled, can_edit: can(u, ['SA', 'PA']) || (u.role === 'UA' && scopeIds(u).has(ulb)) })
  }),
  http.put('*/admin/wms/escalation-matrix', async ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const b = await request.json().catch(() => ({})) as any; const ulb = b.ulb_id
    if (!(can(u, ['SA', 'PA']) || (u.role === 'UA' && scopeIds(u).has(ulb)))) return sendError('FORBIDDEN', 'Super Admin and Project Admin edit all ULBs; ULB Admin edits their own ULB only (W-29).')
    for (const row of b.data || []) { let last = -1; for (const l of row.levels) { if (!(l.after_min >= 0) || l.after_min <= last) return sendError('VALIDATION', `${row.priority}: each level must come later than the one before.`); last = l.after_min } if (!row.channels?.length) return sendError('VALIDATION', `${row.priority}: pick at least one channel.`) }
    ops().matrix[ulb] = b.data; audit(u, 'escalation_matrix_changed', 'setting', ulb); persist(); return HttpResponse.json({ ok: true })
  }),
  http.get('*/admin/wms/notification-deliveries', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA', 'UA', 'CR'])) return sendError('FORBIDDEN', 'Your role cannot see the delivery log.')
    const ulb = ulbFor(u, new URL(request.url).searchParams); const sms = getDB().flags.sms_enabled; const rows: any[] = []
    for (const a of ops().alarms.filter(x => x.ulb_id === ulb && Date.parse(x.raised_at) > Date.parse('2026-12-08T18:30:00.000Z'))) {
      const e = escalation(a)
      e.steps.forEach((s, i) => { const who = `${nameFor(ulb, s.role)} (${s.role})`; const t = new Date(Date.parse(s.at) + 70e3).toISOString(); const ev = a.id + (i ? ' escalation' : '')
        for (const ch of e.channels || []) { if (ch === 'SMS' && !sms) { rows.push({ at: t, event: ev, recipient: who, channel: 'SMS', status: 'Not sent · SMS provider off (S-14)' }); continue }
          const f = (a.id.charCodeAt(a.id.length - 1) + i + ch.length) % 11 === 0; rows.push({ at: t, event: ev, recipient: who, channel: ch, status: f ? 'Failed · device unreachable, retried 3×' : ch === 'In-app' && a.ack_at ? `Read ${new Date(Date.parse(a.ack_at)).toISOString()}` : 'Delivered' }) } })
    }
    rows.push({ at: '2026-12-09T01:50:15.000Z', event: 'Outage notice DMA-02', recipient: '214 consumers', channel: 'App', status: 'Sent 214 / failed 3' })
    rows.sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
    return HttpResponse.json({ data: rows, sms_enabled: sms })
  }),
  // ------------------------------------------------------------------ calibrations (SRS-M4-031 Proposed paths)
  http.get('*/admin/wms/calibrations', ({ request }) => {
    const u = auth(request); if (!u) return unauth(); const ulb = ulbFor(u, new URL(request.url).searchParams); const st = ops(); const today = now()
    const rows = st.sensors.filter(s => s.ulb_id === ulb).map(s => { const d = Math.ceil((Date.parse(s.due + 'T00:00:00+05:30') - today) / 86400e3); return { ...s, days: d, status: s.pending_request ? 'pending' : d < 0 ? 'overdue' : d === 0 ? 'due' : d <= st.notice_days ? 'due_soon' : 'ok' } })
    return HttpResponse.json({ data: rows, notice_days: st.notice_days, due_count: rows.filter(r => r.days <= st.notice_days).length, can_edit: canRules(u) })
  }),
  http.post('*/admin/wms/calibrations', async ({ request }) => {
    const u = auth(request); if (!u) return unauth(); if (!can(u, ['SA', 'PA', 'DE', 'UA'])) return sendError('FORBIDDEN', 'Your role cannot record calibrations.')
    const b = await request.json().catch(() => ({})) as any; const s = ops().sensors.find(x => x.id === b.sensor_id); if (!s) return sendError('NOT_FOUND', 'Sensor not found.')
    if (s.pending_request) return sendError('CONFLICT', `A calibration for ${s.tag} is already waiting for approval (${s.pending_request}).`)
    if (!b.date || Date.parse(b.date) > now()) return sendError('VALIDATION', 'Calibration date is required and cannot be in the future.'); if (!b.cert?.trim()) return sendError('VALIDATION', 'Certificate number is required.')
    const res = makerChecker(u, 'calibration', `Calibration ${s.tag} · ${s.site}`, 'calibration', s.id, s.ulb_id, [{ field: 'last_calibrated', before: s.last, after: b.date }, { field: 'certificate', before: s.cert || '—', after: b.cert }], { date: b.date, cert: b.cert, interval_months: Number(b.interval_months) || 12 })
    const j = await res.clone().json(); s.pending_request = j.approval_request.id; persist(); return res
  }),
]
