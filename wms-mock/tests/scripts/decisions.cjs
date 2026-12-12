// Step 6 checks: water balance / NRW, MNF, loss events, tanks, alarms, rules (maker-checker), escalation, calibration, delivery log.
const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
let CTX; async function login(b, email) { const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada|alarms/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) } return p }
const call = (p, path, method = 'GET', body) => p.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }, [path, method, body]);
const go = async (p, r, w = 1500) => { await p.goto(base + r); await p.waitForTimeout(w) }
// Decisions of 12-12-2026: approval expiry (OP-14), PA publishes (OP-17), Platform Admin vs Project Admin (OP-39).
;(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})); const errs = []
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close()
  // default 72 h on a new request
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in')
  let r = await call(ua, '/admin/wms/alarm-rules/AR-JHS-P05', 'PUT', { params: { limit: 2.7 } }); const id1 = r.j.approval_request.id
  r = await call(ua, '/admin/approval-requests?status=all&limit=200'); let a = r.j.data.find(x => x.id === id1)
  ok(Math.round((Date.parse(a.expires_at) - Date.parse(a.created_at)) / 3600e3) === 72, 'new request expires 72 h after submission by default')
  // maker sets a custom date; non-maker non-admin cannot
  const until = new Date(Date.parse(a.created_at) + 5 * 86400e3).toISOString(); r = await call(ua, `/admin/approval-requests/${id1}/expiry`, 'PUT', { until })
  ok(r.s === 200 && r.j.approval_request.expires_at === until, 'maker sets a custom expiry date')
  r = await call(ua, `/admin/approval-requests/${id1}/expiry`, 'PUT', { hours: 24 * 40 }); ok(r.s === 400, 'expiry more than 30 days ahead refused')
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); r = await call(cr, `/admin/approval-requests/${id1}/expiry`, 'PUT', { hours: 10 }); ok(r.s === 403, 'CR (not maker, not admin) cannot change expiry')
  r = await call(cr, '/admin/approval-settings', 'PUT', { expiry_hours: 10 }); ok(r.s === 403, 'CR cannot change the default expiry')
  // PA sets default 48 h; UI shows it
  const pa = await login(b, 'pa@demo.umpesl.in'); r = await call(pa, '/admin/approval-settings', 'PUT', { expiry_hours: 0 }); ok(r.s === 400, 'default expiry must be 1–720 h')
  await go(pa, '/approvals'); await pa.getByRole('button', { name: /Default expiry: 72 h/ }).click(); await pa.getByLabel('Default expiry (hours)').fill('48'); await pa.getByRole('button', { name: 'Save', exact: true }).click(); await pa.waitForTimeout(800)
  ok(await pa.getByRole('button', { name: /Default expiry: 48 h/ }).count() === 1, 'PA sets the default expiry to 48 h in the Approval inbox')
  const ua2 = await login(b, 'ua.jhansi@demo.umpesl.in'); r = await call(ua2, '/admin/wms/alarm-rules/AR-JHS-P06', 'PUT', { params: { limit: 2.6 } }); const id2 = r.j.approval_request.id
  r = await call(ua2, '/admin/approval-requests?status=all&limit=200'); a = r.j.data.find(x => x.id === id2); ok(Math.round((Date.parse(a.expires_at) - Date.parse(a.created_at)) / 3600e3) === 48, 'next request uses the 48 h default')
  // PA changes one request's expiry in the drawer by duration
  const pa2 = await login(b, 'pa@demo.umpesl.in'); await go(pa2, '/approvals'); await pa2.getByText(a.title).click(); await pa2.waitForTimeout(400)
  await pa2.getByRole('button', { name: 'Change expiry' }).click(); await pa2.getByLabel('Expiry in hours').fill('6'); await pa2.getByRole('button', { name: 'Save expiry' }).click(); await pa2.waitForTimeout(800)
  ok(/custom 6 h/.test(await pa2.locator('[role=dialog]').innerText()), 'PA gives one request a custom 6 h expiry')
  await pa2.keyboard.press('Escape')
  // move the mock clock 7 h: the 6 h request expires, approve → 409
  await call(pa2, '/__mock/flags', 'POST', { clock_offset_min: 7 * 60 }); r = await call(pa2, `/admin/approval-requests/${id2}/approve`, 'POST', {})
  ok(r.s === 409 && /expired/.test(r.j.message), 'expired request cannot be approved (409)')
  r = await call(pa2, '/admin/approval-requests?status=all&limit=200'); ok(r.j.data.find(x => x.id === id2).status === 'expired', 'request shows as Expired')
  await call(pa2, '/__mock/flags', 'POST', { clock_offset_min: 0 })
  // PA publishes P&ID (OP-17)
  r = await call(pa2, '/admin/wms/scada-pages/D-TW3/publish', 'POST', { force: true }); ok(r.s < 300, `PA can publish a P&ID (HTTP ${r.s})`)
  // Platform Admin vs Project Admin (OP-39)
  r = await call(pa2, '/admin/tenancy/tenants'); ok(r.j.data.length === 1 && r.j.data[0].id === 'prj_ump', 'PA sees only its own Project')
  r = await call(pa2, '/admin/tenancy/tenants/drafts/prj_pur'); ok(r.s === 403, 'PA 403 on another Project')
  r = await call(pa2, '/admin/invitations', 'POST', { email: 'new.pa@umpesl.example', name: 'New PA', mobile: '9811100001', role: 'PA', scope: ['prj_ump'], valid_days: 7 }); ok(r.s === 403, 'PA cannot add a Project Admin')
  r = await call(pa2, '/admin/invitations', 'POST', { email: 'new.de@umpesl.example', name: 'New DE', mobile: '9811100002', role: 'DE', scope: ['ulb_jhs'], valid_days: 7 }); ok(r.s === 201, 'PA can invite other roles in its Project')
  r = await call(pa2, '/admin/wms/nrw-target', 'PUT', { ulb: 'ulb_jhs', target: 18 }); ok(r.s === 200, 'PA sets the NRW target (same as SA inside the Project)')
  r = await call(pa2, '/admin/wms/alarms/ALM-JHS-2301/acknowledge', 'POST', {}); ok(r.s === 200, 'PA acknowledges an alarm')
  const sa = await login(b, 'sa@demo.umpesl.in'); r = await call(sa, '/admin/tenancy/tenants'); ok(r.j.data.length === 4, 'SA (Platform Admin) sees all 4 Projects')
  r = await call(sa, '/admin/invitations', 'POST', { email: 'new.pa@umpesl.example', name: 'New PA', mobile: '9811100001', role: 'PA', scope: ['prj_ump'], valid_days: 7 }); ok(r.s === 201, 'SA adds a Project Admin')
  r = await call(sa, '/admin/wms/team/usr_pa/suspend', 'POST', {}); ok(r.s === 200, 'SA can suspend a Project Admin')
  r = await call(pa2, '/admin/wms/team/usr_pa/reactivate', 'POST', {}).catch(() => ({ s: 0 }))
  for (const p of [ua, cr, pa, ua2, pa2, sa]) errs.push(...p.errs); ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''))
  console.log(out.join('\n')); await b.close()
})()
