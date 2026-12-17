// WEB-M1-12 Roles and permission matrix (built from the same access table that gates menus and URLs).
import { useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { Page, useApi } from '../shr/kit'
import { EXP_KEYS, permissionsFor, matrixLocked } from '@mock/access'
import { api } from '../../lib/api'
import { Icon } from '../../ui/Icon'
import { M2DATA, type Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'
import { useNavigate } from 'react-router-dom'

const ROLES: [string, string][] = [['SA', 'Super Admin'], ['PA', 'Project Admin'], ['MG', 'Management'], ['DE', 'Design Engineer'], ['UA', 'ULB Admin'], ['CR', 'Control Room'], ['FE', 'Field Engineer'], ['VW', 'Viewer'], ['SUP', 'Cidroy support']]
const LV: Record<string, string> = { E: 'Edit', V: 'View', A: 'Approve', O: 'Own items', '-': 'No access' }
export function Roles({ screen }: { screen: Screen }) {
  const { perms } = useSession(); const nav = useNavigate(); const [menu, setMenu] = useState<'main' | 'set'>('main')
  // v1.8 (W-02, CA-06): edit cells, give a reason, submit; the change always waits for a second approver. Locked cells cannot change.
  const mx = useApi<any>('/admin/v16/role-matrix'); const [edit, setEdit] = useState(false); const [ch, setCh] = useState<Record<string, string>>({}); const [reason, setReason] = useState(''); const [err, setErr] = useState('')
  const canEdit = !!mx.data?.can_edit && perms?.menus.roles === 'E'; const pending: string | null = mx.data?.pending || null
  const submit = async () => { setErr(''); try { const changes = Object.entries(ch).map(([k, to]) => { const [role, key] = k.split('|'); return { role, key, to } })
    const r = await api<any>('/admin/v16/role-matrix', { method: 'PUT', body: { changes, reason } }); toast.success('Sent for approval', { description: `${r.approval_request?.id} · a second person must approve; you cannot approve your own change` }); setEdit(false); setCh({}); setReason(''); mx.reload() } catch (e: any) { setErr(e.message) } }
  // R-12: read the effective rights (aliases and derived keys included), the same ones that gate menus and URLs.
  const PM: Record<string, Record<string, string>> = Object.fromEntries(ROLES.map(([c]) => [c, permissionsFor(c).menus]))
  const groups: [string, [string, string][]][] = (menu === 'main' ? M2DATA.NAVMAIN : M2DATA.NAVSET)
  return (<Page id={screen.id} title="Roles and permissions" sub="Fixed system roles for Phase 1. Letters: E edit · V view · O own items · — no access. Changes to a role go for approval."
    banner={pending ? <div className="ban warn" style={{ margin: '12px 24px 0' }} data-testid="matrix-pending">A matrix change is waiting for a second approver: <button className="lnk" onClick={() => nav('/approvals')}>{pending}</button>. Current rights stay in force until then.</div> : undefined}
    actions={<>{canEdit && !pending && !edit && <Button size="small" variant="secondary" onClick={() => setEdit(true)} data-testid="matrix-edit">Edit matrix</Button>}
      {edit && <Button size="small" variant="secondary" onClick={() => { setEdit(false); setCh({}); setErr('') }}>Cancel</Button>}
      {perms?.menus.roles === 'E' && <Button size="small" variant="secondary" onClick={() => nav('/settings/roles/web-m1-13')}>Custom role</Button>}
      {perms?.can_export !== false && <Button size="small" variant="secondary" onClick={() => toast.info('Role matrix exported', { description: 'Mock: CSV written to Exports.' })}>Export</Button>}</>}>
    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>{(['main', 'set'] as const).map(m => <button key={m} className={'fpill ' + (menu === m ? 'on' : '')} aria-pressed={menu === m} onClick={() => setMenu(m)}>{m === 'main' ? 'Main menu' : 'Settings'}</button>)}</div>
    <div style={{ overflowX: 'auto' }}><table className="t" style={{ minWidth: 900 }}><thead><tr><th>Area</th>{ROLES.map(([c, n]) => <th key={c} title={n} style={{ textAlign: 'center' }}>{c}</th>)}</tr></thead>
      <tbody>{groups.map(([g, items]) => [<tr key={g}><td colSpan={ROLES.length + 1} style={{ fontWeight: 500, background: 'var(--bg-subtle)' }}>{g}</td></tr>,
        ...items.filter(([k]) => k).map(([k, label]) => <tr key={k}><td>{label}{EXP_KEYS.has(k) && <> <span className="exptag">EXP</span></>}</td>
          {ROLES.map(([c]) => { const l = (PM[c]?.[k] || '-'); const lock = matrixLocked(c, k); const id = c + '|' + k; const v = ch[id] ?? l
            if (edit && !lock && c !== 'SUP') return <td key={c} style={{ textAlign: 'center' }} className={ch[id] ? 'mx-ch' : undefined}><select className="inp" style={{ height: 28, padding: '0 4px', width: 56 }} aria-label={`${label} · ${c}`} value={v} onChange={e => { const n = { ...ch }; if (e.target.value === l) delete n[id]; else n[id] = e.target.value; setCh(n) }}>{['E', 'V', 'O', '-'].map(o => <option key={o} value={o}>{o === '-' ? '—' : o}</option>)}{v === 'A' && <option value="A">A</option>}</select></td>
            return <td key={c} style={{ textAlign: 'center' }} aria-label={`${c}: ${LV[l]}${lock ? ' (locked)' : ''}`} title={lock || LV[l]}>{l === '-' ? '—' : l}{lock && edit && <> <Icon name="lock" size={12} /></>}</td> })}</tr>)])}
        <tr><td colSpan={ROLES.length + 1} style={{ fontWeight: 500, background: 'var(--bg-subtle)' }}>Data rules</td></tr>
        {([['Personal data in clear', 'personal_data'], ['NRW figures', 'nrw'], ['Acknowledge alarms', 'can_ack_alarms'], ['Approve changes', 'can_approve']] as const).map(([l, k]) =>
          <tr key={k}><td>{l}</td>{ROLES.map(([c]) => { const v = (permissionsFor(c) as any)[k]; return <td key={c} style={{ textAlign: 'center' }} aria-label={`${c}: ${v ? 'yes' : 'no'}`}>{v ? 'Yes' : '—'}</td> })}</tr>)}
      </tbody></table></div>
    {edit && <div className="card" style={{ padding: 12, marginTop: 12, display: 'grid', gap: 8 }} data-testid="matrix-submit">
      <b style={{ fontWeight: 600 }}>{Object.keys(ch).length} cell{Object.keys(ch).length === 1 ? '' : 's'} changed</b>
      {Object.keys(ch).length > 0 && <table className="t sm"><thead><tr><th>Role · area</th><th>Before</th><th>After</th></tr></thead><tbody>{Object.entries(ch).map(([k, to]) => { const [r, key] = k.split('|'); return <tr key={k}><td>{r} · {key}</td><td>{LV[PM[r]?.[key] || '-']}</td><td>{LV[to]}</td></tr> })}</tbody></table>}
      <label className="fld">Reason (mandatory)<input className="inp" value={reason} onChange={e => setReason(e.target.value)} placeholder="Why this role needs the change" /></label>
      <p className="txt s" style={{ margin: 0 }}>Role-permission changes always need a second approver (CA-06, CA-11); the maker cannot approve their own change. Locked cells (<Icon name="lock" size={12} />): Viewer NRW (AR-05) and Super Admin.</p>
      {err && <div className="ban err" role="alert">{err}</div>}
      <div><Button size="small" disabled={!Object.keys(ch).length} onClick={submit}>Submit for approval</Button></div></div>}
  </Page>)
}
