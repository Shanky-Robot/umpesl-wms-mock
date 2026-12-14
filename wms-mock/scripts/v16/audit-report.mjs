// BA prompt v1.6 §2: writes docs/v16/audit-v1.6.md tables from coverage.json, the screen registry and tests/out/audit-v16.json.
// Run: node scripts/v16/audit-report.mjs  (after scripts/gap-audit.ts, smoke-v12.cjs and tests/scripts/audit-v16.cjs)
import fs from 'node:fs'; import path from 'node:path'
const ROOT = path.resolve(import.meta.dirname, '../..'); const j = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'))
const cov = j('src/wms/dev/coverage.json'), au = j('tests/out/audit-v16.json'), sm = fs.existsSync(path.join(ROOT, 'tests/out/smoke.json')) ? j('tests/out/smoke.json') : null
const scr = j('mock/screens.json').screens.concat(j('mock/screens-added.json').screens || j('mock/screens-added.json'))
const react = fs.readFileSync(path.join(ROOT, 'src/wms/modules/registry.ts'), 'utf8')
const isReact = id => react.includes(`'${id}'`)
const A = new Map(au.screens.map(s => [s.id, s]))
const esc = s => String(s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ')
const removed = s => ['operator', 'consumer', 'portal'].includes(s.channel)
let out = '## Appendix 1 – Screen inventory\n\nState: **Interactive** = React page on the mock API; **Static** = v1.2 content or M2 engine page with the generic interaction layer; **Removed (D-60)** = operator app, consumer app, portal. Checks columns come from `tests/scripts/audit-v16.cjs` (SA, 1440 px).\n\n| ID | Title | Module | Roles | Requirements | State | Primary buttons | Tables without toolbar | Month-name dates |\n|---|---|---|---|---|---|---|---|---|\n'
for (const s of scr) { const a = A.get(s.id) || {}; out += `| ${s.id} | ${esc(s.title)} | ${s.module} | ${esc(s.roles)} | ${esc(s.reqs)} | ${removed(s) ? 'Removed (D-60)' : isReact(s.id) ? 'Interactive' : 'Static'} | ${a.primary ?? '–'} | ${a.noToolbar ?? '–'} | ${a.monthDates ?? '–'} |\n` }
out += '\n## Appendix 2 – Requirement coverage (PRD v2.4.1 and SRS v1.3)\n\nFrom `scripts/gap-audit.ts` (same data as `/__coverage`).\n\n| ID | Source | Module | Phase | Status | Screens | Title |\n|---|---|---|---|---|---|---|\n'
for (const r of cov.rows) out += `| ${r.id} | ${r.source} | ${r.module} | ${r.phase} | ${r.status} | ${r.screens.join(' ')} | ${esc(r.title)} |\n`
fs.writeFileSync(path.join(ROOT, 'docs/v16/audit-v1.6-appendix.md'), '# Audit v1.6 – appendices (generated)\n\n' + out)
const tot = {}; for (const r of cov.rows) { const k = r.source + ' · ' + r.status; tot[k] = (tot[k] || 0) + 1 }
console.log(JSON.stringify({ screens: scr.length, live: scr.filter(s => !removed(s)).length, react: scr.filter(s => !removed(s) && isReact(s.id)).length, tot, smoke: sm && sm.summary }, null, 1))
