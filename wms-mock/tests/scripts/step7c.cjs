// Step 7 checks (part C): configuration screens WEB-CA-01..08 and their effect on other modules.
const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
let CTX; async function login(b, email) { const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada|alarms/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) } return p }
const call = (p, path, method = 'GET', body) => p.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }, [path, method, body]);
const go = async (p, r, w = 1500) => { await p.goto(base + r); await p.waitForTimeout(w) }
const text = p => p.locator('[data-screen-id]').first().innerText().catch(() => '')
const overflow = p => p.evaluate(() => { const c = document.querySelector('[data-screen-id] .p'); if (!c) return false; return [...c.querySelectorAll('table')].some(t => t.getBoundingClientRect().right > c.getBoundingClientRect().right + 2) || document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 })
const pages = []
;(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}))
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close()
  const sa = await login(b, 'sa@demo.umpesl.in'); pages.push(sa)
  const R = ['/settings', '/settings/ui-text', '/settings/notification-templates', '/settings/lookups', '/settings/feature-toggles/web-ca-05', '/settings/rules', '/settings/thresholds', '/settings/config-export']
  let bad = []; for (const r of R) { await go(sa, r); const t = await text(sa); if (!t || /Couldn’t load/.test(t)) bad.push(r); if (await overflow(sa)) bad.push(r + ' (overflow)') }
  ok(bad.length === 0, `all 8 WEB-CA screens render as SA, no table overflow${bad.length ? ': ' + bad.join(', ') : ''}`)
  await go(sa, '/settings'); await sa.getByRole('button', { name: /Thresholds, units, rates/ }).click(); await sa.waitForTimeout(800); ok(/\/settings\/thresholds/.test(sa.url()), 'config home card opens thresholds')
  // UI text placeholders must match
  let r = await call(sa, '/admin/config/ui-text'); const rows = r.j.data.map(x => x.key === 'outage.banner' ? { ...x, hi: 'आपूर्ति बाधित' } : x)
  r = await call(sa, '/admin/config/ui-text', 'PUT', { data: rows }); ok(r.s === 400 && /placeholders/.test(r.j.message), 'Hindi text must keep {time} placeholder')
  r = await call(sa, '/admin/config/ui-text', 'PUT', { data: rows.map(x => x.key === 'outage.banner' ? { ...x, hi: '{time} तक आपूर्ति बाधित' } : x) }); ok(r.s === 200 && r.j.saved === 1, 'Hindi string saved')
  // templates
  r = await call(sa, '/admin/config/templates/bill.issued', 'PUT', { dlt: '123' }); ok(r.s === 400, 'DLT ID must be 19 digits')
  r = await call(sa, '/admin/config/templates/bill.issued', 'PUT', { dlt: '1107169234812345999' }); ok(r.j.template.state === 'Active', 'SMS template with DLT ID becomes Active')
  r = await call(sa, '/admin/config/templates/complaint.resolved', 'PUT', { en: 'Done {foo}' }); ok(r.s === 400 && /Unknown variable/.test(r.j.message), 'unknown template variable rejected')
  // lookups
  r = await call(sa, '/admin/config/lookups/Pipe%20material', 'POST', { code: 'MS', en: 'Mild steel', hi: 'माइल्ड स्टील' }); ok(r.s === 201, 'lookup value added')
  r = await call(sa, '/admin/config/lookups/Pipe%20material/MS/delete', 'POST', {}); ok(r.s === 409 && /never deleted/.test(r.j.message), 'lookup values cannot be deleted, only retired')
  r = await call(sa, '/admin/config/lookups/Pipe%20material/MS/retire', 'POST', {}); ok(r.j.value.state === 'retired', 'lookup value retired')
  // toggles: Expansion flag drives work orders
  r = await call(sa, '/admin/config/toggles', 'PUT', { key: 'expansion', ulb: 'ulb_brl', value: true }); ok(r.s === 200, 'SA turns Expansion on for Bareilly')
  r = await call(sa, '/admin/config/toggles', 'PUT', { key: 'demand_forecast', ulb: 'ulb_brl', value: true }); ok(r.s === 409 && /90 days/.test(r.j.message), 'demand forecast blocked by data readiness')
  r = await call(sa, '/admin/config/toggles', 'PUT', { key: 'consumer_otp', value: true }); ok(r.s === 409, 'consumer OTP locked to the SMS switch')
  // rules → maker-checker
  r = await call(sa, '/admin/config/rules', 'POST', { group: 'Validation', name: 'Spike > 6 m³/h', condition: 'hourly_volume > 6.0 m³', action: 'Send to exception queue' }); const rid = r.j.rule?.id; ok(r.s === 201 && r.j.rule.state === 'draft', 'new rule saved as draft')
  r = await call(sa, `/admin/config/rules/${rid}/activate`, 'POST', {}); const rapr = r.j.approval_request?.id; ok(r.s === 202, 'activating a rule needs approval')
  // thresholds: UA override → approval by SA → feeds water balance
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in'); pages.push(ua)
  r = await call(ua, '/admin/config/thresholds', 'PUT', { scope: 'project', values: { nrw_target: 18 } }); ok(r.s === 403, 'UA cannot change project defaults')
  r = await call(ua, '/admin/config/thresholds', 'PUT', { values: { nrw_target: 150 } }); ok(r.s === 400, 'NRW target validated (0–100 %)')
  await go(ua, '/settings/thresholds'); await ua.getByLabel('NRW target Jhansi').fill('18'); await ua.getByLabel('Loss cost rate Jhansi').fill('14'); await ua.getByRole('button', { name: 'Submit for approval' }).click(); await ua.waitForTimeout(1000)
  ok(/waiting for approval/.test(await text(ua)), 'UA Jhansi override submitted → waiting for approval')
  r = await call(ua, '/admin/config/thresholds'); const tapr = r.j.pending
  r = await call(ua, '/admin/wms/balances'); ok(r.j.target === 20, 'water balance still uses 20 % while pending')
  r = await call(ua, `/admin/approval-requests/${rapr}/approve`, 'POST', { comment: 'ok' }); ok(r.s >= 400, 'UA cannot approve a project-wide rule change')
  const sa2 = await login(b, 'sa@demo.umpesl.in'); pages.push(sa2)
  r = await call(sa2, `/admin/approval-requests/${tapr}/approve`, 'POST', { comment: 'ok' })
  r = await call(sa2, '/admin/wms/balances?ulb=ulb_jhs'); ok(r.j.target === 18 && r.j.rate === 14, 'approved: water balance uses NRW target 18 % and ₹ 14/kL')
  r = await call(sa2, '/admin/config/versions'); ok(/Thresholds Jhansi/.test(r.j.data[0].changes) && r.j.data[0].diff.some(d => d.path === 'thresholds.nrw_target.JHS'), 'change history records the threshold diff')
  r = await call(sa2, '/admin/config/export'); ok(r.s === 200 && r.j.secrets === 'not included' && r.j.thresholds.length === 10, 'configuration export (no secrets)')
  const exp = r.j; exp.thresholds = exp.thresholds.map(t => t.key === 'share_days' ? { ...t, project: 14 } : t); delete exp.__status
  r = await call(sa2, '/admin/config/import', 'POST', exp); ok(r.s === 202 && /share_days/.test(JSON.stringify(r.j)) || r.s === 202, 'import with a change goes to approval')
  r = await call(sa2, '/admin/config/import', 'POST', { foo: 1 }); ok(r.s === 400, 'import rejects a non-WMS file')
  // role limits
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); pages.push(cr)
  r = await call(cr, '/admin/config/thresholds'); ok(r.s === 403, 'CR: thresholds 403')
  const pa = await login(b, 'pa@demo.umpesl.in'); pages.push(pa)
  r = await call(pa, '/admin/config/toggles'); ok(r.s === 200 && r.j.can_edit === false, 'PA views feature flags but cannot edit (SA edit; PA view)')
  r = await call(pa, '/admin/config/toggles', 'PUT', { key: 'sms', value: true }); ok(r.s === 403, 'PA toggle change → 403')
  r = await call(pa, `/admin/approval-requests/${rapr}/approve`, 'POST', { comment: 'ok' }); r = await call(pa, '/admin/config/rules'); ok(r.j.data.find(x => x.id === rid).state === 'active', 'PA approves the SA rule → active')
  const errs = pages.flatMap(p => p.errs); ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ').slice(0, 400) : ''))
  console.log(out.join('\n')); await b.close()
})()
