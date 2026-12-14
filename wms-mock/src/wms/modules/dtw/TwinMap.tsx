// Shared MapLibre map for the Digital Twin pages (WEB-DTW-02, 07, 09, 12). Same set-up as GisMap: Blob worker, no network
// basemap by default (the mock makes no network calls). Model values come from the precomputed run (twin.json).
import { useEffect, useRef, useState } from 'react'
import { BasemapPicker, useStreets } from '../ghm/BasemapPicker'
import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerSrc from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw'
if (!(globalThis as any).__wmsMlWorker) { (globalThis as any).__wmsMlWorker = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })); maplibregl.setWorkerUrl((globalThis as any).__wmsMlWorker) }

export type ColorBy = 'pressure' | 'diff' | 'leak' | 'flow' | 'none'
export interface TwinMapProps {
  gis: any; nodeVal?: Record<string, number | null>; pipeVal?: Record<string, number | null>; colorBy: ColorBy
  layers: Record<string, boolean>; sensors?: { tag: string; node?: string; link?: string; tank?: string; ok: boolean | null }[]
  marker?: { pipe?: string; label: string } | null; onPick?: (kind: string, props: any) => void; height?: number
  /** DMA chosen in the scope bar (e.g. 'DMA-03'): outlined and shaded on the map (UI review §5). */
  highlightDma?: string | null
}
const P_COL = ['interpolate', ['linear'], ['get', 'v'], 0, '#dc2626', 12, '#f97316', 21, '#eab308', 30, '#22c55e', 45, '#0e7490']
const D_COL = ['interpolate', ['linear'], ['get', 'v'], -6, '#b91c1c', -3, '#f97316', 0, '#e5e7eb', 3, '#60a5fa', 6, '#1d4ed8']
const L_COL = ['interpolate', ['linear'], ['get', 'v'], 0, '#a3e635', 0.4, '#facc15', 0.7, '#f97316', 0.9, '#b91c1c']
const F_COL = ['interpolate', ['linear'], ['get', 'v'], 0, '#cbd5e1', 2, '#60a5fa', 20, '#2563eb', 100, '#1e3a8a']

export function TwinMap({ gis, nodeVal, pipeVal, colorBy, layers, sensors = [], marker, onPick, height = 460, highlightDma = null }: TwinMapProps) {
  const box = useRef<HTMLDivElement>(null); const map = useRef<MLMap | null>(null); const pick = useRef(onPick); pick.current = onPick
  const [mapObj, setMapObj] = useState<MLMap | null>(null); const streets = useStreets(mapObj, !!mapObj, gis?.key || 'jhansi', gis?.pipes) // v1.4 §3.3
  const ready = (fn: (m: MLMap) => void) => { const m = map.current; if (!m) return; if ((m as any)._ready) fn(m); else m.once('wms-ready' as any, () => fn(m)) }
  useEffect(() => {
    if (!gis || !box.current) return
    const dark = document.documentElement.classList.contains('dark')
    const m = new maplibregl.Map({ container: box.current, attributionControl: { compact: true, customAttribution: 'Network: UMPESL WMS GIS delivery · EPANET 2.2, precomputed · Streets © OpenStreetMap contributors (ODbL)' },
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#18181b' : '#f4f4f5' } }] }, bounds: gis.bbox, fitBoundsOptions: { padding: 24 } })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right'); m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    m.on('load', () => {
      const src = (id: string, data: any) => m.addSource(id, { type: 'geojson', data, promoteId: 'id' })
      src('dmas', gis.dmas); src('pipes', gis.pipes); src('nodes', gis.nodes); src('valves', gis.valves); src('tanks', gis.tanks); src('sensors', { type: 'FeatureCollection', features: [] }); src('mark', { type: 'FeatureCollection', features: [] })
      m.addLayer({ id: 'dmas-hl', type: 'fill', source: 'dmas', filter: ['==', ['get', 'label'], '__none__'], paint: { 'fill-color': '#6366f1', 'fill-opacity': 0.12 } })
      m.addLayer({ id: 'dmas-hl-line', type: 'line', source: 'dmas', filter: ['==', ['get', 'label'], '__none__'], paint: { 'line-color': '#4338ca', 'line-width': 3.5 } })
      m.addLayer({ id: 'dmas-line', type: 'line', source: 'dmas', paint: { 'line-color': '#6366f1', 'line-width': 1.5, 'line-dasharray': [3, 2] } })
      m.addLayer({ id: 'dmas-label', type: 'symbol', source: 'dmas', filter: ['==', ['slice', ['get', 'label'], 0, 4], 'DMA-'], layout: { 'text-field': ['get', 'label'], 'text-size': 12 }, paint: { 'text-color': '#4338ca', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'pipes', type: 'line', source: 'pipes', paint: { 'line-color': '#64748b', 'line-width': ['interpolate', ['linear'], ['get', 'dia'], 100, 1.5, 350, 4] } })
      m.addLayer({ id: 'mark-line', type: 'line', source: 'mark', paint: { 'line-color': '#dc2626', 'line-width': 7, 'line-opacity': 0.8 } })
      m.addLayer({ id: 'nodes', type: 'circle', source: 'nodes', paint: { 'circle-radius': 3.5, 'circle-color': '#0f172a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 0.8 } })
      m.addLayer({ id: 'valves', type: 'circle', source: 'valves', paint: { 'circle-radius': 4.5, 'circle-color': '#7c3aed', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } })
      m.addLayer({ id: 'tanks', type: 'circle', source: 'tanks', paint: { 'circle-radius': 9, 'circle-color': '#0284c7', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      m.addLayer({ id: 'sensors', type: 'circle', source: 'sensors', paint: { 'circle-radius': 7, 'circle-color': ['case', ['==', ['get', 'ok'], 'bad'], '#dc2626', ['==', ['get', 'ok'], 'na'], '#94a3b8', '#16a34a'], 'circle-stroke-color': '#111', 'circle-stroke-width': 1.5 } })
      m.addLayer({ id: 'sensors-label', type: 'symbol', source: 'sensors', layout: { 'text-field': ['get', 'tag'], 'text-offset': [0, 1.3], 'text-size': 11 }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      for (const l of ['pipes', 'nodes', 'valves', 'tanks', 'sensors']) {
        m.on('click', l, (e: any) => { const f = e.features?.[0]; if (f) pick.current?.(l, f.properties) })
        m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer' }); m.on('mouseleave', l, () => { m.getCanvas().style.cursor = '' })
      }
      ;(m as any)._ready = true; (m as any).fire('wms-ready'); setMapObj(m)
    })
    map.current = m
    return () => { setMapObj(null); m.remove(); map.current = null }
  }, [gis])
  // values + colouring
  useEffect(() => ready(m => {
    const col = colorBy === 'diff' ? D_COL : colorBy === 'leak' ? L_COL : colorBy === 'flow' ? F_COL : P_COL
    const nodes = m.getSource('nodes') as GeoJSONSource; const pipes = m.getSource('pipes') as GeoJSONSource
    if (nodeVal && (colorBy === 'pressure' || colorBy === 'diff')) {
      nodes.setData({ ...gis.nodes, features: gis.nodes.features.map((f: any) => ({ ...f, properties: { ...f.properties, v: nodeVal[f.properties.id] ?? null } })) })
      m.setPaintProperty('nodes', 'circle-color', ['case', ['==', ['get', 'v'], null], '#94a3b8', col] as any); m.setPaintProperty('nodes', 'circle-radius', 4.5)
    } else { nodes.setData(gis.nodes); m.setPaintProperty('nodes', 'circle-color', '#0f172a'); m.setPaintProperty('nodes', 'circle-radius', 3) }
    if (pipeVal && (colorBy === 'leak' || colorBy === 'flow')) {
      pipes.setData({ ...gis.pipes, features: gis.pipes.features.map((f: any) => ({ ...f, properties: { ...f.properties, v: pipeVal[f.properties.id] ?? null } })) })
      m.setPaintProperty('pipes', 'line-color', ['case', ['==', ['get', 'v'], null], '#cbd5e1', col] as any)
    } else { pipes.setData(gis.pipes); m.setPaintProperty('pipes', 'line-color', '#64748b') }
  }), [gis, nodeVal, pipeVal, colorBy])
  useEffect(() => ready(m => { const f = ['==', ['get', 'label'], highlightDma || '__none__'] as any; for (const id of ['dmas-hl', 'dmas-hl-line']) if (m.getLayer(id)) m.setFilter(id, f) }), [highlightDma])
  useEffect(() => ready(m => { for (const [k, v] of Object.entries(layers)) for (const id of k === 'dmas' ? ['dmas-line', 'dmas-label'] : k === 'sensors' ? ['sensors', 'sensors-label'] : [k]) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none') }), [gis, layers])
  useEffect(() => ready(m => {
    const at = (s: { node?: string; link?: string; tank?: string }) => { if (s.node) return gis.nodes.features.find((f: any) => f.properties.id === s.node)?.geometry.coordinates; if (s.tank) return gis.tanks.features.find((f: any) => f.properties.id === s.tank)?.geometry.coordinates
      const v = gis.valves.features.find((f: any) => f.properties.id === s.link || f.properties.pipe === s.link); if (v) return v.geometry.coordinates; const p = gis.pipes.features.find((f: any) => f.properties.id === s.link); return p?.geometry.coordinates[0] }
    ;(m.getSource('sensors') as GeoJSONSource).setData({ type: 'FeatureCollection', features: sensors.map(s => ({ c: at(s), s })).filter(x => x.c).map(({ c, s }) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { tag: s.tag, ok: s.ok == null ? 'na' : s.ok ? 'ok' : 'bad' } })) } as any)
  }), [gis, JSON.stringify(sensors)])
  useEffect(() => ready(m => { const f = marker?.pipe ? gis.pipes.features.find((x: any) => x.properties.id === marker.pipe) : null; (m.getSource('mark') as GeoJSONSource).setData({ type: 'FeatureCollection', features: f ? [f] : [] }) }), [gis, marker?.pipe])
  return <div style={{ position: 'relative' }}><div ref={box} className="twin-map" style={{ height }} role="region" aria-label="Digital Twin network map" data-no-drawer />
    <div style={{ position: 'absolute', left: 8, bottom: 30, zIndex: 3 }}><BasemapPicker streets={streets} compact /></div></div>
}

export function ColorLegend({ by }: { by: ColorBy }) {
  const L: Record<string, [string, string][]> = { pressure: [['#dc2626', '< 12 m'], ['#eab308', '21 m (target)'], ['#22c55e', '30 m'], ['#0e7490', '45 m'], ['#94a3b8', 'no value']], diff: [['#b91c1c', 'live ≥ 6 m below model'], ['#e5e7eb', 'agree'], ['#1d4ed8', 'live ≥ 6 m above']], leak: [['#a3e635', 'low'], ['#facc15', 'medium'], ['#b91c1c', 'high']], flow: [['#cbd5e1', '< 2 L/s'], ['#2563eb', '20 L/s'], ['#1e3a8a', '100 L/s']], none: [] }
  return <div className="map-legend" aria-label="Colour legend">{L[by].map(([c, l]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div>
}
