// Global search within the signed-in user's scope (TP-32). Results never cross projects:
// org nodes, alarms and complaints are filtered by scopeIds(u). `to` is a screen id (+ query); the client resolves the route.
import { http, HttpResponse } from 'msw'
import { getDB } from '../../db'
import { sendError, currentUser, scopeIds, canSeePersonal, maskName } from '../util'
import { consumers } from '../../seed/consumers'
import { meters } from '../../seed/ami'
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
    // v1.8 (TP-32, W-01): assets and work orders (tickets) too.
    if (q) for (const a of acw().assets) if (ids.has(a.ulb_id) && hit(`${a.id} ${a.name} ${a.site} ${a.type}`)) out.push({ k: 'Asset', l: `${a.id} · ${a.name} · ${a.site}`, to: 'WEB-M7-02?id=' + a.id })
    if (q && u.role !== 'VW') for (const w of acw().work) if (ids.has(w.ulb_id) && hit(`${w.id} ${w.title} ${w.asset}`)) out.push({ k: 'Work order', l: `${w.id} · ${w.title}`, to: 'WEB-M7-11?id=' + w.id })
    // v1.6 §8 (TP-32, AR-03): consumers by number (by name only for roles that see personal data), names masked otherwise; meters by serial or DevEUI.
    if (q.length >= 3 && u.role !== 'VW') { const clear = canSeePersonal(u); let n = 0
      for (const c of consumers()) { if (n >= 5) break; if (!ids.has(c.ulb_id)) continue
        if (c.consumer_no.toLowerCase().includes(q) || (clear && c.name.toLowerCase().includes(q))) { n++; out.push({ k: 'Consumer', l: `${c.consumer_no} · ${clear ? c.name : maskName(c.name)}`, to: 'WEB-M1-35?q=' + encodeURIComponent(c.consumer_no) }) } }
      n = 0; const ulbOf = new Map(consumers().map(c => [c.id, c.ulb_id])); for (const m of meters()) { if (n >= 5) break; const ulb = m.consumer_id ? ulbOf.get(m.consumer_id) : 'ulb_jhs'; if (ulb && !ids.has(ulb)) continue
        if (m.serial.toLowerCase().includes(q) || m.dev_eui.toLowerCase().includes(q)) { n++; out.push({ k: 'Meter', l: `${m.serial} · ${m.dev_eui}${m.connection ? ' · ' + m.connection : ''}`, to: 'WEB-M3-02?id=' + m.id }) } } }
    return HttpResponse.json({ q, scope: u.scope, masked: !canSeePersonal(u), jhansi: ids.has('ulb_jhs'), results: out.slice(0, 20) })
  }),
]
