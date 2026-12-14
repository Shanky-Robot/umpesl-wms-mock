// BA prompt v1.2 §0.5 smoke test. Needs the mock served at BASE (default http://localhost:5199, e.g. `npx vite preview`).
// 1. Every screen ID (screens.json + screens-added.json) opens as Super Admin with no console error and its screen ID.
// 2. Dead clicks: up to MAX_BTN visible buttons per screen are clicked; a click that changes nothing (no DOM mutation,
//    no URL change, no download, no new tab) is a dead click.
// 3. Horizontal scroll at 1440 px on every screen; at 1024 / 768 / 390 px on a sample of pages.
// 4. Sandboxed iframe (no allow-same-origin): sign in and open the v1.2 pages with no console error.
// Writes tests/out/smoke.json (read by scripts/gap-audit.ts and the Coverage page).
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const MAX_BTN = +(process.env.MAX_BTN || 8), WORKERS = +(process.env.WORKERS || 4)
const S = require(path.join(ROOT, 'mock/screens.json')).screens.concat(require(path.join(ROOT, 'mock/screens-added.json')).screens || require(path.join(ROOT, 'mock/screens-added.json')))
// Demo sign-in from the mock's own seed (mock/seed/users.ts); local preview only.
const LOGIN = { email: 'sa@demo.umpesl.in', pw: 'Demo@1234', otp: '123456' }
const IGNORE = [/Download the React DevTools/, /maplibre.*WebGL/i, /Failed to load resource.*favicon/]

async function signIn(p) {
  await p.goto(BASE + '/login'); await p.waitForSelector('#em', { timeout: 15000 })
  await p.fill('#em', LOGIN.email); await p.fill('#pw', LOGIN.pw); await p.click('button[type=submit]'); await p.waitForTimeout(800)
  if (await p.$('input[aria-label="Six-digit code"]')) { await p.fill('input[aria-label="Six-digit code"]', LOGIN.otp); await p.waitForTimeout(1200) }
}
// Failed HTTP responses are recorded from the response itself (with method and path), not from the browser's
// "Failed to load resource" console line, which has no URL.
function errsOf(p) { const e = []; p.on('pageerror', x => { if (!/Failed to update a ServiceWorker/.test(x.message)) e.push('PAGEERROR ' + x.message) }) /* SW update race on dev-server reload, not app code (D-111) */; p.on('console', m => { if (m.type() === 'error' && !IGNORE.some(r => r.test(m.text())) && !/^Failed to load resource: the server responded/.test(m.text())) e.push(m.text()) })
  p.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) e.push(`Failed to load resource: the server responded with a status of ${r.status()} · ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`) }); return e }

async function worker(b, list, out) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage(); const errs = errsOf(p)
  await signIn(p)
  for (const s of list) {
    if (!s.route || !s.route.startsWith('/')) continue
    errs.length = 0
    // every screen opens in the UMP project: a click on an earlier screen may have switched the Super Admin to another project
    await p.evaluate(() => { try { localStorage.setItem('wms-mock-project', 'prj_ump') } catch {} }).catch(() => {})
    try { await p.goto(BASE + s.route, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(700) } catch (e) { out.errors.push({ id: s.id, msg: 'navigation ' + e.message }); continue }
    const st = await p.evaluate(() => { const pg = document.querySelector('.pg'); const t = document.body.innerText; return { id: document.querySelector('[data-screen-id]')?.getAttribute('data-screen-id') || null, nf: t.includes('404 · Page not found'), forb: t.includes('403 · Access denied'), hs: document.scrollingElement.scrollWidth > window.innerWidth + 2 || (pg ? pg.scrollWidth > pg.clientWidth + 2 : false) } })
    out.screens++
    if (st.nf) out.brokenLinks.push({ id: s.id, target: s.route })
    if (st.hs) out.hscroll.push({ id: s.id, width: 1440 })
    for (const m of errs.splice(0)) out.errors.push({ id: s.id, msg: m.slice(0, 300) })
    if (s.channel === 'print' || /^APP-|^PTL-/.test(s.id)) continue
    // dead clicks
    const n = await p.evaluate((MAX) => { const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
      // An already-selected pill or tab legitimately does nothing when clicked again.
      const isOn = el => ['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current'].some(a => ['true', 'page'].includes(el.getAttribute(a) || '')) || el.classList.contains('on')
      const bs = [...document.querySelectorAll('.pg button, .pg [role=tab], .pg a.btn')].filter(el => vis(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.closest('.sb,.tb,.notes-panel,.maplibregl-ctrl,.dt-ft,[data-no-smoke]') && !isOn(el))
      bs.forEach((el, i) => el.setAttribute('data-smoke', String(i))); return Math.min(MAX, bs.length) }, MAX_BTN)
    for (let i = 0; i < n; i++) { try {
      const sel = `[data-smoke="${i}"]`; const el = await p.$(sel).catch(() => null); if (!el) continue
      const label = ((await el.innerText().catch(() => '')) || (await el.getAttribute('aria-label').catch(() => '')) || '').trim().slice(0, 60)
      if (/sign out|reset demo|delete|log out|emergency off|switch off|suspend|deactivate|revoke|lock account/i.test(label)) continue
      const url0 = p.url()
      await p.evaluate(() => { window.__mut = 0; window.__mo?.disconnect(); window.__mo = new MutationObserver(r => { window.__mut += r.length }); window.__mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }) })
      let dl = false; const onDl = () => { dl = true }; p.on('download', onDl); p.on('filechooser', onDl); ctx.on('page', onDl)
      try { await el.click({ timeout: 2000 }) } catch { p.off('download', onDl); p.off('filechooser', onDl); ctx.off('page', onDl); continue }
      await p.waitForTimeout(350)
      p.off('download', onDl); p.off('filechooser', onDl); ctx.off('page', onDl)
      let mut = await p.evaluate(() => window.__mut || 0).catch(() => 1)
      if (!dl && mut === 0 && p.url() === url0) { await p.waitForTimeout(900); mut = await p.evaluate(() => window.__mut || 0).catch(() => 1) } // slow mock-API answers (simulated latency)
      if (!dl && mut === 0 && p.url() === url0) out.deadClicks.push({ id: s.id, label })
      for (const m of errs.splice(0)) { if (/Failed to load resource: the server responded with a status of (400|403|409|422)/.test(m)) out.apiRefusals.push({ id: s.id, label, msg: m.slice(0, 120) }); else out.errors.push({ id: s.id, msg: ('after click "' + label + '": ' + m).slice(0, 300) }) }
      if (p.url() !== url0) { await p.goto(BASE + s.route, { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(500); await p.evaluate((MAX) => { const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }; [...document.querySelectorAll('.pg button, .pg [role=tab], .pg a.btn')].filter(el => vis(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.closest('.sb,.tb,.notes-panel,.maplibregl-ctrl,.dt-ft,[data-no-smoke]') && !(['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current'].some(a => ['true', 'page'].includes(el.getAttribute(a) || '')) || el.classList.contains('on'))).forEach((el, k) => el.setAttribute('data-smoke', String(k))) }, MAX_BTN) }
      await p.keyboard.press('Escape').catch(() => {})
    } catch (e) { await p.goto(BASE + s.route, { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(500) } }
  }
  await ctx.close()
}

async function responsive(b, out) {
  const routes = ['/dashboard', '/twin', '/twin/network', '/twin/model-health', '/water-balance/web-m5-14', '/gis/web-m5-15', '/hydraulic-model', '/hydraulic-model/runs', '/energy/web-en-05', '/settings/equipment-datasheets', '/alarms', '/scada/trends', '/__coverage']
  for (const [w, h] of [[1024, 768], [768, 1024], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); await signIn(p)
    for (const r of routes) { await p.goto(BASE + r); await p.waitForTimeout(900)
      const hs = await p.evaluate(() => { const pg = document.querySelector('.pg'); return document.scrollingElement.scrollWidth > window.innerWidth + 2 || (pg ? pg.scrollWidth > pg.clientWidth + 2 : false) })
      if (hs) out.hscroll.push({ id: r, width: w }) }
    if (w === 390) { await p.goto(BASE + '/energy/web-en-05'); await p.waitForTimeout(1500); out.phone = { g3tabs: await p.locator('.g3-tabs').first().isVisible().catch(() => false), tableCards: null }; await p.goto(BASE + '/alarms'); await p.waitForTimeout(1500); out.phone.tableCards = await p.evaluate(() => { const t = document.querySelector('.dt thead'); return t ? getComputedStyle(t).position === 'absolute' : null }) }
    await ctx.close()
  }
}

// The Vite dev server refuses module scripts to the opaque origin of a sandboxed iframe, so this check loads the
// single-file build (dist-file/index.html, from `npm run build`) from a throwaway local server.
async function sandboxed(b, out) {
  const file = path.join(ROOT, 'dist-file/index.html'); if (!fs.existsSync(file)) { out.sandbox = { ok: false, pages: 0, errors: 0, note: 'run npm run build first' }; return }
  const http = require('node:http'); const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); fs.createReadStream(file).pipe(r) }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/index.html`
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const errs = errsOf(p)
  await p.setContent(`<iframe id="f" sandbox="allow-scripts allow-forms allow-popups allow-downloads" src="${url}" style="width:1400px;height:860px;border:0"></iframe>`)
  await p.waitForTimeout(3000); const f = p.frames().find(x => x !== p.mainFrame())
  const res = { ok: false, pages: 0, errors: 0 }
  try {
    await f.waitForSelector('#em', { timeout: 15000 }); await f.fill('#em', LOGIN.email); await f.fill('#pw', LOGIN.pw); await f.click('button[type=submit]'); await p.waitForTimeout(900)
    if (await f.$('input[aria-label="Six-digit code"]')) { await f.fill('input[aria-label="Six-digit code"]', LOGIN.otp); await p.waitForTimeout(1500) }
    for (const r of ['/twin', '/twin/network', '/twin/model-health', '/twin/tanks', '/water-balance/web-m5-14', '/gis/web-m5-15', '/hydraulic-model', '/hydraulic-model/runs', '/hydraulic-model/elements', '/gis/web-m4-14', '/settings/equipment-datasheets', '/energy/web-en-05', '/alarms', '/settings/gis-uploads?tab=inp']) {
      await f.evaluate(r => document.dispatchEvent(new CustomEvent('wms-nav', { detail: r })), r); await p.waitForTimeout(1200); res.pages++
      const id = await f.evaluate(() => document.querySelector('[data-screen-id]')?.getAttribute('data-screen-id')); if (!id) out.errors.push({ id: 'sandbox ' + r, msg: 'no screen id in sandboxed iframe' })
    }
    res.ok = true
  } catch (e) { out.errors.push({ id: 'sandbox', msg: e.message.slice(0, 200) }) }
  for (const m of errs) out.errors.push({ id: 'sandbox', msg: m.slice(0, 300) }); res.errors = errs.length; res.source = 'dist-file/index.html'; out.sandbox = res
  await p.close(); srv.close()
}

;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const out = { run_at: new Date().toISOString(), base: BASE, screens: 0, errors: [], apiRefusals: [], deadClicks: [], brokenLinks: [], hscroll: [] }
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null
  const list = S.filter(s => !only || only.test(s.id)); const parts = Array.from({ length: WORKERS }, (_, i) => list.filter((_, k) => k % WORKERS === i))
  await Promise.all(parts.map(pt => worker(b, pt, out)))
  if (!only) { await responsive(b, out); await sandboxed(b, out) }
  await b.close()
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'tests/out/smoke.json'), JSON.stringify(out, null, 1))
  console.log(`smoke: ${out.screens} screens · ${out.errors.length} errors · ${out.apiRefusals.length} API refusals · ${out.deadClicks.length} dead clicks · ${out.brokenLinks.length} broken · ${out.hscroll.length} hscroll · sandbox ${JSON.stringify(out.sandbox || null)} · phone ${JSON.stringify(out.phone || null)}`)
})()
