// BA prompt v1.3 §9 checks. Run against the dev server: BASE=http://localhost:5199 node tests/scripts/checks-v13.cjs
// Writes tests/out/checks-v13.json and prints PASS / FAIL per check.
const fs = require('fs'), path = require('path')
const L = require('./v13-lib.cjs')
const ROOT = path.join(__dirname, '..', '..')
const out = []; const rec = (id, title, parts) => { const ok = parts.every(p => p[1]); out.push({ id, title, ok, parts: parts.map(([l, v, n]) => ({ l, ok: !!v, n })) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + title); for (const [l, v, n] of parts) if (!v) console.log('   x ' + l + (n ? ' · ' + n : '')) }
const api = async (p, url, method = 'GET', body) => p.evaluate(async ([url, method, body]) => { const m = await import('/src/wms/lib/api.ts'); const t = m.token.get(); const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => null) } }, [url, method, body])
const signOut = p => p.evaluate(async () => { const m = await import('/src/wms/lib/api.ts'); m.token.set(null) })

;(async () => {
  const { b, p, errs } = await L.open(1440, 900)
  // C1 every menu item opens its page and is active
  { const items = await p.evaluate(async () => (await import('/src/wms/spec/registry.ts')).menuIndex().filter(m => m.side === 'Main menu'))
    const bad = []
    for (const it of items) { await L.go(p, it.route, 700); if (/^\/(portal|m)\//.test(it.route + '/')) { if (/\/login/.test(await p.evaluate(() => location.pathname))) bad.push(it.label + ' (sign-in)'); continue } // stand-alone channels have no sidebar
      const active = await p.$eval('aside .sb-it.on', e => e.textContent.trim()).catch(() => ''); const err = await p.$('.pg-err, [data-error]'); if (!active.includes(it.label) || err) bad.push(`${it.label} (${active || 'none'})`) }
    rec('C1', 'Every main-menu item opens its page and is active', [[`${items.length} items`, !bad.length, bad.slice(0, 6).join(', ')]]) }
  // C2 every screen has one menu home or parent
  { const map = fs.readFileSync(path.join(ROOT, 'docs/v13/MENU_MAP.md'), 'utf8'); const m = map.match(/(\d+) screens: (\d+) are a menu item, (\d+) open from a parent page, (\d+) belongs? to the shell, (\d+) retired/)
    rec('C2', 'Every screen has one menu home or parent (MENU_MAP.md)', [['Summary line present', !!m], ['Counts add up', m && +m[1] === +m[2] + +m[3] + +m[4] + +m[5], m && m[0]]]) }
  // C3 hierarchy names on pages match the seed
  { const names = await p.evaluate(async () => { const d = (await import('/mock/db.ts')).getDB(); return { circles: d.org.filter(n => n.kind === 'circle' && n.parent_id === 'prj_ump').map(n => n.name), dmas: d.org.filter(n => n.kind === 'dma' && n.id.startsWith('dma_jhs')).map(n => n.code) } })
    const pages = ['/dashboard', '/water-balance', '/water-balance/iwa', '/alarms', '/meters', '/consumers', '/gis', '/water-balance/mnf', '/reports', '/settings/hierarchy']
    const bad = []; for (const pg of pages) { await L.go(pg === '/dashboard' ? p : p, pg, 1200); const t = await p.evaluate(() => document.body.innerText); if (/DMA-(0[4-9]|1\d)\b/.test(t) && !/DMA-1\d/.test('')) bad.push(pg + ' shows a DMA code that is not in the seed'); if (/Bundelkhand|Rohilkhand|Awadh|Doab/.test(t)) bad.push(pg + ' shows an old circle name') }
    rec('C3', 'Circle / ULB / DMA names on 10 pages match the seed', [['Circles from the letters', names.circles.join(',') === 'Jhansi,Kanpur,Bareilly,Lucknow', names.circles.join(',')], ['Jhansi DMAs 01–03', names.dmas.sort().join(',') === 'DMA-01,DMA-02,DMA-03', names.dmas.join(',')], ['No old names on pages', !bad.length, bad.join('; ')]]) }
  // C4 IWA boxes add up for every DMA and day
  { const r = await p.evaluate(async () => { const { iwaBalance } = await import('/mock/iwa.ts'); const { iwaInputFor } = await import('/mock/msw/handlers/iwa.ts'); const { dmaWeeks, DAYS } = await import('/mock/seed/ops.ts'); const bad = []; let n = 0
      for (const id of Object.keys(dmaWeeks())) for (const day of [...DAYS, 'week']) { const i = iwaInputFor(id, day); if (!i || i.siv == null) continue; const x = iwaBalance(i); const v = k => x.boxes[k]?.value; n++
        if (Math.abs(v('siv') - v('auth') - v('wl')) > 0.02 || Math.abs(x.nrw - (v('siv') - v('bac'))) > 0.02 || Math.abs(v('wl') - v('al') - v('rl')) > 0.02) bad.push(id + ' ' + day) }
      const w = iwaBalance({ siv: 1046.0, bac: 781.2, uac: 4.0, metered: 781.2, reporting_pct: 97, rl_mnf: 220, ili: { connections: 984, pressure: 30 } }); return { n, bad, al: w.al, rl: w.rl } })
    rec('C4', 'IWA boxes add up (SIV = AC + WL; NRW = SIV − BAC; WL = AL + RL) and the worked example holds', [[`${r.n} DMA-periods`, !r.bad.length, r.bad.slice(0, 5).join(', ')], ['AL 18.24, RL 242.56', r.al === 18.24 && r.rl === 242.56, `AL ${r.al} RL ${r.rl}`]]) }
  // C6 audit entry after a change, History shows it
  { await L.go(p, '/settings/thresholds', 1500); const before = (await api(p, '/admin/audit?limit=1')).j.count
    await api(p, '/admin/wms/audit/event', 'POST', { action: 'export', entity: 'threshold', detail: 'checks-v13' })
    const after = await api(p, '/admin/audit?limit=5&types=threshold'); const v = await api(p, '/admin/audit/verify')
    await p.click('[data-testid="history-btn"]').catch(() => {}); await p.waitForTimeout(900); const hist = await p.$eval('.hist-body', e => e.innerText).catch(() => '')
    rec('C6', 'An audit entry appears after a change and History shows it; the chain verifies', [['Entry added', after.j.data.some(a => a.detail === 'checks-v13')], ['History lists it', /checks-v13/.test(hist)], ['Chain verified', v.j.ok, JSON.stringify(v.j).slice(0, 80)], ['Count grew', after.j && (await api(p, '/admin/audit?limit=1')).j.count > before]]) }
  // C7 GIS layer and feature counts match the build
  { const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/modules/ghm/data/index.json'), 'utf8')); const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/modules/ghm/data/jhansi.json'), 'utf8'))
    await L.go(p, '/gis', 4000); const sub = await p.$eval('.pg .ph', e => e.innerText).catch(() => '')
    rec('C7', 'GIS layer counts match the source build', [['Jhansi on Jhansi_SourceToEnd.inp', /Jhansi_SourceToEnd\.inp/.test(sub)], ['689 pipes / 591 nodes / 2,957 points', g.pipes.features.length === 689 && g.nodes.features.length === 591 && g.consumers.features.length === 2957], ['Index matches file', idx.find(x => x.key === 'jhansi').pipes === g.pipes.features.length], ['No personal fields on consumers', !g.consumers.features.some(f => Object.keys(f.properties).some(k => /name|address|mobile|phone/i.test(k)))]]) }
  // C8 2D ↔ 3D
  { await L.go(p, '/gis/web-m4-12', 4000); await p.click('[data-testid="show-3d"]'); await p.waitForTimeout(1500); const pitch3 = await p.evaluate(() => document.querySelector('[aria-pressed="true"][data-testid="show-3d"]') !== null)
    await p.getByRole('button', { name: '2D' }).click(); await p.waitForTimeout(800); const back = await p.evaluate(() => document.querySelector('[data-testid="show-3d"]').getAttribute('aria-pressed'))
    rec('C8', '2D ↔ 3D switch works', [['3D on', pitch3], ['Back to 2D', back === 'false']]) }
  // C9 upload wizards reach "Submitted for approval"
  { const res = []; for (const k of ['gis', 'model']) { await L.go(p, `/settings/gis-uploads?tab=${k === 'gis' ? 'gis' : 'inp'}&sample=${k}`, 1800); await p.getByRole('button', { name: 'Run gates' }).click(); await p.getByRole('button', { name: 'Next' }).click(); for (const x of await p.locator('[data-testid=upload-ids] button', { hasText: 'Accept' }).all()) await x.click() /* v1.8 D-139: ID changes decided first */; await p.getByRole('button', { name: 'Next' }).click(); await p.getByRole('button', { name: 'Submit for approval' }).click(); await p.waitForTimeout(900); res.push(await p.evaluate(() => /Submitted for approval/.test(document.body.innerText))) }
    rec('C9', 'GIS and model upload wizards reach "Submitted for approval"', [['GIS package', res[0]], ['Model', res[1]]]) }
  // C10 SCADA viewer ULB → card → site → back
  { await L.go(p, '/scada', 2500); const t0 = await p.evaluate(() => location.pathname); const link = p.locator('.bx', { hasText: 'DMA-03 inlet' }).first(); let site = false, back = false
    if (await link.count()) { await link.click(); await p.waitForTimeout(1500); site = /\/scada\/(sites|site)\//.test(await p.evaluate(() => location.pathname)) || /site=/.test(await p.evaluate(() => location.search)); await p.goBack(); await p.waitForTimeout(1200); back = (await p.evaluate(() => location.pathname)) === t0 }
    rec('C10', 'SCADA viewer goes ULB → site → back', [['Site opens', site], ['Back returns', back]]) }
  // C11 builder: DE saves and submits, PA approves (maker-checker)
  { await signOut(p); await L.signIn(p, 'DE'); const sv = await api(p, '/admin/wms/scada-pages/D-TW3', 'PUT', (await api(p, '/admin/wms/scada-pages/D-TW3')).j.diagram)
    const sub = await api(p, '/admin/wms/scada-pages/D-TW3/publish', 'POST', { force: true }); await signOut(p); await L.signIn(p, 'PA')
    const list = await api(p, '/admin/approval-requests?status=all&limit=200'); const a = list.j.data.find(x => x.kind === 'diagram_publish' && x.status === 'pending'); const ap = a ? await api(p, `/admin/approval-requests/${a.id}/approve`, 'POST', {}) : { s: 0 }
    const d = await api(p, '/admin/wms/scada-pages/D-TW3'); const paEdit = await api(p, '/admin/wms/scada-pages/D-TW3', 'PUT', d.j.diagram)
    rec('C11', 'Builder saves a draft and publishes through maker-checker', [['DE saves draft', sv.s === 200], ['DE publish → 202 approval', sub.s === 202], ['PA approves', ap.s === 200], ['Published = draft', d.j.diagram.published === d.j.diagram.version && !d.j.diagram.pending], ['PA cannot edit (OP-71)', paEdit.s === 403]]) }
  // C13 DWG import (D-59): Etawah sample → 6 steps → saved draft opens in the builder with the drawing underlay
  { await signOut(p); await L.signIn(p, 'SA'); await L.go(p, '/settings/scada/diagrams/import-dwg?sample=1', 3500)
    let kpis = ''; for (const n of ['Use selected sheet →', 'Match with tag register →', 'Build SCADA P&ID →', 'Check and publish →']) { await p.getByRole('button', { name: n }).click(); await p.waitForTimeout(1200); if (n.startsWith('Match')) kpis = await p.$$eval('.dwg-kpis b', l => l.map(x => x.textContent).join(',')) }
    await p.click('[data-testid="dwg-save"]'); await p.waitForTimeout(3500); const path0 = await p.evaluate(() => location.pathname); const id = (path0.match(/diagrams\/([^/]+)\/edit/) || [])[1]
    const nodes = await p.$$eval('.react-flow__node', l => l.length); const under = !!(await p.$('.pid-under img'))
    const pub = id ? await api(p, `/admin/wms/scada-pages/${id}/publish`, 'POST', { force: true }) : { s: 0 }
    const aud = await api(p, '/admin/audit?limit=50'); const logged = (aud.j?.data || []).some(x => x.action === 'import_dwg')
    rec('C13', 'DWG import builds the Etawah P&ID, saves a draft and opens it in the builder', [['Match counts 87,14,1,13,12', kpis.startsWith('87,14,1,13,12'), kpis], ['Builder opened', !!id, path0], ['125 symbols', nodes === 125, String(nodes)], ['Underlay shown', under], ['SA publishes', pub.s === 200], ['Audited import_dwg', logged]])
    // C14 Site P&IDs viewer: published diagram with live values, read-only instrument card
    await signOut(p); await L.signIn(p, 'SA'); await L.go(p, `/scada/site-pids?d=${id}`, 4500)
    const vals = await p.$$eval('.pidc-v', l => l.length); await p.locator('.pidc-sym[aria-label*="PIT"]').first().click(); await p.waitForTimeout(700)
    const card = await p.$eval('[role=dialog]', e => e.innerText).catch(() => ''); const cmd = /\b(Start|Stop|Open valve|Close valve|Setpoint)\b/.test(card.replace(/no start, stop or setpoint/i, ''))
    rec('C14', 'Site P&IDs shows live values and a read-only instrument card', [['Value fields', vals > 40, String(vals)], ['Card opens', /Value/.test(card)], ['No command (SEC-01)', !cmd]]) }
  // C15 EPANET extended period (SRS-M4-024) runs in the browser for DE; Control Room is refused
  { await signOut(p); await L.signIn(p, 'DE'); await L.go(p, '/gis/web-m4-12', 4500); await p.click('[data-testid="eps-open"]'); await p.waitForTimeout(400)
    await p.selectOption('[data-testid="eps-hours"]', '48'); await p.click('[data-testid="eps-run"]'); const done = await p.waitForSelector('[data-testid="eps-result"]', { timeout: 60000 }).then(() => true, () => false)
    const steps = done ? await p.$eval('[data-testid="eps-step"]', e => e.max) : '0'; const hrs = await p.$$eval('[data-testid="eps-hours"] option', l => l.map(o => o.value).join(','))
    await signOut(p); await L.signIn(p, 'CR'); await L.go(p, '/gis/web-m4-12', 4000); await p.click('[data-testid="eps-open"]'); await p.waitForTimeout(400)
    const crOff = await p.$eval('[data-testid="eps-run"]', e => e.disabled)
    rec('C15', 'EPANET 6–48 h extended-period run in the browser; Control Room cannot run it', [['Durations 6..48 step 6', hrs === '6,12,18,24,30,36,42,48', hrs], ['48 h solved (49 hourly steps)', done && steps === '48', steps], ['CR refused', crOff]]) }
  // C16 removed by client decision (D-60): operator app, consumer app, citizen portal, WTP drawings
  { await L.go(p, '/m/operator/01', 1200); const op = await p.evaluate(() => location.pathname); await L.go(p, '/portal', 1200); const pt = await p.evaluate(() => location.pathname)
    await signOut(p); await L.signIn(p, 'SA'); await L.go(p, '/dashboard', 1500); const menu = await p.evaluate(() => [...document.querySelectorAll('aside')].map(e => e.innerText).join(' '))
    const left = ['Mobile apps', 'Operator app', 'Consumer app', 'Citizen portal', 'WTP drawings'].filter(x => menu.includes(x))
    await L.go(p, '/scada/wtp-drawings', 1200); const wtp = await p.evaluate(() => document.body.innerText)
    rec('C16', 'Mobile apps, citizen portal and WTP drawings are gone', [['/m/* → sign-in or console', !/\/m\//.test(op), op], ['/portal → sign-in or console', !/^\/portal/.test(pt), pt], ['No menu items', !left.length, left.join(', ')], ['WTP drawings route is not a page', !/WTP drawings/.test(wtp)]]) }
  // C17 Admin "Add or upload" on main pages opens Settings (SA, PA, UA only; UA never sees platform entries)
  { const seen = {}
    for (const r of ['SA', 'PA', 'UA', 'CR', 'DE']) { await signOut(p); await L.signIn(p, r); await L.go(p, '/gis', 2500)
      const has = await p.$('[data-testid="admin-add"]'); let to = []
      if (has) { await has.click(); await p.waitForTimeout(300); to = await p.$$eval('[data-testid="admin-add-item"]', l => l.map(e => e.dataset.to)); await p.keyboard.press('Escape') }
      seen[r] = to }
    await signOut(p); await L.signIn(p, 'UA'); await L.go(p, '/dashboard', 1500); let uaDash = []
    const btn = await p.$('[data-testid="admin-add"]'); if (btn) { await btn.click(); await p.waitForTimeout(300); uaDash = await p.$$eval('[data-testid="admin-add-item"]', l => l.map(e => e.dataset.to)); await p.keyboard.press('Escape') }
    await signOut(p); await L.signIn(p, 'PA'); await L.go(p, '/gis', 2500); await p.click('[data-testid="admin-add"]'); await p.waitForTimeout(300)
    await p.locator('[data-testid="admin-add-item"]', { hasText: 'hydraulic model' }).click(); await p.waitForTimeout(1200); const landed = await p.evaluate(() => location.pathname + location.search)
    rec('C17', 'Admins get "Add or upload" on main pages, opening Settings', [['SA, PA, UA see it', ['SA', 'PA', 'UA'].every(r => seen[r].length), JSON.stringify(seen)], ['All targets are Settings', Object.values(seen).flat().every(t => t.startsWith('/settings/'))],
      ['CR and DE do not', !seen.CR.length && !seen.DE.length], ['UA has no new-project entry', !uaDash.some(t => /projects/.test(t)), uaDash.join(', ')], ['Opens the .inp upload', landed === '/settings/gis-uploads?tab=inp', landed]]) }
  // C18 GIS map tools from the Voltas-main PoC: style by attribute, filter count, data checks, up/downstream trace, print sheet
  { await signOut(p); await L.signIn(p, 'DE'); await L.go(p, '/gis/web-m4-09', 4500)
    const down = await p.$eval('[data-testid="trace-result"]', e => e.innerText).catch(() => '')
    await p.click('[data-testid="trace-up"]'); await p.click('[data-testid="trace-run"]'); await p.waitForTimeout(500); const up = await p.$eval('[data-testid="trace-result"]', e => e.innerText).catch(() => '')
    await p.click('[data-testid="gis-tab-style"]'); await p.selectOption('[data-testid="gis-theme-select"]', 'mat'); await p.waitForTimeout(400); const leg = await p.$eval('[data-testid="gis-theme-legend"]', e => e.innerText).catch(() => '')
    await p.click('[data-testid="gis-tab-filter"]'); await p.selectOption('[aria-label="Minimum diameter"]', '200'); await p.waitForTimeout(500); const cnt = await p.$eval('[data-testid="gis-filter-count"]', e => e.innerText.replace(/\s+/g, ' ')).catch(() => '')
    await p.click('[data-testid="gis-tab-qa"]'); const qa = await p.$$eval('[data-check]', l => l.length)
    await p.click('[data-testid="gis-print-open"]'); await p.waitForTimeout(600); const img = await p.$eval('[data-testid="gis-print"] img', e => e.src.length).catch(() => 0)
    const pipes = n => Number((/(?:Down|Up)stream pipes\s*([\d,]+)/.exec(n) || [])[1]?.replace(/,/g, '') || 0)
    rec('C18', 'GIS map: style by attribute, filter count, data checks, up/downstream trace, print sheet', [['Downstream from the OHT reaches the network', pipes(down) > 600, String(pipes(down))], ['Upstream trace runs', /Upstream pipes/.test(up) && pipes(up) > 0, String(pipes(up))],
      ['Material legend (normalised)', /DI/.test(leg), leg.slice(0, 60)], ['Filter says n of N', /Showing \d+ of 689 pipes/.test(cnt), cnt], ['9 data checks', qa === 9, String(qa)], ['Print sheet has a vector map', img > 20000, String(img)]]) }
  // C5 Viewer: IWA 403, no menu item; audit 403
  { await signOut(p); await L.signIn(p, 'VW'); await L.go(p, '/water-balance/iwa', 1500); const t = await p.evaluate(() => document.body.innerText); const iwa = await api(p, '/admin/wms/iwa'); const aud = await api(p, '/admin/audit')
    const menu = await p.evaluate(() => [...document.querySelectorAll('aside .sb-it')].some(e => /IWA/.test(e.textContent)))
    rec('C5', 'Viewer gets 403 on the IWA page and the audit trail', [['403 page', /403/.test(t)], ['No menu item', !menu], ['IWA API 403', iwa.s === 403], ['Audit API 403', aud.s === 403]]) }
  // C12 no control action anywhere
  { const src = require('child_process').execSync(`grep -rEil --exclude-dir=generated "(start|stop) (the )?(pump|valve)\\b.*onClick|(open|close) (the )?valve\\b.*onClick|sendCommand|writeTag" ${path.join(ROOT, 'src')} || true`).toString().trim()
    rec('C12', 'No pump or valve command anywhere (SEC-01)', [['No command UI or write calls in src', !src, src.split('\n').slice(0, 3).join(', ')]]) }
  const real = errs.filter(e => !/status of 40[13]/.test(e)) // 401 / 403 are expected: the Viewer and PA steps test refusals
  rec('C0', 'No console or page errors during the checks (expected 401 / 403 refusals excluded)', [['errors', !real.length, real.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'tests/out/checks-v13.json'), JSON.stringify(out, null, 1))
  console.log(`checks-v13: ${out.filter(x => x.ok).length}/${out.length} pass`); await b.close()
})()
