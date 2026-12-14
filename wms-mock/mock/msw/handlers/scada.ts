// STLM: live values, tags, trends (mock clock) and P&ID drafts / publish — SRS-M2-002/020.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser } from '../util'
import { snapshot, trend, TAGS } from '../../telemetry'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { DELIVERED_LIST } from '../../master'
import { scopeIds } from '../util'

export interface PidNode { id: string; t: string; x: number; y: number; l: string; tag?: string; site?: string; s?: string; /** symbol size in px (imported diagrams use 28–56) */ z?: number; src?: string; src_x?: number; src_y?: number }
export interface PidDoc { id: string; name: string; site: string; version: number; published: number; nodes: PidNode[]; edges: { id: string; source: string; target: string; dn?: string; material?: string; label?: string }[]; updated_at: string; updated_by: string
  /** v1.3 §5: published versions (snapshot, who, checker) and an open approval request for a Design Engineer's publish. */
  versions?: { version: number; at: string; by: string; checker?: string; note?: string; nodes: PidNode[]; edges: PidDoc['edges'] }[]; pending?: string | null
  /** D-59 DWG import: canvas size, pipe polylines with medium, ULB, and the import record (file hash, sheet, counts, decisions). */
  source?: 'manual' | 'dwg_import'; ulb_id?: string; kind?: 'site' | 'ulb' | 'page'; w?: number; h?: number; paths?: { d: string; m: string }[]; underlay?: string; dwg_import?: DwgImportRec }
export interface DwgImportRec { import_id: string; file_name: string; file_sha256: string; acad_version: string; sheet_index: number; sheet_title: string; dwg_no: string; revision: string; counts: Record<string, number>; decisions: { tag: string; state: string; action: string }[]; pipe_layers: Record<string, string>; created_by: string; created_at: string; sample?: boolean }
const TW3: PidDoc = { id: 'D-TW3', name: 'TW-3 Lahargird – site P&ID', site: 'TW3', version: 4, published: 3, updated_at: '2026-12-09T10:40:00.000Z', updated_by: 'Ankit Tiwari',
  nodes: [{ id: 'n1', t: 'TW', x: 40, y: 250, l: 'Tubewell TW-3', tag: 'HLT 303' }, { id: 'n2', t: 'SBP', x: 40, y: 80, l: 'Pump 001', tag: 'Pump 001.RUN' }, { id: 'n3', t: 'NRV', x: 230, y: 100, l: 'NRV' },
    { id: 'n4', t: 'PIT', x: 380, y: 40, l: 'PIT 301', tag: 'PIT 301' }, { id: 'n5', t: 'FIT', x: 500, y: 120, l: 'FIT 302', tag: 'FIT 302' }, { id: 'n6', t: 'NTU', x: 600, y: 20, l: 'NTU 304', tag: 'NTU 304' },
    { id: 'n7', t: 'RCA', x: 800, y: 20, l: 'RCA 305', tag: 'RCA 305' }, { id: 'n8', t: 'EOV', x: 760, y: 140, l: 'EOV 306' }, { id: 'n9', t: 'OHT', x: 920, y: 120, l: 'to OHT-7' }, { id: 'n10', t: 'PLC', x: 430, y: 300, l: 'PLC-1 (RTU 1)' }],
  edges: [['n1', 'n2'], ['n2', 'n3'], ['n3', 'n5'], ['n5', 'n8'], ['n8', 'n9'], ['n3', 'n4'], ['n5', 'n6']].map(([source, target], i) => ({ id: 'e' + i, source, target, dn: 'DN 200', material: 'DI (ductile iron)' })) }
const ULB: PidDoc = { id: 'D-JHS', name: 'Jhansi ULB layout', site: 'JHS', version: 2, published: 1, updated_at: '2026-12-09T04:35:00.000Z', updated_by: 'Ankit Tiwari',
  nodes: [['u1', 20, 70, 'Tubewells (12)', '', 'TW3'], ['u2', 230, 70, 'WTP Jhansi', 'st', 'WTP'], ['u3', 440, 20, 'CWR Lahargird', '', 'CWR'], ['u4', 440, 150, 'BPS-2 (demo site)', 'np', 'BPS2'], ['u5', 660, 20, 'OHT (Lahargird campus)', 'st', 'OHT7'],
    ['u6', 660, 150, 'OHT-2 Sadar', 'al', 'OHT2'], ['u7', 870, 90, 'DMA-03 inlet', '', 'DMA3'], ['u8', 230, 230, 'TW-7 Pichhore', 'al', 'TW7'], ['u9', 440, 280, 'TW-11 Babina Rd', 'off', 'TW11']].map(([id, x, y, l, s, site]) => ({ id, t: 'site', x, y, l, s, site } as PidNode)),
  edges: [['u1', 'u2'], ['u2', 'u3'], ['u3', 'u4'], ['u3', 'u5'], ['u4', 'u6'], ['u5', 'u7'], ['u6', 'u7'], ['u8', 'u2'], ['u9', 'u4']].map(([source, target], i) => ({ id: 'f' + i, source, target })) }
export function diagrams(): Record<string, PidDoc> { const db = getDB(); if (!db.records.diagrams) { db.records.diagrams = { 'D-TW3': structuredClone(TW3), 'D-JHS': structuredClone(ULB) } as any; persist() } return db.records.diagrams as any }
const PUBLISHERS = ['SA', 'PA', 'DE']
// v1.3 §5 + OP-17 / OP-71: Super Admin and Design Engineer edit layouts. Project Admin and Super Admin publish directly
// (as checker); a Design Engineer's publish goes to maker-checker and is published when PA or SA approves it.
const EDITORS = ['SA', 'DE']; const DIRECT = ['SA', 'PA']
function seedVersions(d: PidDoc) { if (!d.versions) d.versions = Array.from({ length: d.published }, (_, i) => ({ version: i + 1, at: new Date(Date.parse(d.updated_at) - (d.published - i) * 9 * 86400e3).toISOString(), by: i % 2 ? 'Ankit Tiwari (DE)' : 'Pooja Mishra (DE)', checker: 'Neha Agarwal (PA)', note: i + 1 === d.published ? 'Current published layout' : undefined, nodes: structuredClone(d.nodes), edges: structuredClone(d.edges) })); return d }
function doPublish(d: PidDoc, by: string, checker?: string) { seedVersions(d); d.published = d.version; d.pending = null; d.versions!.push({ version: d.version, at: new Date(now()).toISOString(), by, checker, nodes: structuredClone(d.nodes), edges: structuredClone(d.edges) }) }
ON_APPROVE.diagram_publish = a => { const d = diagrams()[a.entity_id]; if (d) { doPublish(d, a.maker_name + ' (DE)', a.checker_id); persist() } }
ON_REJECT.diagram_publish = a => { const d = diagrams()[a.entity_id]; if (d) { d.pending = null; persist() } }
const UNBINDABLE = new Set(['NRV', 'OHT', 'TW', 'PIPE', 'PLC', 'site'])
const ULB_NAME: Record<string, string> = { ulb_jhs: 'Jhansi', ulb_etw: 'Etawah', ulb_fkb: 'Farrukhabad', ulb_brl: 'Bareilly', ulb_lkp: 'Lakhimpur' }
const inScope = (u: any, ulb?: string) => !ulb || ['SA', 'PA', 'MG'].includes(u.role) || scopeIds(u).has(ulb)
const h32 = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } return (x >>> 0) / 4294967296 }
const RANGE_DEF: Record<string, [string, number, number, number]> = { PIT: ['bar', 0, 10, 2], FIT: ['m³/h', 0, 600, 1], RLT: ['m', 0, 10, 2], LIT: ['m', 0, 10, 2], HLT: ['m', 0, 20, 2], RCA: ['mg/L', 0, 2, 2], PHA: ['pH', 0, 14, 2], NTU: ['NTU', 0, 10, 2], TDS: ['mg/L', 0, 2000, 0], CDS: ['L/h', 0, 10, 2], FCV: ['%', 0, 100, 0], MFM: ['kW', 0, 100, 1] }
/** Live values for an imported diagram's tags. Tags known to the simulator use it; register tags of the other ULBs get a
 *  deterministic simulated value inside their range on the mock clock (Demo build: no real telemetry, D-59). */
function liveFor(d: PidDoc) {
  const ms = now(); const known = new Map(snapshot().map(r => [r.id, r]))
  return d.nodes.filter(n => n.tag).map(n => { const id = n.tag!; const k = d.ulb_id === 'ulb_jhs' || !d.ulb_id ? known.get(id) : undefined; if (k) return k
    const pre = id.split(' ')[0]; const reg = DELIVERED_LIST.find(r => r.ulb_id === d.ulb_id && r.tag.replace(/\s+/g, ' ').toUpperCase() === id)
    const ph = h32((d.ulb_id || '') + id); const age = 3 + Math.round(ph * 14)
    const state = ph > 0.965 ? 'stale' : ph < 0.025 ? 'alarm' : 'ok'
    const base = { id, label: reg?.desc || n.l, site: d.site, age_s: state === 'stale' ? 7400 : age, state, received_at: new Date(ms - age * 1000).toISOString() }
    const def = RANGE_DEF[pre]; const m = reg?.range?.match(/(-?[\d.]+)\s*[-–to]+\s*(-?[\d.]+)/)
    if (!def) return { ...base, unit: '', value: ((ms / 60e3 + ph * 97) % 50) < 41 ? 1 : 0, dec: 0, lo: 0, hi: 1, di: /^(EOV|MV)/.test(pre) ? 'OPEN' : 'RUN' }
    const lo = m ? +m[1] : def[1], hi = m ? +m[2] : def[2]; const f = 0.42 + 0.18 * Math.sin(ms / (900e3 + ph * 600e3) + ph * 6.28) + 0.04 * Math.sin(ms / 47e3 + ph * 30)
    return { ...base, unit: reg?.unit || def[0], value: +(lo + (hi - lo) * f).toFixed(def[3]), dec: def[3], lo, hi }
  })
}
export const unboundCount = (d: PidDoc) => d.nodes.filter(n => !n.tag && !UNBINDABLE.has(n.t)).length

export const scadaHandlers = [
  /** Diagram library (M2-065): every diagram the caller may see, newest first. */
  http.get('*/admin/wms/scada-pages', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const pubOnly = new URL(request.url).searchParams.get('published') === '1' || !EDITORS.concat(PUBLISHERS).includes(u.role)
    const list = Object.values(diagrams()).filter(d => inScope(u, d.ulb_id || 'ulb_jhs') && (!pubOnly || d.published > 0)).map(d => ({ id: d.id, name: d.name, site: d.site, ulb_id: d.ulb_id || 'ulb_jhs', ulb: ULB_NAME[d.ulb_id || 'ulb_jhs'], kind: d.kind || (d.site === 'JHS' ? 'ulb' : 'site'), version: d.version, published: d.published, pending: d.pending || null, source: d.source || 'manual', symbols: d.nodes.length, bound: d.nodes.filter(n => n.tag).length, unbound: unboundCount(d), updated_at: d.updated_at, updated_by: d.updated_by, dwg: d.dwg_import ? { file: d.dwg_import.file_name, sheet: d.dwg_import.sheet_title, dwg_no: d.dwg_import.dwg_no, rev: d.dwg_import.revision } : null }))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    return HttpResponse.json({ data: list, can_edit: EDITORS.includes(u.role), can_import: EDITORS.includes(u.role) })
  }),
  /** D-59: save a DWG import as draft v1 (Super Admin, Design Engineer). The DWG is never changed; the import record keeps its hash. */
  http.post('*/admin/wms/scada-pages', async ({ request }) => {
    await delay(300)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!EDITORS.includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Design Engineer import drawings.')
    const b = (await request.json()) as Partial<PidDoc> & { name?: string }
    if (!b.name || !b.nodes?.length) return sendError('VALIDATION', 'Give the diagram a name and at least one symbol.', { field: 'name' })
    if (!inScope(u, b.ulb_id)) return sendError('FORBIDDEN', 'That ULB is outside your scope.')
    const all = diagrams(); const id = 'D-' + (b.ulb_id || 'x').slice(4).toUpperCase() + '-' + (Object.keys(all).length + 1)
    const at = new Date(now()).toISOString()
    const d: PidDoc = { id, name: b.name, site: b.site || id, ulb_id: b.ulb_id, kind: 'site', source: 'dwg_import', version: 1, published: 0, w: b.w, h: b.h, paths: b.paths || [], underlay: typeof b.underlay === 'string' && b.underlay.length < 600e3 && !/<script|on\w+=|href=/i.test(b.underlay) ? b.underlay : undefined, nodes: b.nodes, edges: b.edges || [], updated_at: at, updated_by: u.name, versions: [], pending: null,
      dwg_import: b.dwg_import ? { ...b.dwg_import, import_id: 'DWG-' + Date.now().toString(36).toUpperCase(), created_by: u.name, created_at: at } : undefined }
    all[id] = d
    audit(u, 'import_dwg', 'diagram', `Diagram imported from DWG: ${d.name} · ${d.dwg_import?.file_name} sheet ${(d.dwg_import?.sheet_index ?? 0) + 1} · ${d.nodes.length} symbols`, { record: id, diff: [{ field: 'file sha256', before: '', after: d.dwg_import?.file_sha256 || '' }, { field: 'counts', before: '', after: JSON.stringify(d.dwg_import?.counts || {}) }] })
    persist(); return HttpResponse.json({ diagram: d, message: `Draft v1 saved to the diagram library. Check it in the builder, then submit.` }, { status: 201 })
  }),
  /** Live values of a diagram's bound tags (SCADA viewer › Site P&IDs). Read-only: nothing is ever written (SEC-01). */
  http.get('*/admin/wms/scada-pages/:id/live', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const d = diagrams()[String(params.id)]; if (!d) return sendError('NOT_FOUND', 'Diagram not found.')
    if (!inScope(u, d.ulb_id || 'ulb_jhs')) return sendError('FORBIDDEN', 'That ULB is outside your scope.')
    return HttpResponse.json({ diagram_id: d.id, server_time: new Date(now()).toISOString(), data: liveFor(d) })
  }),
  http.get('*/admin/wms/sites/:id/live', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ site_id: params.id, server_time: new Date(now()).toISOString(), data: snapshot(String(params.id)) })
  }),
  http.get('*/admin/wms/tags', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const site = new URL(request.url).searchParams.get('site_id')
    return HttpResponse.json({ data: TAGS.filter(t => !site || t.site === site).map(t => ({ id: t.id, label: t.label, unit: t.unit, site_id: t.site, range_min: t.lo, range_max: t.hi, expected_interval_s: t.interval_s })) })
  }),
  http.get('*/admin/wms/tags/trend', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const q = new URL(request.url).searchParams; const to = Number(q.get('to')) || now(); const from = Number(q.get('from')) || to - 24 * 3600e3
    if (to - from > 90 * 86400e3) return sendError('VALIDATION', 'Pick a range of 90 days or less.', { field: 'from' })
    return HttpResponse.json({ tag: q.get('tag'), points: trend(q.get('tag') || '', from, to) })
  }),
  http.get('*/admin/wms/scada-pages/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const d = diagrams()[String(params.id)]; if (!d) return sendError('NOT_FOUND', 'Diagram not found.')
    if (!inScope(u, d.ulb_id || 'ulb_jhs')) return sendError('FORBIDDEN', 'That ULB is outside your scope.')
    seedVersions(d); return HttpResponse.json({ diagram: d, can_edit: EDITORS.includes(u.role), can_publish: PUBLISHERS.includes(u.role), publish_direct: DIRECT.includes(u.role), unbound: unboundCount(d) })
  }),
  http.put('*/admin/wms/scada-pages/:id', async ({ request, params }) => {
    await delay(200)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!EDITORS.includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Design Engineer edit layouts (Project Admin publishes).')
    const d = diagrams()[String(params.id)]; if (!d) return sendError('NOT_FOUND', 'Diagram not found.')
    const b = (await request.json()) as Partial<PidDoc>
    if (b.edges?.some(e => !b.nodes?.some(n => n.id === e.source) || !b.nodes?.some(n => n.id === e.target))) return sendError('VALIDATION', 'A pipe is not connected at both ends.', { field: 'edges' })
    d.nodes = b.nodes || d.nodes; d.edges = b.edges || d.edges; if (d.version === d.published) d.version++
    d.updated_at = new Date(now()).toISOString(); d.updated_by = u.name; audit(u, 'save_draft', 'diagram', `${d.name} draft v${d.version}`); persist()
    return HttpResponse.json({ diagram: d, unbound: unboundCount(d) })
  }),
  http.post('*/admin/wms/scada-pages/:id/publish', async ({ request, params }) => {
    await delay(400)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!PUBLISHERS.includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot publish diagrams.')
    const d = diagrams()[String(params.id)]; if (!d) return sendError('NOT_FOUND', 'Diagram not found.')
    const b = (await request.json().catch(() => ({}))) as { force?: boolean }
    const unb = unboundCount(d); if (unb && !b.force) return sendError('VALIDATION', `${unb} symbol${unb > 1 ? 's are' : ' is'} not bound to a tag.`, { unbound: unb })
    if (d.version === d.published) return sendError('CONFLICT', 'Nothing to publish: there is no new draft.')
    if (!DIRECT.includes(u.role)) { // Design Engineer: maker-checker
      if (d.pending) return sendError('CONFLICT', `Already waiting for approval (${d.pending}).`)
      const res = makerChecker(u, 'diagram_publish', `Publish ${d.name} v${d.version}`, 'diagram', d.id, d.ulb_id || 'ulb_jhs', [{ field: 'published version', before: 'v' + d.published, after: 'v' + d.version }], { force: !!b.force })
      d.pending = (getDB().approvals[0] as any).id; persist(); return res
    }
    const prev = d.published; doPublish(d, `${d.updated_by}`, `${u.name} (${u.role})`); audit(u, 'publish', 'diagram', `${d.name} v${d.version}${unb ? ` with ${unb} unbound` : ''}`, { diff: [{ field: 'published version', before: 'v' + prev, after: 'v' + d.version }], maker: d.updated_by, checker: `${u.name} (${u.role})` }); persist()
    return HttpResponse.json({ diagram: d, message: `v${d.version} published. Viewers see it on their next refresh.` })
  }),
  /** v1.3 §5: restore a published version as a new draft (nothing is overwritten). */
  http.post('*/admin/wms/scada-pages/:id/restore', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!EDITORS.includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Design Engineer edit layouts.')
    const d = diagrams()[String(params.id)]; if (!d) return sendError('NOT_FOUND', 'Diagram not found.'); seedVersions(d)
    const b = (await request.json().catch(() => ({}))) as { version?: number }; const v = d.versions!.find(x => x.version === b.version); if (!v) return sendError('NOT_FOUND', 'Version not found.')
    d.nodes = structuredClone(v.nodes); d.edges = structuredClone(v.edges); if (d.version === d.published) d.version++
    d.updated_at = new Date(now()).toISOString(); d.updated_by = u.name; audit(u, 'restore_version', 'diagram', `${d.name} v${v.version} restored as draft v${d.version}`); persist()
    return HttpResponse.json({ diagram: d, message: `v${v.version} restored as draft v${d.version}. Check and publish to make it live.` })
  }),
]
