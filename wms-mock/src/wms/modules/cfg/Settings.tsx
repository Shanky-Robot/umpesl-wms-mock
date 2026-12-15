// WEB-CA-01 configuration home · 02 UI text · 03 notification templates · 04 lookups · 05 feature toggles · 06 rules · 07 thresholds · 08 export and history.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Drawer, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner, useUlbQ } from '../shr/kit'
import { api } from '../../lib/api'
import { fmtDate, fmtTime } from '../../lib/format'
import { download } from '../../spec/interactions'
import type { Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'

const ROLE_NAME: Record<string, string> = { SA: 'Super Admin', PA: 'Project Admin', UA: 'ULB Admin', DE: 'Design Engineer', MG: 'Management' }
const short = (iso: string) => fmtDate(iso) + ' ' + fmtTime(iso)

export function ConfigHome({ screen }: { screen: Screen }) {
  // BA prompt v1.6 §6: one Settings hub. Cards grouped by category with search, last change, pending approvals, who can change
  // it and requirement chips. Cards the role cannot open stay visible but locked, with the reason.
  const nav = useNavigate(); const { data, error, reload } = useApi<any>('/admin/config/hub'); const [q, setQ] = useState('')
  // Feedback 15-12 item 8 (D-117): categories first, one open at a time, so every category is reachable without scrolling.
  const [open, setOpenS] = useState<string | null>(() => sessionStorage.getItem('wms-hub-open'))
  const setOpen = (g: string | null) => { setOpenS(g); g ? sessionStorage.setItem('wms-hub-open', g) : sessionStorage.removeItem('wms-hub-open') }
  if (!data) return <Page id={screen.id} title="Settings">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const t = q.trim().toLowerCase(); const rows = (data.data as any[]).filter(r => !t || (r.title + ' ' + r.desc + ' ' + r.reqs + ' ' + r.group).toLowerCase().includes(t))
  const groups = [...new Set(rows.map(r => r.group))]
  return <Page id={screen.id} title="Settings" sub={`${data.data.length} settings areas · your role: ${ROLE_NAME[data.role] || data.role}`}>
    <div className="dt-tb" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '0 0 12px' }}>
      <span className="dt-search"><input className="inp" aria-label="Search settings" placeholder="Search settings" value={q} onChange={e => setQ(e.target.value)} /></span>
      <span style={{ flex: 1 }} /><span className="subtle" style={{ fontSize: 12 }}>{groups.length} categories · {rows.length} areas · {rows.reduce((n, r) => n + r.pending, 0)} waiting for approval</span></div>
    {!rows.length && <div className="dempty">No settings match “{q}”. <button className="lnk" onClick={() => setQ('')}>Clear search</button></div>}
    <div className="hub-acc">{groups.map(g => { const rs = rows.filter(r => r.group === g); const isOpen = !!t || open === g; const pend = rs.reduce((n, r) => n + r.pending, 0); const locked = rs.filter(r => !r.open).length
      return <section key={g} className={'hub-grp' + (isOpen ? ' is-open' : '')} aria-labelledby={'hg-' + g}>
      <h2 className="hub-h"><button id={'hg-' + g} className="hub-hb" aria-expanded={isOpen} aria-controls={'hp-' + g} data-testid={'hub-cat-' + g} onClick={() => setOpen(isOpen && !t ? null : g)}>
        <span className="hub-chev" aria-hidden>›</span><span className="hub-name">{g}</span>
        <span className="hub-meta">{rs.length} {rs.length === 1 ? 'area' : 'areas'}{pend > 0 && <span className="bdg b-orange">{pend} pending</span>}{locked > 0 && <span className="bdg b-grey" title="Areas your role cannot open">{locked} locked</span>}</span>
        <span className="hub-peek subtle">{rs.slice(0, 3).map(r => r.title).join(' · ')}{rs.length > 3 ? ' …' : ''}</span></button></h2>
      <div id={'hp-' + g} role="region" aria-labelledby={'hg-' + g} hidden={!isOpen} className="cfg-grid">{[...rs].sort((x, y) => Number(y.open) - Number(x.open)).map(r => <button key={r.key + r.title} data-testid={'hub-' + r.key} className={'card cfg-card' + (r.open ? '' : ' locked')} aria-disabled={!r.open}
        title={r.open ? undefined : 'Your role cannot open this area. Ask a Project Admin.'} onClick={() => r.open && nav(r.route)}>
        <b>{r.title}{!r.open && <span className="bdg b-grey" style={{ marginLeft: 6 }}>Locked</span>}{r.pending > 0 && <span className="bdg b-orange" style={{ marginLeft: 6 }}>{r.pending} pending</span>}</b>
        <span className="subtle">{r.desc}</span>
        <small>Who can change: {r.who}{r.open && r.level === 'V' ? ' · view only for you' : ''}</small>
        <small className="subtle">{r.last ? `Last change ${short(r.last.at)} by ${r.last.actor}` : 'No changes yet'}</small>
        <span className="req-chips">{String(r.reqs).split(' ').filter(Boolean).map((id: string) => <span key={id} className="req-chip">{id}</span>)}</span>
      </button>)}</div></section> })}</div>
  </Page>
}

export function Thresholds({ screen }: { screen: Screen }) {
  // BA prompt v1.6 §6 (CA-14, W-10): every PRD 15.2 default (Appendix B) by group, with its default and source, who
  // changes it, Reset to default, and the ULB override chip. Changes go through maker-checker.
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/config/thresholds?${uq}`, [uq]); const [scope, setScope] = useState<'ulb' | 'project'>('ulb'); const [vals, setVals] = useState<Record<string, any>>({}); const [err, setErr] = useState(''); const [q, setQ] = useState('')
  const { perms } = useSession()
  useEffect(() => { if (data) { setScope(data.can_ulb && !data.can_project ? 'ulb' : scope); setVals({}) } }, [data])
  if (!data) return <Page id={screen.id} title="Thresholds, units and rates">{error ? <ErrorBanner e={error} onRetry={reload} /> : <Loading />}</Page>
  const editable = !data.pending && (scope === 'project' ? data.can_project : data.can_ulb)
  const mayEdit = (r: any) => editable && (scope === 'project' || r.ulb_ok !== false) && (r.who || 'SA, PA, UA').replace(/\(own ULB\)/g, '').split(/[,\s]+/).includes(perms?.role) || (!!(perms as any)?.settings_grant && scope === 'ulb')
  const submit = async () => { setErr(''); try { const r = await api<any>(`/admin/config/thresholds?${uq}`, { method: 'PUT', body: { scope, values: vals } }); toast.success('Sent for approval', { description: `${r.approval_request.id} · applies from the next calculation once approved` }); reload() } catch (e: any) { setErr(e.message) } }
  const cur = (r: any) => scope === 'project' ? r.project : r.ulb_value
  const reset = (r: any) => setVals({ ...vals, [r.key]: scope === 'project' ? (r.def ?? '') : '' })
  const cell = (r: any) => { const v = vals[r.key] !== undefined ? vals[r.key] : (cur(r) ?? '')
    return mayEdit(r) ? <input className="inp" aria-label={`${r.label} ${scope === 'project' ? 'project default' : data.ulb_name}`} style={{ width: r.kind === 'text' ? 220 : 80 }} value={v} placeholder={scope === 'ulb' ? 'project value' : ''} onChange={e => setVals({ ...vals, [r.key]: e.target.value })} /> : (cur(r) ?? '—') }
  const t = q.trim().toLowerCase(); const rows = (data.rows as any[]).filter(r => !t || (r.label + ' ' + r.source + ' ' + (r.group || '')).toLowerCase().includes(t))
  const groups = [...new Set(rows.map(r => r.group || 'Other'))]
  const isOverride = (r: any) => r.ulb_value !== null && r.ulb_value !== undefined && String(r.ulb_value) !== String(r.project ?? '')
  const isChanged = (r: any) => r.def !== undefined && r.def !== null && String(r.project ?? '') !== String(r.def)
  return <Page id={screen.id} title="Thresholds, units and rates" sub={`Every PRD 15.2 default · project values with ${data.ulb_name} overrides`} actions={editable && <Button size="small" disabled={!Object.keys(vals).length} onClick={submit}>Submit for approval</Button>}
    banner={data.pending ? <div className="ban warn" style={{ margin: '12px 24px 0' }}>A change is waiting for approval: <button className="lnk" onClick={() => nav('/approvals')}>{data.pending}</button>. Current values stay in force until then.</div> : undefined}>
    <div className="dt-tb" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '0 0 8px' }}>
      <span className="dt-search"><input className="inp" aria-label="Search settings" placeholder="Search settings" value={q} onChange={e => setQ(e.target.value)} /></span>
      {(data.can_project && data.can_ulb) && (['ulb', 'project'] as const).map(s => <button key={s} className={'fpill ' + (scope === s ? 'on' : '')} aria-pressed={scope === s} onClick={() => { setScope(s); setVals({}) }}>Edit: {s === 'ulb' ? `${data.ulb_name} overrides` : 'Project values'}</button>)}
      <span style={{ flex: 1 }} /><span className="subtle" style={{ fontSize: 12 }}>{data.rows.length} settings · {Object.keys(vals).length} changed</span></div>
    <div className="dt-scroll th-wrap"><table className="t th-table"><thead><tr><th>Setting</th><th>PRD default</th><th>Project</th><th>{data.ulb_name}</th><th>In force</th><th>Unit</th><th>Who changes it</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{groups.map(g => [<tr key={'g-' + g} className="th-grp"><th colSpan={8} scope="colgroup">{g}</th></tr>, ...rows.filter(r => (r.group || 'Other') === g).map((r: any) => <tr key={r.key} data-key={r.key}>
        <td>{r.label}<div className="subtle" style={{ fontSize: 12 }}>{r.source}</div></td>
        <td>{r.def ?? '—'}</td>
        <td>{scope === 'project' ? cell(r) : (r.project ?? '—')}{isChanged(r) && <span className="bdg b-orange" title="Differs from the PRD 15.2 default" style={{ marginLeft: 6 }}>Changed</span>}</td>
        <td>{r.ulb_ok === false ? <span className="subtle" title="Set for the whole project (no ULB override)">Project only</span> : <>{scope === 'ulb' ? cell(r) : (r.ulb_value ?? '—')}{isOverride(r) && <span className="bdg b-blue" title={`Project value: ${r.project ?? '—'}`} style={{ marginLeft: 6 }}>Overrides project default</span>}</>}</td>
        <td>{r.effective ?? '—'}</td><td>{r.unit}</td><td className="subtle">{r.who || 'SA, PA, UA'}</td>
        <td>{mayEdit(r) && <button className="lnk" onClick={() => reset(r)} aria-label={`Reset ${r.label} to default`}>{scope === 'project' ? 'Reset to default' : 'Use project value'}</button>}</td></tr>)])}</tbody></table></div>
    {err && <div className="ban err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>Changes go through maker-checker (SHR-08) and apply from the next calculation. NRW target feeds water balance; loss cost rate feeds loss value; energy tariff feeds energy cost. An empty ULB cell uses the project value. Use History for before and after values.</div>
  </Page>
}

export function UiText({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/config/ui-text'); const [ed, setEd] = useState<Record<string, any>>({}); const [ch, setCh] = useState(''); const [missing, setMissing] = useState(false); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="UI text and labels">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const save = async () => { setErr(''); try { const rows = data.data.map((r: any) => ({ ...r, ...(ed[r.key] || {}) })); const r = await api<any>('/admin/config/ui-text', { method: 'PUT', body: { data: rows } }); toast.success(`${r.saved} string(s) saved`, { description: 'Live on the next screen load; no code release.' }); setEd({}); reload() } catch (e: any) { setErr(e.message) } }
  const rows = data.data.filter((r: any) => (!ch || r.channel.includes(ch)) && (!missing || !r.hi))
  return <Page id={screen.id} title="UI text and labels" sub={`Project: UMPESL AMRUT 2.0 · ${data.data.length} of ${data.total_claimed.toLocaleString('en-IN')} strings seeded · Hindi ${data.hindi_pct} % filled`}
    actions={data.can_edit && <><Button size="small" variant="secondary" onClick={() => toast.info('Import XLSX', { description: 'Columns: key, English, Hindi. Demo build: no file is read.' })}>Import XLSX</Button><Button size="small" variant="secondary" onClick={() => download('ui-text.csv', 'key,en,hi\n' + data.data.map((r: any) => `${r.key},"${r.en}","${r.hi || ''}"`).join('\n'))}>Export</Button><Button size="small" disabled={!Object.keys(ed).length} onClick={save}>Save</Button></>}>
    <DataTable search="Search key or text" rows={rows} rowKey={(r: any) => r.key} pills={[{ label: 'Missing Hindi', active: missing, onClick: () => setMissing(!missing) }]}
      toolbarExtra={<select className="inp" aria-label="Channel" value={ch} onChange={e => setCh(e.target.value)}><option value="">Channel: all</option>{['Consumer app', 'Portal', 'Operator app', 'All'].map(c => <option key={c}>{c}</option>)}</select>}
      columns={[{ key: 'key', label: 'Key', render: (r: any) => <span className="mono">{r.key}</span> }, { key: 'en', label: 'English' },
        { key: 'hi', label: 'हिन्दी (Hindi)', text: (r: any) => r.hi || '', render: (r: any) => data.can_edit ? <input className="inp" lang="hi" aria-label={`Hindi for ${r.key}`} value={ed[r.key]?.hi ?? r.hi ?? ''} placeholder="— missing —" onChange={e => setEd({ ...ed, [r.key]: { ...(ed[r.key] || {}), hi: e.target.value } })} /> : (r.hi || '— missing —') },
        { key: 'channel', label: 'Channel' }, { key: 'updated', label: 'Updated', render: (r: any) => r.updated ? fmtDate(r.updated) : '—' }]} />
    {err && <div className="ban err" role="alert">{err}</div>}
  </Page>
}

export function Templates({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/config/templates'); const [sel, setSel] = useState<string | null>(null); const [f, setF] = useState<any>({}); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Notification templates">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const t = data.data.find((x: any) => x.event === sel)
  const open = (x: any) => { setSel(x.event); setF({ en: x.en, hi: x.hi, dlt: x.dlt || '' }); setErr('') }
  const save = async () => { setErr(''); try { await api(`/admin/config/templates/${t.event}`, { method: 'PUT', body: f }); toast.success('Template saved'); setSel(null); reload() } catch (e: any) { setErr(e.message) } }
  const sample = (s: string) => s.replace('{code}', 'CMP-JHS-0821').replace('{link}', 'umpesl.in/r/8k2').replace('{consumer_name}', 'R. Sharma').replace('{bill_no}', 'B-2611-04512').replace('{amount}', '412').replace('{due}', '20-12-2026').replace('{area}', 'SDMA-03A').replace('{time}', '20:00').replace('{reason}', 'repair').replace('{priority}', 'P1').replace('{site}', 'DMA-03 inlet').replace('{rule}', 'Pressure low').replace('{value}', '1.8 m')
  return <Page id={screen.id} title="Notification templates" sub="Project templates · ULB overrides">
    <DataTable rows={data.data} rowKey={(r: any) => r.event + r.channel} onRow={open} columns={[{ key: 'event', label: 'Event', render: (r: any) => <span className="mono">{r.event}</span> }, { key: 'channel', label: 'Channel' }, { key: 'langs', label: 'Language' }, { key: 'dlt', label: 'DLT ID', render: (r: any) => r.dlt ? r.dlt.slice(0, 7) + '…' : '—' },
      { key: 'state', label: 'State', render: (r: any) => <Status v={r.state === 'Active' ? 'active' : 'pending'} label={r.state} /> }]} />
    {!data.sms_enabled && <div className="subtle" style={{ fontSize: 12 }}>SMS provider is off (Demo controls): SMS templates are kept but nothing is sent.</div>}
    <Drawer open={!!t} onOpenChange={o => !o && setSel(null)}><Drawer.Content>{t && <><Drawer.Header><Drawer.Title>{t.event} · {t.channel}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        {t.channel === 'SMS' && <label className="fld"><span>DLT template ID (19 digits)</span><input className="inp" disabled={!data.can_edit} value={f.dlt} onChange={e => setF({ ...f, dlt: e.target.value })} /><small className="subtle">Sender ID {t.sender}</small></label>}
        <label className="fld"><span>English {t.channel === 'SMS' ? `· ${String(f.en).length}/160` : ''}</span><textarea className="inp" rows={3} disabled={!data.can_edit} value={f.en} onChange={e => setF({ ...f, en: e.target.value })} /></label>
        {t.langs.includes('HI') && <label className="fld"><span>हिन्दी</span><textarea className="inp" lang="hi" rows={3} disabled={!data.can_edit} value={f.hi} onChange={e => setF({ ...f, hi: e.target.value })} /></label>}
        <small className="subtle">Variables: {t.vars.map((v: string) => `{${v}}`).join(' ')}. {t.channel === 'SMS' ? 'SMS text must match the registered DLT template exactly.' : ''}</small>
        <div className="card" style={{ padding: 12 }} aria-label="Preview"><b>Preview</b><p>{sample(f.en || '')}</p>{f.hi && <p lang="hi">{sample(f.hi)}</p>}</div>
        {err && <div className="ban err" role="alert">{err}</div>}</Drawer.Body>
      <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Close</Button></Drawer.Close>{data.can_edit && <Button size="small" onClick={save}>Save</Button>}</Drawer.Footer></>}</Drawer.Content></Drawer>
  </Page>
}

export function Lookups({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/config/lookups'); const [list, setList] = useState('Complaint category'); const [add, setAdd] = useState(false); const [f, setF] = useState<any>({ code: '', en: '', hi: '' }); const [err, setErr] = useState('')
  if (!data) return <Page id={screen.id} title="Lookup lists">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const names = Object.keys(data.lists)
  const act = async (code: string, a: string) => { try { await api(`/admin/config/lookups/${encodeURIComponent(list)}/${code}/${a}`, { body: {} }); toast.success(a === 'retire' ? `${code} retired` : `${code} re-activated`); reload() } catch (e: any) { toast.error(e.message) } }
  const create = async () => { setErr(''); try { await api(`/admin/config/lookups/${encodeURIComponent(list)}`, { body: f }); toast.success('Value added'); setAdd(false); setF({ code: '', en: '', hi: '' }); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Lookup lists" sub={`${names.length} lists · values are retired, never deleted`} actions={data.can_edit && <Button size="small" onClick={() => setAdd(true)}>Add value</Button>}>
    <div className="lk"><nav aria-label="Lists" className="lk-nav">{names.map(n => <button key={n} className={'fpill ' + (n === list ? 'on' : '')} aria-pressed={n === list} onClick={() => setList(n)}>{n}</button>)}</nav>
      <div style={{ minWidth: 0 }}><DataTable rows={data.lists[list]} rowKey={(r: any) => r.code} columns={[{ key: 'code', label: 'Code', render: (r: any) => <span className="mono">{r.code}</span> }, { key: 'en', label: 'English' }, { key: 'hi', label: 'हिन्दी', render: (r: any) => <span lang="hi">{r.hi}</span> }, { key: 'order', label: 'Order' },
        { key: 'state', label: 'State', render: (r: any) => <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Status v={r.state === 'active' ? 'active' : 'deactivated'} label={r.state === 'active' ? 'Active' : 'Retired'} />{data.can_edit && <Button size="small" variant="secondary" onClick={() => act(r.code, r.state === 'active' ? 'retire' : 'activate')}>{r.state === 'active' ? 'Retire' : 'Re-activate'}</Button>}</span> }]} /></div></div>
    {!data.can_edit && <div className="ban info">View only. The Super Admin edits lookup lists.</div>}
    <Drawer open={add} onOpenChange={setAdd}><Drawer.Content><Drawer.Header><Drawer.Title>Add value to {list}</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>Code</span><input className="inp" value={f.code} placeholder="e.g. AIR_IN_LINE" onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
        <label className="fld"><span>English</span><input className="inp" value={f.en} onChange={e => setF({ ...f, en: e.target.value })} /></label>
        <label className="fld"><span>हिन्दी</span><input className="inp" lang="hi" value={f.hi} onChange={e => setF({ ...f, hi: e.target.value })} /></label>
        {err && <div className="ban err" role="alert">{err}</div>}</Drawer.Body>
      <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={create}>Add</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function FeatureToggles({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/config/toggles')
  if (!data) return <Page id={screen.id} title="Feature toggles">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const set = async (key: string, value: boolean, ulb?: string) => { try { const r = await api<any>('/admin/config/toggles', { method: 'PUT', body: { key, value, ulb } }); toast.success(r.message, { description: 'Recorded in the configuration history.' }); reload() } catch (e: any) { toast.error(e.message) } }
  const sw = (on: boolean, label: string, fn: () => void, locked?: boolean) => <label className="tg"><input type="checkbox" role="switch" aria-label={label} checked={on} disabled={!data.can_edit || locked} onChange={fn} /> {on ? 'On' : 'Off'}{locked ? ' · locked' : ''}</label>
  return <Page id={screen.id} title="Feature toggles" sub="Feature flags and data readiness · same switches as Demo controls" banner={!data.can_edit ? <div className="ban info" style={{ margin: '12px 24px 0' }}>View only. The Super Admin changes feature flags.</div> : undefined}>
    <table className="t wrap"><thead><tr><th>Feature</th><th>Project</th>{data.ulbs.map((u: any) => <th key={u.id}>{u.name}</th>)}</tr></thead>
      <tbody>{data.rows.map((r: any) => <tr key={r.key}><td style={{ maxWidth: 220 }}>{r.label}<div className="subtle" style={{ fontSize: 11.5 }}>{r.note}</div></td>
        <td>{r.scope === 'project' ? <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{sw(r.value, r.label, () => set(r.key, !r.value), r.locked)}{r.emergency && r.value && data.can_edit && <Button style={{ whiteSpace: 'nowrap' }} size="small" variant="danger" onClick={() => set(r.key, false)}>Emergency off</Button>}</span> : '—'}</td>
        {data.ulbs.map((u: any) => <td key={u.id}>{r.scope === 'ulb' ? <>{sw(!!r.values[u.id], `${r.label} ${u.name}`, () => set(r.key, !r.values[u.id], u.id))}{r.readiness?.[u.id] && !r.values[u.id] && <div className="subtle" style={{ fontSize: 11 }}>{r.readiness[u.id]}</div>}</> : ''}</td>)}
</tr>)}</tbody></table>
  </Page>
}

const RLS: Record<string, [string, string]> = { active: ['active', 'Active'], draft: ['draft', 'Draft'], pending: ['pending', 'Waiting for approval'] }
export function Rules({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/config/rules'); const [g, setG] = useState('Validation'); const [sel, setSel] = useState<string | null>(null); const [add, setAdd] = useState(false); const [f, setF] = useState<any>({ group: 'Validation', name: '', applies: 'Meter readings', condition: '', action: 'Send to exception queue' }); const [err, setErr] = useState('')
  const counts = useMemo(() => { const c: Record<string, number> = {}; (data?.data || []).forEach((r: any) => c[r.group] = (c[r.group] || 0) + 1); return c }, [data])
  if (!data) return <Page id={screen.id} title="Rules">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const r = data.data.find((x: any) => x.id === sel)
  const activate = async () => { try { const x = await api<any>(`/admin/config/rules/${r.id}/activate`, { body: {} }); toast.success('Submitted for approval', { description: x.approval_request.id }); reload() } catch (e: any) { toast.error(e.message) } }
  const create = async () => { setErr(''); try { const x = await api<any>('/admin/config/rules', { body: f }); toast.success(`${x.rule.id} saved as draft`); setAdd(false); setG(f.group); setSel(x.rule.id); reload() } catch (e: any) { setErr(e.message) } }
  return <Page id={screen.id} title="Rules" sub="Validation · recommendation · calculation" actions={data.can_edit && <Button size="small" onClick={() => setAdd(true)}>New rule</Button>}>
    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>{['Validation', 'Recommendation', 'Calculation'].map(x => <button key={x} className={'fpill ' + (g === x ? 'on' : '')} aria-pressed={g === x} onClick={() => setG(x)}>{x} ({counts[x] || 0})</button>)}</div>
    <div style={{ display: 'grid', gap: 16 }}>
      <DataTable rows={data.data.filter((x: any) => x.group === g)} onRow={(x: any) => setSel(x.id)} columns={[{ key: 'name', label: 'Rule', render: (x: any) => <>{x.name}{x.id === sel ? ' ◂' : ''}</> }, { key: 'applies', label: 'Applies to' }, { key: 'version', label: 'Version', render: (x: any) => 'v' + x.version }, { key: 'state', label: 'State', render: (x: any) => <Status v={RLS[x.state][0]} label={RLS[x.state][1]} /> }]} />
      {r && <div className="card" style={{ padding: 16 }}><h3 className="h">{r.name} · v{r.version}</h3><dl className="kv"><dt>Condition</dt><dd className="mono">{r.condition}</dd><dt>Action</dt><dd>{r.action}</dd><dt>Effective from</dt><dd>{fmtDate(r.effective)}</dd><dt>Test on last 7 days</dt><dd>{r.flagged7d} {r.group === 'Calculation' ? 'records recalculated' : 'readings would be flagged'}</dd></dl>
        {data.can_edit && r.state === 'draft' && <Button size="small" style={{ marginTop: 8 }} onClick={activate}>Activate (needs approval)</Button>}</div>}
    </div>
    <Drawer open={add} onOpenChange={setAdd}><Drawer.Content><Drawer.Header><Drawer.Title>New rule</Drawer.Title></Drawer.Header>
      <Drawer.Body className="flex flex-col gap-3 overflow-y-auto">
        <label className="fld"><span>Type</span><select className="inp" value={f.group} onChange={e => setF({ ...f, group: e.target.value })}>{['Validation', 'Recommendation', 'Calculation'].map(x => <option key={x}>{x}</option>)}</select></label>
        <label className="fld"><span>Name</span><input className="inp" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="fld"><span>Applies to</span><select className="inp" value={f.applies} onChange={e => setF({ ...f, applies: e.target.value })}>{['Meter readings', 'DMA balance', 'Pumps', 'DMA pressure', 'Water balance'].map(x => <option key={x}>{x}</option>)}</select></label>
        <label className="fld"><span>Condition</span><input className="inp mono" value={f.condition} placeholder="e.g. hourly_volume > 6.0 m³" onChange={e => setF({ ...f, condition: e.target.value })} /></label>
        <label className="fld"><span>Action</span><input className="inp" value={f.action} onChange={e => setF({ ...f, action: e.target.value })} /></label>
        {err && <div className="ban err" role="alert">{err}</div>}</Drawer.Body>
      <Drawer.Footer><Drawer.Close asChild><Button size="small" variant="secondary">Cancel</Button></Drawer.Close><Button size="small" onClick={create}>Save draft</Button></Drawer.Footer></Drawer.Content></Drawer>
  </Page>
}

export function ConfigHistory({ screen }: { screen: Screen }) {
  const { data, error, reload } = useApi<any>('/admin/config/versions'); const [sel, setSel] = useState<string | null>(null)
  useEffect(() => { if (data && !sel) setSel(data.data.find((v: any) => !v.pending)?.id || null) }, [data])
  if (!data) return <Page id={screen.id} title="Configuration export and history">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const v = data.data.find((x: any) => x.id === sel); const i = data.data.indexOf(v); const prev = data.data[i + 1]
  const exp = async () => { const j = await api<any>('/admin/config/export'); delete j.__status; download(`wms-config-${j.version}.json`, JSON.stringify(j, null, 2), 'application/json'); toast.success(`Exported ${j.version}`, { description: 'Secrets (passwords, API keys) are never included.' }) }
  const imp = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json'; inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; try { const j = JSON.parse(await f.text()); const r = await api<any>('/admin/config/import', { body: j }); r.approval_request ? toast.success('Import submitted for approval', { description: r.approval_request.id }) : toast.info(r.message); reload() } catch (e: any) { toast.error(e.message || 'Not a JSON file') } }; inp.click() }
  return <Page id={screen.id} title="Configuration export and history" sub="UMPESL AMRUT 2.0" actions={<>{data.can_import && <Button size="small" variant="secondary" onClick={imp}>Import</Button>}<Button size="small" onClick={exp}>Export configuration</Button></>}>
    <div style={{ display: 'grid', gap: 16 }}>
      <DataTable rows={data.data} onRow={(x: any) => setSel(x.id)} columns={[{ key: 'id', label: 'Version', render: (x: any) => <span className="mono">{x.id}{x.id === sel ? ' ◂' : ''}</span> }, { key: 'at', label: 'Date', text: (x: any) => short(x.at), render: (x: any) => short(x.at) }, { key: 'by', label: 'By' }, { key: 'changes', label: 'Changes' }]} />
      {v && <div className="card" style={{ padding: 16 }}><h3 className="h">Diff {prev ? `${prev.id} → ` : ''}{v.id}</h3>
        <pre className="diff">{v.diff.map((d: any) => `${d.path}\n- ${d.before}\n+ ${d.after}`).join('\n\n')}</pre>
        <small className="subtle">{v.pending ? 'Waiting for approval' : v.approved_by ? `Approved: ${v.approved_by}` : 'Direct change (no approval needed for this setting)'}</small></div>}
    </div>
  </Page>
}
