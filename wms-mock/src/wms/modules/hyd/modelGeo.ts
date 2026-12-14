// v1.4 §4 · Map features, colour themes, selection queries and network traces for the Model map. Pure functions.
import type { RunResult } from './engine'

export type NodeKind = 'junction' | 'reservoir' | 'tank'
export type LinkKind = 'pipe' | 'cv' | 'pump' | 'PRV' | 'PSV' | 'PBV' | 'FCV' | 'TCV' | 'GPV'
export const VALVE_KINDS: LinkKind[] = ['PRV', 'PSV', 'PBV', 'FCV', 'TCV', 'GPV']
export const VALVE_NAMES: Record<string, string> = { PRV: 'Pressure reducing (PRV)', PSV: 'Pressure sustaining (PSV)', PBV: 'Pressure breaker (PBV)', FCV: 'Flow control (FCV)', TCV: 'Throttle control (TCV)', GPV: 'General purpose (GPV)' }

const fc = (features: any[]) => ({ type: 'FeatureCollection', features })
function bearing(a: number[], b: number[]) { const r = Math.PI / 180; const y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r); const x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r); return (Math.atan2(y, x) / r + 360) % 360 }
/** Point half-way along a polyline (by length) and the bearing of the segment it falls on. */
export function midOf(c: number[][]): { at: number[]; brg: number } {
  const kx = Math.cos(c[0][1] * Math.PI / 180); let tot = 0; const seg: number[] = []
  for (let i = 1; i < c.length; i++) { const d = Math.hypot((c[i][0] - c[i - 1][0]) * kx, c[i][1] - c[i - 1][1]); seg.push(d); tot += d }
  let acc = 0; for (let i = 1; i < c.length; i++) { if (acc + seg[i - 1] >= tot / 2) { const t = seg[i - 1] ? (tot / 2 - acc) / seg[i - 1] : 0; return { at: [c[i - 1][0] + t * (c[i][0] - c[i - 1][0]), c[i - 1][1] + t * (c[i][1] - c[i - 1][1])], brg: bearing(c[i - 1], c[i]) } } acc += seg[i - 1] }
  return { at: c[0], brg: 0 }
}

export interface ModelFeatures { core: [number, number, number, number]; nodes: any; links: any; symbols: any; labels: any; nodeIndex: Map<string, any>; linkIndex: Map<string, any>; kindOf: (id: string) => string }
/** GeoJSON for the map from <key>.inp.json. Node and link ids are the EPANET ids (feature-state keys). */
export function buildFeatures(m: any): ModelFeatures {
  const nodeIndex = new Map<string, any>(), linkIndex = new Map<string, any>()
  const nodes: any[] = [], links: any[] = [], symbols: any[] = []
  const addNode = (x: any, kind: NodeKind) => { const p = m.ll[x.id]; if (!p) return; nodeIndex.set(x.id, { ...x, kind }); nodes.push({ type: 'Feature', properties: { id: x.id, kind, elev: x.elev ?? x.head ?? null }, geometry: { type: 'Point', coordinates: p } }) }
  m.junctions.forEach((x: any) => addNode(x, 'junction')); m.reservoirs.forEach((x: any) => addNode(x, 'reservoir')); m.tanks.forEach((x: any) => addNode(x, 'tank'))
  const addLink = (x: any, kind: LinkKind) => { const g = m.geom[x.id]; linkIndex.set(x.id, { ...x, kind }); if (!g) return
    const closed = /^closed$/i.test(x.status || x.fixed_status || '')
    links.push({ type: 'Feature', properties: { id: x.id, kind, dia: x.diam ?? null, closed: closed ? 1 : 0 }, geometry: { type: 'LineString', coordinates: g } })
    if (kind !== 'pipe') { const mid = midOf(g); symbols.push({ type: 'Feature', properties: { id: x.id, kind, brg: mid.brg, icon: kind === 'cv' ? 'sym-cv' : kind === 'pump' ? 'sym-pump' : 'sym-valve-' + kind }, geometry: { type: 'Point', coordinates: mid.at } }) } }
  m.pipes.forEach((x: any) => addLink(x, x.cv ? 'cv' : 'pipe')); m.pumps.forEach((x: any) => addLink(x, 'pump')); m.valves.forEach((x: any) => addLink(x, x.type))
  const labels = fc((m.labels || []).map((l: any, i: number) => ({ type: 'Feature', properties: { id: 'L' + i, text: l.text }, geometry: { type: 'Point', coordinates: l.ll } })))
  // opening view: 2nd–98th percentile of junction positions (long transmission mains to a far source stay off-screen)
  const xs = m.junctions.map((j: any) => m.ll[j.id]?.[0]).filter(Number.isFinite).sort((a: number, b: number) => a - b), ys = m.junctions.map((j: any) => m.ll[j.id]?.[1]).filter(Number.isFinite).sort((a: number, b: number) => a - b)
  const pc = (a: number[], f: number) => a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))]
  const core: [number, number, number, number] = xs.length ? [pc(xs, 0.02), pc(ys, 0.02), pc(xs, 0.98), pc(ys, 0.98)] : m.bbox
  const kindOf = (id: string) => { const n = nodeIndex.get(id); if (n) return n.kind; const l = linkIndex.get(id); return l ? (l.kind === 'cv' ? 'pipe' : l.kind === 'pump' ? 'pump' : l.kind === 'pipe' ? 'pipe' : l.kind + ' valve') : '' }
  return { core, nodes: fc(nodes), links: fc(links), symbols: fc(symbols), labels, nodeIndex, linkIndex, kindOf }
}

// ── colour themes ────────────────────────────────────────────────────────────────────────────────────────────────────
export type NodeTheme = 'none' | 'elev' | 'base_demand' | 'demand' | 'head' | 'pressure'
export type LinkTheme = 'none' | 'diameter' | 'length' | 'roughness' | 'flow' | 'velocity' | 'headloss' | 'status'
export const NODE_THEMES: { key: NodeTheme; label: string; result: boolean; unit: (u: any) => string }[] = [
  { key: 'none', label: 'None', result: false, unit: () => '' }, { key: 'elev', label: 'Elevation', result: false, unit: u => u.len }, { key: 'base_demand', label: 'Base demand', result: false, unit: u => u.flow },
  { key: 'demand', label: 'Demand', result: true, unit: u => u.flow }, { key: 'head', label: 'Head', result: true, unit: u => u.head }, { key: 'pressure', label: 'Pressure', result: true, unit: u => u.pressure }]
export const LINK_THEMES: { key: LinkTheme; label: string; result: boolean; unit: (u: any) => string }[] = [
  { key: 'none', label: 'None', result: false, unit: () => '' }, { key: 'diameter', label: 'Diameter', result: false, unit: u => u.diam }, { key: 'length', label: 'Length', result: false, unit: u => u.len }, { key: 'roughness', label: 'Roughness', result: false, unit: u => u.roughness },
  { key: 'flow', label: 'Flow', result: true, unit: u => u.flow }, { key: 'velocity', label: 'Velocity', result: true, unit: u => u.velocity }, { key: 'headloss', label: 'Unit headloss', result: true, unit: u => u.headloss }, { key: 'status', label: 'Status', result: true, unit: () => '' }]
/** Colour-blind-safe ramps (ColorBrewer RdYlBu for pressure-like values where low is bad; viridis for the rest). */
export const RAMP_DIVERGING = ['#d73027', '#fc8d59', '#fee090', '#91bfdb', '#4575b4']
export const RAMP_SEQ = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']
export const rampOf = (theme: string) => theme === 'pressure' || theme === 'head' ? RAMP_DIVERGING : RAMP_SEQ
/** Default class breaks (4 breaks → 5 classes), as EPANET's map legend. Pressure uses the mock's service bands. */
export function defaultBreaks(theme: string, values: number[]): number[] {
  if (theme === 'pressure') return [7, 12, 21, 30]
  if (theme === 'velocity') return [0.1, 0.5, 1, 2]
  if (theme === 'status') return [0.5, 1.5, 2.5, 3.5]
  const v = values.filter(Number.isFinite).map(Math.abs).sort((a, b) => a - b); if (!v.length) return [1, 2, 3, 4]
  const q = (f: number) => v[Math.min(v.length - 1, Math.floor(f * (v.length - 1)))]
  const nice = (x: number) => { if (!x) return 0; const p = 10 ** Math.floor(Math.log10(Math.abs(x))); return Math.round(x / p * 2) / 2 * p }
  const b = [q(0.2), q(0.4), q(0.6), q(0.8)].map(nice); for (let i = 1; i < 4; i++) if (b[i] <= b[i - 1]) b[i] = b[i - 1] + (b[i - 1] || 1) * 0.01
  return b.map(x => +x.toPrecision(4))
}
/** Static attribute of a node / link for a theme. */
export function attrValue(theme: string, el: any): number | null {
  switch (theme) { case 'elev': return el.elev ?? el.head ?? null; case 'base_demand': return el.demand ?? null; case 'diameter': return el.diam ?? null; case 'length': return el.len ?? null; case 'roughness': return el.rough ?? null }
  return null
}
/** Result value at step k (flow and headloss as magnitudes for colouring; status 0 closed, 1 open, 2 active / partly open). */
export function resultValue(theme: string, res: RunResult | null, k: number, idx: number, isNode: boolean): number | null {
  if (!res) return null
  const row = isNode ? (theme === 'pressure' ? res.pressure : theme === 'head' ? res.head : theme === 'demand' ? res.demand : null) : (theme === 'flow' ? res.flow : theme === 'velocity' ? res.velocity : theme === 'headloss' ? res.headloss : theme === 'status' ? res.status : null)
  const v = row?.[k]?.[idx]; if (v == null) return null
  return theme === 'flow' || theme === 'headloss' ? Math.abs(v) : v
}
export const statusText = (s: number | undefined, kind?: string) => s == null ? '–' : s <= 0 ? 'Closed' : kind && ['PRV', 'PSV', 'FCV'].includes(kind) && s >= 2 ? 'Active' : 'Open'

// ── graph: traces, dead ends, disconnected parts ──────────────────────────────────────────────────────────────────────
export interface Graph { adj: Map<string, { link: string; other: string; fromIsN1: boolean }[]>; links: Map<string, { n1: string; n2: string; kind: string }> }
export function buildGraph(m: any): Graph {
  const adj: Graph['adj'] = new Map(); const links: Graph['links'] = new Map()
  const add = (l: any, kind: string) => { links.set(l.id, { n1: l.n1, n2: l.n2, kind }); if (!adj.has(l.n1)) adj.set(l.n1, []); if (!adj.has(l.n2)) adj.set(l.n2, []); adj.get(l.n1)!.push({ link: l.id, other: l.n2, fromIsN1: true }); adj.get(l.n2)!.push({ link: l.id, other: l.n1, fromIsN1: false }) }
  m.pipes.forEach((l: any) => add(l, 'pipe')); m.pumps.forEach((l: any) => add(l, 'pump')); m.valves.forEach((l: any) => add(l, l.type))
  return { adj, links }
}
/** Upstream / downstream trace from a node using flow directions at step k (links with |flow| below 1e-4 are not followed). */
export function traceFlow(g: Graph, res: RunResult, k: number, start: string, dir: 'down' | 'up') {
  const li = new Map(res.link_ids.map((id, i) => [id, i])); const nodes = new Set([start]); const linksOut = new Set<string>(); const q = [start]
  while (q.length) { const n = q.shift()!
    for (const e of g.adj.get(n) || []) { const i = li.get(e.link); if (i == null) continue; const f = res.flow[k][i]; if (Math.abs(f) < 1e-4) continue
      const goesAway = (f > 0) === e.fromIsN1 // positive flow runs n1 → n2
      if ((dir === 'down') === goesAway && !nodes.has(e.other)) { nodes.add(e.other); linksOut.add(e.link); q.push(e.other) } else if ((dir === 'down') === goesAway) linksOut.add(e.link) } }
  return { nodes, links: linksOut }
}
/** Junctions with one connection that are not a source (dead ends), and nodes with no path to a tank or reservoir over
 *  links that are open at step k (or open in the file, when no result is given). */
export function deadAndDisconnected(m: any, g: Graph, res: RunResult | null, k: number) {
  const sources = [...m.reservoirs, ...m.tanks].map((x: any) => x.id); const li = res ? new Map(res.link_ids.map((id, i) => [id, i])) : null
  const open = (id: string) => { if (li && res) { const i = li.get(id); return i == null ? true : res.status[k][i] > 0 } const l = m.pipes.find((p: any) => p.id === id); return !(l && /^closed$/i.test(l.status)) }
  const seen = new Set<string>(sources); const q = [...sources]
  while (q.length) { const n = q.shift()!; for (const e of g.adj.get(n) || []) if (!seen.has(e.other) && open(e.link)) { seen.add(e.other); q.push(e.other) } }
  const dead = m.junctions.filter((j: any) => (g.adj.get(j.id) || []).length === 1).map((j: any) => j.id)
  const disc = [...m.junctions, ...m.tanks].filter((j: any) => !seen.has(j.id)).map((j: any) => j.id)
  return { dead, disconnected: disc }
}

// ── select by query ──────────────────────────────────────────────────────────────────────────────────────────────────
export interface Query { on: 'nodes' | 'links'; attr: string; op: '>' | '<' | '='; value: number; when: 'step' | 'any' | 'all' }
export function runQuery(m: any, f: ModelFeatures, res: RunResult | null, k: number, q: Query): string[] {
  const test = (v: number | null) => v != null && (q.op === '>' ? v > q.value : q.op === '<' ? v < q.value : Math.abs(v - q.value) < 1e-6)
  const resKey = ['pressure', 'head', 'demand', 'flow', 'velocity', 'headloss', 'status'].includes(q.attr)
  if (q.on === 'nodes') {
    const ids = res ? res.node_ids : [...f.nodeIndex.keys()]
    return ids.filter((id, i) => { const el = f.nodeIndex.get(id); if (!el || (el.kind !== 'junction' && ['pressure', 'demand'].includes(q.attr))) return false
      if (!resKey) return test(attrValue(q.attr, el))
      if (!res) return false; const vals = res.times.map((_, kk) => resultValue(q.attr, res, kk, i, true))
      return q.when === 'step' ? test(vals[k]) : q.when === 'any' ? vals.some(test) : vals.every(test) })
  }
  const ids = res ? res.link_ids : [...f.linkIndex.keys()]
  return ids.filter((id, i) => { const el = f.linkIndex.get(id); if (!el) return false
    if (!resKey) return test(attrValue(q.attr, el))
    if (!res) return false; const vals = res.times.map((_, kk) => resultValue(q.attr, res, kk, i, false))
    return q.when === 'step' ? test(vals[k]) : q.when === 'any' ? vals.some(test) : vals.every(test) })
}

/** Point in polygon (ray casting) for lon/lat rings. */
export function inPoly(p: number[], poly: number[][]) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c } return c }

/** Hazen-Williams-style fit of a pump curve h = A − B·q^C (EPANET: 1 point → design point curve; 3 points → exact fit). */
export function fitPumpCurve(pts: [number, number][]): { A: number; B: number; C: number; text: string } | null {
  if (!pts.length) return null
  if (pts.length === 1) { const [q, h] = pts[0]; const A = 1.33334 * h, B = 0.33334 * h / q ** 2; return { A, B, C: 2, text: `h = ${A.toFixed(2)} − ${B.toExponential(3)}·q²  (EPANET single-point curve)` } }
  if (pts.length === 3 && pts[0][0] === 0) { const [[, h0], [q1, h1], [q2, h2]] = pts; const C = Math.log((h0 - h2) / (h0 - h1)) / Math.log(q2 / q1); const B = (h0 - h1) / q1 ** C; return { A: h0, B, C, text: `h = ${h0.toFixed(2)} − ${B.toExponential(3)}·q^${C.toFixed(3)}  (EPANET three-point curve)` } }
  return { A: NaN, B: NaN, C: NaN, text: 'Multi-point curve: straight lines between the points (EPANET)' }
}
export function pumpHead(fit: ReturnType<typeof fitPumpCurve>, pts: [number, number][], q: number): number | null {
  if (!fit) return null; if (Number.isFinite(fit.A)) return fit.A - fit.B * Math.max(0, q) ** fit.C
  for (let i = 1; i < pts.length; i++) if (q <= pts[i][0]) { const [q0, h0] = pts[i - 1], [q1, h1] = pts[i]; return h0 + (h1 - h0) * (q - q0) / (q1 - q0) }
  return null
}
