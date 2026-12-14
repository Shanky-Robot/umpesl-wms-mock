// UI review decisions 13-12-2026 (§6): "after" screenshots into docs/ui-review/screenshots/<route>-<UI-id>-after.jpg.
// Needs the mock served at BASE (default http://localhost:5199). Demo sign-in from the mock's own seed; local preview only.
const path = require('node:path'), fs = require('node:fs')
const { chromium } = require('@playwright/test')
const ROOT = path.resolve(__dirname, '../..')
const BASE = process.env.BASE || 'http://localhost:5199'
const OUT = path.join(ROOT, 'docs/ui-review/screenshots')
const LOGIN = { email: 'sa@demo.umpesl.in', pw: 'Demo@1234', otp: '123456' }

async function signIn(p) {
  await p.goto(BASE + '/login'); await p.waitForSelector('#em', { timeout: 15000 })
  await p.fill('#em', LOGIN.email); await p.fill('#pw', LOGIN.pw); await p.click('button[type=submit]'); await p.waitForTimeout(800)
  if (await p.$('input[aria-label="Six-digit code"]')) { await p.fill('input[aria-label="Six-digit code"]', LOGIN.otp); await p.waitForTimeout(1200) }
}
/** Scope bar as the session stores it (src/wms/auth/session.tsx: wms-mock-scope:<user>:<project>). */
async function setScope(p, scope) {
  await p.evaluate(sc => { const k = Object.keys(localStorage).find(x => x.startsWith('wms-mock-db-')); const db = JSON.parse(localStorage.getItem(k))
    const u = db.users.find(x => x.email === 'sa@demo.umpesl.in'); localStorage.setItem('wms-mock-project', 'prj_ump'); localStorage.setItem(`wms-mock-scope:${u.id}:prj_ump`, JSON.stringify(sc)) }, scope)
}
const JHS = { circle: 'cir_jhn', ulb: 'ulb_jhs', dma: null, sub: null }
const JHS5 = { ...JHS, dma: 'dma_jhs_02' }

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/DevTools|WebGL|favicon/i.test(m.text())) errs.push(m.text()) })
  await signIn(p)
  const circle = await p.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('wms-mock-db-')); return JSON.parse(localStorage.getItem(k)).org.find(n => n.id === 'ulb_jhs').parent_id })
  JHS.circle = circle; JHS5.circle = circle
  const shot = async (route, name, { scope = JHS, wait = 1500, full = false, before } = {}) => {
    await setScope(p, scope); await p.goto(BASE + route, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(wait)
    if (before) await before(p)
    await p.screenshot({ path: path.join(OUT, name), type: 'jpeg', quality: 72, fullPage: full }); console.log('saved', name)
  }
  // Menu: expand every group of the main menu.
  await shot('/dashboard', 'menu-UI-04-22-after.jpg', { before: async p => { for (const g of await p.$$('.sb .sb-grp[aria-expanded="false"]')) await g.click().catch(() => {}); await p.waitForTimeout(300) } })
  await shot('/settings', 'settings-menu-UI-22-after.jpg')
  for (const t of ['predict', 'battery', 'cal']) await shot('/twin/maintenance?tab=' + t, `twin-maintenance-UI-13-after-${t}.jpg`)
  await shot('/twin/model-health', 'twin-model-health-UI-18-after.jpg')
  await shot('/twin/network', 'twin-network-UI-18-after.jpg', { wait: 3000 })
  await shot('/energy', 'energy-UI-19-after.jpg', { full: true })
  await shot('/assets?q=PMP-14', 'assets-UI-19-after.jpg', { before: async p => { const i = await p.$('input[placeholder*="Search"]'); if (i) { await i.fill('PMP-14'); await p.waitForTimeout(800) } } })
  await shot('/assets/web-m7-02?id=AST-PMP-0001', 'assets-card-UI-19-after.jpg')
  await shot('/scada/sites/TW3?ov=pump', 'scada-sites-TW3-pump-UI-19-after.jpg', { wait: 2500 })
  await shot('/settings/scada/tags?sheet=sample', 'settings-scada-tags-upload-UI-18-after.jpg', { wait: 2500 })
  // Apply sample tag list v2 from Demo controls, then show the new IDs.
  await setScope(p, JHS); await p.goto(BASE + '/__demo'); await p.waitForTimeout(1200)
  await p.getByRole('button', { name: 'Apply sample tag list v2' }).click(); await p.waitForTimeout(1500)
  await p.screenshot({ path: path.join(OUT, 'demo-sample-tag-list-UI-18-after.jpg'), type: 'jpeg', quality: 72 })
  await shot('/twin/model-health', 'twin-model-health-UI-18-after-sample-v2.jpg')
  await shot('/scada/sites/TW3?ov=pump', 'scada-sites-TW3-pump-UI-19-after-sample-v2.jpg', { wait: 2500 })
  await shot('/energy', 'energy-UI-19-after-sample-v2.jpg')
  // Reset demo data so later checks start from the seed.
  await p.goto(BASE + '/__demo'); await p.waitForTimeout(800); await p.evaluate(() => fetch('/__mock/reset', { method: 'POST' })).catch(() => {}); await p.waitForTimeout(800)
  await signIn(p)
  await shot('/wms', 'wms-UI-17-after.jpg', { wait: 2000 })
  await shot('/wms', 'wms-UI-17-after-dma05.jpg', { scope: JHS5, wait: 2000 })
  await shot('/dashboard', 'dashboard-UI-15-30-after-dma05.jpg', { scope: JHS5, wait: 2000, full: true })
  await shot('/dashboard', 'dashboard-UI-30-after.jpg', { wait: 2000, full: true })
  await shot('/work-orders', 'work-orders-UI-15-after-dma05.jpg', { scope: JHS5 })
  await shot('/dashboard/executive', 'dashboard-executive-UI-15-after-dma05.jpg', { scope: JHS5, wait: 2000 })
  await shot('/twin/network', 'twin-network-UI-15-after-dma03.jpg', { scope: { ...JHS, dma: 'dma_jhs_03' }, wait: 3000 })
  console.log(JSON.stringify({ errors: errs.slice(0, 20) }))
  await b.close()
})().catch(e => { console.error(e); process.exit(1) })
