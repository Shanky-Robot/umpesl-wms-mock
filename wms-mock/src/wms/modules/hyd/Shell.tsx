// v1.4 §1.2 · Hydraulic model workspace frame: per-ULB header strip (WEB-M4-21) and six tabs. Every v1.2/v1.3 screen ID keeps
// its route as a deep link; the tabs only join them. The ULB switcher (5 pilot ULBs) is kept in ?town= so links carry it.
import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { onDB } from '@mock/db'
import { hyd } from '@mock/hyd'
import { useSession } from '../../auth/session'
import { fmtDate, fmtDateTime } from '../../lib/format'
import { Status } from '../shr/kit'
import { MODELS, MODEL_QA, approvedOf, TOWNS } from './data'
import { TOWN_OF_ULB, ULB_OF_TOWN } from './view'

export function useHydStore() { const [, setT] = useState(0); useEffect(() => onDB(() => setT(t => t + 1)), []); return hyd() }
/** Town of the workspace: ?town= first, then the scope bar's ULB, then Jhansi. */
export function useHydTown(): [string, (t: string) => void] {
  const [sp, setSp] = useSearchParams(); const { scope } = useSession()
  const fromUrl = sp.get('town'); const town = fromUrl && TOWNS.includes(fromUrl) ? fromUrl : TOWN_OF_ULB[scope.ulb || ''] || 'jhansi'
  return [town, (t: string) => { const n = new URLSearchParams(sp); n.set('town', t); n.delete('c'); n.delete('el'); n.delete('run'); setSp(n, { replace: true }) }]
}
export const HYD_TABS: { key: string; label: string; to: string; ids: string[] }[] = [
  { key: 'map', label: 'Model map', to: '/hydraulic-model', ids: ['WEB-M4-21'] },
  { key: 'elements', label: 'Elements', to: '/hydraulic-model/elements', ids: ['WEB-M4-23'] },
  { key: 'sim', label: 'Simulations', to: '/gis/web-m4-11', ids: ['WEB-M4-11', 'WEB-M4-22', 'WEB-M4-12'] },
  { key: 'versions', label: 'Versions', to: '/gis/web-m4-08', ids: ['WEB-M4-08', 'WEB-M4-07', 'WEB-M4-05'] },
  { key: 'cal', label: 'Calibration', to: '/gis/web-m4-14', ids: ['WEB-M4-14'] },
  { key: 'rec', label: 'Recommendations', to: '/gis/web-m4-13', ids: ['WEB-M4-13'] },
]
const SUB: Record<string, [string, string, string][]> = {
  sim: [['WEB-M4-11', 'Run set-up', '/gis/web-m4-11'], ['WEB-M4-22', 'Runs', '/hydraulic-model/runs'], ['WEB-M4-12', 'Results vs live (GIS)', '/gis/web-m4-12']],
  versions: [['WEB-M4-08', 'Versions and compare', '/gis/web-m4-08'], ['UPLOAD', 'Upload a model', '/gis/web-m4-08?panel=upload'], ['WEB-M4-07', 'Validation', '/gis/web-m4-07']],
}

/** Header strip + tabs. `here` is the screen ID being shown. */
export function HydTabs({ here, town, setTown }: { here: string; town: string; setTown: (t: string) => void }) {
  const h = useHydStore(); const loc = useLocation(); const ulb = ULB_OF_TOWN[town]
  const ap = approvedOf(town); const qa = MODEL_QA[ap.key]; const ver = h.versions.find(v => v.ulb_id === ulb && v.status === 'approved')
  const last = h.runs.find(r => r.ulb_id === ulb); const cal = h.calibrations.find(c => c.ulb_id === ulb)
  const tab = HYD_TABS.find(t => t.ids.includes(here))?.key || (here === 'UPLOAD' ? 'versions' : 'map')
  const keep = (to: string) => { const [p, q] = to.split('?'); const n = new URLSearchParams(q); n.set('town', town); return `${p}?${n}` }
  const c = ap.counts; const upload = loc.search.includes('panel=upload')
  return (<div className="hyd-head" data-testid="hyd-head">
    <div className="hyd-strip" role="group" aria-label="Model summary">
      <label className="hyd-ulb">ULB<select className="inp" value={town} onChange={e => setTown(e.target.value)} data-testid="hyd-ulb">{TOWNS.map(t => <option key={t} value={t}>{MODELS.find(m => m.town === t)!.town_name}</option>)}</select></label>
      <div><span className="k">Approved version</span><b>{ver ? `${ver.version} · ${ver.file}` : ap.inp}</b><span className="txt s">{ver?.approved_at ? 'approved ' + fmtDate(ver.approved_at) : 'awaiting approval'}</span></div>
      <div><span className="k">Elements</span><b data-testid="hyd-counts">{c.junctions} junctions · {c.pipes} pipes</b><span className="txt s">{c.reservoirs} reservoirs · {c.tanks} tanks · {c.pumps} pumps · {c.valves} valves</span></div>
      <div><span className="k">Units</span><b>{ap.units.flow} · {ap.units.si ? 'm, mm' : 'ft, in'}</b><span className="txt s">Headloss {ap.units.headloss_formula} · demand {ap.demand_model}</span></div>
      <div><span className="k">Last run</span><b>{last ? <Link to={keep('/hydraulic-model/runs?id=' + last.id)}>{last.id}</Link> : '—'}</b><span className="txt s">{last ? `${last.status} · ${fmtDateTime(last.at)}` : 'base results only'}</span></div>
      <div><span className="k">Last calibration</span><b>{cal ? <Link to={keep('/gis/web-m4-14')}>{cal.id}</Link> : '—'}</b><span className="txt s">{cal ? cal.status.replace('_', ' ') : 'not calibrated yet'}</span></div>
      <div><span className="k">Validation</span><b>{ap.errors ? <Status v="failed" label={`${ap.errors} errors`} /> : <Status v="passed" label="Passed" />}</b><span className="txt s">{qa ? `EPyT check ${qa.result} · ${qa.warnings} EPANET warnings` : '—'}</span></div>
    </div>
    <nav className="hyd-tabs" role="tablist" aria-label="Hydraulic model">{HYD_TABS.map(t => <Link key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} to={keep(t.to)} data-testid={'hyd-tab-' + t.key}>{t.label}</Link>)}<span className="mod-chip">HYD</span></nav>
    {SUB[tab] && <nav className="subnav" aria-label="Sub-pages">{SUB[tab].map(([id, l, to]) => { const on = id === 'UPLOAD' ? upload : id === here && !upload; return <Link key={id} to={keep(to)} className={'fpill ' + (on ? 'on' : '')} aria-current={on ? 'page' : undefined}>{l}</Link> })}</nav>}
  </div>)
}
