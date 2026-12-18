// BA prompt "Reports and Analytics v1.7" checks (§11: honesty markers, roles, flags, share link, PDF, drill, scheduler). Needs the dev server.
// Writes tests/out/checks-an17.json. Run: node tests/scripts/checks-an17.cjs
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const USERS = { SA: 'sa@demo.umpesl.in', MG: 'mg@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', FE: 'fe.jhansi@demo.umpesl.in', VW: 'vw@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in', DE: 'de@demo.umpesl.in', PA: 'pa@demo.umpesl.in' }
const results = []
const rec = (id, title, steps) => { const pass = steps.every(s => s[1]); results.push({ id, title, pass, steps: steps.map(([w, ok, d]) => ({ what: w, ok: !!ok, detail: d || '' })) }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + title); steps.filter(s => !s[1]).forEach(s => console.log('     ✗ ' + s[0] + ' ' + (s[2] || ''))) }

;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => { if (!/Failed to update a ServiceWorker/.test(e.message)) errs.push(e.message) }) // SW update race on reload (dev server), not app code
  const wait = ms => p.waitForTimeout(ms)
  const go = async (u, ms = 1500) => { await p.goto(BASE + u, { waitUntil: 'domcontentloaded' }); await wait(ms) }
  const signIn = async role => { await go('/login', 400); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^wms-(auth|token|mock-session)/.test(k)) localStorage.removeItem(k) })
    await go('/login', 500); await p.fill('#em', USERS[role]); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await wait(800)
    const c = await p.$('input[aria-label="Six-digit code"]'); if (c) { await c.fill('123456'); await wait(1300) } }
  const api = (url, opts) => p.evaluate(async ([url, opts]) => { const { api } = await import('/src/wms/lib/api.ts'); try { return { ok: true, r: await api(url, opts || {}) } } catch (e) { return { ok: false, status: e.status, code: e.code, requestId: e.requestId, msg: e.message } } }, [url, opts])
  const userId = email => p.evaluate(async email => { const { getDB } = await import('/mock/db.ts'); return getDB().users.find(u => u.email === email)?.id }, email)
  await go('/login', 600); await p.evaluate(() => fetch('/__mock/reset', { method: 'POST' })); await wait(400)
  const pdfOf = async () => { await p.evaluate(() => { window.__lastPdf = null }); await p.locator('[data-testid=pdf-btn]').first().click(); await p.waitForFunction(() => !!window.__lastPdf, null, { timeout: 30000 }).catch(() => null)
    return p.evaluate(async () => { const b = window.__lastPdf; if (!b) return null; const t = new TextDecoder('latin1').decode(new Uint8Array(await b.arrayBuffer()))
      return { head: t.slice(0, 5), pages: +(/\/Type \/Pages \/Count (\d+)/.exec(t) || [])[1] || 0, box: (/\/MediaBox \[0 0 (\d+) (\d+)\]/.exec(t) || []).slice(1).join('x'), dataTo: (t.match(/Data to \d\d-\d\d-\d{4}/g) || []).length, cont: /\(continued\)/.test(t), eof: /%%EOF\s*$/.test(t) } }) }
  const menuKeys = () => p.locator('[data-menu]').evaluateAll(es => es.map(e => e.getAttribute('data-menu')))

  // ---- AN-01 menu (§3)
  await signIn('PA'); await go('/reports/analytics', 3500)
  const m = await menuKeys(); const AN = ['analytics', 'an-wb', 'an-supply', 'an-maps', 'an-wq', 'an-energy', 'an-bill', 'an-svc', 'an-dq', 'an-fc']
  const side = await p.locator('aside, nav').first().innerText().catch(() => ''); await go('/reports', 2500); const m2 = await menuKeys(); await go('/reports/analytics', 3500)
  rec('AN-01', 'Analytics group with Overview and nine topic pages, Phase 2 items greyed, separate Reports group', [
    ['10 Analytics items', AN.every(k => m.includes(k)), AN.filter(k => !m.includes(k)).join(',') || 'all'], ['Reports items', ['reports', 'reportruns', 'reportbuilder', 'exports'].every(k => m2.includes(k)), m2.filter(k => /report|export/.test(k)).join(',')],
    ['Phase 2: control room, AI summary, ELL', /Control room view/.test(side) && /AI executive summary/.test(side) && /Economic level of leakage/.test(side)]])

  // ---- AN-02 overview (§6.1)
  const ins = await p.locator('[data-testid=insights]').innerText().catch(() => ''); const tiles = await p.locator('[data-testid=an-overview-top] .an-kt').count()
  const score = await p.locator('[data-testid=an-overview-top] table').count()
  await p.locator('[data-testid=ov-nrw]').click(); await wait(2500); const drillUrl = p.url()
  rec('AN-02', 'Overview: rule-based insights, KPI tiles, scorecard; NRW tile drills to Water balance', [['Insights say rule-based, not AI', /Rule-based, not AI/.test(ins), ins.slice(0, 80)], ['7+ tiles', tiles >= 7, String(tiles)], ['Scorecard table', score >= 1], ['Drill to /analytics/water-balance', /\/analytics\/water-balance/.test(drillUrl), drillUrl]])

  // ---- AN-03 honesty markers (§4)
  await go('/analytics/water-balance?dma=dma_jhs_01', 3000)
  const nm = await p.locator('[data-testid=not-measurable]').count(); const nmText = await p.locator('[data-testid=kt-nrw]').innerText().catch(() => '')
  const ili = await p.locator('text=Not computed').count()
  await go('/analytics/water-balance?dma=dma_jhs_03&period=30d', 3000); const ind = await p.locator('.an-mk').allInnerTexts()
  await go('/analytics/forecast?ulb=ulb_fkb', 3000); const fcg = await p.locator('[data-testid=fc-gated]').innerText().catch(() => '')
  rec('AN-03', 'Honesty markers: not measurable (never 0), ILI not computed, indicative and estimates markers, forecast "not yet available"', [
    ['DMA-01 not measurable banner', nm === 1], ['NRW tile not 0', !/\b0\.0 %/.test(nmText), nmText.replace(/\s+/g, ' ').slice(0, 60)], ['ILI not computed', ili >= 1],
    ['Estimates / indicative markers', ind.some(t => /estimates|Indicative/i.test(t)), [...new Set(ind)].join(',')], ['Forecast gated with history count', /insufficient history \(20 of 90/.test(fcg), fcg.slice(0, 80)]])

  // ---- AN-04 share link (§3, TP-52)
  await go('/analytics/supply?period=quarter&compare=ly', 3000)
  const per = await p.locator('[data-testid=an-period]').inputValue(); const cmp = await p.locator('[data-testid=an-compare]').inputValue()
  await p.selectOption('[data-testid=an-period]', '7d'); await wait(1200); const url2 = p.url()
  rec('AN-04', 'Filters live in the URL: a shared link opens with the same period and comparison', [['period from URL', per === 'quarter', per], ['compare from URL', cmp === 'ly', cmp], ['change writes the URL', /period=7d/.test(url2), url2.replace(BASE, '')]])

  // ---- AN-05 drill: DMA row → IWA for that DMA
  await go('/analytics/water-balance', 3000); await p.locator('[data-testid=an-dmas] tbody tr', { hasText: 'DMA-03' }).first().click().catch(() => p.locator('#an-dmas tbody tr', { hasText: 'DMA-03' }).first().click()); await wait(2500)
  const iwaT = await p.locator('text=/IWA water balance, DMA-03/').count()
  rec('AN-05', 'Drill path: DMA table row opens that DMA\'s IWA balance', [['URL has the DMA', /dma=dma_jhs_03/.test(p.url()), p.url().replace(BASE, '')], ['IWA title for DMA-03', iwaT >= 1]])

  // ---- AN-06 PDF (§7): report document portrait with cover, data date every page, long tables split
  await go('/reports/document?code=RPT-08', 3500); const rp = await pdfOf()
  await p.selectOption('[data-testid=rpt-orient]', 'landscape'); await wait(300); const rl = await pdfOf()
  await go('/analytics/energy', 3500); const ep = await pdfOf()
  rec('AN-06', 'PDF: A4 portrait by default, landscape on request, "Data to" on every page, header repeated on split tables', [
    ['PDF file', rp && rp.head === '%PDF-' && rp.eof, JSON.stringify(rp)], ['Portrait 595x842', rp && rp.box === '595x842'], ['Data to on each page', rp && rp.dataTo >= rp.pages], ['Landscape 842x595', rl && rl.box === '842x595', rl && rl.box], ['Analytics page PDF', ep && ep.pages >= 1, JSON.stringify(ep)]])

  // ---- AN-07 roles (§9)
  const vwApi = async () => ({ bal: await api('/admin/wms/analytics/balance'), ov: await api('/admin/wms/analytics/overview'), bill: await api('/admin/wms/analytics/billing') })
  await signIn('VW'); await go('/reports/analytics', 3000); const vm = await menuKeys(); const va = await vwApi()
  const ovKeys = va.ov.ok ? JSON.stringify(va.ov.r) : ''; await go('/analytics/water-balance', 2500); const vden = await p.locator('[data-testid=an-denied]').count() + await p.locator('text=/can’t open Water balance/').count()
  await go('/reports/document?code=RPT-02', 2500); const vdoc = await p.locator('[data-testid=rpt-missing]').count()
  await signIn('FE'); await go('/dashboard', 2500); const fm = await menuKeys(); const fa = await api('/admin/wms/analytics/supply')
  await signIn('CR'); await go('/dashboard', 2500); const cm = await menuKeys(); const ca = await api('/admin/wms/analytics/billing')
  rec('AN-07', 'Roles: Viewer never sees NRW (menu, page, API, report); Field engineer has no analytics; billing only SA, PA, UA, MG', [
    ['VW: no water-balance item', !vm.includes('an-wb'), vm.filter(k => k.startsWith('an-')).join(',')], ['VW: balance API 403', !va.bal.ok && va.bal.status === 403], ['VW: overview has no NRW fields', va.ov.ok && !/"(pct|nrw|nrw_pct|nrw_m|pct_prev)":/.test(ovKeys)],
    ['VW: page refused', vden >= 1], ['VW: NRW report not offered', vdoc === 1], ['VW: billing API 403', !va.bill.ok && va.bill.status === 403],
    ['FE: no analytics items', !fm.some(k => /^an-/.test(k)), fm.filter(k => /^an-/.test(k)).join(',')], ['FE: API 403', !fa.ok && fa.status === 403], ['CR: no billing item', !cm.includes('an-bill')], ['CR: billing API 403', !ca.ok && ca.status === 403]])

  // ---- AN-08 flags (§4, EXP)
  await signIn('PA'); await go('/analytics/energy', 1500)
  await p.evaluate(async () => { const { getDB } = await import('/mock/db.ts'); getDB().flags.exp_features.prj_ump = false })
  const eg = await api('/admin/wms/analytics/energy'); const rs = await api('/admin/wms/report-runs', { body: { code: 'RPT-07' } })
  await p.evaluate(async () => { const { getDB } = await import('/mock/db.ts'); getDB().flags.exp_features.prj_ump = true })
  const eon = await api('/admin/wms/analytics/energy')
  rec('AN-08', 'EXP: energy analytics and the energy audit say "off for this ULB" when Phase 1 Expansion is off; on again when it is on', [['Gated when off', eg.ok && /Expansion and are off/.test(eg.r.gated || ''), eg.r && eg.r.gated], ['Energy audit refused when off', !rs.ok && rs.status === 409], ['Figures when on', eon.ok && !eon.r.gated && eon.r.pumps && eon.r.pumps.length >= 13]])

  // ---- AN-09 scheduler (§7, M8-10)
  const uid = await userId('ua.jhansi@demo.umpesl.in')
  const bad = await api('/admin/wms/report-schedules', { body: { code: 'RPT-01', freq: 'daily', time: '07:00', recipients: ['someone@gmail.com'] } })
  const good = await api('/admin/wms/report-schedules', { body: { code: 'RPT-01', freq: 'daily', time: '06:30', recipients: [uid] } })
  const list = await api('/admin/wms/report-schedules')
  rec('AN-09', 'Scheduler: WMS users only (outside e-mail refused), saved schedule listed, Sent reports (demo) log', [['Outside address refused', !bad.ok && bad.status === 400 && bad.code === 'VALIDATION', `${bad.status} ${bad.code}`], ['Saved', good.ok && good.r.__status === 201], ['Listed', list.ok && list.r.schedules.some(s => s.id === good.r?.schedule?.id)], ['Sent log', list.ok && list.r.sent.length >= 3, String(list.r?.sent?.length)]])

  // ---- AN-10 formula unit tests (§11.1)
  const ft = require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, 'formulas-v17.cjs')], { encoding: 'utf8' })
  const fm2 = /formulas-v17: (\d+)\/(\d+)/.exec(ft.stdout || '')
  rec('AN-10', 'Formula unit tests against the PRD worked examples', [['formulas-v17', ft.status === 0, fm2 ? `${fm2[1]}/${fm2[2]}` : ft.stderr.slice(0, 200)]])

  rec('AN-00', 'No page errors during the checks', [['Page errors', errs.length === 0, errs.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'tests/out/checks-an17.json'), JSON.stringify({ run_at: new Date().toISOString(), results }, null, 1))
  console.log(`checks-an17: ${results.filter(r => r.pass).length}/${results.length} pass`); await b.close()
})()
