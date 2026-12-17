// Cascading scope picker: Project → Circle → ULB → DMA → Sub-DMA (SHR-03). Filters lists, maps and KPIs.
import { useEffect, useState } from 'react'
import { DropdownMenu, toast } from '@medusajs/ui'
import { useNavigate } from 'react-router-dom'
import { projects } from '@mock/projects'
import { useSession, Scope } from '../auth/session'
import { api } from '../lib/api'
import { KitIcon } from './icons'
import type { OrgNode } from '@mock/seed/org'
import { useLevels } from '../lib/levels'

type N = OrgNode & { selectable: boolean }
export function useScopeTree() {
  const [nodes, setNodes] = useState<N[]>([])
  const { user } = useSession()
  const { epoch } = useSession()
  useEffect(() => { if (user) api('/admin/wms/scope-tree').then(r => setNodes(r.nodes)).catch(() => setNodes([])) }, [user?.id, epoch])
  return nodes
}
export function scopeLabel(nodes: N[], s: Scope) {
  const name = (id: string | null) => nodes.find(n => n.id === id)?.name
  return { circle: name(s.circle) || 'All circles', ulb: name(s.ulb) || 'All ULBs', dma: s.dma ? (nodes.find(n => n.id === s.dma)?.code || '') + (s.sub ? ' · ' + nodes.find(n => n.id === s.sub)?.code : '') : 'All DMAs' }
}
export function ScopePicker() {
  const nodes = useScopeTree(); const { scope, setScope, user, project, switchProject } = useSession(); const nav = useNavigate()
  const lab = scopeLabel(nodes, scope)
  const kids = (kind: string, parent: string | null) => nodes.filter(n => n.kind === kind && (!parent || n.parent_id === parent))
  const seg = (label: string, value: string, items: N[], onPick: (id: string | null) => void, allLabel: string, canAll: boolean) => (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild><span role="button" tabIndex={0} aria-label={`${label}: ${value}`} style={{ cursor: 'pointer' }}><em>{label}</em>{value} <KitIcon name="ChevronUpDown" /></span></DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" className="max-h-[360px] overflow-y-auto">
        {canAll && <DropdownMenu.Item onClick={() => onPick(null)}>{allLabel}</DropdownMenu.Item>}
        {items.map(n => <DropdownMenu.Item key={n.id} disabled={!n.selectable} onClick={() => onPick(n.id)}>{n.name}{n.status === 'onboarding' ? ' · onboarding' : ''}</DropdownMenu.Item>)}
      </DropdownMenu.Content>
    </DropdownMenu>)
  const lv = useLevels(); const L = lv.L
  const selCircles = kids('circle', null).filter(c => c.selectable)
  const allCirclesOk = selCircles.length > 1 || nodes.some(n => n.kind === 'project' && n.selectable)
  // Unused optional levels are hidden (M1-01). Without circles, local bodies hang directly under the project.
  const ulbs = lv.on('circle') ? kids('ulb', scope.circle) : nodes.filter(n => n.kind === 'ulb')
  const dmas = kids('dma', scope.ulb)
  const subs = scope.dma && lv.on('sub') ? kids('sub_dma', scope.dma) : []
  // W-01: Project ▸ Circle ▸ ULB ▸ DMA ▸ Sub-DMA, each its own drop-down; Sub-DMA lists only children of the DMA picked.
  const dmaLabel = scope.dma ? lab.dma : 'All ' + L('dma', true)
  return (
    <div className="scope" data-testid="scope">
      {/* v1.8 (W-01, CA-04): the cascade starts at Project. Super Admin switches project here (children reset); everyone else sees their project. */}
      {(() => { const ps = projects(); const cur = ps.find(p => p.id === project); const name = cur?.name || ''
        if (user?.role !== 'SA') return <span className="scope-prj" aria-label={`Project: ${name}`} data-testid="scope-project"><em>Project</em>{name}</span>
        return <DropdownMenu>
          <DropdownMenu.Trigger asChild><span role="button" tabIndex={0} className="scope-prj" aria-label={`Project: ${name}`} data-testid="scope-project" style={{ cursor: 'pointer' }}><em>Project</em>{name} <KitIcon name="ChevronUpDown" /></span></DropdownMenu.Trigger>
          <DropdownMenu.Content align="start">
            {ps.map(p => <DropdownMenu.Item key={p.id} disabled={p.status !== 'live'} data-scope-project={p.id} onClick={async () => { if (p.id === project) return; await switchProject(p.id); nav('/dashboard'); toast.success(`Switched to ${p.name}`) }}>{p.id === project ? '✓ ' : ''}{p.name}{p.status !== 'live' ? ' · in set-up' : ''}</DropdownMenu.Item>)}
          </DropdownMenu.Content></DropdownMenu> })()}
      {lv.on('circle') && seg(L('circle'), scope.circle ? lab.circle : 'All ' + L('circle', true), kids('circle', null), id => setScope({ circle: id, ulb: null, dma: null, sub: null }), 'All ' + L('circle', true), allCirclesOk)}
      {seg(L('ulb'), scope.ulb ? lab.ulb : 'All ' + L('ulb', true), ulbs, id => setScope({ ...scope, ulb: id, dma: null, sub: null, circle: lv.on('circle') ? (scope.circle || nodes.find(n => n.id === id)?.parent_id || null) : null }), 'All ' + L('ulb', true), ulbs.filter(x => x.selectable).length > 1 || allCirclesOk)}
      {lv.on('dma') && seg(L('dma'), scope.dma ? (nodes.find(n => n.id === scope.dma)?.name || lab.dma) : 'All ' + L('dma', true), dmas, id => setScope({ ...scope, dma: id, sub: null }), 'All ' + L('dma', true), dmas.filter(x => x.selectable).length > 1)}
      {lv.on('dma') && lv.on('sub') && (scope.dma
        ? seg(L('sub'), scope.sub ? (nodes.find(n => n.id === scope.sub)?.name || 'All') : 'All', subs, id => setScope({ ...scope, sub: id }), 'All ' + L('sub', true) + ' of ' + (nodes.find(n => n.id === scope.dma)?.code || ''), !!nodes.find(n => n.id === scope.dma)?.selectable)
        : <span role="button" tabIndex={0} aria-disabled="true" aria-label={`${L('sub')}: All (pick a ${L('dma')} first)`} title={`Pick a ${L('dma')} first`} data-testid="scope-sub" style={{ opacity: 0.7 }}><em>{L('sub')}</em>All</span>)}
    </div>)
}
