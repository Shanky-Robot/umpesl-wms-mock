// Step 7 checks (part B): ULB/executive/billing/water-quality dashboards, reports, exports, open API, system health, energy, portal content.
const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
let CTX; async function login(b, email) { const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada|alarms/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) } return p }
const call = (p, path, method = 'GET', body) => p.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }, [path, method, body]);
const go = async (p, r, w = 1500) => { await p.goto(base + r); await p.waitForTimeout(w) }
const text = p => p.locator('[data-screen-id]').first().innerText().catch(() => '')
const hscroll = p => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
const pages = []
;(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}))
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close()
  const sa = await login(b, 'sa@demo.umpesl.in'); pages.push(sa)
  const R = ['/dashboard', '/dashboard/web-m8-06', '/dashboard/executive', '/billing/web-m8-12', '/settings/system-health', '/reports', '/reports/web-m8-04', '/exports', '/settings/open-api', '/reports/web-m8-11', '/settings/portal-content', '/energy', '/energy/web-en-03', '/energy/web-en-04', '/energy/web-en-05']
  let bad = []; for (const r of R) { await go(sa, r); const t = await text(sa); if (!t || /Couldn’t load/.test(t)) bad.push(r); if (await hscroll(sa)) bad.push(r + ' (hscroll)') }
  ok(bad.length === 0, `all 15 step-7b screens render as SA, no horizontal scroll${bad.length ? ': ' + bad.join(', ') : ''}`)
  await go(sa, '/dashboard'); let t = await text(sa)
  ok(/Jhansi – ULB dashboard/.test(t) && /42\.6/.test(t) && /NRW \(7 days\)/.test(t), 'ULB dashboard: supply 42.6 MLD and NRW tile')
  await sa.getByRole('button', { name: /Open complaints/ }).click(); await sa.waitForTimeout(800); ok(/\/complaints$/.test(sa.url()), 'complaints tile opens the complaint list')
  let r = await call(sa, '/admin/wms/dashboard/executive'); ok(r.j.rows.length === 5 && r.j.rows[0].live, 'executive: 5 pilot ULBs, Jhansi live')
  r = await call(sa, '/admin/wms/report-runs', 'POST', { code: 'RPT-01' }); ok(r.s === 201 && r.j.run.status === 'done', 'Run now creates a report run')
  r = await call(sa, '/admin/wms/report-runs', 'POST', { code: 'RPT-06' }); ok(r.s === 409, 'UPJN placeholder cannot run')
  r = await call(sa, '/admin/wms/exports', 'POST', { full: true }); ok(r.s === 202 && r.j.export.format === 'ZIP', 'SA starts a full ULB export')
  r = await call(sa, '/admin/wms/open-api', 'POST', { name: 'Test client', rate: 30 }); ok(r.s === 201 && r.j.key && r.j.client.key_last4 === r.j.key.slice(-4), 'new API client: key shown once, last 4 stored')
  r = await call(sa, '/admin/wms/open-api', 'POST', { name: 'Bad', rate: 9999 }); ok(r.s === 400, 'rate limit validated')
  r = await call(sa, '/admin/wms/portal-content/PC-JHS-0013/submit', 'POST', {}); const apr = r.j.approval_request?.id; ok(r.s === 202, 'portal draft submitted for approval')
  // UA
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in'); pages.push(ua)
  r = await call(ua, '/admin/wms/exports', 'POST', { full: true }); ok(r.s === 403, 'UA cannot run a full ULB export (TP-47)')
  r = await call(ua, '/admin/wms/exports', 'POST', { source: 'Consumers', format: 'CSV' }); ok(r.s === 202 && r.j.export.masked === false, 'UA export not masked')
  r = await call(ua, '/admin/wms/system-health'); ok(r.s === 403, 'UA: system health 403')
  r = await call(ua, '/admin/wms/open-api', 'POST', { name: 'x', rate: 10 }); ok(r.s === 403, 'UA cannot create API clients')
  r = await call(ua, `/admin/approval-requests/${apr}/approve`, 'POST', { comment: 'ok' }); r = await call(ua, '/admin/wms/portal-content'); ok(r.j.data.find(p => p.id === 'PC-JHS-0013').status === 'published', 'UA approves portal item → published')
  // CR: masked export
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); pages.push(cr)
  r = await call(cr, '/admin/wms/exports', 'POST', { source: 'Consumers' }); ok(r.s === 202 && r.j.export.masked === true, 'CR export is masked (personal data)')
  r = await call(cr, '/admin/wms/exports'); ok(r.j.data.every(e => e.by_id === 'usr_cr_jhs'), 'CR sees only own exports')
  // VW: no NRW
  const vw = await login(b, 'vw@demo.umpesl.in'); pages.push(vw)
  await go(vw, '/dashboard'); t = await text(vw); ok(!/NRW/.test(t) && /Open alarms/.test(t), 'Viewer dashboard has no NRW tile')
  r = await call(vw, '/admin/wms/dashboard/ulb'); ok(r.j.nrw === null && r.j.nrw_hidden, 'Viewer: dashboard API strips NRW')
  r = await call(vw, '/admin/wms/reports'); ok(!r.j.data.some(x => x.nrw), 'Viewer: NRW reports hidden')
  r = await call(vw, '/admin/wms/exports', 'POST', { source: 'Consumers' }); ok(r.s === 403, 'Viewer has no export right')
  // SUP: system health only
  const sup = await login(b, 'sup@demo.umpesl.in'); pages.push(sup)
  r = await call(sup, '/admin/wms/system-health'); ok(r.s === 200 && r.j.components.length > 5, 'Cidroy support sees system health')
  r = await call(sup, '/admin/wms/dashboard/ulb'); ok(r.s === 200 && r.j.ulb_id === 'ulb_jhs', 'Support lands on the Jhansi dashboard (dash:V, ticket scope)')
  // Bareilly: own ULB only, Expansion off
  const brl = await login(b, 'ua.bareilly@demo.umpesl.in'); pages.push(brl)
  await call(brl, '/__mock/project', 'POST', { id: 'prj_ump', exp: false }) // EXP is project-wide now (CA-07)
  r = await call(brl, '/admin/wms/dashboard/executive'); ok(r.j.rows.length === 1 && r.j.rows[0].name === 'Bareilly' && !r.j.any_expansion, 'Bareilly: executive shows own ULB only, Expansion off')
  r = await call(brl, '/admin/wms/dashboard/ulb?ulb=ulb_jhs'); ok(r.j.ulb_id === 'ulb_brl', 'Bareilly cannot switch the dashboard to Jhansi')
  await go(brl, '/energy'); ok(/Phase 1 Expansion and are off/.test(await text(brl)), 'energy shows Expansion-off banner for Bareilly')
  await call(brl, '/__mock/project', 'POST', { id: 'prj_ump', exp: true })
  const errs = pages.flatMap(p => p.errs); ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ').slice(0, 400) : ''))
  console.log(out.join('\n')); await b.close()
})()
