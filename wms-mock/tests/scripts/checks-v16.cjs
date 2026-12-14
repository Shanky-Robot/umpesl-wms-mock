// BA prompt v1.6 checks (grows per batch). Needs the dev server (BASE, default http://localhost:5199).
// Writes tests/out/checks-v16.json. Run: node tests/scripts/checks-v16.cjs
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const USERS = { SA: 'sa@demo.umpesl.in', MG: 'mg@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', FE: 'fe.jhansi@demo.umpesl.in', VW: 'vw@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in' }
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

  rec('V16-00', 'No page errors during the checks', [['Page errors', errs.length === 0, errs.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'tests/out/checks-v16.json'), JSON.stringify({ run_at: new Date().toISOString(), results }, null, 1))
  console.log(`checks-v16: ${results.filter(r => r.pass).length}/${results.length} pass`); await b.close()
})()
