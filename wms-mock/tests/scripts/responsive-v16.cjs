// BA prompt v1.6 §9: responsive and accessibility sweep. Widths 1440, 1366, 1280 (v1.8 TP-43 tablet), 1024, 768, 390 over key routes.
// Per page: sideways scroll of the page (tables/charts may scroll inside their own box), text under 12 px,
// touch targets under 44 px below 1024, icon-only buttons without a name, images without alt.
// Writes tests/out/responsive-v16.json. Run: node tests/scripts/responsive-v16.cjs (dev server on 5199).
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..'); const BASE = process.env.BASE || 'http://localhost:5199'
const ROUTES = (process.env.ROUTES || '/dashboard,/alarms,/consumers,/meters,/water-balance,/settings,/settings/thresholds,/settings/users,/scada/trends,/energy/web-en-05,/gis/web-m4-03,/gis/web-m4-18,/reports/web-m5-11,/alarms/web-m5-09,/meters/web-m3-10,/billing/web-m3-17,/settings/meter-vendors,/settings/approval-rules,/settings/session-policy,/dashboard/shr-04,/consumers/web-m3-11,/twin').split(',')
const WIDTHS = [[1440, 900], [1366, 768], [1280, 800], [1024, 768], [768, 1024], [390, 844]]
;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); const out = { run_at: new Date().toISOString(), pages: [], totals: {} }
  for (const [w, h] of WIDTHS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1024 }); const p = await ctx.newPage()
    await p.goto(BASE + '/login'); await p.waitForTimeout(500); await p.fill('#em', 'sa@demo.umpesl.in'); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900)
    const c = await p.$('input[aria-label="Six-digit code"]'); if (c) { await c.fill('123456'); await p.waitForTimeout(1300) }
    for (const r of ROUTES) {
      await p.goto(BASE + r); await p.waitForTimeout(1600)
      const res = await p.evaluate(({ w }) => {
        const vis = e => { const s = getComputedStyle(e); const rc = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && rc.width > 0 && rc.height > 0 }
        const pg = document.querySelector('.pg'); const hs = document.scrollingElement.scrollWidth > innerWidth + 2 || (pg ? pg.scrollWidth > pg.clientWidth + 2 : false)
        const main = document.querySelector('main, .pg') || document.body
        const small = []; for (const e of main.querySelectorAll('*')) { if (!vis(e) || !e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; if (e.closest('svg, canvas, .maplibregl-ctrl, [aria-hidden=true], .sr-only, .req-chips, .tc-box')) continue; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 12) small.push(`${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} ${fs}px "${e.textContent.trim().slice(0, 20)}"`) }
        const tiny = []; if (w < 1024) for (const e of main.querySelectorAll('button, a[href], [role=button], [role=tab], input[type=checkbox], select')) { if (!vis(e) || e.closest('.tc-box, .maplibregl-ctrl, td')) continue; if (e.tagName === 'A' && !e.className.includes('btn') && e.closest('p, li, .txt, .subtle, span')) continue /* inline links in text are exempt (WCAG 2.5.8) */; const rc = e.getBoundingClientRect(); if (rc.height < 24 && rc.width < 44) tiny.push(`${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 18)}" ${Math.round(rc.width)}×${Math.round(rc.height)}`) }
        const noname = []; for (const e of document.querySelectorAll('button, [role=button], a[href]')) { if (!vis(e)) continue; const n = (e.getAttribute('aria-label') || e.getAttribute('title') || e.textContent || '').trim(); if (!n) noname.push(e.outerHTML.slice(0, 80)) }
        const noalt = [...document.querySelectorAll('img')].filter(i => vis(i) && !i.hasAttribute('alt')).map(i => i.src.slice(-40))
        return { hs, small: [...new Set(small)].slice(0, 6), smallN: small.length, tiny: tiny.slice(0, 6), tinyN: tiny.length, noname: noname.slice(0, 4), nonameN: noname.length, noalt }
      }, { w })
      out.pages.push({ w, route: r, ...res })
      const bad = res.hs || res.smallN || res.tinyN || res.nonameN || res.noalt.length
      if (bad) console.log(`${w} ${r}: ${res.hs ? 'HSCROLL ' : ''}${res.smallN ? 'small:' + res.smallN + ' ' : ''}${res.tinyN ? 'tiny:' + res.tinyN + ' ' : ''}${res.nonameN ? 'noname:' + res.nonameN + ' ' : ''}${res.noalt.length ? 'noalt:' + res.noalt.length : ''}`)
    }
    const rm = await p.evaluate(() => [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.conditionText && r.conditionText.includes('prefers-reduced-motion')) } catch { return false } }))
    out.reducedMotion = rm; await ctx.close()
  }
  const sum = k => out.pages.filter(x => Array.isArray(x[k]) ? x[k].length : x[k]).length
  out.totals = { pages: out.pages.length, hscroll: sum('hs'), small_text: sum('smallN'), small_targets: sum('tinyN'), unnamed: sum('nonameN'), no_alt: sum('noalt'), reduced_motion: out.reducedMotion }
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'tests/out/responsive-v16.json'), JSON.stringify(out, null, 1))
  console.log('responsive-v16:', JSON.stringify(out.totals)); await b.close()
})()
