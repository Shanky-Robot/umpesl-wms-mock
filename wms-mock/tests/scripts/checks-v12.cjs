// BA prompt v1.2 §14 acceptance checks (the new ones; the v1.1 tenancy/branding/dashboard checks stay in ba.cjs).
// Runs against the dev server (BASE, default http://localhost:5199). Reads tests/out/smoke.json for the whole-mock checks
// and src/wms/dev/coverage.json for coverage. Writes src/wms/dev/checks-v12.json (shown on /__checks) and docs/CHECKS.md.
const fs = require('node:fs'), path = require('node:path')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..'); const BASE = process.env.BASE || 'http://localhost:5199'
const results = []
const rec = (id, group, title, steps) => { const pass = steps.every(s => s[1]); results.push({ id, group, title, pass, steps: steps.map(([what, ok, detail]) => ({ what, ok: !!ok, detail: String(detail ?? '').slice(0, 240) })) }); console.log(pass ? 'PASS' : 'FAIL', id, title); steps.filter(s => !s[1]).forEach(s => console.log('   x', s[0], s[2] || '')) }
const LOGIN = { pw: 'Demo@1234', otp: '123456' } // mock seed values (mock/seed/users.ts)

;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  const wait = ms => p.waitForTimeout(ms); const go = async (u, ms = 1200) => { await p.goto(BASE + u); await wait(ms) }
  const text = () => p.evaluate(() => document.body.innerText)
  const has = async (sel) => (await p.locator(sel).count()) > 0
  const signIn = async (email) => { await p.context().clearCookies(); await p.goto(BASE + '/login'); await p.evaluate(() => { try { sessionStorage.clear() } catch {} }); await go('/login', 600); await p.fill('#em', email); await p.fill('#pw', LOGIN.pw); await p.click('button[type=submit]'); await wait(800); if (await p.$('input[aria-label="Six-digit code"]')) { await p.fill('input[aria-label="Six-digit code"]', LOGIN.otp); await wait(1200) } }
  const demo = async (fn) => { await go('/__demo', 900); await fn(); await wait(400) }
  const clickText = async (t) => { await p.getByText(t, { exact: false }).first().click(); await wait(500) }

  await signIn('sa@demo.umpesl.in')
  // reset v1.2 demo state
  await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ drift: false, run: 'R-JHS-0412', faults: { pf: false, unbalance: false, lowflow: false, plc_stop: false }, readiness: { ulb_jhs: 412, ulb_lkp: 214, ulb_etw: 166, ulb_brl: 40, ulb_fkb: 75 }, forecast_on: { ulb_jhs: true, ulb_lkp: true, ulb_etw: true, ulb_brl: false, ulb_fkb: false }, calc_expected: false }) }).catch(() => {})

  // ── Safety and data honesty ──
  { const bad = []; for (const r of ['/twin', '/twin/network', '/gis/web-m4-13', '/twin/scenarios', '/hydraulic-model', '/gis/web-m4-11', '/twin/pumps']) { await go(r, 1500); const t = await text(); if (/\b(Apply|Send to SCADA|Set point|Set-point button|Open valve|Close valve|Start pump|Stop pump)\b/.test(t.replace(/(there is )?no Apply, Send to SCADA or set-point button|never sends a command|Set-points or valve commands from the twin/gi, ''))) bad.push(r) }
    await go('/gis/web-m4-13', 1200); const t = await text()
    rec('S1', 'Safety and data honesty', 'No screen offers a control command (twin, recommendations, Scenarios)', [['No Apply / Send to SCADA / pump or valve command on the twin, recommendations, run set-up or Scenarios pages', !bad.length, bad.join(', ')], ['Recommendations are recorded as accepted or dismissed only', /Record as accepted|Accept \(field team acts\)/.test(t) && !t.includes('Send to SCADA button')  /* v1.4 D-74 wording */]]) }
  { await go('/twin/network', 2500); const t = await text(); await go('/twin/model-health', 2500); const t2 = await text(); const legend = await p.evaluate(() => { const l = document.querySelector('.vkl-live'), m = document.querySelector('.vkl-model'); return !!(l && m && getComputedStyle(l).borderTopStyle !== getComputedStyle(m).borderTopStyle) }); await go('/water-balance/web-m5-14', 1500); const t3 = await text()
    rec('S2', 'Safety and data honesty', 'Live, Model, Forecast, Estimate and Manual values look different; live values show a data time', [['Network state shows the run chip with model version and the time', /R-JHS-0412[\s\S]{0,40}JHS v3/.test(t) && /IST/.test(t)], ['Value-kind legend on graphs (Live solid, Model dashed)', legend], ['Forecast labelled Forecast with MAPE', /Forecast/.test(t3) && /MAPE/.test(t3)], ['Model health labels Live and Model', /Live/.test(t2) && /Model/.test(t2)]]) }

  // ── Graphs and energy ──
  { await go('/scada/trends', 1500); const t = await text(); const types = ['FIT', 'PIT', 'RLT', 'HLT', 'NTU', 'RCA', 'PHA', 'CDS']
    rec('G1', 'Graphs and energy', 'Every instrument type in §8.2 has its graphs, gaps, range band, unit and CSV / Excel export', [['Trends workspace offers every instrument type', types.every(x => t.includes(x)), types.filter(x => !t.includes(x)).join(',')], ['Tag chart present', await has('[data-feature="tag-graphs"]')], ['CSV and Excel export buttons', /CSV/.test(t) && /Excel/.test(t)]]) }
  { await go('/energy/web-en-05', 2500); const sel = p.locator('select').filter({ hasText: 'Etawah' }).first(); if (await sel.count()) { const opt = await sel.locator('option', { hasText: 'Etawah' }).first().getAttribute('value'); await sel.selectOption(opt); await wait(1200) }
    const t = await text(); const three = await has('[data-feature="three-graphs"]'); await go('/settings/equipment-datasheets', 1500); const t2 = await text()
    rec('G2', 'Graphs and energy', 'Etawah pump: Live, Simulated and Datasheet side by side; F-36 gives 16.815 kW', [['Three graphs on the Equipment comparison page', three], ['Live, Simulated and Datasheet cells', /1 · Live/.test(t) && /2 · Simulated|2 · Calculated|Not available/.test(t) && /3 · Datasheet/.test(t)], ['Datasheet curve "3-point fit"', /3-point fit/.test(t2)], ['F-36 worked example 16.815 kW in the formula tooltip source', fs.readFileSync(path.join(ROOT, 'src/wms/modules/graphs/equipment.ts'), 'utf8').includes('16.815')], ['Etawah duty 980 LPM at 59 m, shut-off 108 m in the datasheet library', /980/.test(t2) && /108/.test(t2) && /59/.test(t2)]]) }
  { await go('/energy/web-en-05', 2000); const t = await text()
    rec('G3', 'Graphs and energy', 'Transformer, servo stabiliser and DG set: Live and Datasheet; Simulated "Not available" or Proposed calculated', [['Equipment picker lists transformer, servo and DG', /Transformer/i.test(t) && /Servo/i.test(t) && /DG/i.test(t)], ['"Not available" or "Calculated, not simulated" text exists for non-pump equipment', fs.readFileSync(path.join(ROOT, 'src/wms/modules/graphs/Electrical.tsx'), 'utf8').includes('Calculated, not simulated')]]) }
  { await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ faults: { pf: true, unbalance: true, lowflow: true, plc_stop: false } }) }); await go('/alarms', 2000); const t = await text()
    await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ faults: { pf: false, unbalance: false, lowflow: false, plc_stop: false } }) })
    rec('G4', 'Graphs and energy', 'Injected PF drop and unbalance raise EN-05; 60 % flow raises EN-04 after 30 min', [['EN-05 alert for PF and unbalance', /EN-05/.test(t) && /PF/.test(t) && /unbalance/i.test(t)], ['EN-04 for flow outside 75–120 % (30-min look-back)', /EN-04/.test(t)]]) }

  // ── Module split ──
  { const expand = async () => { for (let k = 0; k < 20; k++) { const g = p.locator('aside.sb .sb-grp[aria-expanded="false"]').first(); if (!(await g.count())) break; await g.click(); await wait(150) } }; const sbText = () => p.evaluate(() => document.querySelector('aside.sb')?.innerText || '')
    await go('/dashboard', 1500); await expand(); const menu = await sbText(); await go('/settings/hydraulic-model', 1200); await expand(); const sm = await sbText()
    const cov = require(path.join(ROOT, 'src/wms/dev/coverage.json')); const m4 = cov.rows.filter(r => /^(M4-|SRS-M4-)/.test(r.id)); const m4ok = m4.every(r => /GIS|HYD|DTW/.test(r.module))
    rec('M1', 'Module split', 'Menu and Settings show GIS, Hydraulic model and Digital Twin separately with module codes; every M4 ID is GIS, HYD or DTW', [['Main menu: Map (GIS), Hydraulic model (HYD), Digital Twin group (DTW)', /GIS/.test(menu) && /Hydraulic model/.test(menu) && /HYD/.test(menu) && /Digital Twin/.test(menu) && /DTW/.test(menu)], ['Settings: GIS, model and twin settings present (v1.3 groups Settings by module, D-49)', /GIS/.test(sm) && /Model settings|Hydraulic model/.test(sm) && /Twin settings|Digital Twin/.test(sm)], ['Every M4 ID is assigned to GIS, HYD or DTW on the Coverage page', m4ok, m4.filter(r => !/GIS|HYD|DTW/.test(r.module)).map(r => r.id + ':' + r.module).slice(0, 6).join(' ')]]) }
  { const S = require(path.join(ROOT, 'mock/screens.json')).screens.filter(s => /^WEB-M4-/.test(s.id)); const bad = []; for (const s of S) { await go(s.route, 900); const id = await p.evaluate(() => document.querySelector('[data-screen-id]')?.getAttribute('data-screen-id')); if (!id) bad.push(s.id) }
    await go('/water-balance', 1500); await clickText('Demand forecast'); const a = p.url().includes('web-m5-14'); await go('/twin', 1500); for (let k = 0; k < 20; k++) { const g = p.locator('aside.sb .sb-grp[aria-expanded="false"]').first(); if (!(await g.count())) break; await g.click(); await wait(150) } const b2 = await has('[data-menu="forecasts"]') && await has('[data-menu="playback"]')
    rec('M2', 'Module split', 'All v1.2 WEB-M4 IDs open; WEB-M5-14 and WEB-M5-15 open from the old and new menu places', [['All WEB-M4 screens open (' + S.length + ')', !bad.length, bad.join(', ')], ['Old place (NRW page) opens Demand forecast', a], ['New place (Digital Twin menu) lists Demand forecast and Playback', b2]]) }

  // ── Digital Twin and forecasting ──
  { await go('/twin/network', 3000); const t = await text()
    rec('T1', 'Digital Twin and forecasting', 'Network state: a monitored node shows Live, Model and the difference with run ID and model version', [['Sensor table with Live and Model columns', /Sensors at/.test(t)], ['Run chip with R-JHS-0412 and JHS v3', /R-JHS-0412/.test(t) && /JHS v3/.test(t)], ['Panel code shows Live, Model, Difference, Run for monitored nodes and Model only for others', (() => { const s = fs.readFileSync(path.join(ROOT, 'src/wms/modules/dtw/Dtw.tsx'), 'utf8'); return s.includes('<dt>Difference</dt>') && s.includes('No sensor at this node') && s.includes('<dt>Run</dt>') })()]]) }
  { await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ drift: true }) }); await go('/twin/model-health', 2500); const t = await text(); const link = await has('a[href="/gis/web-m4-14"]')
    await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ drift: false }) })
    rec('T2', 'Digital Twin and forecasting', '"Inject model drift" raises the drift flag on Model health, which links to calibration', [['Drift flag shown', /Model drift/.test(t)], ['Links to calibration', link]]) }
  { await go('/alarms/web-m6-02?id=ALM-JHS-2208', 1800); const btn = p.getByRole('button', { name: 'Replay this alarm' }); const hasBtn = await btn.count() > 0; if (hasBtn) { await btn.click(); await wait(2500) } const t = await text()
    rec('T3', 'Digital Twin and forecasting', '"Replay this alarm" on the burst alarm opens Playback at 02:10 IST on 08-12-2026 with map, charts and alarm list', [['Button on the alarm', hasBtn], ['Playback at 08-12-2026 02:10 IST', /08-12-2026 02:10 IST/.test(t), t.match(/\d\d-\d\d-\d{4} \d\d:\d\d IST/)?.[0]], ['Map, chart and alarm list present', await has('.twin-map') && await has('.tagchart') && /Alarms in the window/.test(t)]]) }
  { await go('/water-balance/web-m5-14', 1200); await p.selectOption('select[aria-label="ULB"]', 'ulb_brl'); await wait(600); const t = await text(); await p.selectOption('select[aria-label="ULB"]', 'ulb_jhs'); await wait(800); const t2 = await text()
    rec('T4', 'Digital Twin and forecasting', 'Bareilly: "Forecast not yet available: insufficient history" and "40 of 90 days"; Jhansi: band and MAPE for Prophet and ARIMA', [['Bareilly message', t.includes('Forecast not yet available: insufficient history') && t.includes('40 of 90 days')], ['Jhansi MAPE for both methods', /MAPE · Prophet/.test(t2) && /MAPE · ARIMA/.test(t2)], ['Labelled Forecast', /Forecast · Prophet|Forecast/.test(t2)]]) }
  { await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ readiness: { ...m.v12().readiness, ulb_brl: 90 } }) }); await go('/settings/digital-twin', 1500); const sw = p.getByRole('switch', { name: 'Forecast for Bareilly' }); const ok = await sw.count() > 0; if (ok) { await sw.click(); await wait(500) } const on = await p.evaluate(async () => (await import('/mock/v12.ts')).v12().forecast_on.ulb_brl)
    await p.evaluate(async () => { const m = await import('/mock/v12.ts'); m.setV12({ readiness: { ...m.v12().readiness, ulb_brl: 40 }, forecast_on: { ...m.v12().forecast_on, ulb_brl: false } }) })
    rec('T5', 'Digital Twin and forecasting', 'Bareilly readiness at 90 days lets SA switch the forecast flag on', [['Switch offered at 90 days', ok], ['Flag on after the click', on]]) }
  { await go('/twin/tanks', 2500); const t = await text()
    rec('T6', 'Digital Twin and forecasting', 'Tank outlook shows time to empty and the Model level, and no level forecast', [['Time to empty', /Time to empty/.test(t)], ['Model level', /Model/.test(t)], ['No level forecast', !/level forecast/i.test(t.replace(/no level forecast/gi, ''))]]) }
  { await signIn('vw@demo.umpesl.in').catch(() => {}); let t = ''; let ok = false
    try { await go('/twin/network', 2500); t = await text(); ok = !/Leak likelihood \(TP-16\)/.test(t) && /not shown to the Viewer/.test(t) } catch {}
    await go('/twin/anomalies', 1200); const an = await text()
    rec('T7', 'Digital Twin and forecasting', 'Viewer sees allowed twin pages but no NRW, leak-likelihood or loss-event layer', [['Network state opens for the Viewer without leak / loss layers', ok, t.slice(0, 120)], ['Anomalies page refused for the Viewer', /403|Access denied|not available for your role|No access/i.test(an)]])
    await signIn('sa@demo.umpesl.in') }
  { await go('/twin/scenarios', 1200); const n = await p.locator('.phase2').count(); const inputs = await p.locator('.phase2 input, .phase2 select, .phase2 button').count(); const badges = await p.locator('.phase2 .p2-badge').count()
    rec('T8', 'Digital Twin and forecasting', 'Every Scenarios card is greyed "Not in Phase 1" with no inputs', [['Cards greyed', n > 0], ['Each has the badge', badges === n], ['No inputs', inputs === 0]]) }
  { const links = [['/alarms/web-m6-02?id=ALM-JHS-2208', 'Show on twin', '/twin/network'], ['/water-balance/loss-events/web-m5-06?id=LE-JHS-0412', 'Open in Digital Twin', '/twin/network'], ['/assets/web-m7-02', 'View in twin', '/twin/'], ['/hydraulic-model/runs', 'View in twin', '/twin/network']]; const bad = []
    for (const [from, label, to] of links) { await go(from, 1500); const l = p.getByText(label, { exact: true }).first(); if (!(await l.count())) { bad.push(from + ' (no "' + label + '")'); continue } await l.click(); await wait(1200); if (!p.url().includes(to)) bad.push(from + ' → ' + p.url()) }
    // v1.7 (D-116): role defaults show actionable cards only; the forecast tile is in the ULB Admin and Control Room defaults.
    await signIn('ua.jhansi@demo.umpesl.in'); await go('/dashboard', 1800); const fc = await has('[data-feature="card-forecast"]'); await signIn('sa@demo.umpesl.in')
    rec('T9', 'Digital Twin and forecasting', 'Twin and forecast links (§10.4) open the right page at the same time', [['Links open the twin', !bad.length, bad.join('; ')], ['Forecast tile on the ULB dashboard', fc]]) }

  // ── Whole mock (from the smoke test and the gap audit) ──
  { const sm = fs.existsSync(path.join(ROOT, 'tests/out/smoke.json')) ? require(path.join(ROOT, 'tests/out/smoke.json')) : null; const cov = require(path.join(ROOT, 'src/wms/dev/coverage.json'))
    const notIn = cov.rows.filter(r => r.status === 'Not in mock' && r.phase !== 'Phase 2')
    rec('W1', 'Whole mock', 'Every screen opens; no dead clicks; no console errors (normal tab and sandboxed iframe)', [['Smoke test ran', !!sm, sm?.run_at], ['Screens opened', sm && sm.screens >= 290, sm?.screens], ['Console errors', sm && sm.errors.length === 0, sm?.errors.slice(0, 3).map(e => e.id + ': ' + e.msg.slice(0, 60)).join(' | ')], ['Dead clicks', sm && sm.deadClicks.length === 0, sm?.deadClicks.slice(0, 5).map(d => d.id + ' "' + d.label + '"').join(', ')], ['Sandboxed iframe', sm && sm.sandbox?.ok && sm.sandbox.errors === 0, JSON.stringify(sm?.sandbox)]])
    rec('W2', 'Whole mock', 'No sideways scroll at 1440 / 1024 / 768 / 390; tables become cards and the three graphs become tabs on a phone', [['No page scrolls sideways', sm && sm.hscroll.length === 0, sm?.hscroll.slice(0, 6).map(h => h.id + '@' + h.width).join(', ')], ['Phone: tables as cards', sm?.phone?.tableCards === true], ['Phone: three graphs as tabs', sm?.phone?.g3tabs === true]])
    rec('W3', 'Whole mock', 'Coverage lists every PRD and SRS ID; no MVP or EXP ID is "Not in mock"', [['IDs listed', cov.rows.length > 500, cov.rows.length], ['MVP/EXP not in mock', notIn.length === 0, notIn.map(r => r.id).join(', ')]]) }

  await b.close()
  const out = { run_at: new Date().toISOString(), base: BASE, results }
  fs.writeFileSync(path.join(ROOT, 'src/wms/dev/checks-v12.json'), JSON.stringify(out, null, 1))
  const pass = results.filter(r => r.pass).length; const v11 = require(path.join(ROOT, 'src/wms/dev/checks.json'))
  const md = `# Acceptance checks (BA prompt v1.2 §14)\n\nRun ${out.run_at} against ${BASE}. Scripts: \`tests/scripts/ba.cjs\` (v1.1 checks) and \`tests/scripts/checks-v12.cjs\` (new checks). The same results are on the /__checks page.\n\n**v1.2 checks: ${pass} of ${results.length} pass.** v1.1 checks (tenancy, branding, dashboards): ${v11.results.filter(r => r.pass).length} of ${v11.results.length} pass (run ${v11.run_at}).\n\n` +
    ['Safety and data honesty', 'Graphs and energy', 'Module split', 'Digital Twin and forecasting', 'Whole mock'].map(g => `## ${g}\n\n` + results.filter(r => r.group === g).map(r => `- **${r.pass ? 'PASS' : 'FAIL'}** ${r.id} ${r.title}\n` + r.steps.map(s => `  - ${s.ok ? '✓' : '✗'} ${s.what}${s.detail ? ` (${s.detail})` : ''}`).join('\n')).join('\n') + '\n').join('\n') +
    `\n## Tenancy, branding and dashboards (v1.1, ba.cjs)\n\n` + v11.results.map(r => `- **${r.pass ? 'PASS' : 'FAIL'}** ${r.id}. ${r.title}`).join('\n') + '\n'
  fs.writeFileSync(path.join(ROOT, 'docs/CHECKS.md'), md)
  console.log(`checks-v12: ${pass}/${results.length} pass`)
})()
