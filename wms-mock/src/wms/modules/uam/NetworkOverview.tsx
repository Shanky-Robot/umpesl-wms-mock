// M2-034 Network overview (/wms; renamed from "Water Network", UI review N4). Re-seeded from the mock's own organisation
// and consumer / meter seed (UI review Q6, BA decision 13-12-2026, DECISIONS D-45), so its circles, ULBs, DMAs,
// sub-DMAs and counts match the scope bar, the Consumers and Meters pages and the dashboards. Level names follow the
// project (M1-18): Purnia shows zones only. The tree and the scope bar stay in step both ways.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSession, type Scope } from '../../auth/session'
import { useScopeTree } from '../../shell/ScopePicker'
import { useLevels } from '../../lib/levels'
import { fmtNum } from '../../lib/format'
import { Page, DataTable, Kpi, Loading, Status, useApi } from '../shr/kit'
import type { Screen } from '../../spec/registry'

const KIND_KEY: Record<string, 'circle' | 'ulb' | 'dma' | 'sub'> = { circle: 'circle', ulb: 'ulb', dma: 'dma', sub_dma: 'sub' }
export function NetworkOverview({ screen }: { screen: Screen }) {
  const nodes = useScopeTree(); const { scope, setScope } = useSession(); const lv = useLevels(); const L = lv.L
  const { data } = useApi<any>('/admin/wms/network-overview', [nodes.length])
  const [tab, setTab] = useState<'consumers' | 'meters' | 'team'>('consumers'); const [open, setOpen] = useState<Record<string, boolean>>({})
  const byId = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes])
  const sel = scope.sub || scope.dma || scope.ulb || scope.circle || nodes.find(n => n.kind === 'project')?.id || null
  const selNode = sel ? byId.get(sel) : undefined
  const ancestors = (id: string) => { const out: string[] = []; let n = byId.get(id); while (n) { out.push(n.id); n = n.parent_id ? byId.get(n.parent_id) : undefined } return out }
  /** Clicking a tree node sets the scope bar (and so every other page). */
  const pick = (id: string) => { const a = ancestors(id); const k = (kind: string) => a.find(x => byId.get(x)?.kind === kind) || null
    const s: Scope = { circle: k('circle'), ulb: k('ulb'), dma: k('dma'), sub: k('sub_dma') }; setScope(s) }
  const kids = (id: string) => nodes.filter(n => n.parent_id === id && n.kind !== 'project')
  const label = (n: any) => n.kind === 'project' ? 'Project' : L(KIND_KEY[n.kind] || 'ulb')
  const c = (id: string | undefined) => (id && data?.counts[id]) || { connections: 0, meters: 0, faulty: 0, not_reporting: 0, team: 0 }
  const row = (n: any, depth: number): React.ReactNode => {
    const ch = kids(n.id); const isOpen = open[n.id] ?? (depth < 2 || ancestors(sel || '').includes(n.id)); const on = n.id === sel
    return <li key={n.id} role="treeitem" aria-expanded={ch.length ? isOpen : undefined} aria-selected={on}>
      <div className={'tree-row' + (on ? ' on' : '')} style={{ paddingLeft: 8 + depth * 14 }}>
        {ch.length ? <button className="linklike tree-tg" aria-label={(isOpen ? 'Collapse ' : 'Expand ') + n.name} onClick={() => setOpen({ ...open, [n.id]: !isOpen })}>{isOpen ? '▾' : '▸'}</button> : <span className="tree-tg" />}
        <button className="linklike tree-nm" disabled={!n.selectable && n.kind !== 'project'} onClick={() => n.kind === 'project' ? setScope({ circle: null, ulb: null, dma: null, sub: null }) : pick(n.id)} data-node={n.id}>
          <span className="txt s">{label(n)}</span> {n.name}{n.status === 'onboarding' && <span className="txt s"> · onboarding</span>}</button>
        <span className="txt s tree-ct">{c(n.id).connections ? fmtNum(c(n.id).connections) : ''}</span>
      </div>
      {ch.length > 0 && isOpen && <ul role="group">{ch.map(k => row(k, depth + 1))}</ul>}
    </li>
  }
  const root = nodes.filter(n => n.kind === 'project')
  const ulb = scope.ulb; const area = scope.sub || scope.dma
  const q = [ulb && `ulb=${ulb}`, area && `dma=${area}`, 'limit=200'].filter(Boolean).join('&')
  const cons = useApi<any>(tab === 'consumers' && ulb ? `/admin/wms/consumers?${q}` : null, [q, tab])
  const mtr = useApi<any>(tab === 'meters' && ulb ? `/admin/wms/meters?${area ? 'dma=' + area + '&' : ''}limit=200` : null, [area, tab, ulb])
  const team = (data?.team || []).filter((t: any) => !sel || t.scope.some((s: string) => s === sel || ancestors(s).includes(sel) || ancestors(sel).includes(s)))
  const k = c(sel || undefined)
  if (!nodes.length) return <Page id={screen.id} title="Network overview"><Loading /></Page>
  return (<Page id={screen.id} title="Network overview" sub={`${lv.projectName}: the organisation as ${lv.levels.filter(l => l.on).map(l => l.en_pl).join(' › ')}, with connections, meters and the team for the selected node. Selecting a node sets the scope bar; changing the scope bar selects the node.`}>
    <div className="net-grid">
      <aside className="card p-2 net-tree" aria-label="Organisation tree"><ul role="tree">{root.map(r => row(r, 0))}</ul></aside>
      <section>
        <h2 className="h">{selNode ? `${label(selNode)} · ${selNode.name}` : lv.projectName}</h2>
        <div className="kpis">
          <Kpi label="Connections" value={fmtNum(k.connections)} sub={k.connections ? 'same count as the Consumers page' : 'No consumer data loaded for this node yet'} />
          <Kpi label="Meters installed" value={fmtNum(k.meters)} sub={`${fmtNum(k.not_reporting)} not reporting`} />
          <Kpi label="Faulty meters" value={fmtNum(k.faulty)} sub="status Faulty (Meters page)" />
          <Kpi label="Team" value={fmtNum(team.length)} sub="active users with this node in scope" />
        </div>
        <div role="tablist" className="flex gap-2 mt-3 mb-2">{(['consumers', 'meters', 'team'] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} className={'fpill ' + (tab === t ? 'on' : '')} onClick={() => setTab(t)}>{t === 'consumers' ? 'Consumers' : t === 'meters' ? 'Meters' : 'Team'}</button>)}</div>
        {tab !== 'team' && !ulb && <div className="ban info" role="note">Choose a {L('ulb')} (in the tree or the scope bar) to list its {tab}.</div>}
        {tab === 'consumers' && ulb && (!cons.data ? <Loading /> : <>
          {cons.data.masked && <div className="txt s">Personal data masked for your role, as on the Consumers page.</div>}
          <DataTable rows={cons.data.data} exportName="network_consumers" empty={`No consumers in this ${selNode ? label(selNode) : 'node'}.`} columns={[{ key: 'consumer_no', label: 'Consumer no.', render: (r: any) => <span className="mono">{r.consumer_no}</span>, text: (r: any) => r.consumer_no }, { key: 'name', label: 'Name' }, { key: 'category', label: 'Category' }, { key: 'dma', label: L('dma'), render: (r: any) => (r.sub_dma_id || r.dma_id).replace(/^dma_\w+?_(\d+)(?:_(\w))?$/, (_: string, d: string, s?: string) => `DMA-${d}${s ? ' · ' + s.toUpperCase() : ''}`) }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status === 'active' ? 'ok' : 'pending'} label={r.status.replace('_', ' ')} /> }]} />
          <div className="txt s">{cons.data.data.length} of {fmtNum(k.connections)} shown here. All of them: <Link to="/consumers">Consumers</Link>.</div></>)}
        {tab === 'meters' && ulb && (!mtr.data ? <Loading /> : <>
          <DataTable rows={mtr.data.data.filter((m: any) => m.connection)} exportName="network_meters" rowKey={(r: any) => r.dev_eui} columns={[{ key: 'dev_eui', label: 'DevEUI', render: (r: any) => <Link className="mono" to={`/meters/web-m3-02?eui=${r.dev_eui}`}>{r.dev_eui}</Link>, text: (r: any) => r.dev_eui }, { key: 'connection', label: 'Connection', render: (r: any) => <span className="mono">{r.connection}</span> }, { key: 'vendor', label: 'Vendor' }, { key: 'consumer', label: 'Consumer' }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status === 'active' ? 'ok' : r.status === 'faulty' ? 'failed' : 'pending'} label={r.status.replace('_', ' ')} /> }]} />
          <div className="txt s">All of them: <Link to="/meters">Meters</Link>.</div></>)}
        {tab === 'team' && <DataTable rows={team} exportName="network_team" empty="Nobody has this node in scope." columns={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'designation', label: 'Designation' }, { key: 'scope_label', label: 'Scope' }]} />}
      </section>
    </div>
  </Page>)
}
