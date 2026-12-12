// Step 6 checks: water balance / NRW, MNF, loss events, tanks, alarms, rules (maker-checker), escalation, calibration, delivery log.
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
const errs = []
;(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}))
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close()
  const sa = await login(b, 'sa@demo.umpesl.in')
  for (const r of ['/water-balance', '/water-balance/web-m5-02', '/water-balance/web-m5-03', '/water-balance/mnf', '/water-balance/loss-events', '/water-balance/loss-events/web-m5-06', '/scada/web-m5-08', '/alarms', '/alarms/web-m6-02', '/alarms/web-m6-03', '/alarms/web-m6-04', '/settings/escalation', '/alarms/web-m6-06', '/settings/notification-log']) {
    await go(sa, r); if (await hscroll(sa)) ok(false, r + ' has horizontal scroll at 1280×800') }
  ok(true, 'all 14 step-6 screens open as SA (no horizontal scroll unless reported above)')
  await go(sa, '/water-balance'); let t = await text(sa)
  ok(/NRW overview – Jhansi/.test(t) && /DMA-03 Sipri Bazar/.test(t) && /33\.8 %/.test(t), 'NRW overview: DMA-03 Sipri Bazar 33.8 % (from volumes)')
  ok(/at ₹ 12\/kL/.test(t), 'loss value shown with the CA-14 cost rate')
  await sa.getByRole('button', { name: /DMA-03 Sipri Bazar/ }).first().click(); await sa.waitForTimeout(1200)
  ok(/web-m5-02\?dma=dma_jhs_03/.test(sa.url()) && /Non-revenue water/.test(await text(sa)), 'bar click opens the DMA IWA balance')
  await go(sa, '/water-balance/web-m5-02?dma=dma_jhs_11'); ok(/SIV unavailable/.test(await text(sa)), 'missing SIV shows “SIV unavailable”, not 0')
  await go(sa, '/water-balance/web-m5-02?dma=dma_jhs_14'); ok(/Balance check failed/.test(await text(sa)), 'negative NRW day shows “Balance check failed”')
  await go(sa, '/water-balance/web-m5-02?dma=dma_jhs_03'); await sa.getByRole('button', { name: 'v2' }).click(); await sa.waitForTimeout(300); ok(/old version is kept/.test(await text(sa)), 'late data: balance version v2 with the old version kept')
  await go(sa, '/water-balance/web-m5-03?dma=dma_jhs_01'); ok(/No inlet flow meter/.test(await text(sa)), 'unmetered sub-DMA is “not measurable” with reason')
  await go(sa, '/water-balance/mnf'); t = await text(sa); ok(/MNF \(last night\)\s*118/.test(t), 'MNF for DMA-03 = 118 m³/h')
  await go(sa, '/scada/web-m5-08'); t = await text(sa); ok(/OHT-09 Prem Nagar[\s\S]*?21 h 3\d min \(0\.9 d\)[\s\S]*?Alert < 24 h/.test(t), 'TP-38: OHT-09 270 m³ / 12.5 m³/h → 21.6 h (0.9 d) alert')
  ok(/OHT-12 Sipri[\s\S]*?— \(no figure\)/.test(t), 'filling tank shows no figure')
  // Viewer: NRW hidden in screens and API
  const vw = await login(b, 'vw@demo.umpesl.in'); await go(vw, '/water-balance'); ok(/403/.test(await vw.locator('body').innerText()), 'Viewer gets 403 on NRW overview')
  let r = await call(vw, '/admin/wms/balances'); ok(r.s === 200 && !('nrw_pct' in r.j) && r.j.data.every(x => !('nrw_pct' in x) && !('nrw' in x)) && 'siv' in r.j.data[0], 'API strips nrw_* for the Viewer (SRS-M5-007), SIV still shown')
  r = await call(vw, '/admin/wms/loss-events'); ok(r.s === 403, 'Viewer: loss events API 403')
  // Field engineer: view alarms only (AR-06)
  const fe = await login(b, 'fe.jhansi@demo.umpesl.in'); await go(fe, '/alarms/web-m6-02?id=ALM-JHS-2301')
  ok(await fe.getByRole('button', { name: 'Acknowledge' }).count() === 0 && /View only/.test(await text(fe)), 'FE sees alarm without Acknowledge (AR-06)')
  r = await call(fe, '/admin/wms/alarms/ALM-JHS-2301/acknowledge', 'POST', {}); ok(r.s === 403, 'FE acknowledge API → 403')
  r = await call(fe, '/admin/wms/alarms'); ok(r.j.data.every(a => a.dma_id === 'dma_jhs_03'), 'FE scoped to DMA-03 alarms only')
  // Bareilly admin isolation
  const brl = await login(b, 'ua.bareilly@demo.umpesl.in'); r = await call(brl, '/admin/wms/alarms?ulb=ulb_jhs'); ok(r.j.data.length > 0 && r.j.data.every(a => a.ulb_id === 'ulb_brl'), 'Bareilly admin cannot list Jhansi alarms')
  r = await call(brl, '/admin/wms/alarms/ALM-JHS-2301'); ok(r.s === 403, 'Bareilly admin 403 on a Jhansi alarm')
  r = await call(brl, '/admin/wms/escalation-matrix', 'PUT', { ulb_id: 'ulb_jhs', data: [] }); ok(r.s === 403, 'Bareilly admin cannot edit Jhansi escalation')
  // CR: acknowledge + close rules
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); await go(cr, '/alarms/web-m6-02?id=ALM-JHS-2301')
  await cr.getByRole('button', { name: 'Acknowledge' }).first().click(); await cr.locator('.card input.inp').first().fill('Crew sent'); await cr.locator('.card').getByRole('button', { name: 'Acknowledge' }).click(); await cr.waitForTimeout(900)
  t = await text(cr); ok(/Acknowledged/.test(t) && /Crew sent/.test(t), 'CR acknowledges with a note; timeline updated')
  await cr.getByRole('button', { name: 'Close' }).first().click(); await cr.waitForTimeout(200); ok(/condition is still present/i.test(await text(cr)), 'close warns: condition still present')
  await cr.locator('.card input.inp').first().fill('test'); await cr.getByRole('button', { name: 'Close alarm' }).click(); await cr.waitForTimeout(800); ok(/cannot close/.test(await text(cr)), 'close refused while the condition persists (409)')
  await go(cr, '/alarms/web-m6-02?id=ALM-JHS-2281'); await cr.getByRole('button', { name: 'Close' }).first().click(); await cr.getByRole('button', { name: 'Close alarm' }).click(); await cr.waitForTimeout(700)
  ok(/Add a closing note/.test(await text(cr)), 'closing needs a note')
  await cr.locator('.card input.inp').first().fill('Pump reset, running'); await cr.getByRole('button', { name: 'Close alarm' }).click(); await cr.waitForTimeout(900); ok(/Closed/.test(await cr.locator('.p > .ph').innerText()), 'cleared alarm closes')
  await go(cr, '/alarms'); await cr.getByLabel('Select ALM-JHS-2276').check(); await cr.getByLabel('Select ALM-JHS-2271').check(); await cr.getByRole('button', { name: /Acknowledge selected \(2\)/ }).click(); await cr.waitForTimeout(1500)
  r = await call(cr, '/admin/wms/alarms'); ok(['ALM-JHS-2276', 'ALM-JHS-2271'].every(id => r.j.data.find(a => a.id === id).state === 'acknowledged'), 'bulk acknowledge 2 alarms')
  // CR: loss event lifecycle
  await go(cr, '/water-balance/loss-events'); await cr.getByRole('button', { name: 'New loss event' }).click(); await cr.waitForTimeout(400)
  await cr.getByLabel('Excess flow (m³/h)').fill('12'); await cr.getByRole('button', { name: 'Record event' }).click(); await cr.waitForTimeout(1500)
  ok(/web-m5-06\?id=LE-JHS-0413/.test(cr.url()), 'CR records a new loss event → detail page')
  await cr.getByRole('button', { name: 'Close event' }).first().click(); await cr.locator('.card input.inp').first().fill('Joint replaced on P-03-118'); await cr.locator('.card').getByRole('button', { name: 'Close event' }).click(); await cr.waitForTimeout(900)
  t = await text(cr); ok(/Closed/.test(t) && /lost volume \d+ m³ recorded/.test(t), 'closing records the lost volume (F-16)')
  // UA: rule change → pending → approval by SA → new version
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in'); await go(ua, '/alarms/web-m6-04?id=AR-JHS-P05')
  const before = await ua.locator('div[aria-live=polite]').innerText(); await ua.getByLabel('Limit (m)').fill('2.0'); await ua.waitForTimeout(300); const after = await ua.locator('div[aria-live=polite]').innerText()
  ok(before !== after, `rule preview recounts on limit change (${before.match(/\d+ alarm/)} → ${after.match(/\d+ alarm/)})`)
  await ua.getByLabel('Limit (m)').fill('abc'); await ua.getByRole('button', { name: 'Submit for approval' }).click(); await ua.waitForTimeout(600); ok(/Enter a limit/.test(await text(ua)), 'invalid limit refused')
  await ua.getByLabel('Limit (m)').fill('2.8'); await ua.getByRole('button', { name: 'Submit for approval' }).click(); await ua.waitForTimeout(1200)
  r = await call(ua, '/admin/wms/alarm-rules/AR-JHS-P05'); ok(r.j.state === 'pending' && /alarms\/web-m6-03/.test(ua.url()), 'rule change submitted (202) and rule shows “Change pending”')
  const apr = r.j.pending_request; r = await call(ua, `/admin/approval-requests/${apr}/approve`, 'POST', {}); ok(r.s === 403, 'maker cannot approve own rule change')
  r = await call(ua, '/admin/wms/alarm-rules/AR-JHS-P05', 'PUT', { params: { limit: 2.5 } }); ok(r.s === 409, 'second change blocked while one is pending')
  const sa2 = await login(b, 'sa@demo.umpesl.in'); r = await call(sa2, `/admin/approval-requests/${apr}/approve`, 'POST', { comment: 'ok' })
  r = await call(sa2, '/admin/wms/alarm-rules/AR-JHS-P05'); ok(r.j.state === 'active' && r.j.params.limit === 2.8 && r.j.history.length === 1, `approved rule active at 2.8 m as v${r.j.version}`)
  r = await call(sa2, '/admin/approval-requests/APR-2026-0412/approve', 'POST', { comment: 'seeded' }); r = await call(sa2, '/admin/wms/alarm-rules/AR-JHS-014'); ok(r.j.params.limit === 2.5 && r.j.version === 4, 'seeded APR-2026-0412 approval applies 3.0 → 2.5 m (v4)')
  // escalation matrix validation + calibration maker-checker + delivery log
  r = await call(sa2, '/admin/wms/escalation-matrix'); const m = r.j.data; m[0].levels[1].after_min = 90; r = await call(sa2, '/admin/wms/escalation-matrix', 'PUT', { ulb_id: 'ulb_jhs', data: m }); ok(r.s === 400, 'escalation levels must rise in time')
  await go(sa2, '/alarms/web-m6-06'); await sa2.locator('tbody tr').first().click(); await sa2.waitForTimeout(400); await sa2.getByLabel('Certificate number').fill('NABL-CC-2026-1182'); await sa2.getByRole('button', { name: 'Submit for approval' }).click(); await sa2.waitForTimeout(1200)
  ok(/Waiting for approval/.test(await text(sa2)), 'calibration recorded → waiting for approval')
  await go(sa2, '/settings/notification-log'); t = await text(sa2); ok(/Not sent · SMS provider off/.test(t) && /escalation/.test(t), 'delivery log shows escalations and SMS off rows')
  for (const p of [sa, vw, fe, brl, cr, ua, sa2]) errs.push(...p.errs)
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''))
  console.log(out.join('\n')); await b.close()
})()
