// Global search within the signed-in user's scope (TP-32). Results never cross projects:
// org nodes, alarms and complaints are filtered by scopeIds(u). `to` is a screen id (+ query); the client resolves the route.
import { http, HttpResponse } from 'msw'
import { getDB } from '../../db'
import { sendError, currentUser, scopeIds } from '../util'
import { ops } from '../../seed/ops'
import { acw } from '../../seed/acw'
import { levelLabel, projectOfNode } from '../../projects'
import { tags, pumps } from '../../master'

export const searchHandlers = [
  http.get('*/admin/wms/search', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('unauthorized', 'Sign in again.')
    const q = (new URL(request.url).searchParams.get('q') || '').trim().toLowerCase()
    const ids = scopeIds(u); const db = getDB(); const out: { k: string; l: string; to: string }[] = []
    const hit = (s: string) => !q || s.toLowerCase().includes(q)
    for (const n of db.org) if (ids.has(n.id) && n.kind !== 'project' && hit(n.name)) {
      const pid = projectOfNode(n.id) || 'prj_ump'
      out.push({ k: levelLabel(pid, n.kind as any, false), l: n.name, to: 'WEB-M8-01' })
    }
    // Tags and pumps from the master register (D-41, D-43). Old IDs stay aliases, so they are still found after a re-map.
    if (q) for (const t of tags()) if (ids.has(t.ulb_id) && hit(`${t.id} ${t.aliases.join(' ')} ${t.site} ${t.role || ''}`)) out.push({ k: 'Tag', l: `${t.id} · ${t.role || t.type} · ${t.site}${t.aliases.length ? ' (also ' + t.aliases.map(x => x.split(' (')[0]).join(', ') + ')' : ''}`, to: '/scada/trends?tags=' + encodeURIComponent(t.id) })
    if (q) for (const p of pumps()) if (p.ulb_id && ids.has(p.ulb_id) && hit(`${p.id} ${p.name} ${p.aliases.join(' ')}`)) out.push({ k: 'Pump', l: `${p.id} · ${p.name}${p.aliases.length ? ' (also ' + p.aliases.join(', ') + ')' : ''}`, to: p.asset_id ? 'WEB-M7-02?id=' + p.asset_id : '/settings/equipment-datasheets' })
    for (const a of ops().alarms) if (ids.has(a.ulb_id) && hit(`${a.id} ${a.rule} ${a.site}`)) out.push({ k: 'Alarm', l: `${a.id} · ${a.rule} · ${a.site}`, to: 'WEB-M6-02?id=' + a.id })
    if (u.role !== 'VW') for (const c of acw().complaints) if (ids.has(c.ulb_id) && hit(`${c.id} ${c.category} ${c.location}`)) out.push({ k: 'Complaint', l: `${c.id} · ${c.category} · ${c.location}`, to: 'WEB-M7-04?id=' + c.id })
    return HttpResponse.json({ q, scope: u.scope, jhansi: ids.has('ulb_jhs'), results: out.slice(0, 20) })
  }),
]
