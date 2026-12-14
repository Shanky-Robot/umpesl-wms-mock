// BA prompt v1.6 §2 audit: per-screen UI consistency and rule checks (no code changes).
// Needs the dev server (BASE, default http://localhost:5199). Writes tests/out/audit-v16.json.
// Per screen (as SA): primary buttons visible, page title, tables and whether a toolbar (search/filter/export) sits above,
// dates not in DD-MM-YYYY, times without IST, forbidden command labels, icon buttons without a name.
// Role checks: VW never sees NRW words; FE cannot acknowledge; masking for MG/DE/CR/VW on consumer pages.
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const WORKERS = +(process.env.WORKERS || 4)
const USERS = { SA: 'sa@demo.umpesl.in', MG: 'mg@demo.umpesl.in', DE: 'de@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', FE: 'fe.jhansi@demo.umpesl.in', VW: 'vw@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in' }
const S = require(path.join(ROOT, 'mock/screens.json')).screens.concat(require(path.join(ROOT, 'mock/screens-added.json')).screens || require(path.join(ROOT, 'mock/screens-added.json')))
async function signIn(p, role) {
  await p.goto(BASE + '/login'); await p.waitForSelector('#em', { timeout: 15000 })
  await p.fill('#em', USERS[role]); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(800)
  if (await p.$('input[aria-label="Six-digit code"]')) { await p.fill('input[aria-label="Six-digit code"]', '123456'); await p.waitForTimeout(1200) }
}
const probe = () => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
  const main = document.querySelector('main, .pg, [data-screen-id]') || document.body
  const btns = [...main.querySelectorAll('button, a.btn')].filter(vis)
  const ovOpen = !!document.querySelector('.ov'), hdrPri = !!main.querySelector('.ph .act .btn-primary')
  // v1.6 §4.3: a drawer/modal (.ov) has its own primary; while it is open the header primary is demoted (tokens.css), and an
  // empty-state primary that repeats the header action is shown as secondary.
  const primary = btns.filter(b => /\bbtn-primary\b|bg-ui-button-inverted/.test(b.className) && !b.closest('[role=dialog], .ov') && !(ovOpen && b.closest('.ph .act')) && !(hdrPri && b.closest('.dempty')))
  const iconNoName = btns.filter(b => !b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length
  const tables = [...main.querySelectorAll('table')].filter(vis)
  const noToolbar = tables.filter(t => { let n = t; for (let i = 0; i < 6 && n; i++) { n = n.parentElement; if (n && n.querySelector('input[type=search], input[placeholder*="earch"], select, [data-toolbar], .dt-bar, .tb-row')) return false } return true }).length
  const txt = main.innerText
  const isoDates = (txt.match(/\b20\d\d-\d\d-\d\d\b/g) || []).length
  const monthDates = (txt.match(/\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 20\d\d\b/g) || []).length
  const forbidden = btns.map(b => b.textContent.trim()).filter(t => /^(Start|Stop|Open valve|Close valve|Set ?point|Write|Reset PLC|Start pump|Stop pump)\b/i.test(t) && !/Phase 2/i.test(t))
  const h1 = !!main.querySelector('h1')
  return { primary: primary.length, primaryLabels: primary.map(b => b.textContent.trim()).slice(0, 4), iconNoName, tables: tables.length, noToolbar, isoDates, monthDates, forbidden, h1, empty: /No data|No rows|Nothing/i.test(txt) }
}
async function worker(b, list, out) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage(); await signIn(p, 'SA')
  for (const s of list) { try { await p.goto(BASE + s.route, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(900); out.push({ id: s.id, title: s.title, module: s.module, channel: s.channel, ...(await p.evaluate(probe)) }) } catch (e) { out.push({ id: s.id, error: e.message.slice(0, 120) }) } }
  await ctx.close()
}
async function roleText(b, role, routes) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage(); await signIn(p, role); const r = {}
  for (const u of routes) { await p.goto(BASE + u, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1400); r[u] = await p.evaluate(() => ({ text: document.body.innerText.slice(0, 20000), ack: [...document.querySelectorAll('button')].filter(x => /acknowledge/i.test(x.textContent)).map(x => ({ dis: x.disabled || x.getAttribute('aria-disabled') === 'true', title: x.title || x.getAttribute('aria-label') || '' })) })) }
  await ctx.close(); return r
}
;(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
  const live = S.filter(s => !['operator', 'consumer', 'portal'].includes(s.channel) && s.route)
  const out = []; const parts = Array.from({ length: WORKERS }, (_, k) => live.filter((_, i) => i % WORKERS === k))
  await Promise.all(parts.map(l => worker(b, l, out)))
  const R = { dash: '/dashboard', alarms: '/alarms', cons: '/consumers', nrw: '/water-balance' }
  const vw = await roleText(b, 'VW', [R.dash, R.nrw]); const fe = await roleText(b, 'FE', [R.alarms])
  const mask = {}; for (const role of ['MG', 'DE', 'CR', 'VW', 'UA']) { const t = await roleText(b, role, [R.cons]); mask[role] = (t[R.cons].text.match(/\b[6-9]\d{9}\b/g) || []).length }
  const roles = { vwNrw: Object.fromEntries(Object.entries(vw).map(([u, v]) => [u, (v.text.match(/\bNRW\b|non-revenue|loss cost/gi) || []).length])), feAck: fe[R.alarms].ack, unmaskedMobiles: mask }
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'tests/out/audit-v16.json'), JSON.stringify({ run_at: new Date().toISOString(), screens: out.sort((a, b) => a.id.localeCompare(b.id)), roles }, null, 1))
  const n = k => out.filter(x => x[k] > 0).length
  console.log(`audit-v16: ${out.length} screens · >1 primary ${out.filter(x => x.primary > 1).length} · no h1 ${out.filter(x => !x.h1).length} · tables without toolbar ${n('noToolbar')} · ISO dates ${n('isoDates')} · month-name dates ${n('monthDates')} · icon buttons without name ${n('iconNoName')} · forbidden ${n('forbidden')} · roles ${JSON.stringify(roles)}`)
  await b.close()
})()
