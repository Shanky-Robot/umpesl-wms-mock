// GIS package and hydraulic model versions: upload, baseline lock, delete to the recycle bin, restore, whole-network removal and
// the importer's correction choices (Shanky 18-12-2026, features of the Voltas-main importer). SRS-M4-002 interfaces:
// POST /admin/wms/models/{id}/lock|unlock, DELETE /admin/wms/models/{id}; the GIS package routes mirror them (Proposed).
// Rules (PRD M4-02/M4-03): latest 5 versions per ULB; a locked version is never deleted, also not by the 5-version rule;
// deleting the live version puts the previous one back; the only usable version cannot be deleted.
import { http, HttpResponse } from 'msw'
import { getDB, persist, audit, now } from '../../db'
import { hyd, saveHyd } from '../../hyd'
import { gisPackages, recycleBin, binPut, ULB_CODE, ULB_TOWN, type GisPackage } from '../../gisFiles'
import { sendError, currentUser, scopeIds } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import type { StaffUser } from '../../seed/users'

export const FILE_ROLES = ['SA', 'PA', 'DE'] // gis_model:upload|lock|delete (SRS-M4-002); PA = SA inside the project (OP-39)
const NETWORK_ROLES = ['SA', 'PA']
type Kind = 'gis' | 'hyd'
interface Ver { id: string; ulb_id: string; version: string; file: string; status: string; locked: boolean; at: string }
const LABEL: Record<Kind, string> = { gis: 'GIS package', hyd: 'Hydraulic model' }
const body = async (r: Request) => (await r.json().catch(() => ({}))) as any

function all(kind: Kind): Ver[] {
  return kind === 'gis' ? gisPackages() : hyd().versions.map(v => ({ ...v, at: v.uploaded_at }))
}
function rawOf(kind: Kind, id: string): any { return kind === 'gis' ? gisPackages().find(x => x.id === id) : hyd().versions.find(x => x.id === id) }
function save(kind: Kind, fn: () => void) { if (kind === 'gis') { fn(); persist() } else saveHyd(() => fn()) }
function removeRaw(kind: Kind, id: string) { if (kind === 'gis') { const L = gisPackages(); L.splice(L.findIndex(x => x.id === id), 1) } else { const h = hyd(); h.versions = h.versions.filter(x => x.id !== id) } }
function guard(request: Request, roles = FILE_ROLES): { u?: StaffUser; err?: Response } {
  const u = currentUser(request); if (!u) return { err: sendError('UNAUTHENTICATED', 'Sign in to continue.') }
  if (!roles.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role can view versions but not change them (Design Engineer, Project Admin, Super Admin).') }
  return { u }
}
const usable = (s: string) => s === 'approved' || s === 'archived'
const byAt = (a: Ver, b: Ver) => Date.parse(b.at) - Date.parse(a.at)

function lock(kind: Kind) {
  return async ({ request, params }: any) => {
    if (!['lock', 'unlock'].includes(String(params.action))) return undefined
    const { u, err } = guard(request); if (err) return err
    const v = rawOf(kind, String(params.id)); if (!v || !scopeIds(u!).has(v.ulb_id)) return sendError('NOT_FOUND', 'No such version in your scope.')
    const b = await body(request); const on = String(params.action) === 'lock'
    if (on) {
      if (!usable(v.status)) return sendError('VALIDATION', 'Only an approved or kept version can be the baseline. A refused or pending version cannot be locked.')
      if (b.confirm !== true) return sendError('VALIDATION', 'Confirm the baseline version to lock it (M4-02).', { field: 'confirm' })
      if (v.locked) return HttpResponse.json({ id: v.id, locked: true, message: `${v.version} is already locked.` })
    } else if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason for unlocking the baseline.', { field: 'reason' })
    save(kind, () => { v.locked = on })
    audit(u!, `${kind === 'gis' ? 'gis' : 'model'}.${on ? 'lock' : 'unlock'}`, v.id, `${ULB_TOWN[v.ulb_id]} ${v.version} ${on ? 'locked as baseline: never deleted' : `unlocked · ${b.reason}`}`)
    return HttpResponse.json({ id: v.id, locked: on, message: on ? `${v.version} locked as the baseline. It is never deleted, also not by the 5-version rule.` : `${v.version} unlocked. It can now be deleted.` })
  }
}

function del(kind: Kind) {
  return async ({ request, params }: any) => {
    const { u, err } = guard(request); if (err) return err
    const id = String(params.id); const v = rawOf(kind, id); if (!v || !scopeIds(u!).has(v.ulb_id)) return sendError('NOT_FOUND', 'No such version in your scope.')
    const b = await body(request); const town = ULB_TOWN[v.ulb_id]
    if (v.locked) return sendError('CONFLICT', `${v.version} is locked as the baseline and is never deleted. Unlock it first (M4-02).`)
    if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason (kept in the audit trail).', { field: 'reason' })
    let restored = ''
    if (v.status === 'approved') {
      if (String(b.confirm || '').trim().toLowerCase() !== v.version.toLowerCase()) return sendError('VALIDATION', `This is the live version. Type ${v.version} to confirm.`, { field: 'confirm' })
      const prev = all(kind).filter(x => x.ulb_id === v.ulb_id && x.id !== id && x.status === 'archived').sort(byAt)[0]
      if (!prev) return sendError('CONFLICT', `${v.version} is the only usable ${LABEL[kind].toLowerCase()} of ${town}. Upload and approve another version before deleting it.`)
      save(kind, () => { const p = rawOf(kind, prev.id); p.status = 'approved' }); restored = prev.version
    }
    if (v.status === 'awaiting_approval') for (const a of getDB().approvals) if (a.entity_id === id && a.status === 'pending') { a.status = 'stale'; a.comment = 'Withdrawn: the version was deleted' }
    const item = { ...v, status: v.status === 'approved' ? 'archived' : v.status }
    save(kind, () => removeRaw(kind, id))
    const bin = binPut(LABEL[kind], `${town} ${v.version} · ${v.file}`, `${u!.name} (${u!.role})`, { store: kind, item })
    audit(u!, `${kind === 'gis' ? 'gis' : 'model'}.version_deleted`, id, `${town} ${v.version} ${v.file} → recycle bin ${bin.id} · ${b.reason}${restored ? ` · ${restored} is live again` : ''}`)
    return HttpResponse.json({ deleted: id, bin: bin.id, restored, message: `${v.version} moved to the recycle bin (${bin.id}, restorable for 30 days).${restored ? ` ${restored} is the live version again.` : ''}` })
  }
}

export const gisFileHandlers = [
  http.get('*/admin/wms/gis/packages', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ids = scopeIds(u); return HttpResponse.json({ data: gisPackages().filter(p => ids.has(p.ulb_id)), can_edit: FILE_ROLES.includes(u.role), can_remove_network: NETWORK_ROLES.includes(u.role) })
  }),
  http.post('*/admin/wms/gis/packages', async ({ request }) => {
    const { u, err } = guard(request); if (err) return err
    const b = await body(request); if (!ULB_CODE[b.ulb_id] || !b.file) return sendError('VALIDATION', 'Choose a ULB and a package.', { field: 'file' })
    if (!scopeIds(u!).has(b.ulb_id)) return sendError('FORBIDDEN', 'That ULB is outside your scope.')
    const L = gisPackages(); const mine = L.filter(p => p.ulb_id === b.ulb_id)
    if (mine.length >= 5 && mine.every(p => p.locked)) return sendError('CONFLICT', 'Upload refused: all 5 kept versions are locked. Unlock or delete a version first (M4-02).')
    let pruned = ''
    if (mine.length >= 5) { const drop = [...mine].filter(p => !p.locked && p.status !== 'approved').sort((a, c) => Date.parse(a.at) - Date.parse(c.at))[0]; if (drop) { L.splice(L.indexOf(drop), 1); pruned = drop.version; audit(u!, 'gis.version_pruned', drop.id, `${ULB_TOWN[b.ulb_id]} ${drop.version}: oldest unlocked version removed, 5 kept (M4-02)`) } }
    const n = Math.max(0, ...mine.map(p => +p.version.replace(/\D/g, '') || 0)) + 1; const code = ULB_CODE[b.ulb_id]; const id = `GP-${code}-${n}`
    const live = mine.find(p => p.status === 'approved')
    L.unshift({ id, ulb_id: b.ulb_id, file: b.file, version: 'v' + n, report: b.report || ULB_TOWN[b.ulb_id].toLowerCase(), features: b.features || live?.features || 0, status: 'awaiting_approval', locked: false, by: `${u!.name} (${u!.role})`, at: new Date(now()).toISOString(), note: 'No Blockers; awaiting approval' })
    persist(); audit(u!, 'gis.upload', id, `${b.file} · gates passed`)
    const r = makerChecker(u!, 'gis_package', `GIS package ${ULB_TOWN[b.ulb_id]} v${n} (${b.file})`, 'gis_package', id, b.ulb_id, [{ field: 'Live GIS version', before: live ? `${live.version} · ${live.file}` : '—', after: `v${n} · ${b.file}` }])
    if (pruned) { const j = await r.json(); return HttpResponse.json({ ...j, pruned, id }, { status: 202 }) }
    return r
  }),
  http.post('*/admin/wms/gis/packages/:id/:action', lock('gis')),
  http.delete('*/admin/wms/gis/packages/:id', del('gis')),
  http.put('*/admin/wms/gis/packages/:id/fixes', async ({ request, params }) => {
    const { u, err } = guard(request); if (err) return err
    const p = gisPackages().find(x => x.id === params.id); if (!p || !scopeIds(u!).has(p.ulb_id)) return sendError('NOT_FOUND', 'No such version in your scope.')
    if (p.status !== 'awaiting_approval') return sendError('VALIDATION', 'Corrections are chosen before a version is approved. This version is ' + p.status.replace('_', ' ') + '.')
    const b = await body(request); const fixes = b.fixes || {}
    if (Object.values(fixes).some(v => v !== 'apply' && v !== 'keep')) return sendError('VALIDATION', 'Each correction is apply or keep.')
    p.fixes = { ...(p.fixes || {}), ...fixes }; persist()
    audit(u!, 'gis.fixes', p.id, Object.entries(fixes).map(([k, v]) => `${k} ${v}`).join(', '))
    return HttpResponse.json({ id: p.id, fixes: p.fixes, message: 'Choices saved with the version.' })
  }),
  http.post('*/admin/wms/models/:id/:action', lock('hyd')),
  http.delete('*/admin/wms/models/:id', del('hyd')),
  // A ULB's GIS packages and models, removed completely (Voltas-main "Remove network"): SA/PA, the ULB code typed again.
  http.delete('*/admin/wms/gis/ulbs/:ulb/network', async ({ request, params }) => {
    const { u, err } = guard(request, NETWORK_ROLES); if (err) return err
    const ulb = String(params.ulb); const code = ULB_CODE[ulb]; if (!code || !scopeIds(u!).has(ulb)) return sendError('NOT_FOUND', 'No such ULB in your scope.')
    const b = await body(request)
    if (String(b.confirm || '').trim().toUpperCase() !== code) return sendError('VALIDATION', `Type ${code} to confirm removing the network of ${ULB_TOWN[ulb]}.`, { field: 'confirm' })
    if (String(b.reason || '').trim().length < 5) return sendError('VALIDATION', 'Give a reason (kept in the audit trail).', { field: 'reason' })
    const vs = (['gis', 'hyd'] as Kind[]).flatMap(k => all(k).filter(v => v.ulb_id === ulb).map(v => ({ k, v })))
    const locked = vs.filter(x => x.v.locked)
    if (locked.length) return sendError('CONFLICT', `${locked.length} locked version(s) of ${ULB_TOWN[ulb]} (${locked.map(x => `${LABEL[x.k]} ${x.v.version}`).join(', ')}). Unlock them first; a locked version is never deleted.`)
    for (const { k, v } of vs) { const raw = rawOf(k, v.id); save(k, () => removeRaw(k, v.id)); binPut(LABEL[k], `${ULB_TOWN[ulb]} ${v.version} · ${v.file}`, `${u!.name} (${u!.role})`, { store: k, item: { ...raw, status: raw.status === 'approved' ? 'archived' : raw.status } }) }
    audit(u!, 'gis.network_removed', ulb, `${ULB_TOWN[ulb]}: ${vs.length} versions to the recycle bin · ${b.reason}`)
    return HttpResponse.json({ removed: vs.length, message: `${vs.length} versions of ${ULB_TOWN[ulb]} moved to the recycle bin. ${ULB_TOWN[ulb]} has no GIS package or model until one is restored or uploaded.` })
  }),
  http.post('*/admin/wms/recycle-bin/:id/restore', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const bin = recycleBin(); const i = bin.findIndex(x => x.id === params.id); if (i < 0) return sendError('NOT_FOUND', 'Not in the recycle bin.')
    const b = bin[i]; const roles = b.payload ? FILE_ROLES : ['SA', 'PA', 'UA']
    if (!roles.includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot restore this item.')
    if (b.payload) {
      const k = b.payload.store; const it = b.payload.item
      if (all(k).filter(v => v.ulb_id === it.ulb_id).length >= 5) return sendError('CONFLICT', `${ULB_TOWN[it.ulb_id]} already keeps 5 versions. Delete one before restoring (M4-02).`)
      const hasLive = all(k).some(v => v.ulb_id === it.ulb_id && v.status === 'approved')
      const back = { ...it, status: it.status === 'archived' && !hasLive ? 'approved' : it.status }
      save(k, () => { if (k === 'gis') gisPackages().unshift(back as GisPackage); else hyd().versions.push(back) })
    }
    bin.splice(i, 1); persist(); audit(u, 'recycle.restore', b.id, b.name)
    return HttpResponse.json({ restored: b.id, message: `${b.kind} “${b.name}” is back where it was.` })
  }),
]

ON_APPROVE.gis_package = a => { const L = gisPackages(); const p = L.find(x => x.id === a.entity_id); if (!p) return; for (const o of L) if (o.ulb_id === p.ulb_id && o.status === 'approved') o.status = 'archived'; p.status = 'approved'; p.approved_at = new Date(now()).toISOString(); p.note = 'Approved'; persist() }
ON_REJECT.gis_package = a => { const p = gisPackages().find(x => x.id === a.entity_id); if (p) { p.status = 'refused'; p.note = 'Rejected by the checker'; persist() } }
