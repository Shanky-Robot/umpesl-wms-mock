// WEB-M8-03 report library · 04 runs · 05 export centre · 08 open API · 11 report builder (EXP) · 07 portal content (EXP).
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner, useUlbQ, ExpButton } from '../shr/kit'
import { LineChart } from '../shr/charts'
import { api } from '../../lib/api'
import { fmtDate, fmtTime, fmtNum } from '../../lib/format'
import type { Screen } from '../../spec/registry'

const short = (iso: string) => fmtDate(iso).slice(0, 5) + ' ' + fmtTime(iso)
const RST: Record<string, [string, string]> = { ready: ['ok', 'Ready'], draft: ['draft', 'Draft'], placeholder: ['stale', 'Placeholder'], expansion: ['onboarding', 'Expansion'], done: ['ok', 'Done'], failed: ['failed', 'Failed'], running: ['pending', 'Running'] }
const Exp = () => <span className="exptag">EXP</span>
const dl = (name: string) => toast.success(`${name} downloaded`, { description: 'Demo build: a sample file. Written to the audit trail.' })

export function ReportLibrary({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const [cat, setCat] = useState('')
  if (!data) return <Page id={screen.id} title="Reports">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const run = async (code: string) => { try { const r = await api<any>(`/admin/wms/report-runs?${uq}`, { body: { code } }); r.run.status === 'failed' ? toast.error(`${r.run.id} failed`, { description: r.run.note }) : toast.success(`${r.run.id} ready`, { description: r.run.file }); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title="Reports" sub={`${data.ulb_name} · ${data.data.length} templates`} actions={<><Button size="small" variant="secondary" onClick={() => nav('/reports/web-m8-04')}>Run history</Button><ExpButton label="Report builder" to="/reports/web-m8-11" /></>}>
    <DataTable search="Search report" rows={data.data.filter((r: any) => !cat || r.category === cat)} rowKey={(r: any) => r.code} onRow={(r: any) => nav(`/print/${r.preview}`)}
      toolbarExtra={<select className="inp" aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="">Category: all</option>{[...new Set(data.data.map((r: any) => r.category))].map((c: any) => <option key={c}>{c}</option>)}</select>}
      columns={[{ key: 'code', label: 'Code', render: (r: any) => <span className="mono">{r.code}</span> }, { key: 'name', label: 'Report' }, { key: 'schedule', label: 'Schedule' }, { key: 'latest', label: 'Latest', render: (r: any) => r.latest ? fmtDate(r.latest) : '—' },
        { key: 'status', label: 'Status', text: (r: any) => RST[r.status][1], render: (r: any) => <Status v={RST[r.status][0]} label={RST[r.status][1]} /> },
        { key: 'act', label: '', render: (r: any) => data.can_run && !['placeholder', 'expansion'].includes(r.status) ? <Button size="small" variant="secondary" onClick={e => { e.stopPropagation(); run(r.code) }}>Run now</Button> : null }]} />
    <div className="subtle" style={{ fontSize: 12 }}>Each report: title, scope, period, data time and generation time in IST, page numbers (TP-50). Download as PDF or Excel. Click a row for the preview.</div>
  </Page>
}

export function ReportRuns({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const [st, setSt] = useState('all')
  if (!data) return <Page id={screen.id} title="Report runs">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  return <Page id={screen.id} title="Report runs" sub={`${data.ulb_name} · last 30 days`}>
    <DataTable exportName="report-runs" search="Search" rows={data.runs.filter((r: any) => st === 'all' || r.status === st)} pills={[['all', 'All'], ['done', 'Done'], ['failed', 'Failed']].map(([v, l]) => ({ label: 'Status: ' + l, active: st === v, onClick: () => setSt(v) }))}
      columns={[{ key: 'id', label: 'Run', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'code', label: 'Report', text: (r: any) => `${r.code} ${r.name}`, render: (r: any) => `${r.code} ${r.name}` }, { key: 'period', label: 'Period' }, { key: 'started', label: 'Started', text: (r: any) => short(r.started), render: (r: any) => short(r.started) }, { key: 'by', label: 'By' },
        { key: 'file', label: 'File', render: (r: any) => r.file ? <button className="lnk" onClick={() => dl(`${r.id} (${r.file})`)}>{r.file}</button> : '—' }, { key: 'status', label: 'Status', text: (r: any) => r.status, render: (r: any) => <Status v={RST[r.status][0]} label={RST[r.status][1] + (r.note ? ' – ' + r.note.toLowerCase() : '')} /> }]} />
  </Page>
}

export function ExportCentre({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/exports?${uq}`, [uq]); const [open, setOpen] = useState<'' | 'one' | 'full'>(''); const [f, setF] = useState<any>({ source: 'Consumers', format: 'XLSX', filter: '' }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Export centre">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const go = async () => { setErr(''); try { const r = await api<any>(`/admin/wms/exports?${uq}`, { body: open === 'full' ? { full: true } : f }); toast.success(`${r.export.id} started`, { description: 'Runs in the background. Refresh to see progress.' }); setOpen(''); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Export centre" sub="Your exports · files kept 7 days" actions={<><Button size="small" variant="secondary" onClick={reload}>Refresh</Button>{data.can_full && <Button size="small" variant="secondary" onClick={() => setOpen('full')}>Full ULB export</Button>}<Button size="small" onClick={() => setOpen('one')}>New export</Button></>}>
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
export function ReportBuilder({ screen }: { screen: Screen }) {
  const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/reports?${uq}`, [uq]); const [sel, setSel] = useState<string[]>(['Supply hours']); const [title, setTitle] = useState('Weekly ops – Jhansi'); const [sched, setSched] = useState('Every Monday 08:00 IST')
  if (!data) return <Page id={screen.id} title={<>Report builder <Exp /></>}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  if (!data.expansion) return <Page id={screen.id} title={<>Report builder <Exp /></>}><div className="ban info">The report builder is Phase 1 Expansion and is off for this ULB.</div></Page>
  const tog = (f: string) => setSel(sel.includes(f) ? sel.filter(x => x !== f) : [...sel, f])
  return <Page id={screen.id} title={<>Report builder <Exp /></>} sub="Expansion · new report" actions={<><Button size="small" variant="secondary" onClick={() => toast.info('Preview', { description: `${title}: ${sel.join(', ')}` })}>Preview</Button><Button size="small" disabled={!sel.length || !title.trim()} onClick={() => toast.success('Report saved and scheduled', { description: `${sched} · email to staff only` })}>Save and schedule</Button></>}>
    <div className="g2">
      <div className="card" style={{ padding: 16 }}><h3 className="h">Fields</h3>{FIELDS.map(f => <label key={f} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}><input type="checkbox" checked={sel.includes(f)} onChange={() => tog(f)} /> {f}</label>)}</div>
      <div className="card" style={{ padding: 16 }}><h3 className="h">Layout</h3>
        <label className="fld"><span>Title</span><input className="inp" value={title} onChange={e => setTitle(e.target.value)} /></label>
        <dl className="kv"><dt>Scope</dt><dd>{data.ulb_name} · all DMAs</dd><dt>Period</dt><dd>Last week</dd></dl>
        {sel.includes('Supply hours') && <LineChart title="Supply hours by DMA" labels={['01', '02', '03', '05', '06', '07']} series={[{ name: 'Supply hours', values: [18, 17, 19, 16, 18, 17] }]} unit="h" zero />}
        <label className="fld"><span>Schedule</span><select className="inp" value={sched} onChange={e => setSched(e.target.value)}>{['Every Monday 08:00 IST', 'Daily 07:00 IST', '1st of month 09:00 IST'].map(s => <option key={s}>{s}</option>)}</select></label>
        <small className="subtle">Email goes to staff only; consumers never receive internal reports.</small></div>
    </div>
  </Page>
}

const PST: Record<string, [string, string]> = { published: ['live', 'Published'], draft: ['draft', 'Draft'], pending: ['pending', 'Waiting for approval'] }
export function PortalContent({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/portal-content?${uq}`, [uq]); const [open, setOpen] = useState(false); const [f, setF] = useState<any>({ title: '', type: 'Announcement', body_en: '', body_hi: '' }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title={<>Portal content <Exp /></>}>{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const create = async () => { setErr(''); try { await api(`/admin/wms/portal-content?${uq}`, { body: f }); toast.success('Draft saved'); setOpen(false); reload() } catch (e: any) { setErr(e.message) } }
  const submit = async (id: string) => { try { const r = await api<any>(`/admin/wms/portal-content/${id}/submit`, { body: {} }); toast.success('Submitted for approval', { description: r.approval_request.id }); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title={<>Portal content <Exp /></>} sub={`Expansion · ${data.ulb_name}`} actions={data.expansion && data.can_edit && <Button size="small" onClick={() => setOpen(true)}>New announcement</Button>}>
    {!data.expansion ? <div className="ban info">Portal content is Phase 1 Expansion and is off for this ULB.</div> : <DataTable rows={data.data} columns={[{ key: 'title', label: 'Item' }, { key: 'type', label: 'Type' }, { key: 'lang', label: 'Language' }, { key: 'publish', label: 'Publish', render: (r: any) => r.publish ? fmtDate(r.publish) : '—' },
      { key: 'status', label: 'Status', text: (r: any) => PST[r.status][1], render: (r: any) => <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Status v={PST[r.status][0]} label={PST[r.status][1]} />{r.status === 'draft' && data.can_edit && <Button size="small" variant="secondary" onClick={() => submit(r.id)}>Submit</Button>}{r.status === 'published' && <button className="lnk" onClick={() => nav('/portal')}>View on portal</button>}</span> }]} />}
    <Drawer open={open} onOpenChange={setOpen}><Drawer.Content><Drawer.Header><Drawer.Title>New announcement</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>Title</span><input className="inp" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></label>
        <label className="fld"><span>Type</span><select className="inp" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option>Announcement</option><option>Approved values</option></select></label>
        <label className="fld"><span>Text (Hindi)</span><textarea className="inp" lang="hi" rows={3} value={f.body_hi} onChange={e => setF({ ...f, body_hi: e.target.value })} /></label>
        <label className="fld"><span>Text (English)</span><textarea className="inp" rows={3} value={f.body_en} onChange={e => setF({ ...f, body_en: e.target.value })} /></label>
        <small className="subtle">A second person approves before it appears on the portal.</small>{err && <div className="ban err" role="alert">{err}</div>}
      </Drawer.Body><Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={create}>Save draft</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}
