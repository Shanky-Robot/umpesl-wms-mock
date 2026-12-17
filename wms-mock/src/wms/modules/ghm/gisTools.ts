// GIS map tools, ported in behaviour from the Voltas-main proof of concept (MIT; frontend/src/lib/theming.js, mapfilter.js,
// gisqa.js, trace.js, connlayer.js). Rewritten for the delivered UMPESL GIS (folder 9) as pure functions: no map, no React.
// PRD M4-05 legend colours · M4-08 map filters · M4-14 source-to-end tracing · M4-17 network connection verification ·
// M4-19 consumer-to-pipe link · M4-33 diameter styling and pressure filter (all Phase 1).

type F = { type: 'Feature'; geometry: any; properties: Record<string, any> }
type FC = { type: 'FeatureCollection'; features: F[] }
export type Model = { pressure: Record<string, number>; flow: Record<string, number>; velocity: Record<string, number> } | null

/** "DI K7", "DI-K7", "DI K-7" are one class; HDPE PN6 stays HDPE PN6. */
export function normMat(m: any): string {
  if (!m) return 'Not surveyed'
  const s = String(m).toUpperCase().replace(/[\s-]+/g, ' ').trim()
  const k = /^DI\s*K\s*(\d+)$/.exec(s); if (k) return `DI K${k[1]}`
  return s.replace(/^HDPE\s*PN\s*(\d+)$/, 'HDPE PN$1')
}

// ---------- thematic styling (M4-05, M4-33) ----------
export type ThemeKey = 'dia' | 'mat' | 'len' | 'rough' | 'road' | 'dma' | 'flow' | 'velocity' | 'elev' | 'demand' | 'pressure'
export type Theme = { key: ThemeKey; label: string; on: 'pipes' | 'nodes'; kind: 'num' | 'cat'; unit?: string; model?: boolean }
export const THEMES: Theme[] = [
  { key: 'dia', label: 'Diameter', on: 'pipes', kind: 'num', unit: 'mm' },
  { key: 'mat', label: 'Material', on: 'pipes', kind: 'cat' },
  { key: 'len', label: 'Length', on: 'pipes', kind: 'num', unit: 'm' },
  { key: 'rough', label: 'Roughness (C)', on: 'pipes', kind: 'num' },
  { key: 'road', label: 'Road type', on: 'pipes', kind: 'cat' },
  { key: 'dma', label: 'DMA', on: 'pipes', kind: 'cat' },
  { key: 'flow', label: 'Modelled flow', on: 'pipes', kind: 'num', unit: 'L/s', model: true },
  { key: 'velocity', label: 'Modelled velocity', on: 'pipes', kind: 'num', unit: 'm/s', model: true },
  { key: 'elev', label: 'Elevation', on: 'nodes', kind: 'num', unit: 'm' },
  { key: 'demand', label: 'Base demand', on: 'nodes', kind: 'num', unit: 'L/s' },
  { key: 'pressure', label: 'Modelled pressure', on: 'nodes', kind: 'num', unit: 'm', model: true },
]
// Sequential (blue) and categorical palettes; colour-blind safe, readable on the light and dark background.
const SEQ = ['#bfdbfe', '#60a5fa', '#2563eb', '#1d4ed8', '#1e3a8a']
const DIA_PAL = ['#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a', '#172554']
const PRES = ['#dc2626', '#f97316', '#eab308', '#22c55e', '#0e7490']
const CAT = ['#2563eb', '#ea580c', '#16a34a', '#9333ea', '#db2777', '#0891b2', '#ca8a04', '#4b5563', '#65a30d', '#7c3aed']

export function valueOf(theme: Theme, p: Record<string, any>, model: Model): any {
  switch (theme.key) {
    case 'mat': return normMat(p.mat)
    case 'road': return p.road || 'Not recorded'
    case 'dma': return p.dma || 'Outside DMAs'
    case 'flow': return model?.flow[p.id] === undefined ? null : Math.abs(model.flow[p.id])
    case 'velocity': return model?.velocity[p.id] ?? null
    case 'pressure': return model?.pressure[p.id] ?? null
    default: return typeof p[theme.key] === 'number' ? p[theme.key] : null
  }
}
export type Band = { label: string; color: string; min?: number; max?: number; value?: string; count: number }
const fmt = (v: number) => v >= 100 ? Math.round(v).toLocaleString('en-IN') : v >= 10 ? v.toFixed(1) : v.toFixed(2)

/** Equal-count bands (Voltas default) or equal-interval; pressure uses the fixed service bands (12 / 21 / 30 m). */
export function bandsFor(theme: Theme, feats: F[], model: Model, method: 'count' | 'interval' = 'count'): Band[] {
  const vals = feats.map(f => valueOf(theme, f.properties, model)).filter(v => v !== null && v !== undefined)
  if (theme.kind === 'cat') {
    const n = new Map<string, number>(); for (const v of vals) n.set(String(v), (n.get(String(v)) || 0) + 1)
    const top = [...n.entries()].sort((a, b) => b[1] - a[1]); const shown = top.slice(0, CAT.length - 1)
    const rest = top.slice(CAT.length - 1).reduce((a, x) => a + x[1], 0)
    const out: Band[] = shown.map(([v, c], i) => ({ label: v, value: v, color: CAT[i], count: c }))
    if (rest) out.push({ label: 'Other', value: '__other', color: CAT[CAT.length - 1], count: rest })
    return out
  }
  const nums = (vals as number[]).sort((a, b) => a - b); if (!nums.length) return []
  let cuts: number[]
  if (theme.key === 'pressure') cuts = [nums[0], 12, 21, 30, Math.max(45, nums[nums.length - 1])]
  else if (theme.key === 'dia') cuts = []
  else cuts = []
  if (!cuts.length) {
    const k = Math.min(5, new Set(nums).size)
    cuts = method === 'interval' ? Array.from({ length: k + 1 }, (_, i) => nums[0] + (nums[nums.length - 1] - nums[0]) * i / k)
      : Array.from({ length: k + 1 }, (_, i) => nums[Math.min(nums.length - 1, Math.floor(i * (nums.length - 1) / k))])
    cuts = [...new Set(cuts)]; if (cuts.length < 2) cuts = [nums[0], nums[0]]
  }
  const pal = theme.key === 'pressure' ? PRES : SEQ
  const diaSet = [...new Set(nums.map(v => Math.round(v)))]; const exactDia = theme.key === 'dia' && diaSet.length <= 8
  const bands: Band[] = []
  if (exactDia) diaSet.forEach((v, i, a) => bands.push({ label: `DN ${v}`, min: v - 0.5, max: v + 0.5, color: DIA_PAL[Math.round(i * (DIA_PAL.length - 1) / Math.max(1, a.length - 1))], count: nums.filter(x => Math.round(x) === v).length }))
  else for (let i = 0; i < cuts.length - 1; i++) {
    const lo = cuts[i], hi = cuts[i + 1], last = i === cuts.length - 2
    bands.push({ label: `${fmt(lo)} – ${fmt(hi)}${theme.unit ? ' ' + theme.unit : ''}`, min: lo, max: hi, color: pal[Math.round(i * (pal.length - 1) / Math.max(1, cuts.length - 2))], count: nums.filter(x => x >= lo && (last ? x <= hi : x < hi)).length })
  }
  return bands
}
export function colourOf(bands: Band[], theme: Theme, v: any): string {
  if (v === null || v === undefined) return '#94a3b8'
  if (theme.kind === 'cat') return (bands.find(b => b.value === String(v)) || bands.find(b => b.value === '__other'))?.color || '#94a3b8'
  for (let i = 0; i < bands.length; i++) { const b = bands[i]; if (v >= b.min! && (i === bands.length - 1 ? v <= b.max! : v < b.max!)) return b.color }
  return v < (bands[0]?.min ?? 0) ? bands[0]?.color || '#94a3b8' : bands[bands.length - 1]?.color || '#94a3b8'
}

// ---------- map filter (M4-08) ----------
export type Filter = { diaMin?: number; diaMax?: number; mats: string[]; dmas: string[]; pMin?: number; pMax?: number }
export const EMPTY_FILTER: Filter = { mats: [], dmas: [] }
export const filterActive = (f: Filter) => f.diaMin !== undefined || f.diaMax !== undefined || f.mats.length > 0 || f.dmas.length > 0 || f.pMax !== undefined || f.pMin !== undefined
export function facets(g: any) {
  const dias = [...new Set<number>(g.pipes.features.map((f: F) => f.properties.dia).filter((v: any) => typeof v === 'number'))].sort((a, b) => a - b)
  const count = (key: (p: any) => string) => { const m = new Map<string, number>(); for (const f of g.pipes.features as F[]) { const k = key(f.properties); m.set(k, (m.get(k) || 0) + 1) } return [...m.entries()].sort((a, b) => b[1] - a[1]) }
  return { dias, mats: count(p => normMat(p.mat)), dmas: count(p => p.dma || 'Outside DMAs').sort((a, b) => a[0].localeCompare(b[0])) }
}
/** Ids of the pipes and nodes that pass the filter. A node passes when one of its pipes does (and, with pMax, when its modelled pressure is at or below it). */
export function applyFilter(g: any, f: Filter, model: Model) {
  const pipes = new Set<string>(); const nodes = new Set<string>()
  for (const x of g.pipes.features as F[]) {
    const p = x.properties
    if (f.diaMin !== undefined && p.dia < f.diaMin) continue; if (f.diaMax !== undefined && p.dia > f.diaMax) continue
    if (f.mats.length && !f.mats.includes(normMat(p.mat))) continue; if (f.dmas.length && !f.dmas.includes(p.dma || 'Outside DMAs')) continue
    pipes.add(p.id); if (p.from) nodes.add(p.from); if (p.to) nodes.add(p.to)
  }
  // M4-33: pressure range, default 0–70 m (either end may be set).
  const pr = (f.pMax !== undefined || f.pMin !== undefined) && model
  if (pr) for (const id of [...nodes]) { const v = model!.pressure[id]; if (!(v <= (f.pMax ?? Infinity) && v >= (f.pMin ?? -Infinity))) nodes.delete(id) }
  if (pr) for (const x of g.pipes.features as F[]) if (pipes.has(x.properties.id) && !nodes.has(x.properties.from) && !nodes.has(x.properties.to)) pipes.delete(x.properties.id)
  return { pipes, nodes }
}

// ---------- GIS data checks (M4-17, gate 4 / 5) ----------
export type Issue = { check: string; id: string; note: string; coord?: [number, number] }
export type Check = { key: string; label: string; help: string; issues: Issue[] }
const mid = (f: F): [number, number] | undefined => { const c = f.geometry?.coordinates; if (!c) return; if (f.geometry.type === 'Point') return c; if (f.geometry.type === 'LineString') return c[Math.floor(c.length / 2)] }
function inRing(pt: number[], ring: number[][]) { let inside = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside } return inside }
function inPoly(pt: number[], geom: any) { const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []; return polys.some((p: number[][][]) => inRing(pt, p[0]) && !p.slice(1).some(h => inRing(pt, h))) }

/** Computed from the delivered layers each time (not stored). Every finding lists the offending feature so it can be shown on the map. */
export function auditGis(g: any): Check[] {
  const pipes: F[] = g.pipes.features, nodes: F[] = g.nodes.features
  const nodeIds = new Map<string, F>(); const dupN: Issue[] = []
  for (const n of nodes) { const id = n.properties.id; if (nodeIds.has(id)) dupN.push({ check: 'dup', id, note: 'Node id used twice', coord: mid(n) }); nodeIds.set(id, n) }
  const pipeIds = new Set<string>(); const dupP: Issue[] = []
  for (const p of pipes) { const id = p.properties.id; if (pipeIds.has(id)) dupP.push({ check: 'dup', id, note: 'Pipe id used twice', coord: mid(p) }); pipeIds.add(id) }
  const degree = new Map<string, number>(); const missing: Issue[] = []
  for (const p of pipes) for (const end of ['from', 'to']) { const n = p.properties[end]; if (!n || !nodeIds.has(n) && !g.tanks.features.some((t: F) => t.properties.id === n)) missing.push({ check: 'missing', id: p.properties.id, note: `${end === 'from' ? 'Start' : 'End'} node ${n || '(blank)'} is not in the node layer`, coord: mid(p) }); else degree.set(n, (degree.get(n) || 0) + 1) }
  const orphans: Issue[] = nodes.filter(n => !degree.has(n.properties.id)).map(n => ({ check: 'orphan', id: n.properties.id, note: 'Node with no pipe', coord: mid(n) }))
  const dead: Issue[] = nodes.filter(n => degree.get(n.properties.id) === 1 && !(n.properties.demand > 0)).map(n => ({ check: 'dead', id: n.properties.id, note: 'Dead end with no demand (often a pipe that stops short of its neighbour)', coord: mid(n) }))
  // islands: components that cannot reach a tank or reservoir
  const adj = new Map<string, string[]>(); for (const p of [...pipes, ...(g.model_links?.features || [])] as F[]) { const { from, to } = p.properties; if (!from || !to) continue; (adj.get(from) || adj.set(from, []).get(from)!).push(to); (adj.get(to) || adj.set(to, []).get(to)!).push(from) }
  const sources = new Set<string>([...g.tanks.features.map((t: F) => t.properties.id), ...nodes.filter(n => /reservoir|tank/i.test(n.properties.kind || '')).map(n => n.properties.id)])
  const reach = new Set<string>(); const q = [...sources].filter(s => adj.has(s)); q.forEach(s => reach.add(s))
  while (q.length) { const n = q.shift()!; for (const o of adj.get(n) || []) if (!reach.has(o)) { reach.add(o); q.push(o) } }
  const islands: Issue[] = sources.size ? pipes.filter(p => p.properties.from && !reach.has(p.properties.from) && !reach.has(p.properties.to)).map(p => ({ check: 'island', id: p.properties.id, note: 'Not connected to any tank or source', coord: mid(p) })) : []
  const lenMis: Issue[] = pipes.filter(p => { const a = p.properties.len, b = p.properties.len_geo; return a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) > 0.1 && Math.abs(a - b) > 2 })
    .map(p => ({ check: 'len', id: p.properties.id, note: `Model length ${p.properties.len} m vs drawn ${p.properties.len_geo} m`, coord: mid(p) }))
  const cons: F[] = g.consumers?.features || []
  const broken: Issue[] = cons.filter(c => c.properties.pipe ? !pipeIds.has(c.properties.pipe) : c.properties.node ? !nodeIds.has(c.properties.node) : true).map(c => ({ check: 'conn', id: c.properties.id, note: `Linked to ${c.properties.pipe || c.properties.node || 'nothing'}, which is not in the network`, coord: mid(c) }))
  const far: Issue[] = cons.filter(c => c.properties.guessed || c.properties.dist > 50).map(c => ({ check: 'far', id: c.properties.id, note: c.properties.guessed ? `Link guessed (nearest main, ${c.properties.dist} m)` : `${c.properties.dist} m from its main`, coord: mid(c) }))
  const zone = g.boundary?.features?.[0]?.geometry
  const outside: Issue[] = zone ? nodes.filter(n => n.geometry?.coordinates && !inPoly(n.geometry.coordinates, zone)).map(n => ({ check: 'zone', id: n.properties.id, note: 'Node outside the zone boundary', coord: mid(n) })) : []
  return [
    { key: 'dup', label: 'Duplicate ids', help: 'Every pipe and node id is unique.', issues: [...dupP, ...dupN] },
    { key: 'missing', label: 'Pipe ends without a node', help: 'Each pipe’s start and end node exists.', issues: missing },
    { key: 'orphan', label: 'Nodes with no pipe', help: 'Each node is on at least one pipe.', issues: orphans },
    { key: 'island', label: 'Islands with no source', help: 'Every pipe can be reached from a tank or source.', issues: islands },
    { key: 'dead', label: 'Dead ends without demand', help: 'Dead ends usually carry demand; one without demand may be a pipe that stops short.', issues: dead },
    { key: 'len', label: 'Length mismatch > 10 %', help: 'Model length vs drawn length (the approved variant adds 10 %; the mock compares like with like).', issues: lenMis },
    { key: 'conn', label: 'Service points with a broken link', help: 'Each service point is linked to a pipe or node that exists.', issues: broken },
    { key: 'far', label: 'Service points far from the main', help: 'Link guessed, or more than 50 m from the main.', issues: far },
    { key: 'zone', label: 'Outside the zone boundary', help: 'Nodes inside the delivered zone boundary.', issues: outside },
  ]
}

// ---------- tracing (M4-14) ----------
export type Graph = Map<string, [string, string][]>
/** Node → [link, other node], over pipes plus the model-only links (pumps, valves) so tanks and sources join the network. */
export function buildGraph(g: any): Graph {
  const adj: Graph = new Map(); const add = (a: string, b: string, id: string) => (adj.get(a) || adj.set(a, []).get(a)!).push([id, b])
  for (const f of [...g.pipes.features, ...(g.model_links?.features || [])] as F[]) { const { id, from, to } = f.properties; if (from && to) { add(from, to, id); add(to, from, id) } }
  return adj
}
const linkProps = (g: any) => new Map<string, any>([...g.pipes.features, ...(g.model_links?.features || [])].map((f: F) => [f.properties.id, f.properties]))
/** Directional when a model run gives flow signs (downstream follows flow, upstream goes against it); otherwise connectivity only, and says so. */
export function trace(g: any, graph: Graph, start: string, dir: 'down' | 'up', model: Model) {
  const byId = linkProps(g)
  const seen = new Set([start]); const pipes = new Set<string>(); const q = [start]; const directional = !!model
  while (q.length) { const n = q.shift()!; for (const [pid, o] of graph.get(n) || []) {
    const fl = model?.flow[pid]; const pf = byId.get(pid)
    if (fl !== undefined && pf) { const downTo = fl >= 0 ? pf.to : pf.from; if (dir === 'down' ? downTo !== o : downTo !== n) continue }
    pipes.add(pid); if (!seen.has(o)) { seen.add(o); q.push(o) } } }
  return { pipes, nodes: seen, directional }
}
/** Shortest path (by pipe length) from a node back to the nearest tank / source. */
export function pathToSource(g: any, graph: Graph, start: string): { pipes: string[]; to: string; len: number } | null {
  const len = new Map<string, number>(g.pipes.features.map((f: F) => [f.properties.id, f.properties.len || 0]))
  const sources = new Set<string>([...g.tanks.features.map((t: F) => t.properties.id), ...g.nodes.features.filter((n: F) => /tank|reservoir/.test(n.properties.kind || '')).map((n: F) => n.properties.id)])
  if (sources.size > 1) sources.delete(start) // from a tank: the path to the next source upstream
  const dist = new Map([[start, 0]]); const prev = new Map<string, [string, string]>(); const open = new Set([start])
  while (open.size) {
    let n = ''; let d = Infinity; for (const x of open) if (dist.get(x)! < d) { d = dist.get(x)!; n = x }
    open.delete(n); if (sources.has(n)) { const out: string[] = []; let c = n; while (prev.has(c)) { const [p, pid] = prev.get(c)!; out.push(pid); c = p } return { pipes: out.reverse(), to: n, len: Math.round(d) } }
    for (const [pid, o] of graph.get(n) || []) { const nd = d + (len.get(pid) || 0); if (nd < (dist.get(o) ?? Infinity)) { dist.set(o, nd); prev.set(o, [n, pid]); open.add(o) } }
  }
  return null
}
/** Snaps a clicked feature onto the network: a valve to its pipe’s start node, a service point to its pipe, a SCADA point to its element. */
export function traceStart(g: any, graph: Graph, layer: string, p: any): { node: string | null; note?: string } {
  const pipe = (id: string) => g.pipes.features.find((f: F) => f.properties.id === id)?.properties
  if (layer === 'pipes') return { node: p.from }
  if (layer === 'nodes' || layer === 'tanks') return graph.has(p.id) ? { node: p.id } : { node: null }
  if ((layer === 'valves' || layer === 'consumers') && p.pipe && pipe(p.pipe)) return { node: pipe(p.pipe).from, note: `Started from pipe ${p.pipe}, which this ${layer === 'valves' ? 'valve' : 'service point'} sits on.` }
  if (layer === 'consumers' && p.node && graph.has(p.node)) return { node: p.node, note: `Started from node ${p.node}.` }
  if (layer === 'scada' && p.element && graph.has(p.element)) return { node: p.element, note: `Started from model element ${p.element}.` }
  if (layer === 'pumps' && p.to && graph.has(p.to)) return { node: p.to, note: `Started from the pump’s outlet node ${p.to}.` }
  return { node: null }
}

// ---------- service connections (M4-19) and flow arrows ----------
export function connLines(g: any): FC {
  const pipes = new Map<string, F>(g.pipes.features.map((f: F) => [f.properties.id, f])); const nodes = new Map<string, F>(g.nodes.features.map((f: F) => [f.properties.id, f]))
  const nearest = (pt: number[], line: number[][]) => { let best = line[0], bd = Infinity
    for (let i = 0; i < line.length - 1; i++) { const [ax, ay] = line[i], [bx, by] = line[i + 1]; const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - ay) * dy) / (dx * dx + dy * dy || 1))); const c = [ax + t * dx, ay + t * dy]; const d = (c[0] - pt[0]) ** 2 + (c[1] - pt[1]) ** 2; if (d < bd) { bd = d; best = c } }
    return best }
  const features: F[] = []
  for (const c of g.consumers?.features || []) {
    const pt = c.geometry?.coordinates; if (!pt) continue
    const to = c.properties.pipe && pipes.get(c.properties.pipe) ? nearest(pt, pipes.get(c.properties.pipe)!.geometry.coordinates) : c.properties.node && nodes.get(c.properties.node)?.geometry.coordinates
    if (to) features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [pt, to] }, properties: { id: c.properties.id, guessed: !!c.properties.guessed } })
  }
  return { type: 'FeatureCollection', features }
}
/** Arrow points at each pipe’s midpoint, rotated to the modelled flow direction (none where flow is ~0). */
export function flowArrows(g: any, model: Model): FC {
  const features: F[] = []
  if (model) for (const f of g.pipes.features as F[]) {
    const q = model.flow[f.properties.id]; const c = f.geometry?.coordinates; if (q === undefined || Math.abs(q) < 0.01 || !c || c.length < 2) continue
    const i = Math.max(0, Math.floor(c.length / 2) - 1); const [a, b] = [c[i], c[i + 1]]
    const [p, r] = q >= 0 ? [a, b] : [b, a]; const lat = (p[1] * Math.PI) / 180
    const brg = (Math.atan2((r[0] - p[0]) * Math.cos(lat), r[1] - p[1]) * 180) / Math.PI
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }, properties: { id: f.properties.id, brg } })
  }
  return { type: 'FeatureCollection', features }
}

// ---------- print map (TP-10): vector SVG of the current view, independent of the screen size ----------
export type PrintStyle = { pipe: (p: any) => string; node?: (p: any) => string | null; visible: (layer: string, p: any) => boolean; hl?: { pipes: Set<string>; pts: [number, number][]; c: string } }
export function svgMap(g: any, b: [number, number, number, number], st: PrintStyle, W = 1600): { svg: string; groundW: number } {
  const [w0, s0, e0, n0] = b; const lat = ((s0 + n0) / 2) * Math.PI / 180; const kx = Math.cos(lat)
  const spanX = (e0 - w0) * kx, spanY = n0 - s0; const H = Math.round(W * Math.min(0.75, Math.max(0.45, spanY / spanX)))
  // fit the bounds into W × H keeping the aspect ratio
  const sc = Math.min(W / spanX, H / spanY); const ox = (W - spanX * sc) / 2, oy = (H - spanY * sc) / 2
  const P = (c: number[]) => `${((c[0] - w0) * kx * sc + ox).toFixed(1)},${((n0 - c[1]) * sc + oy).toFixed(1)}`
  const line = (cs: number[][]) => 'M' + cs.map(P).join('L'); const out: string[] = []
  const ring = (geom: any) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []).map((poly: number[][][]) => poly.map(r => line(r) + 'Z').join('')).join('')
  for (const f of g.boundary?.features || []) out.push(`<path d="${ring(f.geometry)}" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="8 4"/>`)
  for (const f of g.dma_polygons?.features || g.dmas?.features || []) if (st.visible('dmas', f.properties)) out.push(`<path d="${ring(f.geometry)}" fill="#6366f1" fill-opacity="0.04" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="4 3"/>`)
  for (const f of g.pipes.features) { const p = f.properties; if (!st.visible('pipes', p) || f.geometry?.type !== 'LineString') continue
    const wd = Math.max(1.2, Math.min(4, (p.dia || 100) / 90)); out.push(`<path d="${line(f.geometry.coordinates)}" fill="none" stroke="${st.pipe(p)}" stroke-width="${wd.toFixed(1)}" stroke-linecap="round"/>`) }
  if (st.hl) for (const f of g.pipes.features) if (st.hl.pipes.has(f.properties.id)) out.push(`<path d="${line(f.geometry.coordinates)}" fill="none" stroke="${st.hl.c}" stroke-width="6" stroke-opacity="0.75" stroke-linecap="round"/>`)
  if (st.node) for (const f of g.nodes.features) { const c = st.node(f.properties); if (c && st.visible('nodes', f.properties)) { const [x, y] = P(f.geometry.coordinates).split(','); out.push(`<circle cx="${x}" cy="${y}" r="3.5" fill="${c}" stroke="#fff" stroke-width="0.8"/>`) } }
  for (const [lyr, col, r] of [['valves', '#0d9488', 4], ['tanks', '#0284c7', 8], ['wtp', '#15803d', 9]] as [string, string, number][])
    for (const f of g[lyr]?.features || []) if (f.geometry?.type === 'Point' && st.visible(lyr, f.properties)) { const [x, y] = P(f.geometry.coordinates).split(','); out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${col}" stroke="#fff" stroke-width="1.5"/>`)
      if (lyr !== 'valves') out.push(`<text x="${+x + r + 3}" y="${+y + 4}" font-size="13" font-family="sans-serif" fill="#0f172a">${String(f.properties.label || f.properties.name || f.properties.id).replace(/[<&]/g, '').replace(/_/g, ' ')}</text>`) }
  if (st.hl) for (const c of st.hl.pts) { const [x, y] = P(c).split(','); out.push(`<circle cx="${x}" cy="${y}" r="6" fill="${st.hl.c}" stroke="#fff" stroke-width="1.5"/>`) }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${out.join('')}</svg>`, groundW: Math.round((W / sc) * 111320) }
}
