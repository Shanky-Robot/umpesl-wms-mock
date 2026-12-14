// Audit trail core (BA prompt v1.3 §6; M1-10, SEC-12). Every mutation of the mock API is logged once:
//   - handlers that already call audit() keep their wording; the wrapper only adds status, request ID and body diff;
//   - any other POST/PUT/PATCH/DELETE gets a generic entry ("<METHOD> <resource>").
// Entries are append-only and chained: hash = H(prev_hash + entry). "Chain verified" recomputes the chain.
// Sensitive values (passwords, tokens, OTPs, keys) are never stored; personal data is masked when shown to a role
// without the personal-data grant (mask at read time, the stored detail is already free of secrets).
import type { RequestHandler } from 'msw'
import { getDB, persistQuiet, now, type AuditEntry } from './db'

export const SENSITIVE_KEYS = ['password', 'pw', 'new_password', 'old_password', 'token', 'otp', 'code_2fa', 'totp', 'secret', 'api_key', 'apikey', 'client_secret', 'authorization', 'pin']
const PERSONAL_KEYS = ['mobile', 'phone', 'email', 'name', 'address', 'aadhaar', 'consumer_name']
export interface FieldDiff { field: string; before: string | null; after: string | null }

/** Drop sensitive values from a request body before it is written to the trail. */
export function sanitize(v: any, depth = 0): any {
  if (v === null || typeof v !== 'object' || depth > 4) return v
  if (Array.isArray(v)) return v.slice(0, 20).map(x => sanitize(x, depth + 1))
  const o: Record<string, any> = {}
  for (const [k, x] of Object.entries(v)) o[k] = SENSITIVE_KEYS.includes(k.toLowerCase()) ? '[removed]' : sanitize(x, depth + 1)
  return o
}
const MOBILE = /\b[6-9]\d{9}\b/g, EMAIL = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g
/** Mask personal data in free text for a role without the grant (mobile → 98•••••221, e-mail → r•••@domain). */
export const maskText = (s: string) => s.replace(MOBILE, m => m.slice(0, 2) + '•••••' + m.slice(-3)).replace(EMAIL, (_m, a, d) => `${a}•••@${d}`)
export function maskDiff(d: FieldDiff[] | undefined): FieldDiff[] | undefined {
  return d?.map(x => PERSONAL_KEYS.includes(x.field) ? { ...x, before: x.before && '•••', after: x.after && '•••' } : { ...x, before: x.before && maskText(x.before), after: x.after && maskText(x.after) })
}

/** FNV-1a 64-bit as hex (demo stand-in for SHA-256: same idea, no crypto API needed in file:// builds). */
export function chainHash(prev: string, e: Pick<AuditEntry, 'id' | 'at' | 'actor' | 'action' | 'entity' | 'detail'>) {
  let h1 = 0x811c9dc5, h2 = 0x01000193
  const s = prev + '|' + e.id + '|' + e.at + '|' + e.actor + '|' + e.action + '|' + e.entity + '|' + e.detail
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ (c + i), 0x811c9dc5) >>> 0 }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')
}
/** Seal entries without a hash, oldest first (entries are stored newest first). */
export function sealChain(list: AuditEntry[]) {
  let prev = 'GENESIS'
  for (let i = list.length - 1; i >= 0; i--) { const e = list[i] as any; if (!e.hash || e.prev_hash !== prev) { e.prev_hash = prev; e.hash = chainHash(prev, e) } prev = e.hash }
}
/** Seal the newest entry against the one before it (append-only: older entries are never touched). */
export function sealHead(list: AuditEntry[]) { const e = list[0] as any; if (!e) return; e.prev_hash = (list[1] as any)?.hash || 'GENESIS'; e.hash = chainHash(e.prev_hash, e) }
export function verifyChain(list: AuditEntry[]): { ok: boolean; checked: number; broken_at?: string } {
  let prev = (list[list.length - 1] as any)?.prev_hash || 'GENESIS' // oldest kept entry is the anchor (older ones are archived)
  for (let i = list.length - 1; i >= 0; i--) { const e = list[i] as any; if (e.prev_hash !== prev || e.hash !== chainHash(prev, e)) return { ok: false, checked: list.length - 1 - i, broken_at: e.id }; prev = e.hash }
  return { ok: true, checked: list.length }
}

/** Resource and scope path from an API path, e.g. /admin/wms/alarm-rules/AR-JHS-014 → alarm-rules, AR-JHS-014. */
export function resourceOf(path: string) {
  const parts = path.replace(/^.*\/admin\//, '').split('/').filter(Boolean).filter(p => p !== 'wms')
  return { resource: parts[0] || 'admin', id: parts.slice(1).join('/') || null }
}
const ACTION_WORD: Record<string, string> = { POST: 'Created or submitted', PUT: 'Changed', PATCH: 'Changed', DELETE: 'Deleted' }
const SKIP = [/\/admin\/wms\/notifications\/.*\/read/, /\/admin\/wms\/audit\/event/, /\/auth\/session\/ping/]

type Who = { name: string; role: string; scope: string[] } | undefined
let whoOf: (r: Request) => Who = () => undefined
/** Wrap every handler so that a mutation without its own audit() entry still gets one (with status and diff). */
export function wrapForAudit(handlers: RequestHandler[], currentUser: (r: Request) => Who) {
  whoOf = currentUser
  for (const h of handlers as any[]) {
    const orig = h.resolver; if (!orig || orig.__audited) continue
    const wrapped = async (info: any) => {
      const req: Request = info.request; const m = req.method.toUpperCase(); const path = new URL(req.url).pathname
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(m) || !/\/(admin|field|consumer)\//.test(path) || SKIP.some(re => re.test(path))) return orig(info)
      let body: any = null; try { body = sanitize(await req.clone().json()) } catch { /* no JSON body */ }
      const d = getDB(); const before = d.audit.length
      const res: Response | undefined = await orig(info)
      if (!res) return res
      const status = res.status; const u = whoOf(req)
      const { resource, id } = resourceOf(path)
      if (d.audit.length > before) { // handler wrote its own entry: add the request facts to it
        const e = d.audit[0] as any; e.status = status; e.method = m; e.path = path; if (body && !e.body) e.body = body
      } else {
        d.audit.unshift({ id: 'AUD-' + (100000 + d.audit.length), at: new Date(now()).toISOString(), actor: u?.name || 'system', role: u?.role || '-', action: `${ACTION_WORD[m]} · ${resource}${status >= 400 ? ' (refused)' : ''}`,
          entity: resource, detail: id || (body ? Object.keys(body).slice(0, 4).join(', ') : '—'), ip: '10.12.4.' + (20 + d.audit.length % 200), request_id: 'req_' + Math.abs(before * 7919 % 1e8).toString(36),
          status, method: m, path, body, scope_path: scopePathOf(u?.scope?.[0]), record: id || undefined } as any)
      }
      // Seal the new head against its predecessor (the rest of the chain is already sealed).
      if (!(d.audit.length > before)) sealHead(d.audit)
      persistQuiet()
      return res
    }
    ;(wrapped as any).__audited = true; h.resolver = wrapped
  }
}
/** "UMP / Jhansi / DMA-03" style scope path from an org node id. */
export function scopePathOf(nodeId?: string | null) {
  if (!nodeId) return 'Platform'
  const org = getDB().org; const out: string[] = []; let n = org.find(x => x.id === nodeId)
  while (n) { out.unshift(n.kind === 'project' ? n.code : n.code.startsWith('DMA') || n.code.startsWith('SDMA') ? n.code : n.name); n = org.find(x => x.id === n!.parent_id) }
  return out.join(' / ') || nodeId
}
