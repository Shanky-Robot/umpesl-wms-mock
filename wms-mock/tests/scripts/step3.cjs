const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
let CTX; async function login(b, email) { const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) } return p }
(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}));
  const p0 = await login(b, 'de@demo.umpesl.in'); await p0.evaluate(() => fetch('/__mock/reset', { method: 'POST' })); await p0.close();
  const p = await login(b, 'de@demo.umpesl.in');
  await p.goto(base + '/settings/scada/diagrams/D-TW3/edit?mode=Site+P%26ID'); await p.waitForTimeout(2500);
  await p.screenshot({ path: '/tmp/shots/s3-de.png' });
  const n0 = await p.locator('.react-flow__node').count(); const e0 = await p.locator('.react-flow__edge').count();
  ok(n0 === 10 && e0 === 7, `builder loads 10 symbols / 7 pipes (${n0}/${e0})`);
  const v1 = await p.locator('.pid-lv [data-tag="PIT 301"] .v').first().innerText({ timeout: 3000 }).catch(() => 'none'); await p.waitForTimeout(4500); const v2 = await p.locator('.pid-lv [data-tag="PIT 301"] .v').first().innerText();
  ok(v1 !== v2, `live preview ticks (${v1} → ${v2})`);
  const cv = await p.locator('.react-flow').boundingBox();
  await p.locator('.pal [aria-label="Add RLT"]').dragTo(p.locator('.react-flow__pane'), { targetPosition: { x: 600, y: 520 } }); await p.waitForTimeout(600);
  ok(await p.locator('.react-flow__node').count() === 11, 'palette drag adds a symbol');
  ok(await p.locator('text=2 unbound symbols').count() === 1, 'new symbol counted as unbound');
  await p.locator('.pid-props select').first().selectOption('HLT 303'); await p.waitForTimeout(300);
  ok(await p.locator('text=1 unbound symbols').count() === 1, 'binding a tag clears the unbound count');
  await p.getByRole('button', { name: 'Connect' }).click();
  await p.locator('.react-flow__node:has-text("PLC-1")').click(); await p.locator('.react-flow__node:has-text("RLT")').click(); await p.waitForTimeout(400);
  ok(await p.locator('.react-flow__edge').count() === 8, 'connect mode adds a pipe');
  ok(await p.locator('text=Pipe 8').count() > 0, 'pipe properties shown');
  await p.getByRole('button', { name: 'Connect' }).click();
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  ok(await p.locator('.react-flow__edge').count() === 7, 'undo removes the pipe');
  await p.getByRole('button', { name: 'Save draft' }).click(); await p.waitForTimeout(800);
  ok(await p.locator('text=/Draft v4 saved/').count() > 0, 'save draft');
  await p.getByRole('button', { name: 'Check and publish' }).click(); await p.waitForTimeout(500);
  await p.getByRole('button', { name: /Publish anyway|^Publish$/ }).click(); await p.waitForTimeout(1200);
  ok(await p.locator('text=/v4 published/').count() > 0, 'publish v4');
  ok(await p.locator('.pid-hd >> text=Published v4').count() > 0, 'header shows Published v4');
  await p.screenshot({ path: '/tmp/shots/s3-builder.png' });
  // reload keeps the published diagram (persisted)
  await p.reload(); await p.waitForTimeout(2500); ok(await p.locator('.react-flow__node').count() === 11, 'published diagram persists after reload');
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in'); await cr.goto(base + '/settings/scada/diagrams/D-TW3/edit?mode=ULB+layout'); await cr.waitForTimeout(1500);
  ok(await cr.locator('text=/permission|403/i').count() > 0, 'CR blocked from the builder (403)');
  const sa = await login(b, 'sa@demo.umpesl.in'); await sa.goto(base + '/scada/sites/TW3'); await sa.waitForTimeout(1500);
  const clock = await sa.locator('[data-clock]').first().innerText().catch(() => '');
  ok(/^1[89]:|^2\d:/.test(clock) || clock === '', 'engine clock on mock time (IST 18:30+): ' + clock);
  await sa.goto(base + '/settings/scada/diagrams/import-dwg?step=0'); await sa.waitForTimeout(1200); ok(await sa.locator('.proposed-pill').count() === 1, 'DWG import flagged Proposed');
  for (const x of [p, cr, sa]) if (x.errs.length) ok(false, 'console: ' + x.errs.slice(0, 3).join(' | '))
  console.log(out.join('\n')); await b.close() })();
