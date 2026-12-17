// BA prompt v1.6 batch 5c: meter and billing screens on the mock API (/admin/v16/*, handlers/v16ami.ts).
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { fmtDate, fmtDateTime, fmtINR } from '../../lib/format'
import { download } from '../../spec/interactions'
import { useSession } from '../../auth/session'
import { Page, DataTable, Status, Kpi, Loading, ErrorBanner, useApi } from '../shr/kit'
import { LineChart } from '../shr/charts'
import type { Screen } from '../../spec/registry'

const ddmm = (iso: string) => iso.slice(0, 10).split('-').reverse().join('-')
const toIso = (d: string) => { const m = d.match(/^(\d{2})-(\d{2})-(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '' }
const sent = (r: any) => toast.success('Sent for approval', { description: `${r.approval_request?.id || ''} · a second person must approve` })

/** WEB-M3-06 Meter vendor adapters (CA-10, M3-01, M3-02, M3-08, M3-09). */
export function VendorAdapters({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/vendors'); const [sel, setSel] = useState('ripple'); const [nr, setNr] = useState<string | null>(null)
  const [payload, setPayload] = useState('{\n  "DevEUI": "70B3D5E75E01A3F2",\n  "Date_Time": "2026-12-08T06:00:00+05:30",\n  "TotalForwardFlow": [61198, 61241, 61302],\n  "Voltage": 3.52,\n  "AlarmFlags": 4096\n}')
  const [dec, setDec] = useState<any>(null); const [derr, setDerr] = useState(''); const [key, setKey] = useState<string | null>(null)
  if (!data) return <Page id={screen.id} title="Meter vendor adapters">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const v = data.data.find((x: any) => x.id === sel)
  const decode = async () => { setDec(null); setDerr(''); try { setDec(await api(`/admin/v16/vendors/${sel}/decode`, { method: 'POST', body: { payload } })) } catch (e: any) { setDerr(e.message) } }
  const save = async (b: any) => { try { const r = await api<any>(`/admin/v16/vendors/${sel}`, { method: 'PUT', body: b }); toast.success(r.message); setNr(null); reload() } catch (e: any) { toast.error(e.message) } }
  const due = v.rotate_due && Date.parse(v.rotate_due) - Date.now() < 30 * 86400e3
  return <Page id={screen.id} title="Meter vendor adapters" sub="Each vendor's frames are decoded by a verified adapter version. Test a sample payload before go-live; nothing is stored from an unverified adapter.">
    <DataTable rows={data.data} onRow={(r: any) => { setSel(r.id); setDec(null); setDerr('') }} rowClass={(r: any) => r.id === sel ? 'sel' : ''} columns={[{ key: 'name', label: 'Vendor' }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status === 'live' ? 'live' : 'pending'} label={r.status === 'live' ? 'Live' : 'Awaiting vendor docs'} /> },
      { key: 'version', label: 'Active version' }, { key: 'ulbs', label: 'ULBs' }, { key: 'last_push', label: 'Last push', render: (r: any) => r.last_push ? fmtDateTime(r.last_push) : '—' }, { key: 'rejected', label: 'Rejected today', render: (r: any) => r.received ? `${r.rejected} of ${r.received.toLocaleString('en-IN')}` : '—' }]} />
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))', gap: 16, marginTop: 16 }}>
      <section className="card" style={{ padding: 16 }}><h2 className="hub-h">Decoding · {v.name}</h2>
        <dl className="kv" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '4px 12px', margin: 0, overflowWrap: 'anywhere' }}>
          <dt>Volume unit</dt><dd>{v.unit}</dd><dt>Scaling factor</dt><dd>{v.factor} (register × factor = m³){v.status !== 'live' && <> <span className="bdg b-orange" data-testid="scaling-unverified">Scaling unverified</span></>}</dd><dt>Flow polarity</dt><dd>{v.polarity}</dd><dt>Alarm bits</dt><dd>{v.alarm_bits}</dd><dt>Battery range</dt><dd>{v.battery} V</dd>
          <dt>Not reporting after</dt><dd>{nr !== null ? <><input className="inp" type="number" style={{ width: 80 }} aria-label="Not reporting after hours" value={nr} onChange={e => setNr(e.target.value)} /> h <button className="lnk" onClick={() => save({ not_reporting_h: +nr })}>Save</button></> : <>{v.not_reporting_h} h {data.can_edit && <button className="lnk" onClick={() => setNr(String(v.not_reporting_h))}>Change</button>}</>}</dd>
          <dt>Push API key</dt><dd data-testid="push-key">{v.push_revoked ? <span className="bdg b-red">Revoked</span> : v.push_key || (v.status === 'live' ? '••••' + v.id.slice(0, 4) : 'Not issued')} · shown once when issued{data.can_edit && <> <button className="lnk" onClick={async () => { try { const r = await api<any>(`/admin/v16/vendors/${sel}`, { method: 'PUT', body: { push_rotate: true } }); setKey(r.key); reload() } catch (e: any) { toast.error(e.message) } }}>{v.status === 'live' ? 'Rotate' : 'Issue'}</button>{!v.push_revoked && v.status === 'live' && <> · <button className="lnk" onClick={() => save({ push_revoke: true })}>Revoke</button></>}</>}
            {key && <div className="ban warn" role="alert" style={{ marginTop: 6 }} data-testid="push-key-once">Copy this key now, it is not shown again: <code style={{ overflowWrap: 'anywhere' }}>{key}</code> <button className="lnk" onClick={() => setKey(null)}>Done</button></div>}</dd>
          <dt>Gap-fill pull</dt><dd>{v.pull_url || '—'} · daily {v.pull_at} IST</dd>
          <dt>Pull credential</dt><dd>{v.secret_ref ? <>{v.secret_ref} · value never shown (SEC-05){v.rotate_due && <> · rotate by {fmtDate(v.rotate_due)} {due && <span className="bdg b-orange">Due soon</span>}</>} {data.can_edit && <button className="lnk" onClick={() => save({ rotate: true })}>Rotate now</button>}</> : '—'}</dd></dl>
        {v.mapping.length > 0 && <div style={{ overflowX: 'auto', marginTop: 12 }}><table className="t"><thead><tr><th>Vendor field</th><th>WMS field</th></tr></thead><tbody>{v.mapping.map(([a, b]: [string, string]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div>}
      </section>
      <section className="card" style={{ padding: 16 }}><h2 className="hub-h">Test with a sample payload</h2>
        <textarea className="inp" aria-label="Sample payload (JSON)" rows={8} style={{ width: '100%', fontFamily: 'ui-monospace, monospace', height: 'auto' }} value={payload} onChange={e => setPayload(e.target.value)} />
        <div style={{ marginTop: 8 }}><Button size="small" variant="secondary" onClick={decode} data-testid="decode">Decode sample</Button></div>
        {derr && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{derr}</div>}
        {dec && <div style={{ marginTop: 8 }} data-testid="decoded">
          <p style={{ margin: '4px 0' }}>{dec.known ? <>Meter found: {dec.meter.connection} · {dec.meter.status}</> : 'Unknown DevEUI'} · battery {dec.voltage ?? '—'} V {dec.battery_ok ? '(in range)' : '(out of range)'} · flags: {dec.flags.length ? dec.flags.join(', ') : 'none'}</p>
          <div style={{ overflowX: 'auto' }}><table className="t"><thead><tr><th>Time (IST)</th><th>Register (m³)</th></tr></thead><tbody>{dec.reads.map((r: any) => <tr key={r.time}><td>{fmtDateTime(r.time)}</td><td>{r.m3.toFixed(3)}</td></tr>)}</tbody></table></div>
          {dec.warnings.map((w: string) => <div key={w} className="ban warn" style={{ marginTop: 6 }}>{w}</div>)}</div>}
      </section></div>
  </Page>
}

const SAMPLE = 'serial,dev_eui,vendor,connection\nRPL-15-230901,70B3D5E75E02A001,Ripple,\nRPL-15-230902,70B3D5E75E02A002,Ripple,\nRPL-15-2304,70B3D5E75E02A003,Riple,\nRPL-15-230904,70B3D5E75E01D0,Ripple,\nRPL-15-230905,70B3D5E75E02A005,Ripple,JHS/09/011204\nXYL-20-000117,70B3D5E75E02A006,Xylem,\nRPL-15-230907,70B3D5E75E02A001,Ripple,'
/** WEB-M3-03 Bulk meter import (TP-46). */
export function MeterImport({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/meter-import'); const [csv, setCsv] = useState(SAMPLE); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Bulk meter import">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const last = data.data[0]; const step = !last ? 1 : last.state === 'checked' ? 3 : 4
  const check = async () => { setErr(''); try { await api('/admin/v16/meter-import', { method: 'POST', body: { csv, file: 'jhansi_meters_batch3.csv' } }); reload() } catch (e: any) { setErr(e.message) } }
  const save = async () => { try { const r = await api<any>(`/admin/v16/meter-import/${last.id}/save`, { method: 'POST' }); toast.success(r.message); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title="Bulk meter import" sub="Template v1 (CSV or XLSX, at most 20,000 rows). Rows are checked before anything is saved; only valid rows are saved, as “In store”."
    actions={<button className="btn btn-secondary" onClick={() => download('meter_import_template.csv', 'serial,dev_eui,vendor,connection\n', 'text/csv')}>Download template</button>}>
    <ol className="steps" aria-label="Steps" style={{ display: 'flex', gap: 16, listStyle: 'none', padding: 0, margin: '0 0 12px' }}>{['Upload file', 'Validate', 'Review', 'Save'].map((s, i) => <li key={s} aria-current={step === i + 1 ? 'step' : undefined} className={step > i ? '' : 'subtle'}>{i + 1}. {s}</li>)}</ol>
    {data.can_edit ? <><label className="fld"><span>File content (paste CSV to try the checks)</span><textarea className="inp" rows={7} style={{ width: '100%', maxWidth: 760, fontFamily: 'ui-monospace, monospace', height: 'auto' }} value={csv} onChange={e => setCsv(e.target.value)} /></label>
      <div style={{ display: 'flex', gap: 8, margin: '8px 0 12px' }}><Button size="small" variant={step === 3 ? 'secondary' : 'primary'} onClick={check}>Upload and validate</Button>{step === 3 && <Button size="small" onClick={save}>Save {last.valid} valid rows</Button>}</div></>
      : <div className="ban info">View only. ULB Admins and above import meters.</div>}
    {err && <div className="ban err" role="alert">{err}</div>}
    {last && <><div className="kpis"><Kpi label="Rows" value={last.rows} /><Kpi label="Valid" value={last.valid} /><Kpi label="With errors" value={last.errors.length} sub={last.state === 'saved' ? 'Saved' : 'Not saved yet'} /></div>
      <DataTable rows={last.errors} rowKey={(r: any) => String(r.row)} empty="No errors." exportName={`${last.id}_errors`} columns={[{ key: 'row', label: 'Row' }, { key: 'key', label: 'Serial / DevEUI' }, { key: 'rule', label: 'Rule failed' }, { key: 'detail', label: 'Detail', wrap: true } as any]} /></>}
  </Page>
}

/** WEB-M3-18 Bill notices (M3-19, CA-02). */
export function BillNotices({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/bill-notices'); const nav = useNavigate()
  if (!data) return <Page id={screen.id} title="Bill notices">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const set = async (channel: string, on: boolean) => { try { await api('/admin/v16/bill-notices', { method: 'PUT', body: { channel, on } }); toast.success('Saved'); reload() } catch (e: any) { toast.error(e.message) } }
  const ch = (label: string, on: boolean, note: string, fn?: () => void, locked?: boolean) => <tr><td>{label}</td><td><label className="tg"><input type="checkbox" role="switch" aria-label={label} checked={on} disabled={!fn || locked || !data.can_edit} onChange={fn} /> {on ? 'On' : 'Off'}{locked ? ' · locked' : ''}</label></td><td className="subtle">{note}</td></tr>
  return <Page id={screen.id} title="Bill notices" sub="How consumers hear about a new bill, a due date and a payment. Templates are edited in Notification templates.">
    <h2 className="hub-h">Channels</h2>
    <table className="t" style={{ maxWidth: 820 }}><tbody>{ch('Consumer app (push and in-app)', true, 'Always on')}{ch('Email', data.email, 'Where the consumer master has an email', () => set('Email', !data.email))}
      {ch('SMS', data.sms, data.sms ? 'Uses the DLT-registered templates' : 'Locked until the SMS provider is configured (feature flag)', () => set('SMS', true), !data.sms)}</tbody></table>
    <h2 className="hub-h" style={{ marginTop: 20 }}>Templates</h2>
    <DataTable rows={data.templates.map((t: any, i: number) => ({ ...t, i }))} rowKey={(r: any) => String(r.i)} onRow={() => nav('/settings/notification-templates')} columns={[{ key: 'event', label: 'Event' }, { key: 'channel', label: 'Channel' }, { key: 'lang', label: 'Language' }, { key: 'tpl', label: 'Template' }, { key: 'state', label: 'State', render: (r: any) => <Status v={r.state === 'Active' ? 'active' : 'pending'} label={r.state} /> }]} />
  </Page>
}

/** WEB-M3-10 Missing reads and estimates (M3-04, M3-10). */
export function GapFill({ screen }: { screen: Screen }) {
  const [dma, setDma] = useState('dma_jhs_03'); const { data, error, reload } = useApi<any>(`/admin/v16/gaps?dma=${dma}`, [dma]); const [st, setSt] = useState('all')
  if (!data) return <Page id={screen.id} title="Missing reads and estimates">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const pull = async () => { try { const r = await api<any>('/admin/v16/gaps/pull', { method: 'POST', body: { dma } }); toast.success(r.message); reload() } catch (e: any) { toast.error(e.message) } }
  const rows = data.rows.filter((r: any) => st === 'all' || r.status === st)
  return <Page id={screen.id} title="Missing reads and estimates" sub={`${dma.replace('dma_jhs_', 'Jhansi DMA-')} · ${data.period}. Received readings are never changed; estimates are stored beside them and marked “*estimate” on bills.`}
    actions={data.can_pull && <Button size="small" onClick={pull}>Pull late packets from vendor</Button>}>
    <div className="kpis"><Kpi label="Meter-days missing" value={`${data.missing} of ${data.meter_days.toLocaleString('en-IN')}`} /><Kpi label="Back-filled from buffer" value={data.back} sub="Late packets ≤ 6 days" /><Kpi label="Estimated" value={data.est} sub="F-05 · 90-day average" /><Kpi label="No estimate possible" value={data.none} sub="Under 14 valid days or faulty" /></div>
    <DataTable rows={rows} rowKey={(r: any) => r.meter + r.day} exportName={`gaps_${dma}`} filters={[{ label: 'DMA', value: dma, options: ['01', '02', '03', '04', '05'].map(d => [`dma_jhs_${d}`, `DMA-${d}`] as [string, string]), onChange: setDma }, { label: 'Status', value: st, options: [['all', 'All'], ['Estimated', 'Estimated'], ['Back-filled', 'Back-filled'], ['Awaiting reading data', 'Awaiting data']], onChange: setSt }]}
      columns={[{ key: 'meter', label: 'Meter' }, { key: 'connection', label: 'Connection' }, { key: 'day', label: 'Day', render: (r: any) => ddmm(r.day) }, { key: 'status', label: 'Status', render: (r: any) => <Status v={r.status === 'Estimated' ? 'pending' : r.status === 'Back-filled' ? 'ok' : 'stale'} label={r.status} /> },
        { key: 'm3', label: 'Volume', render: (r: any) => r.m3 === null ? '0 (missing flag)' : `${r.m3.toFixed(2)} m³${r.status === 'Estimated' ? ' *estimate' : ''}` }, { key: 'method', label: 'Method' }, { key: 'valid', label: 'Valid days' }]} />
    <p className="subtle" style={{ fontSize: 12 }}>Method and window are set in Settings › Thresholds. Smart meters report twice a day; consumer data is never called “live”.</p>
  </Page>
}

/** WEB-M3-05 Meter replacement or move (TP-02, M1-12). */
export function MeterReplace({ screen }: { screen: Screen }) {
  const [sp] = useSearchParams(); const id = sp.get('id') || '70B3D5E75E01B077'
  const m = useApi<any>(`/admin/wms/meters/${id}`, [id]); const st = useApi<any>('/admin/v16/meters-in-store'); const { perms } = useSession()
  const [f, setF] = useState<any>({ action: 'replace', close: '08-12-2026', closing: '', new_meter: '', opening: '0.000', to_conn: '', reason: '' }); const [err, setErr] = useState<{ m: string; field?: string } | null>(null)
  if (!m.data || !st.data) return <Page id={screen.id} title="Replace or move meter">{m.error || st.error ? <ErrorBanner e={m.error || st.error} onRetry={() => { m.reload(); st.reload() }} /> : <Loading />}</Page>
  const mt = m.data.meter; const can = ['SA', 'PA', 'UA'].includes(perms?.role || '')
  const submit = async () => { setErr(null); try { sent(await api(`/admin/v16/meters/${mt.dev_eui}/replace`, { method: 'POST', body: { ...f, close: toIso(f.close) } })); st.reload() } catch (e: any) { setErr({ m: e.message, field: e.details?.field }) } }
  const inp = (k: string, l: string, ph = '') => <label className="fld"><span>{l}</span><input className="inp" aria-invalid={err?.field === k} value={f[k]} placeholder={ph} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  return <Page id={screen.id} title={`Meter ${mt.dev_eui}`} sub={`${mt.vendor} ${mt.model} · ${mt.status} · ${mt.connection || 'not linked'}. Past readings stay on the old link; the change waits for a second approver.`}>
    <DataTable rows={[{ c: mt.connection || '—', from: mt.installed ? ddmm(mt.installed) : '—', open: '0.000', last: mt.register_m3.toFixed(3) }]} rowKey={() => 'x'} columns={[{ key: 'c', label: 'Connection' }, { key: 'from', label: 'From' }, { key: 'open', label: 'Opening (m³)' }, { key: 'last', label: 'Last received (m³)' }]} />
    {can ? <section className="card" style={{ padding: 16, marginTop: 16, maxWidth: 860 }} aria-label="Replace or move meter">
      <div role="radiogroup" aria-label="Action" style={{ display: 'flex', gap: 16, marginBottom: 12 }}>{[['replace', 'Replace with another meter'], ['move', 'Move to another connection']].map(([k, l]) => <label key={k} style={{ display: 'flex', gap: 6 }}><input type="radio" name="act" checked={f.action === k} onChange={() => setF({ ...f, action: k })} /> {l}</label>)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
        {inp('close', 'Close old link on (DD-MM-YYYY)')}{inp('closing', `Closing register (m³), at least ${mt.register_m3.toFixed(3)}`)}
        {f.action === 'replace' ? <><label className="fld"><span>New meter (In store)</span><select className="inp" aria-invalid={err?.field === 'new_meter'} value={f.new_meter} onChange={e => setF({ ...f, new_meter: e.target.value })}><option value="">Choose…</option>{st.data.data.map((x: any) => <option key={x.dev_eui} value={x.dev_eui}>{x.dev_eui} · {x.serial}</option>)}</select></label>{inp('opening', 'Opening register of new meter (m³)')}</>
          : inp('to_conn', 'Move to connection', 'JHS/03/004520')}
        {inp('reason', 'Reason', 'Faulty display, replaced on site')}</div>
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err.m}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}><Button size="small" onClick={submit}>Submit for approval</Button></div></section>
      : <div className="ban info" style={{ marginTop: 12 }}>View only. ULB Admins and above replace or move meters.</div>}
    <h2 className="hub-h" style={{ marginTop: 20 }}>Changes</h2>
    <DataTable rows={st.data.history} empty="No replacements yet." columns={[{ key: 'id', label: 'ID' }, { key: 'meter', label: 'Meter' }, { key: 'action', label: 'Action' }, { key: 'close', label: 'Closed', render: (r: any) => fmtDate(r.close) }, { key: 'new_meter', label: 'New meter / connection', render: (r: any) => r.new_meter || r.to_conn }, { key: 'state', label: 'State', render: (r: any) => <Status v={r.state} /> }]} />
  </Page>
}

/** WEB-M3-11 Consumer usage and high-use alerts (M3-11, M3-12). */
export function ConsumerUsage({ screen }: { screen: Screen }) {
  const [sp, setSp] = useSearchParams(); const conn = sp.get('c') || 'JHS/03/004512'; const [q, setQ] = useState(conn)
  const { data, error, reload } = useApi<any>(`/admin/v16/usage/${encodeURIComponent(conn)}`, [conn])
  const head = <form onSubmit={e => { e.preventDefault(); setSp({ c: q.trim() }) }} style={{ display: 'flex', gap: 8, marginBottom: 12 }}><input className="inp" aria-label="Connection number" value={q} onChange={e => setQ(e.target.value)} style={{ width: 220 }} /><Button size="small" variant="secondary" type="submit">Show</Button></form>
  if (!data) return <Page id={screen.id} title="Consumer usage">{head}{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const labels = data.daily.map((d: any) => ddmm(d.date).slice(0, 5)); const vals = data.daily.map((d: any) => d.m3)
  const month = data.daily.filter((d: any) => d.date >= '2026-12-01').reduce((a: number, d: any) => a + (d.m3 || 0), 0)
  return <Page id={screen.id} title={`Usage · ${data.connection}`} sub={`${data.name} · ${data.category} · data up to ${data.data_to ? fmtDateTime(data.data_to) : '—'}. Smart meters report twice a day; this is not live data.`}
    actions={<button className="btn btn-secondary" onClick={() => download(`usage_${data.connection.replace(/\//g, '-')}.csv`, 'Date,m3\n' + data.daily.map((d: any) => `${ddmm(d.date)},${d.m3 ?? ''}`).join('\n'), 'text/csv')}>Export</button>}>
    {head}
    <div className="kpis"><Kpi label="Yesterday" value={data.yesterday === null ? '—' : `${data.yesterday.toFixed(2)} m³`} sub={data.yesterday === null ? 'No reading' : `${Math.round(data.yesterday * 1000)} L`} /><Kpi label="30-day average" value={`${data.avg30.toFixed(2)} m³/day`} /><Kpi label="This month" value={`${month.toFixed(2)} m³`} /><Kpi label="Alerts sent" value={data.alerts.length} /></div>
    <LineChart title="Daily use (m³), last 60 days" labels={labels} dec={2} unit=" m³" series={[{ name: 'Daily use', values: vals }]} refs={[{ y: data.avg30, label: '30-day average', tone: 'target' }, { y: +(data.avg30 * 1.5).toFixed(3), label: '1.5 × average (alert)', tone: 'limit' }]} />
    <h2 className="hub-h" style={{ marginTop: 16 }}>Alerts</h2>
    <DataTable rows={data.alerts} rowKey={(r: any) => r.date} empty="No alerts in the last 30 days." columns={[{ key: 'date', label: 'Date', render: (r: any) => ddmm(r.date) }, { key: 'alert', label: 'Alert' }, { key: 'detail', label: 'Detail' }, { key: 'rule', label: 'Rule' }, { key: 'via', label: 'Sent via' }]} />
  </Page>
}

/** WEB-M3-17 Backdated tariff adjustment and re-billing (M3-18). */
export function BackdatedTariff({ screen }: { screen: Screen }) {
  const [t, setT] = useState('TRF-JHS-COM'); const [pct, setPct] = useState('10'); const [from, setFrom] = useState('01-11-2026'); const [err, setErr] = useState('')
  const { data, error, reload } = useApi<any>(`/admin/v16/rebill?tariff=${t}&pct=${Number(pct) || 0}`, [t, pct])
  if (!data) return <Page id={screen.id} title="Backdated tariff">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const submit = async () => { setErr(''); try { sent(await api('/admin/v16/rebill', { method: 'POST', body: { tariff: t, pct: Number(pct), from: toIso(from) } })); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Backdated tariff · impact" sub="See every bill a backdated tariff changes before it is approved. Paid bills get the difference on the next bill; unpaid bills are revised (version 2)."
    actions={data.can_submit && <Button size="small" disabled={!data.rows.length} onClick={submit}>Submit for approval</Button>}>
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 12 }}>
      <label className="fld"><span>Tariff</span><select className="inp" value={t} onChange={e => setT(e.target.value)}>{data.tariffs.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <label className="fld"><span>Rate change (%)</span><input className="inp" type="number" style={{ width: 100 }} value={pct} onChange={e => setPct(e.target.value)} /></label>
      <label className="fld"><span>Effective from (DD-MM-YYYY)</span><input className="inp" value={from} onChange={e => setFrom(e.target.value)} /></label></div>
    {err && <div className="ban err" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
    <div className="kpis"><Kpi label="Bills affected" value={data.rows.length} sub="Nov 2026 cycle" /><Kpi label="Already paid" value={data.paid} sub="Credit or charge on next bill" /><Kpi label="Net change" value={(data.net >= 0 ? '+ ' : '− ') + fmtINR(Math.abs(data.net), 2)} /></div>
    <DataTable rows={data.rows} rowKey={(r: any) => r.bill} exportName={`rebill_impact_${t}`} columns={[{ key: 'bill', label: 'Bill' }, { key: 'connection', label: 'Connection' }, { key: 'old', label: 'Old amount', render: (r: any) => fmtINR(r.old, 2) }, { key: 'new', label: 'New amount', render: (r: any) => fmtINR(r.new, 2) },
      { key: 'diff', label: 'Difference', render: (r: any) => (r.diff >= 0 ? '+ ' : '− ') + fmtINR(Math.abs(r.diff), 2) }, { key: 'paid', label: 'Paid', render: (r: any) => r.paid ? 'Yes' : 'No' }, { key: 'handling', label: 'Handling' }]} />
    {data.history.length > 0 && <><h2 className="hub-h" style={{ marginTop: 16 }}>Submitted</h2><DataTable rows={data.history} columns={[{ key: 'id', label: 'ID' }, { key: 'tariff', label: 'Tariff' }, { key: 'from', label: 'From', render: (r: any) => ddmm(r.from) }, { key: 'bills', label: 'Bills' }, { key: 'net', label: 'Net', render: (r: any) => fmtINR(r.net, 2) }, { key: 'state', label: 'State', render: (r: any) => <Status v={r.state} /> }]} /></>}
  </Page>
}
