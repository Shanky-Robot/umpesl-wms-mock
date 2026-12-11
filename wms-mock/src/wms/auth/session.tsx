import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, token } from '../lib/api'
import type { StaffUser } from '@mock/seed/users'
import { permissionsFor } from '@mock/access'
import { getDB } from '@mock/db'
import { safeStorage } from '@mock/storage'

export interface Scope { circle: string | null; ulb: string | null; dma: string | null; sub: string | null }
interface Ctx {
  user: StaffUser | null; perms: ReturnType<typeof permissionsFor> | null; loading: boolean
  scope: Scope; setScope: (s: Scope) => void; refresh: () => Promise<void>; signOut: () => Promise<void>
  switchRole: (email: string) => Promise<void>
}
const C = createContext<Ctx>(null as any)
export const useSession = () => useContext(C)
const SKEY = 'wms-mock-scope'

export function defaultScope(u: StaffUser): Scope {
  const db = getDB(); const first = u.scope[0]; const n = db.org.find(x => x.id === first)
  const s: Scope = { circle: null, ulb: null, dma: null, sub: null }
  if (!n || n.kind === 'project') return { ...s, circle: 'cir_bun', ulb: 'ulb_jhs' } // v1.2 default view: Bundelkhand · Jhansi
  let cur: typeof n | undefined = n
  while (cur) { if (cur.kind === 'circle') s.circle = cur.id; if (cur.kind === 'ulb') s.ulb = cur.id; if (cur.kind === 'dma') s.dma = cur.id; if (cur.kind === 'sub_dma') s.sub = cur.id; cur = db.org.find(x => x.id === cur!.parent_id) }
  return s
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [scope, setScopeS] = useState<Scope>({ circle: null, ulb: null, dma: null, sub: null })
  const refresh = useCallback(async () => {
    if (!token.get()) { setUser(null); setLoading(false); return }
    try { const r = await api<{ user: StaffUser }>('/admin/users/me'); setUser(r.user)
      let sc: Scope | null = null; try { sc = JSON.parse(safeStorage.get(SKEY + ':' + r.user.id) || 'null') } catch { sc = null }
      setScopeS(sc || defaultScope(r.user))
    } catch { token.set(null); setUser(null) }
    setLoading(false)
  }, [])
  useEffect(() => { refresh() }, [refresh])
  const setScope = (s: Scope) => { setScopeS(s); if (user) safeStorage.set(SKEY + ':' + user.id, JSON.stringify(s)) }
  const signOut = async () => { try { await api('/auth/logout', { method: 'POST' }) } catch { /* ignore */ } token.set(null); setUser(null) }
  const switchRole = async (email: string) => {
    // Demo-only: re-login as another role without the two-factor step.
    await signOut()
    const r = await api<{ token: string; two_factor_required: boolean }>('/auth/user/emailpass', { body: { email, password: 'Demo@1234' }, auth: null })
    if (r.two_factor_required) await api('/auth/two-factor/verify-totp', { body: { token: r.token, code: '123456' }, auth: null })
    token.set(r.token); setLoading(true); await refresh()
  }
  return <C.Provider value={{ user, perms: user ? permissionsFor(user.role) : null, loading, scope, setScope, refresh, signOut, switchRole }}>{children}</C.Provider>
}
