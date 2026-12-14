// Demo controls added by BA prompt v1.2 §13: twin run, model drift, burst, forecast readiness, scheduled refresh,
// calculated-expected values, efficiency flag, electrical fault injection, viewport preview, coverage and checks.
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import { useV12, setV12, READY_DAYS, type RunId, type Viewport } from '@mock/v12'
import { RUNS, BURST, ULB_DEMAND } from '../modules/dtw/twin'

const VIEWPORTS: [Viewport | 'wide', string, number, number][] = [['wide', 'Desktop 1440', 1440, 900], ['desktop', 'Laptop 1366 (SRS 6.1)', 1366, 768], ['laptop', 'Small laptop 1024', 1024, 768], ['tablet', '10-inch tablet 800', 800, 1280], ['tablet', 'Tablet 768', 768, 1024], ['phone', 'Phone 390', 390, 844]]
/** URL of an app route that works for the dev server, the static build, file:// (hash) and a memory router alike. */
export function appUrl(route: string) {
  if (location.protocol === 'file:') return location.href.split('#')[0] + '#' + route
  return location.origin + (import.meta.env.VITE_BASENAME || '') + route
}

export function V12Controls() {
  const v = useV12(); const nav = useNavigate(); const [vp, setVp] = useState<[string, number, number] | null>(null); const [route, setRoute] = useState('/twin/network')
  const Sw = ({ on, onClick, label, feature }: { on: boolean; onClick: () => void; label: string; feature?: string }) => <button role="switch" aria-checked={on} data-feature={feature} className={'btn ' + (on ? 'btn-primary' : 'btn-secondary')} onClick={onClick}>{on ? '● ' : '○ '}{label}</button>
  const ok = (m: string) => toast.success(m)
  return (<div className="card" style={{ gridColumn: '1 / -1' }} data-testid="v12-controls"><div className="ch">Digital Twin, forecasting, electrical and layout (prompt v1.2)</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
    <span className="txt s" style={{ width: '100%' }}>Twin run (model version and run ID shown on every twin page):</span>
    {(Object.keys(RUNS) as RunId[]).map(r => <Sw key={r} on={v.run === r} onClick={() => { setV12({ run: r }); ok('Twin run ' + r) }} label={`${r} · ${RUNS[r].model}`} />)}
    <Sw on={v.drift} onClick={() => { setV12({ drift: !v.drift }); ok(v.drift ? 'Drift removed' : 'Model drift injected at PIT 339 (−4.5 m for the last 6 h)') }} label="Inject model drift" />
    <button className="btn btn-secondary" onClick={() => nav(`/gis/web-m5-15?t=${BURST.at - 30 * 60e3}&alarm=${BURST.alarm}`)}>Jump to burst event</button>
    <Link className="btn btn-secondary" to="/twin/model-health">Model health</Link>
    <Sw on={v.refresh} onClick={() => setV12({ refresh: !v.refresh })} label="Scheduled twin refresh (Proposed)" />

    <span className="txt s" style={{ width: '100%' }}>Forecast readiness: days of clean daily flow per ULB (needs {READY_DAYS}). Drag past {READY_DAYS} and switch the flag on to see the forecast appear.</span>
    {Object.entries(ULB_DEMAND).map(([k, u]) => <label key={k} className="fld" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>{u.name}
      <input type="range" min={0} max={420} value={v.readiness[k] ?? 0} aria-label={'Readiness ' + u.name} onChange={e => setV12({ readiness: { ...v.readiness, [k]: +e.target.value } })} /> <b style={{ width: 60 }}>{v.readiness[k] ?? 0} d</b>
      <input type="checkbox" checked={!!v.forecast_on[k]} aria-label={'Forecast flag ' + u.name} onChange={e => setV12({ forecast_on: { ...v.forecast_on, [k]: e.target.checked } })} /> flag</label>)}

    <span className="txt s" style={{ width: '100%' }}>Electrical (prompt §8): calculated expected values for non-pump equipment, efficiency flag, fault injection.</span>
    <Sw on={v.calc_expected} onClick={() => setV12({ calc_expected: !v.calc_expected })} label="Show calculated expected values (Proposed)" />
    {Object.entries(ULB_DEMAND).filter(([k]) => k !== 'ulb_jhs').map(([k, u]) => <Sw key={k} on={!!v.efficiency[k]} onClick={() => setV12({ efficiency: { ...v.efficiency, [k]: !v.efficiency[k] } })} label={`Efficiency ${u.name}`} />)}
    <span data-feature="fault-inject" style={{ display: 'contents' }}>
      <Sw on={v.faults.pf} onClick={() => setV12({ faults: { ...v.faults, pf: !v.faults.pf } })} label="Incomer PF 0.88 (EN-05)" />
      <Sw on={v.faults.unbalance} onClick={() => setV12({ faults: { ...v.faults, unbalance: !v.faults.unbalance } })} label="Current unbalance (EN-05)" />
      <Sw on={v.faults.lowflow} onClick={() => setV12({ faults: { ...v.faults, lowflow: !v.faults.lowflow } })} label="Flow 60 % of rated (EN-04)" />
      <Sw on={v.faults.plc_stop} onClick={() => setV12({ faults: { ...v.faults, plc_stop: !v.faults.plc_stop } })} label="Stop Etawah PLC (M2-16)" />
    </span>
    <Link className="btn btn-secondary" to="/alarms">Alarm console</Link><Link className="btn btn-secondary" to="/energy/web-en-05">Equipment graphs</Link><Link className="btn btn-secondary" to="/settings/equipment-datasheets">Datasheets</Link>

    <span className="txt s" style={{ width: '100%' }}>Viewport preview (prompt §11): opens the screen in a frame of that width so the responsive layout applies.</span>
    <span data-feature="viewport-switcher" style={{ display: 'contents' }}>
      <input className="inp" aria-label="Route to preview" value={route} onChange={e => setRoute(e.target.value)} style={{ width: 220 }} />
      {VIEWPORTS.map(([k, l, w, h]) => <button key={l} className="btn btn-secondary" onClick={() => { setVp([l, w, h]); if (k !== 'wide') setV12({ viewport: k as Viewport }) }}>{l}</button>)}
    </span>
    <span className="txt s" style={{ width: '100%' }}>Maps (prompt v1.4 §3.2): the street map is offline OpenStreetMap data bundled with the mock. Online tiles follow the OSM tile usage policy (attribution, no bulk download).</span>
    <Sw on={v.osm_online} feature="osm-online" onClick={() => { setV12({ osm_online: !v.osm_online, ...(v.osm_online && v.basemap === 'online' ? { basemap: 'osm' as const } : {}) }); ok(v.osm_online ? 'Online tiles off' : 'Online OpenStreetMap tiles offered in the basemap picker (uses the internet)') }} label="Online OpenStreetMap tiles (Proposed – uses the internet)" />
    <span className="txt s" style={{ width: '100%' }}>Coverage and checks:</span>
    <Link className="btn btn-secondary" to="/__coverage">Coverage (gap report)</Link><Link className="btn btn-secondary" to="/__checks">Checks</Link><Link className="btn btn-secondary" to="/twin">Digital Twin</Link><Link className="btn btn-secondary" to="/hydraulic-model">Hydraulic model</Link>
    {vp && <ViewportFrame label={vp[0]} w={vp[1]} h={vp[2]} src={appUrl(route)} onClose={() => setVp(null)} />}
  </div></div>)
}

function ViewportFrame({ label, w, h, src, onClose }: { label: string; w: number; h: number; src: string; onClose: () => void }) {
  const scale = Math.min(1, (window.innerWidth - 40) / w, (window.innerHeight - 90) / h)
  return <div role="dialog" aria-label={'Viewport preview ' + label} style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(24,24,27,.85)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 16, gap: 8 }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: '#fff' }}><b>{label}</b> · {w} × {h}{scale < 1 ? ` · shown at ${Math.round(scale * 100)} %` : ''}<button className="btn btn-secondary" onClick={onClose}>Close</button></div>
    <div style={{ width: w * scale, height: h * scale }}><iframe title={'Preview ' + label} src={src} style={{ width: w, height: h, border: 0, background: '#fff', borderRadius: 8, transform: `scale(${scale})`, transformOrigin: '0 0' }} /></div>
  </div>
}
