// BA prompt v1.6 batch 5d: GIS attribute updates, emergency response and the periodic water audit. Mock paths /admin/v16/*.
// GIS bulk updates change attribute values only (never geometry, never a command to the network, SEC-01); each is a new
// minor GIS version and audited. The water audit is NRW data, so the Viewer gets 403 (AR-05).
import { http, HttpResponse } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser, scopeIds } from '../util'
import { ops } from '../../seed/ops'
import { acw } from '../../seed/acw'
import { expFeaturesOn } from '../../projects'
import { iwaBalance } from '../../iwa'
import { iwaInputFor } from './iwa'

const body = async (r: Request) => (await r.json().catch(() => ({}))) as any
function guard(request: Request, roles?: string[]) { const u = currentUser(request); if (!u) return { err: sendError('UNAUTHENTICATED', 'Sign in to continue.') }; if (roles && !roles.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role cannot do this.') }; return { u } }
const T = (h: number, m: number, d = 8) => new Date(Date.UTC(2026, 11, d, h - 5, m - 30)).toISOString() // IST → UTC

interface V16Ops {
  gis: { version: string; minor: number; overrides: Record<string, Record<string, { value: string; at: string; by: string; reason: string; before?: string }>> }
  emergency: { id: string; title: string; dma: string; sub: string; started: string; lead: string; state: 'active' | 'closed'; closed_at?: string; close_note?: string
    timeline: { at: string; what: string; who: string }[]; notice: boolean }
  audit_signoff: Record<string, { prepared: string; prepared_at: string; reviewed?: string; reviewed_at?: string; approved?: string; approved_at?: string }>
}
export function v16ops(): V16Ops {
  const d = getDB() as any
  if (!d.records.v16ops) {
    d.records.v16ops = {
      gis: { version: 'v7', minor: 0, overrides: { 'SV-16': { status: { value: 'Closed', at: T(9, 10), by: 'Amit Verma (FE)', reason: 'Closed for repair on DMA-03 main' } } } },
      emergency: { id: 'EMG-JHS-0007', title: 'Burst on DMA-03 main', dma: 'dma_jhs_03', sub: 'dma_jhs_03_a', started: T(6, 40), lead: 'Suresh Yadav (CR)', state: 'active', notice: false,
        timeline: [{ at: T(6, 40), what: 'Alarm raised ALM-JHS-2301 (pressure drop, DMA-03 inlet)', who: 'System' }, { at: T(7, 5), what: 'Fault report from field', who: 'Amit Verma (FE)' }, { at: T(7, 12), what: 'Emergency opened, lead assigned', who: 'Suresh Yadav (CR)' }] },
      audit_signoff: { ulb_jhs: { prepared: 'Ravi Sharma (UA)', prepared_at: T(10, 0, 9) } },
    } as V16Ops
    persist()
  }
  return d.records.v16ops
}

const oneOf = (l: string[]) => (v: string) => l.includes(v) ? '' : `use one of ${l.join(', ')}`
const num = (lo: number, hi: number, int = false) => (v: string) => { const n = Number(v); return v === '' || !Number.isFinite(n) || n < lo || n > hi || (int && !Number.isInteger(n)) ? `a ${int ? 'whole ' : ''}number from ${lo} to ${hi}` : '' }
const pat = (re: RegExp, ex: string) => (v: string) => re.test(v) ? '' : `write it like ${ex}`
const DN = ['50', '63', '75', '80', '90', '100', '110', '125', '150', '160', '200', '250', '300', '350', '400', '450', '500', '600', '700', '800', '900', '1000', '1200']
export const GIS_EDIT: Record<string, Record<string, (v: string) => string>> = {
  pipes: { dia: oneOf(DN), mat: oneOf(['DI', 'CI', 'HDPE', 'PVC', 'uPVC', 'MS', 'GI', 'AC', 'PSC']), rough: num(60, 150), road: (v: string) => v.length > 60 ? 'at most 60 characters' : '', dma: pat(/^DMA-\d{2}$/, 'DMA-03'), sub: pat(/^\d{1,2}[A-Z]$/, '3A'), condition: oneOf(['Good', 'Fair', 'Poor']) },
  valves: { status: oneOf(['Open', 'Closed', 'Partly open']), operable: oneOf(['Yes', 'No']), dia: oneOf(DN) },
  consumers: { dma: pat(/^DMA-\d{2}$/, 'DMA-03'), sub: pat(/^\d{1,2}[A-Z]$/, '3A'), pipe: pat(/^P-\d+$/, 'P-369'), base: num(0, 50) },
}
export const v16OpsHandlers = [
  // WEB-M4-03 attribute table and bulk point updates (M4-07, M4-22)
  http.get('*/admin/v16/gis/overrides', ({ request }) => { const { u, err } = guard(request); if (err) return err
    const g = v16ops().gis; return HttpResponse.json({ version: g.minor ? `${g.version}.${g.minor}` : g.version, overrides: g.overrides, can_edit: ['SA', 'PA', 'UA', 'DE'].includes(u!.role) }) }),
  http.post('*/admin/v16/gis/bulk', async ({ request }) => { const { u, err } = guard(request, ['SA', 'PA', 'UA', 'DE']); if (err) return err
    const b = await body(request); const ids: string[] = b.ids || []
    if (!ids.length) return sendError('VALIDATION', 'Select at least one feature.')
    if (ids.length > 500) return sendError('VALIDATION', 'At most 500 features per bulk update.')
    const ALLOWED: Record<string, string[]> = { status: ['Open', 'Closed', 'Partly open'], operable: ['Yes', 'No'], condition: ['Good', 'Fair', 'Poor'] }
    if (!ALLOWED[b.field]) return sendError('VALIDATION', 'Only status, operable and condition can be bulk-updated. Geometry is never changed here.', { field: 'field' })
    if (!ALLOWED[b.field].includes(b.value)) return sendError('VALIDATION', `Value must be one of ${ALLOWED[b.field].join(', ')}.`, { field: 'value' })
    if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason (kept with the GIS version).', { field: 'reason' })
    const g = v16ops().gis; g.minor++; const at = new Date(now()).toISOString(); const by = `${u!.name} (${u!.role})`
    for (const id of ids) { g.overrides[id] = g.overrides[id] || {}; g.overrides[id][b.field] = { value: b.value, at, by, reason: b.reason } }
    const ver = `${g.version}.${g.minor}`; audit(u!, 'gis.bulk_update', ver, `${ids.length} features · ${b.field} = ${b.value} · ${b.reason}`); persist()
    return HttpResponse.json({ version: ver, updated: ids.length, message: `${ids.length} features updated. GIS ${g.version}${g.minor > 1 ? '.' + (g.minor - 1) : ''} → ${ver}.` }) }),
  // WEB-M4-03 single-record attribute edit (Shanky 18-12-2026): attribute values only, never geometry; a reason, a new minor
  // GIS version and an audit row with before → after. PRD M4-07 says read-only (S46 R-03/R-05): see D-153.
  http.post('*/admin/v16/gis/edit', async ({ request }) => { const { u, err } = guard(request, ['SA', 'PA', 'UA', 'DE']); if (err) return err
    const b = await body(request); const spec = GIS_EDIT[b.layer]; if (!spec) return sendError('VALIDATION', 'Unknown layer.', { field: 'layer' })
    if (!b.id || typeof b.changes !== 'object' || !Object.keys(b.changes).length) return sendError('VALIDATION', 'Change at least one value.', { field: 'changes' })
    for (const [f, v] of Object.entries(b.changes as Record<string, string>)) { const rule = spec[f]; if (!rule) return sendError('VALIDATION', `${f} cannot be edited here. Geometry and IDs are changed only by a new GIS upload.`, { field: f }); const msg = rule(String(v ?? '').trim()); if (msg) return sendError('VALIDATION', `${f}: ${msg}`, { field: f }) }
    if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason (kept with the GIS version).', { field: 'reason' })
    const g = v16ops().gis; g.minor++; const at = new Date(now()).toISOString(); const by = `${u!.name} (${u!.role})`; const before = b.before || {}
    g.overrides[b.id] = g.overrides[b.id] || {}
    for (const [f, v] of Object.entries(b.changes as Record<string, string>)) g.overrides[b.id][f] = { value: String(v).trim(), at, by, reason: b.reason, before: before[f] != null ? String(before[f]) : undefined } as any
    const ver = `${g.version}.${g.minor}`; audit(u!, 'gis.attribute_edit', b.id, `${b.layer} ${b.id} · ${Object.entries(b.changes).map(([f, v]) => `${f} ${before[f] ?? '—'} → ${v}`).join(', ')} · ${b.reason} · GIS ${ver}`); persist()
    return HttpResponse.json({ version: ver, id: b.id, message: `${b.id} updated. GIS ${ver}.` }) }),
  // WEB-M5-09 emergency response view (TP-19)
  http.get('*/admin/v16/emergency', ({ request }) => { const { u, err } = guard(request); if (err) return err
    const e = v16ops().emergency; if (!scopeIds(u!).has('ulb_jhs')) return sendError('NOT_FOUND', 'No emergency in your scope.')
    const alarms = ops().alarms.filter(a => a.dma_id === e.dma && !a.closed_at); const since = Date.parse(e.started)
    const complaints = acw().complaints.filter(c => c.dma_id === e.dma && Date.parse(c.raised_at) >= since - 3 * 86400e3)
    const consumers = getDB().org.find(n => n.id === e.sub)?.connections || 214
    return HttpResponse.json({ ...e, alarms: alarms.map(a => ({ id: a.id, rule: a.rule, priority: a.priority, raised_at: a.raised_at, ack: !!a.ack_at })), complaints: complaints.slice(0, 20).map(c => ({ id: c.id, category: c.category, raised_at: c.raised_at, status: c.status })),
      work_orders: acw().work.filter(w => w.ulb_id === 'ulb_jhs' && !['done', 'verified'].includes(w.status)).slice(0, 6).map(w => ({ id: w.id, title: w.title, assignee: w.assignee, status: w.status, due: w.due })),
      consumers_affected: consumers, wo_enabled: expFeaturesOn('ulb_jhs'), can_act: ['SA', 'PA', 'UA', 'CR'].includes(u!.role) }) }),
  http.post('*/admin/v16/emergency/:action', async ({ request, params }) => { const { u, err } = guard(request, ['SA', 'PA', 'UA', 'CR']); if (err) return err
    const e = v16ops().emergency; const b = await body(request); const at = new Date(now()).toISOString(); const who = `${u!.name} (${u!.role})`
    if (e.state === 'closed') return sendError('CONFLICT', 'This emergency is closed.')
    if (params.action === 'note') { if (String(b.text || '').trim().length < 3) return sendError('VALIDATION', 'Write what was done.', { field: 'text' }); e.timeline.push({ at, what: b.text, who }) }
    else if (params.action === 'notice') { if (e.notice) return sendError('CONFLICT', 'An outage notice was already sent.'); e.notice = true
      e.timeline.push({ at, what: `Outage notice sent to ${getDB().org.find(n => n.id === e.sub)?.connections || 214} consumers (app${getDB().flags.sms_enabled ? ', SMS' : ''})`, who }) }
    else if (params.action === 'close') { if (String(b.note || '').trim().length < 5) return sendError('VALIDATION', 'Give a closing note (cause and fix).', { field: 'note' })
      e.state = 'closed'; e.closed_at = at; e.close_note = b.note; e.timeline.push({ at, what: 'Emergency closed: ' + b.note, who }) }
    else return sendError('NOT_FOUND', 'Unknown action.')
    audit(u!, 'emergency.' + params.action, e.id, b.text || b.note || ''); persist(); return HttpResponse.json({ ok: true }) }),
  // WEB-M5-11 periodic water audit report (TP-11)
  http.get('*/admin/v16/water-audit', ({ request }) => { const { u, err } = guard(request); if (err) return err
    if (['VW', 'SUP', 'CO'].includes(u!.role)) return sendError('FORBIDDEN', 'Your role has no access to NRW and loss data.')
    const ulb = new URL(request.url).searchParams.get('ulb') || 'ulb_jhs'; if (!scopeIds(u!).has(ulb)) return sendError('FORBIDDEN', 'This ULB is outside your scope.')
    const dmas = getDB().org.filter(n => n.kind === 'dma' && n.parent_id === ulb)
    const sum: Record<string, number> = {}; const byDma: { code: string; nrw_pct: number | null; note?: string }[] = []
    for (const d of dmas) { const inp = iwaInputFor(d.id, 'week'); if (!inp) continue; const r = iwaBalance(inp)
      byDma.push({ code: d.code, nrw_pct: r.nrw_pct, note: inp.awaiting })
      if (r.nrw_pct === null) continue
      for (const bx of r.boxes) if (bx.value !== null) sum[bx.key] = (sum[bx.key] || 0) + bx.value }
    const siv = sum.siv || 0; const line = (k: string, l: string, basis: string) => ({ key: k, label: l, m3: Math.round(sum[k] || 0), pct: siv ? +(((sum[k] || 0) / siv) * 100).toFixed(1) : null, basis })
    const s = v16ops().audit_signoff[ulb] || null
    return HttpResponse.json({ ulb, ulb_name: getDB().org.find(n => n.id === ulb)?.name, period: '01-12-2026 – 07-12-2026 (week)', lines: [
      line('siv', 'System input volume', 'DMA inlet bulk meters (SCADA)'), line('bmc', 'Billed metered', 'Smart meters'), line('buc', 'Billed unmetered', 'Flat rate'), line('uac', 'Unbilled authorised', 'Logged'),
      line('al', 'Apparent losses', 'Unauthorised use + meter inaccuracy (estimate)'), line('rl', 'Real losses', 'Balance'), line('nrw', 'Non-revenue water', 'SIV − revenue water')],
      by_dma: byDma.sort((a, b) => (b.nrw_pct ?? -1) - (a.nrw_pct ?? -1)), excluded: byDma.filter(d => d.nrw_pct === null).length, signoff: s,
      can_review: ['MG', 'SA', 'PA'].includes(u!.role), can_approve: ['SA', 'PA', 'UA'].includes(u!.role), me: `${u!.name} (${u!.role})` }) }),
  http.post('*/admin/v16/water-audit/sign', async ({ request }) => { const { u, err } = guard(request, ['SA', 'PA', 'UA', 'MG']); if (err) return err
    const b = await body(request); const ulb = b.ulb || 'ulb_jhs'; const s = v16ops().audit_signoff[ulb]; if (!s) return sendError('NOT_FOUND', 'No prepared audit.'); const me = `${u!.name} (${u!.role})`; const at = new Date(now()).toISOString()
    if (b.step === 'review') { if (!['MG', 'SA', 'PA'].includes(u!.role)) return sendError('FORBIDDEN', 'Management or an admin reviews the audit.'); if (s.prepared === me) return sendError('CONFLICT', 'The preparer cannot review their own audit.'); s.reviewed = me; s.reviewed_at = at }
    else if (b.step === 'approve') { if (!s.reviewed) return sendError('CONFLICT', 'The audit must be reviewed before approval.'); if (!['SA', 'PA', 'UA'].includes(u!.role)) return sendError('FORBIDDEN', 'An admin approves the audit.'); if (s.reviewed === me) return sendError('CONFLICT', 'The reviewer cannot also approve.'); s.approved = me; s.approved_at = at }
    else return sendError('VALIDATION', 'Unknown step.')
    audit(u!, 'water_audit.' + b.step, ulb, ''); persist(); return HttpResponse.json({ ok: true, signoff: s }) }),
]
