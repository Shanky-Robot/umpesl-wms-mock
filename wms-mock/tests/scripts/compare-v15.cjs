// BA prompt v1.5 §5: side-by-side "Figma | mock" images for the rebuilt screens → docs/v15/compare/<screen-id>.png
// Needs the Figma PDF export rendered by scripts/v15/read-figma-pdf.py into inputs/figma/out/A (git-ignored).
//   BASE=http://localhost:5199 node tests/scripts/compare-v15.cjs
const fs = require('fs'), path = require('path')
const L = require('./v13-lib.cjs')
const ROOT = path.join(__dirname, '..', '..'), FIG = path.join(ROOT, 'inputs/figma/out/A'), OUT = path.join(ROOT, 'docs/v15/compare')
const PAIRS = [
  ['WEB-M1-08', 'p006', '/settings/users', null, 'SA'],
  ['WEB-M1-09', 'p008', '/settings/users/web-m1-09', async p => { await p.fill('#iv-n', 'Amit Verma'); await p.fill('#iv-e', 'amit.v@umpesl.in'); await p.fill('#iv-m', '9810012345'); await p.selectOption('#iv-r', 'FE'); await p.waitForTimeout(200) }, 'SA'],
  ['WEB-M1-09-bulk', 'p077', '/settings/users/web-m1-09?mode=bulk', async p => { await p.click('[data-testid=bulk-sample]'); await p.click('[data-testid=bulk-check]'); await p.waitForSelector('[data-testid=tile-ready]') }, 'UA'],
  ['WEB-M1-02', 'p014', '/auth/set-password-invitation-expired', null, 'SA'],
  ['WEB-M1-02-expired', 'p048', '/auth/set-password-invitation-expired?state=expired', null, 'SA'],
  ['WEB-M1-02-join', 'p049', '/auth/set-password-invitation-expired?state=join', null, 'SA'],
  ['WEB-M1-24', 'p016', '/auth/set-up-two-factor', null, 'SA'],
  ['WEB-M1-06', 'p059', '/settings/projects', null, 'SA'],
  ['WEB-M1-26', 'p020', '/settings/projects/web-m1-26?project=prj_lko&step=1', null, 'SA'],
  ['WEB-M1-28', 'p035', '/settings/projects/web-m1-28?project=prj_lko&step=3', null, 'SA'],
  ['WEB-M1-32', 'p029', '/settings/projects/web-m1-32?project=prj_mzp&step=9', null, 'SA'],
]
;(async () => {
  fs.mkdirSync(OUT, { recursive: true }); let n = 0
  for (const role of ['SA', 'UA']) {
    const { b, p } = await L.open(1366, 768, role)
    for (const [id, fig, route, act, who] of PAIRS.filter(x => x[4] === role)) {
      if (!fs.existsSync(path.join(FIG, fig + '.png'))) { console.log('skip', id, '(no Figma render)'); continue }
      await L.go(p, route, 1600); if (act) await act(p); await p.waitForTimeout(300)
      const mock = (await p.screenshot({ type: 'png' })).toString('base64'); const figma = fs.readFileSync(path.join(FIG, fig + '.png')).toString('base64')
      const q = await b.newPage({ viewport: { width: 2 * 1366 + 48, height: 768 + 64 } })
      await q.setContent(`<body style="margin:0;background:#e4e4e7;font:600 14px system-ui;display:flex;gap:16px;padding:16px"><figure style="margin:0"><figcaption style="margin-bottom:6px">Figma · ${fig}</figcaption><img style="width:1366px;height:768px;display:block" src="data:image/png;base64,${figma}"></figure><figure style="margin:0"><figcaption style="margin-bottom:6px">Mock · ${id} · ${route}</figcaption><img style="width:1366px;height:768px;display:block" src="data:image/png;base64,${mock}"></figure></body>`)
      await q.screenshot({ path: path.join(OUT, id + '.png') }); await q.close(); n++; console.log('wrote', id)
    }
    await b.close()
  }
  console.log(`compare-v15: ${n} images in docs/v15/compare`)
})()
