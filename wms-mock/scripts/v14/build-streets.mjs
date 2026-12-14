// v1.4 §3.1 · Offline street map for the 5 pilot towns, from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0).
// Run once at build time; the output is committed and the mock never calls a map server.
//   core extent = GIS DMA network (ghm/data/<town>.json bbox) + 500 m: every road class, rail, water, parks, buildings
//                 (simplified), place names and reference POIs (schools, hospitals, places of worship, markets)
//   full extent = whole model incl. transmission mains (hyd/data/models.json bbox) + 500 m: main roads and rail only
// Geometry is simplified (Douglas–Peucker, 1.5 m; buildings 2 m) and rounded to 1e-5° (~1 m).
// Writes src/wms/modules/ghm/streets/<town>.json. Usage: node scripts/v14/build-streets.mjs [town …]
// Raw Overpass answers are cached in $STREETS_CACHE (default: the OS temp folder), never in the repository.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ROOT } from './sources.mjs'

const CACHE = process.env.STREETS_CACHE || path.join(os.tmpdir(), 'wms-streets-cache'); fs.mkdirSync(CACHE, { recursive: true })
const OUT = path.join(ROOT, 'src/wms/modules/ghm/streets'); fs.mkdirSync(OUT, { recursive: true })
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const UA = 'wms-mock-build/1.4 (one-off offline street layer for a clickable mock)'
const models = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/wms/modules/hyd/data/models.json'), 'utf8'))
const towns = process.argv.slice(2).length ? process.argv.slice(2) : ['jhansi', 'bareilly', 'lakhimpur', 'farrukhabad', 'etawah']
const sleep = ms => new Promise(r => setTimeout(r, ms))

function grow([w, s, e, n], m) { const dLat = m / 111320, dLon = m / (111320 * Math.cos((s + n) / 2 * Math.PI / 180)); return [w - dLon, s - dLat, e + dLon, n + dLat] }
const bb = b => `${b[1].toFixed(5)},${b[0].toFixed(5)},${b[3].toFixed(5)},${b[2].toFixed(5)}`
async function overpass(name, q) {
  const f = path.join(CACHE, name + '.json'); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'))
  for (let i = 0; i < 10; i++) {
    const url = ENDPOINTS[i % ENDPOINTS.length]
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) })
      const t = await r.text()
      if (r.ok && t.trimStart().startsWith('{')) { fs.writeFileSync(f, t); return JSON.parse(t) }
      console.error(name, url, r.status, 'retry')
    } catch (e) { console.error(name, url, String(e), 'retry') }
    await sleep(5000 * (i + 1))
  }
  throw new Error('Overpass did not answer for ' + name)
}
// Douglas–Peucker in local metres
function simplify(pts, tolM) {
  if (pts.length < 3) return pts
  const lat0 = pts[0][1] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540
  const P = pts.map(p => [p[0] * kx, p[1] * ky]); const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
  const st = [[0, pts.length - 1]]
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [x1, y1] = P[a], [x2, y2] = P[b]; const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) { const [x, y] = P[i]; let t = L ? ((x - x1) * dx + (y - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(x - x1 - t * dx, y - y1 - t * dy); if (d > md) { md = d; mi = i } }
    if (md > tolM && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]) } }
  return pts.filter((_, i) => keep[i])
}
const r5 = v => Math.round(v * 1e5) / 1e5
const line = (geom, tol) => simplify(geom.map(g => [g.lon, g.lat]), tol).map(p => [r5(p[0]), r5(p[1])])
const fc = features => ({ type: 'FeatureCollection', features })
const ROAD_RANK = { motorway: 1, trunk: 1, primary: 2, secondary: 3, tertiary: 4, unclassified: 5, residential: 5, living_street: 6, service: 7, track: 8, pedestrian: 8, footway: 9, path: 9, steps: 9, cycleway: 9 }
const roadClass = h => (h || '').replace(/_link$/, '')

for (const town of towns) {
  const gis = JSON.parse(fs.readFileSync(path.join(ROOT, `src/wms/modules/ghm/data/${town}.json`), 'utf8'))
  const mod = models.find(m => m.town === town && m.approved)
  const core = grow(gis.bbox, 500); const full = grow([Math.min(mod.bbox[0], gis.bbox[0]), Math.min(mod.bbox[1], gis.bbox[1]), Math.max(mod.bbox[2], gis.bbox[2]), Math.max(mod.bbox[3], gis.bbox[3])], 500)
  const C = bb(core), F = bb(full)
  const a = await overpass(`${town}-core`, `[out:json][timeout:180];(
    way["highway"]["highway"!~"proposed|construction|platform|corridor|elevator|bus_stop"](${C});
    way["railway"~"^(rail|light_rail|narrow_gauge)$"](${C});
    way["waterway"~"^(river|stream|canal|drain)$"](${C});
    way["natural"="water"](${C}); way["landuse"~"^(reservoir|basin)$"](${C}); way["water"](${C});
    way["leisure"~"^(park|garden|playground|stadium|pitch)$"](${C}); way["landuse"~"^(grass|recreation_ground|cemetery|village_green)$"](${C});
    way["building"](${C});
    node["place"~"^(city|town|suburb|neighbourhood|village|hamlet|quarter|locality)$"](${C});
    nwr["amenity"~"^(school|college|university|hospital|clinic|marketplace|place_of_worship|police|fire_station|bus_station)$"](${C});
    nwr["railway"="station"](${C});
  );out geom qt;`)
  const b = full.join() === core.join() ? { elements: [] } : await overpass(`${town}-full`, `[out:json][timeout:180];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](${F});way["railway"="rail"](${F});node["place"~"^(city|town|suburb|village)$"](${F}););out geom qt;`)
  const seen = new Set(); const roads = [], rail = [], waterways = [], water = [], parks = [], buildings = [], places = []
  const center = el => el.type === 'node' ? [el.lon, el.lat] : el.geometry ? [el.geometry.reduce((t, g) => t + g.lon, 0) / el.geometry.length, el.geometry.reduce((t, g) => t + g.lat, 0) / el.geometry.length] : el.bounds ? [(el.bounds.minlon + el.bounds.maxlon) / 2, (el.bounds.minlat + el.bounds.maxlat) / 2] : null
  for (const el of [...a.elements, ...b.elements]) {
    const id = el.type + el.id; if (seen.has(id)) continue; seen.add(id); const t = el.tags || {}
    const n = t.name || t['name:en'] || '', h = t['name:hi'] || ''
    if (el.type === 'way' && el.geometry?.length >= 2) {
      const closed = el.geometry.length > 3 && el.geometry[0].lat === el.geometry.at(-1).lat && el.geometry[0].lon === el.geometry.at(-1).lon
      if (t.highway) { const c = roadClass(t.highway); roads.push({ type: 'Feature', properties: { c, r: ROAD_RANK[c] || 7, ...(n && { n }), ...(h && { h }), ...(t.oneway === 'yes' && { o: 1 }) }, geometry: { type: 'LineString', coordinates: line(el.geometry, 1.5) } }); continue }
      if (t.railway) { rail.push({ type: 'Feature', properties: { ...(n && { n }) }, geometry: { type: 'LineString', coordinates: line(el.geometry, 1.5) } }); continue }
      if (t.waterway) { waterways.push({ type: 'Feature', properties: { c: t.waterway, ...(n && { n }), ...(h && { h }) }, geometry: { type: 'LineString', coordinates: line(el.geometry, 1.5) } }); continue }
      if (closed && t.building) { const ring = line(el.geometry, 2); if (ring.length >= 4) buildings.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }) }
      else if (closed && (t.natural === 'water' || t.water || /reservoir|basin/.test(t.landuse || ''))) water.push({ type: 'Feature', properties: { ...(n && { n }) }, geometry: { type: 'Polygon', coordinates: [line(el.geometry, 1.5)] } })
      else if (closed && (t.leisure || t.landuse)) parks.push({ type: 'Feature', properties: { c: t.leisure || t.landuse, ...(n && { n }) }, geometry: { type: 'Polygon', coordinates: [line(el.geometry, 1.5)] } })
    }
    if ((t.place || t.amenity || t.railway === 'station') && n) { const p = center(el); if (p) places.push({ type: 'Feature', properties: { k: t.place || (t.railway === 'station' ? 'station' : t.amenity), n, ...(h && { h }), ...(t.religion && { g: t.religion }) }, geometry: { type: 'Point', coordinates: [r5(p[0]), r5(p[1])] } }) }
  }
  roads.sort((x, y) => y.properties.r - x.properties.r)
  const out = { source: 'OpenStreetMap', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', fetched: a.osm3s?.timestamp_osm_base || null, core: core.map(r5), full: full.map(r5),
    roads: fc(roads), rail: fc(rail), waterways: fc(waterways), water: fc(water), parks: fc(parks), buildings: fc(buildings), places: fc(places) }
  const file = path.join(OUT, `${town}.json`); fs.writeFileSync(file, JSON.stringify(out))
  const named = roads.filter(r => r.properties.n).length, hindi = roads.filter(r => r.properties.h).length
  console.log(town, { roads: roads.length, named, hindi, rail: rail.length, waterways: waterways.length, water: water.length, parks: parks.length, buildings: buildings.length, places: places.length, kb: Math.round(fs.statSync(file).size / 1024), osm: out.fetched })
}
