// Step 7 checks (part A): complaints, SLA (maker-checker), service requests, outage notices, field faults, assets, work orders (EXP).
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
const errs = []; const pages = []
;(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}))
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close()
  // ---------------------------------------------------------------- UA Jhansi
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in'); pages.push(ua)
  const R = ['/complaints', '/complaints/web-m7-04', '/complaints/web-m7-05', '/service-requests', '/complaints/web-m7-07', '/settings/complaint-slas', '/complaints/web-m7-09', '/assets', '/assets/web-m7-02', '/work-orders', '/work-orders/web-m7-11', '/settings/work-order-types', '/work-orders/web-m7-13', '/work-orders/web-m7-14', '/work-orders/web-m7-15']
  let bad = []; for (const r of R) { await go(ua, r); const t = await text(ua); if (!t || /Couldn’t load|NOT_FOUND/.test(t)) bad.push(r); if (await hscroll(ua)) bad.push(r + ' (hscroll)') }
  ok(bad.length === 0, `all 15 WEB-M7 screens render data as UA, no horizontal scroll${bad.length ? ': ' + bad.join(', ') : ''}`)
  await go(ua, '/complaints'); let t = await text(ua)
  ok(/Jhansi · 46 open/.test(t), 'complaint list: Jhansi 46 open (v1.2 count)')
  ok(/Over SLA/.test(t) && /left|over/.test(t), 'SLA column shows time left / over in text')
  let r = await call(ua, '/admin/wms/complaints/CMP-JHS-0821'); ok(r.s === 200 && r.j.consumer.name && !r.j.consumer.masked && /^\d{10}$/.test(r.j.consumer.mobile), 'UA sees consumer name and mobile in clear')
  ok(r.j.linked.includes('ALM-JHS-2301') && r.j.linked.includes('LE-JHS-0412'), 'CMP-JHS-0821 linked to ALM-JHS-2301 and LE-JHS-0412')
  // new complaint via UI
  await go(ua, '/complaints/web-m7-05'); await ua.getByPlaceholder('e.g. JHS/03/004601').fill('JHS/03/004512'); await ua.getByRole('button', { name: 'Find' }).click(); await ua.waitForTimeout(500)
  ok(/JHS\/03\/004512/.test(await text(ua)), 'exact connection lookup finds the consumer')
  await ua.locator('textarea').fill('Pressure too low to reach first floor'); await ua.getByRole('button', { name: 'Save and assign' }).click(); await ua.waitForTimeout(1200)
  ok(/web-m7-04\?id=CMP-JHS-0822/.test(ua.url()) && /Rakesh Yadav/.test(await text(ua)), 'saved as CMP-JHS-0822, auto-assigned to the DMA-03 FE')
  r = await call(ua, '/admin/wms/complaints', 'POST', { channel: 'Phone', category: 'Leakage', sub: 'On road', description: 'Leak on road', dma_id: 'dma_jhs_03', photos: 0 }); ok(r.s === 400 && /photo is required/i.test(r.j.message), 'Leakage needs a photo (SLA settings)')
  // resolve needs a note, close needs resolved
  r = await call(ua, '/admin/wms/complaints/CMP-JHS-0822/status', 'POST', { status: 'closed' }); ok(r.s === 409, 'cannot close before resolving')
  r = await call(ua, '/admin/wms/complaints/CMP-JHS-0822/status', 'POST', { status: 'resolved', note: '' }); ok(r.s === 400, 'resolving needs a note for the consumer')
  r = await call(ua, '/admin/wms/complaints/CMP-JHS-0822/status', 'POST', { status: 'resolved', note: 'Valve opened fully' }); ok(r.s === 200 && r.j.complaint.status === 'resolved' && r.j.complaint.sla.met === true, 'resolved inside SLA → met')
  // SLA maker-checker
  await go(ua, '/settings/complaint-slas'); await ua.getByLabel('Billing SLA hours').fill('60'); await ua.getByRole('button', { name: 'Submit for approval' }).click(); await ua.waitForTimeout(1000)
  t = await text(ua); ok(/waiting for approval/.test(t), 'SLA change → waiting for approval (maker-checker)')
  r = await call(ua, '/admin/wms/complaint-slas'); const apr = r.j.pending; ok(r.j.rows.find(x => x.category === 'Billing').sla_h === 72, 'old SLA stays in force while pending')
  r = await call(ua, `/admin/approval-requests/${apr}/approve`, 'POST', { comment: 'self' }); ok(r.s === 403 || r.s === 409 || r.s === 400, 'maker cannot approve own SLA change')
  // outage: UA publishes
  r = await call(ua, '/admin/wms/outages', 'POST', { area_id: 'dma_jhs_07', reason: 'Valve work', from: new Date(Date.now() + 86400e3).toISOString(), to: new Date(Date.now() + 90000e3).toISOString(), message_en: 'Supply off', message_hi: 'आपूर्ति बंद', publish: true })
  ok(r.s === 201 && r.j.outage.status === 'scheduled' && r.j.outage.connections > 0, 'UA publishes an outage notice → Scheduled with connection count')
  r = await call(ua, '/admin/wms/outages', 'POST', { area_id: 'dma_jhs_07', reason: 'x', from: new Date(Date.now() + 5e6).toISOString(), to: new Date(Date.now() + 1e6).toISOString(), message_en: 'a', message_hi: 'b' }); ok(r.s === 400, 'end before start rejected')
  r = await call(ua, '/admin/wms/outages'); ok(r.j.data.some(o => o.id === 'OUT-JHS-0044' && o.status === 'live'), 'OUT-JHS-0044 is Live at the demo clock')
  // service request advance
  r = await call(ua, '/admin/wms/service-requests/SR-JHS-0211/advance', 'POST', {}); ok(r.s === 200 && r.j.request.steps[r.j.request.step] === 'Approval', 'SR-JHS-0211: site visit done → Approval')
  r = await call(ua, '/admin/wms/service-requests/SR-JHS-0208/reject', 'POST', {}); ok(r.s === 400, 'rejecting a request needs a reason')
  // fault → loss event
  r = await call(ua, '/admin/wms/faults/FLT-JHS-0102/loss-event', 'POST', {}); ok(r.s === 201 && r.j.loss_event.type === 'Burst' && r.j.fault.status === 'linked', 'FLT-JHS-0102 → Burst loss event, fault linked')
  r = await call(ua, '/admin/wms/faults/FLT-JHS-0097/link', 'POST', { ref: 'ALM-JHS-2301' }); ok(r.s === 200 && r.j.fault.linked.includes('ALM-JHS-2301'), 'fault linked to an alarm')
  // assets
  r = await call(ua, '/admin/wms/assets?limit=10&type=Pump'); ok(r.s === 200 && r.j.data.every(a => a.type === 'Pump') && r.j.total_all > 800, 'asset registry filters by type')
  r = await call(ua, '/admin/wms/assets/AST-PMP-0001'); ok(r.j.live.some(x => x.tag === 'FIT 302' && x.value > 300), 'Pump 001 asset shows live FIT 302 from telemetry')
  // work orders (EXP on for Jhansi)
  await go(ua, '/work-orders?from=FLT-JHS-0098'); ok(/New work order from FLT-JHS-0098/.test(await ua.locator('body').innerText()), 'Convert to work order opens a prefilled form')
  await ua.getByLabel('Asset').fill('V-05-0240'); await ua.getByRole('button', { name: 'Raise work order' }).click(); await ua.waitForTimeout(1000)
  ok(/web-m7-11\?id=WO-JHS-0032/.test(ua.url()), 'work order WO-JHS-0032 raised from the fault')
  r = await call(ua, '/admin/wms/work-orders/WO-JHS-0024/verify', 'POST', {}); ok(r.s === 200 && r.j.work_order.status === 'verified', 'WO-JHS-0024 verified and closed')
  r = await call(ua, '/admin/wms/work-orders/WO-JHS-0031/verify', 'POST', {}); ok(r.s === 409, 'cannot verify work not marked done')
  // ---------------------------------------------------------------- CR: triage; FE: assigned only; VW: view, masked
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); pages.push(cr)
  r = await call(cr, '/admin/wms/complaints/CMP-JHS-0819'); ok(r.j.consumer.masked && /x{6}/.test(r.j.consumer.mobile), 'CR sees consumer mobile masked')
  r = await call(cr, '/admin/wms/complaints/CMP-JHS-0819/assign', 'POST', { assignee_id: 'usr_fe_jhs', assignee: 'Rakesh Yadav (FE)' }); ok(r.s === 200, 'CR assigns a complaint')
  r = await call(cr, '/admin/wms/complaint-slas', 'PUT', { rows: [] }); ok(r.s === 403, 'CR cannot change SLAs')
  r = await call(cr, '/admin/wms/outages', 'POST', { area_id: 'dma_jhs_05', reason: 'Valve work', from: new Date(Date.now() + 86400e3).toISOString(), to: new Date(Date.now() + 90000e3).toISOString(), message_en: 'Supply off', message_hi: 'आपूर्ति बंद', publish: true })
  ok(r.s === 201 && r.j.outage.status === 'draft', 'CR outage notice is saved as a draft (UA publishes)')
  const fe = await login(b, 'fe.jhansi@demo.umpesl.in'); pages.push(fe)
  r = await call(fe, '/admin/wms/complaints'); ok(r.j.data.every(c => c.dma_id === 'dma_jhs_03'), 'FE sees only DMA-03 complaints')
  r = await call(fe, '/admin/wms/complaints/CMP-JHS-0821/note', 'POST', { note: 'Repair crew on site' }); ok(r.s === 200, 'FE updates a complaint assigned to them')
  const other = (await call(fe, '/admin/wms/complaints')).j.data.find(c => c.assignee_id !== 'usr_fe_jhs')
  if (other) { r = await call(fe, `/admin/wms/complaints/${other.id}/note`, 'POST', { note: 'x' }); ok(r.s === 403, 'FE cannot update a complaint assigned to someone else') } else ok(true, 'FE: no complaint of others in scope to test')
  r = await call(fe, '/admin/wms/complaints/CMP-JHS-0821/assign', 'POST', { assignee_id: 'x', assignee: 'x' }); ok(r.s === 403, 'FE cannot re-assign')
  r = await call(fe, '/admin/wms/work-orders'); ok(r.j.data.every(w => w.assignee === 'Rakesh Yadav'), 'FE sees own work orders only')
  const vw = await login(b, 'vw@demo.umpesl.in'); pages.push(vw)
  await go(vw, '/complaints/web-m7-04?id=CMP-JHS-0821'); ok(/View only/.test(await text(vw)) && await vw.getByRole('button', { name: 'Update status' }).count() === 0, 'Viewer: complaint view only')
  r = await call(vw, '/admin/wms/complaints/CMP-JHS-0821/note', 'POST', { note: 'x' }); ok(r.s === 403, 'Viewer update API → 403')
  // ---------------------------------------------------------------- isolation and Expansion off
  const brl = await login(b, 'ua.bareilly@demo.umpesl.in'); pages.push(brl)
  r = await call(brl, '/admin/wms/complaints/CMP-JHS-0821'); ok(r.s === 403, 'Bareilly admin → 403 on a Jhansi complaint')
  r = await call(brl, '/admin/wms/complaints'); ok(r.j.data.length === 1 && r.j.data[0].id === 'CMP-BRL-0233', 'Bareilly admin sees only Bareilly complaints')
  // EXP features are project-wide now (CA-07, BA prompt §6.3): turn them off for UMP to check the hidden state
  await call(brl, '/__mock/project', 'POST', { id: 'prj_ump', exp: false })
  r = await call(brl, '/admin/wms/work-orders'); ok(r.j.expansion === false && r.j.data.length === 0, 'work orders hidden where Expansion is off (Bareilly)')
  await go(brl, '/work-orders'); ok(/Phase 1 Expansion and is off/.test(await text(brl)), 'Expansion-off banner on work orders')
  await call(brl, '/__mock/project', 'POST', { id: 'prj_ump', exp: true })
  // ---------------------------------------------------------------- approve SLA as SA
  const sa = await login(b, 'sa@demo.umpesl.in'); pages.push(sa)
  r = await call(sa, `/admin/approval-requests/${apr}/approve`, 'POST', { comment: 'ok' }); r = await call(sa, '/admin/wms/complaint-slas'); ok(r.j.rows.find(x => x.category === 'Billing').sla_h === 60 && !r.j.pending, 'SA approval applies Billing SLA 72 → 60 h')
  for (const p of pages) errs.push(...p.errs)
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''))
  console.log(out.join('\n')); await b.close()
})()
