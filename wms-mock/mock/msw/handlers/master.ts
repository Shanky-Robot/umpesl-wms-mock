// Master register of tags and pumps: read, tag-sheet re-map through maker-checker, and the "Apply sample tag list v2"
// demo shortcut (UI review Q7 / Q8, BA decision 13-12-2026, DECISIONS D-44). Read-only for the network (SEC-01):
// nothing here talks to a PLC; a re-map changes IDs and labels only, never a received value (SEC-19).
import { http, HttpResponse } from 'msw'
import { getDB, now, audit, persist } from '../../db'
import { currentUser, sendError } from '../util'
import { makerChecker, ON_APPROVE } from './governance'
import { masterState, tags, pumps, parseCsv, previewSheet, applyMasterMap, SAMPLE_V2, type SheetRow } from '../../master'

const EDIT = ['SA', 'PA', 'DE']
ON_APPROVE.tag_sheet = a => {
  applyMasterMap(a.payload, new Date(now()).toISOString())
  audit(undefined, 'master_register_remapped', 'tag_sheet', `${a.id} · ${a.payload.version} · ${Object.keys(a.payload.tag_map).length} tag and ${Object.keys(a.payload.pump_map).length} pump IDs re-mapped; old IDs kept as aliases`)
}
function submit(u: any, rows: SheetRow[], file: string) {
  const pv = previewSheet(rows)
  if (pv.duplicates.length && !pv.changes.length && !pv.added.length) return { err: sendError('VALIDATION', `Duplicate IDs in the sheet: ${pv.duplicates.join(', ')}. Nothing to submit.`) }
  if (!pv.changes.length && !pv.added.length && !pv.changed.length) return { err: sendError('VALIDATION', 'The sheet matches the master register: nothing to change.') }
  const diff = [...pv.changes.map(c => ({ field: `${c.kind === 'tag' ? 'Tag' : 'Pump'} · ${c.what}`, before: c.from, after: c.to })),
    ...pv.added.map(r => ({ field: 'New tag', before: '—', after: `${r.tag_id} · ${r.type} · ${r.site}` })), ...pv.changed.map(c => ({ field: `Changed · ${c.row.tag_id}`, before: c.fields.join(', '), after: c.fields.map(f => (c.row as any)[f]).join(', ') }))]
  const res = makerChecker(u, 'tag_sheet', `Tag sheet ${file} · ${pv.changes.length} re-map(s)`, 'tag_sheet', file, 'ulb_jhs', diff,
    { tag_map: pv.tag_map, pump_map: pv.pump_map, version: `${file} (uploaded ${new Date(now()).toISOString().slice(0, 10)})`, rows: pv.rows, request: '' })
  return { res, pv }
}
export const masterHandlers = [
  http.get('*/admin/wms/master', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    return HttpResponse.json({ state: masterState(), tags: tags(), pumps: pumps(), can_upload: EDIT.includes(u.role) })
  }),
  http.post('*/admin/wms/master/tag-sheet', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!EDIT.includes(u.role)) return sendError('FORBIDDEN', 'Your role cannot upload a tag sheet.')
    const b = await request.json().catch(() => ({})) as { csv?: string; rows?: SheetRow[]; file?: string }
    const rows = b.rows || parseCsv(b.csv || ''); if (!rows.length) return sendError('VALIDATION', 'The sheet has no rows.')
    const { res, err } = submit(u, rows, b.file || 'tag_sheet.csv'); if (err) return err
    const j = await res!.clone().json(); const a = getDB().approvals.find(x => x.id === j.approval_request.id); if (a) { a.payload.request = a.id; persist() }
    return res!
  }),
  // Demo control: run the whole flow with the bundled sample (maker = the signed-in user, checker = the demo second person).
  http.post('*/__mock/sample-tag-list', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (masterState().version.startsWith('Sample tag list v2')) return sendError('CONFLICT', 'Sample tag list v2 is already applied. Reset demo data to undo it.')
    const { res, err } = submit(u, parseCsv(SAMPLE_V2), 'Sample tag list v2'); if (err) return err
    return res!.clone().json().then((j: any) => {
      const a = getDB().approvals.find(x => x.id === j.approval_request.id)!
      a.payload.request = a.id; a.payload.version = 'Sample tag list v2 (demo)'
      a.status = 'approved'; a.decided_at = new Date(now()).toISOString(); a.checker_id = 'usr_demo_checker'; a.comment = 'Approved by the demo second person (Demo controls)'
      ON_APPROVE.tag_sheet(a); persist()
      return HttpResponse.json({ approval_request: a.id, state: masterState() })
    })
  }),
]
