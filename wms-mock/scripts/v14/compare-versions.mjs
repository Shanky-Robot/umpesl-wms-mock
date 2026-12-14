// v1.4 §6.4 · Version compare data for the delivered pairs (with / without the 10 % length allowance): added, removed and
// changed elements per section and attribute, file facts (size, SHA-1, lines), and base-result differences (24 h EPS,
// EPANET 2.2). Also records the Etawah identity check. Writes src/wms/modules/hyd/data/version-diff.json.
//   node scripts/v14/compare-versions.mjs
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
import { ROOT, SRC, FILES } from './sources.mjs'
const D = path.join(ROOT, 'src/wms/modules/hyd/data'); const J = f => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'))
const PAIRS = [['lakhimpur.without10', 'lakhimpur'], ['farrukhabad.without10', 'farrukhabad'], ['etawah.without10', 'etawah']]
const SECTIONS = { junctions: ['elev', 'demand', 'pattern'], reservoirs: ['head', 'pattern'], tanks: ['elev', 'init', 'min', 'max', 'diam', 'curve'], pipes: ['n1', 'n2', 'len', 'diam', 'rough', 'minor', 'status'], pumps: ['n1', 'n2', 'head', 'power', 'speed', 'pattern'], valves: ['n1', 'n2', 'type', 'diam', 'setting', 'fixed_status'] }
const same = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a)) : String(a ?? '') === String(b ?? '')
const fileFacts = name => { const p = path.join(SRC, FILES[name]); const b = fs.readFileSync(p); return { file: name, bytes: b.length, sha1: crypto.createHash('sha1').update(b).digest('hex').slice(0, 12), lines: b.toString('latin1').split(/\r?\n/).length } }
function diffModels(a, b) {
  const out = {}
  for (const [sec, attrs] of Object.entries(SECTIONS)) {
    const A = new Map(a[sec].map(x => [x.id, x])), B = new Map(b[sec].map(x => [x.id, x]))
    const added = [...B.keys()].filter(id => !A.has(id)), removed = [...A.keys()].filter(id => !B.has(id)); const changed = []; const byAttr = {}
    for (const [id, x] of A) { const y = B.get(id); if (!y) continue; const ch = attrs.filter(k => !same(x[k], y[k])).map(k => ({ attr: k, a: x[k], b: y[k] })); if (ch.length) { changed.push({ id, changes: ch }); for (const c of ch) byAttr[c.attr] = (byAttr[c.attr] || 0) + 1 } }
    out[sec] = { a: A.size, b: B.size, added, removed, changed_count: changed.length, by_attr: byAttr, changed: changed.slice(0, 400) }
  }
  const pat = Object.keys({ ...a.patterns, ...b.patterns }).filter(k => JSON.stringify(a.patterns[k]) !== JSON.stringify(b.patterns[k]))
  const cur = Object.keys({ ...a.curves, ...b.curves }).filter(k => JSON.stringify(a.curves[k]?.pts) !== JSON.stringify(b.curves[k]?.pts))
  const opt = Object.keys({ ...a.options, ...a.times, ...b.options, ...b.times }).filter(k => (a.options[k] ?? a.times[k]) !== (b.options[k] ?? b.times[k]))
  const geo = Object.keys(b.ll).filter(id => a.ll[id] && (Math.abs(a.ll[id][0] - b.ll[id][0]) > 1e-7 || Math.abs(a.ll[id][1] - b.ll[id][1]) > 1e-7)).length
  const lenA = a.pipes.reduce((s, p) => s + p.len, 0), lenB = b.pipes.reduce((s, p) => s + p.len, 0)
  return { sections: out, patterns_changed: pat, curves_changed: cur, options_changed: opt, moved_nodes: geo, total_length_m: { a: +lenA.toFixed(1), b: +lenB.toFixed(1), pct: +((lenB / lenA - 1) * 100).toFixed(2) } }
}
function diffResults(ra, rb) {
  const ia = new Map(ra.node_ids.map((id, i) => [id, i])), la = new Map(ra.link_ids.map((id, i) => [id, i])); const n = Math.min(ra.times.length, rb.times.length)
  let dpMax = 0, dpAt = '', dqMax = 0, dqAt = ''; const perNode = []
  rb.node_ids.forEach((id, i) => { const j = ia.get(id); if (j == null || rb.node_kind[i] !== 0) return; let m = 0, s = 0; for (let k = 0; k < n; k++) { const d = rb.pressure[k][i] - ra.pressure[k][j]; s += d; if (Math.abs(d) > Math.abs(m)) m = d } perNode.push({ id, max: +m.toFixed(3), mean: +(s / n).toFixed(3) }); if (Math.abs(m) > Math.abs(dpMax)) { dpMax = m; dpAt = id } })
  rb.link_ids.forEach((id, i) => { const j = la.get(id); if (j == null) return; for (let k = 0; k < n; k++) { const d = rb.flow[k][i] - ra.flow[k][j]; if (Math.abs(d) > Math.abs(dqMax)) { dqMax = d; dqAt = id } } })
  const means = perNode.map(x => x.mean)
  return { steps: n, pressure_max_diff_m: +dpMax.toFixed(3), pressure_max_at: dpAt, pressure_mean_diff_m: +(means.reduce((s, x) => s + x, 0) / (means.length || 1)).toFixed(3), flow_max_diff: +dqMax.toFixed(3), flow_max_at: dqAt, top_nodes: perNode.sort((x, y) => Math.abs(y.max) - Math.abs(x.max)).slice(0, 25) }
}
const pairs = PAIRS.map(([ka, kb]) => { const a = J(`${ka}.inp.json`), b = J(`${kb}.inp.json`); const fa = fileFacts(a.inp), fb = fileFacts(b.inp)
  return { a: ka, b: kb, file_a: fa, file_b: fb, identical_files: fa.sha1 === fb.sha1, ...diffModels(a, b), results: diffResults(J(`${ka}.base.json`), J(`${kb}.base.json`)) } })
// Etawah identity check (BA prompt v1.4 §6.4 says the two Etawah files are identical)
const etw = ['Etawah/Output with 10 %/Etawah_ULB_with10%.inp', 'Etawah/Output Without 10%/Etawah_ULB_without10%.inp', 'Etawah/Etawah Model/Etawah_ULB_10.inp'].map(rel => { const p = path.join(SRC, rel); if (!fs.existsSync(p)) return { file: rel, missing: true }; const b = fs.readFileSync(p); return { file: rel, bytes: b.length, sha1: crypto.createHash('sha1').update(b).digest('hex').slice(0, 12) } })
fs.writeFileSync(path.join(D, 'version-diff.json'), JSON.stringify({ generated: new Date().toISOString().slice(0, 10), engine: 'EPANET 2.2 base results', pairs, etawah_check: etw }))
for (const p of pairs) console.log(p.b, 'identical', p.identical_files, 'pipes changed', p.sections.pipes.changed_count, JSON.stringify(p.sections.pipes.by_attr), 'len', JSON.stringify(p.total_length_m), 'dp', p.results.pressure_max_diff_m)
console.log(JSON.stringify(etw))
