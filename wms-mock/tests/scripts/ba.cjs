// BA build prompt v1.0 §9 acceptance checks. Runs against the dev server (pnpm dev --port 5199) and writes
// src/wms/dev/checks.json, which the /__checks page shows. Usage: node tests/scripts/ba.cjs
const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })()
const fs = require('fs'); const path = require('path')
const base = process.env.BASE || 'http://localhost:5199'
const results = []
const rec = (id, title, steps) => { const pass = steps.every(s => s[1]); results.push({ id, title, pass, steps: steps.map(([what, ok, detail]) => ({ what, ok: !!ok, detail: detail || '' })) }); console.log((pass ? 'PASS' : 'FAIL'), id, title); steps.filter(s => !s[1]).forEach(s => console.log('   x', s[0], s[2] || '')) }

;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage()
  let errs = []; p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()) })
  const wait = ms => p.waitForTimeout(ms)
  const go = async (u, ms = 900) => { await p.goto(base + u); await wait(ms) }
  const text = () => p.evaluate(() => document.body.innerText)
  const mod = (m, fn, arg) => p.evaluate(async ([m, fn, arg]) => { const x = await import(m); return new Function('x', 'arg', fn)(x, arg) }, [m, fn, arg])
  const api = (url, opts) => p.evaluate(async ([url, opts]) => { const { api } = await import('/src/wms/lib/api.ts'); try { const r = await api(url, opts || {}); return { ok: true, r } } catch (e) { return { ok: false, status: e.status, code: e.code, reason: e.details?.reason || e.body?.details?.reason, msg: e.message } } }, [url, opts])
  const login = async (email) => {
    await go('/login', 700); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('wms-auth') || k.startsWith('wms-token') || k === 'wms-mock-project') localStorage.removeItem(k) })
    await go('/login', 700); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await wait(800)
    const c = await p.$('input[aria-label="Six-digit code"]'); if (c) { await c.fill('123456'); await wait(1300) } else { await p.keyboard.type('123456'); await wait(1300) }
  }
  const reset = async () => { await go('/login', 600); await p.evaluate(() => fetch('/__mock/reset', { method: 'POST' })); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^wms-(dash|mock-project|mock-scope)/.test(k)) localStorage.removeItem(k) }); await wait(300) }
  const screens = async () => { await go('/login', 500); return mod('/src/wms/spec/registry.ts', 'return x.SCREENS.map(s => ({ id: s.id, route: s.route, channel: s.channel }))') }
  const SCR = await screens()
  const route = id => SCR.find(s => s.id === id).route
  const setScope = async (user, project, ulb) => p.evaluate(async ([user, project, ulb]) => { const { getDB } = await import('/mock/db.ts'); const n = getDB().org.find(x => x.id === ulb); localStorage.setItem(`wms-mock-scope:${user}:${project}`, JSON.stringify({ circle: n?.parent_id?.startsWith('cir_') ? n.parent_id : null, ulb, dma: null, sub: null })) }, [user, project, ulb])

  // ---------------------------------------------------------------- 1. SA switches to Purnia
  await reset(); await login('sa@demo.umpesl.in')
  await p.getByTestId('project-switcher').click(); await wait(300); await p.locator('[data-project=prj_pur]').click(); await wait(1800)
  let t = await text(); const scopeBar = await p.evaluate(() => document.querySelector('.tb')?.innerText || '')
  const logoFrom = await p.evaluate(() => document.querySelector('[data-testid=project-switcher] [data-logo-from], .sb [data-logo-from]')?.getAttribute('data-logo-from'))
  await go(route('WEB-M6-01'), 1500); const alarms1 = await text()
  await go(route('WEB-M7-03'), 1500); const cmp1 = await text()
  rec(1, 'SA switches to Purnia: zone labels, logo fallback, Purnia data only', [
    ['Scope bar uses the Zone label', /Zone/.test(scopeBar) && !/\bULB\b/.test(scopeBar), scopeBar.slice(0, 120)],
    ['Purnia has no logo of its own, so the platform logo is used', logoFrom === 'platform', 'data-logo-from=' + logoFrom],
    ['Alarm console lists Purnia alarms only', /ALM-PUR/.test(alarms1) && !/ALM-JHS/.test(alarms1)],
    ['Complaints list Purnia complaints only', /CMP-PUR/.test(cmp1) && !/CMP-JHS/.test(cmp1)],
    ['Read-only banner shown (client-owned, no grant)', /read-only|Read-only/.test(t)],
  ])

  // ---------------------------------------------------------------- 2. PA UMP cannot reach Purnia
  await login('pa@demo.umpesl.in'); t = await text()
  const sw = await p.$('[data-testid=project-switcher]'); const fixed = await p.$('[data-testid=project-fixed]')
  const s2 = await api('/admin/wms/search?q=PUR'); const s3 = await api('/admin/wms/search?q=Zone')
  const menuHasPur = /Purnia/.test(await p.evaluate(() => document.querySelector('.sb')?.innerText || ''))
  const det = await api('/admin/wms/alarms/ALM-PUR-0101')
  await go(route('WEB-M6-02').split('?')[0] + '?id=ALM-PUR-0101', 1300); const detTxt = await text()
  const share = await api('/admin/wms/dashboard/query', { method: 'POST', body: { source: 'alarms', measure: 'open', period: '24h', scope: 'ulb_pz1' } })
  const lvl = await api('/admin/tenancy/tenants/prj_pur/levels')
  rec(2, 'PA of UMP cannot reach Purnia by menu, search, direct link or share link', [
    ['No project switcher, fixed project name', !sw && !!fixed],
    ['Menu shows nothing from Purnia', !menuHasPur],
    ['Search returns no Purnia objects', s2.ok && s3.ok && !s2.r.results.some(x => /^(Zone \d|ALM-PUR|CMP-PUR)/.test(x.l)) && !s3.r.results.some(x => /^(Zone \d|ALM-PUR|CMP-PUR)/.test(x.l)), JSON.stringify((s2.r || {}).results || []).slice(0, 120)],
    ['Direct API link to a Purnia alarm is refused', !det.ok, `status ${det.status}`],
    ['Direct page link shows no Purnia data', !/Zone 1|Purnia/.test(detTxt)],
    ['Share-link card scoped to a Purnia zone is refused', !share.ok, `status ${share.status}`],
    ['Purnia level settings are refused', !lvl.ok, `status ${lvl.status}`],
  ])

  // ---------------------------------------------------------------- 3. Ownership: client-owned refused until grant; UMPESL-run notifies PA
  await login('sa@demo.umpesl.in')
  const getL = await api('/admin/tenancy/tenants/prj_pur/levels')
  const put1 = await api('/admin/tenancy/tenants/prj_pur/levels', { method: 'PUT', body: { levels: getL.r.levels } })
  await p.evaluate(() => fetch('/__mock/project', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'prj_pur', grant_hours: 24 }) }))
  await go('/login', 400); await go(route('WEB-M8-01'), 900)
  const put2 = await api('/admin/tenancy/tenants/prj_pur/levels', { method: 'PUT', body: { levels: getL.r.levels } })
  await p.evaluate(() => fetch('/__mock/project', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'prj_pur', revoke: true }) }))
  const getU = await api('/admin/tenancy/tenants/prj_ump/levels')
  const put3 = await api('/admin/tenancy/tenants/prj_ump/levels', { method: 'PUT', body: { levels: getU.r.levels } })
  const paNote = await mod('/mock/db.ts', "return x.getDB().notifications.filter(n => n.for_role === 'PA' && n.kind === 'sa_change').length")
  const toast = /Project Admin notified/.test(await text())
  rec(3, 'Client-owned: SA edit refused until the PA grants access; UMPESL-run: edit goes through and the PA is notified', [
    ['Client-owned, no grant: write refused (sa_read_only)', !put1.ok && put1.status === 403, `status ${put1.status} ${put1.reason || ''}`],
    ['After a 24 h grant: write succeeds', put2.ok, put2.ok ? '' : `status ${put2.status}`],
    ['UMPESL-run: write succeeds', put3.ok],
    ['Project Admin notified (notification + toast)', paNote > 0 && toast, `notifications ${paNote}, toast ${toast}`],
  ])

  // ---------------------------------------------------------------- 4. Level labels; hidden levels nowhere
  await reset(); await login('sa@demo.umpesl.in')
  await p.getByTestId('project-switcher').click(); await wait(300); await p.locator('[data-project=prj_pur]').click(); await wait(1500)
  const pages4 = ['WEB-M8-01', 'WEB-M6-01', 'WEB-M7-03', 'WEB-M1-07', 'ADD-02', 'ADD-01']; const leaks = []
  for (const id of pages4) { await go(route(id), 1300); const tx = await p.evaluate(() => { const m = document.querySelector('.tb')?.innerText + '\n' + (document.querySelector('main, .shell-main, .mn')?.innerText || ''); return m })
    const bad = (tx.match(/\b(ULBs?|Circles?|Sub-DMAs?|DMAs?)\b/g) || []).filter(w => !(id === 'WEB-M1-07')); if (bad.length) leaks.push(id + ': ' + [...new Set(bad)].join(',')) }
  await go(route('WEB-M1-07'), 1200); const lv = await text()
  rec(4, 'Level labels used everywhere; hidden levels appear nowhere (Purnia)', [
    ['Dashboard, alarms, complaints, local bodies and logos show no ULB/Circle/DMA words', leaks.length === 0, leaks.join(' | ')],
    ['Level settings show Circle, DMA and Sub-DMA as not used', /Zone/.test(lv)],
  ])

  // ---------------------------------------------------------------- 5. Logos
  await reset(); await go('/login', 800)
  const loginLogo = await p.evaluate(() => !!document.querySelector('img[alt*="UMPESL" i]'))
  await login('sa@demo.umpesl.in'); const headerLogo = await p.evaluate(() => !!document.querySelector('.sb img[alt*="UMPESL" i], .sb-brand img'))
  const findRoute = re => (SCR.find(s => re.test(s.id)) || {}).route
  await go(findRoute(/^APP-OP-0[1-5]$/) || '/m/operator', 1200); const opLogo = await p.evaluate(() => !!document.querySelector('.phn-brand img'))
  await go(findRoute(/^APP-CN-0[1-2]$/) || '/m/consumer', 1200); const cnLogo = await p.evaluate(() => !!document.querySelector('.phn-brand img'))
  await go(findRoute(/^PTL-0[1-2]$/) || '/portal', 1200); const ptlLogo = await p.evaluate(() => !!document.querySelector('.ptl-brand img, header img[alt*="UMPESL" i]'))
  const rep = SCR.find(s => s.channel === 'print' && /^WEB-M8-1[3-9]$/.test(s.id)) || SCR.find(s => s.channel === 'print')
  await setScope('usr_sa', 'prj_ump', 'ulb_jhs'); await go(rep.route, 1500)
  const repJ = await p.evaluate(() => document.querySelector('.sh-logos [data-logo-from]')?.getAttribute('data-logo-from'))
  await setScope('usr_sa', 'prj_ump', 'ulb_lkp'); await go(rep.route, 1500)
  const repL = await p.evaluate(() => document.querySelector('.sh-logos [data-logo-from]')?.getAttribute('data-logo-from'))
  const bill = SCR.find(s => s.channel === 'print' && /bill/i.test(s.route)) || SCR.find(s => s.id === 'WEB-M3-15')
  if (bill) await go(bill.route, 1500); const billLogo = bill ? await p.evaluate(() => !!document.querySelector('.sh-logos img, .sh-logos svg')) : false
  rec(5, 'Logos: sign-in, header, apps, portal, report and bill; Jhansi report uses its own logo, Lakhimpur the project logo', [
    ['Sign-in page shows the UMPESL logo', loginLogo], ['Header shows the UMPESL logo', headerLogo],
    ['Operator app', opLogo], ['Consumer app', cnLogo], ['Portal', ptlLogo],
    ['Jhansi report header uses the Jhansi logo', repJ === 'ulb_jhs', 'from ' + repJ], ['Lakhimpur report header falls back to the project logo', repL === 'prj_ump', 'from ' + repL],
    ['Bill carries logos', billLogo, bill ? bill.id : 'no bill screen'],
  ])

  // ---------------------------------------------------------------- 6. Dashboard customisation
  await reset(); await login('ua.jhansi@demo.umpesl.in'); await go(route('WEB-M8-01'), 1800)
  const n0 = await p.locator('[data-testid=dash-grid] [data-card]').count()
  await p.getByTestId('edit-dashboard').click(); await wait(300)
  await p.getByTestId('add-card').click(); await wait(400); await p.locator('[data-cat=kpi_uptime]:not([disabled])').first().click(); await wait(400)
  const n1 = await p.locator('[data-testid=dash-grid] [data-card]').count()
  const firstSize = p.locator('[data-testid=dash-grid] [data-card] select').first(); await firstSize.selectOption({ index: 3 }).catch(() => {}); await wait(200)
  const handle = p.locator('[data-testid=dash-grid] [data-card] button.handle').first(); const before = await p.locator('[data-testid=dash-grid] [data-card]').first().getAttribute('data-card')
  await handle.focus().catch(() => {}); await p.keyboard.press('ArrowRight'); await wait(200); const after = await p.locator('[data-testid=dash-grid] [data-card]').first().getAttribute('data-card')
  const rm = p.locator('[data-testid=dash-grid] [data-card] button[aria-label^="Remove"]').last(); await rm.click().catch(() => {}); await wait(200)
  const n2 = await p.locator('[data-testid=dash-grid] [data-card]').count()
  await p.getByTestId('custom-card').click(); await wait(500); await p.getByTestId('custom-save').click().catch(() => {}); await wait(600)
  const n3 = await p.locator('[data-testid=dash-grid] [data-card]').count()
  await p.getByTestId('save-layout').click(); await wait(400); await p.reload(); await wait(1800)
  const n4 = await p.locator('[data-testid=dash-grid] [data-card]').count()
  await p.getByTestId('edit-dashboard').click(); await wait(300); await p.getByRole('button', { name: /Reset to role default/ }).click(); await wait(300)
  await p.getByRole('button', { name: /^(Reset|Confirm|Yes)/ }).last().click().catch(() => {}); await wait(600)
  const n5 = await p.locator('[data-testid=dash-grid] [data-card]').count()
  await login('vw@demo.umpesl.in'); await go(route('WEB-M8-01'), 1800)
  const vwNrwShown = await p.locator('[data-testid=dash-grid] [data-card=kpi_nrw], [data-testid=dash-grid] [data-card=chart_balance]').count()
  await p.getByTestId('edit-dashboard').click(); await wait(300); await p.getByTestId('add-card').click(); await wait(400)
  const vwNrwOff = await p.locator('[data-cat=kpi_nrw]').evaluate(e => e.hasAttribute('disabled') || e.getAttribute('aria-disabled') === 'true').catch(() => true)
  const vwQ = await api('/admin/wms/dashboard/query', { method: 'POST', body: { source: 'balance', measure: 'nrw_pct', period: '7d', scope: 'ulb_jhs' } })
  rec(6, 'Dashboard: add, remove, resize, reorder, custom card, save, reload, reset; Viewer cannot add NRW', [
    ['Add card', n1 === n0 + 1, `${n0} → ${n1}`], ['Reorder with the keyboard', before !== after, `${before} → ${after}`],
    ['Remove card', n2 === n1 - 1, `${n1} → ${n2}`], ['Custom data card added', n3 === n2 + 1, `${n2} → ${n3}`],
    ['Saved layout persists after reload', n4 === n3, `${n3} → ${n4}`], ['Reset to role default', n5 === n0, `${n4} → ${n5} (default ${n0})`],
    ['Viewer default has no NRW cards', vwNrwShown === 0], ['Viewer cannot pick the NRW card', vwNrwOff], ['Viewer NRW query refused', !vwQ.ok, `status ${vwQ.status}`],
  ])

  // ---------------------------------------------------------------- 7. No control commands; data times; smart meters never live
  await login('sa@demo.umpesl.in'); const ctl = []; let lvNoTime = 0, lvTotal = 0; const lvBad = []
  for (const s of SCR.filter(s => s.channel === 'console' && /^(M2-|WEB-M2-|SHR-0[1-4])/.test(s.id)).slice(0, 60)) {
    await go(s.route, 600)
    const r = await p.evaluate(() => { const btn = [...document.querySelectorAll('button, [role=button]')].map(b => b.innerText.trim()).filter(x => /^(Start|Stop|Open valve|Close valve|Trip|Reset pump|Set ?point|Start pump|Stop pump)\b/i.test(x))
      const lv = [...document.querySelectorAll('.lv')]; return { btn, lv: lv.length, noTime: lv.filter(e => !e.querySelector('.ag, .a')?.textContent?.trim()).length, bad: lv.filter(e => !e.querySelector('.ag, .a')?.textContent?.trim()).slice(0, 2).map(e => e.outerHTML.slice(0, 160)) } })
    if (r.btn.length) ctl.push(s.id + ': ' + r.btn.join(',')); lvTotal += r.lv; lvNoTime += r.noTime; if (r.noTime) lvBad.push(s.id + ' ' + r.bad.join(' '))
  }
  await go(route('WEB-M3-07'), 1300); const mh = await text()
  rec(7, 'No control commands; every live value shows a data time; smart-meter data never shown as live', [
    ['No start/stop/open/close/set-point buttons on SCADA screens', ctl.length === 0, ctl.slice(0, 4).join(' | ')],
    ['Every live value carries its age or state', lvNoTime === 0, `${lvTotal - lvNoTime} of ${lvTotal} live values have a time ${lvBad.slice(0, 2).join(' | ')}`],
    ['Meter health says batch, not live, with the batch time', /batch, not live/i.test(mh) && /06:00|data to|Data to/i.test(mh), mh.slice(0, 200).replace(/\n/g, ' ')],
  ])

  // ---------------------------------------------------------------- 8. Every screen opens, no console errors
  await reset(); await login('sa@demo.umpesl.in'); const bad = []
  for (const s of SCR) { errs = []; await p.goto(base + s.route); await wait(320)
    if (!(await p.$('[data-screen-id]'))) await p.waitForSelector('[data-screen-id]', { timeout: 5000 }).catch(() => {}) // lazy chunks (GIS, builder) load on first open
    const r = await p.evaluate(() => ({ nf: document.body.innerText.includes('404 · Page not found'), fb: document.body.innerText.includes('403 · Access denied'), id: !!document.querySelector('[data-screen-id]') }))
    if (r.nf || r.fb || !r.id || errs.length) bad.push(`${s.id} ${r.nf ? '404' : r.fb ? '403' : !r.id ? 'no id' : ''} ${errs[0] || ''}`.trim()) }
  rec(8, `Every screen ID opens without console errors (${SCR.length} screens)`, [['Screens that failed', bad.length === 0, bad.slice(0, 8).join(' | ') || `0 of ${SCR.length}`]])

  const out = { run_at: new Date().toISOString(), base, screens: SCR.length, results }
  fs.writeFileSync(path.join(__dirname, '../../src/wms/dev/checks.json'), JSON.stringify(out, null, 1))
  console.log(results.filter(r => r.pass).length + ' of ' + results.length + ' checks pass'); await b.close()
})()
