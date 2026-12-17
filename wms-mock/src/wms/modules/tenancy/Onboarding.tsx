// WEB-M1-06 Projects · WEB-M1-26…32 Onboarding wizard (9 steps; 6–8 share one screen in v1.2) · WEB-M1-33 Project access.
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Input, Label, Select, Text, toast } from '@medusajs/ui'
import { Page, DataTable, Status, useApi, Loading, ErrorBanner } from '../shr/kit'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { fmtDate, fmtINR } from '../../lib/format'
import { Icon, type IconName, UiButton, Heading, Section, Field, TextInput, SelectInput, Note, Dialog, Layer } from '../../ui/kit'
import { byId, pathOf, type Screen } from '../../spec/registry'

const STEPS = ['Project details', 'Levels and labels', 'Hierarchy', 'Logos', 'Users and roles', 'Files', 'Data sources', 'SCADA pages', 'Review and go-live']
const STEP_SCREEN = ['WEB-M1-26', 'WEB-M1-27', 'WEB-M1-28', 'WEB-M1-29', 'WEB-M1-30', 'WEB-M1-31', 'WEB-M1-31', 'WEB-M1-31', 'WEB-M1-32']
const SCREEN_STEP: Record<string, number> = { 'WEB-M1-26': 1, 'WEB-M1-27': 2, 'WEB-M1-28': 3, 'WEB-M1-29': 4, 'WEB-M1-30': 5, 'WEB-M1-31': 6, 'WEB-M1-32': 9 }
const route = (n: number, id: string) => pathOf(byId.get(STEP_SCREEN[n - 1])!) + `?project=${id}&step=${n}`

export function Projects({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const { user, project, switchProject } = useSession()
  const { data, error, loading } = useApi<any>('/admin/tenancy/tenants')
  const { data: appr } = useApi<any>('/admin/me/pending-approvals')
  const [tab, setTab] = useState<'all' | 'live' | 'setup' | 'draft'>('all')
  const create = async () => { try { const r = await api<any>('/admin/tenancy/tenants/drafts', { method: 'POST', body: {} }); toast.success('Draft created', { description: r.project.code }); nav(route(1, r.project.id)) } catch (e: any) { toast.error(e.message) } }
  const open = (p: any) => p.status !== 'live' ? nav(route(p.status === 'draft' ? p.step : Math.min(p.step, 9), p.id)) : nav(pathOf(byId.get('WEB-M1-33')!) + '?project=' + p.id)
  const isSA = user?.role === 'SA'
  const rows = (data?.data || []) as any[]
  const count = (k: string) => rows.filter(p => p.status === k).length
  // "Needs you" (Figma S-06): failed checks on Projects in set-up, and invitations waiting for this person's approval.
  const needs = [
    ...rows.filter(p => p.status !== 'live' && (p.checks || []).some((c: any) => c.state === 'failed')).map(p => { const c = p.checks.find((x: any) => x.state === 'failed')
      return { key: p.id, icon: 'error' as IconName, title: `${c.label} failed a check`, meta: `${p.name} · Step 6, Files · ${c.note}`, sub: 'Go-live is on hold', when: p.end ? fmtDate(p.end) : '', act: 'Review check', go: () => nav(route(6, p.id)) } }),
    ...((appr?.data || []) as any[]).filter(a => a.kind === 'user_creation' || a.kind === 'user_creation_bulk').map(a => ({ key: a.id, icon: 'person_add' as IconName, title: `${a.title.replace(/^Invite /, '')} needs your approval`, meta: `${a.id} · Sent by ${a.maker_name}`, sub: 'They can’t join yet', when: '', act: 'Review', go: () => nav('/approvals') })),
  ]
  const view = rows.filter(p => tab === 'all' || p.status === tab)
  return (<Page id={screen.id} icon="folder_open" title="Projects" sub="Set up Projects and follow each one to go-live."
    actions={isSA && <Button onClick={create} data-testid="create-project"><Icon name="add" size={16} />Create project</Button>}>
    {loading && <Loading />}{error && <ErrorBanner e={error} />}
    {data && rows.length === 0 && <div className="ui-card" style={{ padding: 24 }} data-testid="projects-empty"><Heading level={2} title="No Projects yet." sub="Set up the first one. Onboarding takes 9 steps in 4 parts. You can save at any step and come back later." />
      <div className="ui-tiles" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', marginTop: 16 }}>{[['Steps 1–4', 'Your Project', 'Client and state, dates, the zone or local body list, and the logos.'], ['Step 5', 'Your team', 'Names, emails and roles of your staff.'], ['Steps 6–8', 'Your data', 'GIS layers, master files and live feeds.'], ['Step 9', 'Go-live', 'Pass the checks, choose who runs it.']].map(([k, t, d]) =>
        <div key={t} className="ui-tile" style={{ flexDirection: 'column', alignItems: 'flex-start', cursor: 'default' }}><span className="ui-hint">{k}</span><b style={{ fontWeight: 600 }}>{t}</b><small className="ui-hint">{d}</small></div>)}</div></div>}
    {data && rows.length > 0 && <>
      <section aria-label="Needs you" style={{ marginBottom: 24 }}>
        <h2 className="sec-h">Needs you {needs.length > 0 && <span className="ui-pill">{needs.length}</span>}</h2>
        {needs.length ? <div className="needs">{needs.map(n => <div key={n.key} className="ui-card needs-it"><span className="ic"><Icon name={n.icon} size={18} /></span>
          <div className="tx"><b>{n.title}</b><small>{n.meta}</small></div><div className="wh"><b>{n.sub}</b><small>{n.when}</small></div><Button variant="secondary" size="small" onClick={n.go}>{n.act}</Button></div>)}</div>
          : <div className="ui-card" style={{ padding: 16, display: 'flex', gap: 12, alignItems: 'center' }} data-testid="caught-up"><Icon name="task_alt" size={20} /><div><b style={{ fontWeight: 500 }}>You’re all caught up</b><div className="ui-hint">Failed checks, approvals and expired invitations show up here as they happen.</div></div></div>}
      </section>
      <h2 className="sec-h">All Projects <span className="ui-pill">{rows.length}</span></h2>
      <DataTable exportName="projects" search="Search Projects" onRow={open} pageSize={10}
        toolbarExtra={<div className="ui-seg" role="group" aria-label="Status">{([['all', `All ${rows.length}`], ['live', `Live ${count('live')}`], ['setup', `In set-up ${count('setup')}`], ['draft', `Drafts ${count('draft')}`]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>}
        columns={[{ key: 'name', label: 'Project', text: (p: any) => `${p.name} ${p.code}`, render: (p: any) => <span className="person"><span><b>{p.name}</b><small>{p.code} · {p.ownership === 'umpesl' ? 'UMPESL-run' : p.ownership === 'client' ? 'Client-owned' : 'Ownership not set'}</small></span></span> },
          { key: 'status', label: 'Status', render: (p: any) => <Status v={p.status === 'setup' ? 'pending' : p.status === 'draft' ? 'draft' : p.status} label={p.status === 'live' ? 'Live' : p.status === 'setup' ? 'In set-up' : 'Draft'} /> },
          { key: 'progress', label: 'Progress', text: (p: any) => `Step ${p.step}`, render: (p: any) => { const failed = (p.checks || []).filter((c: any) => c.state !== 'passed').length
            return p.status === 'live' ? <span className="person"><span><b style={{ fontWeight: 400 }}>{p.ulbs_live ? `${p.ulbs_live} local bodies live` : 'Live'}</b><small>All mandatory checks passed</small></span></span>
              : <span className="person"><span><b style={{ fontWeight: 400 }}>Step {p.step} of 9 · {STEPS[Math.min(p.step, 9) - 1]}</b><small>{failed ? `${failed} of ${(p.checks || []).length} checks not passed` : `${(p.checks || []).length} of ${(p.checks || []).length} checks passed`}</small></span></span> } },
          { key: 'pa', label: 'Project Admin', text: (p: any) => (p.people || []).find((x: any) => x.role === 'PA')?.name || '', render: (p: any) => { const pa = (p.people || []).find((x: any) => x.role === 'PA'); return pa ? <span className="person"><span className="av32" aria-hidden><span>{pa.name[0]}</span></span>{pa.name}</span> : <span className="ui-hint">Not invited yet</span> } },
          { key: 'end', label: 'Go-live', render: (p: any) => p.end ? fmtDate(p.end) : <span className="ui-hint">Not set</span> },
          ...(data.budget_visible ? [{ key: 'budget_inr', label: 'Value', render: (p: any) => p.budget_inr ? fmtINR(p.budget_inr) : '—' }] : []),
          { key: 'act', label: '', render: (p: any) => p.status === 'live' ? (isSA && p.id !== project ? <Button size="small" variant="secondary" onClick={async e => { e.stopPropagation(); await switchProject(p.id); toast.success(`Switched to ${p.name}`); nav('/dashboard') }}>Switch to</Button> : <span className="lnk">Open</span>) : <span className="lnk">{p.status === 'draft' ? 'Continue' : 'Resume'}</span> }]}
        rows={view} />
      {isSA && <p className="txt s" style={{ marginTop: 8 }}>Platform view (Super Admin): every project on the platform with its status (Setup or Live, M1-19) and ownership mode (M1-16). Only Super Admin starts a project (M1-17).</p>}
    </>}
  </Page>)
}

/** HH:MM in IST, for "Draft saved 21:14". */
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const GROUPS: [string, number[]][] = [['Your Project', [1, 2, 3, 4]], ['Your team', [5]], ['Your data', [6, 7, 8]], ['Go-live', [9]]]
const RAIL = ['Project details', 'Levels and labels', 'Hierarchy', 'Logos', 'Users and roles', 'Files (data gate)', 'Data sources', 'SCADA pages', 'Review and go-live']
const HEAD = ['Tell us about the Project', 'What does this Project call each level?', 'Which zones make up the Project?', 'Which logo should each level show?', 'Who will run the Project?', 'Upload the data files', 'Where does live data come from?', 'Which SCADA pages are ready?', 'Ready to go live?']
const ICONS: IconName[] = ['description', 'label', 'account_tree', 'image', 'group', 'upload_file', 'sensors', 'schema', 'rocket_launch']

export function Onboarding({ screen }: { screen: Screen }) {
  const [sp] = useSearchParams(); const nav = useNavigate(); const { user } = useSession()
  const pid = sp.get('project') || 'prj_lko'
  const step = Number(sp.get('step')) || SCREEN_STEP[screen.id] || 1
  const { data, error, loading, reload } = useApi<any>(`/admin/tenancy/tenants/drafts/${pid}`, [pid])
  const [p, setP] = useState<any>(null); const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const [savedAt, setSavedAt] = useState<string>('')
  useEffect(() => { if (data) setP(structuredClone(data.project)) }, [data])
  const go = (n: number) => { setErrs({}); nav(route(n, pid)) }
  const save = async (next?: number) => {
    setBusy(true); setErrs({})
    try { const r = await api<any>(`/admin/tenancy/tenants/drafts/${pid}/steps/${step}`, { method: 'PUT', body: p }); setP(r.project); setSavedAt(fmtTime(new Date().toISOString())); toast.success('Saved as draft', { description: `Step ${step}: ${STEPS[step - 1]}` }); if (next) go(next) }
    catch (e: any) { if (e.details?.field) setErrs({ [e.details.field]: e.message }); toast.error(e.message, { description: 'Request ID ' + e.requestId }) }
    finally { setBusy(false) }
  }
  if (loading || !p) return <Page id={screen.id} title="Project set-up">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const set = (k: string, v: any) => setP({ ...p, [k]: v })
  const topLbl: string = (p.levels.find((l: any) => l.on !== false) || {}).en || 'Zone'
  const live = p.status === 'live'
  const topIsUlb = (p.levels.find((l: any) => l.key === 'circle') || {}).on === false
  const ulbRaw: string = (p.levels.find((l: any) => l.key === 'ulb') || {}).en || 'Local body'; const ulbLbl = /^[A-Z]+$/.test(ulbRaw) ? ulbRaw : ulbRaw.toLowerCase()
  const attn = (i: number) => !live && ((i === 6 && p.checks.some((c: any) => c.state !== 'passed')) || (i === 5 && !p.people.some((x: any) => x.role === 'PA') && p.step > 5))
  const exit = () => nav(pathOf(byId.get('WEB-M1-06')!))
  return (<Layer><div className="ui-wz" data-screen-id={screen.id} role="dialog" aria-modal="true" aria-label={`Set up ${p.name || 'Project'}`}>
    <nav className="ui-wz-rail" aria-label="Set-up steps">
      <div className="top"><span className="logo" aria-hidden><Icon name="water_drop" size={18} /></span><UiButton size="sm" onClick={exit}>{live ? 'Back to Projects' : 'Save and exit'}</UiButton></div>
      <div><h2>Set up your Project</h2><small>{p.name || 'New Project'} · {p.code}</small></div>
      {GROUPS.map(([g, ns]) => <div key={g}><div className="grp">{g}</div>
        {ns.map(n => { const done = n < p.step || live; return <button key={n} className={'ui-wz-step' + (done && !attn(n) ? ' done' : '') + (attn(n) ? ' attn' : '')} aria-current={step === n ? 'step' : undefined} onClick={() => go(n)}>
          <span className="st" aria-hidden>{attn(n) ? <Icon name="priority_high" size={12} /> : done && step !== n ? <Icon name="check" size={12} /> : null}</span>{RAIL[n - 1]}{attn(n) && <span className="sr-only"> (needs attention)</span>}</button> })}</div>)}
      <span style={{ flex: 1 }} />
      <p className="ui-hint" style={{ margin: 0 }}>Draft saves after each step. Only Super Admin can take a Project live.</p>
    </nav>
    <div className="ui-wz-main">
      <div className="ui-wz-head"><Icon name={ICONS[step - 1]} size={20} />{STEPS[step - 1]}</div>
      <div className="ui-wz-body"><div className="ui-fp-col">
        {live && <Note tone="ok">This Project is live. The wizard is read-only.</Note>}
        <Heading title={HEAD[step - 1]} sub={step === 1 ? 'Saved as a draft when you continue. You can leave and resume later.' : step === 9 ? 'Go-live is possible when every mandatory check has passed.' : undefined} />
        <fieldset disabled={live || busy} className="wz-fs" style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {step === 1 && <Step1 p={p} set={set} errs={errs} budget={data.budget_visible} />}
          {step === 2 && <><Text size="small" className="text-ui-fg-subtle">Rename each level for this client. Labels show in menus, filters and reports, in English and Hindi.</Text>
            {errs.levels && <div className="ban err" role="alert">{errs.levels}</div>}
            <table className="t" data-testid="wizard-levels"><thead><tr><th>Level</th><th>Used</th><th>English label</th><th>English plural</th><th>Hindi label</th></tr></thead><tbody>
              {p.levels.map((l: any, i: number) => <tr key={l.key}><td>{['Zone / Circle', 'Local body (ULB)', 'DMA', 'Sub-DMA'][i]}</td>
                <td>{l.key === 'ulb' ? 'Always' : <input type="checkbox" aria-label={`Use level ${l.en}`} checked={l.on !== false} disabled={l.key === 'sub' && p.levels.find((x: any) => x.key === 'dma')?.on === false}
                  onChange={e => set('levels', p.levels.map((x: any) => x.key === l.key ? { ...x, on: e.target.checked } : l.key === 'dma' && !e.target.checked && x.key === 'sub' ? { ...x, on: false } : x))} />}</td>
                <td><input className="inp" aria-label={`English label ${i + 1}`} value={l.en} disabled={l.on === false} onChange={e => set('levels', p.levels.map((x: any, j: number) => j === i ? { ...x, en: e.target.value } : x))} /></td>
                <td><input className="inp" aria-label={`English plural ${i + 1}`} value={l.en_pl || ''} disabled={l.on === false} onChange={e => set('levels', p.levels.map((x: any, j: number) => j === i ? { ...x, en_pl: e.target.value } : x))} /></td>
                <td><input className="inp" lang="hi" aria-label={`Hindi label ${i + 1}`} value={l.hi} onChange={e => set('levels', p.levels.map((x: any, j: number) => j === i ? { ...x, hi: e.target.value } : x))} /></td></tr>)}</tbody></table>
            <p className="txt s">Zone / Circle, DMA and Sub-DMA are optional (M1-01). Sub-DMA needs DMA. An unused level is hidden from every screen, filter and report; a zones-only project stores zones as local bodies (16.2.35).</p>
            <LabelPreview p={p} /></>}
          {step === 3 && <><Text size="small" className="text-ui-fg-subtle">Top level of the hierarchy ({topLbl}). Lower levels come from the GIS layers in step 6.</Text>
            {/* v1.8 (W-49, M1-19): each local body carries its own data-live flag, so local bodies can go live in waves. */}
            <table className="t" data-testid="wizard-hierarchy"><thead><tr><th>{topLbl}</th>{topIsUlb && <th>Data live</th>}<th /></tr></thead><tbody>
              {p.hierarchy.map((h: string, i: number) => <tr key={i}><td>{h}</td>
                {topIsUlb && <td><label className="tg"><input type="checkbox" role="switch" aria-label={`${h} data live`} checked={!!(p.data_live || {})[h]} onChange={e => set('data_live', { ...(p.data_live || {}), [h]: e.target.checked })} /> {(p.data_live || {})[h] ? 'On' : 'Off (screens viewable for testing)'}</label></td>}
                <td><button className="lnk" onClick={() => set('hierarchy', p.hierarchy.filter((_: any, j: number) => j !== i))}>Remove</button></td></tr>)}
              {!p.hierarchy.length && <tr><td colSpan={3} style={{ color: 'var(--fg-muted)' }}>Nothing added yet.</td></tr>}</tbody></table>
            <p className="txt s">{topIsUlb ? `Alarms, notifications and KPIs of a ${topLbl.toLowerCase()} run only while its data-live flag is on. Switch it on when its files pass the data gate (step 6) and its acceptance.` : `The data-live flag is set per ${ulbLbl} once ${ulbLbl} rows come in from the hierarchy sheet or the GIS layers (step 6), and later in Settings › Local bodies.`}</p>
            <div style={{ display: 'flex', gap: 8 }}><Button size="small" variant="secondary" onClick={() => set('hierarchy', [...p.hierarchy, `${topLbl} ${p.hierarchy.length + 1}`])}>Add {topLbl.toLowerCase()}</Button>
              <Button size="small" variant="secondary" onClick={() => { set('hierarchy', [...p.hierarchy, 'Zone 4', 'Zone 5']); toast.info('Imported 2 rows from hierarchy sheet', { description: 'Mock: sample sheet with 2 new zones.' }) }}>Import from sheet</Button></div></>}
          {step === 4 && <LevelLogos p={p} set={set} topLbl={topLbl} />}
          {step === 5 && <><Text size="small" className="text-ui-fg-subtle">Invitations go out at go-live. A Project Admin is required before go-live.</Text>
            <table className="t"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>State</th></tr></thead><tbody>{p.people.map((x: any) => <tr key={x.email}><td>{x.name}</td><td>{x.email}</td><td>{x.role}</td><td><Status v={x.state} label={x.state === 'invited' ? 'Invites at go-live' : x.state} /></td></tr>)}
              {!p.people.length && <tr><td colSpan={4} style={{ color: 'var(--fg-muted)' }}>No one added yet.</td></tr>}</tbody></table>
            {errs.people && <div className="ban err" role="alert">{errs.people}</div>}
            <AddPerson onAdd={x => set('people', [...p.people, x])} /></>}
          {step === 6 && <><Text size="small" className="text-ui-fg-subtle">Data gate: every file must pass its checks before go-live.</Text><Checks p={p} pid={pid} onFix={reload} /></>}
          {step === 7 && <><Text size="small" className="text-ui-fg-subtle">Where live data comes from. Keys and PLC logins are set later in Settings → Data sources.</Text>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{p.sources.map((s: string) => <li key={s}>{s}</li>)}</ul>
            <Button size="small" variant="secondary" onClick={() => set('sources', [...p.sources, 'AMI vendor feed'])} disabled={p.sources.includes('AMI vendor feed')}>Add AMI vendor feed</Button>
            <TestPush p={p} set={set} /></>}
          {step === 8 && <><Text size="small" className="text-ui-fg-subtle">SCADA pages built from the P&IDs in step 6. Pages are published from the P&ID builder.</Text>
            <p>{p.scada_pages} page{p.scada_pages === 1 ? '' : 's'} drafted.</p><Button size="small" variant="secondary" onClick={() => nav('/settings/scada/diagrams')}>Open P&ID builder</Button></>}
          {step === 9 && <GoLive p={p} pid={pid} onDone={reload} role={user?.role || ''} />}
        </fieldset>
      </div></div>
      <div className="ui-wz-foot"><div className="ui-wz-prog" role="progressbar" aria-label="Set-up progress" aria-valuenow={step} aria-valuemin={1} aria-valuemax={9}><i style={{ width: `${(step / 9) * 100}%` }} /></div>
        <div className="row"><div>{step > 1 && <UiButton size="wz" onClick={() => go(step - 1)}>Back</UiButton>}</div>
          <span className="mid">Step {step} of 9{savedAt ? ` · Draft saved ${savedAt}` : ''}</span>
          <div className="r">{!live && <UiButton size="wz" busy={busy} onClick={() => save()}>Save draft</UiButton>}
            {!live && step < 9 && <UiButton size="wz" kind="pri" busy={busy} onClick={() => save(step + 1)}>Save and continue</UiButton>}</div></div></div>
    </div>
  </div></Layer>)
}
function Step1({ p, set, errs, budget }: { p: any; set: (k: string, v: any) => void; errs: Record<string, string>; budget: boolean }) {
  return <>
    <Section title="Name and code" desc="How the Project shows across WMS. The short code cannot change after you save.">
      <Field label="Project name" htmlFor="wz-n" error={errs.name}><TextInput id="wz-n" value={p.name} onChange={e => set('name', e.target.value)} invalid={!!errs.name} /></Field>
      <Field label="Short code" htmlFor="wz-c" error={errs.code} hint="Letters, digits and hyphen."><TextInput id="wz-c" value={p.code} onChange={e => set('code', e.target.value.toUpperCase())} invalid={!!errs.code} /></Field>
    </Section>
    <Section title="Client and dates" desc="Who the Project is for, and when it starts and goes live.">
      <Field label="Client" htmlFor="wz-cl"><TextInput id="wz-cl" value={p.client} onChange={e => set('client', e.target.value)} /></Field>
      <Field label="State" htmlFor="wz-st"><TextInput id="wz-st" value={p.state_name} onChange={e => set('state_name', e.target.value)} /></Field>
      <Field label="Start date" htmlFor="wz-sd"><TextInput id="wz-sd" type="date" value={p.start} onChange={e => set('start', e.target.value)} /></Field>
      <Field label="Target go-live" htmlFor="wz-ed" error={errs.end}><TextInput id="wz-ed" type="date" value={p.end} onChange={e => set('end', e.target.value)} invalid={!!errs.end} /></Field>
    </Section>
    <Section title="Optional" desc="Both can stay empty. Copying never brings data, users or credentials.">
      {budget ? <Field label="Project value (₹)" htmlFor="wz-b" hint={p.budget_inr ? `${fmtINR(p.budget_inr)} · seen only by Super Admin, never exported.` : 'Seen only by Super Admin, never exported.'}><TextInput id="wz-b" type="number" value={p.budget_inr ?? ''} onChange={e => set('budget_inr', e.target.value ? Number(e.target.value) : null)} /></Field>
        : <Field label="Project value (₹)" htmlFor="wz-b" hint="Visible to Super Admin only."><TextInput id="wz-b" value="—" readOnly /></Field>}
      <Field label="Copy set-up from" htmlFor="wz-cp" hint="Copies roles, features and alarm rules."><SelectInput id="wz-cp" value={p.copy_from || 'none'} onChange={v => set('copy_from', v === 'none' ? undefined : v)} options={[['none', 'None'], ['UMP-AMR', 'UMPESL AMRUT 2.0']]} /></Field>
    </Section>
  </>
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
  const [mode, setMode] = useState(p.ownership); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string>(''); const [ask, setAsk] = useState(false)
  const bad = p.checks.filter((c: any) => c.state !== 'passed'); const noPA = !p.people.some((x: any) => x.role === 'PA')
  const total = p.checks.length + 1; const passed = total - bad.length - (noPA ? 1 : 0); const blocked = bad.length > 0 || noPA
  const pa = p.people.find((x: any) => x.role === 'PA')
  const goLive = async () => { setAsk(false); setBusy(true); setErr(''); try { if (mode !== p.ownership) await api(`/admin/tenancy/tenants/${pid}/ownership-mode`, { method: 'PUT', body: { mode } }); const r = await api<any>(`/admin/tenancy/tenants/${pid}/go-live`, { method: 'POST' }); toast.success(r.message); onDone() } catch (e: any) { setErr(e.message) } finally { setBusy(false) } }
  const live = p.status === 'live'
  return <>
    {!live && (blocked ? <Note tone="warn" title="Go-live is blocked.">{passed} of {total} mandatory checks passed. Fix the rest in step 6 (Files) or step 5 (Users and roles).</Note>
      : <Note tone="ok">Every mandatory check has passed. Choose the ownership mode, then go live.</Note>)}
    <div className="ui-card" style={{ overflow: 'hidden' }}><div className="ui-card-h"><b>Mandatory checks <span className="ui-hint">· {passed} of {total} passed</span></b></div>
      <table className="ui-tbl" data-testid="golive-checks"><tbody>{p.checks.map((c: any) => <tr key={c.key}><td>{c.label}<small>{c.state === 'passed' ? 'Passed' : c.note}</small></td><td style={{ width: 160 }}><Status v={c.state === 'passed' ? 'passed' : c.state === 'missing' ? 'pending' : 'failed'} label={c.state === 'passed' ? 'Passed' : c.state === 'missing' ? 'Not uploaded' : 'Check failed'} /></td></tr>)}
        <tr><td>Project Admin<small>{noPA ? 'None added. A Project Admin is required before go-live.' : `${pa.name} · invited at go-live`}</small></td><td><Status v={noPA ? 'failed' : 'passed'} label={noPA ? 'Missing' : 'Passed'} /></td></tr></tbody></table></div>
    <dl className="kv"><dt>Project</dt><dd>{p.name} ({p.code})</dd><dt>Client</dt><dd>{p.client || '—'}, {p.state_name || '—'}</dd><dt>Dates</dt><dd>{p.start ? fmtDate(p.start) : '—'} to {p.end ? fmtDate(p.end) : '—'}</dd>
      <dt>Levels</dt><dd>{p.levels.map((l: any) => l.en).join(' → ')}</dd><dt>Hierarchy</dt><dd>{p.hierarchy.join(', ') || '—'}</dd><dt>People</dt><dd>{p.people.length} invited at go-live</dd></dl>
    <div><b style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>Ownership mode <span className="ui-hint">· required</span></b>
      <div className="ui-choice" role="radiogroup" aria-label="Ownership mode">
        {([['umpesl', 'UMPESL-run', 'Super Admin keeps write access; Project Admin is notified of every change.'], ['client', 'Client-owned', 'Super Admin is read-only unless the Project Admin grants time-bound write access.']] as const).map(([k, t, d]) =>
          <button key={k} type="button" role="radio" aria-checked={mode === k} aria-pressed={mode === k} disabled={role !== 'SA' || live} onClick={() => setMode(k)}><Icon name={mode === k ? 'check_circle' : 'radio_button_unchecked'} size={18} /><span><b>{t}</b><small>{d}</small></span></button>)}</div></div>
    {err && <div className="ban err" role="alert">{err}</div>}
    {!live && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
      <UiButton size="wz" kind="pri" busy={busy} disabled={role !== 'SA' || busy} onClick={() => blocked ? goLive() : setAsk(true)}>{role === 'SA' ? 'Go live' : 'Go live (Super Admin only)'}</UiButton></div>}
    {ask && <Dialog title={`Put ${p.name} live?`} onClose={() => setAsk(false)} testid="golive-confirm" footer={<><UiButton size="sm" onClick={() => setAsk(false)}>Cancel</UiButton><UiButton size="sm" kind="pri" onClick={goLive}>Go live</UiButton></>}>
      <p>Go-live can’t be undone. The Project becomes Live with your name and today’s date{pa ? `, and ${pa.name} (Project Admin) is notified` : ''}.</p></Dialog>}
  </>
}

/** v1.8 (W-48, M1-18): how the labels look in the header, breadcrumb and a report title before saving. */
function LabelPreview({ p }: { p: any }) {
  const on = p.levels.filter((l: any) => l.on !== false)
  const ex = (l: any) => l.key === 'ulb' ? (p.hierarchy[0] && on[0]?.key === 'ulb' ? p.hierarchy[0] : `${l.en || 'Local body'} 1`) : l.key === 'circle' ? (p.hierarchy[0] || 'North') : l.key === 'dma' ? 'DMA-01' : 'Sub-DMA 1A'
  return <div className="card" style={{ padding: 12 }} data-testid="label-preview"><b style={{ fontWeight: 600 }}>Preview</b>
    <dl className="kv" style={{ marginTop: 6 }}>
      <dt>Header</dt><dd>{['Project', ...on.map((l: any) => l.en)].map((x: string) => <span key={x} className="bdg b-grey" style={{ marginRight: 4 }}>{x}</span>)}</dd>
      <dt>Breadcrumb</dt><dd>{[p.name || 'Project', ...on.map(ex)].join(' › ')}</dd>
      <dt>Report title</dt><dd>Daily water balance · {ex(on.find((l: any) => l.key === 'ulb') || { key: 'ulb' })}</dd>
      <dt>Hindi</dt><dd lang="hi">{on.map((l: any) => l.hi).filter(Boolean).join(' › ') || '—'}</dd>
    </dl></div>
}

/** v1.8 (W-49, CA-15): one logo per level. A level uses the logo of the level above unless it has its own. */
function LevelLogos({ p, set, topLbl }: { p: any; set: (k: string, v: any) => void; topLbl: string }) {
  const ll: Record<string, string> = p.level_logos || {}
  return <><Text size="small" className="text-ui-fg-subtle">Header, dashboards, reports, exports and bills show the logo of the scope they belong to. A level without its own logo shows the logo of the level above. PNG or SVG, with a preview before saving.</Text>
    <table className="t" data-testid="wizard-logos"><thead><tr><th>Level</th><th>Name</th><th>Logo</th><th /></tr></thead><tbody>
      <tr><td>Platform</td><td>UMPESL WMS</td><td>Platform logo (set by Super Admin)</td><td /></tr>
      <tr><td>Project</td><td>{p.name || 'New Project'}</td><td>{p.logos.left ? 'Own logo uploaded' : 'Platform logo'}</td>
        <td><Button size="small" variant="secondary" onClick={() => set('logos', { ...p.logos, left: !p.logos.left })}>{p.logos.left ? 'Remove' : 'Upload'}</Button></td></tr>
      {p.hierarchy.map((h: string) => <tr key={h}><td>{topLbl}</td><td>{h}</td>
        <td><select className="inp" aria-label={`${h} logo`} value={ll[h] || 'above'} onChange={e => set('level_logos', { ...ll, [h]: e.target.value })}><option value="above">Same as project</option><option value="own">Own logo</option></select></td>
        <td>{ll[h] === 'own' && <span className="txt s">logo-{h.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png (demo)</span>}</td></tr>)}
    </tbody></table></>
}

/** v1.8 (W-50, M2-21): a test push shows accepted and rejected readings and the stamped source. */
function TestPush({ p, set }: { p: any; set: (k: string, v: any) => void }) {
  const tp = p.test_push as null | { at: string; rows: [string, string, string, string][] }
  const run = () => set('test_push', { at: new Date().toISOString(), rows: [
    ['FT-101 flow', '412.6 m³/h', 'Accepted', 'PLC login plc-01 · stamped'], ['PT-102 pressure', '3.4 bar', 'Accepted', 'PLC login plc-01 · stamped'],
    ['LT-103 level', '—', 'Rejected: unknown tag', 'Map the tag in Instruments and tags'], ['FT-104 flow', '-12 m³/h', 'Rejected: below range', 'Range 0–900 m³/h']] })
  return <div className="card" style={{ padding: 12 }} data-testid="test-push"><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b style={{ fontWeight: 600, flex: 1 }}>Test push</b><Button size="small" variant="secondary" onClick={run}>Send test push</Button></div>
    {tp ? <table className="t sm" style={{ marginTop: 8 }}><thead><tr><th>Tag</th><th>Value</th><th>Result</th><th>Source / note</th></tr></thead><tbody>{tp.rows.map(r => <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td><Status v={r[2] === 'Accepted' ? 'active' : 'failed'} label={r[2]} /></td><td>{r[3]}</td></tr>)}</tbody></table>
      : <p className="txt s" style={{ marginTop: 6 }}>Sends four sample readings through the ingestion API (rate limit 3 pushes/s). Nothing reaches a live project.</p>}
  </div>
}
