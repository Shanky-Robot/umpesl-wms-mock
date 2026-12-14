// BA prompt v1.5 §8: key pages in light and dark into docs/v15/screenshots/<MODE>/ (1366 × 768, the Figma frame size).
//   MODE=before|after BASE=http://localhost:5199 node tests/scripts/shots-v15.cjs
const fs = require('fs'), path = require('path'); const L = require('./v13-lib.cjs')
const MODE = process.env.MODE || 'after'
const OUT = path.join(__dirname, '..', '..', 'docs/v15/screenshots', MODE); fs.mkdirSync(OUT, { recursive: true })
const PAGES = [
  ['users', '/settings/users'], ['invite', '/settings/users/invite'], ['dashboard', '/dashboard'], ['projects', '/settings/projects'],
  ['wizard', '/settings/projects/web-m1-26'], ['live', '/scada/live'], ['alarms', '/alarms'], ['gis', '/gis?town=jhansi'],
  ['model', '/hydraulic-model?town=jhansi'], ['iwa', '/water-balance'], ['audit', '/settings/audit'], ['reports', '/reports'],
  ['profile', '/profile'], ['roles', '/settings/roles'], ['inbox', '/inbox'],
]
;(async () => {
  const { b, p, errs } = await L.open(1366, 768, 'SA')
  for (const theme of ['light', 'dark']) {
    await p.evaluate(t => { const k = 'wms-mock-ui'; const s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, theme: t })) }, theme)
    for (const [name, route] of PAGES) { await L.go(p, route, 2500); await p.screenshot({ path: path.join(OUT, `${name}-${theme}.jpg`), type: 'jpeg', quality: 70 }) }
  }
  await p.context().clearCookies(); await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('wms-mock-ui') || '{}'); localStorage.setItem('wms-mock-ui', JSON.stringify({ ...s, theme: 'light' })) })
  await L.go(p, '/login', 1500); await p.screenshot({ path: path.join(OUT, 'login-light.jpg'), type: 'jpeg', quality: 70 })
  console.log('shots-v15', MODE, fs.readdirSync(OUT).length, 'files', errs.length, 'page errors'); await b.close()
})()
