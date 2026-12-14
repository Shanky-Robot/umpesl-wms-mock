// BA prompt v1.4 §8.2 checks (Hydraulic model workspace). Run against the dev server:
//   BASE=http://localhost:5199 node tests/scripts/checks-v14.cjs
// Writes tests/out/checks-v14.json and prints PASS / FAIL per check. H1…H10 follow the §8.2 list in order.
const fs = require('fs'), path = require('path')
const L = require('./v13-lib.cjs')
const ROOT = path.join(__dirname, '..', '..')
const MODELS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/modules/hyd/data/models.json'), 'utf8'))
const out = []; const rec = (id, title, parts) => { const ok = parts.every(p => p[1]); out.push({ id, title, ok, parts: parts.map(([l, v, n]) => ({ l, ok: !!v, n })) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' ' + title + parts.filter(p => !p[1]).map(p => `\n     ✗ ${p[0]} ${p[2] ?? ''}`).join('')) }
const api = (p, url, method = 'GET', body) => p.evaluate(async ([url, method, body]) => { const m = await import('/src/wms/lib/api.ts'); const t = m.token.get(); const r = await fetch(url, { method, headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json() } catch { /* empty */ } return { s: r.status, j } }, [url, method, body])
const signOut = p => p.evaluate(async () => { const m = await import('/src/wms/lib/api.ts'); m.token.set(null) })
const as = async (p, role) => { await signOut(p); await L.signIn(p, role) }
const waitMap = p => p.waitForFunction(() => document.querySelector('.mm-map')?.__map?.loaded?.() && document.querySelector('[data-testid="mm-count-junction"]'), null, { timeout: 20000 }).catch(() => null)

;(async () => {
  const { b, p, errs } = await L.open(1440, 900, 'DE')
  // H1 each of the 5 ULB models opens on the street map; element counts equal the .inp
  { const bad = [], times = []
    for (const m of MODELS.filter(x => x.approved)) { await L.go(p, `/hydraulic-model?town=${m.town}`, 300); await waitMap(p)
      const got = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid^="mm-count-"]')].map(e => [e.dataset.testid.slice(9), +e.textContent.replace(/\D/g, '')])))
      const want = { junction: m.counts.junctions, reservoir: m.counts.reservoirs, tank: m.counts.tanks, pipe: m.counts.pipes - (m.counts.cv_pipes || 0), pump: m.counts.pumps }
      for (const [k, v] of Object.entries(want)) if (got[k] !== v) bad.push(`${m.town} ${k} ${got[k]}≠${v}`)
      const valves = ['PRV', 'PSV', 'PBV', 'FCV', 'TCV', 'GPV'].reduce((s, k) => s + (got[k] || 0), 0); if (valves !== m.counts.valves) bad.push(`${m.town} valves ${valves}≠${m.counts.valves}`)
      times.push(`${m.town} ${await p.$eval('[data-testid="model-map"]', e => e.dataset.openMs).catch(() => '?')} ms`) }
    rec('H1', 'Each of the 5 ULB models opens on the street map with the .inp element counts', [['Counts per layer equal the parsed .inp (EPyT-checked)', !bad.length, bad.slice(0, 6).join(', ')], ['Open times', true, times.join(' · ')]]) }
  // H2 street layer and attribution
  { await L.go(p, '/hydraulic-model?town=jhansi', 300); await waitMap(p); await p.waitForTimeout(1200)
    const r = await p.evaluate(() => { const m = document.querySelector('.mm-map').__map; const st = m.getStyle(); return { streets: st.layers.filter(l => /^st-(road|building|place)/.test(l.id)).length, attrib: document.querySelector('.maplibregl-ctrl-attrib')?.textContent || '' } })
    rec('H2', 'The street layer and its attribution show', [['Street layers in the map', r.streets > 0, String(r.streets)], ['© OpenStreetMap contributors in the attribution', /OpenStreetMap/.test(r.attrib), r.attrib.slice(0, 120)]]) }
  // H3 clicking each element type shows every property
  { const inp = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/modules/hyd/data/jhansi.inp.json'), 'utf8'))
    const pick = { junction: inp.junctions[0].id, reservoir: inp.reservoirs[0].id, tank: inp.tanks[0].id, pipe: inp.pipes[0].id, pump: inp.pumps[0].id, valve: inp.valves[0].id }
    const MIN = { junction: 5, reservoir: 3, tank: 9, pipe: 8, pump: 6, valve: 7 }; const bad = []
    for (const [k, id] of Object.entries(pick)) { await L.go(p, `/hydraulic-model?town=jhansi&el=${encodeURIComponent(id)}`, 300); await waitMap(p); await p.waitForSelector('[data-testid="mm-inspector"]', { timeout: 8000 }).catch(() => {})
      const r = await p.evaluate(() => ({ id: document.querySelector('[data-testid="insp-id"]')?.textContent || '', rows: document.querySelectorAll('[data-testid="mm-inspector"] .mm-dl > div').length, empty: [...document.querySelectorAll('[data-testid="mm-inspector"] .mm-dl dd')].filter(d => !d.textContent.trim()).length }))
      if (!r.id.includes(id) || r.rows < MIN[k] || r.empty) bad.push(`${k} ${id}: ${r.rows} rows, ${r.empty} empty`) }
    rec('H3', 'Clicking each element type shows every property', [['junction, reservoir, tank, pipe, pump, valve', !bad.length, bad.join('; ')]]) }
  // H4 the tables export
  { await L.go(p, '/hydraulic-model?town=jhansi', 300); await waitMap(p); await p.click('[data-testid="mm-tables"]'); await p.waitForSelector('[data-testid="mm-table"]')
    const [csv] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), p.click('[data-testid="tbl-csv"]')])
    const [xls] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), p.click('[data-testid="tbl-xls"]')])
    const lines = csv ? fs.readFileSync(await csv.path(), 'utf8').trim().split('\n').length : 0
    rec('H4', 'The tables export (CSV and Excel), audited', [['CSV has the junction rows', lines >= 589, `${lines} lines`], ['Excel file', !!xls && /\.xls$/.test(xls.suggestedFilename()), xls?.suggestedFilename()]]) }
  // H5 a 24 h run in the browser completes; 10 random nodes match the build-time results; the time bar changes the map colours
  { await L.go(p, '/gis/web-m4-11?town=jhansi', 2500); await p.fill('[data-testid="sim-hours"]', '24').catch(() => {}); await p.fill('[data-testid="sim-time"]', '00:00').catch(() => {})
    const before = await p.evaluate(async () => (await import('/mock/hyd.ts')).hyd().runs.map(r => r.id))
    await p.click('[data-testid="sim-run"]'); let done = 'timeout'
    for (let i = 0; i < 120 && done === 'timeout'; i++) { await p.waitForTimeout(500); const r = await p.evaluate(async ids => { const h = (await import('/mock/hyd.ts')).hyd(); const x = h.runs.find(y => !ids.includes(y.id)); return x && (x.status === 'done' || x.status === 'failed') ? x.status + ' ' + x.id + (x.error ? ' ' + x.error : '') : null }, before); if (r) done = r }
    const cmp = await p.evaluate(async () => { const { inpText, loadBase } = await import('/src/wms/modules/hyd/data.ts'); const { runSimulation } = await import('/src/wms/modules/hyd/simClient.ts')
      const base = await loadBase('jhansi'); const r = await runSimulation('chk-' + Date.now(), await inpText('jhansi'), { hours: 24, hydStepMin: 60, reportStepMin: 60 })
      const J = base.node_ids.map((id, i) => base.node_kind[i] === 0 ? i : -1).filter(i => i >= 0); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      const ids = Array.from({ length: 10 }, () => J[Math.floor(rnd() * J.length)]); let worst = 0
      for (const i of ids) { const j = r.node_ids.indexOf(base.node_ids[i]); for (const k of [0, 6, 12, 18, 24]) worst = Math.max(worst, Math.abs(r.pressure[k][j] - base.pressure[k][i])) }
      return { worst: +worst.toFixed(4), engine: r.engine, steps: r.times.length } })
    await L.go(p, '/hydraulic-model?town=jhansi', 300); await waitMap(p); await p.waitForTimeout(800)
    const st = async () => p.evaluate(() => { const m = document.querySelector('.mm-map').__map; return ['J-206', 'J-140', 'J-368', 'J-451'].map(id => m.getFeatureState({ source: 'm-nodes', id })?.v) })
    const a = await st(); await p.focus('[data-testid="mm-step"]'); for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500); const c = await st()
    const stepMs = await p.$eval('[data-testid="model-map"]', e => +e.dataset.stepMs || 0)
    rec('H5', 'A 24 h run completes in the browser and matches the build-time results; the time bar recolours the map', [['Run through the set-up form completes', /^done/.test(done), done], [`10 random nodes within 0.01 m of the build (${cmp.engine})`, cmp.worst <= 0.01, `max Δ ${cmp.worst} m over ${cmp.steps} steps`],
      ['Feature-state values change with the step', JSON.stringify(a) !== JSON.stringify(c) && c.every(x => typeof x === 'number'), JSON.stringify([a, c])], ['Step change under 100 ms', stepMs > 0 && stepMs < 100, `${stepMs} ms`]]) }
  // H6 the Control Room is refused (403) and the refusal is audited
  { await as(p, 'CR'); const r = await api(p, '/admin/wms/simulations', 'POST', { ulb_id: 'ulb_jhs', model_key: 'jhansi', hours: 24, step_min: 60, report_min: 60 })
    await L.go(p, '/gis/web-m4-11?town=jhansi', 1500); const btn = await p.$eval('[data-testid="sim-run"]', e => e.disabled).catch(() => true)
    const aud = await p.evaluate(async () => (await import('/mock/db.ts')).getDB().audit.find(a => a.path === '/admin/wms/simulations' && a.status === 403 && a.role === 'CR'))
    rec('H6', 'The Control Room is refused (403) and the refusal is audited', [['API 403', r.s === 403, String(r.s)], ['Run button disabled for CR', btn], ['Audit row with status 403', !!aud, aud ? aud.id : 'none']]) }
  // H7 uploading a bundled .inp reaches "Submitted for approval"; a broken .inp shows the line-numbered error
  { await as(p, 'DE'); await L.go(p, '/gis/web-m4-08?town=lakhimpur&panel=upload', 2500); await p.click('[data-testid="sample-lakhimpur"]')
    await p.waitForFunction(() => /solved/i.test(document.querySelector('[data-testid="upload-trial"]')?.textContent || ''), null, { timeout: 20000 }).catch(() => {})
    const gis = await p.$eval('[data-testid="upload-gis"]', e => e.textContent).catch(() => ''); await p.waitForSelector('[data-testid="upload-preview"] canvas', { timeout: 8000 }).catch(() => {})
    await p.click('[data-testid="upload-submit"]'); const sent = await p.waitForSelector('[data-testid="upload-sent"]', { timeout: 6000 }).then(e => e.textContent()).catch(() => '')
    const broken = '[TITLE]\nbroken sample\n[JUNCTIONS]\nJ1 abc 1\nJ2 100 1\n[RESERVOIRS]\nR1 120\n[PIPES]\nP1 R1 J1 100 150 130 0 Open\nP2 J1 J9 100 150 130 0 Open\n[END]\n'
    await p.setInputFiles('[data-testid="upload-file"]', { name: 'broken.inp', mimeType: 'text/plain', buffer: Buffer.from(broken) }); await p.waitForTimeout(800)
    const err = await p.$$eval('[data-testid="upload-check"] table tbody tr', r => r.map(x => x.textContent)).catch(() => [])
    rec('H7', 'A bundled .inp reaches "Submitted for approval"; a broken .inp shows line-numbered errors', [['Trial run, GIS match and preview', /matched/.test(gis), gis.slice(0, 90)], ['Submitted (maker-checker, 202)', /APR-/.test(sent), sent.slice(0, 60)],
      ['Line 4 numeric error', err.some(t => /^4\s*202/.test(t.trim()) || /^4/.test(t.trim()) && /202|numeric|number/i.test(t)), err.slice(0, 3).join(' | ')], ['Line 10 undefined node J9 (203)', err.some(t => /^10\s*203/.test(t.trim()) && /J9/.test(t)), '']]) }
  // H8 version compare shows changes for Lakhimpur and Farrukhabad; Etawah (see D-70)
  { const r = {}
    for (const t of ['lakhimpur', 'farrukhabad', 'etawah']) { await L.go(p, `/gis/web-m4-08?town=${t}`, 2500); await p.waitForSelector('[data-testid="vc-sections"]', { timeout: 8000 }).catch(() => {})
      r[t] = await p.evaluate(() => ({ pipes: [...document.querySelectorAll('[data-testid="vc-sections"] tbody tr')].find(x => /^pipes/.test(x.textContent))?.children[5]?.textContent, note: document.querySelector('[data-testid="etawah-note"]')?.textContent || '', delta: document.querySelectorAll('[data-testid="delta-map"] circle').length })) }
    rec('H8', 'Version compare shows changes for Lakhimpur and Farrukhabad; the Etawah identity is reported (D-70)', [['Lakhimpur pipes changed', +r.lakhimpur.pipes > 0, r.lakhimpur.pipes], ['Farrukhabad pipes changed', +r.farrukhabad.pipes > 0, r.farrukhabad.pipes], ['Difference map drawn', r.lakhimpur.delta > 0, String(r.lakhimpur.delta)],
      ['Etawah: identical pair named (Etawah_ULB_10 = without10)', /identical pair is Etawah_ULB_10\.inp and Etawah_ULB_without10%\.inp/.test(r.etawah.note), r.etawah.note.slice(0, 100)]]) }
  // H9 no edit, what-if or control action is enabled anywhere
  { const bad = []
    await L.go(p, '/hydraulic-model?town=jhansi&el=PMP-2', 300); await waitMap(p); await p.waitForSelector('[data-testid="insp-edit"]', { timeout: 6000 }).catch(() => {})
    for (const t of ['mm-edit', 'insp-edit']) if (!(await p.$eval(`[data-testid="${t}"]`, e => e.disabled).catch(() => false))) bad.push(t)
    for (const pg of ['/hydraulic-model?town=jhansi', '/gis/web-m4-13?town=jhansi', '/gis/web-m4-14?town=jhansi', '/gis/web-m4-11?town=jhansi', '/hydraulic-model/elements?town=jhansi']) { await L.go(p, pg, 2500)
      const en = await p.$$eval('button, a', l => l.filter(e => /\b(edit network|what-if|apply|send to scada|set-?point|start pump|stop pump|open valve|close valve|optimi[sz]e|fire.flow)\b/i.test(e.textContent) && !e.disabled && e.getAttribute('aria-disabled') !== 'true').map(e => e.textContent.trim().slice(0, 40)))
      if (en.length) bad.push(pg + ': ' + en.join(', ')) }
    const src = require('child_process').execSync(`grep -rEil --exclude=engine.ts "sendCommand|writeTag|setLinkValue|setNodeValue" ${path.join(ROOT, 'src/wms/modules/hyd')} || true`).toString().trim()
    rec('H9', 'No edit, what-if or control action is enabled anywhere (SEC-01)', [['Greyed edit buttons and no enabled command', !bad.length, bad.join('; ')], ['No model-edit or command calls in hyd/ (engine.ts sets tank levels in its in-memory run copy only)', !src, src]]) }
  // H10 GIS map ↔ Model map keep the place and zoom
  { const c = '78.5712,25.4536,15.40'; await L.go(p, `/gis/web-m4-09?town=jhansi&c=${c}`, 4000); await p.click('[data-testid="show-in-model"]'); await waitMap(p); await p.waitForTimeout(600)
    const v1 = await p.evaluate(() => { const m = document.querySelector('.mm-map').__map; const x = m.getCenter(); return [x.lng, x.lat, m.getZoom()] })
    await p.click('[data-testid="mm-show-gis"]'); await p.waitForTimeout(2500); const back = new URL(p.url()).searchParams.get('c') || ''
    const [lng, lat, z] = c.split(',').map(Number); const near = (v, w, t) => Math.abs(v - w) <= t; const [bl, bt, bz] = back.split(',').map(Number)
    rec('H10', 'GIS map ↔ Model map links keep the place and zoom', [['GIS → Model', near(v1[0], lng, 1e-4) && near(v1[1], lat, 1e-4) && near(v1[2], z, 0.05), v1.map(x => x.toFixed(4)).join(',')], ['Model → GIS', near(bl, lng, 1e-4) && near(bt, lat, 1e-4) && near(bz, z, 0.05), back]]) }
  const real = errs.filter(e => !/status of 40[0-9]/.test(e))
  rec('H0', 'No console or page errors during the checks (expected 4xx refusals excluded)', [['errors', !real.length, real.slice(0, 3).join(' | ')]])
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'tests/out/checks-v14.json'), JSON.stringify(out, null, 1))
  console.log(`checks-v14: ${out.filter(x => x.ok).length}/${out.length} pass`); await b.close()
})()
