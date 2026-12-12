const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})); const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); const errs = []
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text()) })
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', 'de@demo.umpesl.in'); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900); await p.keyboard.type('123456'); await p.waitForTimeout(1200)
  await p.goto(base + '/gis'); await p.waitForTimeout(3500)
  ok(await p.locator('.maplibregl-canvas').count() === 1, 'map canvas renders')
  const box = await p.locator('.maplibregl-canvas').boundingBox()
  ok(await p.locator('text=663 pipes').count() > 0, 'Jhansi delivered network loaded (663 pipes)')
  await p.getByRole('tab', { name: 'Valve isolation' }).click(); await p.waitForTimeout(300)
  await p.goto(base + '/gis/web-m4-10'); await p.waitForTimeout(3500)
  ok(await p.locator('text=Valves to close').count() > 0 && await p.locator('text=SV-10').count() > 0, 'valve isolation trace lists valves to close')
  await p.goto(base + '/gis/web-m4-09'); await p.waitForTimeout(3500)
  ok(await p.locator('text=Downstream pipes').count() > 0, 'source-to-end trace from the OHT')
  await p.goto(base + '/gis/web-m4-12'); await p.waitForTimeout(3500)
  ok(await p.locator('text=/Not a measurement/').count() > 0, 'simulation results labelled modelled')
  ok(await p.locator('text=/nodes below 21 m/').count() > 0, 'terminal pressure count shown')
  await p.getByRole('button', { name: 'Peak × 2.5' }).click(); await p.waitForTimeout(800); ok(await p.locator('text=/peak × 2.5/').count() > 0, 'peak scenario switch')
  // click a pipe on the canvas → detail panel
  await p.goto(base + '/gis/web-m4-04'); await p.waitForTimeout(3500); ok(await p.locator('text=/^Pipe P-/').count() > 0 && await p.locator('text=Length (model)').count() > 0, 'feature panel shows a pipe')
  const vw = 'vw@demo.umpesl.in'
  for (const e of errs) ok(false, e)
  console.log(out.join('\n')); await b.close() })();
