const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199'; const out = []; const ok = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
let CTX; async function login(b, email) { const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800); await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) } return p }
const call = (p, path, method = 'GET', body) => p.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }, [path, method, body]);
(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}));
  const p0 = await login(b, 'sa@demo.umpesl.in'); await call(p0, '/__mock/reset', 'POST'); await p0.close();
  // FE: manual reading → approval
  const fe = await login(b, 'cr.jhansi@demo.umpesl.in');
  await fe.goto(base + '/meters/web-m3-09'); await fe.waitForTimeout(1500);
  await fe.getByRole('button', { name: 'Submit for approval' }).click(); await fe.waitForTimeout(600);
  ok(await fe.locator('text=/Must be ≥ last accepted reading \\(/').count() > 0, 'manual reading below register refused');
  await fe.locator('[data-screen-id="WEB-M3-09"] input').first().fill('200'); await fe.getByRole('button', { name: 'Submit for approval' }).click(); await fe.waitForTimeout(600);
  ok(await fe.locator('text=A register photo is required.').count() > 0, 'photo required');
  await fe.getByRole('button', { name: 'Attach photo' }).click(); await fe.getByRole('button', { name: 'Submit for approval' }).click(); await fe.waitForTimeout(800);
  ok(await fe.locator('text=Submitted for approval').count() > 0, 'manual reading submitted for approval');
  const masked = await fe.locator('table.t tbody').innerText().catch(() => ''); ok(/\*\*\*\*/.test(masked), 'CR sees masked consumer names on meters');
  // exceptions
  await fe.goto(base + '/meters/web-m3-08'); await fe.waitForTimeout(1500);
  await fe.getByRole('button', { name: 'Save decision' }).click(); await fe.waitForTimeout(500);
  ok(await fe.locator('text=A note is required.').count() > 0, 'exception decision needs a note');
  await fe.locator('textarea').fill('Checked with FE, meter replaced'); await fe.getByRole('button', { name: 'Save decision' }).click(); await fe.waitForTimeout(800);
  ok(await fe.locator('text=/63 open/').count() > 0, 'decision closes the exception (64 → 63 open)');
  // UA: tariff
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in');
  const bad = await call(ua, '/admin/wms/tariffs/TRF-JHS-DOM-v2', 'PUT', { slabs: [{ from: 0, to: 8, rate: 0 }, { from: 10, to: null, rate: 5 }] });
  ok(bad.s === 400, 'tariff with gap refused: ' + bad.j.message);
  await ua.goto(base + '/billing/web-m3-12'); await ua.waitForTimeout(1500);
  await ua.locator('input[aria-label="Slab 2 rate"]').fill('7'); await ua.getByRole('button', { name: 'Submit for approval' }).click(); await ua.waitForTimeout(900);
  ok(await ua.locator('text=Waiting for approval').count() > 0, 'tariff submitted, now pending');
  // bill run
  await ua.goto(base + '/billing/web-m3-13'); await ua.waitForTimeout(1200);
  await ua.getByRole('button', { name: 'Mark exceptions reviewed' }).click(); await ua.waitForTimeout(1000);
  await ua.getByRole('button', { name: 'Issue bills' }).click(); await ua.waitForTimeout(1200);
  ok(await ua.locator('text=Bills issued').count() > 0, 'bill run issues Dec 2026 bills');
  const dec = await call(ua, '/admin/wms/bills?cycle=2612&limit=5'); ok(dec.j.issued && dec.j.count > 4000, 'Dec bills listed: ' + dec.j.count);
  // payments
  const bl = (await call(ua, '/admin/wms/bills?cycle=2611&state=unpaid&limit=1')).j.data[0];
  const over = await call(ua, `/admin/wms/bills/${bl.id}/payments`, 'POST', { amount: bl.balance + 100, date: '2026-12-09', mode: 'Cash', ref: 'R-1' }); ok(over.s === 400, 'payment over balance refused');
  const fut = await call(ua, `/admin/wms/bills/${bl.id}/payments`, 'POST', { amount: 10, date: '2027-01-09', mode: 'Cash', ref: 'R-1' }); ok(fut.s === 400, 'future-dated payment refused');
  const okp = await call(ua, `/admin/wms/bills/${bl.id}/payments`, 'POST', { amount: bl.balance, date: '2026-12-09', mode: 'Cash', ref: 'R-55187' }); ok(okp.s === 201 && okp.j.bill.state === 'paid', 'full payment marks bill Paid');
  const dup = await call(ua, `/admin/wms/bills/${bl.id}/payments`, 'POST', { amount: 1, date: '2026-12-09', mode: 'Cash', ref: 'r-55187', advance: true }); ok(dup.s === 409, 'duplicate receipt number refused');
  // PA approves the manual reading + tariff
  const pa = await login(b, 'pa@demo.umpesl.in');
  const list = (await call(pa, '/admin/approval-requests?limit=50')).j.data || [];
  const mr = list.find(a => a.kind === 'manual_reading'), tr = list.find(a => a.kind === 'tariff');
  ok(mr && tr, 'approval inbox has manual reading and tariff');
  if (mr) ok((await call(pa, `/admin/approval-requests/${mr.id}/approve`, 'POST', { comment: 'ok' })).s === 200, 'PA approves manual reading');
  if (tr) { await call(pa, `/admin/approval-requests/${tr.id}/approve`, 'POST', { comment: 'ok' }); const t = (await call(pa, '/admin/wms/tariffs')).j.data.find(x => x.id === 'TRF-JHS-DOM-v2'); ok(t.state === 'published', 'approved tariff is published') }
  const m = await call(pa, '/admin/wms/meters/70B3D5E75E01A410'); ok(m.j.manual?.status === 'approved', 'manual reading approved on meter');
  const vw = await login(b, 'vw@demo.umpesl.in'); await vw.goto(base + '/billing'); await vw.waitForTimeout(1000); ok(await vw.locator('text=/permission|403/i').count() > 0, 'Viewer 403 on billing');
  for (const x of [fe, ua, pa, vw]) if (x.errs.length) ok(false, 'console: ' + x.errs.slice(0, 3).join(' | '))
  console.log(out.join('\n')); await b.close() })();
