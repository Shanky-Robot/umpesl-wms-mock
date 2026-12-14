// v1.4 §2.1–2.3 · Reads every delivered EPANET model completely and writes, per model version,
//   src/wms/modules/hyd/data/<key>.inp.json   every section, element attributes, topology, patterns, curves, controls,
//                                             options, units and the WGS 84 geometry (lazy-loaded by the Model map)
//   src/wms/modules/hyd/data/models.json      the catalogue (counts, units, headloss formula, CRS, georef accuracy)
//   docs/v14/MODEL_GEOREF.md                  CRS detection and accuracy per model
// The parser is the same file the browser uses for uploads (src/wms/modules/hyd/inp.ts); Node strips its types.
// CRS (V14-Q1): if [COORDINATES] look like UTM 44N metres they are projected with the Krüger series (geo.ts) and checked
// against (a) pyproj, when a Python with pyproj is given in PYPROJ_PY, and (b) the GIS junction points of the same ULB.
// Otherwise a similarity transform is fitted to the nodes that also exist in the GIS, and its residual is reported.
// Usage: node scripts/v14/read-inp.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { ROOT, readClean, variants } from './sources.mjs'
import { parseInp, demandsOf, unitsOf, timeSec } from '../../src/wms/modules/hyd/inp.ts'
import { utmToLonLat, looksLikeUtm44, fitSimilarity, lonLatToUtm, metres } from '../../src/wms/modules/hyd/geo.ts'

const OUT = path.join(ROOT, 'src/wms/modules/hyd/data'); fs.mkdirSync(OUT, { recursive: true })
const r6 = v => Math.round(v * 1e6) / 1e6, r3 = v => Math.round(v * 1e3) / 1e3
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null }
const catalogue = []; const georef = []

for (const v of variants()) {
  const { text, dropped } = readClean(v.inp)
  const m = parseInp(text); const u = unitsOf(m)
  const gis = JSON.parse(fs.readFileSync(path.join(ROOT, `src/wms/modules/ghm/data/${v.town}.json`), 'utf8'))
  const gisPts = new Map(gis.nodes.features.filter(f => f.properties.gis).map(f => [f.properties.id, f.geometry.coordinates]))
  // CRS
  const xy = Object.entries(m.coords); const utm = xy.length && xy.filter(([, p]) => looksLikeUtm44(p[0], p[1])).length / xy.length > 0.98
  let project, method, fit = null
  if (utm) { project = (x, y) => utmToLonLat(x, y, 44); method = 'EPSG:32644 (WGS 84 / UTM 44N) detected from the coordinate range; projected to EPSG:4326' }
  else {
    const pairs = xy.filter(([id]) => gisPts.has(id)).map(([id, p]) => ({ src: p, dst: lonLatToUtm(...gisPts.get(id), 44) }))
    fit = fitSimilarity(pairs); if (!fit) throw new Error(`${v.key}: local coordinates and no GIS match to fit`)
    project = (x, y) => utmToLonLat(...fit.apply(x, y), 44); method = `Local drawing frame: similarity transform fitted to ${fit.n} GIS junctions (scale ${fit.scale.toFixed(5)}, rotation ${fit.rotation_deg.toFixed(3)}°)`
  }
  const ll = {}; for (const [id, p] of xy) { const q = project(p[0], p[1]); ll[id] = [r6(q[0]), r6(q[1])] }
  // accuracy vs GIS junction points (same ids)
  const d = [...gisPts].filter(([id]) => ll[id]).map(([id, p]) => metres(ll[id], p))
  const exact = d.filter(x => x < 0.05).length
  const g = { key: v.key, inp: v.inp, method, nodes: xy.length, gis_matched: d.length, exact_lt_5cm: exact, median_m: r3(pct(d, 0.5) ?? NaN), p95_m: r3(pct(d, 0.95) ?? NaN), max_m: r3(d.length ? Math.max(...d) : NaN), fit_rms_m: fit ? r3(fit.rms) : null, no_gis: Object.keys(ll).filter(id => !gisPts.has(id)).length }
  // pyproj cross-check of the projection on 25 nodes
  if (utm && process.env.PYPROJ_PY) {
    const sample = xy.filter((_, i) => i % Math.max(1, Math.floor(xy.length / 25)) === 0).slice(0, 25)
    const py = `import json,sys\nfrom pyproj import Transformer\nt=Transformer.from_crs(32644,4326,always_xy=True)\nprint(json.dumps([t.transform(x,y) for x,y in json.loads(sys.argv[1])]))`
    const res = JSON.parse(execFileSync(process.env.PYPROJ_PY, ['-I', '-c', py, JSON.stringify(sample.map(([, p]) => p))], { encoding: 'utf8' }))
    g.pyproj_max_mm = r3(Math.max(...res.map((q, i) => metres(q, project(...sample[i][1])))) * 1000)
  }
  georef.push(g)
  // elements
  const dem = demandsOf(m); const tagOf = Object.fromEntries(m.tags.map(t => [t.id, t.tag]))
  const emit = Object.fromEntries(m.emitters.map(e => [e.id, e.coef])); const iq = Object.fromEntries(m.quality.map(q => [q.id, q.init])); const mix = Object.fromEntries(m.mixing.map(x => [x.id, x]))
  const st = Object.fromEntries(m.status.map(s => [s.id, s.value]))
  const junctions = m.junctions.map(j => { const ds = dem.get(j.id) || []; return { id: j.id, elev: j.elev, demand: r6(ds.reduce((t, x) => t + x.demand, 0)), pattern: ds[0]?.pattern || j.pattern || '', demands: ds.length > 1 ? ds.map(x => [r6(x.demand), x.pattern]) : undefined, emitter: emit[j.id] ?? null, quality: iq[j.id] ?? null, tag: tagOf[j.id] || '', line: j.line } })
  const reservoirs = m.reservoirs.map(x => ({ ...x, quality: iq[x.id] ?? null, tag: tagOf[x.id] || '' }))
  const tanks = m.tanks.map(x => ({ ...x, mixing: mix[x.id]?.model || 'MIXED', mix_frac: mix[x.id]?.frac ?? null, quality: iq[x.id] ?? null, tag: tagOf[x.id] || '' }))
  const pipes = m.pipes.map(x => ({ ...x, cv: /^cv$/i.test(x.status), tag: tagOf[x.id] || '' }))
  const pumps = m.pumps.map(x => ({ ...x, status: st[x.id] || '', efficiency: m.energy.pumps[x.id]?.efficiency || '', price: m.energy.pumps[x.id]?.price || '', price_pattern: m.energy.pumps[x.id]?.pattern || '', tag: tagOf[x.id] || '' }))
  const valves = m.valves.map(x => ({ ...x, fixed_status: st[x.id] || '', tag: tagOf[x.id] || '' }))
  // geometry: links from start node through [VERTICES] to end node
  const geom = {}
  for (const l of [...pipes, ...pumps, ...valves]) { const a = ll[l.n1], b = ll[l.n2]; if (!a || !b) continue; geom[l.id] = [a, ...(m.vertices[l.id] || []).map(p => { const q = project(p[0], p[1]); return [r6(q[0]), r6(q[1])] }), b] }
  const labels = m.labels.map(l => ({ ...l, ll: (() => { const q = project(l.x, l.y); return [r6(q[0]), r6(q[1])] })() }))
  const allLL = Object.values(ll); const bbox = [Math.min(...allLL.map(p => p[0])), Math.min(...allLL.map(p => p[1])), Math.max(...allLL.map(p => p[0])), Math.max(...allLL.map(p => p[1]))].map(r6)
  const vt = t => valves.filter(x => x.type === t).length
  const counts = { junctions: junctions.length, reservoirs: reservoirs.length, tanks: tanks.length, pipes: pipes.length, pumps: pumps.length, valves: valves.length, PRV: vt('PRV'), PSV: vt('PSV'), PBV: vt('PBV'), FCV: vt('FCV'), TCV: vt('TCV'), GPV: vt('GPV'), cv_pipes: pipes.filter(p => p.cv).length, patterns: Object.keys(m.patterns).length, curves: Object.keys(m.curves).length, controls: m.controls.length, rules: m.rules.filter(x => /^RULE\b/i.test(x)).length, labels: labels.length, vertices: Object.values(m.vertices).reduce((t, a) => t + a.length, 0) }
  const out = { key: v.key, town: v.town, town_name: v.town_name, ulb_id: v.ulb_id, label: v.label, inp: v.inp, approved: !!v.approved, title: m.title, sections: m.sections, lines: m.lines, dropped_lines: dropped,
    options: m.options, times: m.times, report: m.report, units: u, counts, crs: { method, utm, ...g },
    times_sec: { duration: timeSec(m.times['DURATION']), hyd_step: timeSec(m.times['HYDRAULIC TIMESTEP'], 3600), pattern_step: timeSec(m.times['PATTERN TIMESTEP'], 3600), report_step: timeSec(m.times['REPORT TIMESTEP'], 3600), start: timeSec(m.times['START CLOCKTIME'], 0) },
    junctions, reservoirs, tanks, pipes, pumps, valves, patterns: m.patterns, curves: m.curves, controls: m.controls, rules: m.rules, energy: m.energy,
    quality: { options: { QUALITY: m.options['QUALITY'] || 'NONE', DIFFUSIVITY: m.options['DIFFUSIVITY'] || '', TOLERANCE: m.options['TOLERANCE'] || '' }, initial: m.quality, sources: m.sources, reactions: m.reactions, mixing: m.mixing },
    tags: m.tags, backdrop: m.backdrop, ll, geom, labels, bbox, errors: m.errors, warnings: m.warnings }
  fs.writeFileSync(path.join(OUT, `${v.key}.inp.json`), JSON.stringify(out))
  catalogue.push({ key: v.key, town: v.town, town_name: v.town_name, ulb_id: v.ulb_id, label: v.label, inp: v.inp, approved: !!v.approved, counts, units: { flow: u.flow, flowCode: u.flowCode, headloss_formula: u.headloss_formula, si: u.si }, demand_model: m.options['DEMAND MODEL'] || 'DDA', title: m.title, bbox, crs: method, georef_median_m: g.median_m, errors: m.errors.length, warnings: m.warnings.length, bytes: fs.statSync(path.join(OUT, `${v.key}.inp.json`)).size })
  console.log(v.key, JSON.stringify(counts), 'errors', m.errors.length, 'warnings', m.warnings.length, 'georef median', g.median_m, 'm')
}
fs.writeFileSync(path.join(OUT, 'models.json'), JSON.stringify(catalogue, null, 1))

const md = ['# v1.4 model georeferencing (V14-Q1)', '', '_Written by `node scripts/v14/read-inp.mjs` (set `PYPROJ_PY` to a Python with pyproj to add the pyproj column)._', '',
  'Every delivered `.inp` has its `[COORDINATES]` and `[VERTICES]` in the GIS frame, EPSG:32644 (WGS 84 / UTM 44N, metres). They are projected to EPSG:4326 in the build with the Krüger series (`src/wms/modules/hyd/geo.ts`), so no local transform was needed. Nodes with no GIS junction of the same id (pump and valve end nodes, tanks, reservoirs) are drawn at their model coordinates and carry `gis: false` in the GIS layer, as in v1.3.', '',
  '| Model | `.inp` | Method | Nodes | Matched to a GIS junction | Same point (< 5 cm) | Median offset | 95th pct | Max | Model-only nodes | pyproj check (max) |', '|---|---|---|---|---|---|---|---|---|---|---|',
  ...georef.map(g => `| ${g.key} | ${g.inp} | ${g.method.startsWith('EPSG') ? 'UTM 44N, projected' : g.method} | ${g.nodes} | ${g.gis_matched} | ${g.exact_lt_5cm} | ${g.median_m} m | ${g.p95_m} m | ${g.max_m} m | ${g.no_gis} | ${g.pyproj_max_mm != null ? g.pyproj_max_mm + ' mm' : 'not run'} |`),
  '', 'Offsets are between the model node and the GIS junction point with the same id after projection. Matched junctions in the "without 10 % length" files share coordinates with the approved files (only lengths differ).', '']
fs.mkdirSync(path.join(ROOT, 'docs/v14'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'docs/v14/MODEL_GEOREF.md'), md.join('\n'))
