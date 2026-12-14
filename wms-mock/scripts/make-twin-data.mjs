// Build-time Digital Twin data (BA prompt v1.2 §10.5). Runs 48 h extended-period simulations (EPS) of the
// delivered Jhansi network with epanet-js (EPANET 2.2 toolkit, MIT) and writes compact JSON that the mock shows
// as "Model" values. The browser never runs a solver. Prompt §10.5 names scripts/make-twin-data.py (WNTR); the
// repo already uses the EPANET toolkit in Node (scripts/build-gis.mjs), so this is the Node equivalent (DECISIONS D-14).
// Usage: node scripts/make-twin-data.mjs [Voltas-main/data/gis-delivered]
import fs from 'node:fs'
import path from 'node:path'
import { decodeTown } from './vendor/voltas-gisdecode.mjs'
import { Project, Workspace, NodeProperty, LinkProperty, CountType, NodeType, LinkType } from 'epanet-js'

const src = process.argv[2] || 'inputs/voltas-main/data/gis-delivered'
const out = 'src/wms/modules/dtw/data'
fs.mkdirSync(out, { recursive: true })
// 24 h demand multipliers (supply hours 05–09 and 17–20 peak; night minimum 01–04), Jhansi DMA pattern (demo).
const PAT = [0.45, 0.38, 0.35, 0.34, 0.42, 0.95, 1.55, 1.75, 1.6, 1.25, 1.05, 0.95, 0.9, 0.88, 0.85, 0.92, 1.1, 1.45, 1.6, 1.35, 1.05, 0.8, 0.62, 0.52]

function toInp(d, roughFactor, startHour) {
  const L = []; const push = (...x) => L.push(...x)
  push('[TITLE]', `Jhansi model – EPS 48 h (demo, built from ${d.inpFile})`, '')
  push('[JUNCTIONS]'); d.nodes.filter(n => n.kind === 'junction').forEach(n => push(`${n.id}\t${n.elevation}\t${n.demand.toFixed(6)}\tDIURNAL`))
  push('', '[RESERVOIRS]'); d.reservoirs.forEach(r => push(`${r.id}\t${r.head ?? r.elevation}`))
  // The delivered network has the OHT as its only source. The demo adds the WTP clear-water main feeding it
  // (a reservoir 14 m above the OHT top water level, 1.2 km of 500 mm DI), so the tank fills and draws down over the day.
  const oht = d.tanks[0]; if (oht && !d.reservoirs.length) push(`WTP-JHS\t${(oht.elevation + oht.max_level + 14).toFixed(2)}`)
  push('', '[TANKS]'); d.tanks.forEach(t => push(`${t.id}\t${t.elevation}\t${(t.max_level * 0.7).toFixed(2)}\t${t.min_level ?? 0.3}\t${t.max_level}\t${t.diameter}\t0`))
  push('', '[PIPES]'); d.pipes.filter(p => p.from && p.to && p.from !== p.to).forEach(p => push(`${p.id}\t${p.from}\t${p.to}\t${Math.max(0.1, p.length)}\t${p.diameter}\t${((p.roughness || 130) * roughFactor).toFixed(1)}\t0\tOpen`))
  if (d.tanks[0] && !d.reservoirs.length) push(`P-WTP\tWTP-JHS\t${d.tanks[0].id}\t1200\t500\t${(120 * roughFactor).toFixed(1)}\t0\tOpen`)
  push('', '[VALVES]'); d.valves.forEach(v => push(`${v.id}\t${v.node_from}\t${v.node_to}\t${v.diameter}\t${v.kind}\t${v.setting}\t0`))
  push('', '[PATTERNS]', 'DIURNAL\t' + PAT.join('\t'))
  push('', '[OPTIONS]', `Units\t${d.options.units || 'LPS'}`, `Headloss\t${d.options.headloss || 'H-W'}`)
  push('', '[TIMES]', 'Duration\t48:00', 'Hydraulic Timestep\t0:15', 'Pattern Timestep\t1:00', `Pattern Start\t${startHour}:00`, 'Report Timestep\t0:15', '', '[END]')
  return L.join('\n')
}
async function eps(d, roughFactor, startHour) {
  const ws = new Workspace(); await ws.loadModule(); const pr = new Project(ws)
  ws.writeFile('net.inp', toInp(d, roughFactor, startHour)); pr.open('net.inp', 'r.rpt', 'o.bin')
  const nN = pr.getCount(CountType.NodeCount), nL = pr.getCount(CountType.LinkCount)
  const nodeIds = [], linkIds = [], tanks = []
  for (let i = 1; i <= nN; i++) { nodeIds.push(pr.getNodeId(i)); if (pr.getNodeType(i) === NodeType.Tank) tanks.push(i) }
  for (let i = 1; i <= nL; i++) linkIds.push(pr.getLinkId(i))
  const P = nodeIds.map(() => []), H = nodeIds.map(() => []), F = linkIds.map(() => []), T = Object.fromEntries(tanks.map(i => [nodeIds[i - 1], []]))
  pr.openH(); pr.initH(0)
  let tStep = 0
  do {
    const t = pr.runH()
    if (t % 900 === 0 && t <= 48 * 3600) {
      for (const i of tanks) T[nodeIds[i - 1]].push(+pr.getNodeValue(i, NodeProperty.Pressure).toFixed(3)) // tank level = pressure head (m)
      if (t % 3600 === 0) {
        for (let i = 1; i <= nN; i++) { { const pv = pr.getNodeValue(i, NodeProperty.Pressure); P[i - 1].push(pv < -50 ? null : +pv.toFixed(1)) }; H[i - 1].push(+pr.getNodeValue(i, NodeProperty.Head).toFixed(1)) }
        for (let i = 1; i <= nL; i++) F[i - 1].push(+pr.getLinkValue(i, LinkProperty.Flow).toFixed(2))
      }
    }
    tStep = pr.nextH()
  } while (tStep > 0)
  pr.closeH()
  const counts = { junctions: 0, reservoirs: 0, tanks: tanks.length, pipes: 0, pumps: 0, valves: 0, patterns: 1, curves: 0 }
  for (let i = 1; i <= nN; i++) { const ty = pr.getNodeType(i); if (ty === NodeType.Junction) counts.junctions++; else if (ty === NodeType.Reservoir) counts.reservoirs++ }
  for (let i = 1; i <= nL; i++) { const ty = pr.getLinkType(i); if (ty === LinkType.Pipe || ty === LinkType.CVPipe) counts.pipes++; else if (ty === LinkType.Pump) counts.pumps++; else counts.valves++ }
  pr.close()
  return { nodeIds, linkIds, P, H, F, T, counts }
}
const t = (await import(path.resolve(src, 'jhansi.js'))).default
const d = decodeTown(t)
const v3 = await eps(d, 1, 6), v2 = await eps(d, 0.9, 6)
// Head is not stored (head = ground elevation + pressure, computed in the browser). The v2 run keeps pressure only.
const pack = (r, flows = true) => ({ pressure: Object.fromEntries(r.nodeIds.map((id, i) => [id, r.P[i]])), ...(flows ? { flow: Object.fromEntries(r.linkIds.map((id, i) => [id, r.F[i].map(v => +v.toFixed(1))])) } : {}), tank_level: r.T })
const twin = {
  engine: 'EPANET 2.2 (epanet-js 0.9.0), 48 h EPS solved at build time by scripts/make-twin-data.mjs',
  label: 'Model – simulated by an approved model run. Not a measurement.',
  pattern: PAT,
  counts: v3.counts,
  valves: d.valves.map(v => ({ id: v.id, kind: v.kind, setting: v.setting, diameter: v.diameter })),
  tanks: d.tanks.map(t => ({ id: t.id, elevation: t.elevation, max_level: t.max_level, min_level: t.min_level ?? 0.3, diameter: t.diameter })),
  runs: {
    'R-JHS-0412': { model: 'JHS v3', approved: '2026-12-02', start: '2026-12-08T06:00:00+05:30', horizon_h: 48, step_min: 15, boundary: 'SCADA snapshot 08-12-2026 06:00 IST', ...pack(v3) },
    'R-JHS-0398': { model: 'JHS v2', approved: '2026-11-14', start: '2026-12-08T06:00:00+05:30', horizon_h: 48, step_min: 15, boundary: 'SCADA snapshot 08-12-2026 06:00 IST (re-run on v2 for comparison)', ...pack(v2, false) },
  },
}
fs.writeFileSync(path.join(out, 'twin.json'), JSON.stringify(twin))
const sz = fs.statSync(path.join(out, 'twin.json')).size
console.log('twin.json', (sz / 1024).toFixed(0) + ' KB', v3.counts, 'tank', Object.keys(v3.T), 'p range', Math.min(...v3.P.flat()), Math.max(...v3.P.flat()))
