// Builds src/wms/modules/ghm/data/gis-findings.json: the GIS validation report of each delivered ULB package,
// with rules and classes from the Voltas-main importer catalogue (backend/services/gisimport/standard.js RULES):
// B Blocker (fix before import), D Defect (fix in the next delivery), Q Query (please confirm), A Advisory.
// Rules marked `real` are computed here from the delivered network (modules/ghm/data/<town>.json); the others are
// fixed samples so the report shows every class. Run: node scripts/v18/build-gis-findings.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const DATA = join(here, '../../src/wms/modules/ghm/data')
const INDEX = JSON.parse(readFileSync(join(DATA, 'index.json'), 'utf8'))
const CAP = 200 // features listed per rule (the count is always the full count)

// The catalogue entries the report uses (text as in Voltas-main standard.js).
export const RULES = {
  'P-05': ['B', 'Every layer and the .inp are in one coordinate system (WGS 84 or UTM 43N, 44N, 45N)'],
  'P-06': ['A', 'Files that are not a layer or the model are ignored and listed'],
  'F-02': ['B', 'Every needed value is filled, with no placeholder'],
  'F-06': ['B', 'ID is a whole number, unique across every layer, never reused'],
  'F-09': ['D', 'ELEV is ground level: never 0, and within 5 m of the junctions around it'],
  'F-13': ['B', 'No personal data in any layer'],
  'F-14': ['A', 'Fields UMS does not read are kept and listed'],
  'F-19': ['D', 'The feeder and the rising main are written one way, in fields of one name, in every layer'],
  'G-04': ['A', '2-D only: Z and M values are dropped'],
  'T-01': ['B', 'Every pipe end lies on a node: a junction, the tank, a tube well, a pump or a valve'],
  'T-10': ['D', 'Clean lines: no repeated vertex, no self-crossing, no pipe under 0.5 m'],
  'T-16': ['D', 'A consumer’s AL pipe is within 50 m, and the nearest pipe'],
  'T-23': ['D', 'A consumer point is on its house: at least 3 m from the nearest pipe'],
  'T-24': ['Q', 'Several consumers on one point are flats in one building'],
  'T-25': ['D', 'No consumer is served by the feeder or a rising main'],
  'T-26': ['D', 'A consumer’s DMA and SUB_DMA are those of its AL pipe'],
  'M-10': ['D', 'No EPANET warning in any hour'],
  'M-17': ['Q', 'The unit of BASEFLOW is confirmed'],
}
const CLS = { B: 'BLOCKER', D: 'DEFECT', Q: 'QUERY', A: 'ADVISORY' }

function group(rule, layer, field, items, extra = {}) {
  const [c, text] = RULES[rule]
  return { rule, cls: CLS[c], text, layer, field, count: items.length, items: items.slice(0, CAP), ...extra }
}

function townReport(t) {
  const d = JSON.parse(readFileSync(join(DATA, `${t.key}.json`), 'utf8'))
  const P = d.pipes.features.map(f => f.properties), N = d.nodes.features.map(f => f.properties), C = d.consumers.features
  const pipeById = new Map(P.map(p => [p.id, p]))
  const out = []
  // F-19 (real): pipes with DMA_NO blank, read as the feeder or a rising main.
  const trunk = P.filter(p => !p.dma)
  if (trunk.length) out.push(group('F-19', 'PIPE', 'DMA_NO', trunk.map(p => ({ id: p.id, detail: `DMA_NO blank · ${p.dia} mm ${p.mat || ''} · read as feeder or rising main` })), { real: true }))
  // T-25 (real): consumers whose AL pipe is such a pipe.
  const onTrunk = C.filter(f => f.properties.pipe && pipeById.get(f.properties.pipe) && !pipeById.get(f.properties.pipe).dma)
  if (onTrunk.length) out.push(group('T-25', 'CONSUMER', 'AL', onTrunk.map(f => ({ id: f.properties.id, detail: `served by ${f.properties.pipe} (feeder or rising main)` })), { real: true }))
  // T-26 (real): consumer DMA differs from its AL pipe's DMA.
  const dmaOff = C.filter(f => { const p = pipeById.get(f.properties.pipe); return p && p.dma && f.properties.dma && p.dma !== f.properties.dma })
  if (dmaOff.length) out.push(group('T-26', 'CONSUMER', 'DMA_NO', dmaOff.map(f => ({ id: f.properties.id, detail: `consumer ${f.properties.dma}, pipe ${f.properties.pipe} ${pipeById.get(f.properties.pipe).dma}` })), { real: true }))
  // T-16 (real): AL pipe more than 50 m away.
  const far = C.filter(f => f.properties.dist > 50)
  if (far.length) out.push(group('T-16', 'CONSUMER', 'AL', far.map(f => ({ id: f.properties.id, detail: `${f.properties.dist.toFixed(1)} m from ${f.properties.pipe}` })), { real: true }))
  // T-23 (real): consumer point closer than 3 m to its pipe.
  const near = C.filter(f => f.properties.dist != null && f.properties.dist < 3)
  if (near.length) out.push(group('T-23', 'CONSUMER', 'geometry', near.map(f => ({ id: f.properties.id, detail: `${f.properties.dist.toFixed(1)} m from ${f.properties.pipe}` })), { real: true }))
  // T-24 (real): several consumers on one point.
  const at = new Map(); for (const f of C) { const k = f.geometry.coordinates.map(x => x.toFixed(6)).join(','); at.set(k, [...(at.get(k) || []), f.properties.id]) }
  const stacked = [...at.values()].filter(v => v.length > 1)
  if (stacked.length) out.push(group('T-24', 'CONSUMER', 'geometry', stacked.flatMap(v => v.slice(1).map(id => ({ id, detail: `same point as ${v[0]} (${v.length} on the point)` }))), { real: true }))
  // F-09 (real): junction ELEV more than 5 m from the mean of its neighbours.
  const elev = new Map(N.map(n => [n.id, n.elev])); const nb = new Map()
  for (const p of P) { for (const [a, b] of [[p.from, p.to], [p.to, p.from]]) nb.set(a, [...(nb.get(a) || []), b]) }
  const odd = N.filter(n => n.kind === 'junction' && n.elev != null && (nb.get(n.id) || []).some(x => elev.get(x) != null) && Math.abs(n.elev - avg((nb.get(n.id) || []).map(x => elev.get(x)).filter(v => v != null))) > 5)
  if (odd.length) out.push(group('F-09', 'JUNCTION', 'ELEV', odd.map(n => ({ id: n.id, detail: `ELEV ${n.elev.toFixed(2)} m · neighbours ${avg((nb.get(n.id) || []).map(x => elev.get(x)).filter(v => v != null)).toFixed(2)} m` })), { real: true }))
  // M-10 (from the model solve note).
  if (/warning/i.test(t.model_note || '')) out.push(group('M-10', 'MODEL', '.inp', [{ id: t.inp, detail: t.model_note }]))
  // Samples so every class shows (not computed).
  out.push(group('M-17', 'CONSUMER', 'BASEFLOW', [{ id: 'CONSUMER layer', detail: 'BASEFLOW read as L/s; confirm the unit with the design cell' }]))
  out.push(group('P-06', 'PACKAGE', 'files', [{ id: `${t.name}_style.qml`, detail: 'QGIS style file, ignored' }, { id: 'PIPE.sbn', detail: 'spatial index, ignored' }]))
  out.push(group('F-14', 'PIPE', 'fields', [{ id: 'REMARKS', detail: 'kept, not read by the WMS' }, { id: 'CONTRACTOR', detail: 'kept, not read by the WMS' }]))
  out.push(group('G-04', 'JUNCTION', 'geometry', [{ id: 'JUNCTION layer', detail: 'PointZ: Z dropped, levels read from ELEV' }], { fixed: true, need: 'The tables are 2-D; levels are read from ELEV.' }))
  out.push(group('F-02', 'PIPE', 'ROAD', [{ id: P[3]?.id || 'P-1', detail: 'ROAD “NA” read as blank' }, { id: P[9]?.id || 'P-2', detail: 'ROAD “-” read as blank' }], { fixed: true, ask: { apply: 'Read it as blank', keep: 'Keep the placeholder text' } }))
  out.push(group('T-10', 'PIPE', 'geometry', [{ id: P[12]?.id || 'P-3', detail: '1 repeated vertex' }], { fixed: true, ask: { apply: 'Remove them', keep: 'Keep every vertex, as delivered' } }))
  const files = [['PIPE.shp', 'Pipes', P.length], ['JUNCTION.shp', 'Junctions', N.filter(n => n.kind === 'junction').length], ['VALVE.shp', 'Valves', d.valves.features.length], ['TANK.shp', 'Tanks', d.tanks.features.length],
    ['DMA.shp', 'DMA boundaries', d.dmas.features.length], ['SUB_DMA.shp', 'Sub-DMA boundaries', d.sub_dmas.features.length], ['CONSUMER.shp', 'Consumers', C.length], [t.inp, 'EPANET model', 1]]
    .map(([name, layer, features]) => ({ name, layer, format: name.endsWith('.inp') ? 'EPANET .inp' : 'Shapefile', features, crs: 'EPSG:32644 (UTM 44N)' }))
  return { key: t.key, ulb_id: t.ulb_id, name: t.name, groups: out, files, fields: FIELDS }
}
const avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1)

// Field check per layer (Voltas SchemaTable): field, must be, delivered, need (M mandatory / O optional).
const FIELDS = {
  PIPE: [['ID', 'whole number', 'Integer', 'M'], ['LABEL', 'text', 'String', 'M'], ['START', 'text', 'String', 'M'], ['STOP', 'text', 'String', 'M'], ['D', 'number (mm)', 'Real', 'M'], ['MATERIAL', 'text', 'String', 'M'], ['LENGTH', 'number (m)', 'Real', 'M'], ['C', 'number', 'Real', 'O'], ['DMA_NO', 'text', 'String', 'M'], ['SUB_DMA_NO', 'text', 'String', 'O'], ['ROAD', 'text', 'String', 'O']],
  JUNCTION: [['ID', 'whole number', 'Integer', 'M'], ['LABEL', 'text', 'String', 'M'], ['ELEV', 'number (m)', 'Real', 'M'], ['DMA_NO', 'text', 'String', 'M']],
  VALVE: [['ID', 'whole number', 'Integer', 'M'], ['LABEL', 'text', 'String', 'M'], ['REF_PIPE', 'text', 'String', 'M'], ['VALD', 'number (mm)', 'Real', 'O']],
  CONSUMER: [['ID', 'whole number', 'Integer', 'M'], ['LABEL', 'text', 'String', 'M'], ['AL', 'text', 'String', 'M'], ['BASEFLOW', 'number', 'Real', 'M'], ['DMA_NO', 'text', 'String', 'M'], ['SUB_DMA_NO', 'text', 'String', 'O']],
}

// A second Farrukhabad delivery with faults put in for the demo: it is refused (Blockers).
function refusedSample(base) {
  const g = [
    group('F-06', 'PIPE', 'ID', [{ id: 'P-211', detail: 'ID 211 also on VALVE V-211' }, { id: 'P-212', detail: 'ID 212 used twice in PIPE' }]),
    group('T-01', 'PIPE', 'START/STOP', [{ id: 'P-388', detail: 'STOP end 1.8 m from the nearest node' }, { id: 'P-401', detail: 'START end not on a node' }, { id: 'P-402', detail: 'STOP end not on a node' }]),
    group('F-13', 'CONSUMER', 'OWNER_NAME', [{ id: 'CONSUMER layer', detail: 'field OWNER_NAME holds names (values not shown or stored)' }]),
    group('P-05', 'VALVE', '.prj', [{ id: 'VALVE.prj', detail: 'EPSG:32643 (UTM 43N); the other layers are UTM 44N' }]),
  ]
  return { ...base, key: 'farrukhabad.v2', demo_faults: true, groups: [...g, ...base.groups], files: base.files.map(f => f.name === 'VALVE.shp' ? { ...f, crs: 'EPSG:32643 (UTM 43N)' } : f) }
}

const reports = {}
for (const t of INDEX) reports[t.key] = townReport(t)
reports['farrukhabad.v2'] = refusedSample(reports.farrukhabad)
for (const r of Object.values(reports)) r.counts = Object.fromEntries(['BLOCKER', 'DEFECT', 'QUERY', 'ADVISORY', 'FIXED'].map(k => [k, r.groups.filter(g => k === 'FIXED' ? g.fixed : g.cls === k && !g.fixed).reduce((s, g) => s + g.count, 0)]))
writeFileSync(join(DATA, 'gis-findings.json'), JSON.stringify({ source: 'Voltas-main importer rule catalogue; real = computed from the delivered network', reports }))
for (const r of Object.values(reports)) console.log(r.key, JSON.stringify(r.counts))
