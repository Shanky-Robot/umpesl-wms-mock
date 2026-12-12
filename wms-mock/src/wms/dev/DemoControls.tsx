// /__demo — demo controls: forced states, offline, SMS flag, Expansion per ULB, clock offset, theme, language, reset, permissions viewer.
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import { api } from '../lib/api'
import { ui, useUi } from '../lib/ui-state'
import { useSession } from '../auth/session'
import { getDB } from '@mock/db'

export function DemoControls() {
  const [f, setF] = useState<any>(null); const u = useUi(); const { user, perms, switchRole } = useSession(); const nav = useNavigate()
  const load = () => api('/__mock/flags', { auth: null }).then(setF); useEffect(() => { load() }, [])
  const set = async (p: any) => { setF(await api('/__mock/flags', { body: p, auth: null })); toast.success('Demo setting changed') }
  if (!f) return null
  const ulbs = getDB().org.filter(n => n.kind === 'ulb' && n.status === 'live')
  const force = (k: string) => set({ force: { ...f.force, [k]: !f.force[k] } })
  const Sw = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) => <button role="switch" aria-checked={on} className={'btn ' + (on ? 'btn-primary' : 'btn-secondary')} onClick={onClick}>{on ? '● ' : '○ '}{label}</button>
  return (<div className="v12"><div className="app solo" style={{ overflow: 'auto', height: '100vh' }}><div className="pg" style={{ maxWidth: 1100, margin: '0 auto' }}><div className="ctr"><div className="p" data-screen-id="DEV-DEMO">
    <div className="ph"><div><h1>Demo controls</h1><div className="sub">Mock only. Settings persist in this browser until “Reset demo data”.</div></div><div className="act"><button className="btn btn-secondary" onClick={() => nav(-1)}>Back</button><Link className="btn btn-secondary" to="/__screens">Screen index</Link></div></div>
    <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <div className="card" style={{ gridColumn: '1 / -1' }}><div className="ch">Showcase (one click each)</div><div className="cb"><ul className="demo-show">
        <li><b>Maker-checker</b> · ULB Admin submits a threshold change, Super Admin approves it. <button className="btn btn-secondary" onClick={async () => { await switchRole('ua.jhansi@demo.umpesl.in'); nav('/settings/thresholds') }}>1 · Submit as UA</button> <button className="btn btn-secondary" onClick={async () => { await switchRole('sa@demo.umpesl.in'); nav('/approvals') }}>2 · Approve as SA</button></li>
        <li><b>Offline</b> · operator app queues writes and syncs once. <button className="btn btn-secondary" onClick={async () => { await set({ offline: true }); await switchRole('fe.jhansi@demo.umpesl.in'); nav('/m/operator/09') }}>Go offline as FE</button> <Link className="btn btn-secondary" to="/m/operator/14">Queue and sync</Link></li>
        <li><b>Stale data</b> · tag greyed with its data age. <button className="btn btn-secondary" onClick={async () => { await set({ force: { ...f.force, stale: true } }); nav('/scada/sites/TW3') }}>Force stale PIT 301 and open TW-3</button></li>
        <li><b>SMS preview</b> · OTP shown on screen while SMS is off. <button className="btn btn-secondary" onClick={async () => { await set({ sms_enabled: false }); nav('/m/consumer/02') }}>Consumer sign-in (preview)</button> <Link className="btn btn-secondary" to="/settings/notification-templates">SMS templates</Link></li>
        <li><b>EXP</b> · Expansion features carry a clickable badge and follow the per-ULB switch above. <Link className="btn btn-secondary" to="/work-orders">Work orders</Link> <Link className="btn btn-secondary" to="/portal">Citizen portal</Link> <Link className="btn btn-secondary" to="/print/web-m8-19">Energy audit</Link></li>
        <li><b>Phase 2</b> · greyed menu items say “Not in Phase 1”; pump control is absent (SEC-01). <Link className="btn btn-secondary" to="/dashboard">Console menu</Link> · <b>Proposed</b>: <Link className="btn btn-secondary" to="/settings/scada/diagrams/import-dwg?step=0">DWG import</Link></li>
      </ul></div></div>
      <div className="card"><div className="ch">Force states</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {[['stale', 'Stale tag (PIT 301)'], ['plc_offline', 'PLC goes offline (TW-3)'], ['pressure_low', 'Pressure-low alarm (DMA-03)'], ['burst', 'Burst (DMA-05)'], ['gateway_down', 'Gateway GW-JHS-07 down'], ['late_meter', 'Late meter data']].map(([k, l]) => <Sw key={k} on={!!f.force[k]} onClick={() => force(k)} label={l} />)}
        <div style={{ width: '100%', fontSize: 12, color: 'var(--fg-muted)' }}>SCADA page data: </div>
        {(['normal', 'mixed', 'stale', 'nodata', 'plcoff', 'bad'] as const).map(d => <Sw key={d} on={u.dataMode === d} onClick={() => ui.set({ dataMode: d })} label={d} />)}
        <div style={{ width: '100%', fontSize: 12, color: 'var(--fg-muted)' }}>Page state (every console page): </div>
        {(['live', 'loading', 'empty', 'error', 'noperm'] as const).map(d => <Sw key={d} on={u.pageState === d} onClick={() => ui.set({ pageState: d })} label={d === 'live' ? 'normal' : d} />)}
      </div></div>
      <div className="card"><div className="ch">Channels and flags</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Sw on={f.offline} onClick={() => set({ offline: !f.offline })} label="Operator app offline" />
        <Sw on={f.sms_enabled} onClick={() => set({ sms_enabled: !f.sms_enabled })} label="SMS live (phone OTP)" />
        <div style={{ width: '100%', fontSize: 12, color: 'var(--fg-muted)' }}>Phase 1 Expansion per ULB:</div>
        {ulbs.map(n => <Sw key={n.id} on={!!f.expansion[n.id]} onClick={() => set({ expansion: { ...f.expansion, [n.id]: !f.expansion[n.id] } })} label={n.name} />)}
        <label style={{ width: '100%' }}>Clock offset (min) <input className="inp" type="number" value={f.clock_offset_min} onChange={e => set({ clock_offset_min: +e.target.value })} style={{ width: 100 }} /></label>
        <label style={{ width: '100%' }}>Idle timeout (s) <input className="inp" type="number" value={f.idle_timeout_s} onChange={e => set({ idle_timeout_s: Math.max(10, +e.target.value) })} style={{ width: 100 }} /> <button className="btn btn-secondary" onClick={() => set({ idle_timeout_s: 20 })}>20 s demo</button></label>
      </div></div>
      <div className="card"><div className="ch">Look</div><div className="cb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['light', 'dark', 'system'] as const).map(t => <Sw key={t} on={u.theme === t} onClick={() => ui.set({ theme: t })} label={t} />)}
        {(['en', 'hi'] as const).map(t => <Sw key={t} on={u.lang === t} onClick={() => ui.set({ lang: t })} label={t === 'en' ? 'English' : 'हिन्दी'} />)}
        <Sw on={u.showIds} onClick={() => ui.set({ showIds: !u.showIds })} label="Show screen IDs" />
      </div></div>
      <div className="card"><div className="ch">Data</div><div className="cb" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-danger" onClick={async () => { await api('/__mock/reset', { method: 'POST', auth: null }); ui.set({ pageState: 'live', dataMode: 'normal' }); toast.success('Demo data reset to the seed'); location.reload() }}>Reset demo data</button>
        <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>Restores the deterministic seed and signs everyone out.</span></div></div>
      <div className="card" style={{ gridColumn: '1 / -1' }}><div className="ch">Current user and permissions</div><div className="cb">
        {user ? <><p><b>{user.name}</b> · {user.role} · {user.scope_label} · personal data {perms?.personal_data ? 'unmasked' : 'masked'} · NRW {perms?.nrw ? 'visible' : 'hidden'}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{Object.entries(perms!.menus).map(([k, v]) => <span key={k} className={'bdg ' + (v === 'E' ? 'b-green' : v === 'V' ? 'b-blue' : v === 'O' ? 'b-orange' : 'b-grey')}>{k}: {v}</span>)}</div></>
          : <p>Not signed in. <Link to="/login">Sign in</Link></p>}
      </div></div>
    </div></div></div></div></div></div>)
}
