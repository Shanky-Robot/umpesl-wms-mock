// BA prompt v1.3: shared Playwright helpers (demo sign-in from the mock's own seed; local preview only).
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const SHOTS = path.join(ROOT, 'docs/v13/screenshots')
const USERS = { SA: 'sa@demo.umpesl.in', PA: 'pa@demo.umpesl.in', DE: 'de@demo.umpesl.in', UA: 'ua.jhansi@demo.umpesl.in', CR: 'cr.jhansi@demo.umpesl.in', MG: 'mg@demo.umpesl.in', VW: 'vw@demo.umpesl.in' }
async function signIn(p, role = 'SA') {
  await p.goto(BASE + '/login'); await p.waitForSelector('#em', { timeout: 15000 })
  await p.fill('#em', USERS[role]); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(800)
  if (await p.$('input[aria-label="Six-digit code"]')) { await p.fill('input[aria-label="Six-digit code"]', '123456'); await p.waitForTimeout(1200) }
}
async function open(width = 1440, height = 900, role = 'SA') {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width, height } }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/DevTools|WebGL|favicon|fetching the script/i.test(m.text())) errs.push(m.text()) })
  await signIn(p, role); return { b, ctx, p, errs }
}
async function setScope(p, sc) {
  await p.evaluate(sc => { const k = Object.keys(localStorage).find(x => x.startsWith('wms-mock-db-')); const db = JSON.parse(localStorage.getItem(k))
    const id = JSON.parse(localStorage.getItem('wms-mock-session') || 'null')?.userId || db.users.find(x => x.email === 'sa@demo.umpesl.in').id
    localStorage.setItem('wms-mock-project', 'prj_ump'); localStorage.setItem(`wms-mock-scope:${id}:prj_ump`, JSON.stringify(sc)) }, sc)
}
async function go(p, route, wait = 1500) { await p.goto(BASE + route, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(wait) }
async function shot(p, batch, name, full = false) { fs.mkdirSync(SHOTS, { recursive: true }); const f = path.join(SHOTS, `${batch}-${name}.jpg`); await p.screenshot({ path: f, type: 'jpeg', quality: 72, fullPage: full }); return f }
/** Menu labels (groups and items) that wrap to a second line (UI-31). Opens every group first. */
async function menuWraps(p) {
  for (const g of await p.$$('.sb .sb-grp[aria-expanded="false"]')) await g.click().catch(() => {})
  await p.waitForTimeout(300)
  return p.evaluate(() => [...document.querySelectorAll('.sb .sb-grp, .sb .sb-it')].filter(e => e.getBoundingClientRect().height > 36).map(e => e.textContent.trim()))
}
module.exports = { ROOT, BASE, SHOTS, USERS, signIn, open, setScope, go, shot, menuWraps }
/** Call the mock API from the page with the signed-in user's token. */
async function apiGet(p, path) { return p.evaluate(async path => { const m = await import('/src/wms/lib/api.ts'); const t = m.token.get(); const r = await fetch(path, { headers: t ? { authorization: 'Bearer ' + t } : {} }); return { status: r.status, body: await r.json().catch(() => null) } }, path) }
module.exports.apiGet = apiGet
