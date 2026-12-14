// Shared building blocks for data-driven pages: v1.2 page container + @medusajs/ui components.
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { expFeaturesOn } from '@mock/projects'
import { Heading, Text, Button, Badge, Table, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { csvFromTable, download } from '../../spec/interactions'

export function Page({ title, sub, actions, children, banner, id }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; banner?: React.ReactNode; id: string }) {
  return (<div className="pg" data-screen-id={id}>{banner}<div className="ctr"><div className="p">
    <div className="ph"><div><Heading level="h1" className="!text-[18px] !font-medium">{title}</Heading>{sub && <Text size="small" className="text-ui-fg-subtle mt-0.5">{sub}</Text>}</div><div className="act flex gap-2 flex-wrap">{actions}</div></div>
    {children}</div></div></div>)
}
export type Col<T> = { key: string; label: string; render?: (r: T) => React.ReactNode; text?: (r: T) => string; width?: number }
export function DataTable<T extends Record<string, any>>({ columns, rows, onRow, search, pills, empty = 'No records in your scope.', pageSize = 25, exportName, toolbarExtra, rowKey }: {
  columns: Col<T>[]; rows: T[]; onRow?: (r: T) => void; search?: string; pills?: { label: string; active: boolean; onClick: () => void }[]
  empty?: string; pageSize?: number; exportName?: string; toolbarExtra?: React.ReactNode; rowKey?: (r: T) => string }) {
  const [q, setQ] = useState(''); const [page, setPage] = useState(0); const [allCols, setAllCols] = useState(false); const [more, setMore] = useState<string | null>(null)
  const ref = React.useRef<HTMLTableElement>(null)
  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); if (!t) return rows; return rows.filter(r => columns.some(c => String(c.text ? c.text(r) : r[c.key] ?? '').toLowerCase().includes(t))) }, [q, rows, columns])
  useEffect(() => setPage(0), [q, rows.length])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)); const view = filtered.slice(page * pageSize, page * pageSize + pageSize)
  return (<div className="dt">
    <div className="dt-tb" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px 0' }}>
      {search !== undefined && <input className="inp" aria-label={search} placeholder={search} value={q} onChange={e => setQ(e.target.value)} style={{ width: 260 }} />}
      {pills?.map(p => <button key={p.label} className={'fpill ' + (p.active ? 'on' : '')} aria-pressed={p.active} onClick={p.onClick}>{p.label}</button>)}
      <span style={{ flex: 1 }} />{toolbarExtra}
      {columns.length > 6 && <button className="fpill dt-cols" aria-pressed={allCols} onClick={() => setAllCols(!allCols)} title="Low-priority columns are hidden on narrow screens">{allCols ? 'Fewer columns' : `Columns (${columns.length})`}</button>}
      {exportName && <Button size="small" variant="secondary" onClick={() => { if (ref.current) download(exportName + '.csv', csvFromTable(ref.current)); toast.success('Export ready · CSV downloaded', { description: 'Personal data masked for your role · written to the audit trail.' }) }}>Export</Button>}
    </div>
    <div className="dt-scroll"><table className={'t dt-t' + (allCols ? ' all' : '')} ref={ref}><thead><tr>{columns.map(c => <th key={c.key} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}</tr></thead>
      <tbody>{view.length === 0 && <tr><td colSpan={columns.length} style={{ textAlign: 'center', color: 'var(--fg-muted)', padding: 24 }}>{empty}</td></tr>}
        {view.map((r, i) => { const k = rowKey ? rowKey(r) : String(r.id ?? i); return <tr key={k} className={(onRow ? 'cl' : '') + (more === k ? ' more' : '')} tabIndex={onRow ? 0 : undefined} onClick={() => onRow?.(r)} onKeyDown={e => e.key === 'Enter' && onRow?.(r)}>{columns.map(c => <td key={c.key} data-label={c.label}>{c.render ? c.render(r) : String(r[c.key] ?? '—')}</td>)}{columns.length > 4 && <td className="dt-more"><button className="lnk" onClick={e => { e.stopPropagation(); setMore(more === k ? null : k) }} aria-expanded={more === k}>{more === k ? 'Less' : 'More'}</button></td>}</tr> })}</tbody></table></div>
    <div className="dt-ft" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span>{filtered.length ? `${page * pageSize + 1} – ${Math.min(filtered.length, (page + 1) * pageSize)} of ${filtered.length} results` : '0 results'}</span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{page + 1} of {pages} pages<Button size="small" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Prev</Button><Button size="small" variant="secondary" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button></span></div>
  </div>)
}
const COLORS: Record<string, 'green' | 'red' | 'orange' | 'blue' | 'grey' | 'purple'> = {
  active: 'green', approved: 'green', passed: 'green', live: 'green', ok: 'green', paid: 'green', resolved: 'green', closed: 'grey', cleared: 'green',
  pending: 'orange', invited: 'blue', 'waiting for others': 'blue', acknowledged: 'blue', open: 'red', rejected: 'red', failed: 'red', locked: 'red', suspended: 'red', critical: 'red',
  stale: 'grey', expired: 'grey', expired_invite: 'grey', 'invitation expired': 'grey', deactivated: 'grey', onboarding: 'purple', draft: 'grey', unpaid: 'red', 'part-paid': 'orange', estimated: 'purple',
}
/** Status never by colour alone: always a text label (TP-33). */
export function Status({ v, label }: { v: string; label?: string }) { return <Badge size="2xsmall" color={COLORS[v.toLowerCase()] || 'grey'}>{label || v[0].toUpperCase() + v.slice(1).replace(/_/g, ' ')}</Badge> }
export function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) { return <div className="card kpi"><small>{label}</small><div className="v">{value}</div>{sub && <div className="kps">{sub}</div>}</div> }
export function useApi<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState<any>(null); const [loading, setLoading] = useState(true)
  const load = useCallback(() => { if (!path) return; setLoading(true); api<T>(path).then(d => { setData(d); setError(null) }).catch(setError).finally(() => setLoading(false)) }, [path, ...deps])
  useEffect(() => { load() }, [load])
  return { data, error, loading, reload: load }
}
export function Loading() { return <div aria-busy="true">{[60, 100, 85].map((w, i) => <span key={i} className="skl" style={{ width: w + '%' }} />)}</div> }
export function ErrorBanner({ e }: { e: any }) { return <div className="ban err" role="alert">{e?.message || 'Couldn’t load this page.'} <small>Request ID {e?.requestId}</small></div> }

// ---- step 6 helpers
import { useNavigate as useNav } from 'react-router-dom'
import { useSession as useSess } from '../../auth/session'
import { getDB as db_ } from '@mock/db'
/** Query fragment for the ULB chosen in the scope bar (handlers fall back to the user's own ULB). */
/** ULB plus the DMA and Sub-DMA picked in the scope bar (W-01). */
export function useScopeQ() { const { scope } = useSess(); return [scope.ulb && `ulb=${scope.ulb}`, scope.dma && `dma=${scope.dma}`, scope.sub && `sub=${scope.sub}`].filter(Boolean).join('&') }
export function useUlbQ() { const { scope } = useSess(); return scope.ulb ? `ulb=${scope.ulb}` : '' }
/** Expansion action: clickable EXP badge; goes on only when Phase 1 Expansion is on for the ULB. */
export function ExpButton({ label, to }: { label: string; to: string }) {
  const nav = useNav(); const { scope } = useSess(); const on = expFeaturesOn(scope.ulb || 'prj_ump') && !!db_()
  return <Button size="small" variant="secondary" onClick={() => on ? nav(to) : toast.info('EXP features are off for this project', { description: 'Phase 1 Expansion (milestone 6). Turn on “EXP features” in Demo controls.' })}>{label} <span className="exptag">EXP</span></Button>
}
