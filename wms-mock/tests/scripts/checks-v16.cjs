// BA prompt v1.6 checks (grows per batch). Needs the dev server (BASE, default http://localhost:5199).
// Writes tests/out/checks-v16.json. Run: node tests/scripts/checks-v16.cjs
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const USERS = { SA: 'sa@demo.umpesl.in', MG: 'mg@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', FE: 'fe.jhansi@demo.umpesl.in', VW: 'vw@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in', DE: 'de@demo.umpesl.in', PA: 'pa@demo.umpesl.in' }
const results = []
const rec = (id, title, steps) => { const pass = steps.every(s => s[1]); results.push({ id, title, pass, steps: steps.map(([w, ok, d]) => ({ what: w, ok: !!ok, detail: d || '' })) }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + title); steps.filter(s => !s[1]).forEach(s => console.log('     ✗ ' + s[0] + ' ' + (s[2] || ''))) }

;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => { if (!/Failed to update a ServiceWorker/.test(e.message)) errs.push(e.message) }) // SW update race on reload (dev server), not app code
  const wait = ms => p.waitForTimeout(ms)
  const go = async (u, ms = 1500) => { await p.goto(BASE + u, { waitUntil: 'domcontentloaded' }); await wait(ms) }
  const signIn = async role => { await go('/login', 400); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^wms-(auth|token|mock-session)/.test(k)) localStorage.removeItem(k) })
    await go('/login', 500); await p.fill('#em', USERS[role]); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await wait(800)
    const c = await p.$('input[aria-label="Six-digit code"]'); if (c) { await c.fill('123456'); await wait(1300) } }
  const api = (url, opts) => p.evaluate(async ([url, opts]) => { const { api } = await import('/src/wms/lib/api.ts'); try { return { ok: true, r: await api(url, opts || {}) } } catch (e) { return { ok: false, status: e.status, code: e.code, requestId: e.requestId, msg: e.message } } }, [url, opts])
  const userId = email => p.evaluate(async email => { const { getDB } = await import('/mock/db.ts'); return getDB().users.find(u => u.email === email)?.id }, email)
  await go('/login', 600); await p.evaluate(() => fetch('/__mock/reset', { method: 'POST' })); await wait(400)

  // ---- V16-01 Requirement chips and phase badge in the page header (§4.2)
  await signIn('SA'); await go('/water-balance', 1800)
  const chips = await p.$$eval('.req-chips .req-chip', a => a.map(x => x.textContent))
  await go('/settings/scada/data-sources', 2000); const m2chips = await p.$$eval('.req-chips .req-chip', a => a.length)
  await go('/water-balance', 1500); await p.click('.req-chips .req-chip').catch(() => {}); await wait(1200); const covUrl = p.url()
  rec('V16-01', 'Page headers carry requirement chips that open the Coverage page', [
    ['React page shows chips', chips.length > 0, chips.join(' ')], ['Module 2 engine page shows chips', m2chips > 0], ['Chip opens /__coverage filtered to the ID', /__coverage\?q=/.test(covUrl), covUrl]])

  // ---- V16-02 Export by grant (AR-04): UI and mock API
  await signIn('MG'); await go('/consumers', 1800); const mgExport = await p.$$eval('.dt-tb button', a => a.some(x => x.textContent.trim() === 'Export'))
  const mgApi = await api('/admin/wms/exports', { body: { source: 'Alarms', format: 'CSV' } })
  await signIn('SA'); const mgId = await userId(USERS.MG); const g = await api(`/admin/wms/team/${mgId}/export`, { body: { on: true } })
  await signIn('MG'); await go('/consumers', 1800); const mgExport2 = await p.$$eval('.dt-tb button', a => a.some(x => x.textContent.trim() === 'Export'))
  const mgApi2 = await api('/admin/wms/exports', { body: { source: 'Alarms', format: 'CSV' } })
  await signIn('UA'); await go('/consumers', 1800); const uaExport = await p.$$eval('.dt-tb button', a => a.some(x => x.textContent.trim() === 'Export'))
  rec('V16-02', 'Export only for SA, PA, UA or with the Super Admin grant (AR-04)', [
    ['Management without grant: no Export button', !mgExport], ['Management without grant: API refuses (403)', !mgApi.ok && mgApi.status === 403, mgApi.msg],
    ['Super Admin grants export', g.ok, g.msg], ['With grant: Export button shown', mgExport2], ['With grant: API accepts', mgApi2.ok, mgApi2.msg], ['ULB Admin: Export shown by default', uaExport]])

  // ---- V16-03 Field Engineer sees a disabled Acknowledge with the reason (AR-06)
  await signIn('FE'); await go('/alarms', 1800)
  const fe = await p.$eval('[data-testid=ack-disabled]', e => ({ title: e.getAttribute('title'), dis: e.querySelector('button').disabled })).catch(() => null)
  const feApi = await p.evaluate(async () => { const { getDB } = await import('/mock/db.ts'); return null })
  rec('V16-03', 'Field Engineer: Acknowledge is disabled and says why (AR-06)', [['Disabled Acknowledge button present', fe && fe.dis], ['Tooltip text', fe && /Field Engineers cannot acknowledge alarms \(AR-06\)/.test(fe.title), fe && fe.title]])

  // ---- V16-04 Injected error shows the standard shape with requestId (§5.5)
  await signIn('SA'); await p.evaluate(() => fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inject_error: true }) }))
  const inj = await api('/admin/wms/alarms'); const after = await api('/admin/wms/alarms')
  rec('V16-04', 'Inject error on next call: 500 INTERNAL_ERROR with requestId, then normal again', [
    ['Next call fails with 500 INTERNAL_ERROR', !inj.ok && inj.status === 500 && inj.code === 'INTERNAL_ERROR', `${inj.status} ${inj.code}`], ['Carries a requestId', !!inj.requestId, inj.requestId], ['Following call works', after.ok]])

  // ---- V16-05 Dates in DD-MM-YYYY on v1.2 content pages (§3)
  await go('/settings/roles/web-m1-13', 1500); const monthDates = await p.evaluate(() => (document.body.innerText.match(/\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 20\d\d\b/g) || []).length)
  rec('V16-05', 'No month-name dates on a v1.2 content page', [['Month-name dates', monthDates === 0, String(monthDates)]])

  // ---- V16-06 Settings hub (§6): 8 groups, search, locked cards for a role without access
  await signIn('SA'); await go('/settings', 1800)
  const hub = await p.evaluate(() => ({ groups: document.querySelectorAll('.hub-grp').length, cards: document.querySelectorAll('.cfg-card').length, chips: document.querySelectorAll('.cfg-card .req-chip').length }))
  await p.fill('input[aria-label="Search settings"]', 'threshold'); await wait(300); const found = await p.$$eval('.cfg-card', a => a.map(x => x.getAttribute('data-testid')))
  await p.click('[data-testid="hub-thresholds"]'); await wait(1500); const hubNav = p.url()
  await signIn('UA'); await go('/settings', 1800); const mgLocked = await p.$$eval('.cfg-card.locked', a => a.length)
  rec('V16-06', 'Settings hub: grouped, searchable cards with requirement chips; locked cards for roles without access', [
    ['8 groups', hub.groups === 8, String(hub.groups)], ['At least 40 cards', hub.cards >= 40, String(hub.cards)], ['Cards carry requirement chips', hub.chips > 0],
    ['Search finds Thresholds', found.includes('hub-thresholds'), found.join(',')], ['Card opens its screen', /\/settings\/thresholds/.test(hubNav), hubNav], ['ULB Admin sees Projects locked', mgLocked > 0, String(mgLocked)]])

  // ---- V16-07 PRD 15.2 defaults (Appendix B) in Thresholds with default column and project-only rows
  await signIn('SA'); await go('/settings/thresholds', 1800)
  const th = await p.evaluate(() => ({ rows: document.querySelectorAll('.th-table tbody tr[data-key]').length, groups: document.querySelectorAll('.th-table .th-grp').length, projOnly: [...document.querySelectorAll('.th-table td')].filter(t => t.textContent === 'Project only').length }))
  await signIn('UA'); const uaBad = await api('/admin/config/thresholds?ulb=ulb_jhs', { method: 'PUT', body: { scope: 'ulb_jhs', values: { peak_factor: 4 } } })
  rec('V16-07', 'Thresholds list every PRD 15.2 default by group; project-only values refuse a ULB override', [
    ['At least 36 settings', th.rows >= 36, String(th.rows)], ['Grouped', th.groups >= 10, String(th.groups)], ['Project-only rows marked', th.projOnly > 0, String(th.projOnly)],
    ['ULB override of a project-only value refused', !uaBad.ok && [400, 403].includes(uaBad.status), `${uaBad.status} ${uaBad.code} ${uaBad.msg || ''}`]])

  // ---- V16-08 Batch 5 access-management screens on the mock API (maker-checker, narrowing only, gates)
  await signIn('SA')
  const role = await api('/admin/v16/roles', { method: 'POST', body: { name: 'Check role ' + Date.now(), template: 'CR', effective: '05-01-2027', reason: 'checks-v16 run', features: { alarm_export: 'O' }, submit: true } })
  const vwNrw = await api('/admin/v16/roles', { method: 'POST', body: { name: 'Viewer plus', template: 'VW', effective: '05-01-2027', reason: 'x', features: { nrw: 'V' } } })
  const ta = await api('/admin/v16/temp-access'); const cr = ta.r.users.find(u => u.role === 'CR'); const other = ta.r.ulbs.find(x => !cr.scope.includes(x.id))
  const long = await api('/admin/v16/temp-access', { method: 'POST', body: { user_id: cr.id, ulb: other.id, from: '2026-12-15T00:00:00+05:30', to: '2027-02-15T00:00:00+05:30', reason: 'cover duty', rights: ['View'] } })
  const ok = await api('/admin/v16/temp-access', { method: 'POST', body: { user_id: cr.id, ulb: other.id, from: '2026-12-15T00:00:00+05:30', to: '2026-12-22T00:00:00+05:30', reason: 'cover duty', rights: ['View'] } })
  const cidr = await api('/admin/v16/session-policy', { method: 'PUT', body: { policy: { min_len: 12, expiry_days: 90, lock_after: 5, lock_min: 15, reset_min: 10, idle_min: 30, ip: [{ applies: 'x', ranges: '10.20.0.0' }] } } })
  const exp = await api('/admin/v16/expansion'); const openU = exp.r.data.find(x => x.gates.some(g => !g[1])); const doneU = exp.r.data.find(x => x.gates.every(g => g[1])); const gate = await api(`/admin/v16/expansion/${openU.id}/live`, { method: 'POST', body: { live: true } })
  const liveOk = await api(`/admin/v16/expansion/${doneU.id}/live`, { method: 'POST', body: { live: true } })
  await signIn('VW'); const vwRole = await api('/admin/v16/roles', { method: 'POST', body: { name: 'x', template: 'CR', effective: '05-01-2027' } })
  rec('V16-08', 'Access screens: custom role via approval, no NRW for Viewer roles, 30-day temporary access, CIDR check, go-live gates', [
    ['Custom role submit returns 202', role.ok && role.r.__status === 202, JSON.stringify(role).slice(0, 120)], ['Viewer-based role with NRW refused', !vwNrw.ok && vwNrw.code === 'VALIDATION'],
    ['Temporary access over 30 days refused', !long.ok && long.status === 400], ['Temporary access granted', ok.ok, ok.msg || ''], ['Bad CIDR refused', !cidr.ok && cidr.code === 'VALIDATION'],
    ['Data live refused with open gates', !gate.ok && gate.code === 'CONFLICT', JSON.stringify(gate).slice(0, 160) ], ['Data live allowed when every gate is done', liveOk.ok, liveOk.msg || ''], ['Viewer cannot create roles', !vwRole.ok && vwRole.status === 403]])

  // ---- V16-09 Batch 5 meter and billing screens
  await signIn('UA')
  const dec = await api('/admin/v16/vendors/ripple/decode', { method: 'POST', body: { payload: JSON.stringify({ DevEUI: '70B3D5E75E01A3F2', Date_Time: '2026-12-08T06:00:00+05:30', TotalForwardFlow: [61198, 61241], Voltage: 3.5, AlarmFlags: 4096 }) } })
  const xyl = await api('/admin/v16/vendors/xylem/decode', { method: 'POST', body: { payload: '{}' } })
  const imp = await api('/admin/v16/meter-import', { method: 'POST', body: { csv: 'serial,dev_eui,vendor,connection\nA,70B3D5E75E09A001,Ripple,\nB,70B3D5E75E01D0,Ripple,\nC,70B3D5E75E09A003,Riple,', file: 't.csv' } })
  const low = await api('/admin/v16/meters/70B3D5E75E01B077/replace', { method: 'POST', body: { action: 'replace', close: '2026-12-08', closing: 1, new_meter: '', reason: 'faulty display' } })
  const rb = await api('/admin/v16/rebill', { method: 'POST', body: { tariff: 'TRF-JHS-COM', pct: 10, from: '2026-11-01' } })
  const gaps = await api('/admin/v16/gaps?dma=dma_jhs_03'); const pull = await api('/admin/v16/gaps/pull', { method: 'POST', body: { dma: 'dma_jhs_03' } }); const gaps2 = await api('/admin/v16/gaps?dma=dma_jhs_03')
  await signIn('VW'); const vwUse = await api('/admin/v16/usage/' + encodeURIComponent('JHS/03/004512'))
  rec('V16-09', 'Meter and billing screens: payload decode, import checks, closing read, re-bill approval, back-fill, Viewer blocked', [
    ['Ripple sample decodes to m³ with Leakage flag', dec.ok && dec.r.reads[0].m3 === 61.198 && dec.r.flags.includes('Leakage'), JSON.stringify(dec.r || dec).slice(0, 120)], ['Unverified adapter refuses decode', !xyl.ok && xyl.code === 'CONFLICT'],
    ['Import finds 1 valid and 2 errors', imp.ok && imp.r.import.valid === 1 && imp.r.import.errors.length === 2], ['Closing read below last read refused', !low.ok && low.code === 'VALIDATION'],
    ['Backdated re-bill goes to approval (202)', rb.ok && rb.r.__status === 202, rb.msg || ''], ['Pull from buffer back-fills days', pull.ok && gaps2.r.back > gaps.r.back, `${gaps.r?.back} → ${gaps2.r?.back}`], ['Viewer cannot open consumer usage', !vwUse.ok && vwUse.status === 403]])

  // ---- V16-10 Batch 5 GIS, emergency and water audit
  await signIn('UA')
  const geo = await api('/admin/v16/gis/bulk', { method: 'POST', body: { ids: ['SV-3'], field: 'geometry', value: 'x', reason: 'test move' } })
  const v0 = (await api('/admin/v16/gis/overrides')).r.version; const bu = await api('/admin/v16/gis/bulk', { method: 'POST', body: { ids: ['SV-3', 'SV-4'], field: 'status', value: 'Closed', reason: 'field survey' } })
  const en = await api('/admin/v16/emergency/note', { method: 'POST', body: { text: 'Valve SV-16 closed on site' } }); const ec0 = await api('/admin/v16/emergency/close', { method: 'POST', body: { note: '' } })
  await signIn('MG'); const rev = await api('/admin/v16/water-audit/sign', { method: 'POST', body: { ulb: 'ulb_jhs', step: 'review' } }); const mgAp = await api('/admin/v16/water-audit/sign', { method: 'POST', body: { ulb: 'ulb_jhs', step: 'approve' } })
  await signIn('UA'); const ap = await api('/admin/v16/water-audit/sign', { method: 'POST', body: { ulb: 'ulb_jhs', step: 'approve' } })
  await signIn('VW'); const vwAud = await api('/admin/v16/water-audit?ulb=ulb_jhs'); const vwEm = await api('/admin/v16/emergency/note', { method: 'POST', body: { text: 'x x x' } })
  rec('V16-10', 'GIS bulk update (attributes only, new version), emergency timeline, water audit review then approval, Viewer blocked', [
    ['Geometry change refused', !geo.ok && geo.code === 'VALIDATION'], ['Bulk update makes a new GIS version', bu.ok && bu.r.version !== v0, `${v0} → ${bu.r?.version}`], ['Emergency note added', en.ok], ['Close without note refused', !ec0.ok && ec0.code === 'VALIDATION'],
    ['Management reviews', rev.ok], ['Management cannot approve', !mgAp.ok], ['ULB Admin approves after review', ap.ok, ap.msg || ''], ['Viewer gets 403 on the audit (NRW)', !vwAud.ok && vwAud.status === 403], ['Viewer cannot act on the emergency', !vwEm.ok && vwEm.status === 403]])

  // ---- V16-11 Batch 6 graphs: v1.6 §8.3 extras and AR-04 on graph export
  await signIn('SA'); await go('/scada/trends?tags=LIT%20901', 2500)
  const saExp = await p.$$eval('.tagchart .tc-h button', a => a.filter(b => /CSV|Excel/.test(b.textContent)).length); const dte = await p.$eval('[data-extra="days-to-empty"]', e => e.textContent).catch(() => '')
  const rlt = await p.evaluate(() => document.body.innerText.includes('LL 10 / L 20 / H 90 / HH 100'))
  await go('/scada/trends?tags=CDS%20107', 2500); const dose = await p.$eval('[data-extra="dose"]', e => e.textContent).catch(() => '')
  await go('/scada/trends?tags=HLT%20303', 2500); const hlt = await p.evaluate(() => document.body.innerText.includes('0–20 m per PRD 15.2'))
  await signIn('CR'); await go('/scada/trends?tags=LIT%20901', 2500); const crExp = await p.$$eval('.tagchart .tc-h button', a => a.filter(b => /CSV|Excel/.test(b.textContent)).length)
  rec('V16-11', 'Graphs: tank bands and days-to-empty, dose per m³, HLT 0–20 m, graph export only with the export right', [
    ['Tank LL/L/H/HH bands', rlt], ['Days-to-empty line', /days|not falling/.test(dte), dte.slice(0, 90)], ['Dose per m³ (Proposed)', /mL\/m³/.test(dose), dose.slice(0, 80)], ['HLT range 0–20 m', hlt],
    ['Super Admin sees CSV/Excel on graphs', saExp > 0, String(saExp)], ['Control Room (no export right) sees none', crExp === 0, String(crExp)]])

  // ---- V16-12 Batch 7: state patterns and the accessibility checker (SHR-13, SHR-15)
  await signIn('SA'); await go('/print/shr-13', 2500)
  await p.click('[data-testid=state-error]'); await p.waitForTimeout(1200)
  const errTxt = await p.evaluate(() => document.body.innerText); const retry = await p.locator('button', { hasText: 'Retry' }).count()
await p.evaluate(() => fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inject_error: false }) }))
  await go('/print/shr-15', 2500); await p.click('[data-testid=a11y-run]'); await p.waitForSelector('[data-testid=a11y-result]', { timeout: 30000 }).catch(() => {})
  const a11y = await p.$eval('[data-testid=a11y-result]', e => e.innerText).catch(() => '')
  rec('V16-12', 'State patterns show a failing call with Retry and request ID; the page checker runs on a console page', [
    ['Error state with Retry', retry > 0], ['Request ID shown', /req|Request/i.test(errTxt)], ['Checker produced a result', a11y.length > 0, a11y.slice(0, 120)]])

  // ---- V16-13 Batch 8: requirement registry, chips, Coverage and Calculation reference (§10)
  const unit = require('child_process').spawnSync(process.execPath, [path.join(ROOT, 'tests/scripts/reqs-unit.cjs')], { encoding: 'utf8' })
  await go('/settings/calculation-reference?f=F-29', 2500)
  const calc = await p.evaluate(() => ({ cards: document.querySelectorAll('[data-formula]').length, open: !!document.querySelector('#F-29 .calc-body'), ex: document.querySelector('#F-29 [data-testid=calc-example]')?.textContent || '', fx: document.querySelector('#F-29 .calc-formula')?.textContent || '', scr: document.querySelectorAll('#F-29 .calc-dl dd a').length }))
  await go('/settings/calculation-reference?tab=defaults', 2000); const defs = await p.locator('[data-testid=defaults-table] tbody tr').count()
  await go('/settings/thresholds', 2500); const chipT = await p.$eval('.req-chip', a => a.title).catch(() => '')
  await go('/__coverage?q=M5-01', 2500); const cov = await p.evaluate(() => ({ w: [...document.querySelectorAll('td[data-label=Wireframe]')].map(t => t.textContent).join(' '), reasons: document.querySelectorAll('[data-testid=cov-reasons] tbody tr').length }))
  await signIn('DE'); await go('/settings/calculation-reference', 2500); const deSees = await p.evaluate(() => /Calculation reference/.test(document.querySelector('h1')?.textContent || ''))
  await signIn('VW'); await go('/settings/calculation-reference', 2500); const vwSees = await p.evaluate(() => !!document.querySelector('[data-formula]'))
  rec('V16-13', 'Requirement registry: unit test, chips from the registry, W column and reasons on Coverage, Calculation reference F-01..F-50 and PRD 15.2 defaults', [
    ['reqs-unit.cjs passes', unit.status === 0, (unit.stdout || '').trim().split('\n').pop()], ['50 formulas listed', calc.cards === 50, String(calc.cards)], ['Deep link opens F-29', calc.open],
    ['F-29 worked example', /1,251\.23/.test(calc.ex), calc.ex.slice(0, 60)], ['F-29 formula shown', /t_empty/.test(calc.fx), calc.fx.slice(0, 60)], ['F-29 lists the screens that use it', calc.scr > 0, String(calc.scr)],
    ['22 PRD 15.2 defaults', defs === 22, String(defs)], ['Chip title read from the registry', /: .+ · /.test(chipT), chipT], ['Coverage shows wireframes (M5-01 → W-24)', /W-24/.test(cov.w), cov.w.slice(0, 60)],
    ['Coverage lists reasons', cov.reasons >= 38, String(cov.reasons)], ['Design Engineer can open it (view)', deSees], ['Viewer cannot (worked examples carry NRW, AR-05)', !vwSees]])

  rec('V16-00', 'No page errors during the checks', [['Page errors', errs.length === 0, errs.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'tests/out/checks-v16.json'), JSON.stringify({ run_at: new Date().toISOString(), results }, null, 1))
  console.log(`checks-v16: ${results.filter(r => r.pass).length}/${results.length} pass`); await b.close()
})()
