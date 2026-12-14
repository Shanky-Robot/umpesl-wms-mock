// BA prompt v1.6 batch 5b: access-management screens on the mock API (/admin/v16/*, handlers/v16uam.ts).
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { fmtDate, fmtDateTime } from '../../lib/format'
import { download } from '../../spec/interactions'
import { Page, DataTable, Status, Kpi, Loading, ErrorBanner, useApi } from '../shr/kit'
import type { Screen } from '../../spec/registry'

const LV: Record<string, string> = { E: 'Create and edit', V: 'View', O: 'Export', '-': 'No access' }
const ROLE: Record<string, string> = { CR: 'Control Room', FE: 'Field Engineer', VW: 'Viewer', DE: 'Design Engineer' }
const pendingBanner = (id: string | null, nav: (to: string) => void) => id ? <div className="ban warn" style={{ margin: '12px 24px 0' }}>A change is waiting for approval: <button className="lnk" onClick={() => nav('/approvals')}>{id}</button>. Current values stay in force until then.</div> : undefined
const toISO = (ddmmyyyy: string) => { const m = ddmmyyyy.match(/^(\d{2})-(\d{2})-(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}T00:00:00+05:30` : '' }
const sentForApproval = (r: any) => toast.success('Sent for approval', { description: `${r.approval_request?.id || ''} · a second person must approve` })

/** WEB-M1-13 Custom role editor (CA-06). */
export function CustomRoleEditor({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/roles'); const nav = useNavigate()
  const [f, setF] = useState<any>(null); const [err, setErr] = useState<{ m: string; field?: string } | null>(null)
  if (!data) return <Page id={screen.id} title="Custom roles">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const start = (r?: any) => { setErr(null); setF(r ? { ...r, features: { ...r.features } } : { name: '', template: 'CR', effective: '', reason: '', features: { ...data.templates.CR } }) }
  const save = async (submit: boolean) => { setErr(null); try { const r = await api<any>('/admin/v16/roles', { method: 'POST', body: { ...f, submit } }); submit ? sentForApproval(r) : toast.success('Draft saved'); setF(null); reload() } catch (e: any) { setErr({ m: e.message, field: e.details?.field }) } }
  return <Page id={screen.id} title="Custom roles" sub="Start from a preset role and narrow or widen single features. Personal data is granted per user, never through a role. A new role needs a second approver."
    actions={data.can_edit && !f && <Button size="small" onClick={() => start()}>New custom role</Button>}>
    {f && <section className="card" style={{ padding: 16, marginBottom: 16 }} aria-label="Role editor">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 }}>
        <label className="fld"><span>Template (preset role)</span><select className="inp" value={f.template} disabled={!!f.id} onChange={e => setF({ ...f, template: e.target.value, features: { ...data.templates[e.target.value] } })}>{Object.keys(data.templates).map(k => <option key={k} value={k}>{ROLE[k]}</option>)}</select></label>
        <label className="fld"><span>Role name</span><input className="inp" aria-invalid={err?.field === 'name'} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. Night shift operator" /></label>
        <label className="fld"><span>Effective date (DD-MM-YYYY)</span><input className="inp" aria-invalid={err?.field === 'effective'} value={f.effective} onChange={e => setF({ ...f, effective: e.target.value })} placeholder="05-01-2027" /></label>
        <label className="fld"><span>Reason</span><input className="inp" aria-invalid={err?.field === 'reason'} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></label>
      </div>
      <table className="t" style={{ marginTop: 12 }}><thead><tr><th>Feature</th><th>Template</th><th>This role</th></tr></thead><tbody>
        {(data.features as [string, string][]).map(([k, l]) => <tr key={k} data-key={k}><td>{l}</td><td>{LV[data.templates[f.template][k]]}</td><td>
          <select className="inp" aria-label={`${l} for this role`} aria-invalid={err?.field === k} value={f.features[k]} onChange={e => setF({ ...f, features: { ...f.features, [k]: e.target.value } })}>{Object.entries(LV).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          {f.features[k] !== data.templates[f.template][k] && <span className="bdg b-orange" style={{ marginLeft: 6 }}>Changed</span>}</td></tr>)}</tbody></table>
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err.m}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}><button className="btn btn-secondary" onClick={() => setF(null)}>Cancel</button><button className="btn btn-secondary" onClick={() => save(false)}>Save draft</button><Button size="small" onClick={() => save(true)}>Submit for approval</Button></div>
    </section>}
    <DataTable rows={data.data} empty="No custom roles yet." onRow={(r: any) => data.can_edit && r.state === 'draft' && start(r)} columns={[{ key: 'id', label: 'ID' }, { key: 'name', label: 'Role' }, { key: 'template', label: 'Based on', render: (r: any) => ROLE[r.template] }, { key: 'effective', label: 'Effective' },
      { key: 'state', label: 'State', render: (r: any) => <Status v={r.state === 'pending' ? 'pending' : r.state === 'active' ? 'active' : 'draft'} /> }, { key: 'by', label: 'Made by' }]} />
    <p className="subtle" style={{ fontSize: 12 }}>Preset roles are on <button className="lnk" onClick={() => nav('/settings/roles')}>Roles</button>. A Viewer-based role can never see NRW (AR-05).</p>
  </Page>
}

/** WEB-M1-16 Approval rules (M1-12, CA-11). */
export function ApprovalRules({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/approval-rules'); const nav = useNavigate(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState('')
  useEffect(() => { if (data) setRows(null) }, [data])
  if (!data) return <Page id={screen.id} title="Approval rules">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const cur = rows || data.data; const edit = data.can_edit && !data.pending; const changed = !!rows && JSON.stringify(rows) !== JSON.stringify(data.data)
  const upd = (k: string, p: any) => setRows(cur.map((r: any) => r.key === k ? { ...r, ...p } : r))
  const submit = async () => { setErr(''); try { sentForApproval(await api<any>('/admin/v16/approval-rules', { method: 'PUT', body: { rules: cur } })); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Approval rules" sub="Which changes need a second person (maker-checker), who may approve, and how long a request waits before it expires."
    actions={edit && <Button size="small" disabled={!changed} onClick={submit}>Submit for approval</Button>} banner={pendingBanner(data.pending, nav)}>
    <DataTable rows={cur} rowKey={(r: any) => r.key} columns={[{ key: 'action', label: 'Action' },
      { key: 'needs', label: 'Needs second approver', render: (r: any) => <label className="tg"><input type="checkbox" role="switch" aria-label={`${r.action} needs second approver`} checked={r.needs} disabled={!edit || r.key === 'role_perm'} onChange={() => upd(r.key, { needs: !r.needs, hold_days: !r.needs ? (r.hold_days || 3) : null })} /> {r.key === 'role_perm' ? 'Always' : r.needs ? 'Yes' : 'No'}</label> },
      { key: 'roles', label: 'Approver roles' }, { key: 'scope', label: 'Scope' },
      { key: 'hold_days', label: 'Hold limit (days)', render: (r: any) => r.needs ? (edit ? <input className="inp" type="number" min={1} max={30} style={{ width: 70 }} aria-label={`${r.action} hold limit`} value={r.hold_days ?? ''} onChange={e => upd(r.key, { hold_days: e.target.value === '' ? null : +e.target.value })} /> : r.hold_days) : '—' }]} />
    {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    <p className="subtle" style={{ fontSize: 12 }}>The maker can never approve their own change. A request still pending at its hold limit expires (default 72 h, or a custom duration or date, OP-14).</p>
  </Page>
}

/** WEB-M1-18 Login and session policy (CA-05, TP-03). */
export function SessionPolicy({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/session-policy'); const nav = useNavigate(); const [p, setP] = useState<any>(null); const [err, setErr] = useState<{ m: string; field?: string } | null>(null)
  useEffect(() => { if (data) setP(null) }, [data])
  if (!data) return <Page id={screen.id} title="Login and session policy">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const cur = p || data.policy; const edit = data.can_edit && !data.pending
  const num = (k: string, l: string, unit = '') => <label className="fld"><span>{l}{unit && ` (${unit})`}</span>{edit ? <input className="inp" type="number" aria-invalid={err?.field === k} value={cur[k]} onChange={e => setP({ ...cur, [k]: e.target.value === '' ? '' : +e.target.value })} /> : <b>{cur[k]}</b>}</label>
  const submit = async () => { setErr(null); try { sentForApproval(await api<any>('/admin/v16/session-policy', { method: 'PUT', body: { policy: cur } })); reload() } catch (e: any) { setErr({ m: e.message, field: e.details?.field }) } }
  return <Page id={screen.id} title="Login and session policy" sub="Password rules, lock-out, idle timeout, sign-in methods and IP allow-list. Changes need a second approver."
    actions={edit && <Button size="small" disabled={!p} onClick={submit}>Submit for approval</Button>} banner={pendingBanner(data.pending, nav)}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12, maxWidth: 900 }}>
      {num('min_len', 'Minimum password length')}{num('expiry_days', 'Password expiry', 'days')}{num('lock_after', 'Lock after failed attempts')}{num('lock_min', 'Lock duration', 'minutes')}{num('reset_min', 'Reset-link validity', 'minutes')}{num('idle_min', 'Idle timeout', 'minutes')}
      <label className="fld"><span>Complexity</span><b>{cur.complexity}</b></label><label className="fld"><span>OTP</span><b>{cur.otp}</b></label><label className="fld"><span>Sessions</span><b>{cur.sessions}</b></label>
      <label className="fld"><span>Sign-in methods</span><b>{cur.methods}</b>{!data.sms && <small className="subtle">Phone + OTP is off: SMS provider not configured.</small>}</label><label className="fld"><span>Two-factor required for</span><b>{cur.twofa}</b></label>
    </div>
    <h2 className="hub-h" style={{ marginTop: 20 }}>IP allow-list</h2>
    <DataTable rows={cur.ip.map((r: any, i: number) => ({ ...r, i }))} rowKey={(r: any) => String(r.i)} empty="No IP rules: sign-in from any address." toolbarExtra={edit && <button className="btn btn-secondary" onClick={() => setP({ ...cur, ip: [...cur.ip, { applies: 'Role: Field Engineer', ranges: '' }] })}>Add rule</button>}
      columns={[{ key: 'applies', label: 'Applies to', render: (r: any) => edit ? <input className="inp" aria-label="Applies to" value={r.applies} onChange={e => setP({ ...cur, ip: cur.ip.map((x: any, j: number) => j === r.i ? { ...x, applies: e.target.value } : x) })} /> : r.applies },
        { key: 'ranges', label: 'Ranges (CIDR)', render: (r: any) => edit ? <input className="inp" aria-label="IP ranges" aria-invalid={err?.field === 'ip'} value={r.ranges} placeholder="10.20.0.0/16" onChange={e => setP({ ...cur, ip: cur.ip.map((x: any, j: number) => j === r.i ? { ...x, ranges: e.target.value } : x) })} /> : r.ranges },
        { key: 'x', label: '', render: (r: any) => edit && <button className="lnk" onClick={() => setP({ ...cur, ip: cur.ip.filter((_: any, j: number) => j !== r.i) })}>Remove</button> }]} />
    {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err.m}</div>}
  </Page>
}

/** WEB-M1-15 Temporary access to another ULB (M1-06). */
export function TempAccess({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/temp-access'); const [f, setF] = useState<any>(null); const [err, setErr] = useState<{ m: string; field?: string } | null>(null)
  if (!data) return <Page id={screen.id} title="Temporary ULB access">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const who = data.users.find((u: any) => u.id === f?.user_id); const rightsFor = (r?: string) => r === 'CR' ? ['View', 'Acknowledge alarms', 'Export'] : ['View']
  const grant = async () => { setErr(null); try { const r = await api<any>('/admin/v16/temp-access', { method: 'POST', body: { ...f, from: toISO(f.from), to: toISO(f.to) } }); toast.success(r.message, { description: r.id }); setF(null); reload() } catch (e: any) { setErr({ m: e.message, field: e.details?.field }) } }
  const revoke = async (id: string) => { try { await api(`/admin/v16/temp-access/${id}/revoke`, { method: 'POST' }); toast.success('Access revoked'); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title="Temporary ULB access" sub="Let a user cover another ULB for a few days. Rights follow the user's role and can be narrowed, never widened. Access ends by itself on the end date (M1-06)."
    actions={data.can_edit && !f && <Button size="small" onClick={() => { setErr(null); setF({ user_id: data.users[0]?.id || '', ulb: '', rights: ['View'], from: '', to: '', reason: '' }) }}>Grant access</Button>}>
    {f && <section className="card" style={{ padding: 16, marginBottom: 16 }} aria-label="Grant temporary access"><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 12 }}>
      <label className="fld"><span>User</span><select className="inp" value={f.user_id} onChange={e => setF({ ...f, user_id: e.target.value, ulb: '', rights: ['View'] })}>{data.users.map((u: any) => <option key={u.id} value={u.id}>{u.name} · {ROLE[u.role] || u.role}</option>)}</select></label>
      <label className="fld"><span>ULB (outside the user's scope)</span><select className="inp" aria-invalid={err?.field === 'ulb'} value={f.ulb} onChange={e => setF({ ...f, ulb: e.target.value })}><option value="">Choose…</option>{data.ulbs.filter((u: any) => !who?.scope.includes(u.id)).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label className="fld"><span>Start (DD-MM-YYYY)</span><input className="inp" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} placeholder="15-12-2026" /></label>
      <label className="fld"><span>End (DD-MM-YYYY)</span><input className="inp" aria-invalid={err?.field === 'to'} value={f.to} onChange={e => setF({ ...f, to: e.target.value })} placeholder="22-12-2026" /></label>
      <fieldset className="fld" style={{ border: 0, padding: 0 }}><span>Rights</span>{rightsFor(who?.role).map(r => <label key={r} style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={f.rights.includes(r)} onChange={e => setF({ ...f, rights: e.target.checked ? [...f.rights, r] : f.rights.filter((x: string) => x !== r) })} /> {r}</label>)}</fieldset>
      <label className="fld"><span>Reason</span><input className="inp" aria-invalid={err?.field === 'reason'} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="Cover for operator on leave" /></label></div>
      {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err.m}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}><button className="btn btn-secondary" onClick={() => setF(null)}>Cancel</button><Button size="small" onClick={grant}>Grant access</Button></div></section>}
    <DataTable rows={data.data} empty="No temporary access granted." columns={[{ key: 'id', label: 'ID' }, { key: 'user', label: 'User' }, { key: 'ulb_name', label: 'ULB' }, { key: 'rights', label: 'Rights', render: (r: any) => r.rights.join(', ') },
      { key: 'from', label: 'From', render: (r: any) => fmtDate(r.from) }, { key: 'to', label: 'Until', render: (r: any) => fmtDate(r.to) }, { key: 'state', label: 'State', render: (r: any) => <Status v={r.state} /> },
      { key: 'x', label: '', render: (r: any) => data.can_edit && r.state === 'active' && <button className="lnk" onClick={() => revoke(r.id)}>Revoke</button> }]} />
  </Page>
}

/** WEB-M1-37 Consumer fields (M1-07, TP-35). */
export function ConsumerFields({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/consumer-fields'); const [add, setAdd] = useState<any>(null); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Consumer fields">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const op = async (b: any) => { setErr(''); try { await api('/admin/v16/consumer-fields', { method: 'PUT', body: b }); if (b.op === 'add') { toast.success('Field added'); setAdd(null) } reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Consumer fields" sub="Fields on the consumer record and in the upload template. System fields stay first and are always mandatory."
    actions={data.can_edit && !add && <Button size="small" onClick={() => setAdd({ label: '', type: 'Text', mandatory: false, options: '' })}>Add field</Button>}>
    {add && <section className="card" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }} aria-label="Add field">
      <label className="fld"><span>Name</span><input className="inp" value={add.label} onChange={e => setAdd({ ...add, label: e.target.value })} /></label>
      <label className="fld"><span>Type</span><select className="inp" value={add.type} onChange={e => setAdd({ ...add, type: e.target.value })}>{['Text', 'Number', 'List', 'Date'].map(t => <option key={t}>{t}</option>)}</select></label>
      {add.type === 'List' && <label className="fld"><span>Options (comma separated)</span><input className="inp" value={add.options} onChange={e => setAdd({ ...add, options: e.target.value })} /></label>}
      <label style={{ display: 'flex', gap: 6 }}><input type="checkbox" checked={add.mandatory} onChange={e => setAdd({ ...add, mandatory: e.target.checked })} /> Mandatory</label>
      <button className="btn btn-secondary" onClick={() => setAdd(null)}>Cancel</button><Button size="small" onClick={() => op({ op: 'add', field: add })}>Save field</Button></section>}
    {err && <div className="ban err" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
    <DataTable rows={data.data} rowKey={(r: any) => r.key} columns={[{ key: 'label', label: 'Field', render: (r: any) => <>{r.label}{r.system && <span className="bdg b-grey" style={{ marginLeft: 6 }}>System</span>}</> }, { key: 'type', label: 'Type', render: (r: any) => r.type + (r.options ? ` · ${r.options}` : '') },
      { key: 'mandatory', label: 'Mandatory', render: (r: any) => <label className="tg"><input type="checkbox" role="switch" aria-label={`${r.label} mandatory`} checked={r.mandatory} disabled={!data.can_edit || r.system} onChange={() => op({ op: 'mandatory', key: r.key })} /> {r.mandatory ? 'Yes' : 'No'}</label> },
      { key: 'shown', label: 'Shown', render: (r: any) => <label className="tg"><input type="checkbox" role="switch" aria-label={`${r.label} shown`} checked={r.shown} disabled={!data.can_edit || r.system} onChange={() => op({ op: 'shown', key: r.key })} /> {r.shown ? 'Yes' : 'No'}</label> },
      { key: 'mv', label: 'Order', render: (r: any) => { const i = data.data.indexOf(r); const first = i === 0 || data.data[i - 1].system; const last = i === data.data.length - 1
        return data.can_edit && !r.system && <span style={{ display: 'flex', gap: 8 }}>{!first && <button className="lnk" aria-label={`Move ${r.label} up`} onClick={() => op({ op: 'move', key: r.key, dir: 'up' })}>Up</button>}{!last && <button className="lnk" aria-label={`Move ${r.label} down`} onClick={() => op({ op: 'move', key: r.key, dir: 'down' })}>Down</button>}</span> } }]} />
  </Page>
}

/** WEB-M1-34 Consumer master upload (M1-07, TP-35, AR-10). */
export function ConsumerUpload({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/consumer-upload'); const [file, setFile] = useState('consumers_jhansi.xlsx'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (!data) return <Page id={screen.id} title="Upload consumer master">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const last = data.data[0]
  const check = async () => { setErr(''); setBusy(true); try { await api('/admin/v16/consumer-upload', { method: 'POST', body: { file, rows: 12480 } }); reload() } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  const commit = async () => { try { const r = await api<any>(`/admin/v16/consumer-upload/${last.id}/commit`, { method: 'POST' }); toast.success('Committed', { description: r.message }); reload() } catch (e: any) { toast.error(e.message) } }
  const template = () => download('consumer_master_template.csv', data.fields.map((f: any) => f.label + (f.mandatory ? ' *' : '')).join(',') + '\n', 'text/csv')
  const rejected = () => download(`${last.id}_rejected_rows.csv`, 'Row,Consumer ID,Error\n' + last.errors.map((e: any) => `${e.row},${e.id},"${e.error}"`).join('\n'), 'text/csv')
  return <Page id={screen.id} title="Upload consumer master" sub="Fill the template, upload, check, then commit the valid rows. Duplicates go to a review queue. Identity documents (KYC) are never stored in the WMS (AR-10)."
    actions={<button className="btn btn-secondary" onClick={template}>Download template</button>}>
    {data.can_edit ? <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginBottom: 12 }}><label className="fld"><span>File (.xlsx or .csv)</span><input className="inp" value={file} onChange={e => setFile(e.target.value)} style={{ width: 280 }} /></label><Button size="small" variant={last?.state === 'checked' ? 'secondary' : 'primary'} disabled={busy} onClick={check}>Upload and check</Button></div>
      : <div className="ban info" style={{ marginBottom: 12 }}>View only. ULB Admins and above upload the consumer master.</div>}
    {err && <div className="ban err" role="alert" style={{ marginBottom: 8 }}>{err}</div>}
    {last && <section className="card" style={{ padding: 16, marginBottom: 16 }}>
      <b>{last.file} · {last.rows.toLocaleString('en-IN')} rows</b> <Status v={last.state === 'committed' ? 'done' : 'pending'} label={last.state === 'committed' ? 'Committed' : 'Checked, not committed'} />
      <div className="kpis" style={{ marginTop: 12 }}><Kpi label="Valid" value={last.valid.toLocaleString('en-IN')} /><Kpi label="Rejected" value={last.rejected} /><Kpi label="Duplicate IDs (review queue)" value={last.dups} /></div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><button className="btn btn-secondary" onClick={rejected}>Download rejected rows</button>{data.can_edit && last.state === 'checked' && <Button size="small" onClick={commit}>Commit valid rows</Button>}</div>
      <h2 className="hub-h" style={{ marginTop: 16 }}>Rejected rows</h2>
      <DataTable rows={last.errors} rowKey={(r: any) => String(r.row)} pageSize={6} columns={[{ key: 'row', label: 'Row' }, { key: 'id', label: 'Consumer ID' }, { key: 'error', label: 'Error', wrap: true } as any]} /></section>}
    <DataTable rows={data.data} empty="No uploads yet." columns={[{ key: 'id', label: 'Upload' }, { key: 'file', label: 'File' }, { key: 'at', label: 'When', render: (r: any) => fmtDateTime(r.at) }, { key: 'by', label: 'By' }, { key: 'valid', label: 'Valid' }, { key: 'state', label: 'State', render: (r: any) => <Status v={r.state === 'committed' ? 'done' : 'pending'} label={r.state} /> }]} />
  </Page>
}

/** WEB-M1-39 Expansion ULB onboarding status (TP-55, M1-19). */
export function ExpansionStatus({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/v16/expansion'); const nav = useNavigate()
  if (!data) return <Page id={screen.id} title="Expansion ULB onboarding">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const live = async (id: string, on: boolean) => { try { await api(`/admin/v16/expansion/${id}/live`, { method: 'POST', body: { live: on } }); toast.success(on ? 'Data live: alarms, notifications and KPIs now run for this ULB' : 'Data live off'); reload() } catch (e: any) { toast.error('Not yet', { description: e.message }) } }
  const cell = (ok: boolean, v: string) => <span title={ok ? 'Done' : 'Open'}><span aria-hidden="true">{ok ? '✓ ' : '◐ '}</span>{v}</span>
  return <Page id={screen.id} title="Expansion ULB onboarding" sub={`Expansion · ${data.planned} ULBs in your scope. Data goes live only when every Section 11 gate is done (TP-55, M1-19).`}
    actions={<button className="btn btn-secondary" onClick={() => nav('/settings/projects')}>Open project wizard</button>}>
    <DataTable rows={data.data} empty="No Expansion ULBs in your scope." columns={[{ key: 'name', label: 'ULB' },
      { key: 'boundary', label: 'Boundary + DMAs', render: (r: any) => cell(r.gates[0][1], r.boundary) }, { key: 'consumers', label: 'Consumers', render: (r: any) => cell(r.gates[1][1], r.consumers) },
      { key: 'meters', label: 'Meters', render: (r: any) => cell(r.gates[2][1], r.meters) }, { key: 'scada', label: 'SCADA', render: (r: any) => cell(r.gates[3][1], r.scada) }, { key: 'gis', label: 'GIS (Section 11)', render: (r: any) => cell(r.gates[4][1], r.gis) },
      { key: 'live', label: 'Data live', render: (r: any) => <label className="tg"><input type="checkbox" role="switch" aria-label={`${r.name} data live`} checked={r.live} disabled={!data.can_edit} onChange={() => live(r.id, !r.live)} /> {r.live ? `Live from ${fmtDate(r.live_from)}` : 'Off'}</label> }]} />
  </Page>
}
