// WEB-M6-01 Alarm console · WEB-M6-02 Alarm detail · WEB-M6-03 Rule list · WEB-M6-04 Rule editor
// WEB-M6-05 Escalation matrix · WEB-M6-06 Calibration due · WEB-M6-07 Notification delivery log.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ, useScopeQ, ExpButton } from '../shr/kit'
import { LineChart } from '../shr/charts'
import { api } from '../../lib/api'
import { fmtDate, fmtDateTime, fmtTime } from '../../lib/format'
import { now } from '@mock/db'
import { whyNot } from '@mock/permissions'
import { useSession } from '../../auth/session'
import type { Screen } from '../../spec/registry'
import { EQUIPMENT, elecAlerts } from '../graphs/equipment'
import { useV12 } from '@mock/v12'

const STV: Record<string, [string, string]> = { open: ['open', 'Open'], acknowledged: ['acknowledged', 'Acknowledged'], cleared: ['cleared', 'Cleared'], closed: ['closed', 'Closed'] }
export const Pri = ({ p }: { p: string }) => <span className={'pri ' + p.toLowerCase()}>{p === 'P1' ? 'P1 · Critical' : p === 'P2' ? 'P2 · Warning' : p === 'P3' ? 'P3 · Advisory' : 'Low'}</span>
const t24 = (iso: string) => { const d = fmtDate(iso); return d === fmtDate(now()) ? fmtTime(iso) : d.slice(0, 5) + ' ' + fmtTime(iso) }

export function AlarmConsole({ screen }: { screen: Screen }) {
  const { user } = useSession()
  const nav = useNavigate(); const uq = useScopeQ(); const { data, error, reload } = useApi<any>(`/admin/wms/alarms?${uq}`, [uq])
  const [st, setSt] = useState('active'); const [pri, setPri] = useState(''); const [sel, setSel] = useState<Set<string>>(new Set())
  // W-28 (D-121): on a wide screen a row opens the selected-alarm panel beside the list (trend, rule, comment, actions).
  const [selId, setSelId] = useState<string | null>(null); const wide = useWide()
  useEffect(() => { const t = setInterval(reload, 15000); return () => clearInterval(t) }, [reload])
  if (!data) return <Page id={screen.id} title="Alarm console">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const rows = data.data.filter((a: any) => (st === 'all' || (st === 'active' ? ['open', 'acknowledged'].includes(a.state) : a.state === st)) && (!pri || a.priority === pri))
    .sort((a: any, b: any) => (a.state === 'open' ? 0 : 1) - (b.state === 'open' ? 0 : 1) || a.priority.localeCompare(b.priority) || Date.parse(b.raised_at) - Date.parse(a.raised_at))
  const toggle = (id: string) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n) }
  const ackSel = async () => { let ok = 0; const errs: string[] = []; for (const id of sel) { try { await api(`/admin/wms/alarms/${id}/acknowledge`, { body: {} }); ok++ } catch (e: any) { errs.push(`${id}: ${e.message}`) } }
    if (ok) toast.success(`${ok} alarm${ok > 1 ? 's' : ''} acknowledged`); if (errs.length) toast.error('Some alarms were not acknowledged', { description: errs.join(' · ') }); setSel(new Set()); reload() }
  const openN = data.data.filter((a: any) => a.state === 'open').length
  return <Page id={screen.id} title="Alarm console" sub={`${openN} open · updated ${fmtTime(data.updated_at)} IST · refreshes every 15 s`}
    actions={<><Button size="small" variant="secondary" onClick={() => nav('/alarms/web-m6-03')}>Rules</Button></>}
    banner={data.can_act ? undefined : <div className="ban info" style={{ margin: '12px 24px 0' }}>View only: Super Admin, Project Admin, ULB Admin and Control Room operators acknowledge and close alarms{` (AR-06)`}.</div>}>
    <div className="kpis">
      <Kpi label="P1 open" value={data.kpi.p1_open} sub="critical, not acknowledged" /><Kpi label="P2 open" value={data.kpi.p2_open} />
      <Kpi label="Acknowledged" value={data.kpi.acknowledged} sub="condition still present" /><Kpi label="Mean time to acknowledge" value={data.kpi.mtta_min === null ? '—' : <>{data.kpi.mtta_min} <u>min</u></>} sub={`today · ${data.kpi.today} raised`} />
    </div>
    <div className={'al-split' + (selId ? ' has-sel' : '')}><div className="al-list">
    <DataTable exportName="alarms" search="Search alarms" onRow={(a: any) => wide ? setSelId(a.id) : nav(`/alarms/web-m6-02?id=${a.id}`)} rows={rows} rowKey={(a: any) => a.id} rowClass={(a: any) => a.id === selId ? 'is-sel' : ''}
      pills={[['active', 'Open + Ack'], ['open', 'Open'], ['acknowledged', 'Acknowledged'], ['cleared', 'Cleared'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => ({ label: 'State: ' + l, active: st === k, onClick: () => setSt(k) }))}
      toolbarExtra={<><select className="inp" aria-label="Priority" value={pri} onChange={e => setPri(e.target.value)}><option value="">Priority: all</option><option>P1</option><option>P2</option><option>P3</option></select>
        {data.can_act ? <Button size="small" variant="secondary" disabled={!sel.size} onClick={ackSel}>Acknowledge selected{sel.size ? ` (${sel.size})` : ''}</Button> : <span title={whyNot(user, 'alarms', 'ack')} data-testid="ack-disabled"><Button size="small" variant="secondary" disabled aria-label={'Acknowledge selected – ' + whyNot(user, 'alarms', 'ack')}>Acknowledge selected</Button></span>}<ExpButton label="Raise work order" to="/work-orders" /></>}
      columns={[...(data.can_act ? [{ key: 'sel', label: '', width: 36, render: (a: any) => a.state === 'open' ? <input type="checkbox" aria-label={`Select ${a.id}`} checked={sel.has(a.id)} onClick={e => e.stopPropagation()} onChange={() => toggle(a.id)} /> : null }] : []),
        { key: 'id', label: 'Alarm', render: (a: any) => <span className="mono">{a.id}</span> }, { key: 'site', label: 'Site' }, { key: 'rule', label: 'Rule' }, { key: 'value', label: 'Value / limit' },
        { key: 'priority', label: 'Priority', text: (a: any) => a.priority, render: (a: any) => <Pri p={a.priority} /> },
        { key: 'state', label: 'State', text: (a: any) => a.state, render: (a: any) => <Status v={STV[a.state][0]} label={STV[a.state][1] + (a.state === 'open' && a.escalation_level > 1 ? ` · L${a.escalation_level}` : '')} /> },
        { key: 'raised_at', label: 'Raised', text: (a: any) => t24(a.raised_at), render: (a: any) => t24(a.raised_at) }]} />
    </div>{selId && wide && <SelectedAlarm id={selId} onClose={() => setSelId(null)} onChanged={reload} />}</div>
    <ElectricalAlerts />
  </Page>
}

function useWide() { const q = '(min-width: 1180px)'; const [w, setW] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches)
  useEffect(() => { const m = matchMedia(q); const f = () => setW(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []); return w }

/** PRD W-28 "Selected alarm" panel: rule, who was notified, the tag around the alarm, comment and the three actions. */
function SelectedAlarm({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const nav = useNavigate(); const { user } = useSession(); const { data, error, reload } = useApi<any>(`/admin/wms/alarms/${id}`, [id]); const [note, setNote] = useState(''); const [err, setErr] = useState('')
  const series = useMemo(() => { if (!data?.rule_detail || data.kind !== 'threshold') return null; const p = data.rule_detail.params; return history(data.tag, p.limit, p.cond, 25, 15, now()) }, [data])
  useEffect(() => { setNote(''); setErr('') }, [id])
  if (!data) return <aside className="card al-panel" aria-label="Selected alarm">{error ? <ErrorBanner e={error} /> : <Loading />}</aside>
  const a = data; const can = a.can_act && a.state !== 'closed'
  const act = async (action: string, msg: string) => { setErr(''); try { await api(`/admin/wms/alarms/${a.id}/${action}`, { body: { note } }); toast.success(msg); setNote(''); reload(); onChanged() } catch (e: any) { setErr(e.message) } }
  const notified = (a.events || []).filter((x: any) => /notif|sent|escalat/i.test(x.what)).slice(0, 3)
  return <aside className="card al-panel" aria-label="Selected alarm" data-testid="alarm-panel">
    <div className="al-ph"><h3 className="h" style={{ margin: 0 }}>Selected alarm</h3><button className="lnk" onClick={onClose} aria-label="Close the selected alarm">Close</button></div>
    <dl className="kv"><dt>Alarm</dt><dd><span className="mono">{a.id}</span> · {a.rule} · <Pri p={a.priority} /></dd><dt>Site</dt><dd>{a.site} · <span className="mono">{a.tag}</span></dd><dt>Value</dt><dd>{a.value}</dd>
      <dt>State</dt><dd><Status v={STV[a.state][0]} label={STV[a.state][1]} /> · raised {t24(a.raised_at)}</dd>
      {a.rule_detail && <><dt>Rule</dt><dd><button className="lnk" onClick={() => nav(`/alarms/web-m6-04?id=${a.rule_id}`)}>{a.rule_detail.name} · v{a.rule_detail.version}</button></dd></>}
      {notified.length > 0 && <><dt>Notified</dt><dd>{notified.map((x: any) => `${x.what} ${t24(x.at)}`).join(' · ')}</dd></>}</dl>
    {series ? <LineChart title={`${a.tag}, last 6 h (${a.rule_detail.params.unit})`} labels={series.map(x => fmtTime(x.t))} series={[{ name: a.tag, values: series.map(x => x.v) }]} refs={[{ y: a.rule_detail.params.limit, label: `Limit ${a.rule_detail.params.limit}`, tone: 'limit' }]} unit={a.rule_detail.params.unit} dec={1} height={140} xTicks={4} />
      : <div className="subtle" style={{ padding: 12 }}>{a.kind === 'stale' ? 'No data received for 3 expected intervals: nothing to chart.' : `${a.rule}: ${a.value}`}</div>}
    {can ? <>
      <label className="fld" style={{ marginTop: 8 }}><span>{a.ack_at ? 'Closing note (required to close)' : 'Comment'}</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} placeholder={a.ack_at ? 'What was done' : 'Optional when acknowledging'} /></label>
      {err && <div className="ban err" role="alert" style={{ margin: '6px 0' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{!a.ack_at && <Button size="small" onClick={() => act('acknowledge', 'Alarm acknowledged · escalation stopped')}>Acknowledge</Button>}
        <ExpButton label="Create work order" to={`/work-orders?from=${a.id}`} />
        {a.ack_at && <Button size="small" variant="secondary" disabled={a.condition_active} title={a.condition_active ? 'The condition is still present; the alarm closes once the value is back inside the limit plus deadband (SRS-M6-003)' : undefined} onClick={() => act('close', 'Alarm closed')}>Close alarm</Button>}</div></>
      : <div className="txt s" style={{ marginTop: 8 }}>{a.state === 'closed' ? 'This alarm is closed.' : whyNot(user, 'alarms', 'ack')}</div>}
    <div className="txt s" style={{ marginTop: 8 }}>Nothing here controls a pump or valve (SEC-01). <button className="lnk" onClick={() => nav(`/alarms/web-m6-02?id=${a.id}`)}>Open full details ›</button></div>
  </aside>
}

/** Synthetic tag history for charts and rule preview (deterministic by tag). */
function history(tag: string, limit: number, cond: string, points: number, stepMin: number, endMs: number) {
  let s = 0; for (const c of tag) s = (s * 31 + c.charCodeAt(0)) >>> 0
  const rnd = (i: number) => { let x = (s ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
  const base = cond === 'above' ? limit * 0.7 : limit * 1.55; const amp = Math.abs(base - limit)
  return Array.from({ length: points }, (_, i) => { const t = endMs - (points - 1 - i) * stepMin * 60e3; const hr = new Date(t + 5.5 * 3600e3).getUTCHours(); const daily = Math.sin((hr - 6) / 24 * 2 * Math.PI)
    const dip = rnd(Math.floor(i / 6)) > 0.93 ? 1.35 : 0; const v = cond === 'above' ? base + amp * (0.3 * daily + dip) + (rnd(i) - 0.5) * amp * 0.2 : base - amp * (0.35 * -daily + dip) + (rnd(i) - 0.5) * amp * 0.2
    return { t, v: +Math.max(0, v).toFixed(2), night: hr < 6 } })
}
/** The tag history is scaled from the rule's saved limit (not the edited one), so the count responds to edits. */
function preview(p: any, tag: string, scale: number) {
  const pts = history(tag, scale || Number(p.limit) || 1, p.cond, 7 * 96, 15, Math.floor(now() / 900e3) * 900e3); const lim = Number(p.limit); const db = Number(p.deadband) || 0; const need = Math.max(1, Math.ceil((Number(p.on_delay) || 0) / 900))
  let n = 0, night = 0, run = 0, on = false
  for (const x of pts) { const bad = p.cond === 'above' ? x.v > lim : x.v < lim; const clear = p.cond === 'above' ? x.v < lim - db : x.v > lim + db
    if (!on) { run = bad ? run + 1 : 0; if (run >= need) { on = true; n++; if (x.night) night++ } } else if (clear) { on = false; run = 0 } }
  return { pts, n, night }
}

export function AlarmDetail({ screen }: { screen: Screen }) {
  const { user } = useSession()
  const nav = useNavigate(); const [sp] = useSearchParams(); const id = sp.get('id') || 'ALM-JHS-2301'; const { data, error, reload } = useApi<any>(`/admin/wms/alarms/${id}`, [id])
  const [mode, setMode] = useState<'' | 'ack' | 'close' | 'fault'>(''); const [note, setNote] = useState(''); const [err, setErr] = useState('')
  const series = useMemo(() => { if (!data?.rule_detail || data.kind !== 'threshold') return null; const p = data.rule_detail.params; return history(data.tag, p.limit, p.cond, 25, 15, now()) }, [data])
  if (!data) return <Page id={screen.id} title="Alarm">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const a = data
  const act = async (action: string, msg: string) => { setErr(''); try { await api(`/admin/wms/alarms/${a.id}/${action}`, { body: { note } }); toast.success(msg); setMode(''); setNote(''); reload() } catch (e: any) { setErr(e.message) } }
  const can = a.can_act && a.state !== 'closed'
  return <Page id={screen.id} title={`${a.id} · ${a.site} · ${a.rule}`} sub={<><Pri p={a.priority} /> · <Status v={STV[a.state][0]} label={STV[a.state][1]} /> · raised {fmtDateTime(a.raised_at)}</>}
    actions={<>{can && !a.ack_at && <Button size="small" onClick={() => setMode('ack')}>Acknowledge</Button>}{!a.can_act && !a.ack_at && a.state !== 'closed' && <span title={whyNot(user, 'alarms', 'ack')} data-testid="ack-disabled"><Button size="small" variant="secondary" disabled aria-label={'Acknowledge – ' + whyNot(user, 'alarms', 'ack')}>Acknowledge</Button></span>}{can && <Button size="small" variant="secondary" onClick={() => setMode('close')}>Close</Button>}
      {a.state !== 'closed' && <Button size="small" variant="secondary" onClick={() => setMode('fault')}>Report fault</Button>}<ExpButton label="Raise work order" to={`/work-orders?from=${a.id}`} /><Button size="small" variant="secondary" onClick={() => nav(`/gis/web-m5-15?t=${Date.parse(a.raised_at) - 30 * 60e3}&alarm=${a.id}`)}>Replay this alarm</Button>{/JHS/.test(a.id) && <Button size="small" variant="secondary" onClick={() => nav(`/twin/network?t=${Math.max(Date.parse(a.raised_at), 0)}`)}>Show on twin</Button>}</>}
    banner={!a.can_act ? <div className="ban info" style={{ margin: '12px 24px 0' }}>View only for your role. Field Engineers see alarms but do not acknowledge or close them (AR-06).</div> : undefined}>
    {mode && <div className="card" style={{ padding: 16, marginBottom: 16 }}>
      {mode === 'close' && a.condition_active && <div className="ban warn" style={{ marginBottom: 8 }}>The condition is still present ({a.value}). An alarm cannot close until the value is back inside the limit plus deadband (SRS-M6-003).</div>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}><label className="fld" style={{ flex: 1, margin: 0 }}><span>{mode === 'close' ? 'Closing note (required)' : mode === 'fault' ? 'Fault description' : 'Note (optional)'}</span><input className="inp" value={note} onChange={e => setNote(e.target.value)} placeholder={mode === 'fault' ? 'What the field team should check' : ''} /></label>
        <Button size="small" onClick={() => mode === 'ack' ? act('acknowledge', 'Alarm acknowledged · escalation stopped') : mode === 'close' ? act('close', 'Alarm closed') : act('report-fault', 'Field fault reported')}>{mode === 'ack' ? 'Acknowledge' : mode === 'close' ? 'Close alarm' : 'Report fault'}</Button>
        <Button size="small" variant="transparent" onClick={() => { setMode(''); setErr('') }}>Cancel</Button></div>
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}</div>}
    <div className="g2">
      <div className="card" style={{ padding: 16 }}>{series ? <LineChart title={`${a.tag} ${a.rule_detail.params.unit === 'm' ? 'pressure' : ''}, last 6 h (${a.rule_detail.params.unit})`} labels={series.map(x => fmtTime(x.t))} series={[{ name: a.tag, values: series.map((x, i) => i === series.length - 1 && a.condition_active ? parseFloat(a.value) : x.v) }]} refs={[{ y: a.rule_detail.params.limit, label: `${a.rule_detail.params.cond === 'above' ? 'H' : 'L'} limit ${a.rule_detail.params.limit} ${a.rule_detail.params.unit}`, tone: 'limit' }]} unit={a.rule_detail.params.unit} dec={1} />
        : <div className="subtle" style={{ padding: 24, textAlign: 'center' }}>{a.kind === 'stale' ? 'No data received for 3 expected intervals: nothing to chart.' : `${a.rule}: ${a.value}`}</div>}
        <h3 className="h" style={{ marginTop: 16 }}>Timeline</h3><ol className="tl">{a.events.map((x: any, i: number) => <li key={i}><time>{t24(x.at)}</time><span>{x.what}{x.who ? ` · ${x.who}` : ''}</span></li>)}</ol></div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Rule</h3><dl className="kv">
        <dt>Rule</dt><dd>{a.rule_detail ? <button className="lnk" onClick={() => nav(`/alarms/web-m6-04?id=${a.rule_id}`)}>{a.rule_detail.name} · v{a.rule_detail.version}</button> : a.rule}</dd>
        <dt>Limits</dt><dd>{a.rule_detail ? a.rule_detail.limits : '—'}{a.rule_detail?.params.deadband !== undefined ? ` · deadband ${a.rule_detail.params.deadband} · on-delay ${a.rule_detail.params.on_delay} s` : ''}</dd>
        <dt>Escalation</dt><dd>{a.escalation_row ? a.escalation_row.levels.map((l: any) => l.after_min ? `${l.role} after ${l.after_min} min` : l.role).join(' → ') : '—'}{a.state === 'open' ? ` · now at level ${a.escalation_level}` : ''}</dd>
        <dt>Linked</dt><dd>{a.linked.length ? a.linked.map((l: string, i: number) => <span key={l}>{i ? ' · ' : ''}<button className="lnk" onClick={() => nav(l.startsWith('LE-') ? `/water-balance/loss-events/web-m5-06?id=${l}` : l.startsWith('ALM') ? `/alarms/web-m6-02?id=${l}` : l.startsWith('FLT') ? `/complaints/web-m7-09?id=${l}` : l.startsWith('WO-') ? `/work-orders/web-m7-11?id=${l}` : `/complaints/web-m7-04?id=${l}`)}>{l}</button></span>) : '—'}</dd>
        {a.grouped && <><dt>Grouped</dt><dd>{a.grouped} meter events today in one alarm (no alarm storm, SRS-M6-008)</dd></>}
        <dt>Condition</dt><dd>{a.condition_active ? 'Still present' : `Cleared ${a.cleared_at ? fmtTime(a.cleared_at) : ''}`}</dd></dl></div>
    </div>
  </Page>
}

const KINDS: [string, string][] = [['threshold', 'Threshold'], ['tank', 'Tank bands'], ['burst', 'Burst'], ['meter_event', 'Meter event'], ['days_to_empty', 'Days-to-empty'], ['valve_position', 'Valve position'], ['stale', 'Data loss']]
const RST: Record<string, [string, string]> = { active: ['active', 'Active'], pending: ['pending', 'Change pending'], stale: ['stale', 'Change stale'], disabled: ['draft', 'Disabled'] }
export function RuleList({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/alarm-rules?${uq}`, [uq]); const [kind, setKind] = useState(''); const [pri, setPri] = useState('')
  if (!data) return <Page id={screen.id} title="Alarm rules">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const rows = data.data.filter((r: any) => (!kind || r.kind === kind) && (!pri || r.priority === pri))
  return <Page id={screen.id} title="Alarm rules" sub={`${data.data.length} rules · changes go live after a second person approves them`} actions={data.can_edit && <Button size="small" onClick={() => nav('/alarms/web-m6-04?new=1')}>New rule</Button>}>
    <DataTable exportName="alarm-rules" search="Search rule" rows={rows} onRow={(r: any) => nav(`/alarms/web-m6-04?id=${r.id}`)}
      toolbarExtra={<><select className="inp" aria-label="Kind" value={kind} onChange={e => setKind(e.target.value)}><option value="">Kind: all</option>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><select className="inp" aria-label="Priority" value={pri} onChange={e => setPri(e.target.value)}><option value="">Priority: all</option><option>P1</option><option>P2</option><option>P3</option><option>Low</option></select></>}
      columns={[{ key: 'name', label: 'Rule' }, { key: 'target', label: 'Target' }, { key: 'kind_label', label: 'Kind' }, { key: 'limits', label: 'Limits' }, { key: 'priority', label: 'Priority', render: (r: any) => <Pri p={r.priority} /> }, { key: 'version', label: 'Version', render: (r: any) => 'v' + r.version },
        { key: 'state', label: 'State', text: (r: any) => RST[r.state][1], render: (r: any) => <Status v={RST[r.state][0]} label={RST[r.state][1]} /> }]} />
  </Page>
}

const DEF: Record<string, any> = { threshold: { cond: 'below', limit: 3, unit: 'm', deadband: 0.2, on_delay: 30, off_delay: 60 }, tank: { LL: 10, L: 20, H: 90, HH: 100, deadband: 1, on_delay: 30, off_delay: 60 }, burst: { flow_pct: 30, p_drop: 3, window_min: 10 }, meter_event: { event: 'Leakage' }, days_to_empty: { hours: 24 }, valve_position: { expected: 'Closed' }, stale: { intervals: 3 } }
export function RuleEditor({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const [sp] = useSearchParams(); const isNew = sp.get('new') === '1'; const id = sp.get('id') || 'AR-JHS-014'
  const { data, error } = useApi<any>(isNew ? null : `/admin/wms/alarm-rules/${id}`, [id, isNew]); const list = useApi<any>(isNew ? '/admin/wms/alarm-rules' : null)
  const [r, setR] = useState<any>(null); const [err, setErr] = useState('')
  useEffect(() => { if (isNew) setR({ name: '', target: '', tag: '', kind: 'threshold', priority: 'P2', schedule: 'Always', params: { ...DEF.threshold }, state: 'new' }); else if (data) setR(structuredClone(data)) }, [data, isNew])
  if (!r) return <Page id={screen.id} title="Alarm rule">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const edit = (isNew ? list.data?.can_edit : data?.can_edit) && (isNew || r.state === 'active')
  const p = r.params; const setP = (k: string, v: any) => setR({ ...r, params: { ...p, [k]: v } })
  const num = (k: string, label: string, hint?: string) => <label className="fld"><span>{label}</span><input className="inp" inputMode="decimal" value={p[k] ?? ''} onChange={e => setP(k, e.target.value === '' ? '' : isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value))} />{hint && <small className="subtle">{hint}</small>}</label>
  const pv = r.kind === 'threshold' && p.limit !== '' && !isNaN(Number(p.limit)) ? preview(p, r.tag || 'NEW', Number(data?.params?.limit) || 3) : null
  const submit = async () => { setErr(''); try { const res = isNew ? await api<any>('/admin/wms/alarm-rules', { body: { ...r, ulb_id: list.data?.ulb_id } }) : await api<any>(`/admin/wms/alarm-rules/${r.id}`, { method: 'PUT', body: { params: r.params, priority: r.priority, schedule: r.schedule } })
    toast.success('Submitted for approval', { description: `${res.approval_request.id} · the rule ${isNew ? 'starts' : 'changes'} once a second person approves it.` }); nav('/alarms/web-m6-03') } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title={isNew ? 'New alarm rule' : `Edit rule – ${r.name}`} sub={isNew ? 'Saved as a draft; active after approval' : `${r.target} · version ${r.version} in force`}
    actions={<><Button size="small" variant="secondary" onClick={() => nav('/alarms/web-m6-03')}>Cancel</Button>{edit && <Button size="small" onClick={submit}>Submit for approval</Button>}</>}>
    {!isNew && r.state === 'pending' && <div className="ban warn" style={{ marginBottom: 12 }}>A change is waiting for approval ({r.pending_request}). <button className="lnk" onClick={() => nav('/approvals')}>Open Approval inbox</button></div>}
    {!isNew && r.state === 'stale' && <div className="ban warn" style={{ marginBottom: 12 }}>The last change request ({r.pending_request}) went stale because the rule changed after it was raised. Version {r.version} stays in force.</div>}
    {!edit && r.state === 'active' && <div className="ban info" style={{ marginBottom: 12 }}>View only for your role. SA, PA, DE and UA change rules (maker); a second person approves.</div>}
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><fieldset disabled={!edit} style={{ border: 0, padding: 0, margin: 0 }}><h3 className="h">Rule</h3><div className="frm2">
        <label className="fld"><span>Kind</span><select className="inp" value={r.kind} disabled={!isNew} onChange={e => setR({ ...r, kind: e.target.value, params: { ...DEF[e.target.value] } })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="fld"><span>Priority</span><select className="inp" value={r.priority} onChange={e => setR({ ...r, priority: e.target.value })}><option value="P1">P1 · Critical</option><option value="P2">P2 · Warning</option><option value="P3">P3 · Advisory</option>{r.kind === 'meter_event' && <option value="Low">Low</option>}</select></label>
        {isNew && <><label className="fld"><span>Name</span><input className="inp" value={r.name} onChange={e => setR({ ...r, name: e.target.value })} placeholder="e.g. Inlet pressure low" /></label><label className="fld"><span>Tag</span><input className="inp" value={r.tag} onChange={e => setR({ ...r, tag: e.target.value, target: e.target.value })} placeholder="e.g. PIT 051" /></label></>}
        {!isNew && <label className="fld"><span>Tag</span><input className="inp" readOnly value={`${r.tag} · ${r.target}`} /></label>}
        {r.kind === 'threshold' && <><label className="fld"><span>Condition</span><select className="inp" value={p.cond} onChange={e => setP('cond', e.target.value)}><option value="below">Below</option><option value="above">Above</option></select></label>{num('limit', `Limit (${p.unit || ''})`)}{num('deadband', `Deadband (${p.unit || ''})`, '0.5 % of span default')}</>}
        {r.kind === 'tank' && <>{num('LL', 'LL band (%)')}{num('L', 'L band (%)')}{num('H', 'H band (%)')}{num('HH', 'HH band (%)')}{num('deadband', 'Deadband (%)')}</>}
        {['threshold', 'tank'].includes(r.kind) && <>{num('on_delay', 'On-delay (s)')}{num('off_delay', 'Off-delay (s)')}</>}
        {r.kind === 'burst' && <>{num('flow_pct', 'Inlet flow rise (%)')}{num('p_drop', 'Pressure drop (m)')}{num('window_min', 'Within (min)')}</>}
        {r.kind === 'days_to_empty' && num('hours', 'Alert below (hours to empty)', 'Default 24 h (TP-38)')}
        {r.kind === 'stale' && num('intervals', 'Missed intervals', 'Default 3 (SRS-M6-004)')}
        {r.kind === 'meter_event' && <label className="fld"><span>Meter event</span><select className="inp" value={p.event} onChange={e => setP('event', e.target.value)}>{['Leakage', 'Reverse flow', 'Tamper', 'No water', 'Low battery'].map(x => <option key={x}>{x}</option>)}</select><small className="subtle">Grouped per meter per day (SRS-M6-008)</small></label>}
        {r.kind === 'valve_position' && <label className="fld"><span>Expected position</span><select className="inp" value={p.expected} onChange={e => setP('expected', e.target.value)}><option>Closed</option><option>Open</option></select></label>}
        <label className="fld"><span>Schedule</span><select className="inp" value={r.schedule} onChange={e => setR({ ...r, schedule: e.target.value })}><option>Always</option><option>01:00–05:00</option><option>06:00–22:00</option></select></label>
      </div></fieldset>{err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}</div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Preview on last 7 days</h3>
        {pv ? <><LineChart title={`${r.tag || 'Tag'} (${p.unit || ''})`} labels={pv.pts.map(x => fmtDate(x.t).slice(0, 5))} series={[{ name: r.tag || 'Value', values: pv.pts.map(x => x.v) }]} refs={[{ y: Number(p.limit), label: `${p.limit} ${p.unit || ''}`, tone: 'limit' }]} unit={p.unit} dec={1} xTicks={7} height={170} />
          <div style={{ marginTop: 8, fontSize: 13 }} aria-live="polite">Would have raised <b>{pv.n} alarm{pv.n === 1 ? '' : 's'}</b> in the last 7 days ({pv.night} at night).</div></>
          : <div className="subtle" style={{ fontSize: 13 }}>Preview is shown for threshold rules. This rule: {r.kind === 'tank' ? `LL ${p.LL} · L ${p.L} · H ${p.H} · HH ${p.HH} %` : JSON.stringify(p).replace(/[{}"]/g, '').replace(/,/g, ' · ')}</div>}
        <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Limits come from operations; model results (M4-11) are advice only. A rule is active from the next value after approval (SRS-M6-001).</div>
        {!isNew && r.history?.length > 0 && <><h3 className="h" style={{ marginTop: 12 }}>History</h3><ol className="tl">{r.history.map((x: any) => <li key={x.version + x.at}><time>v{x.version}</time><span>{fmtDateTime(x.at)} · {x.by} · {x.note}</span></li>)}</ol></>}
      </div>
    </div>
  </Page>
}

const ROLES = [['CR', 'CR on shift'], ['UA', 'ULB Admin'], ['MG', 'Management'], ['SA', 'Super Admin']]
export function EscalationMatrix({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/escalation-matrix?${uq}`, [uq]); const [m, setM] = useState<any[] | null>(null); const [err, setErr] = useState('')
  useEffect(() => { if (data) setM(structuredClone(data.data)) }, [data])
  if (!data || !m) return <Page id={screen.id} title="Escalation and notifications">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const set = (i: number, j: number, k: string, v: any) => { const n = structuredClone(m); if (v === '') n[i].levels.splice(j) ; else n[i].levels[j] = { ...(n[i].levels[j] || { role: 'UA', after_min: 60 }), [k]: v }; setM(n) }
  const save = async () => { setErr(''); try { await api('/admin/wms/escalation-matrix', { method: 'PUT', body: { ulb_id: data.ulb_id, data: m } }); toast.success('Escalation saved', { description: 'Applies to alarms raised from now; audit logged.' }); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Escalation and notifications" sub={data.ulb_id === 'ulb_jhs' ? 'Jhansi' : data.ulb_id} actions={data.can_edit && <Button size="small" onClick={save}>Save</Button>}>
    {!data.can_edit && <div className="ban info" style={{ marginBottom: 12 }}>View only. Super Admin and Project Admin edit all ULBs; ULB Admin edits their own ULB (W-29).</div>}
    <fieldset disabled={!data.can_edit} style={{ border: 0, padding: 0, margin: 0 }}><table className="t"><thead><tr><th>Priority</th><th>Level 1 (0 min)</th><th>Level 2</th><th>Level 3</th><th>Channels</th></tr></thead><tbody>
      {m.map((row, i) => <tr key={row.priority}><td><Pri p={row.priority} /></td><td>{ROLES.find(r => r[0] === row.levels[0].role)?.[1]}</td>
        {[1, 2].map(j => <td key={j}>{j <= row.levels.length ? <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}><select className="inp" aria-label={`${row.priority} level ${j + 1} role`} value={row.levels[j]?.role || ''} onChange={e => set(i, j, 'role', e.target.value)}><option value="">—</option>{ROLES.slice(1).map(r => <option key={r[0]} value={r[0]}>{r[0]}</option>)}</select>
          {row.levels[j] && <><span>after</span><input className="inp" aria-label={`${row.priority} level ${j + 1} minutes`} style={{ width: 60 }} value={row.levels[j].after_min} onChange={e => set(i, j, 'after_min', Number(e.target.value) || 0)} /><span>min</span></>}</span> : '—'}</td>)}
        <td>{['In-app', 'Push', 'SMS', 'Email'].map(c => <label key={c} style={{ marginRight: 10, whiteSpace: 'nowrap' }}><input type="checkbox" checked={row.channels.includes(c)} onChange={e => { const n = structuredClone(m); n[i].channels = e.target.checked ? [...row.channels, c] : row.channels.filter((x: string) => x !== c); setM(n) }} /> {c}{c === 'SMS' && !data.sms_enabled ? '*' : ''}</label>)}</td></tr>)}
    </tbody></table></fieldset>
    {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>* SMS starts when the SMS provider flag is on (S-14){data.sms_enabled ? ' · it is on now' : ' · it is off now'}. Contacts come from user roles; no personal numbers are typed here. An unacknowledged alarm moves to the next level after the minutes shown.</div>
  </Page>
}

const CST: Record<string, [string, string]> = { overdue: ['critical', 'Overdue'], due: ['open', 'Due'], due_soon: ['pending', 'Due soon'], ok: ['ok', 'OK'], pending: ['invited', 'Waiting for approval'] }
export function CalibrationDue({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/calibrations?${uq}`, [uq]); const [sel, setSel] = useState<any>(null); const [all, setAll] = useState(false)
  const [f, setF] = useState({ date: new Date(now() + 5.5 * 3600e3).toISOString().slice(0, 10), cert: '', interval_months: 12 }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Sensor calibration due">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const rows = data.data.filter((r: any) => all || r.days <= data.notice_days || r.status === 'pending').sort((a: any, b: any) => a.days - b.days)
  const save = async () => { setErr(''); try { const r = await api<any>('/admin/wms/calibrations', { body: { sensor_id: sel.id, ...f } }); toast.success('Calibration submitted for approval', { description: r.approval_request.id }); setSel(null); reload() } catch (e: any) { setErr(e.message) } }
  const pl = (n: number) => `${n} day${n === 1 ? '' : 's'}`; const when = (r: any) => r.days < 0 ? `${pl(-r.days)} overdue` : r.days === 0 ? 'today' : `in ${pl(r.days)}`
  return <Page id={screen.id} title="Sensor calibration due" sub={`${data.due_count} due in ${data.notice_days} days · the assigned role is notified ${data.notice_days} days before (TP-22)`}>
    <DataTable exportName="calibration-due" rows={rows} onRow={data.can_edit ? (r: any) => r.status !== 'pending' && setSel(r) : undefined} pills={[{ label: `Due in ${data.notice_days} days`, active: !all, onClick: () => setAll(false) }, { label: 'All sensors', active: all, onClick: () => setAll(true) }]}
      columns={[{ key: 'instrument', label: 'Instrument' }, { key: 'tag', label: 'Tag', render: (r: any) => <span className="mono">{r.tag}</span> }, { key: 'site', label: 'Site' }, { key: 'last', label: 'Last calibrated', render: (r: any) => fmtDate(r.last) }, { key: 'due', label: 'Due', render: (r: any) => fmtDate(r.due) },
        { key: 'status', label: 'Status', text: (r: any) => CST[r.status][1], render: (r: any) => <Status v={CST[r.status][0]} label={r.status === 'pending' ? `${CST.pending[1]} · ${r.pending_request}` : `${CST[r.status][1]} · ${when(r)}`} /> }]} />
    {data.can_edit && <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Click a sensor to record a calibration. It updates once a second person approves it.</div>}
    <Drawer open={!!sel} onOpenChange={o => !o && setSel(null)}><Drawer.Content><Drawer.Header><Drawer.Title>Record calibration – {sel?.tag}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3">{sel && <><dl className="kv"><dt>Instrument</dt><dd>{sel.instrument}</dd><dt>Site</dt><dd>{sel.site}</dd><dt>Last</dt><dd>{fmtDate(sel.last)}</dd></dl>
        <label className="fld"><span>Calibrated on</span><input className="inp" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <label className="fld"><span>Certificate number</span><input className="inp" value={f.cert} placeholder="e.g. NABL-CC-2026-1182" onChange={e => setF({ ...f, cert: e.target.value })} /></label>
        <label className="fld"><span>Next due after</span><select className="inp" value={f.interval_months} onChange={e => setF({ ...f, interval_months: +e.target.value })}><option value={6}>6 months</option><option value={12}>12 months</option></select></label>
        {err && <div className="ban err" role="alert">{err}</div>}</>}</Drawer.Body>
      <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={save}>Submit for approval</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function DeliveryLog({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/notification-deliveries?${uq}`, [uq]); const [ch, setCh] = useState(''); const [st, setSt] = useState('')
  if (!data) return <Page id={screen.id} title="Notification delivery log">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const kind = (s: string) => s.startsWith('Delivered') || s.startsWith('Read') || s.startsWith('Sent') ? 'ok' : s.startsWith('Failed') ? 'failed' : 'draft'
  const rows = data.data.filter((r: any) => (!ch || r.channel === ch) && (!st || kind(r.status) === st))
  return <Page id={screen.id} title="Notification delivery log" sub="today · every delivery outcome is logged (SRS-M6-009)">
    {!data.sms_enabled && <div className="ban info" style={{ marginBottom: 12 }}>The SMS provider is off (S-14): SMS rows show “Not sent”. Turn it on in Demo controls to see SMS deliveries.</div>}
    <DataTable exportName="notification-log" search="Search recipient or event" rows={rows} rowKey={(r: any) => r.at + r.channel + r.recipient + r.event}
      toolbarExtra={<><select className="inp" aria-label="Channel" value={ch} onChange={e => setCh(e.target.value)}><option value="">Channel: all</option>{['In-app', 'Push', 'SMS', 'Email', 'App'].map(c => <option key={c}>{c}</option>)}</select>
        <select className="inp" aria-label="Status" value={st} onChange={e => setSt(e.target.value)}><option value="">Status: all</option><option value="ok">Delivered / read</option><option value="failed">Failed</option><option value="draft">Not sent</option></select></>}
      columns={[{ key: 'at', label: 'Time', render: (r: any) => fmtTime(r.at) + ':' + new Date(r.at).getUTCSeconds().toString().padStart(2, '0') }, { key: 'event', label: 'Event', render: (r: any) => <span className="mono">{r.event}</span> }, { key: 'recipient', label: 'Recipient' }, { key: 'channel', label: 'Channel' },
        { key: 'status', label: 'Status', render: (r: any) => <Status v={kind(r.status)} label={r.status.startsWith('Read ') ? 'Read ' + fmtTime(r.status.slice(5)) : r.status} /> }]} />
  </Page>
}

/** Electrical equipment alerts (BA prompt v1.2 §8.4): EN-04, EN-05, R3 and M2-16, evaluated on the live electrical tags.
 *  Faults can be injected from Demo controls. Read-only: alerts advise, nothing is switched. */
function ElectricalAlerts() {
  useV12(); const rows = EQUIPMENT.flatMap(e => elecAlerts(e).map((x, i) => ({ ...x, rule_id: x.id, id: `${e.id}-${x.id}-${i}`, eq: e.id, name: e.name, ulb: e.ulb })))
  return <div className="card" style={{ padding: 16, marginTop: 16 }} data-testid="electrical-alerts"><b>Electrical alerts</b> <span className="subtle" style={{ fontSize: 12 }}>EN-04 flow 75–120 % of rated and efficiency · EN-05 PF and unbalance · R3 efficiency vs rated · M2-16 PLC not sending</span>
    {rows.length ? <DataTable rows={rows} columns={[{ key: 'priority', label: 'Priority' }, { key: 'rule_id', label: 'Rule ID' }, { key: 'rule', label: 'Rule' }, { key: 'name', label: 'Equipment', render: (r: any) => <span data-tag={r.eq}>{r.name}</span> }, { key: 'ulb', label: 'ULB' }, { key: 'text', label: 'Value' }]} />
      : <div className="subtle" style={{ fontSize: 13, marginTop: 6 }}>No electrical alert now. Use “Fault injection” in Demo controls to show EN-04, EN-05 (PF 0.88 &lt; 0.95, unbalance) and M2-16.</div>}
  </div>
}
