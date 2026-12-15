// WEB-M1-12 Roles and permission matrix (built from the same access table that gates menus and URLs).
import { useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { Page } from '../shr/kit'
import { EXP_KEYS, permissionsFor } from '@mock/access'
import { M2DATA, type Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'
import { useNavigate } from 'react-router-dom'

const ROLES: [string, string][] = [['SA', 'Super Admin'], ['PA', 'Project Admin'], ['MG', 'Management'], ['DE', 'Design Engineer'], ['UA', 'ULB Admin'], ['CR', 'Control Room'], ['FE', 'Field Engineer'], ['VW', 'Viewer'], ['SUP', 'Cidroy support']]
const LV: Record<string, string> = { E: 'Edit', V: 'View', A: 'Approve', O: 'Own items', '-': 'No access' }
export function Roles({ screen }: { screen: Screen }) {
  const { perms } = useSession(); const nav = useNavigate(); const [menu, setMenu] = useState<'main' | 'set'>('main')
  // R-12: read the effective rights (aliases and derived keys included), the same ones that gate menus and URLs.
  const PM: Record<string, Record<string, string>> = Object.fromEntries(ROLES.map(([c]) => [c, permissionsFor(c).menus]))
  const groups: [string, [string, string][]][] = (menu === 'main' ? M2DATA.NAVMAIN : M2DATA.NAVSET)
  return (<Page id={screen.id} title="Roles and permissions" sub="Fixed system roles for Phase 1. Letters: E edit · V view · O own items · — no access. Changes to a role go for approval."
    actions={<>{perms?.menus.roles === 'E' && <Button size="small" variant="secondary" onClick={() => nav('/settings/roles/web-m1-13')}>Custom role</Button>}
      {perms?.can_export !== false && <Button size="small" variant="secondary" onClick={() => toast.info('Role matrix exported', { description: 'Mock: CSV written to Exports.' })}>Export</Button>}</>}>
    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>{(['main', 'set'] as const).map(m => <button key={m} className={'fpill ' + (menu === m ? 'on' : '')} aria-pressed={menu === m} onClick={() => setMenu(m)}>{m === 'main' ? 'Main menu' : 'Settings'}</button>)}</div>
    <div style={{ overflowX: 'auto' }}><table className="t" style={{ minWidth: 900 }}><thead><tr><th>Area</th>{ROLES.map(([c, n]) => <th key={c} title={n} style={{ textAlign: 'center' }}>{c}</th>)}</tr></thead>
      <tbody>{groups.map(([g, items]) => [<tr key={g}><td colSpan={ROLES.length + 1} style={{ fontWeight: 500, background: 'var(--bg-subtle)' }}>{g}</td></tr>,
        ...items.filter(([k]) => k).map(([k, label]) => <tr key={k}><td>{label}{EXP_KEYS.has(k) && <> <span className="exptag">EXP</span></>}</td>
          {ROLES.map(([c]) => { const l = (PM[c]?.[k] || '-'); return <td key={c} style={{ textAlign: 'center' }} aria-label={`${c}: ${LV[l]}`} title={LV[l]}>{l === '-' ? '—' : l}</td> })}</tr>)])}
        <tr><td colSpan={ROLES.length + 1} style={{ fontWeight: 500, background: 'var(--bg-subtle)' }}>Data rules</td></tr>
        {([['Personal data in clear', 'personal_data'], ['NRW figures', 'nrw'], ['Acknowledge alarms', 'can_ack_alarms'], ['Approve changes', 'can_approve']] as const).map(([l, k]) =>
          <tr key={k}><td>{l}</td>{ROLES.map(([c]) => { const v = (permissionsFor(c) as any)[k]; return <td key={c} style={{ textAlign: 'center' }} aria-label={`${c}: ${v ? 'yes' : 'no'}`}>{v ? 'Yes' : '—'}</td> })}</tr>)}
      </tbody></table></div>
  </Page>)
}
