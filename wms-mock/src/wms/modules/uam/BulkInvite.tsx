// WEB-M1-09 Bulk invite (Figma 03-Bulk invite): template → drop a file → every row checked with the single-invite rules →
// ready / rejected → invite the ready rows. Rejected rows never get an invitation. The mock reads .csv (an .xlsx export is
// not parsed in the browser; see DECISIONS D-85) and offers a sample file so the flow can be shown offline.
import { useRef, useState } from 'react'
import { toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { getDB } from '@mock/db'
import { download } from '../../spec/interactions'
import { FocusPage, Heading, UiButton, Note, FileCard, Dialog, SelectInput, Icon } from '../../ui/kit'
import { ROLE_NAMES } from './Users'
import { VALIDITY, invitableRoles } from './Invite'

const COLS = ['Email', 'Name', 'Mobile', 'Role', 'Circle', 'ULB', 'DMA']
const REQUIRED = ['Email', 'Name', 'Mobile', 'Role', 'ULB']
type Row = { row: number; email: string; name: string; mobile: string; roleText: string; role: string; ulbText: string; dmaText: string; scope: string[] }
type Res = { row: number; ok: boolean; problem: { message: string; field: string; code: string } | null }

export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let cell = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c; continue }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = '' } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = '' } else cell += c
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out.filter(r => r.some(x => x.trim()))
}
const toCsv = (rows: string[][]) => rows.map(r => r.map(x => /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x).join(',')).join('\n')
const roleFrom = (t: string) => { const v = t.trim(); const hit = Object.entries(ROLE_NAMES).find(([k, n]) => k.toLowerCase() === v.toLowerCase() || n.toLowerCase() === v.toLowerCase()); return hit ? hit[0] : v }

/** Figma wording for each rejection (frames 77, 95). */
function why(r: Row, p: Res['problem'], byRole?: string): [string, string] {
  if (!p) return ['', '']
  const allowed = invitableRoles(byRole).map(x => ROLE_NAMES[x]); const list = allowed.slice(0, -1).join(', ') + ' or ' + allowed[allowed.length - 1]
  switch (p.code) {
    case 'E-US-01': return ['Enter a valid email address.', r.email && !/\.[a-z]{2,}$/i.test(r.email) ? `The address has no ending. Add it, like ${r.email.split('@')[0] || 'name'}@umpesl.in.` : 'Check the address in the sheet.']
    case 'E-US-02': return ['This person is already a member of this Project.', /earlier row/.test(p.message) ? 'The same email is on an earlier row. Keep one row per person.' : `${r.name || 'This person'} already has access. Change their role from Users instead.`]
    case 'E-US-03': return ['Enter a 10-digit mobile number.', 'Mobile numbers have 10 digits. +91 is added for you.']
    case 'E-US-04': return ['This mobile number belongs to another user.', 'Check the number in the sheet. Each person needs their own mobile.']
    case 'E-US-05': return ['You cannot assign this role.', `The row asks for ${r.roleText || 'no role'}. You can give ${list}.`]
    default: return byRole === 'UA' ? ['Only the Super Admin or Project Admin can give access to another ULB.', 'Keep the row to your own ULB, or ask your Project Admin to send this one.']
      : ['This place is not in the Project’s hierarchy.', `Check the ULB and DMA names (“${[r.ulbText, r.dmaText].filter(Boolean).join(' / ') || 'empty'}”) against Hierarchy and levels.`]
  }
}

export function BulkInvite({ onClose }: { onClose: (newUserId?: string) => void }) {
  const { user, scope, project } = useSession(); const org = getDB().org
  const [file, setFile] = useState<{ name: string; rows: Row[]; at: number } | null>(null)
  const [mismatch, setMismatch] = useState<string[] | null>(null); const [xlsx, setXlsx] = useState(false)
  const [phase, setPhase] = useState<'start' | 'checking' | 'results' | 'sending'>('start'); const [done, setDone] = useState(0)
  const [res, setRes] = useState<Res[]>([]); const [show, setShow] = useState<'rej' | 'ok'>('rej'); const [all, setAll] = useState(false)
  const [valid, setValid] = useState('7'); const [over, setOver] = useState(false); const [ask, setAsk] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const ulbs = org.filter(n => n.kind === 'ulb')
  const homeUlb = (scope.ulb && org.find(n => n.id === scope.ulb)) || (user?.role === 'UA' ? org.find(n => (user.scope || []).includes(n.id) && n.kind === 'ulb') : undefined) || ulbs.find(u => u.name === 'Jhansi') || ulbs[0]

  const resolve = (ulbText: string, dmaText: string, role: string): string[] => {
    if (['PA', 'MG'].includes(role)) return [project]
    const u = ulbs.find(x => x.name.toLowerCase() === ulbText.trim().toLowerCase() || x.code.toLowerCase() === ulbText.trim().toLowerCase()); if (!u) return []
    if (!dmaText.trim()) return [u.id]
    const d = org.find(x => (x.kind === 'dma' || x.kind === 'sub_dma') && (x.name.toLowerCase() === dmaText.trim().toLowerCase() || x.code.toLowerCase() === dmaText.trim().toLowerCase()) && (x.parent_id === u.id || org.find(p => p.id === x.parent_id)?.parent_id === u.id))
    return d ? [d.id] : []
  }
  const load = (name: string, text: string) => {
    setMismatch(null); setRes([]); setPhase('start'); setXlsx(false)
    const grid = parseCsv(text); const head = (grid[0] || []).map(h => h.trim())
    const miss = REQUIRED.filter(c => !head.some(h => h.toLowerCase() === c.toLowerCase()))
    const idx = (c: string) => head.findIndex(h => h.toLowerCase() === c.toLowerCase())
    const rows: Row[] = miss.length ? [] : grid.slice(1, 501).map((r, i) => { const g = (c: string) => (idx(c) >= 0 ? r[idx(c)] || '' : '').trim(); const role = roleFrom(g('Role'))
      return { row: i + 2, email: g('Email'), name: g('Name'), mobile: g('Mobile'), roleText: g('Role'), role, ulbText: g('ULB'), dmaText: g('DMA'), scope: resolve(g('ULB'), g('DMA'), role) } })
    setFile({ name, rows, at: Date.now() }); if (miss.length) setMismatch(miss)
  }
  const pick = (f?: File | null) => { if (!f) return
    if (f.size > 2 * 1024 * 1024) { toast.error('This file is larger than 2 MB.', { description: 'Split it into two files of up to 500 rows each.' }); return }
    if (/\.xlsx$/i.test(f.name)) { setFile({ name: f.name, rows: [], at: Date.now() }); setXlsx(true); setMismatch(null); return }
    f.text().then(t => load(f.name, t)) }
  const sample = () => {
    const h = homeUlb?.name || 'Jhansi'; const cir = org.find(n => n.id === homeUlb?.parent_id)?.name || ''
    const dmas = org.filter(n => n.kind === 'dma' && n.parent_id === homeUlb?.id).map(d => d.code)
    const people = ['Sunil Kumar', 'Priya Sharma', 'Arjun Singh', 'Kiran Mehta', 'Farhan Ali', 'Lata Pandey', 'Deepak Yadav', 'Sana Khan', 'Mohit Verma', 'Raj Prakash', 'Anita Gupta', 'Vikas Tiwari', 'Pooja Rai', 'Imran Qureshi', 'Rekha Singh', 'Ashok Pal', 'Nidhi Jain', 'Meena Devi', 'Rahul Dubey', 'Seema Bano', 'Gaurav Mishra', 'Kavita Saxena', 'Naveen Rawat', 'Sunita Arora']
    const roles = ['Field Engineer', 'Control Room Operator', 'Field Engineer', 'Viewer']
    const rows = people.map((n, i) => { const first = n.split(' ')[0].toLowerCase(); const role = roles[i % 4]
      return [`${first}.${n.split(' ')[1][0].toLowerCase()}@umpesl.in`, n, `97${String(41000000 + i * 1373 + Date.now() % 997).padStart(8, '0')}`, role, cir, h, role === 'Field Engineer' ? dmas[i % Math.max(1, dmas.length)] || '' : ''] })
    rows[3][0] = 'kiran@umpesl'                                       // row 5 · E-US-01
    if (user?.role === 'UA') rows[9][3] = 'ULB Admin'; else rows[9][2] = '9876500012'   // row 11 · E-US-05 or E-US-04
    if (user?.role === 'UA') rows[17][5] = ulbs.find(u => u.id !== homeUlb?.id && u.status === 'live')?.name || 'Lucknow'; else rows[17][0] = 'mg@demo.umpesl.in' // row 19 · E-RA-03 or E-US-02
    load(`staff_${h.toLowerCase()}.csv`, toCsv([COLS, ...rows]))
  }
  const check = async () => {
    if (!file?.rows.length) return
    setPhase('checking'); setDone(0)
    for (let i = 1; i <= file.rows.length; i += Math.ceil(file.rows.length / 8)) { setDone(i); await new Promise(r => setTimeout(r, 90)) }
    try { const r = await api<any>('/admin/invitations/bulk', { body: { rows: rows4api(file.rows), valid_days: Number(valid), dry_run: true } }); setRes(r.results); setShow(r.results.some((x: Res) => !x.ok) ? 'rej' : 'ok'); setPhase('results') }
    catch (e: any) { toast.error(e.message); setPhase('start') }
  }
  const rows4api = (rs: Row[]) => rs.map(r => ({ row: r.row, email: r.email, name: r.name, mobile: r.mobile, role: r.role, scope: r.scope, valid_days: Number(valid) }))
  const ready = file ? file.rows.filter(r => res.find(x => x.row === r.row)?.ok) : []
  const rejected = file ? file.rows.filter(r => res.find(x => x.row === r.row && !x.ok)) : []
  const send = async () => {
    setPhase('sending')
    try {
      const r = await api<any>('/admin/invitations/bulk', { body: { rows: rows4api(ready), valid_days: Number(valid) } })
      if (r.__status === 202) toast.info(`${ready.length} invitations waiting for approval`, { description: 'They’re sent once a second approver agrees.' })
      else toast.success(`${r.user_ids.length} invitations sent`, { description: 'They show as Invited until they accept.' })
      onClose(r.user_ids?.[0] || r.approval_request?.entity_id?.split(',')[0])
    } catch (e: any) { toast.error(e.message); setPhase('results') }
  }
  const close = () => (file && phase !== 'sending' ? setAsk(true) : onClose())
  const byRole = Object.entries(ready.reduce<Record<string, number>>((m, r) => ({ ...m, [r.role]: (m[r.role] || 0) + 1 }), {}))
  const sub = phase === 'results' ? (ready.length === 0 ? `We checked all ${file!.rows.length} rows. None can be invited: fix them in the sheet and upload it again.` : rejected.length === 0 ? `We checked all ${file!.rows.length} rows. Every row is ready to invite.` : `We checked all ${file!.rows.length} rows with the same rules as a single invitation.`)
    : phase === 'sending' ? `Sending ${ready.length} invitations. You can close this window; sending carries on.` : 'Fill in the template, one person per row. Each row is checked with the same rules as a single invitation.'
  const place = (r: Row) => r.scope.map(s => { const n = org.find(x => x.id === s); const p = n && org.find(x => x.id === n.parent_id); return n?.kind === 'ulb' || n?.kind === 'project' ? n.name : `${p?.kind === 'ulb' ? p.name : org.find(x => x.id === p?.parent_id)?.name} / ${n?.code}` }).join(', ')

  return (<FocusPage icon="group" title="Bulk invite" onClose={close} testid="bulk-invite-page" screenId="WEB-M1-09"
    footer={<><UiButton kind="ghost" onClick={close} disabled={phase === 'sending'}>Cancel</UiButton><div className="r">
      {phase === 'results' || phase === 'sending' ? <><span className="lbl">Invitations valid for</span><div style={{ width: 128 }}><SelectInput label="Invitations valid for" value={valid} onChange={setValid} options={VALIDITY} disabled={phase === 'sending'} /></div>
        <UiButton kind="pri" onClick={send} disabled={!ready.length || phase === 'sending'} busy={phase === 'sending'} data-testid="bulk-send">{phase === 'sending' ? 'Sending invitations' : ready.length ? `Invite ${ready.length} ${ready.length === 1 ? 'person' : 'people'}` : 'Invite people'}</UiButton></>
        : <UiButton kind="pri" onClick={check} disabled={!file?.rows.length || !!mismatch || phase === 'checking'} busy={phase === 'checking'} data-testid="bulk-check">{phase === 'checking' ? 'Checking rows' : 'Check rows'}</UiButton>}</div></>}>
    <Heading title="Invite people from a sheet" sub={sub} />
    {phase === 'start' && !file && <div className="ui-card"><div className="ui-file"><span className="ic"><Icon name="table_view" size={18} /></span><div className="nm"><b>Start from the template</b><small>Email, name, mobile, role, circle, ULB and DMA. One person per row, up to 500 rows.</small></div>
      <UiButton size="sm" icon="download" onClick={() => { download('bulk_invite_template.csv', toCsv([COLS, ['sunil.k@umpesl.in', 'Sunil Kumar', '9800000031', 'Field Engineer', 'Circle A', homeUlb?.name || 'Jhansi', 'DMA-01']])); toast.success('Template downloaded', { description: 'bulk_invite_template.csv' }) }}>Download template</UiButton></div></div>}
    {file ? <FileCard name={file.name} meta={phase === 'start' ? (xlsx ? 'Uploaded just now · not read' : mismatch ? 'Uploaded just now · not checked' : `${file.rows.length} rows · not checked yet`) : phase === 'checking' ? `Checking row ${Math.min(done, file.rows.length)} of ${file.rows.length}` : `${file.rows.length} rows · checked just now`}
      action={phase !== 'sending' && phase !== 'checking' && <UiButton size="sm" onClick={() => input.current?.click()}>Replace file</UiButton>}>
      {phase === 'checking' && <div className="ui-bar" role="progressbar" aria-valuenow={done} aria-valuemax={file.rows.length} aria-label="Checking rows"><i style={{ width: `${Math.round(100 * done / file.rows.length)}%` }} /></div>}</FileCard>
      : <div className={'ui-drop' + (over ? ' over' : '')} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }} data-testid="bulk-drop">
        <Icon name="upload_file" size={24} /><b>{over ? 'Drop to upload' : 'Drop the filled template here'}</b><span>or choose a file. .xlsx or .csv, up to 2 MB.</span>
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><UiButton size="sm" onClick={() => input.current?.click()}>Choose file</UiButton><UiButton size="sm" kind="ghost" onClick={sample} data-testid="bulk-sample">Use the sample file</UiButton></div></div>}
    <input ref={input} type="file" accept=".csv,.xlsx" hidden onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} aria-label="Choose file" />
    {mismatch && <Note tone="err" title="This file does not match the template.">The {mismatch.join(' and ')} column{mismatch.length > 1 ? 's are' : ' is'} missing. Copy your rows into the template, then upload it again.</Note>}
    {xlsx && <Note tone="warn" title="The mock reads .csv files only.">Save the sheet as CSV and upload it again, or use the sample file. The real system reads .xlsx too.</Note>}
    {phase === 'start' && <div className="ui-card" style={{ padding: 16 }}><b style={{ fontWeight: 600 }}>Every row is checked for</b><ul className="ui-checks">
      {['A valid email and 10-digit mobile', 'A role you are allowed to give', 'A place inside your scope', 'Not already a member of this Project'].map(t => <li key={t}><Icon name="check_circle" size={16} />{t}</li>)}</ul></div>}
    {(phase === 'results' || phase === 'sending') && <>
      <div className="ui-tiles" role="group" aria-label="Check results">
        <button type="button" className={'ui-tile' + (show === 'ok' ? ' on' : '')} aria-pressed={show === 'ok'} onClick={() => setShow('ok')} data-testid="tile-ready"><span className="tx"><b>Ready to invite</b><small>{ready.length ? 'Get an invitation email when you send' : 'No one in this file can be invited'}</small></span><span className="n">{ready.length}</span></button>
        <button type="button" className={'ui-tile' + (show === 'rej' ? ' on' : '')} aria-pressed={show === 'rej'} onClick={() => setShow('rej')} data-testid="tile-rejected"><span className="tx"><b>Rejected</b><small>{rejected.length ? 'Not invited. Fix them and upload again.' : 'Every row passed the checks'}</small></span><span className="n">{rejected.length}</span></button>
      </div>
      {show === 'rej' ? <div className="ui-card" style={{ overflow: 'hidden' }}><div className="ui-card-h"><b>Rows that will not be invited</b>{rejected.length > 0 && <UiButton size="sm" icon="download" onClick={() => { download('rejected_rows.csv', toCsv([['Row', ...COLS, 'Why it was rejected', 'Code'], ...rejected.map(r => { const p = res.find(x => x.row === r.row)!.problem; return [String(r.row), r.email, r.name, r.mobile, r.roleText, '', r.ulbText, r.dmaText, why(r, p, user?.role)[0], p?.code || ''] })])); toast.success('Rejected rows downloaded') }}>Download rejected rows</UiButton>}</div>
        {rejected.length ? <table className="ui-tbl" data-testid="bulk-rejected"><thead><tr><th style={{ width: 60 }}>Row</th><th style={{ width: 200 }}>Person</th><th>Why it was rejected</th></tr></thead><tbody>
          {rejected.map(r => { const p = res.find(x => x.row === r.row)!.problem; const [w, h] = why(r, p, user?.role); return <tr key={r.row}><td>{r.row}</td><td>{r.name || '—'}<small>{r.email || '—'}</small></td><td><span className="why"><Icon name="error" size={16} /><span>{w}<small>{h} · <span className="ecode">{p?.code}</span></small></span></span></td></tr> })}</tbody></table>
          : <div style={{ padding: 16 }}><Note tone="ok">Every row is ready. No one is left out.</Note></div>}</div>
        : <div className="ui-card" style={{ overflow: 'hidden' }}><div className="ui-card-h"><span><b>People who will be invited</b>{byRole.length > 0 && <small>{byRole.map(([k, n]) => `${n} ${ROLE_NAMES[k]}${n > 1 ? 's' : ''}`).join(' · ')}</small>}</span>{ready.length > 5 && <UiButton size="sm" kind="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${ready.length}`}</UiButton>}</div>
          {ready.length ? <table className="ui-tbl" data-testid="bulk-ready"><thead><tr><th style={{ width: 60 }}>Row</th><th>Person</th><th>Role</th><th>Where they work</th></tr></thead><tbody>
            {(all ? ready : ready.slice(0, 5)).map(r => <tr key={r.row}><td>{r.row}</td><td>{r.name}<small>{r.email}</small></td><td>{ROLE_NAMES[r.role]}</td><td>{place(r)}</td></tr>)}</tbody></table>
            : <div style={{ padding: 16 }}><Note tone="warn">No one in this file can be invited. Fix the rejected rows and upload the file again.</Note></div>}</div>}
      {user?.role === 'UA' && ready.length > 0 && <Note>As a ULB Admin, your invitations wait for a second approver before they’re sent.</Note>}
    </>}
    {ask && <Dialog title="Discard this upload?" onClose={() => setAsk(false)} testid="bulk-discard" footer={<><UiButton size="sm" onClick={() => setAsk(false)}>Keep working</UiButton><UiButton size="sm" kind="danger" onClick={() => onClose()}>Discard</UiButton></>}>
      <p>No one is invited yet. You’ll need to upload {file?.name} again to continue.</p></Dialog>}
  </FocusPage>)
}
