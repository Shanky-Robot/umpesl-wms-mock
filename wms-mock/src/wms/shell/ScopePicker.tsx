// Cascading scope picker: Project → Circle → ULB → DMA → Sub-DMA (SHR-03). Filters lists, maps and KPIs.
import { useEffect, useState } from 'react'
import { DropdownMenu } from '@medusajs/ui'
import { useSession, Scope } from '../auth/session'
import { api } from '../lib/api'
import { KitIcon } from './icons'
import type { OrgNode } from '@mock/seed/org'

type N = OrgNode & { selectable: boolean }
export function useScopeTree() {
  const [nodes, setNodes] = useState<N[]>([])
  const { user } = useSession()
  useEffect(() => { if (user) api('/admin/wms/scope-tree').then(r => setNodes(r.nodes)).catch(() => setNodes([])) }, [user?.id])
  return nodes
}
export function scopeLabel(nodes: N[], s: Scope) {
  const name = (id: string | null) => nodes.find(n => n.id === id)?.name
  return { circle: name(s.circle) || 'All circles', ulb: name(s.ulb) || 'All ULBs', dma: s.dma ? (nodes.find(n => n.id === s.dma)?.code || '') + (s.sub ? ' · ' + nodes.find(n => n.id === s.sub)?.code : '') : 'All DMAs' }
}
export function ScopePicker() {
  const nodes = useScopeTree(); const { scope, setScope } = useSession()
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
  const selCircles = kids('circle', null).filter(c => c.selectable)
  const allCirclesOk = selCircles.length > 1 || nodes.some(n => n.kind === 'project' && n.selectable)
  const ulbs = kids('ulb', scope.circle); const dmas = kids('dma', scope.ulb)
  const subs = scope.dma ? kids('sub_dma', scope.dma) : []
  return (
    <div className="scope" data-testid="scope">
      {seg('Circle', lab.circle, kids('circle', null), id => setScope({ circle: id, ulb: null, dma: null, sub: null }), 'All circles', allCirclesOk)}
      {seg('ULB', lab.ulb, ulbs, id => setScope({ ...scope, ulb: id, dma: null, sub: null, circle: scope.circle || nodes.find(n => n.id === id)?.parent_id || null }), 'All ULBs', ulbs.filter(x => x.selectable).length > 1 || allCirclesOk)}
      {seg('DMA', lab.dma, [...dmas, ...subs], id => { const n = nodes.find(x => x.id === id); if (n?.kind === 'sub_dma') setScope({ ...scope, sub: id }); else setScope({ ...scope, dma: id, sub: null }) }, 'All DMAs', dmas.filter(x => x.selectable).length > 1)}
    </div>)
}
