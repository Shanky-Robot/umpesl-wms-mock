import { useEffect, useMemo, useRef, useState } from 'react'
import { expFeaturesOn, saReadOnly, projectById, projectFor } from '@mock/projects'
import { now } from '@mock/db'
import { useNavigate } from 'react-router-dom'
import { toast, Drawer, Button, Text } from '@medusajs/ui'
import contentJson from './generated/scr-content.json'
import { Screen } from './registry'
import { wireSpec } from './interactions'
import { ACTIONS } from './actions'
import { useSession } from '../auth/session'
import { api } from '../lib/api'
import { getDB } from '@mock/db'
import { useUi } from '../lib/ui-state'
import { StateView } from './StateView'
import { ddmmyyyyText } from '../lib/format'
import { injectReqChips } from '../ui/ReqChips'

const CONTENT = contentJson as Record<string, { main: string; over: string; kind: string }>
export function showToast(msg: string, kind: 'success' | 'info' | 'error' | 'warning' = 'success', desc?: string) {
  const f = (toast as any)[kind] || toast.success; f(msg, desc ? { description: desc } : undefined)
}
export function SpecScreen({ screen }: { screen: Screen }) {
  const ref = useRef<HTMLDivElement>(null); const nav = useNavigate(); const { user, perms, scope } = useSession(); const u = useUi()
  const [row, setRow] = useState<{ title: string; rows: [string, string][]; full?: string } | null>(null)
  const c = CONTENT[screen.id]
  const html = useMemo(() => (c ? ddmmyyyyText(c.main + (c.over || '')) : ''), [c])
  useEffect(() => {
    if (!ref.current) return
    injectReqChips(ref.current, screen, to => nav(to))
    const lvl = perms?.menus[screen.nav]
    return wireSpec(ref.current, {
      screen, navigate: to => nav(to), toast: showToast, back: () => nav(-1),
      openRow: (title, rows, full) => setRow({ title, rows, full }),
      expOn: expFeaturesOn(scope.ulb || 'prj_ump'), readOnly: !!perms?.read_only || lvl === 'V' || (user?.role === 'SA' && saReadOnly(projectById(projectFor(user)), now())),
      governed: async label => { try { const r = await api(`/admin/wms/governed/${screen.module.toLowerCase()}/${screen.id}`, { body: { title: `${screen.title}: ${label}`, scope_id: scope.ulb || user?.scope[0] } }); showToast('Saved · waiting for approval', 'info', `${r.approval_request.id} sent to a second approver (maker-checker). You cannot approve your own change.`) } catch (e: any) { showToast(e.message || 'Failed', 'error') } },
    }, ACTIONS)
  }, [screen.id, html, perms, scope.ulb])
  if (!c) return <div className="pg">Missing content for {screen.id}</div>
  if (u.pageState !== 'live' && screen.channel === 'console') return <StateView title={screen.title} />
  return (<>
    <div ref={ref} className={screen.channel === 'console' ? 'pg' : 'solo-wrap'} data-screen-id={screen.id} dangerouslySetInnerHTML={{ __html: html }} />
    <Drawer open={!!row} onOpenChange={o => !o && setRow(null)}>
      <Drawer.Content>
        <Drawer.Header><Drawer.Title>{row?.title}</Drawer.Title></Drawer.Header>
        <Drawer.Body className="overflow-y-auto"><dl className="grid grid-cols-[160px_1fr] gap-y-2 txt-compact-small">{row?.rows.map(([k, v], i) => <><dt key={'k' + i} className="text-ui-fg-subtle">{k}</dt><dd key={'v' + i}>{v || '—'}</dd></>)}</dl>
          <Text size="xsmall" className="text-ui-fg-muted mt-4">Record detail (mock). Values come from the v1.2 sample row.</Text></Drawer.Body>
        <Drawer.Footer><Button variant="secondary" onClick={() => setRow(null)}>Close</Button>{row?.full && <Button onClick={() => { const f = row.full!; setRow(null); nav(f) }}>Open full page</Button>}</Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  </>)
}
