// Step 8 checks: operator app APP-OP-01..20 (later: consumer app, portal, print sheets).
const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
let CTX; async function login(b, email) { const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada|alarms/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) } return p }
const call = (p, path, method = 'GET', body) => p.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }, [path, method, body]);
const go = async (p, r, w = 1500) => { await p.goto(base + r); await p.waitForTimeout(w) }
const pages = []
const text = p => p.locator('[data-screen-id]').first().innerText().catch(() => '')
const appText = p => p.locator('.phn').first().innerText().catch(() => '')
;(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}))
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close()
  // ---------------- operator app as FE
  const fe = await login(b, 'fe.jhansi@demo.umpesl.in'); pages.push(fe)
  const OP = ['02', '03', '04?id=ALM-JHS-2301', '05', '06?site=TW3', '07?tag=PIT%20301', '08', '09', '10', '11?id=CMP-JHS-0821', '12', '13', '14', '15', '16', '17', '18', '19?id=WO-JHS-0031', '20?id=WO-JHS-0031']
  let bad = []; for (const r of OP) { await go(fe, '/m/operator/' + r, 1200); const t = await appText(fe); if (!t || /Couldn’t load|outside your scope|403/.test(t)) bad.push(r); if (await fe.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) bad.push(r + ' (hscroll)') }
  ok(bad.length === 0, `all operator screens render for FE${bad.length ? ': ' + bad.join(', ') : ''}`)
  const small = await fe.evaluate(() => [...document.querySelectorAll('.phn .btn, .phn-tb a')].filter(e => e.getBoundingClientRect().height && e.getBoundingClientRect().height < 43.5).length); ok(small === 0, 'app buttons and tabs are ≥ 44 px tall' + (small ? ` (${small} smaller)` : ''))
  let r = await call(fe, '/admin/wms/app/home'); let t; ok(r.s === 200 && r.j.alarms.top && !/TW-04/.test(r.j.alarms.top.rule), 'FE home shows only DMA-03 alarms')
  r = await call(fe, '/admin/wms/alarms/ALM-JHS-2301/acknowledge', 'POST', { note: 'x' }); ok(r.s === 403 && /AR-06/.test(r.j.message), 'FE cannot acknowledge alarms (AR-06)')
  await go(fe, '/m/operator/06?site=TW3'); ok(await fe.getByRole('button', { name: /^(start|stop|open|close)\b/i }).count() === 0 && /does not start or stop pumps/.test(await appText(fe)), 'site live view has no control buttons (SEC-01)')
  // fault report through the UI
  await go(fe, '/m/operator/09'); await fe.getByLabel('Asset or site').selectOption({ index: 1 }); await fe.getByLabel('Fault type').selectOption('Leak'); await fe.getByLabel('What did you see?').fill('Water seeping near chamber')
  await fe.getByRole('button', { name: 'Send report' }).click(); await fe.waitForTimeout(600); ok(/Add at least one photo/.test(await appText(fe)), 'fault report needs a photo')
  await fe.getByRole('button', { name: '+ Photo' }).click(); await fe.getByRole('button', { name: 'Send report' }).click(); await fe.waitForTimeout(1000)
  r = await call(fe, '/admin/wms/faults'); const f1 = (r.j.data || []).find(x => /seeping/.test(x.note)); ok(!!f1 && /\/m\/operator\/02/.test(fe.url()), 'fault sent online and appears in the control-room intake' + (f1 ? ' (' + f1.id + ')' : ''))
  // offline queue: two faults captured offline, replayed once each (device_id idempotent)
  await go(fe, '/m/operator/14'); await fe.getByRole('switch', { name: /Simulate no network/ }).click(); await fe.waitForTimeout(500); ok(/Offline ·/.test(await appText(fe)), 'offline banner shows')
  await go(fe, '/m/operator/09'); await fe.getByLabel('Asset or site').selectOption({ index: 1 }); await fe.getByLabel('Fault type').selectOption('Burst'); await fe.getByLabel('What did you see?').fill('Offline burst report one'); await fe.getByRole('button', { name: '+ Photo' }).click(); await fe.getByRole('button', { name: 'Save on phone' }).click(); await fe.waitForTimeout(800)
  await go(fe, '/m/operator/11?id=CMP-JHS-0821'); await fe.getByLabel('Update note').fill('Valve opened, supply restored'); await fe.getByRole('button', { name: 'Mark resolved' }).click(); await fe.waitForTimeout(800)
  await go(fe, '/m/operator/14'); t = await appText(fe); ok(/2 items waiting/.test(t), 'two items queued while offline')
  r = await call(fe, '/admin/wms/complaints/CMP-JHS-0821'); ok((r.j.complaint || r.j).status !== 'resolved', 'nothing sent while offline')
  const q = await fe.evaluate(() => JSON.parse(localStorage.getItem('wms-op-queue') || '[]'))
  await fe.getByRole('switch', { name: /tap to reconnect/ }).click(); await fe.waitForTimeout(400); await fe.getByRole('button', { name: 'Sync now' }).click(); await fe.waitForTimeout(1500)
  t = await appText(fe); ok(/0 items waiting/.test(t), 'sync empties the queue')
  r = await call(fe, '/admin/wms/complaints/CMP-JHS-0821'); ok((r.j.complaint || r.j).status === 'resolved', 'queued complaint update applied on sync')
  const qf = q.find(x => x.kind === 'fault'); r = await call(fe, qf.path, 'POST', qf.body); ok(r.j.duplicate === true, 'replaying the same device_id does not create a second fault')
  // manual reading, payment
  r = await call(fe, '/admin/wms/meters/70B3D5E75E01A410/manual-readings', 'POST', { value: 99999, read_at: new Date(Date.now() - 9e9).toISOString(), reason: 'Meter not reporting', photo: 'x.jpg' }); ok(r.s === 202, 'manual reading goes to approval (202)')
  r = await call(fe, '/admin/wms/bills?state=unpaid&limit=1'); const bill = r.j.data[0]
  r = await call(fe, `/admin/wms/bills/${bill.id}/payments`, 'POST', { amount: 10, date: '2026-12-09', mode: 'Cash', ref: 'RCT-T8-1' }); ok(r.s === 201, 'FE records a field payment')
  // work order execution
  await go(fe, '/m/operator/20?id=WO-JHS-0031'); await fe.getByRole('button', { name: 'Mark done' }).click(); await fe.waitForTimeout(800)
  r = await call(fe, '/admin/wms/work-orders/WO-JHS-0031'); ok(r.j.status === 'in_progress', 'WO cannot complete with open checklist')
  for (const c of r.j.checklist.filter(x => !x.done)) { await fe.getByLabel(c.item).check(); await fe.waitForTimeout(500) }
  await fe.getByRole('button', { name: 'Capture' }).click(); await fe.waitForTimeout(400); await fe.getByRole('button', { name: 'Take', exact: true }).first().click(); await fe.waitForTimeout(400); await fe.getByRole('button', { name: 'Take', exact: true }).first().click(); await fe.waitForTimeout(400)
  await fe.getByRole('button', { name: 'Mark done' }).click(); await fe.waitForTimeout(1000); r = await call(fe, '/admin/wms/work-orders/WO-JHS-0031'); ok(r.j.status === 'done', 'FE completes WO with checklist, photos and GPS')
  r = await call(fe, '/admin/wms/work-orders/WO-JHS-0025'); ok(r.s === 403, 'FE cannot open a WO assigned to someone else')
  // ---------------- CR acknowledges in the app
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); pages.push(cr)
  await go(cr, '/m/operator/04?id=ALM-JHS-2301'); await cr.getByLabel('Comment').fill('FE sent'); await cr.getByRole('button', { name: 'Acknowledge' }).click(); await cr.waitForTimeout(800)
  r = await call(cr, '/admin/wms/alarms/ALM-JHS-2301'); ok(!!r.j.ack_at, 'CR acknowledges an alarm from the app')

  // ---------------- consumer app (Hindi default after language choice, OTP preview)
  const cn = await CTX.newPage(); cn.errs = []; cn.on('pageerror', e => cn.errs.push('PAGEERR ' + e.message)); cn.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) cn.errs.push('CONSOLE ' + m.text()) }); pages.push(cn)
  await go(cn, '/m/consumer/01'); await cn.getByRole('radio', { name: /हिन्दी/ }).click(); await cn.waitForTimeout(300); ok(/अपनी भाषा चुनें/.test(await appText(cn)), 'consumer welcome switches to Hindi')
  await cn.getByRole('button', { name: 'आगे बढ़ें' }).click(); await cn.waitForTimeout(800); await cn.getByRole('button', { name: 'ओटीपी पाएँ' }).click(); await cn.waitForTimeout(1200)
  ok(/\/m\/consumer\/03/.test(cn.url()) && /पूर्वावलोकन मोड/.test(await appText(cn)), 'SMS off → OTP preview mode (APP-CN-03)')
  await cn.locator('input[autocomplete=one-time-code]').fill('111111'); await cn.getByRole('button', { name: 'सत्यापित करें' }).click(); await cn.waitForTimeout(800); ok(/wrong|expired/i.test(await appText(cn)), 'wrong OTP rejected')
  await cn.locator('input[autocomplete=one-time-code]').fill('123456'); await cn.getByRole('button', { name: 'सत्यापित करें' }).click(); await cn.waitForTimeout(1200); ok(/\/m\/consumer\/04/.test(cn.url()), 'two connections → connection picker')
  const CN = ['04', '05', '06', '07', '08', '09', '10', '11', '12', '12?id=CMP-JHS-0821', '13', '14', '15', '16', '17', '18']
  bad = []; for (const r of CN) { await go(cn, '/m/consumer/' + r, 1200); const t = await appText(cn); if (!t || /Couldn’t load|403|Sign in with your mobile/.test(t)) bad.push(r); if (await cn.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) bad.push(r + ' (hscroll)') }
  ok(bad.length === 0, `all consumer screens render${bad.length ? ': ' + bad.join(', ') : ''}`)
  await go(cn, '/m/consumer/05'); t = await appText(cn); ok(/डेटा तक/.test(t) && /लाइव नहीं/.test(t) && !/\blive\b/i.test(t.replace(/लाइव/g, '')), 'home shows the data date and says it is not live')
  let cr2 = await call(cn, '/consumer/v1/connections/JHS%2F05%2F007781/usage', 'GET'); ok(cr2.s === 401 || cr2.s === 403, 'consumer cannot read another person’s connection')
  const cnCall = (path, method = 'GET', body) => cn.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-cn-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json() } catch { } return { s: r.status, j } }, [path, method, body])
  r = await cnCall('/consumer/v1/connections/JHS%2F05%2F007781/usage'); ok(r.s === 403, 'consumer token is limited to own connections (403)')
  await go(cn, '/m/consumer/11'); await cn.getByLabel('समस्या क्या है?').selectOption('Leakage'); await cn.locator('.phn select').nth(1).selectOption({ index: 1 }); await cn.getByLabel('विस्तार से लिखें').fill('Pipe leaking at the gate')
  await cn.getByRole('button', { name: 'जमा करें' }).click(); await cn.waitForTimeout(800); ok(/photo/i.test(await appText(cn)), 'leakage complaint needs a photo (SLA setting)')
  await cn.getByRole('button', { name: /फ़ोटो/ }).click(); await cn.getByRole('button', { name: 'जमा करें' }).click(); await cn.waitForTimeout(1200); const newId = (cn.url().match(/id=(CMP-JHS-\d+)/) || [])[1]
  ok(!!newId, 'consumer raises a complaint and lands on its timeline' + (newId ? ' (' + newId + ')' : ''))
  await go(cr, '/complaints', 800); r = await call(cr, '/admin/wms/complaints/' + newId); ok(r.s === 200 && (r.j.complaint || r.j).channel === 'App', 'new app complaint is visible to the control room')
  r = await cnCall('/consumer/v1/bills/BL-JHS-2611-004512'); ok(r.s === 200 && r.j.online_payment === false, 'bill detail loads; no online payment')
  await go(cn, '/m/consumer/17'); await cn.getByRole('radio', { name: 'English' }).click(); await cn.waitForTimeout(300); ok(/Language/.test(await appText(cn)), 'language switch to English from the profile')
  await go(cn, '/print/web-m3-15?bill=BL-JHS-2611-004512'); ok(/Water Bill/.test(await cn.locator('[data-screen-id]').first().innerText().catch(() => '')), 'bill PDF preview opens for the consumer')
  // ---------------- portal
  await go(cn, '/portal'); ok(/Water services in your city/.test(await text(cn)), 'portal home renders (Jhansi, Expansion on)')
  await cn.evaluate(() => localStorage.setItem('wms-ptl-ulb', 'ulb_fkb')); await go(cn, '/portal'); ok(/not open for this city/.test(await text(cn)), 'portal closed for Farrukhabad (ULB not data-live)')
  await cn.evaluate(() => localStorage.setItem('wms-ptl-ulb', 'ulb_jhs'))
  const PT = ['/portal/outage-board-and-announcements', '/portal/supply-timings', '/portal/public-water-quality-approved-values-vs-is-10500', '/portal/lodge-a-complaint-signed-in-by-default', '/portal/track-complaint-by-id', '/portal/mobile-otp-sign-in-preview-until-sms-live', '/portal/my-consumption', '/portal/billing-history-and-bill-pdf', '/portal/information-pages-about-how-to-apply-faqs-contac', '/portal/accessibility-statement-and-privacy-notice']
  bad = []; for (const r of PT) { await go(cn, r, 1200); const t = await text(cn); if (!t || /Couldn’t load|not open/.test(t)) bad.push(r); if (await cn.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) bad.push(r + ' (hscroll)') }
  ok(bad.length === 0, `all portal pages render${bad.length ? ': ' + bad.join(', ') : ''}`)
  await go(cn, '/portal/track-complaint-by-id?id=CMP-JHS-0821'); t = await text(cn); ok(/CMP-JHS-0821/.test(t) && !/Ramesh|Rakesh|Amit/.test(t), 'public tracking shows status without personal names')
  await cn.getByRole('button', { name: /Change language/ }).click(); await cn.waitForTimeout(300); ok(/शिकायत आईडी से स्थिति/.test(await text(cn)), 'portal switches to Hindi')
  await cn.getByRole('button', { name: /Change language/ }).click()
  // ---------------- print sheets
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in'); pages.push(ua)
  bad = []; for (const r of ['13', '14', '15', '16', '17', '18', '19']) { await go(ua, '/print/web-m8-' + r, 1500); const t = await text(ua); if (!/Generated by UMPESL WMS/.test(t)) bad.push(r) }
  ok(bad.length === 0, `all 7 report previews render for UA${bad.length ? ': ' + bad.join(', ') : ''}`)
  await go(ua, '/print/web-m8-18'); ok(/Placeholder layout/.test(await text(ua)), 'RPT-06 marked as placeholder')
  // ---------------- roles without the app
  const vw = await login(b, 'vw@demo.umpesl.in'); pages.push(vw)
  await go(vw, '/m/operator/02'); ok(/403/.test(await appText(vw)), 'Viewer gets 403 in the operator app')
  const errs = pages.flatMap(p => p.errs).filter(e => !/ServiceWorker/.test(e)); ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ').slice(0, 400) : ''))
  console.log(out.join('\n')); await b.close()
})()
