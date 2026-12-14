// BA prompt v1.6 §5.2: the mock's stand-in for Cerbos. One matrix of role × resource × action, plus field-level
// read / masked / hidden rules. Screens use it to hide or disable controls; the MSW handlers use the same functions,
// so a forced call fails with 403 FORBIDDEN too.
// Resources are the menu keys of mock/access.ts (menu level E/V/A/O/–); actions below add the rules that are not
// menu-shaped (export, acknowledge, approve, personal data).
import { ACCESS, NRW_KEYS, type Lvl } from './access'

export type Action = 'view' | 'edit' | 'approve' | 'export' | 'ack' | 'close'
export type FieldMode = 'read' | 'masked' | 'hidden'
export interface Principal { role: string; personal_data_grant?: boolean; export_grant?: boolean }

/** AR-04: export by default for Super Admin and ULB Admin; the Project Admin has full rights in their project (OP-39);
 *  the Super Admin may grant export to any other role (user flag export_grant, audited). */
export const EXPORT_ROLES = ['SA', 'PA', 'UA']
/** AR-06 / M6-03: who acknowledges and closes alarms. */
export const ACK_ROLES = ['SA', 'PA', 'UA', 'CR']
/** AR-09 / M1-12: who may approve a maker-checker request (never their own). */
export const APPROVE_ROLES = ['SA', 'PA', 'UA', 'MG']
/** AR-03 / M1-11: consumer name, mobile, address and identity fields. In clear for SA, PA, UA; for other roles only
 *  with the personal-data grant (OP-52, Shanky 12-12-2026); masked otherwise. Aadhaar is never stored in full. */
export const PERSONAL_FIELDS = ['consumer.name', 'consumer.mobile', 'consumer.address', 'consumer.email', 'consumer.identity']

const lvl = (p: Principal, resource: string): Lvl => (ACCESS[p.role] || {})[resource] ?? '-'
export function can(p: Principal | null | undefined, resource: string, action: Action): boolean {
  if (!p) return false
  if (p.role === 'VW' && NRW_KEYS.has(resource)) return false // AR-05
  switch (action) {
    case 'view': return lvl(p, resource) !== '-'
    case 'edit': return ['E', 'O'].includes(lvl(p, resource))
    case 'approve': return APPROVE_ROLES.includes(p.role)
    case 'export': return EXPORT_ROLES.includes(p.role) || !!p.export_grant
    case 'ack': case 'close': return ACK_ROLES.includes(p.role)
  }
}
export function fieldMode(p: Principal | null | undefined, field: string): FieldMode {
  if (!p) return 'hidden'
  if (field === 'consumer.identity') return 'masked' // AR-10: never in full
  if (PERSONAL_FIELDS.includes(field)) return ['SA', 'PA', 'UA'].includes(p.role) || p.personal_data_grant ? 'read' : 'masked'
  if (/^(nrw|loss)\./.test(field)) return p.role === 'VW' ? 'hidden' : 'read'
  return 'read'
}
/** Reason text for a disabled control (v1.6 §4.3: disabled buttons always say why). */
export function whyNot(p: Principal | null | undefined, resource: string, action: Action): string {
  if (action === 'export') return 'Export is for Super Admin, Project Admin and ULB Admin, or a user the Super Admin granted it to (AR-04).'
  if (action === 'ack' || action === 'close') return p?.role === 'FE' ? 'Field Engineers cannot acknowledge alarms (AR-06).' : 'Your role cannot acknowledge or close alarms (AR-06).'
  if (action === 'approve') return 'Your role cannot approve changes (AR-09).'
  return `Not available for your role (${resource}).`
}
