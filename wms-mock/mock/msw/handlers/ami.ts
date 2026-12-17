// AMI + billing (SRS-M3 / SRS-TP-00x). Paths follow SRS v1.3; manual readings has no SRS path (OP-21).
import { http, HttpResponse, delay } from 'msw'
import { getDB } from '../../db'
import { persist, audit, now } from '../../db'
import { sendError, currentUser, paginate, scopeIds, canSeePersonal, maskName, scopeMatch } from '../util'
import { makerChecker, ON_APPROVE } from './governance'
import { consumers } from '../../seed/consumers'
import { meters, meterByEui, dailyUse, exceptions, ami, bills, CYCLES, isIssued, compute, slabsValid, type Tariff } from '../../seed/ami'

const inScope = (u: any, dma: string | null) => !dma || scopeIds(u).has(dma) || scopeIds(u).has('ulb_jhs')
const cname = (u: any, id: string | null) => { if (!id) return '—'; const c = consumers().find(x => x.id === id); return c ? (canSeePersonal(u) ? c.name : maskName(c.name)) : '—' }
const BILLING = ['SA', 'PA', 'UA']
const STEPS = ['Open', 'Consumption closed', 'Computed', 'Exceptions reviewed', 'Issued']

ON_APPROVE.manual_reading = a => { const st = ami(); const m = st.manual[a.entity_id]; if (m) m.status = 'approved'; persist() }
ON_APPROVE.tariff = a => { const st = ami(); const t = st.tariffs.find(x => x.id === a.entity_id); if (!t) return
  st.tariffs.filter(x => x.category === t.category && x.ulb_id === t.ulb_id && x.state === 'published').forEach(x => (x as any).state = 'retired'); t.state = 'published'; persist() }

export const amiHandlers = [
  http.get('*/admin/wms/meters/health', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ms = meters().filter(m => m.connection && inScope(u, m.dma_id))
    const issues = ms.filter(m => m.status === 'not_reporting' || m.status === 'faulty' || m.battery_v < 3.2).map((m, k) => ({ dev_eui: m.dev_eui, vendor: m.vendor, tamper: m.vendor === "Xylem" && k % 4 === 0, connection: m.connection, dma_id: m.dma_id, issue: m.status === 'not_reporting' ? (m.gateway === 'GW-JHS-09' ? 'Not reporting · gateway down' : 'Not reporting') : m.status === 'faulty' ? 'Faulty' : 'Low battery', since: m.last_read, battery_v: m.battery_v, gateway: m.gateway }))
    // M3-06: gateway status and late meter data. Demo controls › "Gateway GW-JHS-07 down" and "Late meter data" drive these.
    const force = getDB().flags.force || {}; const late = !!force.late_meter
    const gws = Array.from({ length: 12 }, (_, i) => { const id = 'GW-JHS-' + String(i + 1).padStart(2, '0'); const down = id === 'GW-JHS-09' || (id === 'GW-JHS-07' && !!force.gateway_down)
      return { id, site: ['Civil Lines OHT', 'Sipri Bazar', 'Lahargird CWR', 'Nai Basti', 'Sadar Bazar', 'Prem Nagar', 'Nandanpura', 'Pichhore', 'Gwalior Road', 'Medical College', 'Babina Road', 'Rani Mahal'][i], state: down ? 'down' : 'ok', meters: 820 + i * 37, last_packet: new Date(now() - (down ? (id === 'GW-JHS-07' ? 47 : 26 * 60) : 3 + i) * 60e3).toISOString() } })
    if (force.gateway_down) ms.filter(m => m.gateway === 'GW-JHS-07').slice(0, 6).forEach(m => issues.unshift({ dev_eui: m.dev_eui, vendor: m.vendor, tamper: false, connection: m.connection, dma_id: m.dma_id, issue: 'Not reporting · gateway down', since: new Date(now() - 47 * 60e3).toISOString(), battery_v: m.battery_v, gateway: 'GW-JHS-07' }))
    const dataTo = new Date(now() - (late ? 30.5 : 12.5) * 3600e3).toISOString()
    return HttpResponse.json({ not_reporting: ms.filter(m => m.status === 'not_reporting').length + (force.gateway_down ? 6 : 0), low_battery: ms.filter(m => m.battery_v < 3.2).length, events_today: 23, gateways_down: gws.filter(g => g.state === 'down').length, gateways: 12, gateway_list: gws,
      data_up_to: dataTo, late, expected_batch: '06:00 IST daily (vendor push)', issues,
      // PRD W-17 (D-123): meters in scope, reporting share and the daily reporting trend against the completeness threshold (F-04).
      total: ms.length, reporting: ms.filter(m => m.status !== 'not_reporting').length, completeness_min: 90,
      reporting_days: Array.from({ length: 14 }, (_, i) => { const t = now() - (13 - i) * 86400e3; const d = new Date(t + 19800e3); const dip = i === 6 ? 7 : late && i === 13 ? 9 : 0
        return { day: String(d.getUTCDate()).padStart(2, '0') + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'), pct: +(95.5 - dip + Math.sin(i * 1.7) * 1.6).toFixed(1) } }) })
  }),
  http.get('*/admin/wms/meters', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const q = new URL(request.url).searchParams; const s = (q.get('q') || '').toLowerCase(); const st = q.get('status'); const dma = q.get('dma')
    const all = meters().filter(m => inScope(u, m.dma_id))
    let rows = all; if (st) rows = rows.filter(m => m.status === st); if (dma) rows = rows.filter(m => m.dma_id === dma || m.sub_dma_id === dma)
    if (s) rows = rows.filter(m => (m.dev_eui + ' ' + m.serial + ' ' + (m.connection || '')).toLowerCase().includes(s))
    const page = paginate(rows, new URL(request.url)) as any
    page.data = page.data.map((m: any) => ({ ...m, consumer: cname(u, m.consumer_id) }))
    const cnt = (x: string) => all.filter(m => m.status === x).length
    return HttpResponse.json({ ...page, total_all: all.length, summary: { active: cnt('active'), not_reporting: cnt('not_reporting'), faulty: cnt('faulty'), in_store: cnt('in_store'), installed: cnt('installed'), commissioned: cnt('commissioned'), replaced: cnt('replaced'), retired: cnt('retired') }, masked: !canSeePersonal(u) })
  }),
  http.get('*/admin/wms/meters/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const m = meterByEui(String(params.id)); if (!m) return sendError('NOT_FOUND', 'Meter not found.')
    if (!inScope(u, m.dma_id)) return sendError('FORBIDDEN', 'This meter is outside your scope.')
    const c = consumers().find(x => x.id === m.consumer_id); const man = ami().manual[m.dev_eui]
    return HttpResponse.json({ meter: m, consumer: c ? { consumer_no: c.consumer_no, name: cname(u, c.id), address: canSeePersonal(u) ? c.address : c.address.replace(/^[^,]*,/, '***,'), category: c.category, dma_id: c.dma_id, sub_dma_id: c.sub_dma_id } : null,
      daily: dailyUse(m), manual: man || null, events: [{ at: '2026-12-06T20:30:00.000Z', text: 'No water flow · Water_Flow = 1 from frame' }, { at: '2026-11-29T08:30:00.000Z', text: 'Leakage flag set · cleared 30-11 06:00' }, { at: (m.installed || '2026-09-12') + 'T05:50:00.000Z', text: 'Status → Active by Ravi Sharma (UA)' }] })
  }),
  http.post('*/admin/wms/meters/:id/manual-readings', async ({ request, params }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA', 'UA', 'CR', 'FE'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot enter readings.')
    const m = meterByEui(String(params.id)); if (!m) return sendError('NOT_FOUND', 'Meter not found.')
    const b = (await request.json()) as { value: number; read_at: string; reason: string; photo?: string }
    if (!(b.value >= m.register_m3)) return sendError('VALIDATION', `Must be ≥ last accepted reading (${m.register_m3.toFixed(3)} m³).`, { field: 'value' })
    if (!b.read_at || Date.parse(b.read_at) > now()) return sendError('VALIDATION', 'Reading time cannot be in the future.', { field: 'read_at' })
    if (!b.photo) return sendError('VALIDATION', 'A register photo is required.', { field: 'photo' })
    ami().manual[m.dev_eui] = { value: b.value, at: b.read_at, status: 'pending' }; persist()
    return makerChecker(u, 'manual_reading', `Manual reading ${m.dev_eui}: ${b.value.toFixed(3)} m³`, 'meter', m.dev_eui, m.dma_id || 'ulb_jhs', [{ field: 'register_m3', before: m.register_m3.toFixed(3), after: b.value.toFixed(3) }, { field: 'reason', before: '—', after: b.reason }])
  }),
  http.get('*/admin/wms/reading-exceptions', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const st = ami(); const rows = exceptions().filter(e => inScope(u, e.dma_id)).map(e => ({ ...e, decision: st.decisions[e.id] || null }))
    const state = new URL(request.url).searchParams.get('state') || 'open'
    const f = rows.filter(e => state === 'all' || (state === 'open' ? !e.decision : !!e.decision))
    // TP-06 / TP-24: manual readings are kept separate from received values; meters with no reading in the cycle are flagged.
    const missing = meters().filter(m => m.connection && inScope(u, m.dma_id) && m.status === 'not_reporting').slice(0, 25).map(m => ({ dev_eui: m.dev_eui, connection: m.connection, dma_id: m.dma_id, last_read: m.last_read, flag: 'Readings missing' }))
    return HttpResponse.json({ data: f, open: rows.filter(e => !e.decision).length, missing, manual: rows.filter(e => e.rule === 'Manual reading').length })
  }),
  http.post('*/admin/wms/reading-exceptions/:id/decide', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA', 'UA', 'CR'].includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot decide exceptions.')
    const b = (await request.json()) as { decision: string; note: string; manual?: number; photo?: string }
    if (!b.note?.trim()) return sendError('VALIDATION', 'A note is required.', { field: 'note' })
    // TP-24: a manual reading needs a photo; it is stored beside the received value, never over it (SEC-19).
    if (b.decision === 'Add manual reading') { if (!(Number(b.manual) >= 0) || b.manual === undefined || (b.manual as any) === '') return sendError('VALIDATION', 'Enter the register reading in m³.', { field: 'manual' }); if (!b.photo) return sendError('VALIDATION', 'A photo of the meter register is required.', { field: 'photo' }) }
    const st = ami(); if (st.decisions[String(params.id)]) return sendError('CONFLICT', 'Already decided.')
    st.decisions[String(params.id)] = { decision: b.decision, note: b.note, by: u.name, at: new Date(now()).toISOString(), ...(b.decision === 'Add manual reading' ? { manual: Number(b.manual), photo: b.photo } : {}) } as any
    audit(u, 'decide_exception', 'meter_reading', `${params.id}: ${b.decision} · ${b.note}`); persist()
    return HttpResponse.json({ ok: true })
  }),
  http.get('*/admin/wms/tariffs', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ data: ami().tariffs, can_edit: BILLING.includes(u.role) })
  }),
  http.put('*/admin/wms/tariffs/:id', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!BILLING.includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot change tariffs.')
    const t = ami().tariffs.find(x => x.id === params.id); if (!t) return sendError('NOT_FOUND', 'Tariff not found.')
    if (t.state !== 'draft') return sendError('CONFLICT', 'Only a draft can be changed. Duplicate the published tariff first.')
    const b = (await request.json()) as Partial<Tariff>
    if (b.slabs && !slabsValid(b.slabs)) return sendError('VALIDATION', 'Slabs must be continuous with no gaps or overlaps; last slab open-ended.', { field: 'slabs' })
    if (b.fixed !== undefined && !(b.fixed >= 0)) return sendError('VALIDATION', 'Fixed charge must be 0 or more.', { field: 'fixed' })
    const x = b as any; if (x.seasonal && !(Number(x.seasonal.factor) > 0 && Number(x.seasonal.factor) <= 3)) return sendError('VALIDATION', 'Seasonal factor must be above 0 and at most 3.', { field: 'seasonal' })
    Object.assign(t, { fixed: b.fixed ?? t.fixed, slabs: b.slabs ?? t.slabs, effective_from: b.effective_from ?? t.effective_from, ...(x.scope_dma !== undefined ? { scope_dma: x.scope_dma } : {}), ...(x.seasonal !== undefined ? { seasonal: x.seasonal } : {}) }); audit(u, 'save_draft', 'tariff', `${t.name} v${t.version}`); persist()
    return HttpResponse.json({ tariff: t })
  }),
  http.post('*/admin/wms/tariffs/:id/submit', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!BILLING.includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot change tariffs.')
    const t = ami().tariffs.find(x => x.id === params.id); if (!t) return sendError('NOT_FOUND', 'Tariff not found.')
    if (t.state !== 'draft') return sendError('CONFLICT', 'Already submitted.')
    t.state = 'pending'; persist()
    const pub = ami().tariffs.find(x => x.category === t.category && x.state === 'published')
    return makerChecker(u, 'tariff', `Tariff: ${t.name} v${t.version} from ${t.effective_from.split('-').reverse().join('-')}`, 'tariff', t.id, t.ulb_id,
      [{ field: 'fixed', before: String(pub?.fixed ?? '—'), after: String(t.fixed) }, { field: 'slabs', before: pub?.slabs.map(s => `${s.from}-${s.to ?? '∞'}@${s.rate}`).join(', ') || '—', after: t.slabs.map(s => `${s.from}-${s.to ?? '∞'}@${s.rate}`).join(', ') }])
  }),
  http.get('*/admin/wms/billing-cycles/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const cy = CYCLES.find(c => c.id === params.id); if (!cy) return sendError('NOT_FOUND', 'Billing cycle not found.')
    const step = cy.id === '2611' ? 5 : ami().cycle_step; const bs = bills(cy.id)
    const held = [{ connection: 'JHS/03/004633', reason: 'Spike exception open', kl: '41.2 kL', action: 'Open exception' }, { connection: 'JHS/02/007781', reason: 'Meter replaced in cycle', kl: '2 links', action: 'Review' }, ...bs.filter(b => b.state === 'held').slice(0, 3).map(b => ({ connection: b.connection, reason: 'No tariff for category "Institutional"', kl: b.kl + ' kL', action: 'Open tariff' }))]
    return HttpResponse.json({ cycle: { ...cy, issued: step >= 5, step, step_label: STEPS[step - 1], steps: STEPS }, connections: consumers().length, no_meter: consumers().length - bs.length, computed: step >= 3 ? bs.filter(b => b.state !== 'held').length : 0, estimated: step >= 3 ? bs.filter(b => b.estimated).length : 0,
      held: step >= 3 && step < 5 ? held : [], amount: step >= 3 ? bs.reduce((a, b) => a + b.amount, 0) : 0, can_run: BILLING.includes(u.role) })
  }),
  http.post('*/admin/wms/billing-cycles/:id/:action', async ({ request, params }) => {
    await delay(500)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!BILLING.includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot run billing.')
    const st = ami(); const a = String(params.action)
    const to: Record<string, [number, number]> = { close: [1, 2], compute: [2, 3], review: [3, 4], issue: [4, 5], reopen: [3, 2] }
    const tr = to[a]; if (!tr) return sendError('VALIDATION', 'Unknown action.')
    if (st.cycle_step !== tr[0]) return sendError('CONFLICT', `The cycle is at “${STEPS[st.cycle_step - 1]}”; “${a}” needs “${STEPS[tr[0] - 1]}”.`)
    st.cycle_step = tr[1]
    audit(u, 'billing_' + a, 'billing_cycle', `Dec 2026 → ${STEPS[tr[1] - 1]}`); persist()
    return HttpResponse.json({ step: tr[1], step_label: STEPS[tr[1] - 1] })
  }),
  http.get('*/admin/wms/bills', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const q = new URL(request.url).searchParams; const cy = q.get('cycle') || '2611'; const s = (q.get('q') || '').toLowerCase(); const state = q.get('state'); const est = q.get('estimated')
    const issued = isIssued(cy)
    if (!issued) return HttpResponse.json({ data: [], count: 0, next_cursor: null, issued: false })
    let rows = bills(cy).filter(b => inScope(u, b.dma_id) && b.state !== 'held' && scopeMatch(q, { dma_id: b.dma_id, sub_dma_id: consumers().find(c => c.id === b.consumer_id)?.sub_dma_id ?? null }, true))
    if (state) rows = rows.filter(b => b.state === state); if (est === '1') rows = rows.filter(b => b.estimated)
    if (s) rows = rows.filter(b => (b.id + ' ' + b.connection + (canSeePersonal(u) ? ' ' + b.name : '')).toLowerCase().includes(s))
    const page = paginate(rows, new URL(request.url)) as any; page.data = page.data.map((b: any) => ({ ...b, name: canSeePersonal(u) ? b.name : maskName(b.name) }))
    return HttpResponse.json({ ...page, issued: true, totals: { amount: rows.reduce((a, b) => a + b.amount, 0), paid: rows.reduce((a, b) => a + b.paid, 0) } })
  }),
  http.get('*/admin/wms/bills/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const id = String(params.id); const b = bills(id.split('-')[2]).find(x => x.id === id); if (!b) return sendError('NOT_FOUND', 'Bill not found.')
    if (!inScope(u, b.dma_id)) return sendError('FORBIDDEN', 'This bill is outside your scope.')
    return HttpResponse.json({ bill: { ...b, name: canSeePersonal(u) ? b.name : maskName(b.name) }, payments: ami().payments.filter(p => p.bill === id), can_pay: BILLING.includes(u.role) || u.role === 'CR' })
  }),
  http.post('*/admin/wms/bills/:id/payments', async ({ request, params }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!(BILLING.includes(u.role) || u.role === 'CR' || u.role === 'FE')) return sendError('FORBIDDEN', 'Your role cannot record payments.')
    const id = String(params.id); const b = bills(id.split('-')[2]).find(x => x.id === id); if (!b) return sendError('NOT_FOUND', 'Bill not found.')
    const p = (await request.json()) as { amount: number; date: string; mode: string; ref: string; advance?: boolean }
    if (!(p.amount > 0)) return sendError('VALIDATION', 'Amount must be more than 0.', { field: 'amount' })
    if (p.amount > b.balance + 0.001 && !p.advance) return sendError('VALIDATION', `Amount is more than the balance (₹ ${b.balance.toFixed(2)}). Tick “advance” to keep the extra as credit.`, { field: 'amount' })
    if (!p.date || Date.parse(p.date) > now()) return sendError('VALIDATION', 'Payment date cannot be in the future.', { field: 'date' })
    if (!p.ref?.trim()) return sendError('VALIDATION', 'Reference / receipt no. is required.', { field: 'ref' })
    const st = ami(); if (st.payments.some(x => x.ref.toLowerCase() === p.ref.trim().toLowerCase())) return sendError('CONFLICT', 'This receipt number is already used in Jhansi.', { field: 'ref' })
    st.payments.push({ id: 'PAY-' + (st.payments.length + 1), bill: id, amount: +p.amount.toFixed(2), date: p.date, mode: p.mode, ref: p.ref.trim(), by: u.name })
    audit(u, 'record_payment', 'bill', `${id} ₹ ${p.amount.toFixed(2)} (${p.mode}, ${p.ref})`); persist()
    const nb = bills(id.split('-')[2]).find(x => x.id === id)!
    return HttpResponse.json({ bill: nb, message: `Payment saved. Balance ₹ ${nb.balance.toFixed(2)}${nb.state === 'paid' ? ' · bill is Paid' : ''}.` }, { status: 201 })
  }),
]
export { compute }
