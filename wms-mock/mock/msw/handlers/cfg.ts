// Configuration screens WEB-CA-01..08 (SRS CA-01..16). Mock paths under /admin/config/* (OP-48).
import { http, HttpResponse } from 'msw'
import { expFeaturesOn, ulbDataLive } from '../../projects'
import { userProject } from '../util'
import { getDB, persist, audit, now } from '../../db'
import { sendError, currentUser } from '../util'
import { makerChecker, ON_APPROVE, ON_REJECT } from './governance'
import { ulbFor } from './ops'
import type { StaffUser } from '../../seed/users'
import { cfg, addVersion, thVal } from '../../seed/cfg'
import { ops } from '../../seed/ops'
import { permissionsFor } from '../../access'

const unauth = () => sendError('UNAUTHENTICATED', 'Sign in to continue.')
const body = async (r: Request) => (await r.json().catch(() => ({}))) as any
const ULB_NAME: Record<string, string> = { ulb_jhs: 'Jhansi', ulb_brl: 'Bareilly', ulb_lkp: 'Lakhimpur', ulb_fkb: 'Farrukhabad', ulb_etw: 'Etawah' }
const code = (ulb: string) => ulb.slice(4).toUpperCase()
/** D-120: a user with settings access may also change thresholds (own ULB). */
const granted = (request: Request) => { const u = currentUser(request) as any; return u?.settings_grant ? [u.role] : [] }
function guard(request: Request, roles: string[]) { const u = currentUser(request); if (!u) return { err: unauth() }; if (!roles.includes(u.role)) return { err: sendError('FORBIDDEN', 'Your role cannot open this setting.') }; return { u } }
const fmtV = (v: any, unit: string) => v === null || v === undefined || v === '' ? '—' : `${v}${unit && !['—', 'method'].includes(unit) ? ' ' + unit : ''}`

ON_APPROVE.config_thresholds = a => {
  const s = cfg(); const { scope, values } = a.payload as { scope: string; values: Record<string, any> }
  for (const [k, v] of Object.entries(values)) { const t = s.thresholds.find(x => x.key === k); if (!t) continue; if (scope === 'project') t.project = v; else t.ulb[scope] = v === '' ? null : v }
  // feed the modules
  for (const ulb of Object.keys(ULB_NAME)) { const v = thVal('nrw_target', ulb); if (typeof v === 'number') ops().target[ulb] = v }
  s.th_pending = undefined; addVersion(a.maker_name, `Thresholds ${scope === 'project' ? 'project defaults' : ULB_NAME[scope]}: ${a.diff.map(d => d.field).join(', ')}`, a.diff.map(d => ({ path: `thresholds.${d.field}.${scope === 'project' ? 'project' : code(scope)}`, before: d.before, after: d.after })), 'approved ' + a.id); persist()
}
ON_REJECT.config_thresholds = () => { cfg().th_pending = undefined; persist() }
ON_APPROVE.config_rule = a => { const r = cfg().rules.find(x => x.id === a.entity_id); if (r) { r.state = 'active'; r.version = a.payload.bump ? r.version + 1 : r.version; addVersion(a.maker_name, `Rule ${r.id} ${r.name} active (v${r.version})`, [{ path: `rules.${r.id}.state`, before: 'draft', after: 'active' }], 'approved ' + a.id) } persist() }
ON_REJECT.config_rule = a => { const r = cfg().rules.find(x => x.id === a.entity_id); if (r) { r.state = 'draft'; persist() } }


// Settings hub card → route (same routes as the Settings menu)
const NAV_ROUTE_OF: Record<string, string> = Object.fromEntries('cfg:/settings uitext:/settings/ui-text lookups:/settings/lookups rules:/settings/rules thresholds:/settings/thresholds cfgexp:/settings/config-export projects:/settings/projects hier:/settings/hierarchy pacc:/settings/project-access ulbs:/settings/local-bodies logos:/settings/project-logos users:/settings/users roles:/settings/roles toggles:/settings/feature-toggles review:/settings/access-review apprules:/settings/approval-rules session:/settings/session-policy support:/settings/support-access ntpl:/settings/notification-templates esc:/settings/escalation nlog:/settings/notification-log log:/settings/monitoring/ingestion-log syshealth:/settings/system-health openapi:/settings/open-api retention:/settings/data-retention recycle:/settings/recycle-bin cfields:/settings/consumer-fields vendors:/settings/meter-vendors sources:/settings/scada/data-sources ingestion:/settings/scada/ingestion apidocs:/settings/scada/api-docs types:/settings/scada/instrument-types sites:/settings/scada/sites tags:/settings/scada/tags diagrams:/settings/scada/diagrams notices:/settings/bill-notices uploads:/settings/gis-uploads layers:/settings/gis-layers simdefaults:/settings/hydraulic-model wotypes:/settings/work-order-types twinset:/settings/digital-twin slas:/settings/complaint-slas datasheets:/settings/equipment-datasheets calcref:/settings/calculation-reference'.split(' ').map(x => x.split(':') as [string, string]))
// v1.6 §6 Settings hub catalogue: [group, menu key, title, description, requirement IDs, who changes it, audit/approval match].
const HUB: [string, string, string, string, string, string, string][] = [
  ['Organisation', 'projects', 'Projects and onboarding', 'Project wizard: details, level names, hierarchy, logos, data sources, go live per ULB', 'M1-17 M1-18 M1-19 W-48 W-49 W-50', 'SA', 'project|tenant|onboard'],
  ['Organisation', 'hier', 'Hierarchy and levels', 'Circle › ULB › DMA › Sub-DMA tree, level names in English and Hindi', 'M1-01 CA-04 W-09', 'SA, PA', 'hierarch|level|org'],
  ['Organisation', 'ulbs', 'Local bodies', 'Data-live flag and go-live checklist per ULB', 'M1-19', 'SA, PA', 'local-bod|ulb'],
  ['Organisation', 'logos', 'Logo per level', 'Platform, project, circle and ULB logos; use parent logo', 'CA-15', 'SA, PA', 'logo'],
  ['Organisation', 'uitext', 'UI text and labels', 'Screen text in English and Hindi, changes live without a release', 'CA-01 W-07', 'SA', 'ui-text|strings'],
  ['Access & security', 'users', 'Users', 'Invite, change role or scope, temporary cross-ULB access, lock, deactivate', 'M1-05 M1-06 M1-09 M1-13 W-03', 'SA, UA (own ULB)', 'team|user|invit'],
  ['Access & security', 'roles', 'Role-permission matrix', 'Role × feature × action and field read / masked / hidden; always needs a second approver', 'CA-06 M1-04 W-02', 'SA (PA in own project)', 'role'],
  ['Access & security', 'apprules', 'Maker-checker rules', 'Which changes need a second approver; approval inbox', 'CA-11 M1-12 AR-09 W-04', 'SA, UA, MG', 'approval-rule|apprule'],
  ['Access & security', 'pacc', 'Super Admin write access', 'Ownership mode and time-bound grants (2 h, 24 h, end time, until revoked)', 'M1-16 AR-12 W-51', 'PA', 'project-access|grant|ownership'],
  ['Access & security', 'session', 'Login and session policy', 'Login method, password rules, lockout 5 / 15 min, session timeout, IP allow-list, MFA roles', 'CA-05 M1-02 TP-03 W-05', 'SA', 'session|login-policy'],
  ['Access & security', 'toggles', 'Feature flags', 'Optional features per scope, enabled only when the readiness check passes', 'CA-07 M5-10 W-06', 'SA, PA', 'toggle|flag'],
  ['Access & security', 'review', 'Access review', 'Reminders monthly, quarterly, half-yearly or yearly', 'M1-13 AR-08', 'SA, UA', 'access-review'],
  ['Access & security', 'support', 'Support access', 'Time-bound support grants (P11)', 'M1-21', 'SA', 'support'],
  ['Data sources', 'sources', 'PLC / SCADA sources and credentials', 'Register PLC/RTU, credential shown once, rotate, test push, health', 'CA-09 M2-01 M2-16 M2-21 SEC-05 W-11 W-42', 'SA, PA', 'source|plc|credential|login'],
  ['Data sources', 'tags', 'Tag master and mapping', 'Upload I/O list, map columns, ranges and scaling; AO/DO not written in Phase 1', 'M2-02 M2-17 CA-16 W-12 W-52', 'DE, SA', 'tag'],
  ['Data sources', 'types', 'Instrument and equipment types', 'Add a type with icon, unit, range and signal; retire when in use', 'CA-16', 'SA', 'instrument-type|type'],
  ['Data sources', 'sites', 'Site templates and site wizard', 'Templates for tubewell, OHT, CWR, CPP, AZP, BPS, WTP; readiness before go live', 'CA-12 M2-11', 'DE, SA', 'site'],
  ['Data sources', 'vendors', 'Meter vendor adapters', 'Ripple, Xylem, Baylan: field mapping, scaling, keys, test with a sample payload', 'CA-10 M3-01 M3-08 M3-09 TP-53 W-16', 'SA', 'vendor|adapter'],
  ['Data sources', 'ingestion', 'Ingestion', 'Rate limits, push intervals and the raw payload log', 'M2-12 M2-14', 'SA, PA', 'ingest'],
  ['Network & model', 'layers', 'GIS layer style', 'Legend colours, diameter styling, pressure filter, basemap', 'M4-05 M4-06 M4-33 W-19', 'DE', 'layer|gis'],
  ['Network & model', 'uploads', 'GIS and model uploads', 'GIS packages and .inp model versions per ULB', 'M4-02 M4-03 CA-17', 'DE', 'upload|inp|model-version'],
  ['Network & model', 'simdefaults', 'Hydraulic model configuration', 'Run settings (6–48 h, time step, patterns), calibration, element–asset–tag links', 'CA-17 M4-24 M4-31', 'DE', 'hydraulic|sim|calib'],
  ['Network & model', 'datasheets', 'Equipment datasheets', 'Rated values and pump curves per item, source file and page', 'EN-09 M5-10 CA-16', 'DE, SA', 'datasheet|pump_curve'],
  ['Network & model', 'twinset', 'Digital Twin settings', 'Twin run and drift settings', 'M4-13', 'DE', 'twin'],
  ['Operations rules', 'thresholds', 'Thresholds, units and rates', 'Every PRD 15.2 default by group, with ULB overrides', 'CA-14 CA-08 W-10', 'SA, PA, UA (own ULB)', 'threshold'],
  ['Operations rules', 'calcref', 'Calculation reference', 'F-01 to F-50 with inputs, settings used, worked examples and screens', 'CA-14 W-10', 'All roles (view)', 'formula'],
  ['Operations rules', 'rules', 'Alarm and recommendation rules', 'Condition builder, deadband and delays, priority, test-run, versions; R1–R8', 'CA-08 M6-01 M6-05 M4-27 W-27 W-36', 'DE, UA', 'rule'],
  ['Operations rules', 'wotypes', 'Work-order types', 'Types, evidence rules (GPS and photo), SLAs', 'M7-05 M7-06', 'SA, UA', 'work-order-type|wotype'],
  ['Operations rules', 'slas', 'Complaint SLAs', 'Hours per category', 'M7-08', 'SA, UA', 'sla'],
  ['Billing', 'cfields', 'Consumer fields', 'Custom consumer fields: type, required, visible to roles', 'TP-35', 'SA, UA', 'consumer-field|cfield'],
  ['Billing', 'notices', 'Bill notices', 'Bill notification wording and schedule', 'M3-19', 'SA, UA', 'notice'],
  ['Communication', 'ntpl', 'Notification templates', 'Per event × channel; placeholders, preview, send test, versions', 'CA-02 M6-09 W-07 W-29', 'SA, UA (own ULB)', 'template'],
  ['Communication', 'esc', 'Escalation and notification matrix', 'Priority × role × channel × delay; P1 unacknowledged after 3 h; quiet hours', 'M6-09 M6-10 W-29', 'SA, UA', 'escalat'],
  ['Communication', 'nlog', 'Sent messages (demo)', 'Email and SMS previews from the templates', 'M6-09', 'SA', 'notification-log|sent'],
  ['Data & audit', 'lookups', 'Lookup lists', 'Complaint types, work-order types, asset classes, pipe materials, units', 'CA-03 W-08', 'SA, UA', 'lookup'],
  ['Data & audit', 'cfgexp', 'Configuration export and import', 'Whole configuration without secrets; import with diff; credentials re-issued', 'CA-11', 'SA', 'config/export|config/import|cfgexp'],
  ['Data & audit', 'retention', 'Data retention', 'How long each data class is kept', 'AV-08 SEC-12', 'SA', 'retention'],
  ['Data & audit', 'recycle', 'Recycle bin', 'Soft-deleted items; only the Super Admin restores', 'M1-09 AR-07', 'SA', 'recycle|restore'],
  ['Data & audit', 'log', 'Ingestion log', 'Raw payloads with accepted or rejected and the reason', 'M2-12', 'SA, PA', 'ingestion-log'],
  ['Data & audit', 'syshealth', 'System health', 'Ingestion lag, failed jobs, connector health, certificate expiry', 'AV-05 AV-06', 'SA', 'health'],
  ['Data & audit', 'openapi', 'Open API', 'Versioned endpoints and change history', 'TP-07 TP-45 TP-48 M2-14', 'SA', 'open-api|apidoc'],
]

export const cfgHandlers = [
  // ---------------------------------------------------------------- CA-01 home: settings by area with who can change
  http.get('*/admin/config/home', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'UA', 'DE', 'MG']); if (err) return err
    const rows = [
      ['UI text and labels', 'Screen text in English and Hindi', 'SA · PA own', '/settings/ui-text', ['SA', 'PA']], ['Notification templates', 'SMS (DLT), email, push', 'SA, PA', '/settings/notification-templates', ['SA', 'PA', 'UA']],
      ['Lookup lists', 'Categories, reasons, materials', 'SA', '/settings/lookups', ['SA', 'UA']], ['Feature flags', 'SMS, consumer OTP, data readiness', 'SA · S-14', '/settings/feature-toggles/web-ca-05', ['SA', 'PA']],
      ['Rules', 'Validation, recommendation, calculation', 'SA, DE, UA', '/settings/rules', ['SA', 'DE', 'UA', 'PA']], ['Thresholds, units, rates', 'PRD 15.2 defaults per Project / ULB', 'SA · UA own', '/settings/thresholds', ['SA', 'PA', 'UA']],
      ['Configuration export', 'Versioned export and change history', 'SA, PA', '/settings/config-export', ['SA', 'PA']], ['Data sources', 'PLC/SCADA logins, meter keys', 'SA, PA', '/settings/scada/data-sources', ['SA', 'PA', 'DE', 'UA']],
      ['Meter vendors', 'Ripple, Xylem, Baylan adapters', 'SA', '/settings/meter-vendors', ['SA', 'DE']], ['GIS layers', 'Styles and dependencies', 'SA, DE', '/settings/gis-layers', ['SA', 'DE']],
      ['Escalation', 'Who is told, when', 'SA · UA own', '/settings/escalation', ['SA', 'PA', 'UA', 'MG']], ['Complaint SLAs', 'Hours per category', 'SA, UA', '/settings/complaint-slas', ['SA', 'PA', 'UA']],
    ].map(([title, desc, who, to, roles]) => ({ title, desc, who, to, open: (roles as string[]).includes(u!.role) }))
    return HttpResponse.json({ role: u!.role, data: rows })
  }),
  // ---------------------------------------------------------------- BA prompt v1.6 §6: Settings hub (WEB-CA-01)
  // One card per settings screen in the 8 v1.6 groups, with who changes it, its requirement IDs, the last change
  // (audit trail) and the number of changes waiting for approval. Open only where the role's menu level allows it.
  http.get('*/admin/config/hub', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    const menus = permissionsFor(u.role).menus; const db = getDB()
    const rows = HUB.map(([group, key, title, desc, reqs, who, match]) => {
      const re = new RegExp(match, 'i')
      const last = db.audit.find(a => re.test(a.path || '') || re.test(a.entity || '') || re.test(a.action || ''))
      const pending = db.approvals.filter(a => a.status === 'pending' && (re.test(a.kind) || re.test(a.entity))).length
      return { group, key, title, desc, reqs, who, route: NAV_ROUTE_OF[key] || '/settings', open: (menus[key] ?? '-') !== '-', level: menus[key] ?? '-', last: last ? { at: last.at, actor: last.actor } : null, pending }
    })
    return HttpResponse.json({ role: u.role, data: rows })
  }),
  // ---------------------------------------------------------------- CA-07 thresholds (maker-checker)
  http.get('*/admin/config/thresholds', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'UA', 'MG', 'DE', ...granted(request)]); if (err) return err
    const ulb = ulbFor(u!, new URL(request.url).searchParams); const s = cfg()
    return HttpResponse.json({ ulb_id: ulb, ulb_name: ULB_NAME[ulb], rows: s.thresholds.map(t => ({ ...t, ulb_value: t.ulb[ulb] ?? null, effective: thVal(t.key, ulb) })), pending: s.th_pending || null,
      can_project: ['SA', 'PA'].includes(u!.role), can_ulb: ['SA', 'PA', 'UA'].includes(u!.role) || !!(u as any).settings_grant })
  }),
  http.put('*/admin/config/thresholds', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'UA', ...granted(request)]); if (err) return err
    const b = await body(request); const s = cfg(); const ulb = ulbFor(u!, new URL(request.url).searchParams)
    if (s.th_pending) return sendError('CONFLICT', `A threshold change is already waiting for approval (${s.th_pending}).`)
    const scope = b.scope === 'project' ? 'project' : ulb
    if (scope === 'project' && !['SA', 'PA'].includes(u!.role)) return sendError('FORBIDDEN', 'Project defaults are changed by the Super Admin or Project Admin. ULB admins set their own ULB overrides.')
    const values = b.values || {}; const diff: { field: string; before: string; after: string }[] = []
    for (const [k, v] of Object.entries(values) as [string, any][]) {
      const t = s.thresholds.find(x => x.key === k); if (!t) return sendError('VALIDATION', `Unknown setting ${k}.`)
      // v1.6 §6: each setting says who changes it; a ULB override only where PRD 15.2 allows one.
      if (scope !== 'project' && t.ulb_ok === false) return sendError('VALIDATION', `${t.label} is set for the whole project; it has no ULB override.`, { field: k })
      const whoRoles = (t.who || 'SA, PA, UA').replace(/\(own ULB\)/g, '').split(/[,\s]+/).filter(Boolean)
      if (!whoRoles.includes(u!.role)) return sendError('FORBIDDEN', `${t.label} is changed by ${t.who}.`, { field: k })
      if (t.kind === 'num' && v !== '' && v !== null) { const n = Number(v); if (!isFinite(n) || n < 0) return sendError('VALIDATION', `${t.label}: enter a number 0 or more.`, { field: k })
        if (k === 'nrw_target' && (n <= 0 || n >= 100)) return sendError('VALIDATION', 'NRW target is between 0 and 100 %.', { field: k })
        if (k === 'power_factor' && (n <= 0 || n > 1)) return sendError('VALIDATION', 'Power factor is between 0 and 1.', { field: k })
        if (k === 'stale_intervals' && !Number.isInteger(n)) return sendError('VALIDATION', 'Stale data is a whole number of intervals.', { field: k }) }
      if (scope === 'project' && (v === '' || v === null) && k !== 'loss_cost_rate') return sendError('VALIDATION', `${t.label}: the project default cannot be empty.`, { field: k })
      const before = scope === 'project' ? t.project : (t.ulb[scope] ?? null); const after = t.kind === 'num' && v !== '' && v !== null ? Number(v) : v
      if (String(before ?? '') !== String(after ?? '')) diff.push({ field: k, before: fmtV(before, t.unit), after: fmtV(after === '' ? null : after, t.unit) })
      values[k] = after
    }
    if (!diff.length) return sendError('VALIDATION', 'Nothing changed.')
    const res = makerChecker(u!, 'config_thresholds', `Thresholds · ${scope === 'project' ? 'project defaults' : ULB_NAME[scope]}`, 'config', 'thresholds', scope === 'project' ? 'prj_ump' : scope, diff, { scope, values })
    s.th_pending = getDB().approvals[0].id; persist(); return res
  }),
  // ---------------------------------------------------------------- CA-02 UI text
  http.get('*/admin/config/ui-text', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const s = cfg(); const filled = s.strings.filter(x => x.hi).length
    return HttpResponse.json({ data: s.strings, total_claimed: 1284, hindi_pct: Math.round(filled / s.strings.length * 100), can_edit: ['SA', 'PA'].includes(u!.role) })
  }),
  http.put('*/admin/config/ui-text', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const b = await body(request); const s = cfg(); const changed: string[] = []
    for (const e of b.data || []) { const x = s.strings.find(y => y.key === e.key); if (!x) continue
      const vars = (x.en.match(/\{\w+\}/g) || []).sort().join(); if (e.hi && (String(e.hi).match(/\{\w+\}/g) || []).sort().join() !== vars) return sendError('VALIDATION', `${x.key}: Hindi text must keep the same placeholders as English (${vars || 'none'}).`, { field: x.key })
      if ((e.hi || null) !== x.hi || e.en !== x.en) { if (!e.en) return sendError('VALIDATION', `${x.key}: English text is required.`); x.hi = e.hi || null; x.en = e.en; x.updated = new Date(now()).toISOString().slice(0, 10); changed.push(x.key) } }
    if (!changed.length) return sendError('VALIDATION', 'Nothing changed.')
    addVersion(u!.name, `UI text: ${changed.length} string(s)`, changed.map(k => ({ path: `ui_text.${k}`, before: '…', after: '…' }))); audit(u!, 'ui_text_save', 'config', changed.join(', ')); persist()
    return HttpResponse.json({ saved: changed.length })
  }),
  // ---------------------------------------------------------------- CA-03 notification templates
  http.get('*/admin/config/templates', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'UA']); if (err) return err
    return HttpResponse.json({ data: cfg().templates.map(t => ({ ...t, state: t.channel === 'SMS' && !t.dlt ? 'Awaiting DLT' : 'Active' })), can_edit: ['SA', 'PA'].includes(u!.role), sms_enabled: getDB().flags.sms_enabled })
  }),
  http.put('*/admin/config/templates/:event', async ({ request, params }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const t = cfg().templates.find(x => x.event === params.event); if (!t) return sendError('NOT_FOUND', 'Template not found.')
    const b = await body(request)
    if (b.dlt && !/^\d{19}$/.test(String(b.dlt))) return sendError('VALIDATION', 'DLT template ID is 19 digits.', { field: 'dlt' })
    for (const k of ['en', 'hi'] as const) { const txt = String(b[k] ?? t[k]); const bad = (txt.match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1)).filter(v => !t.vars.includes(v)); if (bad.length) return sendError('VALIDATION', `Unknown variable {${bad[0]}}. Allowed: ${t.vars.map(v => '{' + v + '}').join(' ')}.`, { field: k }) }
    if (t.channel === 'SMS' && String(b.en ?? t.en).length > 160) return sendError('VALIDATION', 'SMS text is 160 characters or less.', { field: 'en' })
    const before = `${t.dlt || '—'}`; Object.assign(t, { en: b.en ?? t.en, hi: b.hi ?? t.hi, dlt: b.dlt === undefined ? t.dlt : (b.dlt || null) })
    addVersion(u!.name, `Template ${t.event} (${t.channel})`, [{ path: `templates.${t.event}.dlt`, before, after: t.dlt || '—' }]); audit(u!, 'template_save', 'config', t.event); persist()
    return HttpResponse.json({ template: { ...t, state: t.channel === 'SMS' && !t.dlt ? 'Awaiting DLT' : 'Active' } })
  }),
  // ---------------------------------------------------------------- CA-04 lookups (retired, never deleted)
  http.get('*/admin/config/lookups', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'UA']); if (err) return err
    return HttpResponse.json({ lists: cfg().lookups, can_edit: u!.role === 'SA' })
  }),
  http.post('*/admin/config/lookups/:list', async ({ request, params }) => {
    const { u, err } = guard(request, ['SA']); if (err) return err
    const list = cfg().lookups[String(params.list)]; if (!list) return sendError('NOT_FOUND', 'List not found.')
    const b = await body(request); const c = String(b.code || '').trim().toUpperCase()
    if (!/^[A-Z][A-Z0-9_]{1,23}$/.test(c)) return sendError('VALIDATION', 'Code is 2–24 capital letters, digits or _.', { field: 'code' })
    if (list.some(v => v.code === c)) return sendError('CONFLICT', `Code ${c} already exists${list.find(v => v.code === c)!.state === 'retired' ? ' (retired). Re-activate it instead' : ''}.`)
    if (!b.en || !b.hi) return sendError('VALIDATION', 'English and Hindi labels are required.', { field: 'en' })
    const v = { code: c, en: b.en, hi: b.hi, order: list.length + 1, state: 'active' as const }; list.push(v)
    addVersion(u!.name, `Lookup ${params.list}: added ${c}`, [{ path: `lookups.${params.list}.${c}`, before: '—', after: b.en }]); persist(); return HttpResponse.json({ value: v }, { status: 201 })
  }),
  http.post('*/admin/config/lookups/:list/:code/:action', ({ request, params }) => {
    const { u, err } = guard(request, ['SA']); if (err) return err
    const v = cfg().lookups[String(params.list)]?.find(x => x.code === params.code); if (!v) return sendError('NOT_FOUND', 'Value not found.')
    if (params.action === 'delete') return sendError('CONFLICT', 'Lookup values are retired, never deleted (records still point to them).')
    const to = params.action === 'retire' ? 'retired' : 'active'; v.state = to
    addVersion(u!.name, `Lookup ${params.list}: ${params.code} ${to}`, [{ path: `lookups.${params.list}.${params.code}.state`, before: to === 'retired' ? 'active' : 'retired', after: to }]); persist(); return HttpResponse.json({ value: v })
  }),
  // ---------------------------------------------------------------- CA-05 feature toggles (flags shared with Demo controls)
  http.get('*/admin/config/toggles', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const f = getDB().flags; const t = cfg().toggles
    return HttpResponse.json({ can_edit: u!.role === 'SA', ulbs: Object.entries(ULB_NAME).map(([id, name]) => ({ id, name })), rows: [
      { key: 'sms', label: 'SMS provider', scope: 'project', value: f.sms_enabled, note: f.sms_enabled ? 'SMS sent through the DLT-registered sender' : 'Off: notices go to the app only' },
      { key: 'consumer_otp', label: 'Consumer OTP sign-in', scope: 'project', value: f.sms_enabled, locked: !f.sms_enabled, note: f.sms_enabled ? 'Follows the SMS provider' : 'Locked: SMS provider not configured' },
      { key: 'alarm_export', label: 'Alarm export', scope: 'project', value: t.alarm_export, emergency: true, note: 'Emergency off switches it off everywhere at once' },
      { key: 'exp_features', label: 'EXP features (Phase 1 Expansion, milestone 6)', scope: 'project', value: expFeaturesOn(userProject(u!)), note: 'Project-wide (CA-07): citizen portal, work orders, asset management, leak heatmap, time-slider, executive dashboard, report scheduler, energy, GIS report' },
      { key: 'data_live', label: 'ULB data-live (go-live, M1-19)', scope: 'ulb', values: Object.fromEntries(Object.keys(ULB_NAME).map(id => [id, ulbDataLive(id)])), note: 'Per ULB: alarms, notifications and KPIs run only while on. Not a feature flag; set in Projects › Local bodies too.' },
      { key: 'demand_forecast', label: 'Demand forecast', scope: 'ulb', values: t.demand_forecast, readiness: { ulb_brl: '40 of 90 days', ulb_lkp: '62 of 90 days', ulb_fkb: '12 of 90 days', ulb_etw: '0 of 90 days' }, note: 'Needs 90 days of clean flow data per ULB (data readiness)' },
    ] })
  }),
  http.put('*/admin/config/toggles', async ({ request }) => {
    const { u, err } = guard(request, ['SA']); if (err) return err
    const b = await body(request); const f = getDB().flags; const t = cfg().toggles; let what = ''
    if (b.key === 'sms') { f.sms_enabled = !!b.value; what = `SMS provider ${b.value ? 'on' : 'off'}` }
    else if (b.key === 'alarm_export') { t.alarm_export = !!b.value; what = `Alarm export ${b.value ? 'on' : 'off (emergency)'}` }
    else if (b.key === 'exp_features') { expFeaturesOn(userProject(u!)); (f as any).exp_features[userProject(u!)] = !!b.value; what = `EXP features ${b.value ? 'on' : 'off'} (project-wide)` }
    else if (b.key === 'data_live' && ULB_NAME[b.ulb]) { ulbDataLive(b.ulb); (f as any).data_live[b.ulb] = !!b.value; what = `Data-live ${ULB_NAME[b.ulb]} ${b.value ? 'on' : 'off'}` }
    else if (b.key === 'demand_forecast' && ULB_NAME[b.ulb]) { if (b.value && b.ulb !== 'ulb_jhs') return sendError('CONFLICT', `${ULB_NAME[b.ulb]} does not have 90 days of clean flow data yet.`); t.demand_forecast[b.ulb] = !!b.value; what = `Demand forecast ${ULB_NAME[b.ulb]} ${b.value ? 'on' : 'off'}` }
    else if (b.key === 'consumer_otp') return sendError('CONFLICT', 'Consumer OTP follows the SMS provider switch.')
    else return sendError('VALIDATION', 'Unknown toggle.')
    addVersion(u!.name, what, [{ path: `toggles.${b.key}${b.ulb ? '.' + code(b.ulb) : ''}`, before: String(!b.value), after: String(!!b.value) }]); audit(u!, 'toggle', 'config', what); persist()
    return HttpResponse.json({ ok: true, message: what })
  }),
  // ---------------------------------------------------------------- CA-06 rules
  http.get('*/admin/config/rules', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'DE', 'UA']); if (err) return err
    return HttpResponse.json({ data: cfg().rules, can_edit: ['SA', 'PA', 'DE', 'UA'].includes(u!.role) })
  }),
  http.post('*/admin/config/rules', async ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'DE', 'UA']); if (err) return err
    const b = await body(request); if (!b.name || !b.condition || !b.action) return sendError('VALIDATION', 'Name, condition and action are required.')
    if (!['Validation', 'Recommendation', 'Calculation'].includes(b.group)) return sendError('VALIDATION', 'Choose the rule type.')
    const s = cfg(); const pre = b.group[0] + 'R-'; const n = Math.max(0, ...s.rules.filter(r => r.id.startsWith(pre)).map(r => Number(r.id.slice(3)))) + 1
    const r = { id: pre + String(n).padStart(2, '0'), group: b.group, name: b.name, applies: b.applies || 'Meter readings', version: 1, state: 'draft' as const, condition: b.condition, action: b.action, effective: b.effective || new Date(now() + 86400e3).toISOString().slice(0, 10), flagged7d: 5 + (n * 3) % 17 }
    s.rules.push(r); audit(u!, 'rule_create', 'config', r.id); persist(); return HttpResponse.json({ rule: r }, { status: 201 })
  }),
  http.post('*/admin/config/rules/:id/activate', ({ request, params }) => {
    const { u, err } = guard(request, ['SA', 'PA', 'DE', 'UA']); if (err) return err
    const r = cfg().rules.find(x => x.id === params.id); if (!r) return sendError('NOT_FOUND', 'Rule not found.')
    if (r.state !== 'draft') return sendError('CONFLICT', r.state === 'pending' ? 'Already waiting for approval.' : 'Rule is already active.')
    r.state = 'pending'; persist()
    return makerChecker(u!, 'config_rule', `Rule ${r.id} ${r.name}`, 'config_rule', r.id, 'prj_ump', [{ field: 'state', before: 'Draft', after: `Active from ${r.effective}` }], { bump: false })
  }),
  // ---------------------------------------------------------------- CA-08 export and history
  http.get('*/admin/config/versions', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    return HttpResponse.json({ data: cfg().versions, can_import: u!.role === 'SA' })
  }),
  http.get('*/admin/config/export', ({ request }) => {
    const { u, err } = guard(request, ['SA', 'PA']); if (err) return err
    const s = cfg(); audit(u!, 'config_export', 'config', s.versions[0].id)
    return HttpResponse.json({ version: s.versions.find(v => !v.pending)?.id, exported_at: new Date(now()).toISOString(), thresholds: s.thresholds, templates: s.templates.map(t => ({ ...t })), lookups: s.lookups, rules: s.rules, toggles: s.toggles, complaint_sla: (getDB().records as any).acw?.sla || null, secrets: 'not included' })
  }),
  http.post('*/admin/config/import', async ({ request }) => {
    const { u, err } = guard(request, ['SA']); if (err) return err
    const b = await body(request); if (!b || typeof b !== 'object' || !b.version || !b.thresholds) return sendError('VALIDATION', 'Not a WMS configuration export (version and thresholds missing).')
    const diff = (b.thresholds as any[]).flatMap(t => { const cur = cfg().thresholds.find(x => x.key === t.key); return cur && String(cur.project) !== String(t.project) ? [{ field: t.key, before: fmtV(cur.project, cur.unit), after: fmtV(t.project, cur.unit) }] : [] })
    if (!diff.length) return HttpResponse.json({ message: 'Nothing to import: the file matches the current configuration.', changes: 0 })
    if (cfg().th_pending) return sendError('CONFLICT', 'A threshold change is already waiting for approval.')
    const res = makerChecker(u!, 'config_thresholds', `Config import from ${b.version}`, 'config', 'thresholds', 'prj_ump', diff, { scope: 'project', values: Object.fromEntries((b.thresholds as any[]).filter(t => diff.some(d => d.field === t.key)).map(t => [t.key, t.project])) })
    cfg().th_pending = getDB().approvals[0].id; persist(); return res
  }),
]
