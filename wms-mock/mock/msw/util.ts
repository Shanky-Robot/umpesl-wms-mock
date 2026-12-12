import { HttpResponse } from 'msw'
import { getDB, requestId, now } from '../db'
import type { StaffUser } from '../seed/users'
import { safeStorage } from '../storage'
import { activeProjectId, projectOfNode } from '../projects'

/** SRS v1.3 §6.2 error format {code, message, requestId, details}. */
const STATUS: Record<string, number> = { VALIDATION: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, LOCKED: 423, RATE_LIMITED: 429, INTERNAL_ERROR: 500 }
export function sendError(code: keyof typeof STATUS | string, message: string, details: unknown = null) {
  return HttpResponse.json({ code, message, requestId: requestId(), details }, { status: STATUS[code] || 400 })
}
/** Cursor pagination (limit ≤ 200). Cursor = opaque base64 offset. */
export function paginate<T>(rows: T[], url: URL) {
  const limit = Math.min(200, Math.max(1, +(url.searchParams.get('limit') || 50)))
  const cur = url.searchParams.get('cursor'); const off = cur ? +atob(cur) : 0
  const page = rows.slice(off, off + limit)
  return { data: page, count: rows.length, next_cursor: off + limit < rows.length ? btoa(String(off + limit)) : null, limit }
}

export interface Session { token: string; user_id: string; stage: 'password' | 'full'; created_at: number; as_consumer?: string }
const SKEY = 'wms-mock-sessions'
export function sessions(): Record<string, Session> { try { return JSON.parse(safeStorage.get(SKEY) || '{}') } catch { return {} } }
export function saveSessions(s: Record<string, Session>) { safeStorage.set(SKEY, JSON.stringify(s)) }
export function newToken() { return 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36) }
export function currentUser(req: Request): StaffUser | null {
  const h = req.headers.get('authorization') || ''; const tok = h.replace(/^Bearer\s+/i, '')
  const s = sessions()[tok]; if (!s || s.stage !== 'full') return null
  const u = getDB().users.find(u => u.id === s.user_id) || null
  // Super Admin is platform-wide: the Project switcher picks which project's data the session works on (BA §3.2).
  return u && u.role === 'SA' ? { ...u, scope: [activeProjectId()] } : u
}
/** The project the user is working in. */
export function userProject(u: StaffUser) { return projectOfNode(u.scope[0]) || 'prj_ump' }
/** Default ULB for a user with no ULB in the query: Jhansi for UMP, the first zone for Purnia. */
export function homeUlb(u: StaffUser): string {
  const org = getDB().org; const n = org.find(x => x.id === u.scope[0])
  if (n?.kind === 'ulb') return n.id
  let cur = n; while (cur && cur.kind !== 'ulb') cur = org.find(x => x.id === cur!.parent_id)
  if (cur) return cur.id
  const pid = userProject(u); if (pid === 'prj_ump') return 'ulb_jhs'
  return org.find(x => x.kind === 'ulb' && projectOfNode(x.id) === pid)?.id || 'ulb_jhs'
}
export function supportExpired(u: StaffUser) { return u.role === 'SUP' && !!u.support_expires_at && Date.parse(u.support_expires_at) < now() }

// ---------------------------------------------------------------- scope
/** All node ids at or below the user's scope nodes. */
export function scopeIds(u: StaffUser): Set<string> {
  const org = getDB().org; const kids = new Map<string, string[]>()
  for (const n of org) if (n.parent_id) { if (!kids.has(n.parent_id)) kids.set(n.parent_id, []); kids.get(n.parent_id)!.push(n.id) }
  const out = new Set<string>(); const walk = (id: string) => { out.add(id); (kids.get(id) || []).forEach(walk) }
  u.scope.forEach(walk); return out
}
/** Ancestors too (a DMA user may see its ULB label). */
export function ancestorsOf(id: string): string[] {
  const org = getDB().org; const out: string[] = []; let n = org.find(x => x.id === id)
  while (n && n.parent_id) { out.push(n.parent_id); n = org.find(x => x.id === n!.parent_id) }
  return out
}
export function inScope(u: StaffUser, nodeId: string) { return scopeIds(u).has(nodeId) }

// ---------------------------------------------------------------- personal data masking (SA, PA, UA see clear text)
/** SA, PA, UA always; any other role only with a personal-data grant on the user (OP-52, decided 12-12-2026). */
export const canSeePersonal = (u: StaffUser | null) => !!u && (['SA', 'PA', 'UA'].includes(u.role) || !!(u as any).personal_data_grant)
export function maskName(n: string) { return n.split(' ').map(w => w ? w[0] + '****' : w).join(' ') }
export function maskMobile(m: string) { const d = m.replace(/\D/g, ''); return d.length >= 4 ? d.slice(0, 2) + 'xxxxxx' + d.slice(-2) : 'xxxxxx' }
export function maskAddress(a: string) { return a.replace(/[A-Za-z0-9]/g, (c, i) => (i < 3 ? c : '•')) }

// ---------------------------------------------------------------- DMA / Sub-DMA scope (W-01, CA-04)
/** Sub-DMA of a record that carries only its DMA: stable pick among the DMA's sub-DMAs (mock; real records store sub_dma_id). */
export function subFor(dmaId: string | null | undefined, key: string): string | null {
  if (!dmaId) return null; const subs = getDB().org.filter(n => n.kind === 'sub_dma' && n.parent_id === dmaId); if (!subs.length) return null
  let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return subs[h % subs.length].id
}
/** Filter by the scope bar's DMA and Sub-DMA (query ?dma=&sub=). DMA-level records (no sub) stay in a Sub-DMA view when keepDmaLevel. */
export function scopeMatch(q: URLSearchParams, r: { dma_id?: string | null; sub_dma_id?: string | null }, keepDmaLevel = false) {
  const dma = q.get('dma'); const sub = q.get('sub')
  if (r.dma_id === undefined) return true // ULB-level record type (no DMA field)
  if (dma && r.dma_id !== dma) return false
  if (sub) { if (!r.sub_dma_id) return keepDmaLevel; return r.sub_dma_id === sub }
  return true
}
