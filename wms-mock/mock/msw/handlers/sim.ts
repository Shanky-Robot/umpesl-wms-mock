// v1.4 §5.2 · Simulation API. The run itself is solved in the browser's simulation worker (EPANET 2.2); the API records
// the run, its status and its stored results. permission simulation:run = Design Engineer and Super Admin (EPS_ROLES,
// D-60); every other role gets 403 (Control Room: check C15). Every mutation is audited (wrapForAudit).
import { http, HttpResponse } from 'msw'
import { now, audit, persist, getDB } from '../../db'
import { hyd, saveHyd, type SimRun } from '../../hyd'
import { putResult, getResult } from '../../simResults'
import { sendError, currentUser } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { permissionsFor } from '../../access'
export const SIM_RUN_ROLES = ['SA', 'DE']
const MODEL_CODE: Record<string, string> = { ulb_jhs: 'JHS', ulb_brl: 'BRL', ulb_lkp: 'LKP', ulb_fkb: 'FKB', ulb_etw: 'ETW' }
export const simHandlers = [
  http.get('*/admin/wms/simulations', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const ulb = new URL(request.url).searchParams.get('ulb_id'); return HttpResponse.json({ simulations: hyd().runs.filter(r => !ulb || r.ulb_id === ulb) })
  }),
  http.post('*/admin/wms/simulations', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!SIM_RUN_ROLES.includes(u.role)) return sendError('FORBIDDEN', 'You do not have permission simulation:run. Design Engineer or Super Admin runs simulations.')
    const b = await request.json().catch(() => ({})) as { ulb_id?: string; model_key?: string; version?: string; setup?: any; scenario?: string; start_ist?: string; boundary?: string }
    const s = b.setup || {}; const hours = Number(s.hours)
    if (!b.ulb_id || !b.model_key) return sendError('VALIDATION', 'ULB and model version are required.', { field: 'model_key' })
    if (!(hours === 0 || (hours >= 6 && hours <= 48))) return sendError('VALIDATION', 'Duration must be 6 to 48 hours (or 0 for a steady-state run).', { field: 'hours' })
    if (s.multiplier != null && !(s.multiplier > 0 && s.multiplier <= 5)) return sendError('VALIDATION', 'Demand multiplier must be above 0 and at most 5.', { field: 'multiplier' })
    const code = MODEL_CODE[b.ulb_id] || 'ULB'; const n = hyd().runs.filter(r => r.ulb_id === b.ulb_id).length
    const id = `R-${code}-${String(413 + n).padStart(4, '0')}`
    const r: SimRun = { id, ulb_id: b.ulb_id, model: `${code} ${b.version || ''}`.trim(), model_key: b.model_key, horizon_h: hours, step_min: Number(s.reportStepMin) || 60, boundary: b.boundary || 'Model tank levels', status: 'queued', progress: 0, by: `${u.name} (${u.role})`, at: new Date(now()).toISOString(), scenario: b.scenario || 'Base demand', setup: s, start_ist: b.start_ist }
    saveHyd(h => h.runs.unshift(r)); audit(u, 'simulation.run', id, `${r.model} · ${hours} h · step ${r.step_min} min · demand × ${s.multiplier ?? 1} · ${r.boundary}`, { status: 202 }); persist()
    return HttpResponse.json({ simulation: r }, { status: 202 })
  }),
  http.patch('*/admin/wms/simulations/:id', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!SIM_RUN_ROLES.includes(u.role)) return sendError('FORBIDDEN', 'You do not have permission simulation:run.')
    const r = hyd().runs.find(x => x.id === params.id); if (!r) return sendError('NOT_FOUND', 'Simulation not found.')
    const b = await request.json().catch(() => ({})) as Partial<SimRun>
    if (b.status && !['running', 'done', 'failed'].includes(b.status)) return sendError('VALIDATION', 'Status must be running, done or failed.', { field: 'status' })
    saveHyd(h => { const x = h.runs.find(y => y.id === r.id)!; Object.assign(x, { status: b.status ?? x.status, progress: b.status === 'done' ? 100 : b.progress ?? x.progress, error: b.error, summary: b.summary ?? x.summary, warnings: b.warnings ?? x.warnings, ms: b.ms ?? x.ms, engine: b.engine ?? x.engine }) })
    return HttpResponse.json({ simulation: hyd().runs.find(x => x.id === r.id) })
  }),
  http.put('*/admin/wms/simulations/:id/results', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (!SIM_RUN_ROLES.includes(u.role)) return sendError('FORBIDDEN', 'You do not have permission simulation:run.')
    const r = hyd().runs.find(x => x.id === params.id); if (!r) return sendError('NOT_FOUND', 'Simulation not found.')
    await putResult(r.id, await request.json()); return HttpResponse.json({ ok: true })
  }),
  http.get('*/admin/wms/simulations/:id', ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const r = hyd().runs.find(x => x.id === params.id); return r ? HttpResponse.json({ simulation: r }) : sendError('NOT_FOUND', 'Simulation not found.')
  }),
  http.get('*/admin/wms/simulations/:id/results', async ({ request, params }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const r = hyd().runs.find(x => x.id === params.id); if (!r) return sendError('NOT_FOUND', 'Simulation not found.')
    if (r.status !== 'done') return sendError('CONFLICT', `Run is ${r.status}; results exist only for a finished run.`)
    const res = await getResult(r.id); return res ? HttpResponse.json(res) : sendError('NOT_FOUND', 'Results are not stored in this browser yet; open the run to solve it again from its stored set-up.')
  }),
]

// v1.4 §6.3 · Model upload: the browser checks the file locally (parse, counts, connectivity, trial run); the server records the
// version as awaiting approval and raises a maker-checker request (202). On approval it becomes the approved version of the
// ULB and the previous one is archived. hydmodels:E (DE, PA, SA; UA view-only) may upload.
const MV_CODE = MODEL_CODE
export const modelVersionHandlers = [
  http.post('*/admin/wms/model-versions', async ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (permissionsFor(u.role).menus.hydmodels !== 'E') return sendError('FORBIDDEN', 'You do not have permission to upload hydraulic models (hydmodels).')
    const b = await request.json().catch(() => ({})) as { ulb_id?: string; file?: string; note?: string; check?: any; crs?: string; text_ref?: string }
    if (!b.ulb_id || !b.file || !/\.inp$/i.test(b.file)) return sendError('VALIDATION', 'An .inp file and a ULB are required.', { field: 'file' })
    if (b.check?.errors > 0) return sendError('VALIDATION', `The file has ${b.check.errors} errors; fix them before submitting.`, { field: 'file' })
    const vs = hyd().versions.filter(v => v.ulb_id === b.ulb_id); const n = vs.length + 1; const id = `MV-${MV_CODE[b.ulb_id] || 'ULB'}-${n}`
    const version = `v${Math.max(0, ...vs.map(v => +v.version.slice(1) || 0)) + 1}`
    saveHyd(h => h.versions.push({ id, key: b.text_ref, ulb_id: b.ulb_id!, version, file: b.file!, uploaded_by: `${u.name} (${u.role})`, uploaded_at: new Date(now()).toISOString(), status: 'awaiting_approval', locked: false, note: `${b.note || 'Uploaded'} · CRS ${b.crs || 'EPSG:32644'} · ${b.check?.summary || ''}` }))
    return makerChecker(u, 'hyd_model', `Hydraulic model ${MV_CODE[b.ulb_id]} ${version} (${b.file})`, 'model_version', id, b.ulb_id, [{ field: 'Approved model version', before: vs.find(v => v.status === 'approved')?.file || '—', after: `${version} · ${b.file}` }])
  }),
]
ON_APPROVE.hyd_model = a => saveHyd(h => { const v = h.versions.find(x => x.id === a.entity_id); if (!v) return; for (const o of h.versions) if (o.ulb_id === v.ulb_id && o.status === 'approved') o.status = 'archived'; v.status = 'approved'; v.approved_at = new Date(now()).toISOString(); v.approved_by = getDB().users.find(x => x.id === a.checker_id)?.name || 'Checker' })
ON_REJECT.hyd_model = a => saveHyd(h => { const v = h.versions.find(x => x.id === a.entity_id); if (v) { v.status = 'failed_validation'; v.note += ' · rejected by the checker' } })
