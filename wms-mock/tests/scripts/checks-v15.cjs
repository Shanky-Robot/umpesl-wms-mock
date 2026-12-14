// BA prompt v1.5 checks (Figma design in light and dark). Run against the dev server:
//   BASE=http://localhost:5199 node tests/scripts/checks-v15.cjs
// Writes tests/out/checks-v15.json and prints PASS / FAIL per check.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process')
const L = require('./v13-lib.cjs')
const { chromium } = require('@playwright/test')
const ROOT = path.join(__dirname, '..', '..')
const out = []; const rec = (id, title, parts) => { const ok = parts.every(p => p[1]); out.push({ id, title, ok, parts: parts.map(([l, v, n]) => ({ l, ok: !!v, n })) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + title + parts.filter(p => !p[1]).map(p => `\n     ✕ ${p[0]}${p[2] ? ' · ' + p[2] : ''}`).join('')) }
const hscroll = p => p.evaluate(() => document.scrollingElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('.ui-fp-body, .ui-wz-body')].some(e => e.scrollWidth > e.clientWidth + 1))
const resetDb = p => p.evaluate(async () => { const m = await import('/src/wms/lib/api.ts'); await fetch('/__mock/reset', { method: 'POST', headers: { authorization: 'Bearer ' + m.token.get() } }) })

;(async () => {
  const { b, p, errs } = await L.open(1366, 768, 'SA')
  const fontReq = []; p.on('request', r => { if (/fonts\.(googleapis|gstatic)\.com|use\.typekit|fonts\.bunny/.test(r.url())) fontReq.push(r.url()) })
  await resetDb(p); await L.signIn(p, 'SA')   // reset clears sessions

  // V1 font
  { await L.go(p, '/dashboard', 1200); const r = await p.evaluate(async () => { await document.fonts.ready; return { fam: getComputedStyle(document.body).fontFamily, ok: document.fonts.check('14px "Plus Jakarta Sans"'), title: getComputedStyle(document.querySelector('h1') || document.body).fontFamily } })
    rec('V1', 'Plus Jakarta Sans is the page font (self-hosted)', [['body font', /^"?Plus Jakarta Sans/.test(r.fam), r.fam], ['font face loaded', r.ok], ['title font', /Plus Jakarta Sans/.test(r.title), r.title]]) }

  // V3 theme: default follows the computer; saved choice is applied before React runs; print stays light
  { const b2 = await chromium.launch(); const c = await b2.newContext({ colorScheme: 'dark', viewport: { width: 1280, height: 800 } }); const q = await c.newPage()
    await q.goto(L.BASE + '/login', { waitUntil: 'commit' }); await q.waitForLoadState('domcontentloaded'); const sys = await q.evaluate(() => document.documentElement.classList.contains('dark'))
    await q.waitForTimeout(800); await q.click('.auth-theme button:has-text("Light")'); await q.reload({ waitUntil: 'domcontentloaded' }); const light = await q.evaluate(() => !document.documentElement.classList.contains('dark'))
    await q.click('.auth-theme button:has-text("Dark")'); await q.reload({ waitUntil: 'domcontentloaded' }); const early = await q.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'), react: !!document.querySelector('#root')?.children.length }))
    await q.emulateMedia({ media: 'print' }); const printBg = await q.evaluate(() => getComputedStyle(document.body).backgroundColor); await b2.close()
    rec('V3', 'Theme: System by default, saved per browser, applied before first paint; print stays light', [['System follows a dark computer', sys], ['Light choice kept after reload', light], ['Dark set before React renders', early.dark, JSON.stringify(early)], ['Print background is light', /255, 255, 255|rgba\(0, 0, 0, 0\)/.test(printBg), printBg]]) }

  // V4 Users list (Figma S-08)
  { await L.go(p, '/settings/users', 1500); const r = await p.evaluate(() => ({ filters: document.querySelectorAll('.dt-fsel select').length, card: !!document.querySelector('.dt-card table.t'), menu: document.querySelectorAll('button[aria-label^="Actions for"]').length, title: document.querySelector('.ph-title')?.textContent, invite: !!document.querySelector('[data-testid=invite-user]'), bulk: !!document.querySelector('[data-testid=bulk-invite]') }))
    rec('V4', 'Users list: filter pills, table card, row menu, Invite user and Bulk invite', [['Role, State, Circle, ULB filters', r.filters === 4, String(r.filters)], ['Table in a card', r.card], ['Row menus', r.menu > 0, String(r.menu)], ['Title "Users"', r.title === 'Users', r.title], ['Both buttons', r.invite && r.bulk]]) }

  // V5 Invite user (WEB-M1-09, full screen)
  { await p.click('[data-testid=invite-user]'); await p.waitForTimeout(500); const full = await p.evaluate(() => { const e = document.querySelector('[data-testid=invite-page]'); const r = e?.getBoundingClientRect(); return !!r && r.width === innerWidth && r.height === innerHeight })
    await p.click('[data-testid=send-invitation]'); await p.waitForTimeout(200); const errsN = await p.$$eval('.ui-fp .ui-err', e => e.length)
    await p.fill('#iv-n', 'Check Person'); await p.fill('#iv-e', 'check.v15@umpesl.in'); await p.fill('#iv-m', '9000015015'); await p.selectOption('#iv-r', 'FE'); await p.waitForTimeout(150)
    const hasUlb = !!(await p.$('#iv-u')); if (hasUlb && !(await p.$eval('#iv-u', e => e.value))) await p.selectOption('#iv-u', 'ulb_jhs').catch(async () => { const v = await p.$$eval('#iv-u option', o => o.map(x => x.value).filter(Boolean)); await p.selectOption('#iv-u', v[0]) })
    await p.click('#iv-d'); await p.waitForTimeout(150); const tree = await p.$$eval('.ui-pop .ui-row', e => e.length); await p.click('.ui-pop .ui-row >> nth=0'); await p.click('.ui-fp h1')
    await p.click('[data-testid=send-invitation]'); await p.waitForTimeout(1200); const back = /\/settings\/users$/.test(new URL(p.url()).pathname); const hl = await p.$$eval('tr.hl', e => e.map(x => x.innerText))
    rec('V5', 'Invite user: full-screen form, field errors, place fields follow the role, invite lands as Invited', [['Full-screen page', full], ['Errors on empty send', errsN >= 4, String(errsN)], ['Field Engineer asks for ULB and DMAs', hasUlb && tree > 0, `tree rows ${tree}`], ['Back on Users with the new row highlighted', back && hl.some(t => /Check Person[\s\S]*Invited/.test(t)), hl.join(' | ').slice(0, 120)]]) }

  // V6 Bulk invite (Figma 03)
  { await p.click('[data-testid=bulk-invite]'); await p.waitForTimeout(400); const start = await p.evaluate(() => ({ drop: !!document.querySelector('[data-testid=bulk-drop]'), checks: document.querySelectorAll('.ui-checks li').length }))
    await p.click('[data-testid=bulk-sample]'); await p.click('[data-testid=bulk-check]'); await p.waitForSelector('[data-testid=tile-ready]', { timeout: 8000 })
    const rej = await p.$$eval('[data-testid=bulk-rejected] tbody tr', r => r.map(x => x.innerText)); const codes = rej.map(t => (t.match(/E-(US|RA)-\d\d/) || [''])[0])
    const ready = await p.$eval('[data-testid=tile-ready] .n', e => +e.textContent)
    await p.click('[data-testid=bulk-send]'); await p.waitForTimeout(1500); const back = /\/settings\/users$/.test(new URL(p.url()).pathname)
    rec('V6', 'Bulk invite: template, drop area, row checks with error codes, ready rows invited', [['Start page has the drop area and 4 checks', start.drop && start.checks === 4], ['3 rejected rows with codes', rej.length === 3 && codes.every(Boolean), codes.join(',')], ['Ready rows', ready === 21, String(ready)], ['Back on Users after sending', back]]) }

  // V7 Settings sidebar
  { await p.fill('.sb-find input', 'roles'); await p.waitForTimeout(200); const its = await p.$$eval('.sb .sb-it', e => e.map(x => x.textContent.trim())); const icons = await p.$$eval('.sb .sb-grp .gic', e => e.length); await p.fill('.sb-find input', '')
    rec('V7', 'Settings sidebar: search filters the menu; groups have Figma icons', [['Search "roles" leaves Roles and permissions', its.some(t => /Roles and permissions/.test(t)) && its.length <= 3, its.join(', ')], ['Group icons', icons > 0, String(icons)]]) }

  // V8 Projects (S-06) and wizard shell (S-30)
  { await L.go(p, '/settings/projects', 1500); const r = await p.evaluate(() => ({ needs: !!document.querySelector('section[aria-label="Needs you"]'), tabs: document.querySelectorAll('.ui-seg button').length, rows: document.querySelectorAll('.dt-card tbody tr').length }))
    await L.go(p, '/settings/projects/web-m1-26?project=prj_lko&step=1', 1500)
    const w = await p.evaluate(() => { const f = document.querySelector('.ui-wz-foot'); const fr = f?.getBoundingClientRect(); return { groups: document.querySelectorAll('.ui-wz-rail .grp').length, steps: document.querySelectorAll('.ui-wz-step').length, foot: !!fr && fr.bottom <= innerHeight + 1 && fr.top < innerHeight, mid: document.querySelector('.ui-wz-foot .mid')?.textContent, prog: !!document.querySelector('.ui-wz-prog[role=progressbar]') } })
    rec('V8', 'Projects page and set-up wizard follow the Figma layout', [['Needs you section', r.needs], ['Status tabs All/Live/In set-up/Drafts', r.tabs === 4, String(r.tabs)], ['Projects listed', r.rows >= 3, String(r.rows)], ['Rail: 9 steps in 4 groups', w.groups === 4 && w.steps === 9, `${w.groups}/${w.steps}`], ['Footer on screen with "Step 1 of 9" and a progress bar', w.foot && /Step 1 of 9/.test(w.mid || '') && w.prog, w.mid]]) }

  // V9 sign-up screens (WEB-M1-02, WEB-M1-24)
  { await L.go(p, '/auth/set-password-invitation-expired', 1200); await p.click('text=Set password and continue'); const bad = await p.$$eval('[aria-label="Password rules"] li', e => e.filter(x => /not met/.test(x.textContent)).length)
    await p.fill('#su-p', 'Water@Jhansi2026'); const good = await p.$$eval('[aria-label="Password rules"] li', e => e.filter(x => /\(met\)/.test(x.textContent)).length)
    await L.go(p, '/auth/set-password-invitation-expired?state=expired', 800); const exp = await p.isVisible('text=E-US-07')
    await L.go(p, '/auth/set-password-invitation-expired?state=join', 800); const join = await p.isVisible('text=Join a new Project')
    await L.go(p, '/auth/set-up-two-factor', 1200); await p.keyboard.type('111111'); await p.waitForTimeout(150); const wrong = await p.isVisible('text=4 tries left')
    for (let i = 0; i < 4; i++) { await p.waitForTimeout(700); await p.keyboard.type('222222') } await p.waitForTimeout(200); const locked = await p.isVisible('text=Too many attempts')
    await L.go(p, '/auth/set-up-two-factor', 1000); await p.keyboard.type('123456'); await p.waitForTimeout(300); const okc = await p.isVisible('text=Code accepted')
    rec('V9', 'Sign-up screens: password rules, link expired, join a Project, code input states', [['4 rules unmet on empty', bad === 4, String(bad)], ['4 rules met', good === 4, String(good)], ['Link expired E-US-07', exp], ['Join a new Project', join], ['Wrong code E-AU-02 with tries left', wrong], ['Locked after 5 E-AU-03', locked], ['Accepted', okc]]) }

  // V10 phone width: no sideways scroll on the rebuilt screens
  { await p.setViewportSize({ width: 390, height: 844 }); const bad = []
    for (const r of ['/settings/users', '/settings/users/web-m1-09', '/settings/users/web-m1-09?mode=bulk', '/settings/projects', '/settings/projects/web-m1-26?project=prj_lko&step=1', '/auth/set-password-invitation-expired', '/auth/set-up-two-factor']) { /* /__ui is a desktop dev page */ await L.go(p, r, 1000); if (await hscroll(p)) bad.push(r) }
    await p.setViewportSize({ width: 1366, height: 768 })
    rec('V10', 'Rebuilt screens fit a 390 px phone (no sideways scroll)', [['pages', !bad.length, bad.join(', ')]]) }

  // V11 dark mode on the heavy pages (P&ID builder, SCADA viewer, GIS map, model map, IWA): render, no errors, dark page background
  { await p.evaluate(() => { const k = 'wms-mock-ui'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.theme = 'dark'; localStorage.setItem(k, JSON.stringify(s)) }); const bad = []; const e0 = errs.length
    for (const r of ['/settings/scada/diagrams', '/scada/live', '/gis/web-m4-09?town=jhansi', '/hydraulic-model?town=jhansi', '/water-balance']) { await L.go(p, r, 2500)
      const d = await p.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'), bg: getComputedStyle(document.querySelector('.mn') || document.body).backgroundColor }))
      const lum = (d.bg.match(/\d+/g) || [255]).slice(0, 3).reduce((s, x) => s + +x, 0) / 3; if (!d.dark || lum > 80) bad.push(`${r} ${d.bg}`) }
    await p.evaluate(() => { const k = 'wms-mock-ui'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.theme = 'light'; localStorage.setItem(k, JSON.stringify(s)) })
    rec('V11', 'Dark mode on the P&ID builder, SCADA viewer, GIS map, model map and IWA balance', [['dark backgrounds', !bad.length, bad.join('; ')], ['no new page errors', errs.length === e0, errs.slice(e0, e0 + 2).join(' | ')]]) }

  // V12 gallery and contrast
  { await L.go(p, '/__ui', 1200); const g = await p.evaluate(() => ({ l: !!document.querySelector('[data-testid=ui-light]'), d: !!document.querySelector('[data-testid=ui-dark]') }))
    let c = ''; let cok = true; try { c = execSync('node scripts/v15/check-contrast.mjs', { cwd: ROOT }).toString() } catch (e) { cok = false; c = String(e.stdout || e) }
    rec('V12', '/__ui gallery in light and dark; text contrast meets WCAG in both', [['gallery panels', g.l && g.d], ['contrast', cok, (c.match(/check-contrast: .*/) || [''])[0]]]) }

  // V13 tokens only: no hard-coded colours in the v1.5 components and rebuilt screens
  { const files = ['src/wms/ui/kit.tsx', 'src/wms/ui/ui.css', 'src/wms/modules/uam/Invite.tsx', 'src/wms/modules/uam/BulkInvite.tsx', 'src/wms/auth/SignUp.tsx', 'src/wms/modules/tenancy/Onboarding.tsx', 'src/wms/modules/v13/Iwa.tsx']
    const hits = []; for (const f of files) fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((l, i) => { const t = l.replace(/\/\*.*?\*\/|\/\/.*$/g, ''); const m = t.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/g); if (m && !/--ui-tri|FakeQr|fill="#18181b"|fill="#fff"|#fff\b|background: #fff|color: #fff/.test(t)) hits.push(`${f}:${i + 1}`) })
    rec('V13', 'Rebuilt screens use tokens, not hard-coded colours', [['hard-coded colours', !hits.length, hits.slice(0, 8).join(', ')]]) }

  rec('V2', 'No web-font call at run time (works offline)', [['requests to font CDNs', !fontReq.length, fontReq.slice(0, 2).join(', ')]])
  const real = errs.filter(e => !/status of 40[0-9]/.test(e))
  rec('V0', 'No console or page errors during the checks (expected 4xx refusals excluded)', [['errors', !real.length, real.slice(0, 3).join(' | ')]])
  await resetDb(p); await L.signIn(p, 'SA')   // reset clears sessions
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'tests/out/checks-v15.json'), JSON.stringify(out, null, 1))
  console.log(`checks-v15: ${out.filter(x => x.ok).length}/${out.length} pass`); await b.close()
})()
