const { chromium } = (() => { try { return require('@playwright/test') } catch { return require('/opt/node22/lib/node_modules/playwright') } })();
const base = process.argv[2] || 'http://localhost:5199';
const out = []; const ok = (c, m) => { out.push((c ? 'PASS ' : 'FAIL ') + m) };
let CTX; async function login(b, email) {
  const ctx = CTX || (CTX = await b.newContext({ viewport: { width: 1280, height: 800 } })); const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errs.push('CONSOLE ' + m.text()) });
  await p.goto(base + '/login'); await p.waitForTimeout(800);
  await p.fill('#em', email); await p.fill('#pw', 'Demo@1234'); await p.click('button[type=submit]'); await p.waitForTimeout(900);
  if (!/dashboard|scada/.test(p.url())) { await p.keyboard.type('123456'); await p.waitForTimeout(1200) }
  return p;
}
const call = (p, path, method = 'GET', body) => p.evaluate(async ([path, method, body]) => { const t = localStorage.getItem('wms-mock-token'); const r = await fetch(path, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }, [path, method, body]);
(async () => {
  const b = await chromium.launch((process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}));
  // reset demo data first
  let p = await login(b, 'sa@demo.umpesl.in'); await call(p, '/__mock/reset', 'POST'); await p.close();
  p = await login(b, 'sa@demo.umpesl.in');
  await p.goto(base + '/settings/projects'); await p.waitForTimeout(1200); await p.screenshot({ path: '/tmp/shots/s2-projects.png' });
  ok(await p.locator('text=Mirzapur Water Supply').count() > 0, 'Projects list shows Mirzapur (setup)');
  await p.locator('.dt-card').getByText('Mirzapur Water Supply', { exact: true }).click(); /* v1.5: the name also shows in a "Needs you" card */ await p.waitForTimeout(1200); await p.screenshot({ path: '/tmp/shots/s2-golive.png' });
  ok(/web-m1-32/.test(p.url()), 'Resume opens Review and go-live: ' + p.url());
  await p.getByRole('button', { name: 'Go live', exact: true }).click(); await p.waitForTimeout(1000);
  ok(await p.locator('text=Go-live blocked').count() > 0, 'Go-live blocked while checks fail');
  await p.getByRole('button', { name: /Files/ }).click(); await p.waitForTimeout(1000);
  await p.getByRole('button', { name: 'Upload fixed file' }).click(); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: 'Upload', exact: true }).click(); await p.waitForTimeout(1200); await p.screenshot({ path: '/tmp/shots/s2-files.png' });
  await p.getByRole('button', { name: /Review and go-live$/ }).click(); await p.waitForTimeout(1000);
  await p.getByRole('button', { name: 'Go live', exact: true }).click(); await p.waitForTimeout(500);
  // v1.5 (Figma S-30 step 9): when every check passes, Go live asks "Put … live?" first.
  await p.getByRole('alertdialog').getByRole('button', { name: 'Go live', exact: true }).click(); await p.waitForTimeout(1500);
  ok(await p.locator('text=read-only').count() > 0, 'Go-live succeeds after fixes');
  await p.goto(base + '/settings/projects/web-m1-26?project=prj_lko&step=1'); await p.waitForTimeout(1000);
  await p.getByRole('button', { name: 'Save and continue' }).click(); await p.waitForTimeout(800);
  ok(/web-m1-27/.test(p.url()), 'Step 1 save moves to step 2');
  // maker-checker
  const ua = await login(b, 'ua.jhansi@demo.umpesl.in');
  const inv = await call(ua, '/admin/invitations', 'POST', { email: 'new.cr@jhansi.example', name: 'Test CR', mobile: '9811122233', role: 'CR', scope: ['ulb_jhs'], valid_days: 7 });
  ok(inv.s === 202 && inv.j.approval_request?.id || inv.j.id, 'UA invite goes for approval (202): ' + inv.s + ' ' + JSON.stringify(inv.j).slice(0, 120));
  const aid = inv.j.approval_request?.id || inv.j.id;
  const self = await call(ua, `/admin/approval-requests/${aid}/approve`, 'POST', { comment: 'ok' });
  ok(self.s === 403, 'Self-approval refused: ' + self.s + ' ' + self.j.message);
  const bad = await call(ua, '/admin/invitations', 'POST', { email: 'x@y.example', name: 'X', mobile: '9811122299', role: 'PA', scope: ['ulb_jhs'], valid_days: 7 });
  ok(bad.s === 403, 'UA cannot invite PA: ' + bad.s);
  const pa = await login(b, 'pa@demo.umpesl.in');
  await pa.goto(base + '/approvals'); await pa.waitForTimeout(1200); await pa.screenshot({ path: '/tmp/shots/s2-approvals.png' });
  ok(await pa.locator('text=new.cr@jhansi.example').count() > 0, 'PA sees the invite in Approval inbox');
  const ap = await call(pa, `/admin/approval-requests/${aid}/approve`, 'POST', { comment: 'Checked' });
  ok(ap.s === 200, 'PA approves: ' + ap.s);
  // masking
  const cr = await login(b, 'cr.jhansi@demo.umpesl.in');
  await cr.goto(base + '/consumers'); await cr.waitForTimeout(1500); await cr.screenshot({ path: '/tmp/shots/s2-consumers-cr.png' });
  const txt = await cr.locator('table.t tbody').innerText();
  ok(/\*\*\*\*/.test(txt) && /xxxxxx/.test(txt), 'CR sees masked names and mobiles');
  const pa2 = await login(b, 'pa@demo.umpesl.in'); await pa2.goto(base + '/consumers'); await pa2.waitForTimeout(1500);
  ok(!/\*\*\*\*/.test(await pa2.locator('table.t tbody').innerText()), 'PA sees personal data in clear');
  const vw = await login(b, 'vw@demo.umpesl.in'); await vw.goto(base + '/consumers'); await vw.waitForTimeout(1000);
  ok(await vw.locator('text=/permission|403/i').count() > 0, 'Viewer gets 403 on consumers');
  await vw.goto(base + '/settings/projects'); await vw.waitForTimeout(800); ok(await vw.locator('text=/permission|403/i').count() > 0, 'Viewer gets 403 on Projects');
  const brl = await login(b, 'ua.bareilly@demo.umpesl.in'); await brl.goto(base + '/consumers?ulb=ulb_jhs'); await brl.waitForTimeout(1000);
  ok(await brl.locator('text=/permission|403/i').count() > 0, 'Bareilly admin 403 on Jhansi');
  for (const [r, n] of [['/settings/roles', 'roles'], ['/profile', 'profile'], ['/settings/users', 'users'], ['/settings/audit-trail', 'audit']]) { await p.goto(base + r); await p.waitForTimeout(1000); await p.screenshot({ path: `/tmp/shots/s2-${n}.png` }); const hs = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth); ok(!hs, `${r} no horizontal scroll`) }
  for (const x of [p, ua, pa, cr, vw, brl]) if (x.errs.length) ok(false, 'console: ' + x.errs.slice(0, 3).join(' | '))
  console.log(out.join('\n')); await b.close();
})();
