// Dashboard customisation (PROPOSED: not in PRD v2.4.1 / SRS v1.3; DB Baseline 1.3 has no layout table). BA prompt §5.
// Custom data cards read only data the WMS already holds, inside the user's own scope. Role defaults per project.
import { http, HttpResponse } from 'msw'
import { getDB, persist, now } from '../../db'
import { sendError, currentUser, scopeIds, userProject, homeUlb } from '../util'
import { makerChecker, ON_APPROVE } from './governance'
import { ops, ulbWeek, dmaWeeks, TANKS, tankNow } from '../../seed/ops'
import { acw } from '../../seed/acw'
import { ENERGY_DAILY, ULB_HEAD } from '../../seed/dap'
import { TAGS, tagById, valueAt, ageAt } from '../../telemetry'
import { expFeaturesOn, projectOfNode } from '../../projects'

const DAY = 86400e3
const hsh = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } return ((x >>> 0) % 10000) / 10000 }
type Q = { source: string; measure: string; period: string; scope?: string; dma?: string; sub?: string; tag?: string; formula?: { op: '-' | '+' | '/' | '*'; b: Omit<Q, 'formula'> } }
const PERIOD_DAYS: Record<string, number> = { today: 1, '7d': 7, '30d': 30, custom: 14 }
export const SOURCES = [
  { key: 'scada', label: 'SCADA tag', measures: ['latest', 'average', 'min', 'max'] },
  { key: 'meters', label: 'Meter group (smart meters)', measures: ['sum', 'average', 'count'] },
  { key: 'balance', label: 'DMA / ULB balance (NRW)', measures: ['latest', 'average', 'sum'], nrw: true },
  { key: 'complaints', label: 'Complaints', measures: ['count'] },
  { key: 'alarms', label: 'Alarms', measures: ['count'] },
  { key: 'energy', label: 'Energy (kWh)', measures: ['sum', 'average', 'max'], exp: true },
]

function evalQ(u: any, q: Omit<Q, 'formula'>, ulb: string) {
  const days = PERIOD_DAYS[q.period] || 7; const t = now(); const from = t - days * DAY
  const series = (base: number, key: string, n = Math.min(days, 14)) => Array.from({ length: n }, (_, i) => +(base * (0.9 + hsh(key + i) * 0.2)).toFixed(2))
  const agg = (vals: number[], m: string) => m === 'sum' ? vals.reduce((a, b) => a + b, 0) : m === 'min' ? Math.min(...vals) : m === 'max' ? Math.max(...vals) : m === 'count' ? vals.length : m === 'latest' ? vals[vals.length - 1] : vals.reduce((a, b) => a + b, 0) / (vals.length || 1)
  const dma = q.dma || null; const inDma = (r: { dma_id?: string | null }) => !dma || r.dma_id === dma || (r.dma_id || '').startsWith(dma + '_')
  if (q.source === 'scada') {
    const tag = tagById.get(q.tag || 'PIT 301') || TAGS[0]
    const pts = Array.from({ length: 24 }, (_, i) => +valueAt(tag, t - (23 - i) * (days * DAY / 24)).toFixed(tag.dec))
    const age = ageAt(tag, t); return { value: agg(pts, q.measure), unit: tag.unit, series: pts, data_to: new Date(t - age * 1000).toISOString(), stale: age > tag.interval_s * 3, live: q.measure === 'latest', label: `${tag.id} ${tag.label}`, ulb_level: !!dma }
  }
  if (q.source === 'meters') {
    // Smart-meter data arrives in batches (about 12 h old): never "live".
    const base = (ULB_HEAD[ulb]?.mld || 5) * 780; const s = series(base, ulb + 'mtr')
    const at = new Date(t - ((t + 19800e3) % DAY) + 6 * 3600e3 - 19800e3); const dataTo = at.getTime() > t ? at.getTime() - DAY : at.getTime()
    return { value: q.measure === 'count' ? 10212 : agg(s, q.measure), unit: q.measure === 'count' ? 'meters' : 'kL', series: s, data_to: new Date(dataTo).toISOString(), live: false, batch: true, label: 'Billed consumption (smart meters)', ulb_level: !!dma }
  }
  // Scope bar DMA / Sub-DMA (UI review §5, UI-15): complaints, alarms and the water balance follow it; SCADA, meters and
  // energy stay ULB-level figures and say so (ulb_level).
  if (q.source === 'balance' && dma && dmaWeeks()[dma.replace(/_[a-z]$/, '')]) {
    const w = dmaWeeks()[dma.replace(/_[a-z]$/, '')]
    return { value: q.measure === 'sum' ? Math.round(w.nrw || 0) : w.nrw_pct, unit: q.measure === 'sum' ? 'm³ lost' : '%', series: w.days.map(d => d.siv ? +((d.siv - d.billed - d.unbilled) / d.siv * 100).toFixed(1) : 0), data_to: new Date(t - ((t + 19800e3) % DAY)).toISOString(), estimated: !w.complete, label: `NRW (water balance) · ${w.code}` }
  }
  if (q.source === 'balance') {
    const w = ulbWeek(ulb); const pct = w.pct ?? ULB_HEAD[ulb]?.nrw ?? null
    return { value: q.measure === 'sum' ? Math.round(w.nrw || 0) : pct, unit: q.measure === 'sum' ? 'm³ lost' : '%', series: w.trend.map(x => x.pct ?? 0), data_to: new Date(t - ((t + 19800e3) % DAY)).toISOString(), estimated: !w.dmas || w.complete < w.dmas, label: 'NRW (water balance)' }
  }
  if (q.source === 'complaints') {
    const rows = acw().complaints.filter(c => c.ulb_id === ulb && inDma(c) && Date.parse(c.raised_at) >= from)
    return { value: rows.length, unit: 'complaints', series: Array.from({ length: Math.min(days, 14) }, (_, i) => rows.filter(c => Math.floor((t - Date.parse(c.raised_at)) / DAY) === Math.min(days, 14) - 1 - i).length), data_to: new Date(t).toISOString(), label: 'Complaints raised' }
  }
  if (q.source === 'alarms') {
    const rows = ops().alarms.filter(a => a.ulb_id === ulb && inDma(a) && Date.parse(a.raised_at) >= from)
    return { value: rows.length, unit: 'alarms', series: Array.from({ length: Math.min(days, 14) }, (_, i) => rows.filter(a => Math.floor((t - Date.parse(a.raised_at)) / DAY) === Math.min(days, 14) - 1 - i).length), data_to: new Date(t).toISOString(), label: 'Alarms raised' }
  }
  if (q.source === 'energy') {
    const s = ENERGY_DAILY.map(v => v * 1000 * (ULB_HEAD[ulb]?.mld || 5) / 42.6)
    return { value: agg(s.slice(-Math.min(days, 7)), q.measure), unit: 'kWh', series: s.map(v => Math.round(v)), data_to: new Date(t - ((t + 19800e3) % DAY)).toISOString(), label: 'Pump energy', ulb_level: !!dma }
  }
  return null
}

function layouts() { const db = getDB(); if (!db.records.dash_defaults) { db.records.dash_defaults = {} as any; persist() } return db.records.dash_defaults as any as Record<string, any> }

export const dashHandlers = [
  http.get('*/admin/wms/dashboard/sources', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ sources: SOURCES.map(s => ({ ...s, allowed: !(s.nrw && u.role === 'VW'), exp_on: s.exp ? expFeaturesOn(userProject(u)) : true })), tags: TAGS.filter(x => !x.kind || x.kind === 'stale').map(x => ({ id: x.id, label: `${x.id} · ${x.label} (${x.site})`, unit: x.unit })) })
  }),
  http.post('*/admin/wms/dashboard/query', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const q = (await request.json()) as Q
    const src = SOURCES.find(s => s.key === q.source); if (!src) return sendError('VALIDATION', 'Pick a data source the WMS holds. Outside or external data cannot be used.', { field: 'source' })
    if (src.nrw && u.role === 'VW') return sendError('FORBIDDEN', 'Not available for your role (the Viewer never sees NRW).', { reason: 'role' })
    if (src.exp && !expFeaturesOn(userProject(u))) return sendError('FORBIDDEN', 'Energy analytics is an EXP feature and is off for this project.', { reason: 'exp' })
    const ids = scopeIds(u); const ulb = q.scope && q.scope !== 'mine' ? q.scope : homeUlb(u)
    if (!ids.has(ulb) && !u.scope.some(s => projectOfNode(ulb) === s)) return sendError('FORBIDDEN', 'That scope is outside your own scope.', { reason: 'scope' })
    const a = evalQ(u, q, ulb); if (!a) return sendError('VALIDATION', 'Unknown measure.')
    if (q.formula) {
      const bs = SOURCES.find(s => s.key === q.formula!.b.source); if (bs?.nrw && u.role === 'VW') return sendError('FORBIDDEN', 'Not available for your role.', { reason: 'role' })
      const b = evalQ(u, q.formula.b, ulb); if (!b || a.value == null || b.value == null) return HttpResponse.json({ ...a, value: null, no_data: true })
      const op = q.formula.op; const v = op === '-' ? a.value - b.value : op === '+' ? a.value + b.value : op === '*' ? a.value * b.value : b.value ? a.value / b.value : null
      return HttpResponse.json({ ...a, value: v, unit: op === '/' ? 'ratio' : a.unit, label: `${a.label} ${op} ${b.label}`, data_to: [a.data_to, b.data_to].sort()[0], live: false })
    }
    return HttpResponse.json({ ...a, ulb })
  }),
  http.get('*/admin/wms/dashboard-layouts/:dash', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const d = layouts()[`${userProject(u)}:${u.role}:${params.dash}`]
    return HttpResponse.json({ default: d || null, can_set_default: ['SA', 'PA'].includes(u.role) })
  }),
  http.put('*/admin/wms/dashboard-layouts/:dash/default', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!['SA', 'PA'].includes(u.role)) return sendError('FORBIDDEN', 'Only Super Admin and Project Admin set a role default.')
    const b = (await request.json()) as { role: string; cards: any[] }
    const key = `${userProject(u)}:${b.role}:${params.dash}`
    // Role default layouts are on the maker-checker list (CA-11, mock assumption): a second admin approves.
    return makerChecker(u, 'dashboard_default', `Dashboard default for ${b.role} (${params.dash})`, 'dashboard_layout', key, userProject(u), [{ field: 'cards', before: String(layouts()[key]?.length ?? 'built-in'), after: String(b.cards.length) }], { key, cards: b.cards })
  }),
]
ON_APPROVE.dashboard_default = a => { if (a.payload?.key) { layouts()[a.payload.key] = a.payload.cards; persist() } }
export { dmaWeeks, TANKS, tankNow }
