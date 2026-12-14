// /__demo — demo controls: forced states, offline, SMS flag, Expansion per ULB, clock offset, theme, language, reset, permissions viewer.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import { api } from '../lib/api'
import { ui, useUi } from '../lib/ui-state'
import { useSession } from '../auth/session'
import { getDB, persist } from '@mock/db'
import { safeStorage } from '@mock/storage'
import { projects, projectById, expFeaturesOn, ulbDataLive, projectOfNode } from '@mock/projects'
import { resetAllLayouts } from '../modules/dap/DashEditor'
import { V12Controls } from './V12Controls'
import { masterState } from '@mock/master'

export function DemoControls() {
  const [f, setF] = useState<any>(null); const u = useUi(); const { user, perms, switchRole, project, switchProject, refresh } = useSession(); const nav = useNavigate(); const [, setT] = useState(0)
  const load = () => api('/__mock/flags', { auth: null }).then(setF); useEffect(() => { load() }, [])
  const set = async (p: any) => { setF(await api('/__mock/flags', { body: p, auth: null })); toast.success('Demo setting changed') }
  if (!f) return null
  const pr = projectById(project)!
  const projCtl = async (b: any) => { await api('/__mock/project', { body: { id: project, ...b }, auth: null }); await load(); await refresh(); setT(t => t + 1); toast.success('Demo setting changed') }
  const ulbs = getDB().org.filter(n => n.kind === 'ulb' && projectOfNode(n.id) === project && (n.status === 'live' || n.phase === 'expansion'))
  const toSA = async (id: string) => { if (user?.role !== 'SA') await switchRole('sa@demo.umpesl.in'); await switchProject(id); nav('/dashboard'); toast.success(`Super Admin · ${projectById(id)?.name}`) }
  const force = (k: string) => set({ force: { ...f.force, [k]: !f.force[k] } })
  const Sw = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) => <button role="switch" aria-checked={on} className={'btn ' + (on ? 'btn-primary' : 'btn-secondary')} onClick={onClick}>{on ? '● ' : '○ '}{label}</button>
  return (<div className="v12"><div className="app solo" style={{ overflow: 'auto', height: '100vh' }}><div className="pg" style={{ maxWidth: 1100, margin: '0 auto' }}><div className="ctr"><div className="p" data-screen-id="DEV-DEMO">
    <div className="ph"><div><h1>Demo controls</h1><div className="sub">Mock only. Settings persist in this browser until “Reset demo data”.</div></div><div className="act"><button className="btn btn-secondary" onClick={() => nav(-1)}>Back</button><Link className="btn btn-secondary" to="/__screens">Screen index</Link></div></div>
    <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <div className="card" style={{ gridColumn: '1 / -1' }}><div className="ch">Showcase (one click each)</div><div className="cb"><ul className="demo-show">
        <li><b>Maker-checker</b> · ULB Admin submits a threshold change, Super Admin approves it. <button className="btn btn-secondary" onClick={async () => { await switchRole('ua.jhansi@demo.umpesl.in'); nav('/settings/thresholds') }}>1 · Submit as UA</button> <button className="btn btn-secondary" onClick={async () => { await switchRole('sa@demo.umpesl.in'); nav('/approvals') }}>2 · Approve as SA</button></li>
        <li><b>Stale data</b> · tag greyed with its data age. <button className="btn btn-secondary" onClick={async () => { await set({ force: { ...f.force, stale: true } }); nav('/scada/sites/TW3') }}>Force stale PIT 301 and open TW-3</button></li>
        <li><b>SMS preview</b> · OTP shown on screen while SMS is off. <button className="btn btn-secondary" onClick={async () => { await set({ sms_enabled: false }); nav('/auth/phone-otp-sign-in-sms-flag') }}>Phone sign-in (preview)</button> <Link className="btn btn-secondary" to="/settings/notification-templates">SMS templates</Link></li>
        <li><b>EXP</b> · Expansion features carry a clickable badge and follow the project-wide “EXP features” switch. <Link className="btn btn-secondary" to="/work-orders">Work orders</Link> <Link className="btn btn-secondary" to="/print/web-m8-19">Energy audit</Link></li>
        <li><b>Projects</b> · Super Admin switches project; each Project Admin sees only their own. <button className="btn btn-secondary" onClick={() => toSA('prj_pur')}>SA → Purnia (zones)</button> <button className="btn btn-secondary" onClick={async () => { await switchRole('pa@demo.umpesl.in'); nav('/dashboard') }}>PA UMP</button> <button className="btn btn-secondary" onClick={async () => { await switchRole('pa.purnia@demo.umpesl.in'); nav('/dashboard') }}>PA Purnia</button></li>
        <li><b>SA after go-live</b> · client-owned is read-only until the PA grants access; UMPESL-run notifies the PA. <button className="btn btn-secondary" onClick={async () => { await toSA('prj_pur'); nav('/settings/project-access') }}>SA on Purnia (refused)</button> <button className="btn btn-secondary" onClick={async () => { await switchRole('pa.purnia@demo.umpesl.in'); nav('/settings/project-access') }}>PA Purnia grants</button></li>
        <li><b>Dashboard editing</b> <span className="proposed-badge">Proposed</span> · add, resize, reorder cards, custom data card. <button className="btn btn-secondary" onClick={async () => { await switchRole('ua.jhansi@demo.umpesl.in'); nav('/dashboard') }}>As UA Jhansi</button></li>
        <li><b>Logos</b> · CA-15 inheritance: Jhansi own placeholder, Lakhimpur inherits the project logo. <Link className="btn btn-secondary" to="/settings/project-logos">Logos</Link> <Link className="btn btn-secondary" to="/print/web-m8-13">Report</Link> <Link className="btn btn-secondary" to="/print/web-m3-15?id=BILL-2611-JHS-004512">Bill</Link></li>
        <li><b>Phase 2</b> · greyed menu items say “Not in Phase 1”; pump control is absent (SEC-01). <Link className="btn btn-secondary" to="/dashboard">Console menu</Link> · <b>Proposed</b>: <Link className="btn btn-secondary" to="/settings/scada/diagrams/import-dwg?sample=1">DWG import (Etawah sample)</Link></li>
      </ul></div></div>
      <V12Controls />
      <div className="card"><div className="ch">Force states</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[['stale', 'Stale tag (PIT 301)'], ['plc_offline', 'PLC goes offline (TW-3)'], ['pressure_low', 'Pressure-low alarm (DMA-03)'], ['burst', 'Burst (DMA-02)'], ['gateway_down', 'Gateway GW-JHS-07 down'], ['late_meter', 'Late meter data']].map(([k, l]) => <Sw key={k} on={!!f.force[k]} onClick={() => force(k)} label={l} />)}
        <div style={{ width: '100%', fontSize: 12, color: 'var(--fg-muted)' }}>SCADA page data: </div>
        {(['normal', 'mixed', 'stale', 'nodata', 'plcoff', 'bad'] as const).map(d => <Sw key={d} on={u.dataMode === d} onClick={() => ui.set({ dataMode: d })} label={d} />)}
        <div style={{ width: '100%', fontSize: 12, color: 'var(--fg-muted)' }}>Page state (every console page): </div>
        {(['live', 'loading', 'empty', 'error', 'noperm'] as const).map(d => <Sw key={d} on={u.pageState === d} onClick={() => ui.set({ pageState: d })} label={d === 'live' ? 'normal' : d} />)}
      </div></div>
      <div className="card" style={{ gridColumn: '1 / -1' }}><div className="ch">Project, ownership and go-live ({pr.name})</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <span className="txt s" style={{ width: '100%' }}>Switch project (signs in as Super Admin if needed):</span>
        {projects().filter(p => p.status === 'live').map(p => <Sw key={p.id} on={project === p.id} onClick={() => toSA(p.id)} label={p.name} />)}
        <span className="txt s" style={{ width: '100%' }}>Ownership mode (demo shortcut; the real change needs the Project Admin’s approval, M1-16):</span>
        <Sw on={pr.ownership === 'umpesl'} onClick={() => projCtl({ ownership: 'umpesl' })} label="UMPESL-run" /><Sw on={pr.ownership === 'client'} onClick={() => projCtl({ ownership: 'client' })} label="Client-owned" />
        <button className="btn btn-secondary" disabled={pr.ownership !== 'client'} onClick={() => projCtl(pr.sa_grant ? { revoke: true } : { grant_hours: 24 })}>{pr.sa_grant ? 'Revoke the PA grant' : 'PA grants SA 24 h access'}</button>
        <span className="txt s" style={{ width: '100%' }}>EXP features (Phase 1 Expansion, milestone 6), project-wide feature flag (CA-07):</span>
        <Sw on={expFeaturesOn(project)} onClick={() => projCtl({ exp: !expFeaturesOn(project) })} label={expFeaturesOn(project) ? 'EXP features on' : 'EXP features off'} />
        <span className="txt s" style={{ width: '100%' }}>ULB data-live per local body (go-live, M1-19):</span>
        {ulbs.map(n => <Sw key={n.id} on={ulbDataLive(n.id)} onClick={() => projCtl({ data_live: { [n.id]: !ulbDataLive(n.id) } })} label={n.name} />)}
        <span className="txt s" style={{ width: '100%' }}>Dashboards <span className="proposed-badge">Proposed</span>:</span>
        <button className="btn btn-secondary" onClick={() => { resetAllLayouts(); toast.success('Dashboard layouts reset', { description: 'Every saved layout in this browser is cleared; role defaults show again.' }) }}>Reset dashboard layouts</button>
      </div></div>
      <div className="card"><div className="ch">Channels and flags</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Sw on={f.sms_enabled} onClick={() => set({ sms_enabled: !f.sms_enabled })} label="SMS live (phone OTP)" />
        <Sw on={!!f.inject_error} onClick={() => set({ inject_error: !f.inject_error })} label="Inject error on next call (500, v1.6 §5.5)" />
        <label style={{ width: '100%' }}>Clock offset (min) <input className="inp" type="number" value={f.clock_offset_min} onChange={e => set({ clock_offset_min: +e.target.value })} style={{ width: 100 }} /></label>
        <label style={{ width: '100%' }}>Idle timeout (s) <input className="inp" type="number" value={f.idle_timeout_s} onChange={e => set({ idle_timeout_s: Math.max(10, +e.target.value) })} style={{ width: 100 }} /> <button className="btn btn-secondary" onClick={() => set({ idle_timeout_s: 20 })}>20 s demo</button></label>
      </div></div>
      <div className="card"><div className="ch">Look</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['light', 'dark', 'system'] as const).map(t => <Sw key={t} on={u.theme === t} onClick={() => ui.set({ theme: t })} label={t} />)}
        <span className="txt s" style={{ width: '100%' }}>Language for printed bills and Hindi level labels (the staff console is English only in Phase 1):</span>
        {(['en', 'hi'] as const).map(t => <Sw key={t} on={u.lang === t} onClick={() => ui.set({ lang: t })} label={t === 'en' ? 'English' : 'हिन्दी'} />)}
        <Sw on={u.showIds} onClick={() => ui.set({ showIds: !u.showIds })} label="Show screen IDs" />
      </div></div>
      <div className="card" data-feature="sample-tag-list"><div className="ch">Master register (tags and pumps)</div><div className="cb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn btn-secondary" disabled={!user} onClick={async () => { try { const r = await api<any>('/__mock/sample-tag-list', { method: 'POST' }); toast.success('Sample tag list v2 applied', { description: `${r.approval_request} · DMA-03 inlet flow FIT 332 → FIT 3321 · Pump 001 · TW-3 PMP-14 → PMP-JHS-001 · old IDs kept as aliases` }) } catch (e: any) { toast.error(e.message) } }}>Apply sample tag list v2</button>
        <button className="btn btn-secondary" onClick={() => nav('/settings/scada/tags?sheet=sample')}>Preview it in the tag-sheet upload</button>
        <span style={{ fontSize: 12, color: 'var(--fg-muted)', width: '100%' }}>Runs the upload, preview and maker-checker flow with the bundled sample file (approved by the demo second person) so you can watch IDs change on SCADA, the twin, alarms, assets and Energy. Register now: {masterState().version}. “Reset demo data” undoes it.</span>
      </div></div>
      <div className="card" data-feature="v13-demo"><div className="ch">v1.3 walkthrough</div><div className="cb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn btn-secondary" onClick={() => nav('/settings/gis-uploads?tab=gis&sample=gis')}>Run sample GIS upload</button>
        <button className="btn btn-secondary" onClick={() => nav('/settings/gis-uploads?tab=inp&sample=model')}>Run sample model upload</button>
        <button className="btn btn-secondary" onClick={() => nav('/settings/scada/diagrams/import-dwg?sample=1')}>Run sample DWG import</button>
        <button className="btn btn-secondary" onClick={() => nav('/scada/site-pids')}>Site P&IDs (live)</button>
        <button className="btn btn-secondary" onClick={() => nav('/gis/web-m4-12?view=3d')}>Show 3D</button>
        <button className="btn btn-secondary" disabled={!user} onClick={() => { const f = getDB().flags; const on = !f.force?.late_push; f.force = { ...(f.force || {}), late_push: on }; persist(); toast.success(on ? 'Late meter push injected' : 'Late meter push removed', { description: on ? 'Jhansi DMA-02, 07-12-2026: 61 meters sent their reads late; the IWA balance is recomputed (v2) and flagged Indicative.' : 'Back to the seeded balance.' }); nav(on ? '/water-balance/iwa?dma=dma_jhs_02&period=2026-12-07' : '/__demo') }}>{getDB().flags.force?.late_push ? 'Remove the late meter push' : 'Inject a late meter push'}</button>
        <span style={{ fontSize: 12, color: 'var(--fg-muted)', width: '100%' }}>“Reset demo data” returns to the real-data seed (s13: real circles, ULBs, DMAs and connections from the UMPESL data).</span>
      </div></div>
      <div className="card"><div className="ch">Data</div><div className="cb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-danger" onClick={async () => { await api('/__mock/reset', { method: 'POST', auth: null }); resetAllLayouts(); safeStorage.del('wms-mock-project'); ui.set({ pageState: 'live', dataMode: 'normal' }); toast.success('Demo data reset to the seed'); location.reload() }}>Reset demo data</button>
        <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Restores the deterministic seed, clears saved dashboard layouts and the chosen project, and signs everyone out.</span></div></div>
      <div className="card" style={{ gridColumn: '1 / -1' }}><div className="ch">Current user and permissions</div><div className="cb">
        {user ? <><p><b>{user.name}</b> · {user.role} · {user.scope_label} · personal data {perms?.personal_data ? 'unmasked' : 'masked'} · NRW {perms?.nrw ? 'visible' : 'hidden'}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{Object.entries(perms!.menus).map(([k, v]) => <span key={k} className={'bdg ' + (v === 'E' ? 'b-green' : v === 'V' ? 'b-blue' : v === 'O' ? 'b-orange' : 'b-grey')}>{k}: {v}</span>)}</div></>
          : <p>Not signed in. <Link to="/login">Sign in</Link></p>}
      </div></div>
    </div></div></div></div></div></div>)
}
