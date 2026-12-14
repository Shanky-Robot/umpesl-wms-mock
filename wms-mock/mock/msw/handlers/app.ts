// Operator app helpers (APP-OP-02/05/08): home summary, site list, sensor problems. Mock paths under /admin/wms/app/* (OP-49).
import { http, HttpResponse } from 'msw'
import { expFeaturesOn } from '../../projects'
import { getDB, now } from '../../db'
import { sendError, currentUser, scopeIds } from '../util'
import { ulbOf } from './ops'
import { snapshot } from '../../telemetry'
import { ops, TANKS, tankNow } from '../../seed/ops'
import { acw, slaOf } from '../../seed/acw'
import { meters } from '../../seed/ami'

export const SITES = [
  { id: 'TW3', name: 'TW-3 Lahargird', kind: 'Tubewell', dma_id: 'dma_jhs_03', diagram: 'D-TW3' },
  { id: 'DMA3', name: 'DMA-03 inlet', kind: 'DMA inlet', dma_id: 'dma_jhs_03' },
  { id: 'OHT7', name: 'OHT (Lahargird campus)', kind: 'Tank', dma_id: 'dma_jhs_02', tank: 'OHT-07' },
  { id: 'CWR', name: 'CWR Lahargird', kind: 'Clear water reservoir', dma_id: 'dma_jhs_03', tank: 'CWR-LHG' },
  { id: 'TW7', name: 'TW-7 Pichhore', kind: 'Tubewell', dma_id: 'dma_jhs_02' },
]
const APP_ROLES = ['FE', 'CR', 'UA', 'MG', 'SA', 'PA']
function guard(request: Request) { const u = currentUser(request); if (!u) return { err: sendError('UNAUTHENTICATED', 'Sign in to continue.') }; if (!APP_ROLES.includes(u.role)) return { err: sendError('FORBIDDEN', 'The operator app is for FE, CR, UA and MG (SRS 2.5).') }; return { u } }
const sees = (u: any, dma: string | null) => (u.scope.includes('prj_ump') && (!dma || scopeIds(u).has(dma))) || (dma ? scopeIds(u).has(dma) || u.scope.includes(ulbOf(dma)) : u.scope.some((x: string) => x.startsWith('ulb_')))

function siteStatus(s: typeof SITES[number]) {
  const live = snapshot(s.id); const t = s.tank ? TANKS.find(x => x.id === s.tank) : null; const tn = t ? tankNow(t) : null
  const alarm = ops().alarms.find(a => !a.closed_at && a.site.toLowerCase().includes(s.name.split(' ')[0].toLowerCase()))
  const dead = live.length > 0 && live.every(x => x.state === 'alarm'); const stale = live.some(x => x.state === 'stale')
  const flow = live.find(x => x.unit === 'm³/h'); const press = live.find(x => x.label.includes('pressure'))
  const summary = tn ? `${s.kind} · ${tn.level} %` : dead ? `${s.kind} · PLC offline` : `${s.kind}${flow ? ` · ${flow.value} m³/h` : ''}${press ? ` · ${press.value} m` : ''}`
  const state = dead ? 'offline' : alarm ? 'alarm' : tn?.below_L ? 'low' : stale ? 'stale' : 'ok'
  return { ...s, summary, state, alarm: alarm?.id || null, tags: live.length }
}

export const appHandlers = [
  http.get('*/admin/wms/app/home', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const al = ops().alarms.filter(a => !a.closed_at && sees(u, a.dma_id)).sort((a, b) => (a.priority > b.priority ? 1 : -1) || Date.parse(b.raised_at) - Date.parse(a.raised_at))
    const mine = acw().complaints.filter(c => !['resolved', 'closed'].includes(c.status) && (u!.role === 'FE' ? c.assignee_id === u!.id : sees(u, c.dma_id))).map(c => ({ ...c, sla: slaOf(c, now()) })).sort((a, b) => a.sla.left_h - b.sla.left_h)
    const stale = snapshot().filter(x => x.state !== 'ok').length
    const due = meters().find(m => m.status === 'not_reporting' && (!m.dma_id || sees(u, m.dma_id)))
    const scopeLabel = u!.scope_label
    return HttpResponse.json({ name: u!.name.split(' ')[0], role: u!.role, scope_label: scopeLabel, data_to: new Date(now()).toISOString(), alarms: { open: al.length, p1: al.filter(a => a.priority === 'P1').length, top: al[0] ? { id: al[0].id, rule: `${al[0].site} · ${al[0].rule}`, value: al[0].value, priority: al[0].priority, raised_at: al[0].raised_at } : null },
      complaints: { open: mine.length, near: mine.filter(c => c.sla.left_h < 3).length, top: mine[0] ? { id: mine[0].id, category: mine[0].category, left_h: mine[0].sla.left_h } : null },
      stale, reading_due: due ? { id: due.id, serial: due.serial, connection: due.connection } : null, offline: getDB().flags.offline, expansion: expFeaturesOn(u!.scope[0]) })
  }),
  http.get('*/admin/wms/app/sites', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    return HttpResponse.json({ data: SITES.filter(s => sees(u, s.dma_id)).map(siteStatus) })
  }),
  http.get('*/admin/wms/app/sites/:id', ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const s = SITES.find(x => x.id === params.id); if (!s) return sendError('NOT_FOUND', 'Site not found.')
    if (!sees(u, s.dma_id)) return sendError('FORBIDDEN', 'This site is outside your scope.')
    return HttpResponse.json({ ...siteStatus(s), live: snapshot(s.id) })
  }),
  http.get('*/admin/wms/app/sensors', ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const vis = SITES.filter(s => sees(u, s.dma_id)); const wide = u!.scope.some((x: string) => x.startsWith('ulb_') || x === 'prj_ump')
    const live = snapshot().filter(x => x.state !== 'ok' && vis.some(v => v.id === x.site)).map(x => ({ id: x.id, site: SITES.find(s => s.id === x.site)?.name || x.site, problem: x.state === 'alarm' ? 'No data (PLC offline)' : `Stale since ${new Date(Date.parse(x.received_at) + 5.5 * 3600e3).toISOString().slice(11, 16)}`, state: x.state === 'alarm' ? 'No data' : 'Stale' }))
    const t = now(); const cal = ops().sensors.filter(s => (wide ? sees(u, null) && (u!.scope.includes('prj_ump') || u!.scope.includes(s.ulb_id)) : vis.some(v => s.site.includes(v.name.split(' ')[0]))) && Date.parse(s.due) - t < 30 * 86400e3).slice(0, 6).map(s => ({ id: s.tag, site: s.site, problem: `Calibration due ${s.due.slice(8, 10)}-${s.due.slice(5, 7)}`, state: Date.parse(s.due) < t ? 'Overdue' : 'Due' }))
    return HttpResponse.json({ problems: [...live, ...cal], all: snapshot().filter(x => vis.some(v => v.id === x.site)).length })
  }),
]
