// WEB-M1-09 Invite user (S-09), rebuilt from Figma 01-Invite Flow: full-screen form, two sections, the place fields follow the role.
// Rules (Figma "Rules the invite form enforces"): the role list and the scope tree offer only allowed values; Field Engineer gets
// DMAs or Sub-DMAs in one ULB; mobile 10 digits and unique; link valid 24 hours, 3, 7, 10 or 30 days (7 by default); no password is sent.
import { useMemo, useState } from 'react'
import { toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { useSession } from '../../auth/session'
import { getDB } from '@mock/db'
import { projectById } from '@mock/projects'
import { FocusPage, Heading, Section, Field, TextInput, SelectInput, MobileInput, TagInput, UiButton, type TreeNode } from '../../ui/kit'
import { ROLE_NAMES } from './Users'

export const VALIDITY: [string, string][] = [['1', '24 hours'], ['3', '3 days'], ['7', '7 days'], ['10', '10 days'], ['30', '30 days']]
/** Who may invite whom (Figma rules; OP-39: only Super Admin adds a Project Admin). */
export function invitableRoles(by?: string) { return by === 'UA' ? ['CR', 'FE', 'VW'] : by === 'SA' ? ['PA', 'MG', 'DE', 'UA', 'CR', 'FE', 'VW'] : ['MG', 'DE', 'UA', 'CR', 'FE', 'VW'] }

export function InvitePage({ onClose }: { onClose: (newUserId?: string) => void }) {
  const { user, project, scope } = useSession(); const org = getDB().org
  const [f, setF] = useState({ name: '', email: '', mobile: '', role: '', ulb: '', places: [] as string[], valid: '7' })
  const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false)
  const roles = invitableRoles(user?.role)
  const mine = (id: string) => user?.role === 'SA' || user?.role === 'PA' || (user?.scope || []).some(s => s === id || org.find(n => n.id === id)?.parent_id === s)
  const ulbs = org.filter(n => n.kind === 'ulb' && n.status === 'live' && mine(n.id))
  const ulb = f.ulb || (scope.ulb && ulbs.some(u => u.id === scope.ulb) ? scope.ulb : '')
  const dmaTree: TreeNode[] = useMemo(() => org.filter(n => n.kind === 'dma' && n.parent_id === ulb).sort((a, b) => a.code.localeCompare(b.code))
    .map(d => ({ id: d.id, name: d.name, children: org.filter(s => s.kind === 'sub_dma' && s.parent_id === d.id).map(s => ({ id: s.id, name: s.name })) })), [ulb])
  const ulbNodes: TreeNode[] = ulbs.map(u => ({ id: u.id, name: u.name }))
  const set = (k: string, v: any) => { setF({ ...f, [k]: v }); if (errs[k]) setErrs({ ...errs, [k]: '' }) }
  const placeKind = !f.role ? '' : f.role === 'FE' ? 'dma' : ['PA', 'MG'].includes(f.role) ? 'project' : 'ulb'
  const multiUlb = user?.role === 'SA' || user?.role === 'PA'

  const check = () => {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'Enter the person’s name.'
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(f.email)) e.email = 'Enter a valid email address.'
    if (f.mobile.replace(/\D/g, '').length !== 10) e.mobile = 'Enter 10 digits.'
    if (!f.role) e.role = 'Choose a role.'
    if (placeKind === 'dma' && !ulb) e.ulb = 'Choose a ULB.'
    if (placeKind === 'dma' && !f.places.length) e.places = 'Pick at least one DMA or Sub-DMA.'
    if (placeKind === 'ulb' && !f.places.length) e.places = 'Pick at least one ULB.'
    setErrs(e); return !Object.values(e).some(Boolean)
  }
  const send = async () => {
    if (!check()) return
    setBusy(true)
    const scopeIds = placeKind === 'project' ? [project] : f.places
    try {
      const r = await api<any>('/admin/invitations', { body: { email: f.email.trim(), name: f.name.trim(), mobile: f.mobile.replace(/\D/g, ''), role: f.role, scope: scopeIds, valid_days: Number(f.valid) } })
      if (r.__status === 202) toast.info('Invitation waiting for approval', { description: 'It’s sent once a second approver agrees.' })
      else toast.success('Invitation sent', { description: `Email sent to ${f.email.trim()}.` })
      onClose(r.user_id || r.approval_request?.entity_id)
    } catch (e: any) {
      const fld = e.details?.field
      // Figma wording for E-US-02 / E-US-04; anything else shows the API message.
      const msg = fld === 'email' && e.code === 'CONFLICT' ? 'Already has access to this Project.' : fld === 'mobile' && e.code === 'CONFLICT' ? 'Another user has this number.' : e.message
      if (fld) setErrs({ [fld === 'scope' ? 'places' : fld]: msg }); else toast.error(e.message)
    } finally { setBusy(false) }
  }
  const hintFor: Record<string, string> = { FE: 'Field Engineers get DMAs or Sub-DMAs in one ULB. A DMA includes its Sub-DMAs.', CR: multiUlb ? 'Control Room Operators get whole ULBs. As Super Admin you can pick more than one.' : 'Control Room Operators get whole ULBs inside your scope.', UA: 'ULB Admins run one or more ULBs.', DE: 'Design Engineers work on the ULBs you pick.', VW: 'Viewers see the ULBs you pick, read-only.' }
  return (<FocusPage icon="person_add" title="Invite user" onClose={() => onClose()} testid="invite-page" screenId="WEB-M1-09"
    footer={<><UiButton kind="ghost" onClick={() => onClose()}>Cancel</UiButton><div className="r"><span className="lbl">Link valid for</span><div style={{ width: 128 }}><SelectInput label="Link valid for" value={f.valid} onChange={v => set('valid', v)} options={VALIDITY} /></div>
      <UiButton kind="pri" onClick={send} busy={busy} disabled={busy} data-testid="send-invitation">Send invitation</UiButton></div></>}>
    <Heading title="Invite a user" sub="We’ll email a single-use link. A password is never sent." />
    <form onSubmit={e => { e.preventDefault(); send() }} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <Section title="Who you’re inviting" desc="We’ll send the invitation to this email. They’ll sign in with it.">
        <Field label="Name" htmlFor="iv-n" error={errs.name}><TextInput id="iv-n" value={f.name} placeholder="Full name" onChange={e => set('name', e.target.value)} invalid={!!errs.name} autoComplete="off" /></Field>
        <Field label="Email" htmlFor="iv-e" error={errs.email}><TextInput id="iv-e" type="email" value={f.email} placeholder="name@umpesl.in" onChange={e => set('email', e.target.value)} invalid={!!errs.email} autoComplete="off" /></Field>
        <Field label="Mobile number" htmlFor="iv-m" error={errs.mobile} hint="10 digits. Must not belong to another user."><MobileInput id="iv-m" value={f.mobile} onChange={v => set('mobile', v)} invalid={!!errs.mobile} /></Field>
      </Section>
      <Section title="Role and access" desc="The role sets what they can do. The places you pick set whose data they see.">
        <Field label="Role" htmlFor="iv-r" error={errs.role} hint={!f.role ? 'Pick a role to choose where they can work.' : placeKind === 'project' ? `${ROLE_NAMES[f.role]}s see the whole Project.` : undefined}>
          <SelectInput id="iv-r" value={f.role} placeholder="Choose a role" onChange={v => { setF({ ...f, role: v, places: [], ulb: '' }); setErrs({ ...errs, role: '', places: '', ulb: '' }) }} options={roles.map(r => [r, ROLE_NAMES[r]])} invalid={!!errs.role} /></Field>
        {placeKind === 'dma' && <Field label="ULB" htmlFor="iv-u" error={errs.ulb}><SelectInput id="iv-u" value={ulb} placeholder="Choose a ULB" onChange={v => { setF({ ...f, ulb: v, places: [] }); setErrs({ ...errs, ulb: '' }) }} options={ulbs.map(u => [u.id, u.name])} invalid={!!errs.ulb} /></Field>}
        {placeKind === 'project' && <Field label="Place" htmlFor="iv-p"><TextInput id="iv-p" value={projectById(project)?.name || 'Whole Project'} readOnly /></Field>}
        {placeKind === 'dma' && <Field full label="DMAs and Sub-DMAs" htmlFor="iv-d" error={errs.places} hint={hintFor.FE}>
          <TagInput id="iv-d" tree value={f.places} onChange={v => set('places', v)} options={dmaTree} group={ulb ? `${org.find(n => n.id === ulb)?.name} · ${dmaTree.length} DMAs` : 'Choose a ULB first'} invalid={!!errs.places} /></Field>}
        {placeKind === 'ulb' && <Field full label="ULBs" htmlFor="iv-l" error={errs.places} hint={hintFor[f.role]}>
          <TagInput id="iv-l" value={f.places} onChange={v => set('places', v)} options={ulbNodes} placeholder="Add ULB" single={!multiUlb} invalid={!!errs.places} /></Field>}
      </Section>
      <button type="submit" hidden />
    </form>
  </FocusPage>)
}
