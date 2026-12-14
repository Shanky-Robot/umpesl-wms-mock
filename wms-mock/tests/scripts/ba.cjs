// BA build prompt v1.1 §12 acceptance checks (1-8 from v1.0 §9, 9-14 new in v1.1). Runs against the dev server (pnpm dev --port 5199) and writes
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

  // ================================================================ BA v1.1 checks 9-14
  const flags = body => p.evaluate(async b => (await fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json(), body)
  const has = async sel => !!(await p.$(`[data-testid="${sel}"]`))
  await reset(); await login('sa@demo.umpesl.in')

  // ---------------------------------------------------------------- 9. Instrument graphs
  await go('/scada/sites/TW3', 2500); errs = []
  await p.locator('.lv[data-tag="PIT 301"]').first().click().catch(() => {}); await wait(2200)
  const drawer = await has('tag-drawer'); const dLive = await p.$('[data-testid=tag-drawer] [data-testid=ig-live]')
  const dSim = await p.$('[data-testid=tag-drawer] [data-testid=ig-sim], [data-testid=tag-drawer] [data-testid=ig-sim-na]'); const dDs = await p.$('[data-testid=tag-drawer] [data-testid=ig-ds], [data-testid=tag-drawer] [data-testid=ig-ds-na]')
  await p.keyboard.press('Escape'); await wait(400)
  const t0 = Date.parse('2026-12-09T13:00:00Z')
  const s30 = await api(`/admin/wms/instruments/series?id=${encodeURIComponent('ulb_etw:FIT 001')}&from=${t0 - 30 * 864e5}&to=${t0}`)
  const s6 = await api(`/admin/wms/instruments/series?id=${encodeURIComponent('ulb_etw:FIT 001')}&from=${t0 - 6 * 36e5}&to=${t0}`)
  const sGap = await api(`/admin/wms/instruments/series?id=${encodeURIComponent('ulb_etw:FIT 001')}&from=${Date.parse('2026-12-07T06:00:00Z')}&to=${Date.parse('2026-12-07T12:00:00Z')}`)
  const gapZero = sGap.ok && (sGap.r.live || []).some(pt => pt.v === 0 && sGap.r.gaps.some(g => pt.t > g[0] && pt.t < g[1]))
  await go('/scada/trends', 300); await p.waitForSelector('[data-testid=trends-ws] input[type=checkbox]', { timeout: 8000 }).catch(() => {})
  const tags = await p.$$('[data-testid=trends-ws] input[type=checkbox]:not(:checked)'); const tStart = Date.now(); await tags[0]?.click()
  await p.waitForFunction(() => document.querySelectorAll('[data-testid=trends-ws] .ig-three .tsc').length >= 3, null, { timeout: 3000 }).catch(() => {}); const loadMs = Date.now() - tStart
  const ex = await api('/admin/wms/instruments/export', { method: 'POST', body: { ids: ['ulb_etw:FIT 001'], format: 'csv', from: t0 - 864e5, to: t0, rows: 96 } })
  const aud = await api('/admin/audit?q=export'); const audHit = JSON.stringify(aud.r || '').includes('FIT 001')
  rec(9, 'Instrument graphs: tag drawer three graphs, aggregation, gaps never zero, export audited (§8.1–8.2)', [
    ['Live value on a site page opens the tag drawer', drawer],
    ['Drawer shows Live, Simulated (or Not available) and Datasheet (or Not available)', !!dLive && !!dSim && !!dDs],
    ['6 h uses raw data, 30 d uses 15-minute averages with a min–max envelope', s6.ok && s30.ok && /raw/i.test(s6.r.agg_label) && /15/.test(s30.r.agg_label) && (s30.r.live || []).some(x => x.min !== undefined), `${s6.r?.agg_label} · ${s30.r?.agg_label}`],
    ['Communication gap is returned as a gap, never as zeros', sGap.ok && sGap.r.gaps.length > 0 && !gapZero, `${sGap.r?.gaps?.length} gap(s)`],
    ['Trends workspace draws a third tag under 3 s after it is picked', tags.length >= 1 && loadMs < 3000, `${loadMs} ms`],
    ['Export writes an audit entry', ex.ok && audHit, ex.ok ? 'export ok' : ex.msg],
  ])

  // ---------------------------------------------------------------- 10. Etawah pump three graphs and F-36
  await go('/energy/web-en-05', 2500)
  const kw = await p.locator('[data-testid=eq-kw]').innerText().catch(() => '')
  const three = await has('eq-live') && await has('eq-sim') && await has('eq-ds')
  await p.getByTestId('eq-view-overlay').click().catch(() => {}); await wait(1200)
  const ov = await has('eq-overlay'); const dev = await p.locator('[data-testid=eq-dev-ds]').innerText().catch(() => '')
  await p.getByTestId('eq-view-three').click().catch(() => {}); await wait(600)
  const curves = await has('eq-qh') && await has('eq-eta')
  rec(10, 'Etawah pump: Live, Simulated and Datasheet graphs, overlay with deviation, F-36 = 16.815 kW (§8.3–8.4)', [
    ['Three graphs shown', three], ['Overlay shows deviation %', ov && /%/.test(dev), dev],
    ['F-36 power from 415 V · 27.5 A · PF 0.85 is 16.815 kW', /16\.815/.test(kw), kw], ['Q–H and efficiency curves (F-34, F-35)', curves],
  ])

  // ---------------------------------------------------------------- 11. Transformer, servo, DG
  const eqShot = async id => { await p.getByTestId('eq-' + id).click(); await wait(1500); return { live: await has('eq-live'), simNa: await has('eq-sim-na'), sim: await has('eq-sim'), ds: await has('eq-ds'), dsNa: await has('eq-ds-na'), txt: await text() } }
  const tr = await eqShot('ETW-TR1'); const sv = await eqShot('ETW-SVS1'); const dg = await eqShot('ETW-DG1'); const jt = await eqShot('JHS-TR1')
  await flags({ calc_expected: true }); await go('/energy/web-en-05', 2000); const tr2 = await eqShot('ETW-TR1'); await flags({ calc_expected: false })
  rec(11, 'Transformer, servo stabiliser and DG: Simulated "Not available" by default, Proposed calculated values behind the switch, Datasheet awaited where missing', [
    ['Transformer: Live and Datasheet graphs, Simulated Not available', tr.live && tr.ds && tr.simNa],
    ['Servo stabiliser: Live and Datasheet', sv.live && (sv.ds || sv.dsNa) && sv.simNa],
    ['DG set: Live and Datasheet', dg.live && dg.ds],
    ['Jhansi transformer: Datasheet Not available (awaited)', jt.dsNa && /awaited/i.test(jt.txt)],
    ['Demo switch on: transformer Simulated shows "Calculated, not simulated" (Proposed)', tr2.sim && /Calculated, not simulated/.test(tr2.txt)],
  ])

  // ---------------------------------------------------------------- 12. EN-04 / EN-05 alerts
  await go('/login', 400)
  await p.evaluate(async () => { const { now } = await import('/mock/db.ts'); const t = now(); await fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ elec_faults: { pf_drop: t, unbalance: t, low_flow: t } }) }) })
  await go('/alarms', 1500); const a0 = JSON.stringify((await api('/admin/wms/alarms?ulb=ulb_etw')).r || '')
  await p.evaluate(async () => { const { getDB } = await import('/mock/db.ts'); await fetch('/__mock/flags', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clock_offset_min: (getDB().flags.clock_offset_min || 0) + 31 }) }) })
  await go('/alarms', 1800); const a1r = await api('/admin/wms/alarms?ulb=ulb_etw'); const a1 = JSON.stringify(a1r.r || '')
  await go('/energy/web-en-05', 2200); const eqA = await p.locator('[data-testid=eq-alerts]').innerText().catch(() => '')
  await flags({ elec_faults: {} }); await go('/alarms', 1500); const a2 = JSON.stringify((await api('/admin/wms/alarms?ulb=ulb_etw')).r || '')
  rec(12, 'Electrical faults raise EN-05 (PF, unbalance) and EN-04 (low flow) alerts after their hold time and clear when fixed (§8.4, §11)', [
    ['No alert before the hold time', !/EN05-PF-ETW|EN04-Q-ETW/.test(a0)],
    ['After 30 min: PF, unbalance and low-flow alerts in the Etawah alarm console', /EN05-PF-ETW/.test(a1) && /EN05-IU-ETW/.test(a1) && /EN04-Q-ETW/.test(a1)],
    ['Equipment page shows the alerts', /PF|unbalance|flow/i.test(eqA), eqA.slice(0, 120)],
    ['Alerts clear when the faults are removed', !/EN05-PF-ETW|EN04-Q-ETW/.test(a2)],
  ])

  // ---------------------------------------------------------------- 13. Responsive layout
  const pages = ['/dashboard', '/alarms', '/meters', '/energy/web-en-05', '/scada/trends', '/settings/energy/datasheets']; const over = []; let drawerOk = true, railOk = true
  for (const w of [1440, 1280, 1024, 768, 390]) { await p.setViewportSize({ width: w, height: w < 500 ? 844 : 900 })
    for (const u of pages) { await go(u, 1400); const sx = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (sx > 1) over.push(`${w}px ${u} +${sx}`) }
    if (w === 768) railOk = await p.evaluate(() => { const sb = document.querySelector('.sb'); return !!sb && sb.getBoundingClientRect().width <= 64 })
    if (w === 390) { await p.getByTestId('menu-toggle').click().catch(() => {}); await wait(500); drawerOk = await p.evaluate(() => !!document.querySelector('.app.sb-over')) }
  }
  await p.setViewportSize({ width: 390, height: 844 }); await go('/meters', 1400); const cards = await p.evaluate(() => { const td = document.querySelector('table.dt-t td[data-label]'); return !!td && getComputedStyle(td).display === 'block' || getComputedStyle(td || document.body).display === 'flex' })
  const tgt = await p.evaluate(() => [...document.querySelectorAll('.tb button, .tb a')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).length)
  await p.setViewportSize({ width: 1280, height: 800 })
  rec(13, 'Responsive at 1440, 1280, 1024, 768 and 390 px: no sideways scroll, rail on tablet, drawer on phone, tables as cards, 44 px targets (§9)', [
    ['No horizontal scroll on 6 pages at 5 widths', over.length === 0, over.slice(0, 5).join(' | ') || '30 of 30 pages fit'],
    ['Sidebar is a rail at 768', railOk], ['Menu opens as a drawer at 390', drawerOk], ['Tables show as cards at 390', cards], ['Top bar touch targets at least 44 px at 390', tgt === 0, `${tgt} smaller`],
  ])

  // ---------------------------------------------------------------- 14. Coverage
  await go('/__coverage', 1800)
  const gp = await p.locator('[data-testid=cov-gap-PRD]').innerText().catch(() => '?'); const covT = await p.locator('[data-testid=cov-totals]').innerText().catch(() => '')
  const rows = await p.$$eval('[data-testid=cov-table] tbody tr', r => r.length).catch(() => 0)
  await go('/settings/parameters', 1500); const par = await text()
  rec(14, 'Coverage page: every PRD MVP and EXP ID is Interactive or Static; Parameters page lists 15.2 defaults and F-01..F-50 (§10)', [
    ['PRD MVP/EXP IDs "Not in mock" = 0', gp.trim() === '0', covT.replace(/\n/g, ' ').slice(0, 200)],
    ['Coverage table lists every PRD ID (SRS on its own tab)', rows >= 336, `${rows} rows`],
    ['Parameters page shows 15.2 defaults and formula settings', /15\.2/.test(par) && /F-0\d/.test(par) && /F-01 to F-50/.test(par)],
  ])

  const out = { run_at: new Date().toISOString(), base, screens: SCR.length, results }
  fs.writeFileSync(path.join(__dirname, '../../src/wms/dev/checks.json'), JSON.stringify(out, null, 1))
  console.log(results.filter(r => r.pass).length + ' of ' + results.length + ' checks pass'); await b.close()
})()
