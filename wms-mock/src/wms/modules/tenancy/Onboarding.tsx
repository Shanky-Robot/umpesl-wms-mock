// WEB-M1-06 Projects · WEB-M1-26…32 Onboarding wizard (9 steps; 6–8 share one screen in v1.2) · WEB-M1-33 Project access.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Input, Label, Select, Text, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { fmtDate, fmtINR } from '../../lib/format'
import { byId, pathOf, type Screen } from '../../spec/registry'

const STEPS = ['Project details', 'Levels and labels', 'Hierarchy', 'Logos', 'Users and roles', 'Files', 'Data sources', 'SCADA pages', 'Review and go-live']
const STEP_SCREEN = ['WEB-M1-26', 'WEB-M1-27', 'WEB-M1-28', 'WEB-M1-29', 'WEB-M1-30', 'WEB-M1-31', 'WEB-M1-31', 'WEB-M1-31', 'WEB-M1-32']
const SCREEN_STEP: Record<string, number> = { 'WEB-M1-26': 1, 'WEB-M1-27': 2, 'WEB-M1-28': 3, 'WEB-M1-29': 4, 'WEB-M1-30': 5, 'WEB-M1-31': 6, 'WEB-M1-32': 9 }
const route = (n: number, id: string) => pathOf(byId.get(STEP_SCREEN[n - 1])!) + `?project=${id}&step=${n}`

export function Projects({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { user, project, switchProject } = useSession()
  const { data, error, loading } = useApi<any>('/admin/tenancy/tenants')
  const create = async () => { try { const r = await api<any>('/admin/tenancy/tenants/drafts', { method: 'POST', body: {} }); toast.success('Draft created', { description: r.project.code }); nav(route(1, r.project.id)) } catch (e: any) { toast.error(e.message) } }
  return (<Page id={screen.id} title={user?.role === 'SA' ? 'All projects (platform)' : 'Projects'} sub="Each Project is a separate tenant: its own hierarchy, users, data and branding"
    actions={user?.role === 'SA' && <Button size="small" onClick={create}>New Project</Button>}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && <DataTable exportName="projects" search="Search Project or code" onRow={(p: any) => p.status !== 'live' ? nav(route(p.status === 'draft' ? p.step : Math.min(p.step, 9), p.id)) : nav(pathOf(byId.get('WEB-M1-33')!) + '?project=' + p.id)}
      columns={[{ key: 'name', label: 'Project' }, { key: 'code', label: 'Code' }, { key: 'client', label: 'Client' },
        { key: 'status', label: 'State', render: (p: any) => <Status v={p.status === 'setup' ? 'pending' : p.status} label={p.status === 'live' ? 'Live' : p.status === 'setup' ? `Set-up · step ${p.step} of 9` : `Draft · step ${p.step}`} /> },
        { key: 'ownership', label: 'Ownership', render: (p: any) => p.ownership === 'umpesl' ? 'UMPESL-run' : 'Client-owned' },
        { key: 'ulbs_live', label: 'ULBs live', render: (p: any) => p.ulbs_live || '—' },
        ...(data.budget_visible ? [{ key: 'budget_inr', label: 'Budget', render: (p: any) => p.budget_inr ? fmtINR(p.budget_inr) : '—' }] : []),
        { key: 'act', label: '', render: (p: any) => p.status === 'live' ? (user?.role === 'SA' && p.id !== project ? <Button size="small" variant="secondary" onClick={async e => { e.stopPropagation(); await switchProject(p.id); toast.success(`Switched to ${p.name}`); nav('/dashboard') }}>Switch to</Button> : <span className="lnk">{p.id === project ? 'Current · access' : 'Open'}</span>) : <span className="lnk">Resume</span> }]} rows={data.data} />}
    {user?.role === 'SA' && <p className="txt s" style={{ marginTop: 8 }}>Platform view (Super Admin): every project on the platform with its status (Setup or Live, M1-19) and ownership mode (M1-16). Only Super Admin starts a project (M1-17).</p>}
  </Page>)
}

export function Onboarding({ screen }: { screen: Screen }) {
  const [sp] = useSearchParams(); const nav = useNavigate(); const { user } = useSession()
  const pid = sp.get('project') || 'prj_lko'
  const step = Number(sp.get('step')) || SCREEN_STEP[screen.id] || 1
  const { data, error, loading, reload } = useApi<any>(`/admin/tenancy/tenants/drafts/${pid}`, [pid])
  const [p, setP] = useState<any>(null); const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setP(structuredClone(data.project)) }, [data])
  const go = (n: number) => { setErrs({}); nav(route(n, pid)) }
  const save = async (next?: number) => {
    setBusy(true); setErrs({})
    try { const r = await api<any>(`/admin/tenancy/tenants/drafts/${pid}/steps/${step}`, { method: 'PUT', body: p }); setP(r.project); toast.success('Saved as draft', { description: `Step ${step}: ${STEPS[step - 1]}` }); if (next) go(next) }
    catch (e: any) { if (e.details?.field) setErrs({ [e.details.field]: e.message }); toast.error(e.message, { description: 'Request ID ' + e.requestId }) }
    finally { setBusy(false) }
  }
  if (loading || !p) return <Page id={screen.id} title="Project set-up">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const set = (k: string, v: any) => setP({ ...p, [k]: v })
  const topLbl: string = (p.levels.find((l: any) => l.on !== false) || {}).en || 'Zone'
  const live = p.status === 'live'
  return (<Page id={screen.id} title={`Set up ${p.name || 'Project'}`} sub={`${p.code} · Draft saves after each step · only Super Admin can take it live`}
    banner={live ? <div className="ban ok" role="status">This Project is live. The wizard is read-only.</div> : undefined}
    actions={<Button size="small" variant="secondary" onClick={() => nav(pathOf(byId.get('WEB-M1-06')!))}>Back to Projects</Button>}>
    <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 16 }}>
      <ol className="card" aria-label="Set-up steps" style={{ padding: 8, listStyle: 'none', margin: 0, alignSelf: 'start' }}>
        {STEPS.map((s, i) => <li key={s}><button className={'fpill ' + (step === i + 1 ? 'on' : '')} aria-current={step === i + 1 ? 'step' : undefined} style={{ width: '100%', textAlign: 'left', margin: '2px 0' }} onClick={() => go(i + 1)}>
          {i === 5 && p.checks.some((c: any) => c.state !== 'passed') && !live ? '! ' : i + 1 < p.step || live ? '✓ ' : `${i + 1}. `}{s}{i === 5 && p.checks.some((c: any) => c.state !== 'passed') && !live ? <span className="sr-only"> (checks not passed)</span> : null}</button></li>)}
      </ol>
      <div className="card" style={{ padding: 16 }}>
        <h2 style={{ fontSize: 15, fontWeight: 500, marginBottom: 12 }}>{step}. {STEPS[step - 1]}</h2>
        <fieldset disabled={live || busy} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {step === 1 && <>
            <F label="Project name" err={errs.name}><Input value={p.name} onChange={e => set('name', e.target.value)} /></F>
            <F label="Code (used in IDs)" err={errs.code}><Input value={p.code} onChange={e => set('code', e.target.value.toUpperCase())} /></F>
            <F label="Client"><Input value={p.client} onChange={e => set('client', e.target.value)} /></F>
            <F label="State"><Input value={p.state_name} onChange={e => set('state_name', e.target.value)} /></F>
            <div style={{ display: 'flex', gap: 12 }}><F label="Start date"><Input type="date" value={p.start} onChange={e => set('start', e.target.value)} /></F><F label="End date" err={errs.end}><Input type="date" value={p.end} onChange={e => set('end', e.target.value)} /></F></div>
            {data.budget_visible ? <F label="Contract value (₹) · Super Admin only"><Input type="number" value={p.budget_inr ?? ''} onChange={e => set('budget_inr', e.target.value ? Number(e.target.value) : null)} /><Text size="xsmall" className="text-ui-fg-muted">{p.budget_inr ? fmtINR(p.budget_inr) : ''}</Text></F>
              : <Text size="small" className="text-ui-fg-muted">Contract value is visible to Super Admin only.</Text>}
            <F label="Copy set-up from"><Select value={p.copy_from || 'none'} onValueChange={v => set('copy_from', v === 'none' ? undefined : v)}><Select.Trigger><Select.Value /></Select.Trigger><Select.Content><Select.Item value="none">Start empty</Select.Item><Select.Item value="UMP-AMR">UMPESL AMRUT 2.0 (levels, roles, alarm rules, report templates)</Select.Item></Select.Content></Select></F>
          </>}
          {step === 2 && <><Text size="small" className="text-ui-fg-subtle">Rename each level for this client. Labels show in menus, filters and reports, in English and Hindi.</Text>
            {errs.levels && <div className="ban err" role="alert">{errs.levels}</div>}
            <table className="t" data-testid="wizard-levels"><thead><tr><th>Level</th><th>Used</th><th>English label</th><th>English plural</th><th>Hindi label</th></tr></thead><tbody>
              {p.levels.map((l: any, i: number) => <tr key={l.key}><td>{['Zone / Circle', 'Local body (ULB)', 'DMA', 'Sub-DMA'][i]}</td>
                <td>{l.key === 'ulb' ? 'Always' : <input type="checkbox" aria-label={`Use level ${l.en}`} checked={l.on !== false} disabled={l.key === 'sub' && p.levels.find((x: any) => x.key === 'dma')?.on === false}
                  onChange={e => set('levels', p.levels.map((x: any) => x.key === l.key ? { ...x, on: e.target.checked } : l.key === 'dma' && !e.target.checked && x.key === 'sub' ? { ...x, on: false } : x))} />}</td>
                <td><input className="inp" aria-label={`English label ${i + 1}`} value={l.en} disabled={l.on === false} onChange={e => set('levels', p.levels.map((x: any, j: number) => j === i ? { ...x, en: e.target.value } : x))} /></td>
                <td><input className="inp" aria-label={`English plural ${i + 1}`} value={l.en_pl || ''} disabled={l.on === false} onChange={e => set('levels', p.levels.map((x: any, j: number) => j === i ? { ...x, en_pl: e.target.value } : x))} /></td>
                <td><input className="inp" lang="hi" aria-label={`Hindi label ${i + 1}`} value={l.hi} onChange={e => set('levels', p.levels.map((x: any, j: number) => j === i ? { ...x, hi: e.target.value } : x))} /></td></tr>)}</tbody></table>
            <p className="txt s">Zone / Circle, DMA and Sub-DMA are optional (M1-01). Sub-DMA needs DMA. An unused level is hidden from every screen, filter and report; a zones-only project stores zones as local bodies (16.2.35).</p></>}
          {step === 3 && <><Text size="small" className="text-ui-fg-subtle">Top level of the hierarchy ({topLbl}). Lower levels come from the GIS layers in step 6.</Text>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{p.hierarchy.map((h: string, i: number) => <li key={i} style={{ margin: '4px 0' }}>{h} <button className="lnk" onClick={() => set('hierarchy', p.hierarchy.filter((_: any, j: number) => j !== i))}>Remove</button></li>)}{!p.hierarchy.length && <li style={{ listStyle: 'none', color: 'var(--fg-muted)' }}>Nothing added yet.</li>}</ul>
            <div style={{ display: 'flex', gap: 8 }}><Button size="small" variant="secondary" onClick={() => set('hierarchy', [...p.hierarchy, `${topLbl} ${p.hierarchy.length + 1}`])}>Add {topLbl.toLowerCase()}</Button>
              <Button size="small" variant="secondary" onClick={() => { set('hierarchy', [...p.hierarchy, 'Zone 4', 'Zone 5']); toast.info('Imported 2 rows from hierarchy sheet', { description: 'Mock: sample sheet with 2 new zones.' }) }}>Import from sheet</Button></div></>}
          {step === 4 && <><Text size="small" className="text-ui-fg-subtle">Logos print on reports, bills and the portal. PNG or SVG, up to 1 MB.</Text>
            {(['left', 'right'] as const).map(k => <div key={k} className="card" style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
              <div aria-hidden style={{ width: 64, height: 40, border: '1px dashed var(--border)', display: 'grid', placeItems: 'center', fontSize: 11 }}>{p.logos[k] ? 'LOGO' : '—'}</div>
              <div style={{ flex: 1 }}>{k === 'left' ? 'Client logo (left)' : 'Operator logo (right)'} · {p.logos[k] ? 'Uploaded' : 'Not uploaded'}</div>
              <Button size="small" variant="secondary" onClick={() => set('logos', { ...p.logos, [k]: !p.logos[k] })}>{p.logos[k] ? 'Remove' : 'Upload'}</Button></div>)}</>}
          {step === 5 && <><Text size="small" className="text-ui-fg-subtle">Invitations go out at go-live. A Project Admin is required before go-live.</Text>
            <table className="t"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>State</th></tr></thead><tbody>{p.people.map((x: any) => <tr key={x.email}><td>{x.name}</td><td>{x.email}</td><td>{x.role}</td><td><Status v={x.state} label={x.state === 'invited' ? 'Invites at go-live' : x.state} /></td></tr>)}
              {!p.people.length && <tr><td colSpan={4} style={{ color: 'var(--fg-muted)' }}>No one added yet.</td></tr>}</tbody></table>
            {errs.people && <div className="ban err" role="alert">{errs.people}</div>}
            <AddPerson onAdd={x => set('people', [...p.people, x])} /></>}
          {step === 6 && <><Text size="small" className="text-ui-fg-subtle">Data gate: every file must pass its checks before go-live.</Text><Checks p={p} pid={pid} onFix={reload} /></>}
          {step === 7 && <><Text size="small" className="text-ui-fg-subtle">Where live data comes from. Keys and PLC logins are set later in Settings → Data sources.</Text>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{p.sources.map((s: string) => <li key={s}>{s}</li>)}</ul>
            <Button size="small" variant="secondary" onClick={() => set('sources', [...p.sources, 'AMI vendor feed'])} disabled={p.sources.includes('AMI vendor feed')}>Add AMI vendor feed</Button></>}
          {step === 8 && <><Text size="small" className="text-ui-fg-subtle">SCADA pages built from the P&IDs in step 6. Pages are published from the P&ID builder.</Text>
            <p>{p.scada_pages} page{p.scada_pages === 1 ? '' : 's'} drafted.</p><Button size="small" variant="secondary" onClick={() => nav('/settings/scada/diagrams')}>Open P&ID builder</Button></>}
          {step === 9 && <GoLive p={p} pid={pid} onDone={reload} role={user?.role || ''} />}
        </fieldset>
        {!live && step < 9 && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          {step > 1 && <Button size="small" variant="secondary" onClick={() => go(step - 1)}>Back</Button>}
          <Button size="small" variant="secondary" isLoading={busy} onClick={() => save()}>Save draft</Button>
          <Button size="small" isLoading={busy} onClick={() => save(step + 1)}>Save and continue</Button></div>}
      </div>
    </div>
  </Page>)
}
function F({ label, err, children }: { label: string; err?: string; children: React.ReactNode }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}><Label size="small">{label}</Label>{children}{err && <Text size="xsmall" className="text-ui-fg-error" role="alert">{err}</Text>}</div>
}
function AddPerson({ onAdd }: { onAdd: (x: any) => void }) {
  const [n, setN] = useState(''); const [e, setE] = useState(''); const [r, setR] = useState('PA')
  return <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}><F label="Name"><Input value={n} onChange={x => setN(x.target.value)} /></F><F label="Email"><Input value={e} onChange={x => setE(x.target.value)} /></F>
    <F label="Role"><Select value={r} onValueChange={setR}><Select.Trigger><Select.Value /></Select.Trigger><Select.Content>{['PA', 'UA', 'DE', 'CR', 'FE', 'VW', 'MG'].map(x => <Select.Item key={x} value={x}>{x}</Select.Item>)}</Select.Content></Select></F>
    <Button size="small" variant="secondary" onClick={() => { if (!n || !/@/.test(e)) return toast.error('Enter a name and a valid email.'); onAdd({ name: n, email: e, role: r, state: 'invited' }); setN(''); setE('') }}>Add</Button></div>
}
function Checks({ p, pid, onFix }: { p: any; pid: string; onFix: () => void }) {
  const fix = async (k: string) => { try { const r = await api<any>(`/admin/tenancy/tenants/${pid}/checks/${k}/fix`, { method: 'POST' }); toast.success(r.check.label + ' passed', { description: r.check.note }); onFix() } catch (e: any) { toast.error(e.message) } }
  return <table className="t"><thead><tr><th>File</th><th>Check</th><th>Result</th><th></th></tr></thead><tbody>{p.checks.map((c: any) => <tr key={c.key}><td>{c.label}</td><td>{c.note}</td>
    <td><Status v={c.state === 'missing' ? 'pending' : c.state} label={c.state === 'missing' ? 'Not uploaded' : c.state === 'failed' ? 'Check failed' : 'Passed'} /></td>
    <td>{c.state === 'failed' && <Button size="small" variant="secondary" onClick={() => fix(c.key)}>Upload fixed file</Button>}{c.state === 'missing' && <Button size="small" variant="secondary" onClick={() => fix(c.key)}>Upload</Button>}</td></tr>)}</tbody></table>
}
function GoLive({ p, pid, onDone, role }: { p: any; pid: string; onDone: () => void; role: string }) {
  const [mode, setMode] = useState(p.ownership); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string>('')
  const bad = p.checks.filter((c: any) => c.state !== 'passed'); const noPA = !p.people.some((x: any) => x.role === 'PA')
  const goLive = async () => { setBusy(true); setErr(''); try { if (mode !== p.ownership) await api(`/admin/tenancy/tenants/${pid}/ownership-mode`, { method: 'PUT', body: { mode } }); const r = await api<any>(`/admin/tenancy/tenants/${pid}/go-live`, { method: 'POST' }); toast.success(r.message); onDone() } catch (e: any) { setErr(e.message + ' · Request ID ' + e.requestId) } finally { setBusy(false) } }
  return <>
    <dl className="kv"><dt>Project</dt><dd>{p.name} ({p.code})</dd><dt>Client</dt><dd>{p.client || '—'}, {p.state_name || '—'}</dd><dt>Dates</dt><dd>{p.start ? fmtDate(p.start) : '—'} to {p.end ? fmtDate(p.end) : '—'}</dd>
      <dt>Levels</dt><dd>{p.levels.map((l: any) => l.en).join(' → ')}</dd><dt>Hierarchy</dt><dd>{p.hierarchy.join(', ') || '—'}</dd><dt>People</dt><dd>{p.people.length} invited at go-live</dd></dl>
    <h3 style={{ fontWeight: 500, marginTop: 8 }}>Checks</h3>
    <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>{p.checks.map((c: any) => <li key={c.key}>{c.state === 'passed' ? '✓ ' : '✕ '}{c.label}: {c.state === 'passed' ? 'passed' : c.note}</li>)}
      <li>{noPA ? '✕ Project Admin: none added' : '✓ Project Admin added'}</li></ul>
    <fieldset style={{ border: 0, padding: 0 }}><legend style={{ fontWeight: 500, margin: '8px 0' }}>Ownership mode</legend>
      <label style={{ display: 'block' }}><input type="radio" name="own" checked={mode === 'umpesl'} onChange={() => setMode('umpesl')} disabled={role !== 'SA'} /> UMPESL-run (UMPESL staff operate; client has view access)</label>
      <label style={{ display: 'block' }}><input type="radio" name="own" checked={mode === 'client'} onChange={() => setMode('client')} disabled={role !== 'SA'} /> Client-owned (client admins run it; UMPESL needs a write grant)</label></fieldset>
    {err && <div className="ban err" role="alert">{err}</div>}
    {(bad.length > 0 || noPA) && <div className="ban warn" role="status">Go-live stays blocked until every check passes. Fix them in step 6 or step 5.</div>}
    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><Button size="small" variant="secondary" onClick={() => toast.success('Saved as draft')}>Save draft</Button>
      <Button size="small" isLoading={busy} disabled={role !== 'SA'} onClick={goLive}>{role === 'SA' ? 'Go live' : 'Go live (Super Admin only)'}</Button></div>
  </>
}
