// WEB-M8-03 report library · 04 runs · 05 export centre · 08 open API · 11 report builder (EXP) · 07 portal content (EXP).
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner, useUlbQ, ExpButton, Kpi } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { PdfButton } from '../../ui/PdfButton'
import { api } from '../../lib/api'
import { fmtDate, fmtTime, fmtNum } from '../../lib/format'
import type { Screen } from '../../spec/registry'
import { SchedulesPanel, ScheduleDrawer } from '../an/Schedules'
import { useSession } from '../../auth/session'

const short = (iso: string) => fmtDate(iso).slice(0, 5) + ' ' + fmtTime(iso)
const RST: Record<string, [string, string]> = { ready: ['ok', 'Ready'], draft: ['draft', 'Draft'], placeholder: ['stale', 'Placeholder'], expansion: ['onboarding', 'Expansion'], done: ['ok', 'Done'], failed: ['failed', 'Failed'], running: ['pending', 'Running'] }
const Exp = () => <span className="exptag">EXP</span>
const dl = (name: string) => toast.success(`${name} downloaded`, { description: 'Demo build: a sample file. Written to the audit trail.' })

export function ReportLibrary({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const [cat, setCat] = useState(''); const [sch, setSch] = useState('')
  if (!data) return <Page id={screen.id} title="Reports">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const run = async (code: string) => { try { const r = await api<any>(`/admin/wms/report-runs?${uq}`, { body: { code } }); r.run.status === 'failed' ? toast.error(`${r.run.id} failed`, { description: r.run.note }) : toast.success(`${r.run.id} ready`, { description: r.run.file }); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title="Reports" sub={`${data.ulb_name} · ${data.data.length} templates`} actions={<><Button size="small" variant="secondary" onClick={() => nav('/reports/analytics')}>Analytics overview</Button><Button size="small" variant="secondary" onClick={() => nav('/reports/web-m8-04')}>Run history</Button><ExpButton label="Report builder" to="/reports/web-m8-11" /><PdfButton /></>}>
    <RunSummary data={data} />
    <DataTable search="Search report" rows={data.data.filter((r: any) => !cat || r.category === cat)} rowKey={(r: any) => r.code} onRow={(r: any) => nav(`/print/${r.preview}`)}
      toolbarExtra={<select className="inp" aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">Category: all</option>{[...new Set(data.data.map((r: any) => r.category))].map((c: any) => <option key={c}>{c}</option>)}</select>}
      columns={[{ key: 'code', label: 'Code', render: (r: any) => <span className="mono">{r.code}</span> }, { key: 'name', label: 'Report' }, { key: 'schedule', label: 'Schedule' }, { key: 'latest', label: 'Latest', render: (r: any) => r.latest ? fmtDate(r.latest) : '—' },
        { key: 'status', label: 'Status', text: (r: any) => RST[r.status][1], render: (r: any) => <Status v={RST[r.status][0]} label={RST[r.status][1]} /> },
        { key: 'phase', label: 'Phase', text: (r: any) => r.phase, render: (r: any) => r.phase === 'EXP' ? <Exp /> : r.sa_only ? 'SA only' : 'MVP' },
        { key: 'act', label: '', render: (r: any) => <span style={{ display: 'inline-flex', gap: 6 }} onClick={e => e.stopPropagation()}>
          {r.doc ? <Button size="small" variant="secondary" onClick={() => nav(`/reports/document?code=${r.code}`)} data-testid={'open-' + r.code}>Open</Button> : <Button size="small" variant="secondary" onClick={() => nav('/exports')}>Export centre</Button>}
          {data.can_run && r.doc && r.status !== 'placeholder' && !(r.status === 'expansion' && !data.expansion) && <Button size="small" variant="secondary" onClick={() => run(r.code)}>Run now</Button>}
          {data.can_run && r.doc && r.status !== 'placeholder' && <Button size="small" variant="transparent" onClick={() => setSch(r.code)}>Schedule</Button>}</span> }]} />
    {sch && <ScheduleDrawer code={sch} onClose={() => setSch('')} onSaved={reload} />}
    <div className="subtle" style={{ fontSize: 12 }}>Each report: cover strip with the scope logo, title, scope, period, data date and generation time in IST, page numbers (TP-50). <b>Open</b> shows the report document with Generate PDF; click a row for the printed sheet.</div>
    <SchedulesPanel key={sch} />
  </Page>
}

/** Shanky 18-12-2026 (D-159): key numbers and graphs on the report pages. */
function RunSummary({ data }: { data: any }) {
  const runs: any[] = data.runs || []; const t: any[] = data.data || []; const count = (f: (r: any) => boolean) => runs.filter(f).length
  const byCode = new Map<string, number>(); runs.forEach(r => byCode.set(r.code, (byCode.get(r.code) || 0) + 1))
  const byCat = new Map<string, number>(); t.forEach(r => byCat.set(r.category, (byCat.get(r.category) || 0) + 1))
  return <>
    <div className="kpis"><Kpi label="Report templates" value={t.length} sub={`${t.filter(r => r.status === 'ready').length} ready`} /><Kpi label="Runs done" value={count(r => r.status === 'done')} sub={`of ${runs.length} recent runs`} /><Kpi label="Runs failed" value={count(r => r.status === 'failed')} /><Kpi label="Scheduled runs" value={count(r => r.by === 'Schedule')} sub="run by the scheduler" /></div>
    <div className="g2" style={{ marginBottom: 16 }}>
      <div className="card" style={{ padding: 16 }}><BarList title="Recent runs by report" unit="" rows={[...byCode].map(([k, v]) => ({ key: k, label: `${k} ${t.find(x => x.code === k)?.name || ''}`.trim(), value: v }))} /></div>
      <div className="card" style={{ padding: 16 }}><BarList title="Templates by category" unit="" rows={[...byCat].map(([k, v]) => ({ key: k, label: k, value: v }))} /></div>
    </div></>
}

export function ReportRuns({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const [st, setSt] = useState('all')
  if (!data) return <Page id={screen.id} title="Report runs">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  return <Page id={screen.id} title="Report runs" sub={`${data.ulb_name} · last 30 days`} actions={<PdfButton />}>
    <RunSummary data={data} />
    <DataTable exportName="report-runs" search="Search" rows={data.runs.filter((r: any) => st === 'all' || r.status === st)} pills={[['all', 'All'], ['done', 'Done'], ['failed', 'Failed']].map(([v, l]) => ({ label: 'Status: ' + l, active: st === v, onClick: () => setSt(v) }))}
      columns={[{ key: 'id', label: 'Run', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'code', label: 'Report', text: (r: any) => `${r.code} ${r.name}`, render: (r: any) => `${r.code} ${r.name}` }, { key: 'period', label: 'Period' }, { key: 'started', label: 'Started', text: (r: any) => short(r.started), render: (r: any) => short(r.started) }, { key: 'by', label: 'By' },
        { key: 'file', label: 'File', render: (r: any) => r.file ? <button className="lnk" onClick={() => dl(`${r.id} (${r.file})`)}>{r.file}</button> : '—' }, { key: 'status', label: 'Status', text: (r: any) => r.status, render: (r: any) => <Status v={RST[r.status][0]} label={RST[r.status][1] + (r.note ? ' – ' + r.note.toLowerCase() : '')} /> }]} />
  </Page>
}

export function ExportCentre({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/exports?${uq}`, [uq]); const [open, setOpen] = useState<'' | 'one' | 'full'>(''); const [f, setF] = useState<any>({ source: 'Consumers', format: 'XLSX', filter: '' }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Export centre">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const go = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/exports?${uq}`, { body: open === 'full' ? { full: true } : f }); toast.success(`${r.export.id} started`, { description: 'Runs in the background. Refresh to see progress.' }); setOpen(''); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Export centre" sub="Your exports · files kept 7 days" actions={<><Button size="small" variant="secondary" onClick={() => { reload(); toast.info('Export list refreshed', { description: 'Files are kept 7 days.' }) }}>Refresh</Button>{data.can_full && <Button size="small" variant="secondary" onClick={() => setOpen('full')}>Full ULB export</Button>}<Button size="small" onClick={() => setOpen('one')}>New export</Button></>}>
    <DataTable rows={data.data} empty="You have no exports yet." columns={[{ key: 'id', label: 'Export', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'source', label: 'Source' }, { key: 'rows', label: 'Rows', render: (r: any) => fmtNum(r.rows) }, { key: 'format', label: 'Format' },
      { key: 'requested', label: 'Requested', text: (r: any) => short(r.requested), render: (r: any) => short(r.requested) }, { key: 'status', label: 'Status', text: (r: any) => r.status, render: (r: any) => <Status v={RST[r.status][0]} label={r.status === 'running' ? `Running ${r.progress} %` : RST[r.status][1]} /> },
      { key: 'file', label: 'File', render: (r: any) => r.status === 'ready' ? <button className="lnk" onClick={() => dl(r.id)}>Download</button> : '—' }]} />
    <div className="subtle" style={{ fontSize: 12 }}>Every export records user, scope, filters and row count (M8-07). Personal data is masked for roles other than SA, PA and UA{data.masked ? ' (your exports are masked)' : ''}.</div>
    <Drawer open={!!open} onOpenChange={o => !o && setOpen('')}><Drawer.Content><Drawer.Header><Drawer.Title>{open === 'full' ? 'Full ULB export' : 'New export'}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        {open === 'full' ? <div className="ban warn">Exports every table for this ULB as a ZIP (TP-47). Super Admin only. Takes a few minutes; written to the audit trail.</div> : <>
          <label className="fld"><span>Source</span><select className="inp" value={f.source} onChange={e => setF({ ...f, source: e.target.value })}>{data.sources.map((s: string) => <option key={s}>{s}</option>)}</select></label>
          <label className="fld"><span>Filter (optional)</span><input className="inp" value={f.filter} placeholder="e.g. DMA-03" onChange={e => setF({ ...f, filter: e.target.value })} /></label>
          <label className="fld"><span>Format</span><select className="inp" value={f.format} onChange={e => setF({ ...f, format: e.target.value })}><option>XLSX</option><option>CSV</option></select></label>
          {data.masked && <div className="ban info">Names, mobiles and addresses will be masked for your role.</div>}</>}
        {err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body><Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={go}>Start export</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function OpenApi({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/wms/open-api'); const [open, setOpen] = useState(false); const [f, setF] = useState<any>({ name: '', scope: 'ULB KPIs (all)', rate: 60 }); const [key, setKey] = useState(''); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Open API clients">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const create = async () => { setErr(''); try { const r = await api<any>('/admin/wms/open-api', { body: f }); setKey(r.key); reload() } catch (e: any) { setErr(e.message) } }
  const revoke = async (id: string) => { try { await api(`/admin/wms/open-api/${id}/revoke`, { body: {} }); toast.success('Key revoked'); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title="Open API clients" sub="Read-only API" actions={data.can_edit && <Button size="small" onClick={() => { setOpen(true); setKey(''); setF({ name: '', scope: 'ULB KPIs (all)', rate: 60 }) }}>New client</Button>}>
    <DataTable rows={data.clients} columns={[{ key: 'name', label: 'Client' }, { key: 'scope', label: 'Scope' }, { key: 'rate', label: 'Rate limit', render: (r: any) => `${r.rate}/min` }, { key: 'key_last4', label: 'Key', render: (r: any) => `••••${r.key_last4}` },
      { key: 'status', label: 'Status', text: (r: any) => r.status, render: (r: any) => <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Status v={r.status === 'active' ? 'active' : 'deactivated'} label={r.status === 'active' ? 'Active' : 'Revoked'} />{data.can_edit && r.status === 'active' && <Button size="small" variant="secondary" onClick={() => revoke(r.id)}>Revoke</Button>}</span> }]} />
    <h3 className="h" style={{ marginTop: 16 }}>Recent calls</h3>
    <DataTable rows={data.calls} rowKey={(r: any) => r.at + r.endpoint} columns={[{ key: 'at', label: 'Time', render: (r: any) => fmtTime(r.at) }, { key: 'client', label: 'Client' }, { key: 'endpoint', label: 'Endpoint', render: (r: any) => <span className="mono">{r.endpoint}</span> }, { key: 'code', label: 'Code', render: (r: any) => r.code === 429 ? '429 · rate limited' : r.code }, { key: 'ms', label: 'ms', render: (r: any) => r.ms ?? '—' }]} />
    <Drawer open={open} onOpenChange={setOpen}><Drawer.Content><Drawer.Header><Drawer.Title>New API client</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">{key ? <><div className="ban warn">Copy this key now. It is shown once.</div><code className="mono" style={{ wordBreak: 'break-all' }}>{key}</code><small className="subtle">Demo build: works only inside the mock.</small></> : <>
        <label className="fld"><span>Name</span><input className="inp" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="fld"><span>Scope</span><select className="inp" value={f.scope} onChange={e => setF({ ...f, scope: e.target.value })}>{['ULB KPIs (all)', 'Jhansi KPIs, alarms', 'Water quality (all)'].map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="fld"><span>Rate limit (calls/min)</span><input className="inp" inputMode="numeric" value={f.rate} onChange={e => setF({ ...f, rate: Number(e.target.value) })} /></label></>}
        {err && <div className="ban err" role="alert">{err}</div>}</Drawer.Body>
      <Drawer.Footer>{key ? <Drawer.Close asChild><Button size="small">Done</Button></Drawer.Close> : <><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={create}>Create and show key</Button></>}</Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

const FIELDS = ['Supply (MLD)', 'Supply hours', 'NRW %', 'Complaints by category', 'Open alarms', 'Tank minimum level', 'Energy kWh/m³']
/** WEB-M8-11 (EXP), analytics prompt v1.7 §7 (D-164): builder in five steps – data, measures, scope and period, visual,
 *  save and schedule. The preview uses the analytics API of the chosen topic; saving writes an audit row (demo). */
const B_TOPICS: Record<string, { label: string; fields: [string, string][]; nrw?: boolean }> = {
  overview: { label: 'Project overview', fields: [['siv', 'System input volume'], ['bac', 'Billed metered consumption'], ['pct', 'NRW %'], ['comp', 'Meter completeness'], ['hours', 'Supply hours'], ['sla', 'Complaints within SLA']] },
  balance: { label: 'Water balance and NRW', nrw: true, fields: [['siv', 'SIV by DMA'], ['pct', 'NRW % by DMA'], ['comp', 'Completeness by DMA'], ['mnf', 'MNF by DMA'], ['hours', 'Supply hours by DMA']] },
  service: { label: 'Service operations', fields: [['closed', 'Complaints closed by type'], ['in_sla', 'Within SLA by type']] },
  energy: { label: 'Energy (EXP)', fields: [['kwh', 'kWh by pump'], ['sec', 'kWh/m³ by pump'], ['hours', 'Run hours by pump']] },
}
export function ReportBuilder({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const { perms } = useSession()
  const [step, setStep] = useState(1); const [topic, setTopic] = useState('balance'); const [sel, setSel] = useState<string[]>(['pct']); const [period, setPeriod] = useState('30d'); const [vis, setVis] = useState<'bar' | 'table'>('bar')
  const [title, setTitle] = useState('Weekly NRW by DMA – Jhansi'); const [sch, setSch] = useState(false)
  const pv = useApi<any>(step >= 4 && data?.expansion ? `/admin/wms/analytics/${topic}?${uq}&period=${period}` : null, [step, topic, period, uq])
  if (!data) return <Page id={screen.id} title={<>Report builder <Exp /></>}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  if (!data.expansion) return <Page id={screen.id} title={<>Report builder <Exp /></>}><div className="ban info">The report builder is Phase 1 Expansion and is off for this ULB.</div></Page>
  const topics = Object.entries(B_TOPICS).filter(([, v]) => !(v.nrw && perms?.nrw === false)); const T = B_TOPICS[topic]
  const tog = (f: string) => setSel(sel.includes(f) ? sel.filter(x => x !== f) : [...sel, f])
  const d = pv.data; const rows: { label: string; vals: (number | null)[] }[] = !d ? [] : topic === 'balance' ? d.areas.map((r: any) => ({ label: r.code, vals: sel.map(k => r.metered === false && k === 'pct' ? null : r[k] ?? null) }))
    : topic === 'service' ? d.byType.map((r: any) => ({ label: r.type, vals: sel.map(k => r[k] ?? null) })) : topic === 'energy' ? (d.pumps || []).map((r: any) => ({ label: r.id, vals: sel.map(k => r[k] ?? null) }))
    : (d.rows || []).map((r: any) => ({ label: r.name, vals: sel.map(k => r[k] ?? null) }))
  const name = (k: string) => T.fields.find(f => f[0] === k)?.[1] || k
  const STEPS = ['Data', 'Measures', 'Scope and period', 'Visual and preview', 'Save and schedule']
  const save = () => { api('/admin/wms/audit/event', { method: 'POST', body: { action: 'report_builder.save', entity: 'report', detail: `${title}: ${T.label} · ${sel.map(name).join(', ')} · ${period}` } }).catch(() => {}); toast.success('Report saved (demo)', { description: `${title} · written to the audit trail` }) }
  return <Page id={screen.id} title={<>Report builder <Exp /></>} sub={`Expansion · ${data.ulb_name} · step ${step} of 5`} actions={<><Button size="small" variant="secondary" disabled={step === 1} onClick={() => setStep(step - 1)}>Back</Button>{step < 5 ? <Button size="small" disabled={step === 2 && !sel.length} onClick={() => setStep(step + 1)} data-testid="rb-next">Next</Button> : <Button size="small" disabled={!sel.length || !title.trim()} onClick={save} data-testid="rb-save">Save report</Button>}</>}>
    <ol className="an-steps" data-testid="rb-steps">{STEPS.map((l, i) => <li key={l} className={i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}><button className="lnk" onClick={() => setStep(i + 1)} disabled={i + 1 > step && !sel.length}>{i + 1}. {l}</button></li>)}</ol>
    <div className="card" style={{ padding: 16 }}>
      {step === 1 && <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: 8 }}><legend className="h">Which data?</legend>{topics.map(([k, v]) => <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}><input type="radio" name="rb-topic" checked={topic === k} onChange={() => { setTopic(k); setSel([v.fields[0][0]]) }} /> {v.label}</label>)}</fieldset>}
      {step === 2 && <fieldset style={{ border: 0, padding: 0, display: 'grid', gap: 8 }}><legend className="h">Measures</legend>{T.fields.map(([k, l]) => <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}><input type="checkbox" checked={sel.includes(k)} onChange={() => tog(k)} /> {l}</label>)}</fieldset>}
      {step === 3 && <div style={{ display: 'grid', gap: 12, maxWidth: 420 }}><dl className="kv"><dt>Scope</dt><dd>{data.ulb_name} (from the scope bar)</dd></dl>
        <label className="fld"><span>Period</span><select className="inp" value={period} onChange={e => setPeriod(e.target.value)}>{[['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['lastmonth', 'Last month'], ['quarter', 'This quarter']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label></div>}
      {step === 4 && <div style={{ display: 'grid', gap: 12 }}><label className="fld" style={{ maxWidth: 260 }}><span>Visual</span><select className="inp" value={vis} onChange={e => setVis(e.target.value as any)}><option value="bar">Bar list (first measure)</option><option value="table">Table</option></select></label>
        {!d ? (pv.error ? <div className="ban info">{pv.error.message}</div> : <Loading />) : vis === 'bar' ? <BarList title={`${name(sel[0])} · ${d.period.label}`} unit="" rows={rows.filter(r => r.vals[0] != null).map(r => ({ key: r.label, label: r.label, value: r.vals[0] as number }))} />
          : <table className="t" data-testid="rb-table"><thead><tr><th>{topic === 'balance' ? 'DMA' : topic === 'energy' ? 'Pump' : topic === 'service' ? 'Type' : 'ULB'}</th>{sel.map(k => <th key={k}>{name(k)}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.label}><td>{r.label}</td>{r.vals.map((v, i) => <td key={i}>{v == null ? 'Not measurable' : fmtNum(v, 1)}</td>)}</tr>)}</tbody></table>}
        {d && <small className="subtle">Data to {d.data_to}. Figures come from the same API as the Analytics pages.</small>}</div>}
      {step === 5 && <div style={{ display: 'grid', gap: 12, maxWidth: 520 }}><label className="fld"><span>Title</span><input className="inp" value={title} onChange={e => setTitle(e.target.value)} /></label>
        <dl className="kv"><dt>Data</dt><dd>{T.label}</dd><dt>Measures</dt><dd>{sel.map(name).join(', ')}</dd><dt>Period</dt><dd>{period}</dd><dt>Visual</dt><dd>{vis === 'bar' ? 'Bar list' : 'Table'}</dd></dl>
        <Button size="small" variant="secondary" onClick={() => setSch(true)} style={{ justifySelf: 'start' }}>Schedule a library report…</Button>
        <small className="subtle">Scheduled reports go to WMS users only; consumers never receive internal reports and no personal data is included.</small></div>}
    </div>
    {sch && <ScheduleDrawer code="RPT-08" onClose={() => setSch(false)} />}
  </Page>
}

