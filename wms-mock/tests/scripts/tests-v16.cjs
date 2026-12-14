// BA prompt v1.6 §12 (batch 9): permission matrix, read-only guard, received values, maker-checker, scope, formulas,
// settings, registry, accessibility smoke and responsive screenshots. Runs against the dev server (BASE, default :5199).
// Usage: CHROME_PATH=/usr/bin/google-chrome node tests/scripts/tests-v16.cjs   (SKIP=T2,T10 skips slow ones)
// Results: tests/out/tests-v16.json; screenshots: docs/screens-v1.6/<screen>-<width>.png
const fs = require('fs'); const path = require('path')
const ROOT = path.resolve(__dirname, '../..')
const { chromium } = require(path.join(ROOT, 'node_modules/@playwright/test'))
const BASE = process.env.BASE || 'http://localhost:5199'
const SKIP = new Set((process.env.SKIP || '').split(',').filter(Boolean))
const USERS = { SA: 'sa@demo.umpesl.in', PA: 'pa@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in', UB: 'ua.bareilly@demo.umpesl.in', DE: 'de@demo.umpesl.in', MG: 'mg@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', FE: 'fe.jhansi@demo.umpesl.in', VW: 'vw@demo.umpesl.in' }
const results = []
const rec = (id, title, steps) => { const pass = steps.every(s => s[1]); results.push({ id, title, pass, steps: steps.map(([w, ok, d]) => ({ what: w, ok: !!ok, detail: d || '' })) }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + title); steps.filter(s => !s[1]).forEach(s => console.log('     ✗ ' + s[0] + ' ' + (s[2] || ''))) }
const FORBIDDEN = /^(start|stop|open valve|close valve|set ?point|write|reset plc)$/i

;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined })
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => { if (!/Failed to update a ServiceWorker/.test(e.message)) errs.push(e.message) }) // SW update race on reload (dev server), as in checks-v16
  const wait = ms => p.waitForTimeout(ms)
  const go = async (u, ms = 1500) => { await p.goto(BASE + u, { waitUntil: 'domcontentloaded' }); await wait(ms) }
  const signIn = async role => { await go('/login', 400); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^wms-(auth|token|mock-session)/.test(k)) localStorage.removeItem(k) })
    await go('/login', 500); await p.fill('#em', USERS[role]); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await wait(800)
    const c = await p.$('input[aria-label="Six-digit code"]'); if (c) { await c.fill('123456'); await wait(1300) } }
  const api = (url, opts) => p.evaluate(async ([url, opts]) => { const { api } = await import('/src/wms/lib/api.ts'); try { return { ok: true, r: await api(url, opts || {}) } } catch (e) { return { ok: false, status: e.status, code: e.code, msg: e.message } } }, [url, opts])
  const hasNrw = o => JSON.stringify(o || {}).match(/"(nrw[a-z_]*|loss[a-z_]*|nrw_pct|real_loss|apparent_loss)":\s*(?!null)[-\d"]/i)

  // ---- T1 Permission matrix (AR-03..AR-06)
  await go('/__mock/reset', 300); await p.evaluate(() => fetch('/__mock/reset', { method: 'POST' })).catch(() => {})
  await signIn('VW'); const vwBal = await api('/admin/wms/balances'); const vwAud = await api('/admin/v16/water-audit')
  await go('/water-balance/iwa', 2500); const vwUi = await p.evaluate(() => /NRW\s*[\d.]+\s*%|Non-revenue water\s*[\d,.]+/i.test(document.body.innerText))
  const vwCons = await api('/admin/wms/consumers?limit=5')
  await signIn('FE'); const alarms = await api('/admin/wms/alarms?limit=5'); const aid = alarms.r?.data?.[0]?.id
  const feAck = aid ? await api(`/admin/wms/alarms/${aid}/ack`, { method: 'POST', body: {} }) : { ok: true }
  const feCons = await api('/admin/wms/consumers?limit=5')
  const masked = {}
  for (const r of ['SA', 'PA', 'UA', 'DE', 'MG', 'CR']) { await signIn(r); const c = await api('/admin/wms/consumers?limit=5'); masked[r] = c.ok ? !!c.r.masked : 'no access' }
  await signIn('MG'); await go('/consumers', 2500); const mgExport = await p.locator('button', { hasText: /^(Export|CSV|Excel)/ }).count()
  rec('T1', 'Permission matrix: Viewer never gets NRW (API and UI), Field Engineer cannot acknowledge, export hidden without the grant, personal data masked except SA, PA and UA', [
    ['Viewer: balances API has no NRW values', !vwBal.ok || !hasNrw(vwBal.r), vwBal.ok ? String(hasNrw(vwBal.r)) : 'status ' + vwBal.status],
    ['Viewer: water audit refused', !vwAud.ok && vwAud.status === 403], ['Viewer: IWA page shows no NRW figure', !vwUi],
    ['Viewer: consumers masked or refused', !vwCons.ok || vwCons.r.masked], ['Field Engineer: acknowledge refused (403)', !feAck.ok && feAck.status === 403, String(feAck.status)],
    ['Field Engineer: consumers masked or refused', !feCons.ok || feCons.r.masked],
    ['SA, PA, UA see clear data', masked.SA === false && masked.PA === false && masked.UA === false, JSON.stringify(masked)],
    ['DE, MG, CR masked', [masked.DE, masked.MG, masked.CR].every(v => v === true || v === 'no access'), JSON.stringify(masked)], ['Management: no export button', mgExport === 0, String(mgExport)]])

  // ---- T2 Read-only guard (SEC-01): no command labels on any console route outside Phase 2 placeholders
  if (!SKIP.has('T2')) {
    await signIn('SA')
    const routes = await p.evaluate(async () => { const m = await import('/src/wms/spec/registry.ts'); return m.SCREENS.filter(s => s.channel === 'console' && s.phase !== 'Phase 2').map(s => m.pathOf(s)) })
    const hits = []
    for (const r of [...new Set(routes)]) { await go(r, 900)
      const h = await p.evaluate(src => { const re = new RegExp(src, 'i'); return [...document.querySelectorAll('main button, main [role=button], main a.btn, .pg button')].filter(e => !e.closest('.phase2, [data-phase="Phase 2"], .ph-phase2')).map(e => (e.textContent || '').trim()).filter(t => re.test(t)) }, FORBIDDEN.source)
      if (h.length) hits.push(r + ': ' + h.join(', ')) }
    rec('T2', `Read-only guard: no Start/Stop/valve/setpoint/write/reset-PLC command on ${routes.length} console routes (SEC-01)`, [['Command labels found', hits.length === 0, hits.slice(0, 6).join(' | ')]])
  }

  // ---- T3 Received values (SEC-19): telemetry and meter-read rows carry no edit action
  await signIn('SA'); const rows = []
  for (const r of ['/scada/trends?tags=LIT%20901', '/meters/web-m3-08', '/meters', '/scada/live', '/water-quality']) { await go(r, 2200)
    rows.push(...await p.evaluate(r => [...document.querySelectorAll('tbody tr')].flatMap(tr => [...tr.querySelectorAll('button, a')].map(e => (e.textContent || e.getAttribute('aria-label') || '').trim()).filter(t => /^(edit|change|modify|update value|overwrite)\b/i.test(t)).map(t => r + ': ' + t)), r)) }
  const put = await api('/admin/wms/meters/MTR-000001/readings/1', { method: 'PUT', body: { value: 1 } })
  rec('T3', 'Received values: no edit action on telemetry or meter-read rows; manual reads go to approval instead', [['Edit actions in data rows', rows.length === 0, rows.slice(0, 5).join(' | ')], ['No API to overwrite a received read', !put.ok, String(put.status)]])

  // ---- T4 Maker-checker on a role-permission change
  await signIn('SA'); const name = 'Test role ' + Date.now().toString(36)
  const mk = await api('/admin/v16/roles', { method: 'POST', body: { name, template: 'CR', effective: '20-12-2026', reason: 'Night shift cover', submit: true, features: {} } })
  const apId = mk.r?.approval_request?.id
  const self = apId ? await api(`/admin/approval-requests/${apId}/approve`, { method: 'POST', body: {} }) : { ok: true }
  const before = (await api('/admin/v16/roles')).r?.data?.find(x => x.name === name)?.state
  await signIn('PA'); const ap = apId ? await api(`/admin/approval-requests/${apId}/approve`, { method: 'POST', body: {} }) : { ok: false }
  const after = (await api('/admin/v16/roles')).r?.data?.find(x => x.name === name)?.state
  const aud = await p.evaluate(async id => { const m = await import('/mock/db.ts'); const a = m.getDB().audit.find(x => x.action === 'approve' && x.detail.includes(id)); return a ? { diff: a.diff || [], maker: a.maker, checker: a.checker } : null }, apId)
  rec('T4', 'Maker-checker: a role change waits for approval, the maker cannot approve, approval applies it and audits before and after', [
    ['Submit returns 202 with an approval request', mk.ok && mk.r.__status === 202 && !!apId, mk.msg || ''], ['Maker cannot approve own change', !self.ok && self.status === 403, self.msg || ''],
    ['Role pending before approval', before === 'pending', String(before)], ['Second person approves', ap.ok, ap.msg || ''], ['Role active after approval', after === 'active', String(after)],
    ['Audit row with before and after values, maker and checker', !!aud && aud.diff.length > 0 && aud.diff.every(d => 'before' in d && 'after' in d) && !!aud.maker && !!aud.checker, JSON.stringify(aud).slice(0, 160)]])

  // ---- T5 Scope: Jhansi ULB Admin forcing another ULB
  await signIn('UA'); const sc1 = await api('/admin/wms/consumers?ulb=ulb_brl&limit=5'); const sc2 = await api('/admin/wms/balances?ulb=ulb_brl'); const sc3 = await api('/admin/wms/alarms?ulb=ulb_brl&limit=50')
  const ulbOf = o => JSON.stringify(o || {}).match(/"ulb_id":"(ulb_\w+)"/g) || []
  rec('T5', 'Scope: ULB Admin Jhansi gets 403 or only Jhansi data when forcing Bareilly by URL', [
    ['Consumers', !sc1.ok ? sc1.status === 403 : (sc1.r.data || []).length === 0, sc1.ok ? (sc1.r.data || []).length + ' rows' : String(sc1.status)],
    ['Water balance', !sc2.ok ? sc2.status === 403 : !ulbOf(sc2.r).some(x => x.includes('ulb_brl')), sc2.ok ? ulbOf(sc2.r).slice(0, 2).join() : String(sc2.status)],
    ['Alarms', !sc3.ok ? sc3.status === 403 : !(sc3.r.data || []).some(a => a.ulb_id === 'ulb_brl'), sc3.ok ? (sc3.r.data || []).length + ' rows' : String(sc3.status)]])

  // ---- T6 Formulas F-34, F-35, F-36 reproduce the PRD 16.4 worked examples (Etawah)
  const fx = await p.evaluate(async () => { const e = await import('/src/wms/modules/graphs/equipment.ts'); const pump = e.PUMPS.find(x => x.id === 'PMP-02')
    const fit = e.fitCurve(pump); const bLs = fit.b * 3600; const op = e.operatingPoint(fit.H0, bLs, 45, 0.04); const eta = e.effAt(pump, op.q * 60)
    return { H0: fit.H0, b: bLs, q: op.q, h: op.h, eta, kw: e.f36(412, (26.8 + 27.9 + 27.5) / 3, 0.86).kw } })
  const near = (a, x, tol) => Math.abs(a - x) <= tol
  rec('T6', 'Formulas: F-34 b = 0.18367, F-35 16.78 L/s at 56.27 m with η 73.94 %, F-36 16.815 kW (PRD 16.4 Etawah examples)', [
    ['F-34 H0 = 108 m', near(fx.H0, 108, 1e-6), String(fx.H0)], ['F-34 b = 0.18367 m/(L/s)²', near(fx.b, 0.18367, 5e-6), fx.b.toFixed(6)],
    ['F-35 Q* = 16.78 L/s', near(fx.q, 16.78, 0.005), fx.q.toFixed(3)], ['F-35 H* = 56.27 m', near(fx.h, 56.27, 0.01), fx.h.toFixed(3)], ['F-35 η = 73.94 %', near(fx.eta, 73.94, 0.01), fx.eta.toFixed(3)],
    ['F-36 P_in = 16.815 kW', near(fx.kw, 16.815, 0.0005), String(fx.kw)]])

  // ---- T7 Settings: every Appendix B default present; Reset to default goes to approval and restores the value
  await signIn('SA'); const th = await api('/admin/config/thresholds'); const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/requirements/registry.json'), 'utf8'))
  const thRows = th.r?.rows || []
  const key = thRows.find(t => t.kind === 'num' && t.key !== 'loss_cost_rate' && t.ulb_ok !== false)
  const chg = key ? await api('/admin/config/thresholds', { method: 'PUT', body: { scope: 'project', values: { [key.key]: Number(key.project) + 1 } } }) : { ok: false }
  await signIn('PA'); const ap1 = await api(`/admin/approval-requests/${chg.r?.approval_request?.id}/approve`, { method: 'POST', body: {} })
  const mid = (await api('/admin/config/thresholds')).r?.rows?.find(t => t.key === key?.key)?.project
  await go('/settings/thresholds', 2500); const pj = p.locator('button', { hasText: 'Edit: Project values' }); if (await pj.count()) { await pj.click(); await wait(500) }
  const resetBtn = p.locator(`button[aria-label="Reset ${key?.label} to default"]`); const canReset = await resetBtn.count()
  if (canReset) { await resetBtn.first().click(); await wait(600); const sv = p.locator('button', { hasText: /Submit for approval/ }); if (await sv.count()) { await sv.first().click(); await wait(1200) } }
  const pend = (await api('/admin/config/thresholds')).r?.pending
  const pendId = (await api('/admin/approval-requests?status=pending')).r?.data?.find(a => a.kind === 'config_thresholds')?.id
  await signIn('SA'); if (pendId) await api(`/admin/approval-requests/${pendId}/approve`, { method: 'POST', body: {} })
  const end = (await api('/admin/config/thresholds')).r?.rows?.find(t => t.key === key?.key)
  rec('T7', 'Settings: every PRD 15.2 default is a threshold row; a change goes to approval and Reset to default restores the PRD value', [
    ['Threshold rows ≥ Appendix B defaults', thRows.length >= reg.defaults.length, `${thRows.length} rows, ${reg.defaults.length} defaults`], ['Every row carries its PRD default (loss cost rate has none: entered per ULB, M5-06)', thRows.every(t => (t.def != null && t.def !== '') || t.key === 'loss_cost_rate'), thRows.filter(t => (t.def == null || t.def === '') && t.key !== 'loss_cost_rate').map(t => t.key).join(', ')],
    ['Change goes to approval (202)', chg.ok && chg.r.__status === 202, chg.msg || ''], ['Approved change applied', ap1.ok && String(mid) === String(Number(key?.project) + 1), String(mid)],
    ['Reset to default offered', canReset > 0], ['Reset raised an approval', !!pend || !!pendId], ['Value back at the PRD default after approval', String(end?.project) === String(key?.def), `${end?.project} vs default ${key?.def}`]])

  // ---- T8 Registry: unit test and Coverage totals agree with coverage.json
  const unit = require('child_process').spawnSync(process.execPath, [path.join(ROOT, 'tests/scripts/reqs-unit.cjs')], { encoding: 'utf8' })
  const cov = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/dev/coverage.json'), 'utf8'))
  await go('/__coverage', 2500); const shown = await p.$$eval('.kpi', ks => Object.fromEntries(ks.map(k => [k.querySelector('small')?.textContent, +(k.querySelector('.v')?.textContent || 0)])))
  const totOk = Object.entries(cov.totals).every(([k, v]) => shown[k] === v); const sum = Object.values(cov.totals).reduce((a, b) => a + b, 0)
  rec('T8', 'Registry: every screen ID is known (reqs-unit) and the Coverage page totals match the audit', [['reqs-unit.cjs', unit.status === 0, (unit.stdout || '').trim().split('\n').pop()], ['Totals on the page = coverage.json', totOk, JSON.stringify(shown)], ['Totals add up to every ID', sum === reg.requirements.length, `${sum} vs ${reg.requirements.length}`]])

  // ---- T9 Accessibility smoke (axe-core rules subset via the browser): shell, table, drawer, wizard, chart
  const a11y = []
  for (const [what, route, act] of [['Shell and dashboard', '/dashboard'], ['Table page', '/consumers'], ['Drawer', '/consumers', 'drawer'], ['Wizard', '/settings/projects', 'wizard'], ['Chart page', '/scada/trends?tags=LIT%20901']]) {
    await go(route, 2500)
    if (act === 'drawer') { const r = p.locator('tbody tr').first(); if (await r.count()) { await r.click().catch(() => {}); await wait(1000) } }
    if (act === 'wizard') { const n = p.locator('button', { hasText: /New project|Add project|Set up project/ }).first(); if (await n.count()) { await n.click(); await wait(1200) } }
    const v = await p.evaluate(() => { const out = []; const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
      const name = e => (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || (e.tagName === 'INPUT' && e.closest('label')?.textContent) || (e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.textContent) || '').trim()
      document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=switch]').forEach(e => { if (vis(e) && !name(e) && !e.querySelector('img[alt]:not([alt=""])')) out.push('button-name: ' + e.outerHTML.slice(0, 80)) })
      document.querySelectorAll('input:not([type=hidden]), select, textarea').forEach(e => { if (!vis(e)) return; const id = e.id; const lab = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.closest('label') || (id && document.querySelector(`label[for="${id}"]`)) || e.getAttribute('placeholder') || e.getAttribute('title'); if (!lab) out.push('label: ' + e.outerHTML.slice(0, 80)) })
      document.querySelectorAll('img').forEach(e => { if (vis(e) && !e.hasAttribute('alt')) out.push('image-alt: ' + e.src.slice(-40)) })
      const ids = {}; document.querySelectorAll('[id]').forEach(e => { if (e.closest('svg')) return; ids[e.id] = (ids[e.id] || 0) + 1 }); Object.entries(ids).filter(([, n]) => n > 1).forEach(([k]) => out.push('duplicate-id: ' + k))
      if (!document.documentElement.lang) out.push('html-has-lang'); if (!document.title) out.push('document-title')
      document.querySelectorAll('[role=dialog]').forEach(d => { if (vis(d) && !name(d) && !d.getAttribute('aria-labelledby')) out.push('dialog-name') })
      return out })
    if (v.length) a11y.push(`${what}: ${v.slice(0, 3).join('; ')}${v.length > 3 ? ` (+${v.length - 3})` : ''}`)
  }
  rec('T9', 'Accessibility smoke (names, labels, alt, duplicate IDs, lang, title, dialog names) on shell, table, drawer, wizard and chart pages', [['Violations', a11y.length === 0, a11y.join(' | ')]])

  // ---- T10 Responsive screenshots at 1366, 1024 and 390 for 10 key screens
  if (!SKIP.has('T10')) {
    const OUT = path.join(ROOT, 'docs/screens-v1.6'); fs.mkdirSync(OUT, { recursive: true }); let n = 0; const hs = []
    const KEY = [['dashboard', '/dashboard'], ['consumers', '/consumers'], ['scada-live', '/scada/live'], ['trends', '/scada/trends?tags=LIT%20901'], ['alarms', '/alarms'], ['iwa', '/water-balance/iwa'], ['gis', '/gis'], ['settings-hub', '/settings'], ['thresholds', '/settings/thresholds'], ['calc-reference', '/settings/calculation-reference']]
    await signIn('SA')
    for (const w of [1366, 1024, 390]) { await p.setViewportSize({ width: w, height: w === 390 ? 844 : 768 })
      for (const [name, route] of KEY) { await go(route, 2200); if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) hs.push(`${name}@${w}`); await p.screenshot({ path: path.join(OUT, `${name}-${w}.png`) }); n++ } }
    rec('T10', 'Responsive: 10 key screens at 1366, 1024 and 390 saved to docs/screens-v1.6/', [['Screenshots', n === 30, String(n)], ['No sideways scroll', hs.length === 0, hs.join(', ')]])
  }

  rec('T0', 'No page errors during the tests', [['Page errors', errs.length === 0, errs.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'tests/out/tests-v16.json'), JSON.stringify({ run_at: new Date().toISOString(), results }, null, 1))
  console.log(`tests-v16: ${results.filter(r => r.pass).length}/${results.length} pass`); await b.close()
})().catch(e => { console.error(e); process.exit(1) })
