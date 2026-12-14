// v1.4 §3 · Street map under every network map (Model map, GIS map, Digital Twin maps), bundled with the mock.
//   osm     OpenStreetMap streets for the 5 pilot towns, cut at build time (scripts/v14/build-streets.mjs). Default.
//   mains   streets worked out from the mains laid in them (look of Voltas-main lib/townroads.js): a road strip under
//           every GIS pipe, wider for bigger mains. Fallback where OSM coverage is thin.
//   none    plain background.
//   online  OpenStreetMap standard tiles from tile.openstreetmap.org. Proposed, off by default; only offered when the
//           Demo control "Online OpenStreetMap tiles (Proposed – uses the internet)" is on (D-65, V14-Q5).
// Labels are drawn by MapLibre itself (6.x draws glyphs locally when the style has no glyph server, Devanagari included).
import type { Map as MLMap } from 'maplibre-gl'

export type Basemap = 'osm' | 'mains' | 'none' | 'online'
export const BASEMAPS: { key: Basemap; label: string; note: string }[] = [
  { key: 'osm', label: 'Street map', note: 'OpenStreetMap streets, offline, bundled with the mock' },
  { key: 'mains', label: 'Streets from the mains', note: 'Road strips drawn under the GIS mains; for towns where OpenStreetMap is thin' },
  { key: 'none', label: 'No basemap', note: 'Network only' },
  { key: 'online', label: 'Online OpenStreetMap', note: 'Proposed – uses the internet (tile.openstreetmap.org)' },
]
export const OSM_ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL)'
const LOADERS: Record<string, () => Promise<any>> = {
  jhansi: () => import('./streets/jhansi.json'), bareilly: () => import('./streets/bareilly.json'), lakhimpur: () => import('./streets/lakhimpur.json'),
  farrukhabad: () => import('./streets/farrukhabad.json'), etawah: () => import('./streets/etawah.json'),
}
const cache: Record<string, Promise<any>> = {}
export function loadStreets(town: string): Promise<any> { return cache[town] ||= (LOADERS[town]?.() || Promise.resolve(null)).then(m => m ? (m.default || m) : null) }

const PAL = {
  light: { bg: '#f2efe9', park: '#d8ecc9', water: '#aad3df', building: '#e1dad3', buildingLine: '#d2c9bf', minor: '#ffffff', minorCase: '#cfcac4', major: '#fde9b8', majorCase: '#e3b26f', trunk: '#f9c98f', rail: '#9a9a9a', label: '#4b4b4b', halo: '#ffffff', place: '#6b5b4b', poi: '#7a6a8a' },
  dark: { bg: '#1b2029', park: '#1d2b26', water: '#16304a', building: '#262c36', buildingLine: '#2f3642', minor: '#3a4352', minorCase: '#151a22', major: '#5a5240', majorCase: '#151a22', trunk: '#6b5a3a', rail: '#6b7280', label: '#cbd5e1', halo: '#111827', place: '#d6c7a8', poi: '#c4b5fd' },
}
const IDS = ['st-bg', 'st-online', 'st-park', 'st-water', 'st-waterway', 'st-building', 'st-road-case', 'st-road', 'st-rail', 'st-mains-case', 'st-mains', 'st-road-label', 'st-place', 'st-poi']
const EMPTY = { type: 'FeatureCollection', features: [] }
const W = (minor: number, major: number) => ['interpolate', ['exponential', 1.6], ['zoom'], 12, ['match', ['get', 'r'], [1, 2], major * 0.35, 3, major * 0.3, 4, major * 0.25, minor * 0.18], 18, ['match', ['get', 'r'], [1, 2], major * 3, 3, major * 2.6, 4, major * 2.2, [8, 9], minor * 0.8, minor * 1.6]]

export interface StreetOpts { town: string; mode: Basemap; lang: 'en' | 'hi'; dark: boolean; online: boolean; mains?: any; beforeId?: string }

/** Adds (once) the street sources and layers below the network layers, then applies the mode. */
export async function installStreets(m: MLMap, o: StreetOpts) {
  const s = await loadStreets(o.town); if (!(m as any).style) return
  const P = o.dark ? PAL.dark : PAL.light
  const before = o.beforeId && m.getLayer(o.beforeId) ? o.beforeId : m.getStyle().layers.find(l => l.id !== 'bg' && !l.id.startsWith('st-'))?.id
  const add = (layer: any) => { if (!m.getLayer(layer.id)) m.addLayer(layer, before) }
  const src = (id: string, data: any) => { if (!m.getSource(id)) m.addSource(id, { type: 'geojson', data: data || EMPTY } as any) }
  src('st-roads', s?.roads); src('st-rail', s?.rail); src('st-water', s?.water); src('st-waterways', s?.waterways); src('st-parks', s?.parks); src('st-buildings', s?.buildings); src('st-places', s?.places)
  src('st-mains', o.mains || EMPTY)
  if (!m.getSource('st-online')) m.addSource('st-online', { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: OSM_ATTRIBUTION } as any)
  add({ id: 'st-bg', type: 'background', paint: { 'background-color': P.bg } })
  add({ id: 'st-online', type: 'raster', source: 'st-online', layout: { visibility: 'none' }, paint: { 'raster-opacity': o.dark ? 0.55 : 1 } })
  add({ id: 'st-park', type: 'fill', source: 'st-parks', paint: { 'fill-color': P.park } })
  add({ id: 'st-water', type: 'fill', source: 'st-water', paint: { 'fill-color': P.water } })
  add({ id: 'st-waterway', type: 'line', source: 'st-waterways', paint: { 'line-color': P.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 18, ['match', ['get', 'c'], 'river', 12, 'canal', 6, 3]] } })
  add({ id: 'st-building', type: 'fill', source: 'st-buildings', minzoom: 15, paint: { 'fill-color': P.building, 'fill-outline-color': P.buildingLine } })
  add({ id: 'st-road-case', type: 'line', source: 'st-roads', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'r'], [1, 2, 3, 4], P.majorCase, P.minorCase], 'line-width': W(5.5, 8), 'line-opacity': ['match', ['get', 'r'], [8, 9], 0.5, 1] } })
  add({ id: 'st-road', type: 'line', source: 'st-roads', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'r'], 1, P.trunk, [2, 3, 4], P.major, P.minor], 'line-width': W(4, 6.5) } })
  add({ id: 'st-rail', type: 'line', source: 'st-rail', paint: { 'line-color': P.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 18, 3], 'line-dasharray': [3, 2] } })
  add({ id: 'st-mains-case', type: 'line', source: 'st-mains', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': P.minorCase, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 2, 18, ['interpolate', ['linear'], ['coalesce', ['get', 'dia'], 100], 100, 12, 300, 22]] } })
  add({ id: 'st-mains', type: 'line', source: 'st-mains', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': P.minor, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 1.4, 18, ['interpolate', ['linear'], ['coalesce', ['get', 'dia'], 100], 100, 9, 300, 18]] } })
  add({ id: 'st-road-label', type: 'symbol', source: 'st-roads', minzoom: 14, filter: ['has', 'n'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 13], 'symbol-spacing': 300, 'text-max-angle': 30 }, paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.4 } })
  add({ id: 'st-place', type: 'symbol', source: 'st-places', filter: ['match', ['get', 'k'], ['city', 'town', 'suburb', 'neighbourhood', 'village', 'hamlet', 'quarter', 'locality'], true, false], layout: { 'text-field': ['get', 'n'], 'text-size': 12, 'text-transform': 'uppercase', 'text-letter-spacing': 0.06 }, paint: { 'text-color': P.place, 'text-halo-color': P.halo, 'text-halo-width': 1.5 } })
  add({ id: 'st-poi', type: 'symbol', source: 'st-places', minzoom: 15, filter: ['match', ['get', 'k'], ['city', 'town', 'suburb', 'neighbourhood', 'village', 'hamlet', 'quarter', 'locality'], false, true], layout: { 'text-field': ['concat', '◆ ', ['get', 'n']], 'text-size': 10.5, 'text-anchor': 'top', 'text-offset': [0, 0.4] }, paint: { 'text-color': P.poi, 'text-halo-color': P.halo, 'text-halo-width': 1.3 } })
  setStreets(m, o)
  return s
}

/** Switches mode and label language without re-adding layers. */
export function setStreets(m: MLMap, o: Pick<StreetOpts, 'mode' | 'lang' | 'online'>) {
  if (!m.getLayer('st-road')) return
  const mode = o.mode === 'online' && !o.online ? 'osm' : o.mode
  const vis = (id: string, on: boolean) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
  const osm = mode === 'osm', mains = mode === 'mains', online = mode === 'online'
  for (const id of ['st-park', 'st-water', 'st-waterway', 'st-building', 'st-road-case', 'st-road', 'st-rail', 'st-road-label', 'st-place', 'st-poi']) vis(id, osm)
  vis('st-mains-case', mains); vis('st-mains', mains); vis('st-online', online); vis('st-bg', mode !== 'none')
  const name = o.lang === 'hi' ? ['coalesce', ['get', 'h'], ['get', 'n']] : ['coalesce', ['get', 'n'], ['get', 'h']]
  for (const id of ['st-road-label', 'st-place']) m.setLayoutProperty(id, 'text-field', name as any)
  m.setLayoutProperty('st-poi', 'text-field', ['concat', '◆ ', name] as any)
  return mode
}
export const streetLayerIds = IDS

/** Names of OSM streets near a point (for Find "nearby street" and the inspector). */
export function nearestStreets(s: any, p: [number, number], maxM = 60): { name: string; hi?: string; m: number; cls: string }[] {
  if (!s) return []
  const kx = 111320 * Math.cos(p[1] * Math.PI / 180), ky = 110540; const out = new Map<string, { name: string; hi?: string; m: number; cls: string }>()
  for (const f of s.roads.features) { if (!f.properties.n) continue; const c = f.geometry.coordinates
    for (let i = 1; i < c.length; i++) { const ax = (c[i - 1][0] - p[0]) * kx, ay = (c[i - 1][1] - p[1]) * ky, bx = (c[i][0] - p[0]) * kx, by = (c[i][1] - p[1]) * ky
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? -(ax * dx + ay * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(ax + t * dx, ay + t * dy)
      if (d <= maxM) { const cur = out.get(f.properties.n); if (!cur || d < cur.m) out.set(f.properties.n, { name: f.properties.n, hi: f.properties.h, m: Math.round(d), cls: f.properties.c }) } } }
  return [...out.values()].sort((a, b) => a.m - b.m).slice(0, 3)
}
/** Streets whose name contains q, with the middle point of their first segment (for Find). */
export function findStreets(s: any, q: string): { name: string; at: [number, number] }[] {
  if (!s || q.length < 2) return []; const ql = q.toLowerCase(); const seen = new Set<string>(); const out: { name: string; at: [number, number] }[] = []
  for (const f of s.roads.features) { const n = f.properties.n, h = f.properties.h; if (!n && !h) continue; if (!(n?.toLowerCase().includes(ql) || h?.includes(q))) continue; const key = n || h; if (seen.has(key)) continue; seen.add(key); const c = f.geometry.coordinates; out.push({ name: key, at: c[Math.floor(c.length / 2)] }) }
  return out.slice(0, 8)
}
