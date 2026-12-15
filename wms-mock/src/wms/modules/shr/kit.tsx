// Shared building blocks for data-driven pages: v1.2 page container + @medusajs/ui components.
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { expFeaturesOn } from '@mock/projects'
import { Heading, Text, Button, Badge, Table, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { csvFromTable, download } from '../../spec/interactions'
import { byId, menuIndex } from '../../spec/registry'
let MENU_HOME: Map<string, { label: string; route: string }> | null = null
/** UI-21: on a menu item's own page the title is the menu label; extra words (ULB, DMA) move into the subtitle. */
function menuHome(nav: string) { if (!MENU_HOME) MENU_HOME = new Map(menuIndex().map(m => [m.key, { label: m.label, route: m.route.split('?')[0] }])); return MENU_HOME.get(nav) }
import { useSession } from '../../auth/session'
import { HISTORY_TYPES, HistoryButton, LastChanged } from '../v13/History'
import { Icon, type IconName } from '../../ui/Icon'
import { ReqChips } from '../../ui/ReqChips'

export function Page({ title, sub, actions, children, banner, id, icon }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; banner?: React.ReactNode; id: string; icon?: IconName }) {
  // v1.3 §6: pages with editable data get a History button; settings pages also show "Last changed by".
  const { perms } = useSession(); const s = byId.get(id); const nav = s?.nav || ''; const types = HISTORY_TYPES[nav]
  const showHist = !!types && !!perms && perms.menus?.[nav] === 'E' && !['VW', 'FE', 'CO'].includes(perms.role) && s?.channel === 'console'
  const home = s ? menuHome(nav) : undefined
  if (home && s && s.route.split('?')[0] === home.route && typeof title === 'string' && title !== home.label) {
    const extra = title.toLowerCase().startsWith(home.label.toLowerCase()) ? title.slice(home.label.length).replace(/^[\s–·:-]+/, '') : title
    sub = extra ? (sub ? <>{extra} · {sub}</> : extra) : sub; title = home.label
  }
  const pageTitle = typeof title === 'string' ? title : s?.title || 'this page'
  return (<div className="pg" data-screen-id={id}>{banner}<div className="ctr"><div className="p">
    <div className="ph"><div><Heading level="h1" className="!text-[18px] !font-medium ph-title">{icon && <Icon name={icon} size={26} />}{title}</Heading>{sub && <Text size="small" className="text-ui-fg-subtle mt-0.5">{sub}</Text>}<ReqChips screen={s} />{showHist && s?.side === 'settings' && <Text size="small" className="text-ui-fg-subtle mt-0.5"><LastChanged types={types} /></Text>}</div><div className="act flex gap-2 flex-wrap">{actions}{showHist && <HistoryButton types={types} title={pageTitle} />}</div></div>
    {children}</div></div></div>)
}
export type Col<T> = { key: string; label: string; render?: (r: T) => React.ReactNode; text?: (r: T) => string; width?: number; /** let long text wrap instead of pushing the last columns out of view (UI-09) */ wrap?: boolean }
export type DtFilter = { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }
export function DataTable<T extends Record<string, any>>({ columns, rows, onRow, search, pills, filters, empty = 'No records in your scope.', pageSize = 25, exportName, toolbarExtra, rowKey, rowClass }: {
  columns: Col<T>[]; rows: T[]; onRow?: (r: T) => void; search?: string; pills?: { label: string; active: boolean; onClick: () => void }[]; filters?: DtFilter[]
  empty?: string; pageSize?: number; exportName?: string; toolbarExtra?: React.ReactNode; rowKey?: (r: T) => string; rowClass?: (r: T) => string | undefined }) {
  const [q, setQ] = useState(''); const [page, setPage] = useState(0); const { perms: dtPerms } = useSession()
  const ref = React.useRef<HTMLTableElement>(null)
  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); if (!t) return rows; return rows.filter(r => columns.some(c => String(c.text ? c.text(r) : r[c.key] ?? '').toLowerCase().includes(t))) }, [q, rows, columns])
  useEffect(() => setPage(0), [q, rows.length])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)); const view = filtered.slice(page * pageSize, page * pageSize + pageSize)
  return (<div className="dt">
    <div className="dt-tb" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px 0' }}>
      {search !== undefined && <span className="dt-search"><Icon name="search" size={16} /><input className="inp" aria-label={search} placeholder={search} value={q} onChange={e => setQ(e.target.value)} /></span>}
      {filters?.map(f => <span key={f.label} className="dt-fsel"><select aria-label={f.label} value={f.value} onChange={e => f.onChange(e.target.value)}>{f.options.map(([v, l]) => <option key={v} value={v}>{f.label}: {l}</option>)}</select><Icon name="keyboard_arrow_down" size={16} /></span>)}
      {pills?.map(p => <button key={p.label} className={'fpill ' + (p.active ? 'on' : '')} aria-pressed={p.active} onClick={p.onClick}>{p.label}</button>)}
      <span style={{ flex: 1 }} />{toolbarExtra}
      {exportName && dtPerms?.can_export !== false && <Button size="small" variant="secondary" onClick={() => { if (ref.current) download(exportName + '.csv', csvFromTable(ref.current)); toast.success('Export ready · CSV downloaded', { description: 'Personal data masked for your role · written to the audit trail.' }) }}>Export</Button>}
    </div>
    <div className="dt-card"><table className="t" ref={ref}><thead><tr>{columns.map(c => <th key={c.key} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}</tr></thead>
      <tbody>{view.length === 0 && <tr><td colSpan={columns.length} style={{ textAlign: 'center', color: 'var(--fg-muted)', padding: 24 }}>{empty}</td></tr>}
        {view.map((r, i) => <tr key={rowKey ? rowKey(r) : (r.id ?? i)} className={[onRow ? 'cl' : '', rowClass?.(r)].filter(Boolean).join(' ')} tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(r)} onKeyDown={e => e.key === 'Enter' && onRow?.(r)}>{columns.map(c => <td key={c.key} data-label={c.label || undefined} className={c.wrap ? 'td-wrap' : undefined}>{c.render ? c.render(r) : String(r[c.key] ?? '—')}</td>)}</tr>)}</tbody></table>
    <div className="dt-ft" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span>{filtered.length ? `${page * pageSize + 1} – ${Math.min(filtered.length, (page + 1) * pageSize)} of ${filtered.length} results` : '0 results'}</span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{page + 1} of {pages} pages<Button size="small" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Prev</Button><Button size="small" variant="secondary" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button></span></div></div>
  </div>)
}
const COLORS: Record<string, 'green' | 'red' | 'orange' | 'blue' | 'grey' | 'purple'> = {
  active: 'green', approved: 'green', passed: 'green', live: 'green', ok: 'green', paid: 'green', resolved: 'green', closed: 'grey', cleared: 'green',
  pending: 'orange', invited: 'blue', 'waiting for others': 'blue', acknowledged: 'blue', open: 'red', rejected: 'red', failed: 'red', locked: 'red', suspended: 'red', critical: 'red',
  stale: 'grey', expired: 'grey', expired_invite: 'grey', 'invitation expired': 'grey', deactivated: 'grey', onboarding: 'purple', draft: 'grey', unpaid: 'red', 'part-paid': 'orange', estimated: 'purple',
}
/** Status never by colour alone: always a text label (TP-33). */
/** v1.5: the Figma "Status Badge" – neutral tag with a coloured square (tokens.css .bdg). */
export function Status({ v, label }: { v: string; label?: string }) { const c = COLORS[v.toLowerCase()] || 'grey'; return <span className={'bdg b-' + c} data-tone={c}>{label || v[0].toUpperCase() + v.slice(1).replace(/_/g, ' ')}</span> }
export function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) { return <div className="card kpi"><small>{label}</small><div className="v">{value}</div>{sub && <div className="kps">{sub}</div>}</div> }
export function useApi<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<any>(null); const [loading, setLoading] = useState(true)
  const load = useCallback(() => { if (!path) return; setLoading(true); api<T>(path).then(d => { setData(d); setError(null) }).catch(setError).finally(() => setLoading(false)) }, [path, ...deps])
  useEffect(() => { load() }, [load])
  return { data, error, loading, reload: load }
}
export function Loading() { return <div aria-busy="true">{[60, 100, 85].map((w, i) => <span key={i} className="skl" style={{ width: w + '%' }} />)}</div> }
export function ErrorBanner({ e, onRetry }: { e: any; onRetry?: () => void }) { return <div className="ban err" role="alert">{e?.message || 'Couldn’t load this page.'} <small>Request ID {e?.requestId || '—'}</small> <Button size="small" variant="secondary" onClick={() => onRetry ? onRetry() : window.location.reload()}>Retry</Button></div> }

// ---- step 6 helpers
import { useNavigate as useNav } from 'react-router-dom'
import { useSession as useSess } from '../../auth/session'
import { getDB as db_ } from '@mock/db'
/** Query fragment for the ULB chosen in the scope bar (handlers fall back to the user's own ULB). */
/** ULB plus the DMA and Sub-DMA picked in the scope bar (W-01). */
export function useScopeQ() { const { scope } = useSess(); return [scope.ulb && `ulb=${scope.ulb}`, scope.dma && `dma=${scope.dma}`, scope.sub && `sub=${scope.sub}`].filter(Boolean).join('&') }
export function useUlbQ() { const { scope } = useSess(); return scope.ulb ? `ulb=${scope.ulb}` : '' }
/** Expansion action: clickable EXP badge; goes on only when Phase 1 Expansion is on for the ULB. */
export function ExpButton({ label, to, need }: { label: string; to: string; need?: string }) {
  const nav = useNav(); const { scope, perms } = useSess(); const on = expFeaturesOn(scope.ulb || 'prj_ump') && !!db_()
  // R-13: an action button is not shown to a role that cannot do it (work orders need edit rights on 'wo').
  const key = need ?? (to.startsWith('/work-orders') ? 'wo' : null); if (key && perms && perms.menus[key] !== 'E') return null
  return <Button size="small" variant="secondary" onClick={() => on ? nav(to) : toast.info('EXP features are off for this project', { description: 'Phase 1 Expansion (milestone 6). Turn on “EXP features” in Demo controls.' })}>{label} <span className="exptag">EXP</span></Button>
}
/** "Jhansi · DMA-02 · SDMA-02A …": the scope bar selection as text (pages that follow the scope, UI-15). */
export function scopeName(s: { ulb: string | null; dma: string | null; sub: string | null }) {
  const org = db_().org; const n = (id: string | null) => id ? org.find(x => x.id === id) : undefined
  return [n(s.ulb)?.name, n(s.dma)?.name, n(s.sub) && (n(s.sub)!.code + ' ' + n(s.sub)!.name.replace(/^SDMA-\S+ /, ''))].filter(Boolean).join(' · ')
}
