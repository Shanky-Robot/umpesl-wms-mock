// "History" control (BA prompt v1.3 §6): every page with editable data has a History button; record drawers have a
// History tab; settings pages show "Last changed by". Reads /admin/audit filtered by resource types (and record ID).
import { useState } from 'react'
import { Button, Drawer } from '@medusajs/ui'
import { Link } from 'react-router-dom'
import { useApi } from '../shr/kit'
import { fmtDateTime } from '../../lib/format'

export interface AuditRow { id: string; at: string; actor: string; role: string; action: string; entity: string; detail: string; status?: number; diff?: { field: string; before: string | null; after: string | null }[]; maker?: string; checker?: string; reason?: string; acting_as?: string; scope_path?: string; request_id: string; ip: string; hash?: string; prev_hash?: string; method?: string; path?: string; record?: string; ulb_id?: string }

/** Menu key → audit resource types written by its pages (handlers' entity names and the generic resource names). */
export const HISTORY_TYPES: Record<string, string[]> = {
  thresholds: ['threshold', 'thresholds', 'nrw_target', 'cost_rate'], rules: ['rule', 'rules'], lookups: ['lookup', 'lookups'], uitext: ['ui_text', 'ui-text'], cfgexp: ['config', 'config-export'],
  users: ['user', 'users', 'invitation', 'invitations'], roles: ['role', 'roles'], toggles: ['feature_flag', 'feature-toggles', 'flag'], apprules: ['approval_rule', 'approval-rules'], session: ['session_policy', 'session-policy'],
  alarms: ['alarm', 'alarms', 'alarm_rule', 'alarm-rules'], alarmrules: ['alarm_rule', 'alarm-rules'], esc: ['escalation'], ntpl: ['notification_template', 'notification-templates'],
  tags: ['tag', 'tags', 'master', 'tag-sheet'], sites: ['site', 'sites'], diagrams: ['diagram', 'diagrams'], sources: ['data_source', 'data-sources'],
  billing: ['bill_cycle', 'billing', 'tariff', 'tariffs', 'payment'], tariffs: ['tariff', 'tariffs'], meters: ['meter', 'meters', 'meter_reading', 'readings'], consumers: ['consumer', 'consumers', 'upload'],
  assets: ['asset', 'assets'], wo: ['work_order', 'work-orders'], complaints: ['complaint', 'complaints'], service: ['service_request', 'service-requests'],
  uploads: ['upload', 'gis-uploads', 'model', 'gis'], layers: ['layer', 'gis-layers'], simdefaults: ['hydraulic-model', 'model_settings'], twinset: ['twin', 'digital-twin'],
  slas: ['sla', 'complaint-slas'], wotypes: ['work-order-types'], retention: ['retention', 'data-retention'], projects: ['project', 'projects'], hier: ['hierarchy'], ulbs: ['ulb', 'local-bodies'], logos: ['logo', 'project-logos'],
  vendors: ['meter-vendors'], notices: ['bill-notices'], cfields: ['consumer-fields'], datasheets: ['equipment-datasheets'], portal: ['portal-content'], nrw: ['nrw_target', 'balances'], loss: ['loss_event', 'loss-events'],
}

export function HistoryList({ types, record, limit = 30 }: { types: string[]; record?: string; limit?: number }) {
  const qs = new URLSearchParams({ limit: String(limit), types: types.join(','), ...(record ? { record } : {}) }).toString()
  const { data, loading } = useApi<{ data: AuditRow[]; count: number }>('/admin/audit?' + qs, [qs])
  if (loading && !data) return <p className="muted">Loading history…</p>
  if (!data?.data.length) return <p className="muted">No changes recorded{record ? ' for this record' : ''} in the last 30 days.</p>
  return (<ol className="hist">{data.data.map(a => <li key={a.id}>
    <div className="hist-h"><b>{a.action}</b><span>{fmtDateTime(a.at)}</span></div>
    <div className="hist-m">{a.actor} ({a.role}){a.acting_as ? ` acting as ${a.acting_as}` : ''}{a.scope_path ? ` · ${a.scope_path}` : ''}{a.status && a.status >= 400 ? ` · refused (${a.status})` : ''}</div>
    {a.detail && a.detail !== '—' && <div className="hist-d">{a.detail}</div>}
    {a.diff?.length ? <table className="hist-diff"><thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead><tbody>{a.diff.map(d => <tr key={d.field}><td>{d.field}</td><td><del>{d.before ?? '—'}</del></td><td><ins>{d.after ?? '—'}</ins></td></tr>)}</tbody></table> : null}
    {(a.maker || a.checker) && <div className="hist-m">Maker {a.maker || '—'} · checker {a.checker || 'pending'}</div>}
  </li>)}</ol>)
}

/** Header button: opens the page's change history. */
export function HistoryButton({ types, title }: { types: string[]; title: string }) {
  const [open, setOpen] = useState(false)
  return (<>
    <Button size="small" variant="secondary" onClick={() => setOpen(true)} data-testid="history-btn">History</Button>
    <Drawer open={open} onOpenChange={setOpen}><Drawer.Content><Drawer.Header><Drawer.Title>History · {title}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="hist-body">{open && <HistoryList types={types} />}<p className="muted"><Link to={`/governance/audit-trail?types=${encodeURIComponent(types.join(','))}`}>Open in the audit trail</Link></p></Drawer.Body></Drawer.Content></Drawer>
  </>)
}

/** "Last changed by …" line for settings pages. */
export function LastChanged({ types }: { types: string[] }) {
  const qs = new URLSearchParams({ limit: '1', types: types.join(','), ok: '1' }).toString()
  const { data } = useApi<{ data: AuditRow[] }>('/admin/audit?' + qs, [qs])
  const a = data?.data[0]
  return <span className="last-changed">{a ? <>Last changed by {a.actor} ({a.role}) · {fmtDateTime(a.at)}</> : 'No changes in the last 30 days'}</span>
}
