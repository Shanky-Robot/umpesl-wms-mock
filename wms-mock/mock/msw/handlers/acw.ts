// Complaints, service requests, outage notices, SLA settings, field faults, assets, work orders (SRS-M7).
// Mock paths under /admin/wms/* (SRS v1.3 lists the entities but not every path; OP-36 covers the naming).
import { http, HttpResponse, delay } from 'msw'
import { expFeaturesOn } from '../../projects'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, canSeePersonal, maskName, maskMobile, maskAddress, paginate, subFor, scopeMatch } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { ulbOf, ulbFor, seesNode, org } from './ops'
import type { StaffUser } from '../../seed/users'
import { acw, slaOf, feFor, woDma, DEFAULT_SLA, type Complaint, type CmpStatus, type SlaRow, type WorkOrder } from '../../seed/acw'
import { consumers } from '../../seed/consumers'
import { ops, typeCategory, type LossEvent } from '../../seed/ops'
import { TAGS, valueAt } from '../../telemetry'
import { meters } from '../../seed/ami'
import { tagRec, tagId, pumpRec, pumpLabel, pumpByAsset } from '../../master'

const unauth = () => sendError('UNAUTHENTICATED', 'Sign in to continue.')
const iso = () => new Date(now()).toISOString()
const FULL = ['SA', 'PA', 'UA']
const NO_ACCESS = ['SUP', 'CO']
const dmaCode = (id: string | null) => id ? (org().find(n => n.id === id)?.code || id) : '—'
const nodeName = (id: string) => org().find(n => n.id === id)?.name || id
const expOn = (ulb: string) => expFeaturesOn(ulb)

function consumerView(u: StaffUser, cid: string | null) {
  if (!cid) return null; const c = consumers().find(x => x.id === cid); if (!c) return null
  const clear = canSeePersonal(u)
  return { id: c.id, consumer_no: c.consumer_no, name: clear ? c.name : maskName(c.name), mobile: clear ? c.mobile : maskMobile(c.mobile), address: clear ? c.address : maskAddress(c.address), masked: !clear }
}
/** SA, PA, UA full; CR triages (assign + update) every complaint in its ULB; FE edits only complaints assigned to them (mock assumption, OP-40). */
const canEditCmp = (u: StaffUser, c: Complaint) => FULL.includes(u.role) || u.role === 'CR' || (u.role === 'FE' && c.assignee_id === u.id)
/** Sub-DMA of a complaint: from the record, else the consumer's connection, else the location (mock). */
function cmpSub(c: Complaint): string | null { const x = (c as any).sub_dma_id; if (x) return x; const con = c.consumer_id ? consumers().find(k => k.id === c.consumer_id) : null; return (con?.dma_id === c.dma_id ? con?.sub_dma_id : null) || subFor(c.dma_id, c.id) }
function cmpRow(u: StaffUser, c: Complaint) {
  const s = slaOf(c, now()); const con = consumerView(u, c.consumer_id)
  const sub = cmpSub(c)
  return { ...c, dma_code: dmaCode(c.dma_id), sub_dma_id: sub, sub_code: sub ? getDB().org.find(n => n.id === sub)?.code.replace('SDMA-', '') : null, consumer: con, sla: s, can_edit: canEditCmp(u, c) && !['closed'].includes(c.status) }
}
function slaFor(ulb: string, cat: string): SlaRow { return (acw().sla[ulb] || DEFAULT_SLA).find(r => r.category === cat) || DEFAULT_SLA[0] }
function nextId(prefix: string, list: { id: string }[]) { const n = Math.max(0, ...list.filter(x => x.id.startsWith(prefix)).map(x => Number(x.id.slice(prefix.length)) || 0)) + 1; return prefix + String(n).padStart(4, '0') }

// ---------------------------------------------------------------- SLA maker-checker side effects
ON_APPROVE.complaint_sla = a => { const s = acw(); s.sla[a.payload.ulb] = a.payload.rows; s.sla_pending = undefined; persist() }
ON_REJECT.complaint_sla = () => { acw().sla_pending = undefined; persist() }

// ---------------------------------------------------------------- outage status from times
const outageStatus = (o: { from: string; to: string; published: boolean }) => !o.published ? 'draft' : now() < Date.parse(o.from) ? 'scheduled' : now() <= Date.parse(o.to) ? 'live' : 'ended'

// ---------------------------------------------------------------- Expansion reference data (WEB-M7-12..15)
const WO_TYPES = [
  { type: 'Pump quarterly check', steps: ['Vibration within limit', 'Gland leakage none', 'Panel tightness', 'Insulation resistance > 2 MΩ', 'Area clean'], photo: true, gps_m: 50, verify: 'UA' },
  { type: 'Burst repair', steps: ['Area barricaded', 'Valves isolated', 'Pipe exposed', 'Joint replaced', 'Pressure test', 'Flushing', 'Road restored'], photo: true, gps_m: 50, verify: 'UA' },
  { type: 'Meter replacement', steps: ['Old meter read', 'New meter fitted', 'Seal applied', 'Reading photo'], photo: true, gps_m: 20, verify: 'CR' },
]
const SPARES = [
  { item: 'Gland packing 12 mm', unit: 'set', stock: 4, min: 10 }, { item: 'Meter DN15 Ripple', unit: 'nos', stock: 185, min: 50 }, { item: 'Pressure gauge 0–10', unit: 'nos', stock: 6, min: 5 },
  { item: 'DI repair clamp DN 150', unit: 'nos', stock: 2, min: 4 }, { item: 'Gate valve DN 100', unit: 'nos', stock: 7, min: 3 }, { item: 'Contactor 32 A', unit: 'nos', stock: 9, min: 4 },
]
const PM_PLAN = [{ get title() { return pumpLabel('AST-PMP-0041') + ' quarterly check' }, asset: 'AST-PMP-0041', every: 7, first: 1 }, { title: 'OHT cleaning', asset: 'AST-TNK-0007', every: 9, first: 3 }, { get title() { return tagId('FIT 332') + ' calibration' }, asset: 'AST-FM-0301', every: 0, first: 10 }, { get title() { return pumpLabel('AST-PMP-0041') + ' annual pump field test (default, S24 §5.13.3)' }, asset: 'AST-PMP-0041', every: 0, first: 18 }]
// Predictive maintenance signals (TP-54, EXP). Assets by master pump ID (D-43); the label is resolved on read so an
// approved tag sheet re-map shows the new ID. Due date = when the recommended check should be done.
const PREDICT = [
  { pump: 'PMP-15', asset_id: 'AST-PMP-0041', signal: 'Current imbalance', drift: '+9 %', since: '2026-12-02', risk: 'Medium', issue: 'Winding or supply phase fault developing', confidence: 71, check: 'Measure phase currents and insulation resistance (megger)', due: '2026-12-20' },
  { pump: 'PMP-16', asset_id: 'AST-PMP-0002', signal: 'Efficiency', drift: '−7 %', since: '2026-11-25', risk: 'High', series: { baseline: 68, actual: [68, 67, 66, 66, 65, 64, 64, 63, 63, 62, 61, 61] }, issue: 'Impeller wear: efficiency below design', confidence: 84, check: 'Pump efficiency test; inspect impeller and wear rings', due: '2026-12-15' },
  { pump: 'PMP-14', asset_id: 'AST-PMP-0001', signal: 'Run hours vs flow', drift: '−4 % flow at same run hours', since: '2026-12-04', risk: 'Low', issue: 'Strainer or riser partly choked', confidence: 58, check: 'Check delivery pressure and clean the strainer', due: '2027-01-05' },
  { pump: 'PMP-19', asset_id: 'AST-PMP-0005', signal: 'Starts per day', drift: '+40 % starts', since: '2026-11-30', risk: 'Medium', issue: 'Contactor wear from frequent starts', confidence: 66, check: 'Inspect contactor and level-switch settings', due: '2026-12-28' },
].map(p => ({ ...p, get asset() { return pumpLabel(p.pump) } }))
const BATTERY_MIN_V = 3.0 // depletion threshold (Proposed: SRS gives no value)
/** Meter battery trend (TP-21): the voltage falls linearly per month (demo slope from the DevEUI); depletion is when it
 *  reaches 3.0 V. Only meters predicted to deplete within 12 months are listed. */
function batterySignals() {
  const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } return (x >>> 0) / 4294967296 }
  return meters().filter(m => m.connection && m.status !== 'replaced').map(m => {
    const slope = +(0.008 + h(m.dev_eui) * 0.05).toFixed(3) // V per month
    const months = Math.max(0, (m.battery_v - BATTERY_MIN_V) / slope)
    return { id: m.dev_eui, dev_eui: m.dev_eui, connection: m.connection, dma_id: m.dma_id, sub_dma_id: m.sub_dma_id, battery_v: m.battery_v, slope, trend: [5, 4, 3, 2, 1, 0].map(k => +(m.battery_v + slope * k).toFixed(2)), depletion: new Date(now() + months * 30.4 * 86400e3).toISOString().slice(0, 10), months: +months.toFixed(1) }
  }).filter(r => r.months <= 12).sort((a, b) => a.months - b.months)
}


/** Pumps show the master pump ID first (UI review Q8, D-43); the asset record ID stays as a secondary field. Tag IDs are
 *  shown under their current ID from the master register (D-41). */
function assetOut(a: any) { const p = a.type === 'Pump' ? pumpByAsset(a.id) : undefined; return { ...a, tags: a.tags.map((t: string) => tagId(t)), ...(p ? { master_id: p.id, local_name: a.name, name: pumpLabel(p.id), site: p.site } : {}) } }
const assetLabel = (asset: string) => { const p = pumpByAsset(asset); return p ? `${pumpLabel(p.id)} (${asset})` : asset }
const woOut = (w: WorkOrder) => ({ ...w, asset_label: assetLabel(w.asset), title: w.title.replace(/^Pump P-1 /, pumpLabel('AST-PMP-0041') + ' ') })

function guard(request: Request) { const u = currentUser(request); if (!u) return { err: unauth() }; if (NO_ACCESS.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role has no access to complaints and assets.') }; return { u } }
const body = async (r: Request) => (await r.json().catch(() => ({}))) as any

export const acwHandlers = [
  // ================================================================ complaints
  http.get('*/admin/wms/complaints', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u!, q); const t = now(); const day0 = t - ((t + 5.5 * 3600e3) % 86400e3)
    const all = acw().complaints.filter(c => c.ulb_id === ulb && seesNode(u!, c.dma_id, ulb) && scopeMatch(q, { dma_id: c.dma_id, sub_dma_id: cmpSub(c) })).sort((a, b) => Date.parse(b.raised_at) - Date.parse(a.raised_at))
    const rows = all.map(c => cmpRow(u!, c)); const open = rows.filter(r => !['resolved', 'closed'].includes(r.status))
    const res30 = all.filter(c => c.resolved_at && t - Date.parse(c.resolved_at) < 30 * 86400e3)
    const avg = res30.length ? res30.reduce((a, c) => a + (Date.parse(c.resolved_at!) - Date.parse(c.raised_at)), 0) / res30.length / 3600e3 : null
    return HttpResponse.json({ ulb_id: ulb, ulb_name: nodeName(ulb), data: rows, dmas: [...new Set(all.map(c => c.dma_id))].sort().map(id => ({ id, code: dmaCode(id) })), subs: [...new Set(all.map(c => cmpSub(c)).filter(Boolean) as string[])].sort().map(id => { const n = getDB().org.find(x => x.id === id)!; return { id, dma_id: n.parent_id, code: n.code.replace('SDMA-', '') } }),
      kpi: { open: open.length, open_today: open.filter(r => Date.parse(r.raised_at) >= day0).length, over_sla: open.filter(r => r.sla.over).length, resolved_today: all.filter(c => c.resolved_at && Date.parse(c.resolved_at) >= day0).length, avg_resolution_h: avg === null ? null : +avg.toFixed(1) },
      can_create: [...FULL, 'CR'].includes(u!.role), masked: !canSeePersonal(u), expansion: expOn(ulb), portal_channel_exp: true })
  }),
  http.get('*/admin/wms/complaints/:id', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const c = acw().complaints.find(x => x.id === params.id); if (!c) return sendError('NOT_FOUND', 'Complaint not found.')
    if (!seesNode(u!, c.dma_id, c.ulb_id)) return sendError('FORBIDDEN', 'This complaint is outside your scope.')
    const fes = getDB().users.filter(x => x.role === 'FE' && x.status === 'active' && x.scope.some(s => ulbOf(s) === c.ulb_id)).map(x => ({ id: x.id, name: x.name + ' (FE)' }))
    const [fid, fname] = feFor(c.dma_id); if (!fes.some(f => f.id === fid)) fes.unshift({ id: fid, name: fname + ' (FE)' })
    const crs = getDB().users.filter(x => x.role === 'CR' && x.status === 'active' && x.scope.includes(c.ulb_id) && x.id !== 'usr_locked').map(x => ({ id: x.id, name: x.name + ' (CR)' }))
    return HttpResponse.json({ ...cmpRow(u!, c), can_assign: canEditCmp(u!, c) && u!.role !== 'FE' && c.status !== 'closed', sla_row: slaFor(c.ulb_id, c.category), assignees: [...fes, ...crs, { id: 'counter', name: 'Billing counter' }], expansion: expOn(c.ulb_id), sms_enabled: getDB().flags.sms_enabled })
  }),
  http.get('*/admin/wms/complaint-lookup', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const q = new URL(request.url).searchParams; const term = (q.get('q') || '').trim().toUpperCase(); const ulb = ulbFor(u!, q)
    if (term.length < 4) return HttpResponse.json({ data: [] })
    const hit = consumers().filter((c, i, all) => all.findIndex(x => x.id === c.id) === i && c.ulb_id === ulb && (c.consumer_no.toUpperCase() === term || c.meter_serial.toUpperCase() === term || c.mobile === term.replace(/\D/g, ''))).slice(0, 5)
    return HttpResponse.json({ data: hit.map(c => ({ ...consumerView(u!, c.id), dma_id: c.dma_id, dma_code: dmaCode(c.dma_id), location: `${(25.44 + (Number(c.consumer_no.slice(-3)) % 40) / 4000).toFixed(4)}, ${(78.56 + (Number(c.consumer_no.slice(-2)) % 30) / 3000).toFixed(4)}` })) })
  }),
  http.post('*/admin/wms/complaints', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'CR'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the control room and ULB admins enter complaints.')
    const b = await body(request); const q = new URL(request.url).searchParams; const ulb = ulbFor(u!, q)
    const cons = b.consumer_id ? consumers().find(c => c.id === b.consumer_id && c.ulb_id === ulb) : null
    if (b.consumer_id && !cons) return sendError('VALIDATION', 'Connection not found in this ULB.', { field: 'connection' })
    const dma = cons?.dma_id || b.dma_id; if (!dma || ulbOf(dma) !== ulb) return sendError('VALIDATION', 'Choose the connection or the DMA.', { field: 'dma_id' })
    const row = (acw().sla[ulb] || DEFAULT_SLA).find(r => r.category === b.category); if (!row) return sendError('VALIDATION', 'Choose a category.', { field: 'category' })
    if (!row.subs.includes(b.sub)) return sendError('VALIDATION', 'Choose a sub-category.', { field: 'sub' })
    if (!b.description || String(b.description).trim().length < 5) return sendError('VALIDATION', 'Describe the problem (5 characters or more).', { field: 'description' })
    if (row.photo && !(b.photos > 0)) return sendError('VALIDATION', `A photo is required for ${row.category} (SLA settings).`, { field: 'photo' })
    if (!['Phone', 'Walk-in', 'Call centre'].includes(b.channel)) return sendError('VALIDATION', 'Channel is Phone, Walk-in or Call centre.', { field: 'channel' })
    await delay(150)
    const s = acw(); const prefix = ulb === 'ulb_jhs' ? 'CMP-JHS-' : 'CMP-' + ulb.slice(4).toUpperCase() + '-'
    const n = Math.max(821, ...s.complaints.filter(c => c.id.startsWith(prefix)).map(c => Number(c.id.slice(prefix.length)))) + 1
    const [fid, fname] = row.assignee === 'FE of DMA' ? feFor(dma) : row.assignee === 'CR' ? [u!.role === 'CR' ? u!.id : 'usr_cr_jhs', u!.role === 'CR' ? u!.name : 'Amit Verma'] : ['counter', 'Billing counter']
    const c: Complaint = { id: prefix + String(n).padStart(4, '0'), ulb_id: ulb, dma_id: dma, category: row.category, sub: b.sub, consumer_id: cons?.id || null, connection: cons?.consumer_no || null, channel: b.channel, description: String(b.description).trim(), raised_at: iso(), status: 'assigned', assignee: fname, assignee_id: fid, linked: [], location: b.location || '—', photo: b.photos ? `${b.photos} photo(s)` : undefined,
      events: [{ at: iso(), what: `Entered by staff (${b.channel})`, who: `${u!.name} (${u!.role})` }, { at: iso(), what: `Auto-assigned to ${fname} · SLA ${row.sla_h} h started` }, { at: iso(), what: getDB().flags.sms_enabled ? 'Consumer notified by SMS and app' : 'Consumer notified in app (SMS off)' }] }
    s.complaints.unshift(c); audit(u!, 'complaint_create', 'complaint', c.id); persist()
    return HttpResponse.json({ complaint: cmpRow(u!, c) }, { status: 201 })
  }),
  http.post('*/admin/wms/complaints/:id/:action', async ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const c = acw().complaints.find(x => x.id === params.id); if (!c) return sendError('NOT_FOUND', 'Complaint not found.')
    if (!seesNode(u!, c.dma_id, c.ulb_id)) return sendError('FORBIDDEN', 'This complaint is outside your scope.')
    if (!canEditCmp(u!, c)) return sendError('FORBIDDEN', u!.role === 'FE' ? 'You can update only complaints assigned to you.' : 'Your role can view complaints but not change them.')
    const b = await body(request); const who = `${u!.name} (${u!.role})`
    if (params.action === 'assign') {
      if (u!.role === 'FE') return sendError('FORBIDDEN', 'Field engineers cannot re-assign complaints.')
      if (!b.assignee_id || !b.assignee) return sendError('VALIDATION', 'Choose who to assign to.', { field: 'assignee' })
      c.assignee_id = b.assignee_id; c.assignee = String(b.assignee).replace(/ \((FE|CR)\)$/, ''); if (c.status === 'new') c.status = 'assigned'
      c.events.push({ at: iso(), what: `Assigned to ${b.assignee}`, who })
    } else if (params.action === 'status') {
      const order: CmpStatus[] = ['new', 'assigned', 'in_progress', 'resolved', 'closed']; const to = b.status as CmpStatus
      if (!order.includes(to)) return sendError('VALIDATION', 'Unknown status.')
      if (c.status === 'closed') return sendError('CONFLICT', 'This complaint is closed.')
      if (to === 'resolved' && (!b.note || String(b.note).trim().length < 5)) return sendError('VALIDATION', 'Write what was done (5 characters or more). The consumer sees this note.', { field: 'note' })
      if (to === 'closed' && c.status !== 'resolved') return sendError('CONFLICT', 'Resolve the complaint before closing it.')
      if (to === 'closed' && u!.role === 'FE') return sendError('FORBIDDEN', 'Closing is done by the control room or ULB admin.')
      if (b.status === 'in_progress' && c.status === 'resolved') c.resolved_at = undefined
      c.status = to; if (to === 'resolved') c.resolved_at = iso(); if (to === 'closed') c.closed_at = iso()
      c.events.push({ at: iso(), what: to === 'resolved' ? `Resolved · ${b.note}` : to === 'closed' ? 'Closed' : to === 'in_progress' && b.reopen ? `Reopened · ${b.note || ''}` : `Status → ${to.replace('_', ' ')}${b.note ? ' · ' + b.note : ''}`, who })
      if (to === 'resolved') c.events.push({ at: iso(), what: getDB().flags.sms_enabled ? 'Consumer notified by SMS and app' : 'Consumer notified in app (SMS off)' })
    } else if (params.action === 'note') {
      if (!b.note || String(b.note).trim().length < 2) return sendError('VALIDATION', 'Write an update.', { field: 'note' })
      c.events.push({ at: iso(), what: `Update · ${b.note}`, who })
    } else return sendError('NOT_FOUND', 'Unknown action.')
    audit(u!, 'complaint_' + params.action, 'complaint', c.id); persist()
    return HttpResponse.json({ complaint: cmpRow(u!, c) })
  }),

  // ================================================================ SLA settings (maker-checker)
  http.get('*/admin/wms/complaint-slas', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const s = acw()
    return HttpResponse.json({ ulb_id: ulb, ulb_name: nodeName(ulb), rows: s.sla[ulb] || DEFAULT_SLA, can_edit: FULL.includes(u!.role), pending: s.sla_pending || null })
  }),
  http.put('*/admin/wms/complaint-slas', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (!FULL.includes(u!.role)) return sendError('FORBIDDEN', 'Only Super Admin, Project Admin and ULB Admin change SLAs.')
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const s = acw(); if (s.sla_pending) return sendError('CONFLICT', `A change is already waiting for approval (${s.sla_pending}).`)
    const b = await body(request); const rows = b.rows as SlaRow[]; const old = s.sla[ulb] || DEFAULT_SLA
    for (const r of rows || []) { if (!Number.isInteger(r.sla_h) || r.sla_h < 1 || r.sla_h > 720) return sendError('VALIDATION', `${r.category}: SLA is 1–720 whole hours.`); if (!Number.isInteger(r.escalate_h) || r.escalate_h < 1 || r.escalate_h >= r.sla_h) return sendError('VALIDATION', `${r.category}: escalate before the SLA ends (1 to ${r.sla_h - 1} h).`) }
    const diff = rows.flatMap(r => { const o = old.find(x => x.category === r.category)!; const d: { field: string; before: string; after: string }[] = []
      if (o.sla_h !== r.sla_h) d.push({ field: `${r.category} SLA`, before: o.sla_h + ' h', after: r.sla_h + ' h' }); if (o.escalate_h !== r.escalate_h) d.push({ field: `${r.category} escalate after`, before: o.escalate_h + ' h', after: r.escalate_h + ' h' }); if (o.photo !== r.photo) d.push({ field: `${r.category} photo required`, before: o.photo ? 'Yes' : 'No', after: r.photo ? 'Yes' : 'No' }); return d })
    if (!diff.length) return sendError('VALIDATION', 'Nothing changed.')
    const res = makerChecker(u!, 'complaint_sla', `Complaint SLAs · ${nodeName(ulb)}`, 'complaint_sla', ulb, ulb, diff, { ulb, rows })
    s.sla_pending = getDB().approvals[0].id; persist(); return res
  }),

  // ================================================================ service requests
  http.get('*/admin/wms/service-requests', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u!, q)
    // Scope bar DMA / Sub-DMA via the connection's consumer record; requests with no connection stay at ULB level (UI-15).
    const rows = acw().requests.filter(r => { if (r.ulb_id !== ulb || !seesNode(u!, null, ulb)) return false; const con = r.connection ? consumers().find(c => c.consumer_no === r.connection) : null; return con ? scopeMatch(q, { dma_id: con.dma_id, sub_dma_id: con.sub_dma_id }, true) : !q.get('dma') })
    return HttpResponse.json({ ulb_name: nodeName(ulb), data: rows, can_edit: [...FULL, 'CR'].includes(u!.role) })
  }),
  http.post('*/admin/wms/service-requests/:id/:action', async ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'CR'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the ULB admin and control room handle service requests.')
    const r = acw().requests.find(x => x.id === params.id); if (!r || !seesNode(u!, null, r.ulb_id)) return sendError('NOT_FOUND', 'Request not found.')
    if (['completed', 'rejected'].includes(r.status)) return sendError('CONFLICT', 'This request is finished.')
    const b = await body(request)
    if (params.action === 'advance') { r.step = Math.min(r.steps.length - 1, r.step + 1); r.status = r.step === r.steps.length - 1 ? 'completed' : 'in_progress'; r.note = b.note || undefined }
    else if (params.action === 'wait') { if (!b.note) return sendError('VALIDATION', 'Say what the consumer must send.', { field: 'note' }); r.status = 'waiting'; r.note = b.note }
    else if (params.action === 'reject') { if (!b.note) return sendError('VALIDATION', 'Give the reason. The consumer sees it.', { field: 'note' }); r.status = 'rejected'; r.note = b.note }
    else return sendError('NOT_FOUND', 'Unknown action.')
    audit(u!, 'service_request_' + params.action, 'service_request', r.id); persist(); return HttpResponse.json({ request: r })
  }),

  // ================================================================ planned outage notices
  http.get('*/admin/wms/outages', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams)
    const areas = org().filter(n => (n.kind === 'dma' || n.kind === 'sub_dma') && ulbOf(n.id) === ulb).map(n => ({ id: n.id, label: `${n.code} ${n.kind === 'dma' ? n.name.replace(/^DMA-\d+ /, '') : n.name}`, connections: consumers().filter(c => n.kind === 'dma' ? c.dma_id === n.id : c.sub_dma_id === n.id).length }))
    const rows = acw().outages.filter(o => o.ulb_id === ulb).map(o => ({ ...o, status: outageStatus(o) })).sort((a, b) => Date.parse(b.from) - Date.parse(a.from))
    return HttpResponse.json({ ulb_name: nodeName(ulb), data: rows, areas, can_draft: [...FULL, 'CR'].includes(u!.role), can_publish: FULL.includes(u!.role), sms_enabled: getDB().flags.sms_enabled })
  }),
  http.post('*/admin/wms/outages', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'CR'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the control room and ULB admins create outage notices.')
    const b = await body(request); const ulb = ulbFor(u!, new URL(request.url).searchParams)
    const area = org().find(n => n.id === b.area_id); if (!area || ulbOf(area.id) !== ulb) return sendError('VALIDATION', 'Choose the area.', { field: 'area_id' })
    if (!b.reason || String(b.reason).trim().length < 3) return sendError('VALIDATION', 'Give the reason.', { field: 'reason' })
    const f = Date.parse(b.from), t = Date.parse(b.to)
    if (isNaN(f) || isNaN(t) || t <= f) return sendError('VALIDATION', 'Expected end must be after the start.', { field: 'to' })
    if (t < now()) return sendError('VALIDATION', 'The notice must end in the future.', { field: 'to' })
    if (!b.message_en || !b.message_hi) return sendError('VALIDATION', 'Write the message in Hindi and English.', { field: 'message' })
    if (String(b.message_en).length > 160 || String(b.message_hi).length > 160) return sendError('VALIDATION', 'Each message is 160 characters or less (one SMS).', { field: 'message' })
    const s = acw(); const publish = !!b.publish && FULL.includes(u!.role)
    const o = { id: nextId('OUT-' + ulb.slice(4).toUpperCase() + '-', s.outages), ulb_id: ulb, area_id: area.id, area: `${area.code} ${area.kind === 'dma' ? area.name.replace(/^DMA-\d+ /, '') : area.name}`, connections: consumers().filter(c => c.dma_id === area.id || c.sub_dma_id === area.id).length,
      reason: b.reason, from: new Date(f).toISOString(), to: new Date(t).toISOString(), message_en: b.message_en, message_hi: b.message_hi, channels: getDB().flags.sms_enabled ? ['App', 'SMS'] : ['App'], published: publish, created_by: u!.name, published_by: publish ? u!.name : undefined }
    s.outages.unshift(o); audit(u!, publish ? 'outage_publish' : 'outage_draft', 'outage', o.id); persist()
    return HttpResponse.json({ outage: { ...o, status: outageStatus(o) } }, { status: 201 })
  }),
  http.post('*/admin/wms/outages/:id/publish', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    if (!FULL.includes(u!.role)) return sendError('FORBIDDEN', 'Only the ULB admin publishes outage notices.')
    const o = acw().outages.find(x => x.id === params.id); if (!o || !seesNode(u!, null, o.ulb_id)) return sendError('NOT_FOUND', 'Notice not found.')
    if (o.published) return sendError('CONFLICT', 'Already published.'); if (Date.parse(o.to) < now()) return sendError('CONFLICT', 'This notice has already ended. Create a new one.')
    o.published = true; o.published_by = u!.name; audit(u!, 'outage_publish', 'outage', o.id); persist(); return HttpResponse.json({ outage: { ...o, status: outageStatus(o) } })
  }),

  // ================================================================ field faults
  http.get('*/admin/wms/faults', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams)
    const rows = acw().faults.filter(f => f.ulb_id === ulb && seesNode(u!, f.dma_id, ulb)).map(f => ({ ...f, dma_code: dmaCode(f.dma_id) }))
    return HttpResponse.json({ ulb_name: nodeName(ulb), data: rows, can_edit: [...FULL, 'CR'].includes(u!.role), expansion: expOn(ulb),
      alarms: ops().alarms.filter(a => a.ulb_id === ulb && !a.closed_at).slice(0, 30).map(a => ({ id: a.id, label: `${a.id} · ${a.rule}` })),
      complaints: acw().complaints.filter(c => c.ulb_id === ulb && !['resolved', 'closed'].includes(c.status)).slice(0, 40).map(c => ({ id: c.id, label: `${c.id} · ${c.category} · ${dmaCode(c.dma_id)}` })) })
  }),
  http.post('*/admin/wms/faults', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'CR', 'FE'].includes(u!.role)) return sendError('FORBIDDEN', 'Your role cannot report faults.')
    const b = await body(request); const s = acw()
    if (b.device_id) { const dup = s.faults.find(f => (f as any).device_id === b.device_id); if (dup) return HttpResponse.json({ fault: dup, duplicate: true }) }
    if (!b.asset || !b.type) return sendError('VALIDATION', 'Choose the asset and fault type.', { field: 'asset' })
    if (!b.note || String(b.note).trim().length < 5) return sendError('VALIDATION', 'Describe the fault (5 characters or more).', { field: 'note' })
    if (!(b.photos > 0)) return sendError('VALIDATION', 'Add at least one photo.', { field: 'photo' })
    const dma = b.dma_id || u!.scope.find(x => x.startsWith('dma_')) || 'dma_jhs_03'; const ulb = ulbOf(dma) || 'ulb_jhs'
    if (!seesNode(u!, dma, ulb)) return sendError('FORBIDDEN', 'This location is outside your scope.')
    const f = { id: nextId('FLT-' + ulb.slice(4).toUpperCase() + '-', s.faults.map(x => ({ id: x.id }))), ulb_id: ulb, dma_id: dma, asset: b.asset, title: `${b.asset} · ${String(b.type).toLowerCase()}`, reported_by: u!.name, at: b.captured_at || iso(), status: 'new' as const, note: String(b.note).trim(), gps: b.gps || '25.4510, 78.5699 ± 5 m', photo: `${b.photos} photo(s)`, linked: [], device_id: b.device_id }
    s.faults.unshift(f as any); audit(u!, 'fault_report', 'fault', f.id); persist(); return HttpResponse.json({ fault: f }, { status: 201 })
  }),
  http.post('*/admin/wms/faults/:id/:action', async ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'CR'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the control room and ULB admins review field faults.')
    const f = acw().faults.find(x => x.id === params.id); if (!f || !seesNode(u!, f.dma_id, f.ulb_id)) return sendError('NOT_FOUND', 'Fault not found.')
    const b = await body(request)
    if (params.action === 'review') { if (f.status === 'new') f.status = 'reviewed' }
    else if (params.action === 'link') {
      const ref = String(b.ref || ''); const isAlm = ref.startsWith('ALM-'); const tgt = isAlm ? ops().alarms.find(a => a.id === ref) : acw().complaints.find(c => c.id === ref)
      if (!tgt || tgt.ulb_id !== f.ulb_id) return sendError('VALIDATION', 'Choose an alarm or complaint in this ULB.', { field: 'ref' })
      if (!f.linked.includes(ref)) f.linked.push(ref); if (!tgt.linked.includes(f.id)) tgt.linked.push(f.id); f.status = 'linked'
    } else if (params.action === 'loss-event') {
      const st = ops(); const n = Math.max(0, ...st.loss.filter(e => e.ulb_id === f.ulb_id).map(e => Number(e.id.slice(-4)))) + 1
      const type = /burst/i.test(f.title) ? 'Burst' : /leak|overflow/i.test(f.title) ? 'Leak' : 'Unknown'
      const e: LossEvent = { id: (f.ulb_id === 'ulb_jhs' ? 'LE-JHS-' : 'LE-' + f.ulb_id.slice(4).toUpperCase() + '-') + String(n).padStart(4, '0'), ulb_id: f.ulb_id, dma_id: f.dma_id, type, category: typeCategory(type), detected_at: f.at, source: 'Field fault', location: f.asset, excess_m3h: type === 'Burst' ? 24 : type === 'Leak' ? 3 : 0, status: 'open', linked: [f.id], events: [{ at: iso(), what: `Created from ${f.id}`, who: u!.name }], created_by: u!.name }
      st.loss.unshift(e); f.linked.push(e.id); f.status = 'linked'; audit(u!, 'loss_event_from_fault', 'loss_event', e.id); persist()
      return HttpResponse.json({ fault: f, loss_event: e }, { status: 201 })
    } else return sendError('NOT_FOUND', 'Unknown action.')
    audit(u!, 'fault_' + params.action, 'fault', f.id); persist(); return HttpResponse.json({ fault: f })
  }),

  // ================================================================ assets
  http.get('*/admin/wms/assets', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const url = new URL(request.url); const q = url.searchParams; const ulb = ulbFor(u!, q)
    let rows = acw().assets.filter(a => a.ulb_id === ulb && seesNode(u!, a.dma_id, ulb))
    const term = (q.get('q') || '').toLowerCase(); if (term) rows = rows.filter(a => { const p = a.type === 'Pump' ? pumpByAsset(a.id) : undefined; return [a.id, a.name, ...(p ? [p.id, p.name, ...p.aliases] : [])].some(x => x.toLowerCase().includes(term)) })
    if (q.get('type')) rows = rows.filter(a => a.type === q.get('type')); if (q.get('dma')) rows = rows.filter(a => a.dma_id === q.get('dma'))
    if (q.get('condition')) rows = rows.filter(a => (a.condition || '—') === q.get('condition')); if (q.get('live') === '1') rows = rows.filter(a => a.tags.length > 0)
    const all = acw().assets.filter(a => a.ulb_id === ulb)
    return HttpResponse.json({ ...paginate(rows.map(a => ({ ...assetOut(a), dma_code: dmaCode(a.dma_id) })), url), ulb_name: nodeName(ulb), total_all: all.length, types: [...new Set(all.map(a => a.type))], conditions: [...new Set(all.map(a => a.condition || '—'))],
      dmas: [...new Set(all.map(a => a.dma_id).filter(Boolean) as string[])].sort().map(id => ({ id, code: dmaCode(id) })), can_edit: [...FULL, 'DE'].includes(u!.role) })
  }),
  http.get('*/admin/wms/assets/:id', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const a = acw().assets.find(x => x.id === params.id); if (!a) return sendError('NOT_FOUND', 'Asset not found.')
    if (!seesNode(u!, a.dma_id, a.ulb_id)) return sendError('FORBIDDEN', 'This asset is outside your scope.')
    const t = now(); const live = a.tags.slice(0, 8).map(tag => { const d = TAGS.find(x => x.id === tag || x.label === tag); return { tag, value: d ? +valueAt(d, t).toFixed(d.dec) : null, unit: d?.unit || '', label: d?.label || tag } })
    const alarms = ops().alarms.filter(al => al.ulb_id === a.ulb_id && a.tags.some(tg => al.tag.includes(tg))).map(al => ({ id: al.id, rule: al.rule, priority: al.priority, raised_at: al.raised_at, closed: !!al.closed_at }))
    const work = acw().work.filter(w => w.asset === a.id || w.asset === a.gis || (a.gis && w.asset.includes(a.gis))).map(w => ({ id: w.id, title: w.title, status: w.status, due: w.due }))
    return HttpResponse.json({ ...assetOut(a), dma_code: dmaCode(a.dma_id), live: live.map(l => ({ ...l, tag: tagId(l.tag) })), alarms, work, can_edit: [...FULL, 'DE'].includes(u!.role), expansion: expOn(a.ulb_id) })
  }),
  http.post('*/admin/wms/assets', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'DE'].includes(u!.role)) return sendError('FORBIDDEN', 'Only SA, PA, DE and UA add assets.')
    const b = await body(request); const ulb = ulbFor(u!, new URL(request.url).searchParams)
    if (!b.type || !b.name || String(b.name).trim().length < 2) return sendError('VALIDATION', 'Type and name are required.', { field: 'name' })
    const y = Number(b.installed); if (!Number.isInteger(y) || y < 1950 || y > new Date(now()).getUTCFullYear()) return sendError('VALIDATION', 'Installed year is between 1950 and this year.', { field: 'installed' })
    if (b.dma_id && ulbOf(b.dma_id) !== ulb) return sendError('VALIDATION', 'DMA is not in this ULB.', { field: 'dma_id' })
    const code = ({ Pump: 'PMP', Valve: 'VLV', 'Tank (OHT)': 'TNK', 'Flow meter': 'FM', 'Pressure transmitter': 'PT', 'PLC panel': 'PLC', Tubewell: 'TW', 'Pipe segment': 'PIP' } as Record<string, string>)[b.type] || 'OTH'
    const s = acw(); const a = { id: nextId(`AST-${code}-`, s.assets.filter(x => x.id.startsWith(`AST-${code}-`) && x.id.length === `AST-${code}-0000`.length && /^\d+$/.test(x.id.slice(-4)) && Number(x.id.slice(-4)) < 9000)), ulb_id: ulb, type: b.type, name: String(b.name).trim(), site: b.site || dmaCode(b.dma_id || null), dma_id: b.dma_id || null, installed: y, tags: [], condition: null, status: 'In service' }
    s.assets.unshift(a); audit(u!, 'asset_create', 'asset', a.id); persist(); return HttpResponse.json({ asset: a }, { status: 201 })
  }),

  // ================================================================ work orders (Phase 1 Expansion)
  http.get('*/admin/wms/work-orders', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u!, q)
    let rows = acw().work.filter(w => w.ulb_id === ulb && scopeMatch(q, { dma_id: w.dma_id ?? null, sub_dma_id: w.sub_dma_id ?? null }, true)); if (u!.role === 'FE') rows = rows.filter(w => w.assignee === u!.name)
    return HttpResponse.json({ ulb_name: nodeName(ulb), expansion: expOn(ulb), data: expOn(ulb) ? rows.map(woOut) : [], scoped: !!(q.get('dma') || q.get('sub')), can_create: [...FULL, 'CR'].includes(u!.role), can_verify: [...FULL, 'CR'].includes(u!.role),
      types: WO_TYPES, spares: SPARES, pm: PM_PLAN, predict: PREDICT, fes: [...new Set(acw().work.map(w => w.assignee))] })
  }),
  // ================================================================ maintenance signals (WEB-DTW-10; TP-54, TP-21, TP-22)
  http.get('*/admin/wms/maintenance-signals', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u!, q); const t = now(); const nd = ops().notice_days
    const predict = PREDICT.map(p => ({ ...p, asset: p.asset, dma_id: pumpRec(p.pump)?.dma_id ?? null, sub_dma_id: null })).filter(p => ulb === 'ulb_jhs' && scopeMatch(q, p))
    const battery = batterySignals().filter(r => r.dma_id?.startsWith('dma_' + ulb.slice(4) + '_') && seesNode(u!, r.dma_id, ulb) && scopeMatch(q, r, true))
    const calibration = ops().sensors.filter(s => s.ulb_id === ulb).map(s => { const r = tagRec(s.tag); const d = Math.ceil((Date.parse(s.due + 'T00:00:00+05:30') - t) / 86400e3)
      return { ...s, tag: r?.id ?? s.tag, dma_id: r?.dma_id ?? null, sub_dma_id: null, asset: r?.gis?.match(/AST-[A-Z]+-\d+/)?.[0] ?? null, days: d, status: d < 0 ? 'overdue' : d <= nd ? 'due_soon' : 'ok' } })
      .filter(s => scopeMatch(q, s)).sort((a, b) => a.days - b.days)
    return HttpResponse.json({ ulb_name: nodeName(ulb), expansion: expOn(ulb), notice_days: nd, battery_min_v: BATTERY_MIN_V, predict: expOn(ulb) ? predict : [], battery, calibration })
  }),
  http.get('*/admin/wms/work-orders/:id', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const w = acw().work.find(x => x.id === params.id); if (!w) return sendError('NOT_FOUND', 'Work order not found.')
    if (u!.role === 'FE' ? w.assignee !== u!.name : !seesNode(u!, null, w.ulb_id)) return sendError('FORBIDDEN', 'This work order is outside your scope.')
    if (!expOn(w.ulb_id)) return sendError('FORBIDDEN', 'Work orders are Phase 1 Expansion and are off for this ULB.')
    return HttpResponse.json({ ...woOut(w), dma_code: w.dma_id ? dmaCode(w.dma_id) : null, can_verify: [...FULL, 'CR'].includes(u!.role) && w.status === 'done', can_work: w.assignee === u!.name && !['done', 'verified'].includes(w.status) })
  }),
  http.post('*/admin/wms/work-orders', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    if (![...FULL, 'CR'].includes(u!.role)) return sendError('FORBIDDEN', 'Only the control room and ULB admins raise work orders.')
    const ulb = ulbFor(u!, new URL(request.url).searchParams); if (!expOn(ulb)) return sendError('FORBIDDEN', 'Work orders are Phase 1 Expansion and are off for this ULB.')
    const b = await body(request); if (!b.title || !b.asset || !b.assignee || !b.due) return sendError('VALIDATION', 'Title, asset, assignee and due date are required.')
    const tpl = WO_TYPES.find(t => t.type === b.wo_type); const s = acw()
    const w: WorkOrder = { id: nextId('WO-' + ulb.slice(4).toUpperCase() + '-', s.work), ulb_id: ulb, title: b.title, asset: b.asset, type: b.type === 'Preventive' ? 'Preventive' : 'Corrective', assignee: b.assignee, due: b.due, status: 'assigned', source: b.source || undefined,
      checklist: (tpl?.steps || ['On site', 'Work done', 'Photo after']).map(item => ({ item, done: false })), evidence: {}, events: [{ at: iso(), what: 'Raised' + (b.source ? ` from ${b.source}` : ''), who: `${u!.name} (${u!.role})` }], ...woDma(s, b.asset, b.source || undefined) }
    s.work.unshift(w)
    if (b.source) { const f = s.faults.find(x => x.id === b.source); if (f && !f.linked.includes(w.id)) { f.linked.push(w.id); f.status = 'linked' } const c = s.complaints.find(x => x.id === b.source); if (c && !c.linked.includes(w.id)) c.linked.push(w.id) }
    audit(u!, 'work_order_create', 'work_order', w.id); persist(); return HttpResponse.json({ work_order: w }, { status: 201 })
  }),
  http.post('*/admin/wms/work-orders/:id/:action', async ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const w = acw().work.find(x => x.id === params.id); if (!w || (u!.role === 'FE' ? w.assignee !== u!.name : !seesNode(u!, null, w.ulb_id))) return sendError('NOT_FOUND', 'Work order not found.')
    if (!expOn(w.ulb_id)) return sendError('FORBIDDEN', 'Work orders are Phase 1 Expansion and are off for this ULB.')
    if (['start', 'check', 'evidence', 'complete'].includes(String(params.action))) {
      // Field execution (APP-OP-19/20): only the assignee.
      if (w.assignee !== u!.name) return sendError('FORBIDDEN', 'Only the assigned field engineer works on this order.')
      if (['done', 'verified'].includes(w.status)) return sendError('CONFLICT', 'This work order is already done.')
      const b = await body(request); const who = `${u!.name} (${u!.role})`
      if (params.action === 'start') { w.status = 'in_progress'; w.events.push({ at: iso(), what: 'Work started on site', who }) }
      else if (params.action === 'check') { const c = w.checklist.find(x => x.item === b.item); if (!c) return sendError('VALIDATION', 'Unknown checklist item.'); c.done = !!b.done; if (w.status === 'assigned') w.status = 'in_progress' }
      else if (params.action === 'evidence') { w.evidence = { ...w.evidence, ...b } }
      else {
        if (w.checklist.some(c => !c.done)) return sendError('CONFLICT', 'Tick every checklist step first.')
        if (!w.evidence.before || !w.evidence.after) return sendError('VALIDATION', 'Before and after photos are required.')
        if (!w.evidence.gps) return sendError('VALIDATION', 'GPS position is required (within 50 m of the asset).')
        w.status = 'done'; w.evidence.time_on_site = w.evidence.time_on_site || '1 h 05 min'; w.events.push({ at: iso(), what: 'Marked done', who })
      }
      audit(u!, 'work_order_' + params.action, 'work_order', w.id); persist(); return HttpResponse.json({ work_order: w })
    }
    if (![...FULL, 'CR'].includes(u!.role)) return sendError('FORBIDDEN', 'Only UA and CR verify work orders.')
    if (w.status !== 'done') return sendError('CONFLICT', 'Only work marked done can be verified or sent back.')
    const b = await body(request)
    if (params.action === 'verify') { if (w.checklist.some(c => !c.done)) return sendError('CONFLICT', 'Checklist is not complete.'); w.status = 'verified'; w.events.push({ at: iso(), what: 'Verified and closed', who: `${u!.name} (${u!.role})` }) }
    else if (params.action === 'reject') { if (!b.note || String(b.note).trim().length < 5) return sendError('VALIDATION', 'Say what must be redone (5 characters or more).', { field: 'note' }); w.status = 'in_progress'; w.events.push({ at: iso(), what: `Sent back · ${b.note}`, who: `${u!.name} (${u!.role})` }) }
    else return sendError('NOT_FOUND', 'Unknown action.')
    audit(u!, 'work_order_' + params.action, 'work_order', w.id); persist(); return HttpResponse.json({ work_order: w })
  }),
]
