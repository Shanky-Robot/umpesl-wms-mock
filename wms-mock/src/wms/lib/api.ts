import { safeStorage } from '@mock/storage'
import { saNotice } from '@mock/msw/handlers/platform'
import { toast } from '@medusajs/ui'
export interface ApiError { code: string; message: string; requestId: string; details: unknown; status: number }
const TKEY = 'wms-mock-token'
export const token = { get: () => safeStorage.get(TKEY), set: (t: string | null) => (t ? safeStorage.set(TKEY, t) : safeStorage.del(TKEY)) }
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; auth?: string | null } = {}): Promise<T & { __status?: number }> {
  const t = opts.auth !== undefined ? opts.auth : token.get()
  const res = await fetch(path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined })
  let data: any = null; try { data = await res.json() } catch { data = null }
  if (!res.ok) throw { ...(data || { code: 'INTERNAL_ERROR', message: 'Unexpected error', requestId: '-', details: null }), status: res.status } as ApiError
  // Only the write that caused the notice shows it; a background GET (status strip) must not use it up.
  if (saNotice.pending && (opts.method || (opts.body ? 'POST' : 'GET')) !== 'GET') { saNotice.pending = false; toast.info('Project Admin notified', { description: saNotice.grant ? `Change made under grant ${saNotice.grant} · audited` : 'Super Admin change on a live UMPESL-run project · audited (AR-12)' }) }
  if (data && typeof data === 'object') data.__status = res.status
  return data
}
