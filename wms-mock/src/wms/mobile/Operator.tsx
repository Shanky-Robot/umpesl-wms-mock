// Operator app (APP-OP-01..20): field engineer / control-room phone app, rendered in a phone frame at /m/operator/NN.
// Read-only for plant equipment (SEC-01). Writes made while "offline" go to a local queue and replay on sync (APP-OP-14).
import React, { useEffect, useMemo, useState } from 'react'
import { DashEditor } from '../modules/dap/DashEditor'
import { ULB_CARDS, opDefaults } from '../modules/dap/cards'
import { PlatformLogo } from '../brand/Logo'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import type { Screen } from '../spec/registry'
import { api, token } from '../lib/api'
import { useSession } from '../auth/session'
import { getDB, now, onDB } from '@mock/db'
import { safeStorage } from '@mock/storage'
import { fmtDate, fmtTime, fmtDateTime, fmtNum, fmtINR, ago } from '../lib/format'
import { useApi, Loading, ErrorBanner } from '../modules/shr/kit'
import { LineChart } from '../modules/shr/charts'

const APP_ROLES = ['FE', 'CR', 'UA', 'MG', 'SA', 'PA']
const R = (n: string, q = '') => `/m/operator/${n}${q}`

// ------------------------------------------------------------------ offline queue
interface QItem { device_id: string; kind: string; label: string; captured: string; path: string; body: any; error?: string }
const QK = 'wms-op-queue'
export const opQueue = {
  all(): QItem[] { try { return JSON.parse(safeStorage.get(QK) || '[]') } catch { return [] } },
  save(q: QItem[]) { safeStorage.set(QK, JSON.stringify(q)); window.dispatchEvent(new Event('wms-op-queue')) },
}
const isOffline = () => !!getDB().flags.offline
/** POST now, or queue it when the app is offline. The device_id makes the replay idempotent. */
async function send(path: string, body: any, kind: string, label: string): Promise<{ queued: boolean; data?: any }> {
  const device_id = body.device_id || 'dev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const b = { ...body, device_id, captured_at: body.captured_at || new Date(now()).toISOString() }
  if (isOffline()) { opQueue.save([...opQueue.all(), { device_id, kind, label, captured: b.captured_at, path, body: b }]); return { queued: true } }
  return { queued: false, data: await api(path, { body: b }) }
}
async function syncQueue(): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0; const left: QItem[] = []
  for (const it of opQueue.all()) {
    try { await api(it.path, { body: it.body }); sent++ } catch (e: any) { failed++; left.push({ ...it, error: e?.message || 'Failed' }) }
  }
  opQueue.save(left); safeStorage.set(QK + ':last', String(now())); return { sent, failed }
}
function useQueue() { const [q, setQ] = useState(opQueue.all()); useEffect(() => { const f = () => setQ(opQueue.all()); window.addEventListener('wms-op-queue', f); return () => window.removeEventListener('wms-op-queue', f) }, []); return q }
function useOffline() { const [o, setO] = useState(isOffline()); useEffect(() => onDB(() => setO(isOffline())), []); return o }
async function setOffline(v: boolean) { await api('/__mock/flags', { body: { offline: v }, auth: null }); getDB().flags.offline = v; window.dispatchEvent(new Event('wms-op-queue')) }
const errMsg = (e: any) => e?.message || 'Something went wrong.'

// ------------------------------------------------------------------ phone frame
const ICON: Record<string, string> = {
  home: 'M2 7.5 7.5 3 13 7.5V13H9.5V9.5h-4V13H2z', bell: 'M7.5 2a3.5 3.5 0 0 0-3.5 3.5V9l-1.5 2h10L11 9V5.5A3.5 3.5 0 0 0 7.5 2Zm-1.5 10.5a1.5 1.5 0 0 0 3 0',
  task: 'M3 3h9v10H3zM5 6.5l1.5 1.5L10 5M5 10.5h5', map: 'M1.5 3.5 5 2l5 1.5 3.5-1.5v9.5L10 13l-5-1.5-3.5 1.5zM5 2v9.5M10 3.5V13', more: 'M3 7.5h.01M7.5 7.5h.01M12 7.5h.01',
}
const Ico = ({ d }: { d: string }) => <span className="ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 15 15" fill="none"><path d={d} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
const TABS: [string, string, string, string[]][] = [['02', 'Home', ICON.home, ['02']], ['03', 'Alarms', ICON.bell, ['03', '04']], ['10', 'Tasks', ICON.task, ['10', '11', '18', '19', '20', '12', '13', '09']], ['15', 'Map', ICON.map, ['15']], ['17', 'More', ICON.more, ['05', '06', '07', '08', '14', '16', '17']]]

function Phone({ n, title, back, children, tabs = true }: { n: string; title: React.ReactNode; back?: string; children: React.ReactNode; tabs?: boolean }) {
  const off = useOffline(); const q = useQueue(); const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30e3); return () => clearInterval(t) }, [])
  return (<div className="solo-wrap"><div className="phn op-app" data-screen-id={'APP-OP-' + n}>
    <div className="phn-st" aria-label="Phone status"><span>{fmtTime(now())}</span><span>{off ? 'No network' : '4G ▮▮▮'} · 82%</span></div>
    {off && <div className="phn-off" role="status">Offline · {q.length} item{q.length === 1 ? '' : 's'} waiting · showing data saved earlier. <Link to={R('14')}>Sync</Link></div>}
    {!back && <div className="phn-brand"><PlatformLogo h={22} /><span className="bdg b-orange">Demo build</span></div>}
    <div className="phn-hd">{back ? <Link to={back} className="op-back" aria-label="Back">‹</Link> : null}<b style={{ flex: 1 }}>{title}</b><Link to={R('16')} className="op-back" aria-label="Notifications"><Ico d={ICON.bell} /></Link></div>
    <div className="phn-bd op-bd">{children}</div>
    {tabs && <nav className="phn-tb" aria-label="App sections">{TABS.map(([to, label, d, on]) => <Link key={to} to={R(to)} className={on.includes(n) ? 'on' : ''} aria-current={on.includes(n) ? 'page' : undefined}><Ico d={d} />{label}</Link>)}</nav>}
  </div><p className="op-demo txt s">Demo build · mock data · {fmtDate(now())} IST</p></div>)
}
const Li = ({ to, title, sub, right }: { to?: string; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) => {
  const inner = <><div style={{ flex: 1, minWidth: 0 }}><b>{title}</b>{sub && <small>{sub}</small>}</div>{right}{to && <span aria-hidden="true">›</span>}</>
  return to ? <Link className="li op-li" to={to}>{inner}</Link> : <div className="li op-li">{inner}</div>
}
const PRI: Record<string, [string, string]> = { P1: ['b-red', 'P1 · Critical'], P2: ['b-orange', 'P2 · High'], P3: ['b-blue', 'P3 · Medium'], Low: ['b-grey', 'Low'] }
const Pri = ({ p }: { p: string }) => <span className={'bdg ' + (PRI[p]?.[0] || 'b-grey')}>{PRI[p]?.[1] || p}</span>
const ST: Record<string, string> = { ok: 'b-green', open: 'b-red', acknowledged: 'b-orange', cleared: 'b-blue', closed: 'b-grey', alarm: 'b-red', offline: 'b-red', low: 'b-orange', stale: 'b-grey', new: 'b-blue', assigned: 'b-blue', in_progress: 'b-orange', resolved: 'b-green', done: 'b-green', verified: 'b-green' }
const St = ({ v, label }: { v: string; label?: string }) => <span className={'bdg ' + (ST[v] || 'b-grey')}>{label || (v[0].toUpperCase() + v.slice(1).replace(/_/g, ' '))}</span>
const Pills = ({ v, set, opts }: { v: string; set: (x: string) => void; opts: [string, string][] }) => <div className="op-pills" role="group">{opts.map(([k, l]) => <button key={k} className={'btn ' + (v === k ? 'btn-primary' : 'btn-secondary')} aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</div>
function PhotoPicker({ label, count, set, max = 3 }: { label: string; count: number; set: (n: number) => void; max?: number }) {
  return <div className="op-photos"><span className="txt s">{label}</span><div className="op-row">{Array.from({ length: count }, (_, i) => <span key={i} className="op-thumb" aria-label={`Photo ${i + 1}`}>IMG {i + 1}<button aria-label={`Remove photo ${i + 1}`} onClick={() => set(count - 1)}>×</button></span>)}
    {count < max && <button className="btn btn-secondary" onClick={() => { set(count + 1); toast.success('Photo captured', { description: 'Mock camera · stamped with time and GPS.' }) }}>+ Photo</button>}</div></div>
}
const GPS = '25.4510, 78.5699 ± 5 m'

// ------------------------------------------------------------------ entry
export function OperatorApp({ screen }: { screen: Screen }) {
  const n = screen.id.slice(7); const { user, loading } = useSession()
  if (loading) return <Phone n={n} title="Loading" tabs={false}><Loading /></Phone>
  if (n === '01' || !user) return <SignIn n={n} />
  if (!APP_ROLES.includes(user.role)) return <Phone n={n} title="No access" tabs={false}><div className="ban err" role="alert"><b>403 · Not for your role</b><br />The operator app is for field engineers, control room, ULB admins and managers. You are signed in as {user.role}.</div><Link className="btn btn-secondary" to={R('17')}>Profile and sign out</Link></Phone>
  const V = VIEWS[n] || Home
  return <V n={n} />
}

function SignIn({ n }: { n: string }) {
  const { user, refresh, signOut } = useSession(); const nav = useNavigate()
  const [email, setEmail] = useState('fe.jhansi@demo.umpesl.in'); const [pw, setPw] = useState('Demo@1234'); const [code, setCode] = useState('123456')
  const [tfa, setTfa] = useState<string | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const target = n === '01' ? R('02') : R(n, window.location.search)
  const go = async () => {
    setBusy(true); setErr('')
    try {
      if (!tfa) { const r = await api<any>('/auth/user/emailpass', { body: { email, password: pw }, auth: null }); if (r.two_factor_required) { setTfa(r.token); setBusy(false); return } token.set(r.token) }
      else { await api('/auth/two-factor/verify-totp', { body: { token: tfa, code }, auth: null }); token.set(tfa) }
      await refresh(); nav(target)
    } catch (e: any) { setErr(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n="01" title="" tabs={false}>
    <div className="op-brand"><svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="var(--tag-blue-bg)" /><path d="M20 9c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15Z" fill="var(--tag-blue-icon, #3B82F6)" /></svg><b>UMPESL WMS · Operator</b><span className="txt s">Jal Kal field app</span></div>
    {user && n === '01' && <div className="ban info">Signed in as {user.name} ({user.role}). <Link to={R('02')}>Open home</Link> · <button className="lk" onClick={signOut}>Sign out</button></div>}
    <form className="op-form" onSubmit={e => { e.preventDefault(); go() }}>
      {!tfa ? <>
        <label>Email<input className="inp" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Password<input className="inp" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
      </> : <label>Two-factor code<input className="inp" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value)} /><small className="txt s">From your authenticator app.</small></label>}
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" disabled={busy} type="submit">{busy ? 'Signing in…' : tfa ? 'Verify' : 'Sign in'}</button>
    </form>
    <div className="ban warn"><b>Demo build</b> · password Demo@1234 · 2FA 123456<br />Try fe.jhansi@ (FE, DMA-03) or cr.jhansi@ (control room).</div>
    <div className="op-row">{['fe.jhansi', 'cr.jhansi', 'ua.jhansi'].map(x => <button key={x} className="btn btn-secondary" type="button" onClick={() => { setEmail(x + '@demo.umpesl.in'); setTfa(null) }}>{x.split('.')[0].toUpperCase()}</button>)}</div>
  </Phone>
}

// ------------------------------------------------------------------ 02 home
function Home({ n }: { n: string }) {
  const { data, error, loading } = useApi<any>('/admin/wms/app/home'); const q = useQueue()
  return <Phone n={n} title={<>Home · {data?.scope_label || '…'}</>}>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <>
      <div className="txt s">Good {new Date(now() + 5.5 * 3600e3).getUTCHours() < 12 ? 'morning' : new Date(now() + 5.5 * 3600e3).getUTCHours() < 17 ? 'afternoon' : 'evening'}, {data.name} · data up to {fmtTime(data.data_to)} IST</div>
      <div className="grid op-k4">
        <Link className="card kpi" to={R('03')}><small>Open alarms</small><div className="v">{data.alarms.open}</div><div className="kps">{data.alarms.p1} P1</div></Link>
        <Link className="card kpi" to={R('10')}><small>My complaints</small><div className="v">{data.complaints.open}</div><div className="kps">{data.complaints.near} near SLA</div></Link>
        <Link className="card kpi" to={R('14')}><small>Waiting to sync</small><div className="v">{q.length}</div><div className="kps">{q.length ? 'queued on phone' : 'all sent'}</div></Link>
        <Link className="card kpi" to={R('08')}><small>Sensors stale</small><div className="v">{data.stale}</div><div className="kps">no data / late</div></Link>
      </div>
      <div className="lst">
        {data.alarms.top && <Li to={R('04', '?id=' + data.alarms.top.id)} title={<><Pri p={data.alarms.top.priority} /> {data.alarms.top.rule}</>} sub={`${data.alarms.top.value} · ${fmtTime(data.alarms.top.raised_at)}`} />}
        {data.complaints.top && <Li to={R('11', '?id=' + data.complaints.top.id)} title={`${data.complaints.top.id} ${data.complaints.top.category}`} sub={data.complaints.top.left_h < 0 ? `Over SLA by ${Math.abs(data.complaints.top.left_h).toFixed(1)} h` : `${data.complaints.top.left_h.toFixed(1)} h left (SLA)`} />}
        {data.reading_due && <Li to={R('12', '?meter=' + data.reading_due.id)} title={`Reading due · ${data.reading_due.serial}`} sub={`${data.reading_due.connection || 'Unmapped'} · meter not reporting`} />}
        {data.expansion && <Li to={R('18')} title={<>Work orders <span className="exptag">EXP</span></>} sub="Assigned to you" />}
      </div>
      <Link className="btn btn-primary" to={R('09')}>Report a fault</Link>
      <div className="op-row"><Link className="btn btn-secondary" to={R('12')}>Meter reading</Link><Link className="btn btn-secondary" to={R('13')}>Record payment</Link></div>
      <OpCards />
    </>}
  </Phone>
}
/** "My cards" on the operator home: the same editable dashboard in one column (Proposed). */
function OpCards() {
  const { data } = useApi<any>('/admin/wms/dashboard/ulb')
  if (!data) return null
  return <div className="op-cards"><DashEditor dash="op-home" defs={ULB_CARDS} defaults={opDefaults} data={data} title="My cards" narrow /></div>
}

// ------------------------------------------------------------------ 03/04 alarms
function Alarms({ n }: { n: string }) {
  const { data, error, loading } = useApi<any>('/admin/wms/alarms'); const [f, setF] = useState('active')
  const rows = (data?.data || []).filter((a: any) => f === 'all' || (f === 'active' ? ['open', 'acknowledged'].includes(a.state) : a.priority === 'P1' && a.state !== 'closed'))
  return <Phone n={n} title="Alarms">
    <Pills v={f} set={setF} opts={[['active', 'Active'], ['p1', 'P1'], ['all', 'All']]} />
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <div className="lst">
      {rows.length === 0 && <div className="li">No alarms in your scope.</div>}
      {rows.map((a: any) => <Li key={a.id} to={R('04', '?id=' + a.id)} title={<><Pri p={a.priority} /> {a.site} · {a.rule}</>} sub={<>{a.value} · {fmtTime(a.raised_at)} · <St v={a.state} /></>} />)}
    </div>}
    {data && !data.can_act && <p className="txt s">View only: acknowledging is done by the control room (AR-06).</p>}
  </Phone>
}
function AlarmDetail({ n }: { n: string }) {
  const [sp] = useSearchParams(); const id = sp.get('id') || 'ALM-JHS-2301'
  const { data: a, error, loading, reload } = useApi<any>('/admin/wms/alarms/' + id, [id]); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false)
  const to = useMemo(() => now(), [a?.tag]); const tr = useApi<any>(a?.tag ? `/admin/wms/tags/trend?tag=${encodeURIComponent(a.tag)}&from=${to - 6 * 3600e3}&to=${to}` : null, [a?.tag])
  const act = async (action: string) => {
    setBusy(true)
    try { const r = await send(`/admin/wms/alarms/${id}/${action}`, { note }, 'alarm', `${action === 'acknowledge' ? 'Acknowledge' : 'Close'} ${id}`); toast.success(r.queued ? 'Saved on phone · will send when online' : action === 'acknowledge' ? 'Alarm acknowledged' : 'Alarm closed'); setNote(''); reload() } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n={n} title={id} back={R('03')}>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <>
      <div className="card op-card"><div><Pri p={a.priority} /> <St v={a.state} /></div><b>{a.site} · {a.rule}</b><div>{a.value}</div><small className="txt s">Raised {fmtDateTime(a.raised_at)}{a.condition_active ? ' · condition still present' : ' · back inside limit'}</small></div>
      {tr.data?.points?.length > 1 && <LineChart title={`${a.tag} · last 6 h`} height={140} xTicks={3} labels={tr.data.points.map((p: any) => fmtTime(p[0]))} series={[{ name: a.tag, values: tr.data.points.map((p: any) => p[1]) }]} />}
      <div className="lst">{(a.events || []).map((e: any, i: number) => <div key={i} className="li"><div><b>{e.what}</b><small>{fmtDateTime(e.at)}{e.who ? ' · ' + e.who : ''}</small></div></div>)}</div>
      {a.can_act ? (a.state === 'closed' ? null : <div className="op-form">
        <label>Comment<textarea className="inp" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={a.state === 'open' ? 'e.g. FE sent to site' : 'What was done (required to close)'} /></label>
        {a.state === 'open' && <button className="btn btn-primary" disabled={busy} onClick={() => act('acknowledge')}>Acknowledge</button>}
        {a.state !== 'open' && <button className="btn btn-primary" disabled={busy} onClick={() => act('close')}>Close alarm</button>}
      </div>) : <div className="ban info">Field Engineers view alarms; the control room acknowledges them (AR-06). Report what you find on site.</div>}
      <Link className="btn btn-secondary" to={R('09', '?asset=' + encodeURIComponent(a.site) + '&ref=' + a.id)}>Report a fault here</Link>
    </>}
  </Phone>
}

// ------------------------------------------------------------------ 05-08 sites, live, trend, sensors
function Sites({ n }: { n: string }) {
  const { data, error, loading } = useApi<any>('/admin/wms/app/sites'); const [q, setQ] = useState('')
  const rows = (data?.data || []).filter((s: any) => (s.name + s.kind).toLowerCase().includes(q.toLowerCase()))
  return <Phone n={n} title="Sites" back={R('17')}>
    <input className="inp" type="search" aria-label="Search sites" placeholder="Search sites" value={q} onChange={e => setQ(e.target.value)} />
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <div className="lst">{rows.map((s: any) => <Li key={s.id} to={R('06', '?site=' + s.id)} title={s.name} sub={s.summary} right={<St v={s.state} label={{ ok: 'Normal', alarm: 'Alarm', offline: 'Offline', low: 'Low level', stale: 'Stale' }[s.state as string]} />} />)}
      {rows.length === 0 && <div className="li">No sites match.</div>}</div>}
  </Phone>
}
function SiteLive({ n }: { n: string }) {
  const [sp] = useSearchParams(); const id = sp.get('site') || 'TW3'
  const { data: s, error, loading, reload } = useApi<any>('/admin/wms/app/sites/' + id, [id])
  useEffect(() => { const t = setInterval(reload, 15e3); return () => clearInterval(t) }, [reload])
  return <Phone n={n} title={s?.name || id} back={R('05')}>
    {loading && !s ? <Loading /> : error ? <ErrorBanner e={error} /> : <>
      <div className="op-row"><St v={s.state} label={{ ok: 'Normal', alarm: 'Alarm', offline: 'PLC offline', low: 'Low level', stale: 'Stale data' }[s.state as string]} /><span className="txt s">{s.kind}</span></div>
      <div className="lst">{s.live.map((t: any) => <Li key={t.id} to={R('07', '?tag=' + encodeURIComponent(t.id))} title={<>{t.label} <span className="txt s">{t.id}</span></>}
        sub={t.state === 'alarm' ? 'No data · PLC offline' : `Updated ${ago(t.age_s * 1000)}${t.state === 'stale' ? ' · stale' : ''}`}
        right={<span className={'op-val' + (t.state !== 'ok' ? ' stale' : '')}>{t.state === 'alarm' ? '—' : /RUN$/.test(t.id) ? (t.value ? 'Running' : 'Stopped') : `${fmtNum(t.value, t.dec)} ${t.unit}`}</span>} />)}</div>
      <div className="ban info">View only. The WMS does not start or stop pumps or open valves (SEC-01).</div>
      {s.diagram && <Link className="btn btn-secondary" to={'/scada/sites/' + s.id}>Open P&ID (console)</Link>}
      <Link className="btn btn-secondary" to={R('09', '?asset=' + encodeURIComponent(s.name))}>Report a fault here</Link>
    </>}
  </Phone>
}
function Trend({ n }: { n: string }) {
  const [sp] = useSearchParams(); const tag = sp.get('tag') || 'PIT 301'; const [rng, setRng] = useState('24h')
  const span = { '24h': 24, '7d': 168, '30d': 720 }[rng]! * 3600e3; const to = useMemo(() => now(), [rng, tag])
  const { data, error, loading } = useApi<any>(`/admin/wms/tags/trend?tag=${encodeURIComponent(tag)}&from=${to - span}&to=${to}`, [tag, rng])
  const pts: [number, number][] = data?.points || []; const vals = pts.map(p => p[1])
  return <Phone n={n} title={`Trend · ${tag}`} back={R('06')}>
    <Pills v={rng} set={setRng} opts={[['24h', '24 h'], ['7d', '7 days'], ['30d', '30 days']]} />
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : pts.length === 0 ? <div className="ban warn">No data for this tag in the demo telemetry.</div> : <>
      <LineChart title={tag} height={200} xTicks={3} labels={pts.map(p => rng === '24h' ? fmtTime(p[0]) : fmtDate(p[0]).slice(0, 5))} series={[{ name: tag, values: vals }]} dec={1} />
      <div className="grid op-k3"><div className="card kpi"><small>Min</small><div className="v">{fmtNum(Math.min(...vals), 1)}</div></div><div className="card kpi"><small>Avg</small><div className="v">{fmtNum(vals.reduce((a, b) => a + b, 0) / vals.length, 1)}</div></div><div className="card kpi"><small>Max</small><div className="v">{fmtNum(Math.max(...vals), 1)}</div></div></div>
      <p className="txt s">{pts.length} points · {fmtDateTime(pts[0][0])} to {fmtTime(pts[pts.length - 1][0])} IST. Gaps are left empty, never drawn as zero.</p>
    </>}
  </Phone>
}
function Sensors({ n }: { n: string }) {
  const { data, error, loading } = useApi<any>('/admin/wms/app/sensors')
  return <Phone n={n} title="Sensor status" back={R('17')}>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <>
      <p className="txt s">{data.problems.length} need attention · {data.all} tags in the demo telemetry.</p>
      <div className="lst">{data.problems.map((p: any, i: number) => <Li key={i} to={p.state === 'No data' || p.state === 'Stale' ? R('07', '?tag=' + encodeURIComponent(p.id)) : undefined} title={`${p.id} · ${p.site}`} sub={p.problem} right={<St v={p.state === 'No data' || p.state === 'Overdue' ? 'alarm' : 'stale'} label={p.state} />} />)}</div>
    </>}
  </Phone>
}

// ------------------------------------------------------------------ 09 fault report
const FAULT_TYPES = ['Leak', 'Burst', 'Pump noise or vibration', 'Meter fault', 'Valve stuck', 'Power failure', 'Other']
function FaultReport({ n }: { n: string }) {
  const [sp] = useSearchParams(); const nav = useNavigate(); const sites = useApi<any>('/admin/wms/app/sites')
  const [asset, setAsset] = useState(sp.get('asset') || ''); const [type, setType] = useState(''); const [note, setNote] = useState(sp.get('ref') ? `Seen at alarm ${sp.get('ref')}. ` : ''); const [photos, setPhotos] = useState(0); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const opts = [...new Set([...(asset ? [asset] : []), ...(sites.data?.data || []).map((s: any) => s.name), 'Pipe P-03-118', 'Meter 70B3D5E75E01A410', 'Valve V-03-0121'])]
  const submit = async () => {
    setErr(''); if (!asset || !type) return setErr('Choose the asset and fault type.'); if (note.trim().length < 5) return setErr('Describe the fault (5 characters or more).'); if (!photos) return setErr('Add at least one photo.')
    setBusy(true)
    try { const r = await send('/admin/wms/faults', { asset, type, note, photos, gps: GPS }, 'fault', `Fault · ${asset} · ${type}`); toast.success(r.queued ? 'Saved on phone · sends when online' : `Fault ${r.data.fault.id} sent to the control room`); nav(r.queued ? R('14') : R('02')) } catch (e) { setErr(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n={n} title="Report a fault" back={R('02')}>
    <div className="op-form">
      <label>Asset or site<select className="inp" value={asset} onChange={e => setAsset(e.target.value)}><option value="">Choose…</option>{opts.map(o => <option key={o}>{o}</option>)}</select></label>
      <label>Fault type<select className="inp" value={type} onChange={e => setType(e.target.value)}><option value="">Choose…</option>{FAULT_TYPES.map(o => <option key={o}>{o}</option>)}</select></label>
      <label>What did you see?<textarea className="inp" rows={3} value={note} onChange={e => setNote(e.target.value)} /></label>
      <PhotoPicker label="Photos (at least 1)" count={photos} set={setPhotos} />
      <div className="txt s">Location: {GPS} (phone GPS) · {fmtDateTime(now())}</div>
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" disabled={busy} onClick={submit}>{isOffline() ? 'Save on phone' : 'Send report'}</button>
    </div>
  </Phone>
}

// ------------------------------------------------------------------ 10/11 complaints
function MyComplaints({ n }: { n: string }) {
  const { user } = useSession(); const { data, error, loading } = useApi<any>('/admin/wms/complaints'); const [f, setF] = useState(user?.role === 'FE' ? 'mine' : 'open')
  const rows = (data?.data || []).filter((c: any) => !['closed'].includes(c.status) && (f === 'mine' ? c.assignee_id === user?.id && c.status !== 'resolved' : f === 'open' ? c.status !== 'resolved' : true)).sort((a: any, b: any) => a.sla.left_h - b.sla.left_h)
  return <Phone n={n} title="Tasks · complaints">
    <Pills v={f} set={setF} opts={[['mine', 'Assigned to me'], ['open', 'All open'], ['all', 'Incl. resolved']]} />
    <div className="op-row"><Link className="btn btn-secondary" to={R('12')}>Meter reading</Link><Link className="btn btn-secondary" to={R('13')}>Payment</Link><Link className="btn btn-secondary" to={R('18')}>Work orders <span className="exptag">EXP</span></Link></div>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <div className="lst">
      {rows.length === 0 && <div className="li">Nothing assigned to you right now.</div>}
      {rows.slice(0, 40).map((c: any) => <Li key={c.id} to={R('11', '?id=' + c.id)} title={`${c.id} · ${c.category}`} sub={<>{c.dma_code}{c.sub_dma_code ? ' · ' + c.sub_dma_code : ''} · {c.sla.over ? <b>Over SLA</b> : `${c.sla.left_h.toFixed(1)} h left`}</>} right={<St v={c.status} />} />)}
    </div>}
  </Phone>
}
function ComplaintUpdate({ n }: { n: string }) {
  const [sp] = useSearchParams(); const id = sp.get('id') || 'CMP-JHS-0821'
  const { data, error, loading, reload } = useApi<any>('/admin/wms/complaints/' + id, [id]); const c = data?.complaint || data
  const [note, setNote] = useState(''); const [photos, setPhotos] = useState(0); const [busy, setBusy] = useState(false)
  const act = async (path: string, body: any, label: string) => {
    setBusy(true)
    try { const r = await send(`/admin/wms/complaints/${id}/${path}`, { ...body, photos }, 'complaint', label); toast.success(r.queued ? 'Saved on phone · sends when online' : 'Complaint updated'); setNote(''); setPhotos(0); reload() } catch (e) { toast.error(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n={n} title={id} back={R('10')}>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <>
      <div className="card op-card"><div><St v={c.status} /> {c.sla?.over ? <span className="bdg b-red">Over SLA</span> : <span className="txt s">{c.sla?.left_h?.toFixed(1)} h left</span>}</div><b>{c.category}</b><div>{c.description || c.title}</div><small className="txt s">{c.consumer?.name} · {c.consumer?.address || c.dma_code} · raised {fmtDateTime(c.raised_at)}</small></div>
      <div className="lst">{(c.events || []).slice(-4).map((e: any, i: number) => <div key={i} className="li"><div><b>{e.what}</b><small>{fmtDateTime(e.at)}{e.who ? ' · ' + e.who : ''}</small></div></div>)}</div>
      {c.can_edit ? <div className="op-form">
        <label>Update note<textarea className="inp" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="What was done (the consumer sees the resolution note)" /></label>
        <PhotoPicker label="Photo (optional)" count={photos} set={setPhotos} max={2} />
        {['new', 'assigned'].includes(c.status) && <button className="btn btn-primary" disabled={busy} onClick={() => act('status', { status: 'in_progress', note }, `${id} → In progress`)}>On site · start work</button>}
        {c.status === 'in_progress' && <button className="btn btn-primary" disabled={busy || note.trim().length < 5} onClick={() => act('status', { status: 'resolved', note }, `${id} → Resolved`)}>Mark resolved</button>}
        <button className="btn btn-secondary" disabled={busy || note.trim().length < 2} onClick={() => act('note', { note }, `${id} · note`)}>Add note only</button>
        {c.status === 'in_progress' && note.trim().length < 5 && <small className="txt s">Write what was done (5+ characters) to resolve.</small>}
      </div> : <div className="ban info">View only: {c.status === 'closed' ? 'this complaint is closed.' : 'you can update only complaints assigned to you.'}</div>}
    </>}
  </Phone>
}

// ------------------------------------------------------------------ 12 manual reading
function ManualReading({ n }: { n: string }) {
  const [sp] = useSearchParams(); const [q, setQ] = useState(''); const [sel, setSel] = useState<any>(null)
  const list = useApi<any>(`/admin/wms/meters?${q ? 'q=' + encodeURIComponent(q) : 'status=not_reporting'}&limit=8`, [q])
  useEffect(() => { const m = sp.get('meter'); if (m && list.data && !sel) { const f = list.data.data.find((x: any) => x.id === m || x.dev_eui === m); if (f) setSel(f) } }, [list.data])
  const [value, setValue] = useState(''); const [reason, setReason] = useState('Meter not reporting'); const [photos, setPhotos] = useState(0); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const submit = async () => {
    setErr(''); const v = Number(value); if (!(v >= sel.register_m3)) return setErr(`Must be ≥ last accepted reading (${sel.register_m3.toFixed(3)} m³).`); if (!photos) return setErr('A register photo is required.')
    setBusy(true)
    try { const r = await send(`/admin/wms/meters/${sel.dev_eui}/manual-readings`, { value: v, read_at: new Date(now() - 60e3).toISOString(), reason, photo: 'IMG-register.jpg', gps: GPS }, 'reading', `Reading ${sel.serial} · ${v.toFixed(3)} m³`); toast.success(r.queued ? 'Saved on phone · sends when online' : 'Reading sent for approval', { description: 'A ULB admin or the control room approves manual readings.' }); setSel(null); setValue(''); setPhotos(0) } catch (e) { setErr(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n={n} title="Manual meter reading" back={R('10')}>
    {!sel ? <>
      <input className="inp" type="search" aria-label="Search meter" placeholder="Meter serial, DevEUI or connection" value={q} onChange={e => setQ(e.target.value)} />
      <p className="txt s">{q ? 'Search results' : 'Meters not reporting in your area'}</p>
      {list.loading ? <Loading /> : list.error ? <ErrorBanner e={list.error} /> : <div className="lst">{list.data.data.map((m: any) => <button key={m.id} className="li op-li" onClick={() => setSel(m)}><div style={{ flex: 1, textAlign: 'left' }}><b>{m.serial}</b><small>{m.connection || 'Unmapped'} · last {m.last_read ? fmtDate(m.last_read) : '—'}</small></div><span aria-hidden="true">›</span></button>)}{list.data.data.length === 0 && <div className="li">No meters match.</div>}</div>}
    </> : <div className="op-form">
      <div className="card op-card"><b>{sel.serial}</b><small className="txt s">{sel.dev_eui} · {sel.connection || 'Unmapped'}</small><div>Last accepted: {fmtNum(sel.register_m3, 3)} m³</div></div>
      <label>Register reading (m³)<input className="inp" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder={sel.register_m3.toFixed(3)} /></label>
      <label>Reason<select className="inp" value={reason} onChange={e => setReason(e.target.value)}>{['Meter not reporting', 'Display check', 'Consumer dispute', 'Meter replaced'].map(x => <option key={x}>{x}</option>)}</select></label>
      <PhotoPicker label="Register photo (required)" count={photos} set={setPhotos} max={1} />
      <div className="txt s">GPS {GPS} · time {fmtTime(now())} IST</div>
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" disabled={busy || !value} onClick={submit}>Submit reading</button>
      <button className="btn btn-secondary" onClick={() => setSel(null)}>Choose another meter</button>
    </div>}
  </Phone>
}

// ------------------------------------------------------------------ 13 payment
function Payment({ n }: { n: string }) {
  const [q, setQ] = useState(''); const [sel, setSel] = useState<any>(null)
  const list = useApi<any>(`/admin/wms/bills?state=unpaid&limit=8${q ? '&q=' + encodeURIComponent(q) : ''}`, [q])
  const [amount, setAmount] = useState(''); const [mode, setMode] = useState('Cash'); const [ref, setRef] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const submit = async () => {
    setErr(''); setBusy(true)
    try { const r = await send(`/admin/wms/bills/${sel.id}/payments`, { amount: Number(amount), date: new Date(now()).toISOString().slice(0, 10), mode, ref }, 'payment', `Payment ${sel.id} · ${fmtINR(Number(amount))}`); toast.success(r.queued ? 'Saved on phone · sends when online' : r.data.message); setSel(null); setAmount(''); setRef(''); list.reload() } catch (e) { setErr(errMsg(e)) }
    setBusy(false)
  }
  return <Phone n={n} title="Record a payment" back={R('10')}>
    <div className="ban info">Cash or cheque collected in the field. Online payment is not in Phase 1.</div>
    {!sel ? <>
      <input className="inp" type="search" aria-label="Search bill" placeholder="Connection no. or bill no." value={q} onChange={e => setQ(e.target.value)} />
      {list.loading ? <Loading /> : list.error ? <ErrorBanner e={list.error} /> : <div className="lst">{list.data.data.map((b: any) => <button key={b.id} className="li op-li" onClick={() => { setSel(b); setAmount(String(b.balance)) }}><div style={{ flex: 1, textAlign: 'left' }}><b>{b.connection} · {b.name}</b><small>{b.id} · due {fmtINR(b.balance, 2)}</small></div><span aria-hidden="true">›</span></button>)}{list.data.data.length === 0 && <div className="li">No unpaid bills match.</div>}</div>}
    </> : <div className="op-form">
      <div className="card op-card"><b>{sel.connection} · {sel.name}</b><small className="txt s">{sel.id}</small><div>Balance {fmtINR(sel.balance, 2)}</div></div>
      <label>Amount (₹)<input className="inp" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <label>Mode<select className="inp" value={mode} onChange={e => setMode(e.target.value)}>{['Cash', 'Cheque', 'Demand draft'].map(x => <option key={x}>{x}</option>)}</select></label>
      <label>Receipt no.<input className="inp" value={ref} onChange={e => setRef(e.target.value)} placeholder="e.g. RCT-JHS-55120" /></label>
      {err && <div className="ban err" role="alert">{err}</div>}
      <button className="btn btn-primary" disabled={busy} onClick={submit}>Save payment</button>
      <button className="btn btn-secondary" onClick={() => setSel(null)}>Choose another bill</button>
    </div>}
  </Phone>
}

// ------------------------------------------------------------------ 14 queue
function Queue({ n }: { n: string }) {
  const q = useQueue(); const off = useOffline(); const [busy, setBusy] = useState(false); const last = Number(safeStorage.get(QK + ':last') || 0)
  const sync = async () => {
    if (off) return toast.error('No network', { description: 'Turn the network back on to sync.' })
    setBusy(true); const r = await syncQueue(); setBusy(false)
    r.failed ? toast.error(`${r.sent} sent · ${r.failed} failed`, { description: 'Fix and retry, or discard the failed item.' }) : toast.success(r.sent ? `${r.sent} item${r.sent > 1 ? 's' : ''} sent` : 'Nothing to send')
  }
  return <Phone n={n} title="Offline queue" back={R('17')}>
    <div className="card op-card"><div><St v={off ? 'alarm' : 'ok'} label={off ? 'Offline' : 'Online'} /></div><span>{q.length} item{q.length === 1 ? '' : 's'} waiting on this phone</span><small className="txt s">Last sync {last ? fmtDateTime(last) : 'not yet'} · items keep their capture time and a device ID so a resend never doubles a record.</small></div>
    <button className="btn btn-secondary" role="switch" aria-checked={off} onClick={() => setOffline(!off)}>{off ? '● Simulated: no network (tap to reconnect)' : '○ Simulate no network'}</button>
    <button className="btn btn-primary" disabled={busy || !q.length} onClick={sync}>{busy ? 'Syncing…' : 'Sync now'}</button>
    <div className="lst">{q.length === 0 && <div className="li">Everything is sent.</div>}
      {q.map(it => <div key={it.device_id} className="li op-li"><div style={{ flex: 1 }}><b>{it.label}</b><small>Captured {fmtDateTime(it.captured)} · {it.device_id}</small>{it.error && <small className="op-err">Failed: {it.error}</small>}</div>
        <button className="btn btn-transparent" aria-label={`Discard ${it.label}`} onClick={() => opQueue.save(opQueue.all().filter(x => x.device_id !== it.device_id))}>Discard</button></div>)}</div>
  </Phone>
}

// ------------------------------------------------------------------ 15 lite map
const MAP_PTS: Record<string, [number, number]> = { TW3: [90, 120], DMA3: [170, 170], OHT7: [250, 80], CWR: [110, 200], TW7: [280, 250] }
function LiteMap({ n }: { n: string }) {
  const sites = useApi<any>('/admin/wms/app/sites'); const cmp = useApi<any>('/admin/wms/complaints'); const { user } = useSession(); const [sel, setSel] = useState<any>(null)
  const mine = (cmp.data?.data || []).filter((c: any) => !['resolved', 'closed'].includes(c.status) && (user?.role !== 'FE' || c.assignee_id === user.id)).slice(0, 8)
  const cPt = (i: number): [number, number] => [140 + (i * 37) % 120, 130 + (i * 53) % 100]
  return <Phone n={n} title="Map · my area">
    <svg className="op-map" viewBox="0 0 340 300" role="img" aria-label="Schematic map of sites and open complaints in your area">
      <rect x="0" y="0" width="340" height="300" fill="var(--bg-subtle)" />
      <path d="M40 60 L200 30 L300 70 L320 200 L230 280 L60 260 Z" fill="var(--tag-blue-bg)" stroke="var(--tag-blue-border)" strokeDasharray="4 3" />
      <text x="56" y="80" fontSize="11" fill="var(--fg-subtle)">DMA-03 boundary</text>
      <path d="M90 120 L170 170 L110 200 M170 170 L250 80 M170 170 L280 250" stroke="var(--fg-muted)" strokeWidth="2" fill="none" />
      {(sites.data?.data || []).map((s: any) => { const p = MAP_PTS[s.id]; if (!p) return null; return <g key={s.id} className="op-pt" tabIndex={0} role="button" aria-label={`${s.name}, ${s.state}`} onClick={() => setSel({ kind: 'site', ...s })} onKeyDown={e => e.key === 'Enter' && setSel({ kind: 'site', ...s })}>
        <rect x={p[0] - 8} y={p[1] - 8} width="16" height="16" rx="3" fill={s.state === 'ok' ? 'var(--tag-green-icon, #16a34a)' : 'var(--tag-red-icon, #dc2626)'} stroke="var(--bg-base)" strokeWidth="2" /><text x={p[0] + 11} y={p[1] + 4} fontSize="10" fill="var(--fg-base)">{s.id}{s.state !== 'ok' ? ' !' : ''}</text></g> })}
      {mine.map((c: any, i: number) => { const p = cPt(i); return <g key={c.id} className="op-pt" tabIndex={0} role="button" aria-label={`Complaint ${c.id}`} onClick={() => setSel({ kind: 'cmp', ...c })} onKeyDown={e => e.key === 'Enter' && setSel({ kind: 'cmp', ...c })}><circle cx={p[0]} cy={p[1]} r="7" fill="var(--tag-orange-icon, #ea580c)" stroke="var(--bg-base)" strokeWidth="2" /><text x={p[0]} y={p[1] + 3} fontSize="8" textAnchor="middle" fill="#fff">C</text></g> })}
      <circle cx="170" cy="150" r="5" fill="var(--fg-interactive)" /><circle cx="170" cy="150" r="12" fill="none" stroke="var(--fg-interactive)" opacity=".4" />
    </svg>
    <div className="op-row txt s"><span>■ Site (red = needs attention)</span><span>● C = open complaint</span><span>◉ You</span></div>
    {sel && <div className="card op-card">{sel.kind === 'site' ? <><b>{sel.name}</b><span>{sel.summary}</span><Link className="btn btn-primary" to={R('06', '?site=' + sel.id)}>Open live view</Link></> : <><b>{sel.id} · {sel.category}</b><span>{sel.dma_code} · open the complaint for the location pin</span><Link className="btn btn-primary" to={R('11', '?id=' + sel.id)}>Open complaint</Link></>}</div>}
    <p className="txt s">Lite map: schematic, no map tiles, works offline. Full GIS is in the console.</p>
  </Phone>
}

// ------------------------------------------------------------------ 16 notifications, 17 profile
function Notifications({ n }: { n: string }) {
  const { data, error, loading, reload } = useApi<any>('/admin/wms/notifications'); const nav = useNavigate()
  const open = async (x: any) => { try { await api(`/admin/wms/notifications/${x.id}/read`, { method: 'POST' }) } catch { /* ignore */ } reload(); if (x.kind === 'alarm') nav(R('03')); else if (x.kind === 'complaint') nav(R('10')) }
  return <Phone n={n} title="Notifications" back={R('02')}>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <>
      <p className="txt s">{data.unread} unread{getDB().flags.sms_enabled ? '' : ' · SMS is off, so alerts come as push and in-app only'}</p>
      <div className="lst">{data.data.length === 0 && <div className="li">No notifications.</div>}{data.data.slice(0, 30).map((x: any) => <button key={x.id} className="li op-li" onClick={() => open(x)}><div style={{ flex: 1, textAlign: 'left' }}><b>{x.read ? '' : '● '}{x.title}</b><small>{x.body} · {fmtDateTime(x.at)}</small></div></button>)}</div>
    </>}
  </Phone>
}
function Profile({ n }: { n: string }) {
  const { user, signOut } = useSession(); const nav = useNavigate(); const off = useOffline()
  return <Phone n={n} title="More">
    <div className="card op-card"><b>{user!.name}</b><span>{user!.designation || user!.role} · {user!.role}</span><small className="txt s">{user!.scope_label} · {user!.mobile.replace(/^(\d{2})\d{6}/, '$1••••••')}</small></div>
    <div className="lst">
      <Li to={R('05')} title="Sites" sub="Live values, read-only" /><Li to={R('08')} title="Sensor status" sub="Stale, no data, calibration due" />
      <Li to={R('14')} title="Offline queue" sub={off ? 'Offline now' : 'Online'} /><Li to={R('16')} title="Notifications" />
      <Li to={R('18')} title={<>Work orders <span className="exptag">EXP</span></>} />
    </div>
    <div className="lst"><div className="li"><div style={{ flex: 1 }}><b>Language</b><small>English (Hindi labels follow the console setting)</small></div></div><div className="li"><div style={{ flex: 1 }}><b>App version</b><small>1.0.0-demo · Demo build</small></div></div></div>
    <button className="btn btn-secondary" onClick={async () => { await signOut(); nav(R('01')) }}>Sign out</button>
  </Phone>
}

// ------------------------------------------------------------------ 18-20 work orders (Expansion)
function ExpOff({ n }: { n: string }) { return <Phone n={n} title="Work orders" back={R('10')}><div className="ban info"><span className="exptag">EXP</span> Work orders are a Phase 1 Expansion feature and are off for your ULB. Turn them on in Demo controls › Phase 1 Expansion.</div><Link className="btn btn-secondary" to="/__demo">Open demo controls</Link></Phone> }
function WorkOrders({ n }: { n: string }) {
  const { data, error, loading } = useApi<any>('/admin/wms/work-orders'); const { user } = useSession()
  if (data && !data.expansion) return <ExpOff n={n} />
  const rows = (data?.data || []).filter((w: any) => user?.role !== 'FE' || w.assignee === user.name)
  return <Phone n={n} title={<>Work orders <span className="exptag">EXP</span></>} back={R('10')}>
    {loading ? <Loading /> : error ? <ErrorBanner e={error} /> : <div className="lst">{rows.length === 0 && <div className="li">No work orders assigned to you.</div>}
      {rows.map((w: any) => <Li key={w.id} to={R('19', '?id=' + w.id)} title={`${w.id} · ${w.title}`} sub={`${w.asset} · due ${fmtDate(w.due)} · ${w.type}`} right={<St v={w.status} />} />)}</div>}
  </Phone>
}
function useWo() {
  const [sp] = useSearchParams(); const id = sp.get('id') || 'WO-JHS-0031'
  const r = useApi<any>('/admin/wms/work-orders/' + id, [id]); return { id, ...r }
}
function WorkOrderDetail({ n }: { n: string }) {
  const { id, data: w, error, loading } = useWo(); const nav = useNavigate(); const { user } = useSession()
  const start = async () => { try { const r = await send(`/admin/wms/work-orders/${id}/start`, {}, 'work_order', `Start ${id}`); toast.success(r.queued ? 'Saved on phone' : 'Work started'); nav(R('20', '?id=' + id)) } catch (e) { toast.error(errMsg(e)) } }
  return <Phone n={n} title={id} back={R('18')}>
    {loading ? <Loading /> : error ? (error.message?.includes('Expansion') ? <div className="ban info"><span className="exptag">EXP</span> {error.message}</div> : <ErrorBanner e={error} />) : <>
      <div className="card op-card"><div><St v={w.status} /> <span className="bdg b-grey">{w.type}</span></div><b>{w.title}</b><span>{w.asset}</span><small className="txt s">Due {fmtDate(w.due)}{w.source ? ` · from ${w.source}` : ''} · {w.assignee}</small></div>
      <div className="lst">{w.checklist.map((c: any) => <div key={c.item} className="li"><span aria-hidden="true">{c.done ? '☑' : '☐'}</span><div style={{ flex: 1 }}>{c.item}</div><small>{c.done ? 'Done' : 'To do'}</small></div>)}</div>
      {w.assignee === user?.name && !['done', 'verified'].includes(w.status) ? (w.status === 'assigned' ? <button className="btn btn-primary" onClick={start}>Start work on site</button> : <Link className="btn btn-primary" to={R('20', '?id=' + id)}>Continue work</Link>)
        : <div className="ban info">{['done', 'verified'].includes(w.status) ? `Marked ${w.status}.` : 'Only the assigned field engineer works on this order.'}</div>}
    </>}
  </Phone>
}
function WorkOrderExec({ n }: { n: string }) {
  const { id, data: w, error, loading, reload } = useWo(); const nav = useNavigate(); const [spares, setSpares] = useState(''); const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<Record<string, boolean>>({}); useEffect(() => { setLocal({}) }, [w])
  const isDone = (c: any) => local[c.item] ?? c.done
  const post = async (action: string, body: any, label: string, ok?: string) => {
    setBusy(true)
    try { const r = await send(`/admin/wms/work-orders/${id}/${action}`, body, 'work_order', label); if (r.queued) toast.success('Saved on phone · sends when online'); else if (ok) toast.success(ok); reload(); setBusy(false); return r } catch (e) { toast.error(errMsg(e)); setBusy(false); return null }
  }
  return <Phone n={n} title={<>Execute · {id}</>} back={R('19', '?id=' + id)}>
    {loading && !w ? <Loading /> : error ? <ErrorBanner e={error} /> : ['done', 'verified'].includes(w.status) ? <><div className="ban ok" role="status">Marked {w.status}. The control room verifies and closes it.</div><Link className="btn btn-secondary" to={R('18')}>Back to work orders</Link></> : <>
      <b>Checklist</b>
      <div className="lst">{w.checklist.map((c: any) => <label key={c.item} className="li op-li op-chk"><input type="checkbox" checked={isDone(c)} onChange={e => { const v = e.target.checked; setLocal(x => ({ ...x, [c.item]: v })); post('check', { item: c.item, done: v }, `${id} · ${c.item}`) }} /><span style={{ flex: 1 }}>{c.item}</span></label>)}</div>
      <b>Evidence</b>
      <div className="lst">
        <div className="li"><div style={{ flex: 1 }}><b>GPS at asset</b><small>{w.evidence?.gps || 'Not captured'}</small></div><button className="btn btn-secondary" disabled={busy} onClick={() => post('evidence', { gps: 'At site (6 m) · ' + GPS }, `${id} · GPS`, 'GPS captured')}>Capture</button></div>
        <div className="li"><div style={{ flex: 1 }}><b>Before photo</b><small>{w.evidence?.before ? 'Captured' : 'Required'}</small></div><button className="btn btn-secondary" disabled={busy} onClick={() => post('evidence', { before: true }, `${id} · before photo`, 'Before photo saved')}>{w.evidence?.before ? 'Retake' : 'Take'}</button></div>
        <div className="li"><div style={{ flex: 1 }}><b>After photo</b><small>{w.evidence?.after ? 'Captured' : 'Required'}</small></div><button className="btn btn-secondary" disabled={busy} onClick={() => post('evidence', { after: true }, `${id} · after photo`, 'After photo saved')}>{w.evidence?.after ? 'Retake' : 'Take'}</button></div>
      </div>
      <label className="op-form">Spares used<input className="inp" value={spares} onChange={e => setSpares(e.target.value)} onBlur={() => spares && post('evidence', { spares }, `${id} · spares`)} placeholder={w.evidence?.spares || 'e.g. Repair clamp 100 mm × 1'} /></label>
      <button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await post('complete', {}, `Complete ${id}`, 'Work order marked done'); if (r) nav(R('18')) }}>Mark done</button>
      <small className="txt s">Needs every checklist step, before and after photos and GPS within 50 m.</small>
    </>}
  </Phone>
}

const VIEWS: Record<string, (p: { n: string }) => JSX.Element> = {
  '02': Home, '03': Alarms, '04': AlarmDetail, '05': Sites, '06': SiteLive, '07': Trend, '08': Sensors, '09': FaultReport, '10': MyComplaints, '11': ComplaintUpdate,
  '12': ManualReading, '13': Payment, '14': Queue, '15': LiteMap, '16': Notifications, '17': Profile, '18': WorkOrders, '19': WorkOrderDetail, '20': WorkOrderExec,
}
