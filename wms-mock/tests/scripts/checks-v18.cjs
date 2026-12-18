// v1.8 checks (17-12-2026 shell and governance prompt: W-01, W-02, W-48..W-51). Needs the dev server.
// Writes tests/out/checks-v18.json. Run: node tests/scripts/checks-v18.cjs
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

  // ---- V18-01 Shell (W-01): Project first in the scope bar, Phase 1 badge, data-age badges, alarm bell
  await signIn('SA'); await go('/dashboard', 2500)
  const shell = await p.evaluate(() => ({ prj: document.querySelector('[data-testid=scope-project]')?.textContent || '', first: document.querySelector('.scope > *')?.getAttribute('data-testid') || '',
    ph1: document.querySelector('[data-testid=phase1-badge]')?.getAttribute('aria-label') || '', age: document.querySelector('[data-testid=data-age]')?.textContent || '', bell: document.querySelector('[data-testid=alarm-bell]')?.getAttribute('aria-label') || '' }))
  await p.click('[data-testid=alarm-bell]'); await wait(1500); const bellUrl = p.url()
  rec('V18-01', 'Console shell: Project in the scope bar, Phase 1 badge, SCADA and meter data age, P1/P2/P3 alarm bell', [
    ['Scope bar starts with Project', shell.first === 'scope-project' && /UMPESL AMRUT 2.0/.test(shell.prj), shell.prj], ['Phase 1 monitoring-only badge', /Monitoring only/.test(shell.ph1)],
    ['SCADA and meter badges', /SCADA/.test(shell.age) && /Meters up to/.test(shell.age), shell.age], ['Bell shows P1, P2, P3 counts', /P1, \d+ P2, \d+ P3/.test(shell.bell), shell.bell], ['Bell opens the alarm list', /alarms/.test(bellUrl), bellUrl]])

  // ---- V18-02 Zones-only project relabels and hides levels (M1-01, M1-18)
  await p.click('[data-testid=scope-project]'); await wait(300); await p.click('[data-scope-project=prj_pur]'); await wait(2500)
  const pur = await p.evaluate(() => ({ scope: document.querySelector('[data-testid=scope]')?.textContent || '', bell: !!document.querySelector('[data-testid=alarm-bell]') }))
  rec('V18-02', 'Purnia: Zone label, no Circle, DMA or Sub-DMA selectors', [['Zone selector', /Zone/.test(pur.scope), pur.scope], ['No Circle/DMA/Sub-DMA', !/Circle|DMA/.test(pur.scope)]])

  // ---- V18-03 Super Admin read-only on a client-owned live project, PA grant with countdown and revoke (W-51)
  const roBanner = await p.evaluate(() => document.querySelector('[data-testid=sa-banner]')?.textContent || '')
  await go('/login', 400); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^wms-(auth|token|mock-session)/.test(k)) localStorage.removeItem(k) })
  await go('/login', 500); await p.fill('#em', 'pa.purnia@demo.umpesl.in'); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await wait(800)
  { const c = await p.$('input[aria-label="Six-digit code"]'); if (c) { await c.fill('123456'); await wait(1300) } }
  await go('/settings/project-access', 2000); await p.selectOption('select.inp', '2'); await p.fill('input[placeholder^="For example"]', 'Fix Zone 2 alarm limits (check)'); await p.click('[data-testid=grant-btn]'); await wait(1500)
  const cd1 = await p.textContent('[data-testid=grant-countdown]').catch(() => ''); await wait(2100); const cd2 = await p.textContent('[data-testid=grant-countdown]').catch(() => '')
  await p.getByRole('button', { name: 'Revoke grant now' }).click(); await wait(1200); const after = await p.locator('[data-testid=grant-none]').count()
  rec('V18-03', 'Client-owned project: Super Admin read-only banner; PA grants 2 h with a live countdown and revokes', [
    ['Read-only banner for Super Admin', /Read-only/.test(roBanner), roBanner.slice(0, 80)], ['Countdown shown', /left/.test(cd1 || ''), cd1], ['Countdown ticks', cd1 !== cd2, `${cd1} → ${cd2}`], ['Revoke ends the grant', after === 1]])

  // ---- V18-04 Role-permission matrix: locked cells, reason, second approver, no self-approval (W-02, CA-06)
  await p.evaluate(() => localStorage.setItem('wms-mock-project', 'prj_ump')); await signIn('SA'); await go('/settings/roles', 1800); await p.click('[data-testid=matrix-edit]'); await wait(300)
  const locked = await p.locator('td[aria-label="VW: No access (locked)"]').count()
  await p.locator('select[aria-label="Alarms · CR"]').selectOption('V'); await p.click('[data-testid=matrix-submit] button'); await wait(800)
  const noReason = await p.locator('[data-testid=matrix-submit] [role=alert]').textContent().catch(() => '')
  await p.fill('[data-testid=matrix-submit] input', 'Night shift reads alarms only (check)'); await p.click('[data-testid=matrix-submit] button'); await wait(1200)
  const pending = await p.locator('[data-testid=matrix-pending]').count()
  const reqs = await api('/admin/approval-requests?status=pending'); const req = ((reqs.r && (reqs.r.data || reqs.r)) || []).find(a => a.kind === 'role_perm')
  const self = await api(`/admin/approval-requests/${req?.id}/approve`, { method: 'POST', body: { comment: 'ok' } })
  const lockedApi = await api('/admin/v16/role-matrix', { method: 'PUT', body: { changes: [{ role: 'VW', key: 'nrw', to: 'V' }], reason: 'x' } })
  await signIn('PA'); const ok2 = await api(`/admin/approval-requests/${req?.id}/approve`, { method: 'POST', body: { comment: 'ok' } }); await go('/settings/roles', 1500)
  const cell = await p.locator('tr:has(td:text-is("Alarms")) td[aria-label^="CR:"]').first().getAttribute('aria-label').catch(() => '')
  rec('V18-04', 'Role matrix edits need a reason and a second approver; locked cells stay locked', [
    ['Viewer NRW cells locked', locked >= 3, String(locked)], ['Reason is mandatory', /reason/i.test(noReason || ''), noReason], ['Submit goes to approval (pending banner)', pending === 1],
    ['Before/after diff on the request', !!req && (req.diff || []).some(d => /CR/.test(d.field) && d.before === 'Edit' && d.after === 'View'), JSON.stringify(req?.diff || '').slice(0, 90)],
    ['Maker cannot approve', !self.ok && self.status === 403, String(self.status)], ['API refuses a locked cell (or a second pending change)', !lockedApi.ok, String(lockedApi.status)],
    ['Second approver applies it', ok2.ok && /View/.test(cell || ''), cell]])

  // ---- V18-05 Onboarding wizard (W-48..W-50)
  await signIn('SA'); await go('/settings/projects/web-m1-27?project=prj_mzp&step=2', 1800); const prev = await p.locator('[data-testid=label-preview]').count()
  await go('/settings/projects/web-m1-29?project=prj_mzp&step=4', 1500); const logos = await p.locator('[data-testid=wizard-logos] tbody tr').count()
  await go('/settings/projects/web-m1-31?project=prj_mzp&step=7', 1500); await p.getByRole('button', { name: 'Send test push' }).click(); await wait(400)
  const push = await p.locator('[data-testid=test-push] tbody tr').count()
  rec('V18-05', 'Wizard: label preview, logo per level, test push', [['Label preview (step 2)', prev === 1], ['Logo rows for platform, project and each level (step 4)', logos >= 3, String(logos)], ['Test push lists accepted and rejected readings (step 7)', push === 4, String(push)]])

  // ---- V18-06 Viewer: NRW tiles say AR-05, no Export; FE alarms view-only
  await signIn('VW'); await go('/dashboard', 2500); const vw = await p.evaluate(() => ({ na: [...document.querySelectorAll('.kt-na-t')].map(x => x.textContent), exp: [...document.querySelectorAll('button')].filter(b => /^Export/.test(b.textContent || '')).length }))
  await signIn('FE'); await go('/alarms', 2000); const feAck = await p.evaluate(() => [...document.querySelectorAll('button')].filter(b => /^(Acknowledge|Close alarm)$/.test((b.textContent || '').trim()) && !b.disabled).length)
  rec('V18-06', 'Viewer NRW replaced with "Not available for your role (AR-05)" and no Export; Field Engineer cannot acknowledge or close', [
    ['Viewer NRW tile text', vw.na.some(t => /AR-05/.test(t)), vw.na.join(' | ')], ['No Export for Viewer', vw.exp === 0, String(vw.exp)], ['FE has no active Acknowledge/Close', feAck === 0, String(feAck)]])

  // ---- V18-07 SCADA (M2-20, M2-01, M2-02): plant banner opens the element; test push source mismatch; tag sheet template and queue
  await signIn('SA'); await go('/scada/plants/WTP?tab.area=Overview', 2500); const nLinks = await p.locator('[data-testid=plant-alarm-link]').count()
  await p.locator('[data-testid=plant-alarm-link]').first().click(); await wait(2000); const hl = await p.locator('[data-testid=plant-highlight]').first().innerText().catch(() => '')
  await go('/settings/scada/data-sources?ov=testpush', 2500); const mm = await p.locator('[data-testid=source-mismatch]').count()
  await go('/settings/scada/tags?sheet=sample', 2500); const tc = await p.locator('[data-testid=tag-template-check]').innerText().catch(() => '')
  rec('V18-07', 'SCADA: plant alarm banner opens and highlights the element; test push flags source mismatch; tag sheet template auto-fill and correction queue', [
    ['Banner alarms are links', nLinks === 2, String(nLinks)], ['Filter bed C highlighted', /^Filter bed C/.test(hl), hl.slice(0, 30)], ['Source mismatch row', mm === 1],
    ['Template auto-fill (PIT 341)', /PIT 341/.test(tc) && /template/.test(tc), tc.slice(0, 80)], ['Correction queue (LLG 342, NTU 334)', /LLG 342/.test(tc) && /NTU 334/.test(tc)]])

  // ---- V18-08 GIS (M4-01/25 source toggle, M4-18 flow unit, M4-19 served count, M4-08 saved filters, M4-32 isolation, M4-33 range, M4-02/03 wizard, M4-29)
  await signIn('DE'); await p.evaluate(() => localStorage.removeItem('wms-gis-flow-unit')); await go('/gis', 6000)
  const banner = await p.locator('[data-testid=gis-source-banner]').innerText().catch(() => '')
  await p.locator('button[aria-label="Open attribute table: Pipes (by diameter)"]').click(); await wait(800); await p.locator('.attr-tbl tbody tr').first().click(); await wait(800)
  const flow1 = await p.locator('[data-testid=pipe-flow]').innerText().catch(() => ''); const served = await p.locator('[data-testid=pipe-served]').innerText().catch(() => '')
  await p.selectOption('[data-testid=gis-flow-unit]', 'ls'); await wait(300); const flow2 = await p.locator('[data-testid=pipe-flow]').innerText().catch(() => '')
  await p.locator('[data-testid=gis-net-toggle] button', { hasText: 'Actual' }).click(); await wait(300)
  const flowHidden = await p.locator('[data-testid=pipe-flow]').count(); const banner2 = await p.locator('[data-testid=gis-source-banner]').innerText().catch(() => '')
  await p.click('[data-testid=gis-tab-filter]'); await p.locator('[data-testid=gis-filter] input[type=checkbox]').first().check(); await wait(300)
  const range = await p.locator('[data-testid=gis-pressure-range] input').count()
  await p.fill('[aria-label="Name for this filter set"]', 'Check set'); await p.click('[data-testid=gis-filter-save]'); await wait(300); const saved = await p.locator('[data-saved-filter="Check set"]').count()
  await go('/gis/web-m4-10', 6000); await p.locator('button[aria-label="Open attribute table: Valves"]').click(); await wait(800); await p.locator('.attr-tbl tbody tr').first().click(); await wait(800)
  await p.locator('button', { hasText: 'Run trace' }).first().click(); await wait(800); const iso = await p.locator('[data-testid=iso-result]').innerText().catch(() => '')
  await go('/settings/gis-uploads?sample=gis', 2500); await p.click('[data-testid=upload-dxf]'); await wait(300); const dxf = await p.locator('[data-testid=upload-dxf-reject]').count()
  await go('/settings/gis-uploads?sample=model&tab=inp', 2500); await p.locator('button', { hasText: 'Run gates' }).click(); await wait(500); const hrows = await p.locator('[data-testid=upload-hchecks] tbody tr').count()
  await go('/gis/web-m4-20', 4000); const el3d = await p.locator('[data-testid=elev-3d-note]').innerText().catch(() => '')
  rec('V18-08', 'GIS: source banner and approved/actual toggle, flow unit, consumers served, saved filters, pressure range, isolation list, wizard H1–H9 and DXF rejection, 3D label', [
    ['Source banner', /GIS v7 · Model Approved v7/.test(banner) && /Neither overwrites/.test(banner), banner], ['Default flow in m³/h', /m³\/h/.test(flow1), flow1], ['Switch to L/s', /L\/s/.test(flow2), flow2],
    ['Consumers served on pipe', /service points/.test(served), served], ['Actual hides modelled values', flowHidden === 0 && /As-built shown/.test(banner2), banner2], ['Pressure range inputs', range === 2],
    ['Saved filter set', saved === 1], ['Isolation: topology badge + list', /No valve command/.test(iso) && /Affected connections|From valve/.test(iso), iso.slice(0, 80)],
    ['DXF rejected', dxf === 1], ['H1–H9 on .inp', hrows === 9, String(hrows)], ['3D view is Phase 1', /Phase 1/.test(el3d), el3d]])

  // ---- V18-09 Water balance, NRW, energy (W-24..26, W-36, W-46, EN-05, M5-04, M6-07)
  await signIn('SA'); await go('/water-balance', 3000); const refs = await p.locator('[data-testid=nrw-refs]').innerText().catch(() => '')
  const refLines = await p.evaluate(() => [...document.querySelectorAll('.ch-ref.ref')].length)
  await go('/water-balance/mnf?dma=dma_brl_02', 2500); const na = await p.locator('[data-testid=mnf-na]').innerText().catch(() => '')
  await go('/water-balance/loss-events/web-m5-06?id=LE-JHS-0412', 2500); const br = await p.locator('[data-testid=burst-rule]').innerText().catch(() => '')
  await go('/alarms/web-m5-10', 2500); const an = await p.locator('[data-testid=anomaly-not-alarm]').count()
  await signIn('DE'); await go('/gis/web-m4-13', 3000); const nrec = await p.locator('[data-live-rec]').count()
  await p.click('[data-live-rec=R5] button:has-text("Accept")'); await wait(300); const needReason = await p.locator("[data-live-rec=R5] input").count()
  await p.fill('[aria-label="Reason for R5"]', 'Valve team checking PRV'); await p.click('[data-live-rec=R5] button:has-text("Accept")'); await wait(500); const acc = await p.locator('[data-live-rec=R5]').innerText()
  await p.locator('[data-testid=live-rules-table] summary').click(); await p.click('[aria-label="Edit threshold R6"]'); await p.fill('[aria-label="Threshold R6"]', '0.1'); await p.locator('[data-testid=live-rules-table] button:has-text("Save")').click(); await wait(400)
  const r6 = await p.locator('[data-live-rec=R6]').count()
  rec('V18-09', 'Water balance and energy: NRW references, MNF supply-off N/A, burst rule evidence, live rules R1–R8 with reason and thresholds, anomaly not an alarm', [
    ['15 % KPI and 10 % economic references', /15 % KPI/.test(refs) && refLines >= 2, String(refLines)], ['MNF N/A for intermittent DMA', /supply off/.test(na) && /never 0/.test(na), na.slice(0, 60)],
    ['Burst rule shows both legs', /0\.35 m/.test(br) && /150 %/.test(br), br.slice(0, 60)], ['Anomaly "Not an alarm"', an === 1],
    ['7 live recommendations (R8 has no data)', nrec === 7, String(nrec)], ["Accept needs a reason", needReason === 1], ['Accepted with reason', /Accepted: Valve team/.test(acc), acc.slice(0, 60)],
    ['Threshold edit stops R6 firing', r6 === 0, String(r6)]])

  // ---- V18-10 AMI and billing (TP-36, TP-21, M3-06/07, M3-02 adapters, TP-24, M3-14)
  await signIn('SA'); await go('/meters', 3000); const life = await p.locator('[data-testid=meter-lifecycle] button').allInnerTexts()
  await go('/meters/web-m3-07', 3000); const mh = await p.locator('.dt-card, table').first().innerText().catch(() => ''); const gw = await p.locator('[data-testid=gateways]').innerText().catch(() => '')
  await go('/settings/meter-vendors', 3000); await p.locator('tr', { hasText: 'Xylem' }).first().click(); await wait(500); const sc = await p.locator('[data-testid=scaling-unverified]').count()
  await p.locator('tr', { hasText: 'Ripple' }).first().click(); await wait(500); await p.locator('[data-testid=push-key] button', { hasText: 'Rotate' }).click(); await wait(600); const once = await p.locator('[data-testid=push-key-once]').innerText().catch(() => '')
  await go('/meters/web-m3-08', 3000); await wait(500); await p.locator('label', { hasText: 'Add manual reading' }).click(); await p.fill('[data-testid=manual-form] input[inputmode=decimal]', '28.200')
  await p.locator('textarea').fill('Read on site by FE'); await p.locator('button', { hasText: 'Save decision' }).click(); await wait(600); const noPhoto = await p.locator('[role=dialog] .ban.err').innerText().catch(() => '')
  await p.setInputFiles('[aria-label="Photo of the register"]', { name: 'register.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255]) }); await p.locator('button', { hasText: 'Save decision' }).click(); await wait(800)
  await p.keyboard.press('Escape'); await wait(500); await p.locator('button', { hasText: 'State: decided' }).click(); await wait(600); await p.locator('tbody tr').first().click(); await wait(600); const beside = await p.locator('[data-testid=manual-beside]').innerText().catch(() => '')
  await go('/billing/web-m3-12', 3000); const sea = await p.locator('[data-testid=tariff-seasonal]').count(); const scope = await p.locator('[aria-label="Tariff scope"]').count()
  rec('V18-10', 'AMI and billing: 7-state lifecycle, battery months and vendor tamper, gateway link, scaling unverified, push key shown once, manual reading needs a photo and sits beside the received value, tariff scope and seasonal factor', [
    ['Lifecycle In store → Retired (7)', life.length === 7 && /In store/.test(life[0]) && /Retired/.test(life[6]), life.join(' | ')], ['Battery months and tamper column', /months/.test(mh) && /Not sent by vendor/.test(mh)], ['Gateway link type', /Ethernet|Cellular/.test(gw)],
    ['Xylem scaling unverified', sc === 1], ['Push key shown once', /not shown again/.test(once) && /wms_pk_/.test(once), once.slice(0, 50)], ['Manual reading refused without photo', /photo/i.test(noPhoto), noPhoto],
    ['Manual beside received', /Received/.test(beside) && /28\.200/.test(beside), beside.slice(0, 80)], ['Tariff scope and seasonal', sea === 1 && scope === 1]])

  // ---- V18-11 Operations (TP-19 emergency view, M7-09 PM default)
  await signIn('CR'); await go('/alarms/web-m5-09', 4000); const em = await p.locator('[data-testid=emergency-map] polygon').count(); const emt = await p.locator('main, body').first().innerText()
  rec('V18-11', 'Emergency view shows the affected area, open work orders and field staff', [['Affected DMA map', em >= 3, String(em)], ['Work orders section', /Open work orders and field staff/.test(emt)]])

  // ---- V18-12 Master prompt: Expansion highlight and UAT walkthrough
  await signIn('SA'); await go('/dashboard', 2500); await p.click('[data-testid=hl-exp]'); await wait(300); const hlOn = await p.evaluate(() => document.documentElement.classList.contains('hl-exp'))
  await p.click('[data-testid=hl-exp]'); await wait(200); const hlOff = await p.evaluate(() => !document.documentElement.classList.contains('hl-exp'))
  await p.click('[data-testid=uat-open]'); await wait(400); const acs = await p.locator('[data-testid=uat-list] li').count()
  await p.click('[aria-label="Open AC-10 as SA"]'); await wait(2500); const ac10 = p.url()
  rec('V18-12', 'Highlight Phase 1 Expansion toggle; UAT walkthrough lists AC-01..AC-35 and opens the screen', [['Highlight on/off', hlOn && hlOff], ['35 acceptance criteria', acs === 35, String(acs)], ['AC-10 opens the Sub-DMA balance', /web-m5-03/.test(ac10), ac10]])

  // ---- V18-13 GIS and model files (Voltas-main, 18-12-2026): lock, delete to the recycle bin, live gives way, restore, network removal
  await signIn('DE'); await go('/settings/gis-uploads', 3000)
  const delLocked = await p.locator('[data-testid=del-GP-JHS-6]').isDisabled()
  const apiLocked = await api('/admin/wms/gis/packages/GP-JHS-6', { method: 'DELETE', body: { reason: 'Try deleting baseline' } })
  await p.click('[data-testid=del-GP-JHS-7]'); await wait(300); await p.fill('#del-reason', 'Superseded by the corrected delivery'); const needType = await p.locator('[data-testid=delete-confirm]').isDisabled()
  await p.fill('[data-testid=delete-type]', 'v7'); await p.click('[data-testid=delete-confirm]'); await wait(800)
  const pk = await api('/admin/wms/gis/packages'); const jhs = (pk.r?.data || []).filter(x => x.ulb_id === 'ulb_jhs')
  const v6live = jhs.length === 1 && jhs[0].version === 'v6' && jhs[0].status === 'approved'
  const onlyOne = await api('/admin/wms/gis/packages/GP-JHS-6/unlock', { method: 'POST', body: { reason: 'New baseline agreed' } })
  const onlyDel = await api('/admin/wms/gis/packages/GP-JHS-6', { method: 'DELETE', body: { reason: 'Remove the last one', confirm: 'v6' } })
  await signIn('PA'); await go('/settings/recycle-bin', 2500); const binTxt = await p.locator('body').innerText(); const rb = await p.locator('tr', { hasText: 'Jhansi v7' }).locator('button', { hasText: 'Restore' }).count()
  await p.locator('tr', { hasText: 'Jhansi v7' }).locator('button', { hasText: 'Restore' }).click(); await wait(800)
  const pk2 = await api('/admin/wms/gis/packages'); const back = (pk2.r?.data || []).some(x => x.id === 'GP-JHS-7' && x.status === 'archived')
  const mlock = await api('/admin/wms/models/MV-JHS-3/lock', { method: 'POST', body: { confirm: true } }); const mdel = await api('/admin/wms/models/MV-JHS-3', { method: 'DELETE', body: { reason: 'Try deleting', confirm: 'v3' } })
  await signIn('DE'); const deNet = await api('/admin/wms/gis/ulbs/ulb_jhs/network', { method: 'DELETE', body: { reason: 'Remove all of it', confirm: 'JHS' } })
  await signIn('SA'); const saNet = await api('/admin/wms/gis/ulbs/ulb_jhs/network', { method: 'DELETE', body: { reason: 'Remove all of it', confirm: 'JHS' } })
  const etwNet = await api('/admin/wms/gis/ulbs/ulb_etw/network', { method: 'DELETE', body: { reason: 'Remove Etawah test', confirm: 'ETW' } })
  rec('V18-13', 'GIS and model versions: locked baseline cannot be deleted, live delete needs the version typed and puts the previous back, the only version is kept, recycle bin restore, network removal SA/PA only and refused while locked', [
    ['Delete disabled on locked v6', delLocked], ['API refuses deleting locked (409)', !apiLocked.ok && apiLocked.status === 409, apiLocked.msg], ['Live delete needs v7 typed', needType], ['v6 live after deleting v7', v6live, JSON.stringify(jhs.map(x => x.version + ':' + x.status))],
    ['Unlock with reason', onlyOne.ok], ['Only usable version refused', !onlyDel.ok && /only usable/.test(onlyDel.msg || ''), onlyDel.msg], ['In recycle bin with Restore', rb === 1 && /GIS package/.test(binTxt)], ['Restored as kept version', back],
    ['Model lock then delete refused', mlock.ok && !mdel.ok && mdel.status === 409, mdel.msg], ['DE cannot remove a network', !deNet.ok && deNet.status === 403], ['SA refused while a model is locked', !saNet.ok && /locked/.test(saNet.msg || ''), saNet.msg], ['SA removes Etawah network', etwNet.ok && etwNet.r.removed >= 3, JSON.stringify(etwNet.r || etwNet.msg)]])

  // ---- V18-14 GIS report (Blockers, Defects, Queries) and attribute edit
  await signIn('SA'); await go('/settings/gis-uploads', 3000); await p.click('[data-testid=report-GP-FKB-2]'); await wait(600)
  const verdict = await p.locator('[data-testid=report-verdict]').innerText(); const bl = await p.locator('[data-testid=tile-BLOCKER] .n').innerText()
  const openRule = await p.locator('.rep-g[data-rule=F-06] .rep-items').count(); await p.click('[data-testid=tile-QUERY]'); await wait(300); const qOnly = await p.locator('.rep-g').count()
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('[data-testid=report-csv]')]); const csvName = dl ? dl.suggestedFilename() : ''
  await p.click('[data-testid=upload-wizard-open], button:has-text("Upload GIS package")'); await wait(500); await p.click('[data-testid=upload-faulty]'); await p.click('button:has-text("Run gates")'); await wait(400)
  const wizBlocked = await p.locator('[data-testid=upload-blocked]').count(); const nextOff = await p.locator('[data-testid=upload-wizard]').locator('xpath=ancestor::*[@role="dialog"][1]').getByRole('button', { name: 'Next', exact: true }).isDisabled(); await p.keyboard.press('Escape'); await wait(400)
  await go('/gis/web-m4-03', 4000); await p.locator('[data-testid="edit-SV-16"]').click(); await wait(300); await p.selectOption('#ed-dia', '250'); await p.fill('#ed-reason', 'Site visit: diameter measured'); await p.click('[data-testid=attr-save]'); await wait(800)
  const edited = await p.locator('[data-testid="edited-SV-16"]').innerText().catch(() => '')
  const geo = await api('/admin/v16/gis/edit', { method: 'POST', body: { layer: 'pipes', id: 'P-165', changes: { len: '9' }, reason: 'Change the length' } })
  const badDma = await api('/admin/v16/gis/edit', { method: 'POST', body: { layer: 'consumers', id: 'C-000001', changes: { dma: 'zone 3' }, reason: 'Wrong DMA on site' } })
  await signIn('VW'); const vwEdit = await api('/admin/v16/gis/edit', { method: 'POST', body: { layer: 'valves', id: 'SV-16', changes: { status: 'Closed' }, reason: 'Viewer try' } })
  rec('V18-14', 'GIS report sorts findings into Blockers, Defects, Queries, Advisories and auto-fixes with CSV; refused sample blocks the wizard; attribute edit with reason, never geometry, roles enforced', [
    ['Refused verdict with 7 Blockers', /Refused/.test(verdict) && bl === '7', verdict.slice(0, 60)], ['Blocker group open', openRule === 1], ['Filter by Query', qOnly >= 1 && qOnly < 6, String(qOnly)], ['CSV download', /GP-FKB-2_findings\.csv/.test(csvName), csvName],
    ['Wizard blocks the faulty package', wizBlocked === 1 && nextOff], ['Edit saved and marked', /Edited/.test(edited), edited], ['Length (geometry) refused', !geo.ok && geo.status === 400, geo.msg], ['DMA format checked', !badDma.ok && /DMA-03/.test(badDma.msg || ''), badDma.msg], ['Viewer cannot edit', !vwEdit.ok && vwEdit.status === 403]])

  // ---- V18-15 Analytics overview, Reports and analytics menu, PDF export (Shanky 18-12-2026, D-158..160)
  const pdfOf = async () => { await p.evaluate(() => { window.__lastPdf = null }); await p.locator('[data-testid=pdf-btn]').first().click(); await p.waitForFunction(() => !!window.__lastPdf, null, { timeout: 30000 }).catch(() => null)
    return p.evaluate(async () => { const b = window.__lastPdf; if (!b) return null; const t = new TextDecoder('latin1').decode(new Uint8Array(await b.arrayBuffer())); return { head: t.slice(0, 5), pages: +(/\/Type \/Pages \/Count (\d+)/.exec(t) || [])[1] || 0, imgs: (t.match(/\/Subtype \/Image/g) || []).length, eof: t.trimEnd().endsWith('%%EOF') } }) }
  await signIn('PA'); await go('/reports/analytics', 3500)
  const menu = await p.locator('[data-menu]').evaluateAll(es => es.map(e => e.getAttribute('data-menu')))
  // Analytics prompt v1.7 (D-163): the menu is now two groups, Analytics and Reports; only the open group lists its items.
  await go('/reports', 2500); const menuR = await p.locator('[data-menu]').evaluateAll(es => es.map(e => e.getAttribute('data-menu'))); await go('/reports/analytics', 3500)
  const wantMenu = menu.includes('analytics') && ['reports', 'reportruns', 'reportbuilder', 'exports', 'energy', 'billdash', 'wqdash'].every(k => menuR.includes(k))
  const secs = await p.locator('.an-sec').count(); const dirRows = await p.locator('[data-testid=an-pages] tbody tr').count()
  const [csv] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('[data-testid=csv-supply]')])
  const anPdf = await pdfOf()
  await go('/dashboard', 3500); const dashPdf = await pdfOf()
  await go('/reports', 2500); const repKpis = await p.locator('.kpis .kpi').count(); const repBars = await p.locator('.bl').count()
  await signIn('VW'); await go('/reports/analytics', 3500); const vwNrw = await p.locator('[data-testid=an-nrw]').innerText(); const vwBill = await p.locator('[data-testid=an-billing]').innerText(); const vwPdf = await p.locator('[data-testid=pdf-btn]').count()
  const vwMenu = await p.locator('[data-menu]').evaluateAll(es => es.map(e => e.getAttribute('data-menu')))
  rec('V18-15', 'Analytics overview brings every module\'s figures and graphs together with CSV and PDF; all reporting, trend and dashboard pages are in Reports and analytics; dashboards download as PDF; Viewer sees no NRW or billing and has no export', [
    ['Menu has the 8 report items', wantMenu, [...menu, ...menuR].filter(k => /report|analytics|exports|energy|bill|wq/.test(k)).join(',')], ['8+ sections', secs >= 8, String(secs)], ['Directory lists pages', dirRows >= 15, String(dirRows)],
    ['Section CSV downloads', !!csv && /\.csv$/.test(csv.suggestedFilename()), csv ? csv.suggestedFilename() : 'none'],
    ['Analytics PDF is a PDF with pages and charts', anPdf && anPdf.head === '%PDF-' && anPdf.pages >= 2 && anPdf.imgs >= 6 && anPdf.eof, JSON.stringify(anPdf)],
    ['Dashboard PDF', dashPdf && dashPdf.head === '%PDF-' && dashPdf.pages >= 1, JSON.stringify(dashPdf)], ['Reports page has key numbers and graphs', repKpis >= 4 && repBars >= 2, `${repKpis} kpis, ${repBars} bars`],
    ['Viewer: NRW hidden', /not shown for your role/.test(vwNrw) && !/32\.5/.test(vwNrw)], ['Viewer: billing hidden', /shown to Super Admin/.test(vwBill)], ['Viewer: no PDF export', vwPdf === 0, String(vwPdf)], ['Viewer: no billing dashboard item', !vwMenu.includes('billdash')]])

  rec('V18-00', 'No page errors during the checks', [['Page errors', errs.length === 0, errs.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'tests/out/checks-v18.json'), JSON.stringify({ run_at: new Date().toISOString(), results }, null, 1))
  console.log(`checks-v18: ${results.filter(r => r.pass).length}/${results.length} pass`); await b.close()
})()
