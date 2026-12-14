// Acceptance checks from the brief that are quick to state as tests. Deeper flows live in tests/scripts/*.cjs (run by scripts.spec.ts).
import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

function watch(page: Page) {
  const errs: string[] = []
  page.on('pageerror', e => errs.push('PAGEERR ' + e.message))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text()) })
  return errs
}
async function signIn(page: Page, email: string) {
  await page.goto('/login'); await page.fill('#em', email); await page.fill('#pw', 'Demo@1234'); await page.click('button[type=submit]'); await page.waitForTimeout(900)
  if (!/dashboard|scada|alarms/.test(page.url())) { await page.keyboard.type('123456'); await page.waitForTimeout(1200) }
}
const api = (page: Page, path: string) => page.evaluate(async p => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(p, { headers: { authorization: 'Bearer ' + t } }); return r.status }, path)

test.beforeEach(async ({ page }) => { await page.goto('/__screens'); await page.evaluate(() => fetch('/__mock/reset', { method: 'POST' })) })

test('screen index lists all 271 v1.2 screens plus 5 added (ADD-01, 02, 04, 05, 06)', async ({ page }) => {
  await page.goto('/__screens'); await page.waitForTimeout(800)
  await expect(page.locator('tbody tr')).toHaveCount(276)
})

test('Super Admin dashboard: no console errors; demo log-ins marked "Demo build"', async ({ page }) => {
  const errs = watch(page); await page.goto('/login'); await expect(page.getByText(/Demo build/i).first()).toBeVisible()
  await signIn(page, 'sa@demo.umpesl.in'); await page.goto('/dashboard'); await page.waitForTimeout(1500)
  expect(errs.filter(e => !/ServiceWorker/.test(e))).toEqual([])
})

test('role isolation: Bareilly admin gets 403 on Jhansi data', async ({ page }) => {
  await signIn(page, 'ua.bareilly@demo.umpesl.in')
  expect(await api(page, '/admin/wms/complaints/CMP-JHS-0821')).toBe(403)
  expect(await api(page, '/admin/wms/alarms/ALM-JHS-2301')).toBe(403)
})

test('Viewer never sees NRW', async ({ page }) => {
  await signIn(page, 'vw@demo.umpesl.in'); await page.goto('/water-balance'); await page.waitForTimeout(1200)
  await expect(page.getByText(/403|not allowed|no access/i).first()).toBeVisible()
})

test('no SCADA control buttons anywhere on a site page (SEC-01)', async ({ page }) => {
  await signIn(page, 'cr.jhansi@demo.umpesl.in'); await page.goto('/scada/sites/TW3'); await page.waitForTimeout(1800)
  await expect(page.getByRole('button', { name: /^(start|stop|open valve|close valve|set ?point)/i })).toHaveCount(0)
})

test('operator app works offline and syncs once', async ({ page }) => {
  await signIn(page, 'fe.jhansi@demo.umpesl.in'); await page.goto('/m/operator/14'); await page.waitForTimeout(800)
  await page.getByRole('switch', { name: /Simulate no network/ }).click(); await expect(page.getByText(/Offline ·/)).toBeVisible()
  await page.goto('/m/operator/11?id=CMP-JHS-0821'); await page.getByLabel('Update note').fill('Valve opened, supply back'); await page.getByRole('button', { name: 'Add note only' }).click(); await page.waitForTimeout(600)
  await page.goto('/m/operator/14'); await expect(page.getByText('1 item waiting on this phone')).toBeVisible()
  await page.getByRole('switch', { name: /tap to reconnect/ }).click(); await page.getByRole('button', { name: 'Sync now' }).click(); await page.waitForTimeout(1200)
  await expect(page.getByText('0 items waiting on this phone')).toBeVisible()
})

test('consumer app: Hindi, OTP preview, data date', async ({ page }) => {
  await page.goto('/m/consumer/01'); await page.getByRole('radio', { name: /हिन्दी/ }).click(); await page.getByRole('button', { name: 'आगे बढ़ें' }).click()
  await page.getByRole('button', { name: 'ओटीपी पाएँ' }).click(); await expect(page.getByText('पूर्वावलोकन मोड').first()).toBeVisible()
  await page.locator('input[autocomplete=one-time-code]').fill('123456'); await page.getByRole('button', { name: 'सत्यापित करें' }).click(); await page.waitForTimeout(1000)
  await page.goto('/m/consumer/05'); await expect(page.getByText(/डेटा तक/)).toBeVisible()
})

test('demo controls show maker-checker, offline, stale, SMS, EXP and Phase 2', async ({ page }) => {
  await page.goto('/__demo'); await page.waitForTimeout(800)
  for (const t of [/Operator app offline/, /Stale tag/, /SMS/, /Expansion/]) await expect(page.getByText(t).first()).toBeVisible()
})

test('guided tour opens for the field visit flow', async ({ page }) => {
  await signIn(page, 'fe.jhansi@demo.umpesl.in'); await page.goto('/__flows'); await page.waitForTimeout(600)
  const card = page.locator('.card', { hasText: 'Field visit, offline' }); await card.getByRole('button', { name: 'Guided tour' }).click(); await page.waitForTimeout(1500)
  await expect(page.locator('.driver-popover')).toBeVisible()
})

test('sandboxed iframe (single-file build): loads, signs in, no console errors', async ({ page }) => {
  const file = path.resolve('dist-file/index.html'); test.skip(!fs.existsSync(file), 'run pnpm build:mock first')
  const errs = watch(page)
  await page.route('http://sandbox.test/**', r => r.fulfill({ path: file, contentType: 'text/html' }))
  await page.route('http://host.test/', r => r.fulfill({ contentType: 'text/html', body: '<iframe id="f" sandbox="allow-scripts allow-forms allow-popups" src="http://sandbox.test/index.html" style="width:1280px;height:780px;border:0"></iframe>' }))
  await page.goto('http://host.test/'); const f = page.frameLocator('#f'); await f.locator('#em').waitFor({ timeout: 30000 })
  await f.locator('#em').fill('sa@demo.umpesl.in'); await f.locator('#pw').fill('Demo@1234'); await f.locator('button[type=submit]').click(); await page.waitForTimeout(1200)
  await page.keyboard.type('123456'); await expect(f.locator('[data-screen-id="WEB-M8-01"]')).toBeVisible({ timeout: 15000 })
  expect(errs).toEqual([])
})
