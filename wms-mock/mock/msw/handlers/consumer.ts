// Consumer app (APP-CN-01..18) and public portal (PTL-01..11). Consumer paths follow SRS v1.3 "/consumer/v1/*";
// portal read paths are mock-only under /public/v1/* (OP-50). A consumer sees only the connections on their mobile.
import { http, HttpResponse, delay } from 'msw'
import { expFeaturesOn, ulbDataLive } from '../../projects'
import { getDB, persist, now } from '../../db'
import { sendError, sessions } from '../util'
import { acw, slaOf, feFor, DEFAULT_SLA, type Complaint, type ServiceRequest } from '../../seed/acw'
import { consumers } from '../../seed/consumers'
import { meters, dailyUse, bills, CYCLES } from '../../seed/ami'
import { dap, WQ_SITES } from '../../seed/dap'
import { org } from './ops'

const iso = () => new Date(now()).toISOString()
const body = async (r: Request) => (await r.json().catch(() => ({}))) as any
const unauth = () => sendError('UNAUTHENTICATED', 'Sign in with your mobile number and OTP.')
function consumerOf(req: Request) {
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); const s = sessions()[tok]
  if (!s?.as_consumer) return null
  return getDB().consumers_login.find(c => c.mobile === s.as_consumer) || null
}
type Login = NonNullable<ReturnType<typeof consumerOf>>
const conns = (c: Login) => c.connections.map(no => consumers().find(x => x.consumer_no === no)!).filter(Boolean)
const owns = (c: Login, no: string | null) => !!no && c.connections.includes(no)
const nodeName = (id: string) => org().find(n => n.id === id)?.name || id
const code = (id: string) => org().find(n => n.id === id)?.code || id
/** Mock assumption (OP-51): supply timings per DMA; the SRS names the screen but no data source. */
export const SUPPLY: Record<string, { morning: string; evening: string }> = { default: { morning: '05:30–08:00', evening: '17:30–19:30' }, dma_jhs_05: { morning: '06:00–08:30', evening: '18:00–20:00' }, dma_jhs_02: { morning: '05:00–07:30', evening: '17:00–19:00' } }
const supplyFor = (dma: string) => SUPPLY[dma] || SUPPLY.default
const outageStatus = (o: { from: string; to: string }) => now() < Date.parse(o.from) ? 'scheduled' : now() <= Date.parse(o.to) ? 'live' : 'ended'
const outagesFor = (ulb: string, dma?: string) => acw().outages.filter(o => o.published && o.ulb_id === ulb && (!dma || o.area_id.startsWith(dma) || dma.startsWith(o.area_id)) && outageStatus(o) !== 'ended')
  .map(o => ({ id: o.id, area: o.area, reason: o.reason, from: o.from, to: o.to, message_en: o.message_en, message_hi: o.message_hi, status: outageStatus(o) }))
const history = (no: string) => {
  // Earlier cycles (paid) for the history list; the current cycle comes from the billing engine.
  const cur = bills('2611').find(b => b.connection === no)
  const base = cur ? cur.amount : 180
  const past = ['2610', '2609', '2608'].map((cy, i) => ({ id: `BL-JHS-${cy}-${no.slice(-6)}`, cycle: cy, label: ['Oct 2026', 'Sep 2026', 'Aug 2026'][i], amount: +(base * (0.85 + i * 0.07)).toFixed(2), paid: +(base * (0.85 + i * 0.07)).toFixed(2), balance: 0, state: 'paid', estimated: i === 1, kl: +(10 + i * 1.7).toFixed(1), due: `2026-${String(11 - i).padStart(2, '0')}-20` }))
  return [...(cur ? [{ ...cur, label: CYCLES[0].label }] : []), ...past]
}
const prefs = (mobile: string) => { const r = (getDB().records.consumer_prefs ||= {}) as Record<string, any>; return (r[mobile] ||= { lang: 'hi', sms: true, push: true, bill: true, outage: true, high_use: true }) }
const cmpView = (c: Complaint) => ({ id: c.id, category: c.category, sub: c.sub, description: c.description, connection: c.connection, raised_at: c.raised_at, status: c.status, location: c.location, sla: slaOf(c, now()),
  events: c.events.map(e => ({ at: e.at, what: e.what.replace(/ · SLA \d+ h started/, ''), who: e.who && /Consumer/.test(e.who) ? 'You' : e.who ? 'Jal Kal staff' : undefined })) })

export const consumerHandlers = [
  http.get('*/consumer/v1/me', ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth()
    return HttpResponse.json({ name: c.name, mobile: c.mobile, preview: !getDB().flags.sms_enabled, prefs: prefs(c.mobile),
      connections: conns(c).map(x => ({ consumer_no: x.consumer_no, address: x.address, category: x.category, meter_serial: x.meter_serial, dma: code(x.dma_id), ulb: nodeName(x.ulb_id), status: x.status })) })
  }),
  http.get('*/consumer/v1/connections/:no/usage', ({ request, params }) => {
    const c = consumerOf(request); if (!c) return unauth(); const no = decodeURIComponent(String(params.no)); if (!owns(c, no)) return sendError('FORBIDDEN', 'This connection is not on your mobile number.')
    const days = Math.min(90, Number(new URL(request.url).searchParams.get('days')) || 30)
    const con = consumers().find(x => x.consumer_no === no)!; const m = meters().find(x => x.connection === no)
    const d = m ? dailyUse(m, days) : []; const valid = d.filter(x => x.m3 !== null) as { date: string; m3: number }[]
    const last = valid[valid.length - 1] || null; const prev = valid[valid.length - 2] || null
    const avg = valid.length ? valid.reduce((a, x) => a + x.m3, 0) / valid.length : null
    const similar = con.category === 'Domestic' ? +(0.12 * con.household_size).toFixed(3) : 1.6
    return HttpResponse.json({ consumer_no: no, meter: m ? { serial: m.serial, status: m.status, last_read: m.last_read } : null, data_date: last?.date || null, latest: last, previous: prev,
      days: d.map(x => ({ date: x.date, kl: x.m3 })), avg_kl: avg === null ? null : +avg.toFixed(3), similar_kl: similar, month_kl: +valid.slice(-9).reduce((a, x) => a + x.m3, 0).toFixed(2),
      note: m?.status === 'not_reporting' ? 'Your meter has not sent data since ' + (m.last_read ? m.last_read.slice(8, 10) + '-' + m.last_read.slice(5, 7) : '—') + '. Jal Kal has been told.' : null })
  }),
  http.get('*/consumer/v1/connections/:no/alerts', ({ request, params }) => {
    const c = consumerOf(request); if (!c) return unauth(); const no = decodeURIComponent(String(params.no)); if (!owns(c, no)) return sendError('FORBIDDEN', 'This connection is not on your mobile number.')
    const m = meters().find(x => x.connection === no); if (!m) return HttpResponse.json({ data: [] })
    const d = dailyUse(m, 14).filter(x => x.m3 !== null) as { date: string; m3: number }[]; const avg = d.reduce((a, x) => a + x.m3, 0) / (d.length || 1)
    const hi = d.filter(x => x.m3 > avg * 1.25).slice(-2).map(x => ({ id: 'HU-' + x.date, date: x.date, kl: x.m3, usual_kl: +avg.toFixed(3), pct: Math.round((x.m3 / avg - 1) * 100), night_flow: x.m3 > avg * 1.3 }))
    return HttpResponse.json({ data: hi.reverse() })
  }),
  http.get('*/consumer/v1/connections/:no/bills', ({ request, params }) => {
    const c = consumerOf(request); if (!c) return unauth(); const no = decodeURIComponent(String(params.no)); if (!owns(c, no)) return sendError('FORBIDDEN', 'This connection is not on your mobile number.')
    return HttpResponse.json({ data: history(no), next_cycle: CYCLES[1].label + ' bill on 05-01-2027' })
  }),
  http.get('*/consumer/v1/bills/:id', ({ request, params }) => {
    const c = consumerOf(request); if (!c) return unauth(); const id = String(params.id)
    const b = c.connections.flatMap(history).find(x => x.id === id); if (!b) return sendError('NOT_FOUND', 'Bill not found on your connections.')
    const pays = (getDB().records.ami as any)?.payments?.filter((p: any) => p.bill === id).map((p: any) => ({ date: p.date, amount: p.amount, mode: p.mode, ref: p.ref })) || []
    return HttpResponse.json({ bill: b, payments: pays, counters: [{ name: 'Jal Kal Bhawan, Civil Lines', hours: 'Mon–Sat 10:00–17:00' }, { name: 'Zonal office, Sipri Bazar', hours: 'Mon–Fri 10:00–16:00' }], online_payment: false })
  }),
  http.get('*/consumer/v1/complaints', ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth()
    return HttpResponse.json({ data: acw().complaints.filter(x => owns(c, x.connection)).map(cmpView), categories: DEFAULT_SLA.map(r => ({ category: r.category, subs: r.subs, photo: r.photo, sla_h: r.sla_h })) })
  }),
  http.get('*/consumer/v1/complaints/:id', ({ request, params }) => {
    const c = consumerOf(request); if (!c) return unauth(); const x = acw().complaints.find(y => y.id === params.id)
    if (!x) return sendError('NOT_FOUND', 'Complaint not found.'); if (!owns(c, x.connection)) return sendError('FORBIDDEN', 'This complaint is not on your connections.')
    return HttpResponse.json({ complaint: cmpView(x) })
  }),
  http.post('*/consumer/v1/complaints', async ({ request }) => {
    await delay(200)
    const c = consumerOf(request); if (!c) return unauth(); const b = await body(request)
    if (!owns(c, b.connection)) return sendError('VALIDATION', 'Choose one of your connections.', { field: 'connection' })
    const con = consumers().find(x => x.consumer_no === b.connection)!; const row = (acw().sla[con.ulb_id] || DEFAULT_SLA).find(r => r.category === b.category)
    if (!row) return sendError('VALIDATION', 'Choose a category.', { field: 'category' }); if (!row.subs.includes(b.sub)) return sendError('VALIDATION', 'Choose what best describes it.', { field: 'sub' })
    if (!b.description || String(b.description).trim().length < 5) return sendError('VALIDATION', 'Describe the problem (5 characters or more).', { field: 'description' })
    if (row.photo && !(b.photos > 0)) return sendError('VALIDATION', `Add a photo for ${row.category}.`, { field: 'photo' })
    const s = acw(); if (b.device_id) { const dup = s.complaints.find(x => (x as any).device_id === b.device_id); if (dup) return HttpResponse.json({ complaint: cmpView(dup), duplicate: true }) }
    const prefix = 'CMP-JHS-'; const n = Math.max(821, ...s.complaints.filter(x => x.id.startsWith(prefix)).map(x => Number(x.id.slice(prefix.length)))) + 1
    const [fid, fname] = row.assignee === 'FE of DMA' ? feFor(con.dma_id) : row.assignee === 'CR' ? ['usr_cr_jhs', 'Amit Verma'] : ['counter', 'Billing counter']
    const via = b.channel === 'Portal' ? 'Portal' : 'App'
    const x: Complaint = { id: prefix + String(n).padStart(4, '0'), ulb_id: con.ulb_id, dma_id: con.dma_id, category: row.category, sub: b.sub, consumer_id: con.id, connection: con.consumer_no, channel: via, description: String(b.description).trim(), raised_at: iso(), status: 'assigned', assignee: fname, assignee_id: fid, linked: [], location: b.location || con.address, photo: b.photos ? `${b.photos} photo(s)` : undefined,
      events: [{ at: iso(), what: via === 'Portal' ? 'Raised on the citizen portal' : 'Raised in app', who: 'Consumer' }, { at: iso(), what: `Auto-assigned to ${fname} · SLA ${row.sla_h} h started` }] }
    ;(x as any).device_id = b.device_id
    s.complaints.unshift(x); getDB().notifications.unshift({ id: 'NTF-' + Date.now(), at: iso(), title: 'New complaint ' + x.id, body: `${x.category} · ${code(x.dma_id)} · via ${via}`, kind: 'complaint', read: false, link: '/complaints?id=' + x.id, scope_id: x.dma_id }); persist()
    return HttpResponse.json({ complaint: cmpView(x), sla_h: row.sla_h }, { status: 201 })
  }),
  http.get('*/consumer/v1/service-requests', ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth()
    return HttpResponse.json({ data: acw().requests.filter(r => owns(c, r.connection)), types: ['Meter shifting', 'Name change', 'Disconnection', 'Reconnection', 'Meter testing'] })
  }),
  http.post('*/consumer/v1/service-requests', async ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth(); const b = await body(request)
    if (!owns(c, b.connection)) return sendError('VALIDATION', 'Choose one of your connections.', { field: 'connection' })
    if (!b.type) return sendError('VALIDATION', 'Choose the request type.', { field: 'type' }); if (!b.reason || String(b.reason).trim().length < 3) return sendError('VALIDATION', 'Give a reason.', { field: 'reason' })
    const s = acw(); const n = Math.max(0, ...s.requests.map(r => Number(r.id.slice(7)) || 0)) + 1
    const r: ServiceRequest = { id: 'SR-JHS-' + String(n).padStart(4, '0'), ulb_id: 'ulb_jhs', type: b.type, connection: b.connection, raised_at: iso(), step: 0, steps: ['Received', b.type === 'Name change' ? 'Documents check' : 'Site visit', 'Approval', 'Done'], status: 'in_progress', via: 'Consumer app', reason: String(b.reason).trim() }
    s.requests.unshift(r); persist(); return HttpResponse.json({ request: r }, { status: 201 })
  }),
  http.get('*/consumer/v1/supply', ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth()
    return HttpResponse.json({ data: conns(c).map(x => ({ consumer_no: x.consumer_no, area: code(x.sub_dma_id) + ' · ' + code(x.dma_id), timings: supplyFor(x.dma_id), outages: outagesFor(x.ulb_id, x.sub_dma_id) })), sms_enabled: getDB().flags.sms_enabled })
  }),
  http.get('*/consumer/v1/notifications', ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth(); const first = c.connections[0]
    const cm = acw().complaints.filter(x => owns(c, x.connection)).flatMap(x => x.events.slice(1).map(e => ({ at: e.at, kind: 'complaint', title_en: `${x.id}: ${e.what}`, title_hi: `${x.id}: ${e.what}`, link: '12?id=' + x.id })))
    const out = outagesFor('ulb_jhs', conns(c)[0]?.sub_dma_id).map(o => ({ at: o.from, kind: 'outage', title_en: o.message_en, title_hi: o.message_hi, link: '14' }))
    const rows = [...cm, ...out, { at: '2026-12-05T04:30:00.000Z', kind: 'bill', title_en: `Bill for Nov 2026 issued for ${first}`, title_hi: `${first} का नवंबर 2026 का बिल जारी`, link: '08' },
      { at: '2026-12-08T03:30:00.000Z', kind: 'high_use', title_en: 'Higher water use than usual on 07-12', title_hi: '07-12 को सामान्य से अधिक पानी का उपयोग', link: '07' }].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    return HttpResponse.json({ data: rows, sms_enabled: getDB().flags.sms_enabled })
  }),
  http.put('*/consumer/v1/prefs', async ({ request }) => {
    const c = consumerOf(request); if (!c) return unauth(); const b = await body(request); const p = prefs(c.mobile)
    for (const k of ['lang', 'sms', 'push', 'bill', 'outage', 'high_use']) if (k in b) p[k] = b[k]
    if (p.lang !== 'hi' && p.lang !== 'en') return sendError('VALIDATION', 'Language is Hindi or English.')
    persist(); return HttpResponse.json({ prefs: p })
  }),
  // ------------------------------------------------------------------ public portal (no sign-in)
  http.get('*/public/v1/ulbs', () => HttpResponse.json({ data: getDB().org.filter(n => n.kind === 'ulb').map(n => ({ id: n.id, name: n.name, code: n.code, live: n.status === 'live', portal: !!getDB().flags.expansion[n.id] })) })),
  http.get('*/public/v1/ulbs/:id/board', ({ params }) => {
    const ulb = String(params.id); const n = getDB().org.find(x => x.id === ulb); if (!n) return sendError('NOT_FOUND', 'ULB not found.')
    if (!expFeaturesOn(ulb)) return sendError('FORBIDDEN', 'The citizen portal is a Phase 1 Expansion feature and is off for this project.')
    if (!ulbDataLive(ulb)) return sendError('FORBIDDEN', 'This ULB has not gone live yet: its data is not public.')
    const items = dap().portal.filter(p => p.ulb_id === ulb && p.status === 'published')
    const dmas = getDB().org.filter(x => x.kind === 'dma' && x.parent_id === ulb).slice(0, 15).map(d => ({ area: `${d.code} ${d.name.replace(/^DMA-\d+\s*/, '')}`.trim(), ...supplyFor(d.id) }))
    return HttpResponse.json({ ulb: { id: ulb, name: n.name }, outages: outagesFor(ulb), announcements: items, supply: dmas, updated_at: iso(),
      water_quality: { updated_at: '2026-12-09T03:30:00.000Z', approved_by: 'Jal Kal lab (approved values only)', limits: { cl: '0.2–1.0 mg/L', ntu: '≤ 1 NTU (acceptable), ≤ 5 (permissible)', ph: '6.5–8.5' }, sites: WQ_SITES.map(s => ({ ...s, ok: s.cl >= 0.2 && s.cl <= 1 && s.ntu <= 5 && s.ph >= 6.5 && s.ph <= 8.5 })) } })
  }),
  http.get('*/public/v1/complaints/:id', ({ request, params }) => {
    const x = acw().complaints.find(y => y.id === String(params.id).toUpperCase().trim()); const last4 = new URL(request.url).searchParams.get('m') || ''
    if (!x) return sendError('NOT_FOUND', 'No complaint with this ID. Check the ID in your SMS or app.')
    const con = x.consumer_id ? consumers().find(y => y.id === x.consumer_id) : null
    if (con && last4 && !con.mobile.endsWith(last4)) return sendError('NOT_FOUND', 'The ID and mobile number do not match.')
    const v = cmpView(x); return HttpResponse.json({ complaint: { id: v.id, category: v.category, status: v.status, raised_at: v.raised_at, area: code(x.dma_id), sla: v.sla, events: v.events.map(e => ({ at: e.at, what: e.what.replace(/Assigned to .*|Auto-assigned to [^·]*/, 'Assigned to field team') })) } })
  }),
]
