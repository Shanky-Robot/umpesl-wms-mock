// STLM: live values, tags, trends (mock clock) and P&ID drafts / publish — SRS-M2-002/020.
import { http, HttpResponse, delay } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser } from '../util'
import { snapshot, trend, TAGS } from '../../telemetry'

export interface PidNode { id: string; t: string; x: number; y: number; l: string; tag?: string; site?: string; s?: string }
export interface PidDoc { id: string; name: string; site: string; version: number; published: number; nodes: PidNode[]; edges: { id: string; source: string; target: string; dn?: string; material?: string; label?: string }[]; updated_at: string; updated_by: string }
const TW3: PidDoc = { id: 'D-TW3', name: 'TW-3 Lahargird – site P&ID', site: 'TW3', version: 4, published: 3, updated_at: '2026-12-09T10:40:00.000Z', updated_by: 'Ankit Tiwari',
  nodes: [{ id: 'n1', t: 'TW', x: 40, y: 250, l: 'Tubewell TW-3', tag: 'HLT 303' }, { id: 'n2', t: 'SBP', x: 40, y: 80, l: 'Pump 001', tag: 'Pump 001.RUN' }, { id: 'n3', t: 'NRV', x: 230, y: 100, l: 'NRV' },
    { id: 'n4', t: 'PIT', x: 380, y: 40, l: 'PIT 301', tag: 'PIT 301' }, { id: 'n5', t: 'FIT', x: 500, y: 120, l: 'FIT 302', tag: 'FIT 302' }, { id: 'n6', t: 'NTU', x: 600, y: 20, l: 'NTU 304', tag: 'NTU 304' },
    { id: 'n7', t: 'RCA', x: 800, y: 20, l: 'RCA 305', tag: 'RCA 305' }, { id: 'n8', t: 'EOV', x: 760, y: 140, l: 'EOV 306' }, { id: 'n9', t: 'OHT', x: 920, y: 120, l: 'to OHT-7' }, { id: 'n10', t: 'PLC', x: 430, y: 300, l: 'PLC-1 (RTU 1)' }],
  edges: [['n1', 'n2'], ['n2', 'n3'], ['n3', 'n5'], ['n5', 'n8'], ['n8', 'n9'], ['n3', 'n4'], ['n5', 'n6']].map(([source, target], i) => ({ id: 'e' + i, source, target, dn: 'DN 200', material: 'DI (ductile iron)' })) }
const ULB: PidDoc = { id: 'D-JHS', name: 'Jhansi ULB layout', site: 'JHS', version: 2, published: 1, updated_at: '2026-12-09T04:35:00.000Z', updated_by: 'Ankit Tiwari',
  nodes: [['u1', 20, 70, 'Tubewells (12)', '', 'TW3'], ['u2', 230, 70, 'WTP Jhansi', 'st', 'WTP'], ['u3', 440, 20, 'CWR Lahargird', '', 'CWR'], ['u4', 440, 150, 'BPS-2 Sipri', 'np', 'BPS2'], ['u5', 660, 20, 'OHT-7 Civil Lines', 'st', 'OHT7'],
    ['u6', 660, 150, 'OHT-2 Sadar', 'al', 'OHT2'], ['u7', 870, 90, 'DMA-03 inlet', '', 'DMA3'], ['u8', 230, 230, 'TW-7 Pichhore', 'al', 'TW7'], ['u9', 440, 280, 'TW-11 Babina Rd', 'off', 'TW11']].map(([id, x, y, l, s, site]) => ({ id, t: 'site', x, y, l, s, site } as PidNode)),
  edges: [['u1', 'u2'], ['u2', 'u3'], ['u3', 'u4'], ['u3', 'u5'], ['u4', 'u6'], ['u5', 'u7'], ['u6', 'u7'], ['u8', 'u2'], ['u9', 'u4']].map(([source, target], i) => ({ id: 'f' + i, source, target })) }
export function diagrams(): Record<string, PidDoc> { const db = getDB(); if (!db.records.diagrams) { db.records.diagrams = { 'D-TW3': structuredClone(TW3), 'D-JHS': structuredClone(ULB) } as any; persist() } return db.records.diagrams as any }
const PUBLISHERS = ['SA', 'PA', 'DE']
const UNBINDABLE = new Set(['NRV', 'OHT', 'TW', 'PIPE', 'PLC', 'site'])
export const unboundCount = (d: PidDoc) => d.nodes.filter(n => !n.tag && !UNBINDABLE.has(n.t)).length

export const scadaHandlers = [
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
    return HttpResponse.json({ diagram: d, can_edit: PUBLISHERS.includes(u.role), unbound: unboundCount(d) })
  }),
  http.put('*/admin/wms/scada-pages/:id', async ({ request, params }) => {
    await delay(200)
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!PUBLISHERS.includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin, Project Admin and Design Engineer edit diagrams.')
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
    d.published = d.version; audit(u, 'publish', 'diagram', `${d.name} v${d.version}${unb ? ` with ${unb} unbound` : ''}`); persist()
    return HttpResponse.json({ diagram: d, message: `v${d.version} published. Viewers see it on their next refresh.` })
  }),
]
