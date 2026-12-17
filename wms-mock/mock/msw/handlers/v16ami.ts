// BA prompt v1.6 batch 5c: meter and billing screens that were static v1.2 pages. Mock paths under /admin/v16/*.
// Meter reassignment and backdated re-billing go through maker-checker. Received readings are never edited (SEC-19):
// estimates and back-fills are stored beside them with a method flag.
import { http, HttpResponse } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, scopeIds, canSeePersonal, maskName } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { consumers } from '../../seed/consumers'
import { meters, meterByEui, dailyUse, ami, bills, compute, type Tariff } from '../../seed/ami'

const body = async (r: Request) => (await r.json().catch(() => ({}))) as any
const ADMIN = ['SA', 'PA', 'UA']
const inScope = (u: any, dma: string | null) => !dma || scopeIds(u).has(dma) || scopeIds(u).has('ulb_jhs')
function guard(request: Request, roles?: string[]) { const u = currentUser(request); if (!u) return { err: sendError('UNAUTHENTICATED', 'Sign in to continue.') }; if (roles && !roles.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role cannot change this.') }; return { u } }
const hash = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return ((x >>> 0) % 10000) / 10000 }

interface V16Ami {
  vendors: { id: string; name: string; status: 'live' | 'awaiting_docs'; version: string; ulbs: string; last_push: string | null; rejected: number; received: number; unit: string; factor: number; polarity: string; alarm_bits: string; battery: string; not_reporting_h: number; pull_url: string; secret_ref: string; rotated: string; pull_at: string; mapping: [string, string][] }[]
  imports: { id: string; file: string; rows: number; valid: number; errors: { row: number; key: string; rule: string; detail: string }[]; state: 'checked' | 'saved'; at: string; by: string }[]
  imported: { dev_eui: string; serial: string; vendor: string }[]
  notices: { email: boolean; templates: { event: string; channel: 'Push' | 'Email' | 'SMS'; lang: string; tpl: string; state: string }[] }
  backfilled: string[]
  replacements: { id: string; meter: string; action: string; close: string; closing: number; new_meter: string | null; opening: number; to_conn: string | null; reason: string; state: 'pending' | 'approved' | 'rejected'; approval: string }[]
  rebills: { id: string; tariff: string; from: string; bills: number; net: number; state: 'pending' | 'approved' | 'rejected'; approval: string }[]
}
export function v16ami(): V16Ami {
  const d = getDB() as any
  if (!d.records.v16ami) {
    d.records.v16ami = {
      vendors: [
        { id: 'ripple', name: 'Ripple', status: 'live', version: 'v3 · verified 21-11-2026', ulbs: 'Jhansi, Lakhimpur', last_push: '2026-12-08T00:34:00.000Z', rejected: 12, received: 10412, unit: 'm³', factor: 0.001, polarity: 'Positive = forward', alarm_bits: '12, 13, 38 (Leakage, OverFlow, Water_Flow)', battery: '3.0 – 3.6', not_reporting_h: 24, pull_url: 'https://api.ripple-hes.example/v2/reads', secret_ref: '••••7f2a', rotated: '2026-10-01', pull_at: '07:30',
          mapping: [['DevEUI', 'meter.dev_eui'], ['TotalForwardFlow[]', 'meter_reading.raw_total'], ['Date_Time', 'meter_reading.time (device)'], ['Voltage', 'meter_report.voltage'], ['AlarmFlags', 'meter_report.flags']] },
        { id: 'xylem', name: 'Xylem', status: 'awaiting_docs', version: 'v1 · not verified', ulbs: '—', last_push: null, rejected: 0, received: 0, unit: 'm³', factor: 0.001, polarity: 'Positive = forward', alarm_bits: 'To confirm with vendor', battery: '3.0 – 3.6', not_reporting_h: 24, pull_url: '', secret_ref: '', rotated: '', pull_at: '07:30', mapping: [] },
        { id: 'baylan', name: 'Baylan', status: 'awaiting_docs', version: '—', ulbs: '—', last_push: null, rejected: 0, received: 0, unit: 'm³', factor: 0.001, polarity: 'Positive = forward', alarm_bits: 'To confirm with vendor', battery: '3.0 – 3.6', not_reporting_h: 24, pull_url: '', secret_ref: '', rotated: '', pull_at: '07:30', mapping: [] },
      ],
      imports: [], imported: [],
      notices: { email: true, templates: [
        { event: 'bill.issued', channel: 'Push', lang: 'Hindi, English', tpl: 'BILL_ISSUED v2', state: 'Active' }, { event: 'bill.issued', channel: 'Email', lang: 'Hindi, English', tpl: 'BILL_ISSUED_EMAIL v1', state: 'Active' },
        { event: 'bill.issued', channel: 'SMS', lang: 'Hindi, English', tpl: 'BILL_ISSUED_SMS v1 · DLT 1107…', state: 'Awaiting DLT' }, { event: 'bill.due_soon', channel: 'Push', lang: 'Hindi, English', tpl: 'BILL_DUE v1', state: 'Active' },
        { event: 'payment.received', channel: 'Push', lang: 'Hindi, English', tpl: 'PAYMENT_OK v1', state: 'Active' }] },
      backfilled: [], replacements: [], rebills: [],
    } as V16Ami
    persist()
  }
  return d.records.v16ami
}
ON_APPROVE.meter_reassign = a => { const r = v16ami().replacements.find(x => x.id === a.entity_id); if (r) r.state = 'approved' }
ON_REJECT.meter_reassign = a => { const r = v16ami().replacements.find(x => x.id === a.entity_id); if (r) r.state = 'rejected' }
ON_APPROVE.rebill = a => { const r = v16ami().rebills.find(x => x.id === a.entity_id); if (r) r.state = 'approved' }
ON_REJECT.rebill = a => { const r = v16ami().rebills.find(x => x.id === a.entity_id); if (r) r.state = 'rejected' }

/** Backdated tariff impact (M3-18): re-compute issued bills of the category with the new tariff from its effective date. */
function rebillImpact(tariffId: string, pct: number) {
  const t = ami().tariffs.find(x => x.id === tariffId); if (!t) return null
  const nt: Tariff = { ...t, fixed: +(t.fixed * (1 + pct / 100)).toFixed(2), slabs: t.slabs.map(s => ({ ...s, rate: +(s.rate * (1 + pct / 100)).toFixed(2) })) }
  const cat = new Map(consumers().map(c => [c.id, c.category]))
  const rows = bills('2611').filter(b => cat.get(b.consumer_id) === t.category && b.state !== 'held').map(b => { const n = compute(nt, b.kl).total
    return { bill: b.id, connection: b.connection, old: b.amount, new: n, diff: +(n - b.amount).toFixed(2), paid: b.state === 'paid', handling: b.state === 'paid' ? 'Add to next bill' : 'Revise bill (v2)' } }).filter(r => r.diff !== 0)
  return { tariff: t, rows, net: +rows.reduce((a, r) => a + r.diff, 0).toFixed(2), paid: rows.filter(r => r.paid).length }
}

export const v16AmiHandlers = [
  // WEB-M3-06 vendor adapters (CA-10, M3-01/02/08/09)
  http.get('*/admin/v16/vendors', ({ request }) => { const { u, err } = guard(request); if (err) return err
    return HttpResponse.json({ data: v16ami().vendors.map(v => ({ ...v, rotate_due: v.rotated ? new Date(Date.parse(v.rotated) + 90 * 86400e3).toISOString() : null })), can_edit: ['SA', 'PA'].includes(u!.role) }) }),
  http.post('*/admin/v16/vendors/:id/decode', async ({ request, params }) => { const { err } = guard(request); if (err) return err
    const v = v16ami().vendors.find(x => x.id === params.id); if (!v) return sendError('NOT_FOUND', 'Vendor not found.')
    if (v.status !== 'live') return sendError('CONFLICT', `${v.name} decoding is not verified yet (awaiting vendor documents). Nothing is stored from this vendor.`)
    let p: any; try { p = JSON.parse((await body(request)).payload || '') } catch { return sendError('VALIDATION', 'The sample is not valid JSON.', { field: 'payload' }) }
    const problems: string[] = []
    if (!/^[0-9A-F]{16}$/i.test(p.DevEUI || '')) problems.push('DevEUI must be 16 hex characters')
    if (!Array.isArray(p.TotalForwardFlow) || !p.TotalForwardFlow.length || p.TotalForwardFlow.some((x: any) => typeof x !== 'number')) problems.push('TotalForwardFlow must be a list of numbers')
    if (!Date.parse(p.Date_Time || '')) problems.push('Date_Time is not a date')
    if (problems.length) return sendError('VALIDATION', 'Frame rejected: ' + problems.join('; ') + '.', { problems })
    const m = meterByEui(p.DevEUI); const flags = Number(p.AlarmFlags || 0); const names = [[12, 'Leakage'], [13, 'OverFlow'], [38, 'Water_Flow']].filter(([b]) => Math.floor(flags / 2 ** (b as number)) % 2 === 1).map(x => x[1])
    const reads = (p.TotalForwardFlow as number[]).map((r, i) => ({ time: new Date(Date.parse(p.Date_Time) + i * 3600e3).toISOString(), m3: +(r * v.factor).toFixed(3) }))
    const decreasing = reads.some((r, i) => i && r.m3 < reads[i - 1].m3)
    return HttpResponse.json({ meter: m ? { id: m.id, connection: m.connection, status: m.status } : null, known: !!m, reads, voltage: p.Voltage ?? null, battery_ok: p.Voltage == null || (p.Voltage >= 3.0 && p.Voltage <= 3.6), flags: names,
      warnings: [!m && 'DevEUI is not in the meter register: the frame would go to the exceptions queue', decreasing && 'Register goes down inside the frame: flagged “Register decrease” (M3-03)'].filter(Boolean) }) }),
  http.put('*/admin/v16/vendors/:id', async ({ request, params }) => { const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const v = v16ami().vendors.find(x => x.id === params.id); if (!v) return sendError('NOT_FOUND', 'Vendor not found.'); const b = await body(request)
    // Inbound push key: a new key is returned once and only its last 4 characters are kept (SEC-05); revoke stops pushes at once.
    if (b.push_rotate) { const key = 'wms_pk_' + Array.from({ length: 32 }, (_, i) => '0123456789abcdef'[Math.floor(hash(String(now()) + i) * 16)]).join(''); (v as any).push_key = '••••' + key.slice(-4); (v as any).push_revoked = false; audit(u!, 'vendor.push_key_rotate', v.id, 'push key issued (shown once)'); persist(); return HttpResponse.json({ ok: true, key, message: 'New push key issued. Copy it now: it is not shown again.' }) }
    if (b.push_revoke) { (v as any).push_revoked = true; audit(u!, 'vendor.push_key_revoke', v.id, 'push key revoked'); persist(); return HttpResponse.json({ ok: true, message: 'Push key revoked. Pushes with it are refused from now.' }) }
    if (b.rotate) { v.rotated = new Date(now()).toISOString().slice(0, 10); v.secret_ref = '••••' + Math.floor(hash(String(now())) * 65535).toString(16).padStart(4, '0'); audit(u!, 'vendor.rotate', v.id, 'credential rotated (value never shown)'); persist(); return HttpResponse.json({ ok: true, message: 'New credential stored in the secrets store. The old one stops working in 24 h.' }) }
    const n = Number(b.not_reporting_h); if (!Number.isInteger(n) || n < 6 || n > 168) return sendError('VALIDATION', 'Not reporting after: whole hours from 6 to 168.', { field: 'not_reporting_h' })
    audit(u!, 'vendor.update', v.id, `not reporting after ${v.not_reporting_h} → ${n} h`); v.not_reporting_h = n; persist(); return HttpResponse.json({ ok: true, message: 'Saved.' }) }),
  // WEB-M3-03 bulk meter import (TP-46)
  http.get('*/admin/v16/meter-import', ({ request }) => { const { u, err } = guard(request); if (err) return err
    return HttpResponse.json({ data: v16ami().imports, can_edit: ADMIN.includes(u!.role), imported: v16ami().imported.length }) }),
  http.post('*/admin/v16/meter-import', async ({ request }) => { const { u, err } = guard(request, ADMIN); if (err) return err
    const b = await body(request); const lines = String(b.csv || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    if (!lines.length || !/serial/i.test(lines[0])) return sendError('VALIDATION', 'Use the template: first line serial,dev_eui,vendor,connection.', { field: 'csv' })
    if (lines.length - 1 > 20000) return sendError('VALIDATION', 'At most 20,000 rows per file.', { field: 'csv' })
    const used = new Set(meters().map(m => m.dev_eui).concat(v16ami().imported.map(m => m.dev_eui))); const conns = new Set(consumers().map(c => c.consumer_no)); const seen = new Set<string>()
    const errors: V16Ami['imports'][number]['errors'] = []; const ok: V16Ami['imported'] = []
    lines.slice(1).forEach((l, i) => { const [serial, eui, vendor, conn] = l.split(',').map(x => (x || '').trim()); const row = i + 2; const e = (rule: string, detail: string) => errors.push({ row, key: eui || serial, rule, detail })
      if (!/^[0-9A-F]{16}$/i.test(eui)) return e('DevEUI format', `Must be 16 hex characters (${eui.length} given)`)
      if (used.has(eui.toUpperCase())) return e('DevEUI already used', 'Linked to an existing meter')
      if (seen.has(eui.toUpperCase())) return e('Duplicate in file', 'Same DevEUI twice in this file')
      if (!['Ripple', 'Xylem', 'Baylan'].includes(vendor)) return e('Vendor unknown', `"${vendor}" – expected Ripple, Xylem or Baylan`)
      if (conn && !conns.has(conn)) return e('Connection not found', `${conn} not in this ULB`)
      seen.add(eui.toUpperCase()); ok.push({ dev_eui: eui.toUpperCase(), serial, vendor }) })
    const id = 'MIM-' + String(v16ami().imports.length + 1).padStart(4, '0')
    v16ami().imports.unshift({ id, file: b.file || 'meters.csv', rows: lines.length - 1, valid: ok.length, errors, state: 'checked', at: new Date(now()).toISOString(), by: u!.name });
    (v16ami() as any)['_pending_' + id] = ok; audit(u!, 'meter_import.check', id, `${ok.length} valid, ${errors.length} errors`); persist()
    return HttpResponse.json({ import: v16ami().imports[0] }, { status: 201 }) }),
  http.post('*/admin/v16/meter-import/:id/save', ({ request, params }) => { const { u, err } = guard(request, ADMIN); if (err) return err
    const s = v16ami() as any; const x = s.imports.find((y: any) => y.id === params.id); if (!x) return sendError('NOT_FOUND', 'Import not found.'); if (x.state === 'saved') return sendError('CONFLICT', 'Already saved.')
    const rows = s['_pending_' + x.id] || []; s.imported.push(...rows); delete s['_pending_' + x.id]; x.state = 'saved'; audit(u!, 'meter_import.save', x.id, `${rows.length} meters in store`); persist()
    return HttpResponse.json({ ok: true, message: `${rows.length} meters saved as “In store”.` }) }),
  // WEB-M3-18 bill notices (M3-19, CA-02)
  http.get('*/admin/v16/bill-notices', ({ request }) => { const { u, err } = guard(request); if (err) return err
    return HttpResponse.json({ ...v16ami().notices, sms: !!getDB().flags.sms_enabled, can_edit: ADMIN.includes(u!.role) }) }),
  http.put('*/admin/v16/bill-notices', async ({ request }) => { const { u, err } = guard(request, ADMIN); if (err) return err
    const b = await body(request); const n = v16ami().notices
    if (b.channel === 'SMS' && !getDB().flags.sms_enabled) return sendError('CONFLICT', 'SMS is locked until the SMS provider is configured (feature flag).')
    if (b.channel === 'Email') { n.email = !!b.on; audit(u!, 'bill_notice.email', 'email', b.on ? 'on' : 'off') }
    persist(); return HttpResponse.json({ ok: true }) }),
  // WEB-M3-10 missing reads and estimates (M3-04, M3-10, F-05)
  http.get('*/admin/v16/gaps', ({ request }) => { const { u, err } = guard(request); if (err) return err
    const dma = new URL(request.url).searchParams.get('dma') || 'dma_jhs_03'; const ms = meters().filter(m => m.dma_id === dma && m.status !== 'in_store' && inScope(u, m.dma_id))
    const bf = new Set(v16ami().backfilled); const rows: any[] = []; let missing = 0, back = 0, est = 0, none = 0
    for (const m of ms) { const days = dailyUse(m, 7); const valid = Math.round(30 + hash(m.id) * 60)
      for (const d of days) if (d.m3 === null) { missing++
        const key = m.dev_eui + '|' + d.date
        if (bf.has(key)) { back++; rows.push({ meter: m.dev_eui, connection: m.connection, day: d.date, status: 'Back-filled', m3: +(m.avg_day_m3 * 1.02).toFixed(2), method: 'Late packet from meter buffer', valid: '—' }) }
        else if (m.status === 'faulty' || valid < 14) { none++; rows.push({ meter: m.dev_eui, connection: m.connection, day: d.date, status: 'Awaiting reading data', m3: null, method: '—', valid: m.status === 'faulty' ? 9 : valid }) }
        else { est++; rows.push({ meter: m.dev_eui, connection: m.connection, day: d.date, status: 'Estimated', m3: m.avg_day_m3, method: 'Same meter 90-day average (F-05)', valid }) } } }
    return HttpResponse.json({ dma, period: '01-12-2026 – 07-12-2026', meter_days: ms.length * 7, missing, back, est, none, rows: rows.slice(0, 400), can_pull: ADMIN.includes(u!.role) }) }),
  http.post('*/admin/v16/gaps/pull', async ({ request }) => { const { u, err } = guard(request, ADMIN); if (err) return err
    const dma = (await body(request)).dma || 'dma_jhs_03'; const s = v16ami(); let n = 0
    for (const m of meters().filter(x => x.dma_id === dma && x.status === 'not_reporting')) for (const d of dailyUse(m, 7)) if (d.m3 === null && hash(m.id + d.date) < 0.6) { const k = m.dev_eui + '|' + d.date; if (!s.backfilled.includes(k)) { s.backfilled.push(k); n++ } }
    audit(u!, 'gap_fill.pull', dma, `${n} meter-days back-filled from buffer`); persist(); return HttpResponse.json({ ok: true, filled: n, message: n ? `${n} meter-days back-filled from the meter buffer (≤ 6 days old). Estimates for those days are replaced.` : 'Nothing new in the vendor buffer.' }) }),
  // WEB-M3-05 meter replacement / move (TP-02, M1-12)
  http.get('*/admin/v16/meters-in-store', ({ request }) => { const { err } = guard(request); if (err) return err
    const used = new Set(v16ami().replacements.filter(r => r.state !== 'rejected').map(r => r.new_meter))
    return HttpResponse.json({ data: meters().filter(m => m.status === 'in_store' && !used.has(m.dev_eui)).slice(0, 25).map(m => ({ dev_eui: m.dev_eui, serial: m.serial })), history: v16ami().replacements }) }),
  http.post('*/admin/v16/meters/:id/replace', async ({ request, params }) => { const { u, err } = guard(request, ADMIN); if (err) return err
    const m = meterByEui(String(params.id)); if (!m) return sendError('NOT_FOUND', 'Meter not found.'); if (!inScope(u, m.dma_id)) return sendError('FORBIDDEN', 'This meter is outside your scope.')
    if (v16ami().replacements.some(r => r.meter === m.dev_eui && r.state === 'pending')) return sendError('CONFLICT', 'A change for this meter is already waiting for approval.')
    const b = await body(request); const close = Date.parse(b.close || ''); if (!close) return sendError('VALIDATION', 'Close date is DD-MM-YYYY.', { field: 'close' })
    if (m.installed && close < Date.parse(m.installed)) return sendError('VALIDATION', `Not before ${m.installed.split('-').reverse().join('-')} (link start).`, { field: 'close' })
    const closing = Number(b.closing); if (!isFinite(closing) || closing < m.register_m3) return sendError('VALIDATION', `Closing register must be at least the last received read (${m.register_m3.toFixed(3)} m³).`, { field: 'closing' })
    if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason.', { field: 'reason' })
    let newM: string | null = null, toConn: string | null = null
    if (b.action === 'replace') { const n = meterByEui(String(b.new_meter || '')); if (!n || n.status !== 'in_store') return sendError('VALIDATION', 'Pick an “In store” meter of this ULB.', { field: 'new_meter' }); newM = n.dev_eui
      const op = Number(b.opening); if (!isFinite(op) || op < 0 || op > 5) return sendError('VALIDATION', 'Opening register of a new meter is 0 to 5 m³.', { field: 'opening' }) }
    else { toConn = String(b.to_conn || ''); if (!consumers().some(c => c.consumer_no === toConn)) return sendError('VALIDATION', 'Connection not found.', { field: 'to_conn' }) }
    const id = 'MRP-' + String(v16ami().replacements.length + 1).padStart(4, '0')
    const res = makerChecker(u as any, 'meter_reassign', `${b.action === 'replace' ? 'Replace' : 'Move'} meter ${m.dev_eui}`, 'meter', id, m.dma_id || 'ulb_jhs',
      [{ field: 'Closing register', before: m.register_m3.toFixed(3), after: closing.toFixed(3) }, newM ? { field: 'New meter', before: m.dev_eui, after: newM } : { field: 'Connection', before: m.connection || '—', after: toConn! }])
    v16ami().replacements.unshift({ id, meter: m.dev_eui, action: b.action, close: new Date(close).toISOString(), closing, new_meter: newM, opening: Number(b.opening) || 0, to_conn: toConn, reason: b.reason, state: 'pending', approval: getDB().approvals[0].id }); persist(); return res }),
  // WEB-M3-11 consumer usage and high-use alerts (M3-11, M3-12, F-23)
  http.get('*/admin/v16/usage/:conn', ({ request, params }) => { const { u, err } = guard(request); if (err) return err
    if (u!.role === 'VW') return sendError('FORBIDDEN', 'Consumer usage is not available to the Viewer.')
    const c = consumers().find(x => x.consumer_no === decodeURIComponent(String(params.conn))); if (!c) return sendError('NOT_FOUND', 'Connection not found.')
    if (!scopeIds(u!).has(c.ulb_id)) return sendError('FORBIDDEN', 'This connection is outside your scope.')
    const m = meters().find(x => x.consumer_id === c.id); if (!m) return sendError('NOT_FOUND', 'No meter on this connection.')
    const daily = dailyUse(m, 60).map((d, i) => i === 58 ? { ...d, m3: d.m3 === null ? null : +(m.avg_day_m3 * 1.6).toFixed(3) } : d)
    const alerts: any[] = []
    daily.forEach((d, i) => { if (i < 30 || d.m3 === null) return; const w = daily.slice(i - 30, i).filter(x => x.m3 !== null); const avg = w.reduce((a, x) => a + x.m3!, 0) / (w.length || 1)
      if (d.m3 > 1.5 * avg) alerts.push({ date: d.date, alert: 'High use', detail: `${d.m3.toFixed(2)} m³ (1.5 × avg = ${(1.5 * avg).toFixed(2)})`, rule: 'F-23 · above 1.5 × 30-day average', via: getDB().flags.sms_enabled ? 'App · SMS' : 'App' }) })
    const last30 = daily.slice(-30).filter(x => x.m3 !== null); const avg30 = last30.reduce((a, x) => a + x.m3!, 0) / (last30.length || 1)
    return HttpResponse.json({ connection: c.consumer_no, name: canSeePersonal(u!) ? c.name : maskName(c.name), category: c.category, data_to: m.last_read, daily, avg30: +avg30.toFixed(3), yesterday: daily[daily.length - 2]?.m3 ?? null, alerts: alerts.reverse() }) }),
  // WEB-M3-17 backdated tariff and re-billing (M3-18)
  http.get('*/admin/v16/rebill', ({ request }) => { const { u, err } = guard(request, ['SA', 'PA', 'UA', 'MG']); if (err) return err
    const q = new URL(request.url).searchParams; const r = rebillImpact(q.get('tariff') || 'TRF-JHS-COM', Number(q.get('pct') || 10)); if (!r) return sendError('NOT_FOUND', 'Tariff not found.')
    return HttpResponse.json({ ...r, tariffs: ami().tariffs.filter(t => t.state === 'published').map(t => ({ id: t.id, name: t.name })), history: v16ami().rebills, can_submit: ADMIN.includes(u!.role) }) }),
  http.post('*/admin/v16/rebill', async ({ request }) => { const { u, err } = guard(request, ADMIN); if (err) return err
    const b = await body(request); const pct = Number(b.pct); if (!isFinite(pct) || pct === 0 || Math.abs(pct) > 50) return sendError('VALIDATION', 'Change is between −50 % and +50 % and not zero.', { field: 'pct' })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.from || '') || Date.parse(b.from) > now()) return sendError('VALIDATION', 'A backdated tariff starts on a past date.', { field: 'from' })
    if (v16ami().rebills.some(x => x.state === 'pending' && x.tariff === b.tariff)) return sendError('CONFLICT', 'A re-bill for this tariff is already waiting for approval.')
    const r = rebillImpact(b.tariff, pct); if (!r) return sendError('NOT_FOUND', 'Tariff not found.')
    const id = 'RBL-' + String(v16ami().rebills.length + 1).padStart(4, '0')
    const res = makerChecker(u as any, 'rebill', `Backdated tariff · ${r.tariff.name} ${pct > 0 ? '+' : ''}${pct} % from ${b.from.split('-').reverse().join('-')}`, 'tariff', id, r.tariff.ulb_id, [{ field: 'Bills affected', before: '0', after: String(r.rows.length) }, { field: 'Net change (₹)', before: '0', after: r.net.toFixed(2) }])
    v16ami().rebills.unshift({ id, tariff: b.tariff, from: b.from, bills: r.rows.length, net: r.net, state: 'pending', approval: getDB().approvals[0].id }); persist(); return res }),
]
