// Build-time GIS + model data (step 5). Decodes the delivered town files from Voltas-main (MIT) into compact JSON
// for MapLibre, and precomputes EPANET 2.2 results with epanet-js (MIT) so the browser never runs a solver.
// Usage: node scripts/build-gis.mjs <Voltas-main/data/gis-delivered>
import fs from 'node:fs'
import path from 'node:path'
import { decodeTown } from './vendor/voltas-gisdecode.mjs'
import { Project, Workspace, NodeProperty, LinkProperty, InitHydOption, CountType } from 'epanet-js'

const src = process.argv[2] || '/tmp/in/vm/Voltas-main/data/gis-delivered'
const out = 'src/wms/modules/ghm/data' // imported lazily so the single-file build carries it too; fs.mkdirSync(out, { recursive: true })
const r6 = v => Math.round(v * 1e6) / 1e6
const towns = { jhansi: 'ulb_jhs', bareilly: 'ulb_brl', lakhimpur: 'ulb_lkp', farrukhabad: 'ulb_fkb', etawah: 'ulb_etw' }

function toInp(d, factor) {
  const L = []; const push = (...x) => L.push(...x)
  push('[TITLE]', `${d.name} – built from the delivered network (${d.inpFile}); base demand × ${factor}`, '')
  push('[JUNCTIONS]'); d.nodes.filter(n => n.kind === 'junction').forEach(n => push(`${n.id}\t${n.elevation}\t${(n.demand * factor).toFixed(6)}`))
  push('', '[RESERVOIRS]'); d.reservoirs.forEach(r => push(`${r.id}\t${r.head ?? r.elevation}`))
  push('', '[TANKS]'); d.tanks.forEach(t => push(`${t.id}\t${t.elevation}\t${t.init_level}\t${t.min_level}\t${t.max_level}\t${t.diameter}\t0`))
  push('', '[PIPES]'); d.pipes.filter(p => p.from && p.to && p.from !== p.to).forEach(p => push(`${p.id}\t${p.from}\t${p.to}\t${Math.max(0.1, p.length)}\t${p.diameter}\t${p.roughness || 130}\t0\tOpen`))
  push('', '[VALVES]'); d.valves.forEach(v => push(`${v.id}\t${v.node_from}\t${v.node_to}\t${v.diameter}\t${v.kind}\t${v.setting}\t0`))
  push('', '[OPTIONS]', `Units\t${d.options.units || 'LPS'}`, `Headloss\t${d.options.headloss || 'H-W'}`, '', '[TIMES]', 'Duration\t0', '', '[END]')
  return L.join('\n')
}
async function solve(d, factor) {
  const ws = new Workspace(); await ws.loadModule(); const pr = new Project(ws)
  ws.writeFile('net.inp', toInp(d, factor)); pr.open('net.inp', 'r.rpt', 'o.bin')
  pr.solveH()
  const nN = pr.getCount(CountType.NodeCount), nL = pr.getCount(CountType.LinkCount)
  const P = {}, F = {}, V = {}
  for (let i = 1; i <= nN; i++) P[pr.getNodeId(i)] = +pr.getNodeValue(i, NodeProperty.Pressure).toFixed(2)
  for (let i = 1; i <= nL; i++) { const id = pr.getLinkId(i); F[id] = +pr.getLinkValue(i, LinkProperty.Flow).toFixed(3); V[id] = +pr.getLinkValue(i, LinkProperty.Velocity).toFixed(3) }
  pr.close(); return { pressure: P, flow: F, velocity: V }
}
const index = []
for (const [k, ulb] of Object.entries(towns)) {
  const t = (await import(path.resolve(src, k + '.js'))).default; const d = decodeTown(t)
  const fc = (type, features) => ({ type: 'FeatureCollection', features })
  const geo = {
    key: k, code: d.code, name: d.name, ulb_id: ulb, inp: d.inpFile, bbox: d.bbox.map(r6), center: d.center.map(r6), units: d.options,
    pipes: fc('pipes', d.pipes.map(p => ({ type: 'Feature', id: p.id, properties: { id: p.id, from: p.from, to: p.to, dia: p.diameter, mat: p.material, len: p.length, len_geo: p.lengthGeo, road: p.road, dma: p.dma, sub: p.sub, rough: p.roughness }, geometry: { type: 'LineString', coordinates: p.line.map(c => c.map(r6)) } }))),
    nodes: fc('nodes', d.nodes.map(n => ({ type: 'Feature', id: n.id, properties: { id: n.id, kind: n.kind, elev: n.elevation, demand: n.demand, dma: n.dma, sub: n.sub }, geometry: { type: 'Point', coordinates: [r6(n.lng), r6(n.lat)] } }))),
    consumers: fc('consumers', d.consumers.map(c => ({ type: 'Feature', id: c.id, properties: { id: c.id, dma: c.dma, sub: c.sub, pipe: c.pipe, node: c.node, dist: c.distance, guessed: c.linkGuessed, base: c.baseflow }, geometry: { type: 'Point', coordinates: [r6(c.lng), r6(c.lat)] } }))),
    valves: fc('valves', [...d.iso.map(v => ({ type: 'Feature', id: v.id, properties: { id: v.id, kind: 'Isolation', pipe: v.ref_pipe, operable: v.operable === 'T' }, geometry: { type: 'Point', coordinates: [r6(v.lng), r6(v.lat)] } })),
      ...d.valves.map(v => ({ type: 'Feature', id: v.id, properties: { id: v.id, kind: v.kind, from: v.node_from, to: v.node_to, setting: v.setting }, geometry: { type: 'Point', coordinates: [r6(v.lng), r6(v.lat)] } })),
      ...d.scv.map(v => ({ type: 'Feature', id: v.id, properties: { id: v.id, kind: 'Scour', elev: v.elevation }, geometry: { type: 'Point', coordinates: [r6(v.lng), r6(v.lat)] } }))]),
    tanks: fc('tanks', d.tanks.map(t => ({ type: 'Feature', id: t.id, properties: { id: t.id, elev: t.elevation, max_level: t.max_level, dia: t.diameter }, geometry: { type: 'Point', coordinates: [r6(t.lng), r6(t.lat)] } }))),
    dmas: fc('dmas', d.boundary.map(b => ({ type: 'Feature', properties: { label: b.label.replace('_', '-') }, geometry: { type: 'Polygon', coordinates: [b.ring.map(c => c.map(r6))] } }))),
  }
  let model = null; let modelNote = 'Solved (base demand and peak × 2.5)'
  try { model = { engine: 'EPANET 2.2 (epanet-js 0.9.0), solved at build time', label: 'Modelled – base demand, steady state. Not a measurement.', base: await solve(d, 1), peak: await solve(d, 2.5) } }
  catch (e) { modelNote = 'Did not solve: ' + e.message.replace(/^EPANET Error \d+: /, ''); console.warn(k, 'model failed:', e.message) }
  // A result with absurd pressures means parts of the network are cut off from any source: do not ship numbers that look real.
  if (model && Object.values(model.base.pressure).some(p => Math.abs(p) > 1000)) { model = null; modelNote = 'Hydraulically unbalanced: parts of the delivered network have no path to a source. No results shown.' }
  fs.writeFileSync(path.join(out, k + '.json'), JSON.stringify(geo))
  const mf = path.join(out, k + '.model.json'); if (model) fs.writeFileSync(mf, JSON.stringify(model)); else if (fs.existsSync(mf)) fs.unlinkSync(mf)
  const pr = model ? Object.values(model.base.pressure) : []
  index.push({ key: k, ulb_id: ulb, name: d.name, nodes: d.nodes.length, pipes: d.pipes.length, consumers: d.consumers.length, model: !!model, model_note: modelNote, p_min: pr.length ? Math.min(...pr) : null, p_max: pr.length ? Math.max(...pr) : null })
  console.log(k, 'pipes', d.pipes.length, 'model', !!model, pr.length ? `p ${Math.min(...pr)}–${Math.max(...pr)} m` : '')
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index, null, 1))
