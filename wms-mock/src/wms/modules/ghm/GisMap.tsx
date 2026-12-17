// WEB-M4-01 GIS map · M4-04 feature panel · M4-09 source-to-end trace · M4-10 valve isolation · M4-12 simulation results
// · M4-16 pressure heatmap. MapLibre GL (BSD-3) on the WMS GIS delivery (folder 9, reprojected 32644 → 4326 at build time by
// scripts/v13/build-gis.py); model values are EPANET 2.2 results precomputed with epanet-js and always labelled "modelled".
// v1.3: layer tree with the delivered layers, attribute table, inspector labels from fields.ts, 3D view (pitch + extrusion), no online tiles.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// The worker is self-contained; serving it from a Blob URL works in dev, the static build, the single file opened
// from file:// and a sandboxed iframe alike (no separate worker file to resolve).
import workerSrc from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw'
if (!(globalThis as any).__wmsMlWorker) { (globalThis as any).__wmsMlWorker = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })); maplibregl.setWorkerUrl((globalThis as any).__wmsMlWorker) }
import { Button, toast } from '@medusajs/ui'
import { Page, Status, Loading } from '../shr/kit'
import { useSession } from '../../auth/session'
import { useUi } from '../../lib/ui-state'
import { useLive, LiveValue } from '../stlm/live'
import { Link, useNavigate } from 'react-router-dom'
import { getDB } from '@mock/db'
import { m2Route } from '../../spec/registry'
import type { Screen } from '../../spec/registry'

const TOWN: Record<string, string> = { ulb_jhs: 'jhansi', ulb_brl: 'bareilly', ulb_lkp: 'lakhimpur', ulb_fkb: 'farrukhabad', ulb_etw: 'etawah' }
const TOWN_OK = new Set(Object.values(TOWN))
const LOADERS: Record<string, () => Promise<any>> = { jhansi: () => import('./data/jhansi.json'), bareilly: () => import('./data/bareilly.json'), lakhimpur: () => import('./data/lakhimpur.json'), farrukhabad: () => import('./data/farrukhabad.json'), etawah: () => import('./data/etawah.json') }
// v1.3 §7: every delivered model is solved at build time (scripts/v13/run-models.mjs, epanet-js); "with 10 % length" is the approved variant.
const MODELS: Record<string, () => Promise<any>> = { jhansi: () => import('./data/jhansi.model.json'), bareilly: () => import('./data/bareilly.model.json'), lakhimpur: () => import('./data/lakhimpur.model.json'), farrukhabad: () => import('./data/farrukhabad.model.json'), etawah: () => import('./data/etawah.model.json') }
import { GIS_FIELDS } from './fields'
const COVER_DEPTH_M = 1.0 // V13-Q9: not in the delivered data – assumed
import INDEX from './data/index.json'
import { EpsDrawer, EPS_ROLES } from './EpsRun'
// v1.3 update from the Voltas-main PoC (MIT): style by attribute, map filter, GIS data checks, up/downstream trace,
// hover tips, service connections, flow arrows, DMA details, print sheet. Pure logic in gisTools.ts, panels in GisPanels.tsx.
import { buildGraph, trace as traceNet, pathToSource, traceStart, auditGis, applyFilter, bandsFor, colourOf, valueOf, THEMES, connLines, flowArrows, svgMap, EMPTY_FILTER, filterActive, normMat } from './gisTools'
import type { ThemeKey, Filter, Check, Issue } from './gisTools'
import { ThemePanel, FilterPanel, QaPanel, TraceTool, DmaCard, PrintSheet, Legend } from './GisPanels'
// v1.4 §3.3: the same offline street map as the Model map; "Show in hydraulic model" keeps the place and zoom.
import { BasemapPicker, useStreets } from './BasemapPicker'
import { viewParam, readView } from '../hyd/view'

// M4-18: flow unit for display. Model results are in L/s; m³/h is the default shown to users.
export const FLOW_UNITS = [['m3h', 'm³/h', 3.6], ['ls', 'L/s', 1], ['lmin', 'L/min', 60], ['mld', 'ML/day', 0.0864]] as const
export type FlowUnit = typeof FLOW_UNITS[number][0]
export function fmtFlow(ls: number | undefined, u: FlowUnit) { if (ls === undefined || ls === null || isNaN(+ls)) return '—'; const d = FLOW_UNITS.find(x => x[0] === u) || FLOW_UNITS[0]; const v = +ls * d[2]; return `${v.toLocaleString('en-IN', { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 1 })} ${d[1]}` }
const GIS_VER = 'v7', MODEL_VER = 'v7'
type Mode = 'map' | 'trace' | 'isolate' | 'sim' | 'heat'
const MODE_OF: Record<string, Mode> = { 'WEB-M4-09': 'trace', 'WEB-M4-10': 'isolate', 'WEB-M4-12': 'sim', 'WEB-M4-16': 'heat' }
const DIA_COL = ['interpolate', ['linear'], ['get', 'dia'], 100, '#60a5fa', 200, '#2563eb', 300, '#1e3a8a']
const P_COL = ['interpolate', ['linear'], ['get', 'p'], 0, '#dc2626', 12, '#f97316', 21, '#eab308', 30, '#22c55e', 45, '#0e7490']

export function GisMap({ screen }: { screen: Screen }) {
  const { scope, user } = useSession(); const ui = useUi(); const nav = useNavigate()
  // M4-08 filter by DMA / Sub-DMA; follows the scope bar when the picked area exists in the delivered GIS.
  const scopeArea = (() => { const n = getDB().org.find(x => x.id === (scope.sub || scope.dma)); if (!n) return ''; return n.kind === 'sub_dma' ? 'Sub-DMA' + n.code.replace('SDMA-', '') : n.code })()
  const [area, setArea] = useState(scopeArea)
  useEffect(() => setArea(scopeArea), [scopeArea]); const town = (() => { const t = new URLSearchParams(location.search).get('town'); return t && TOWN_OK.has(t) ? t : TOWN[scope.ulb || 'ulb_jhs'] || 'jhansi' })()
  const info = (INDEX as any[]).find(x => x.key === town)
  const [g, setG] = useState<any>(null); const [model, setModel] = useState<any>(null); const [mode, setMode] = useState<Mode>(MODE_OF[screen.id] || 'map')
  const [sel, setSel] = useState<{ layer: string; props: any } | null>(null); const [peak, setPeak] = useState(false)
  const [lay, setLay] = useState({ conn: false, boundary: true, dmas: true, pipes: true, nodes: false, valves: true, consumers: screen.id === 'WEB-M4-04', tanks: true, plants: true, pumps: true, scada: true })
  const [three, setThree] = useState(() => new URLSearchParams(location.search).get('view') === '3d'); const [tbl, setTbl] = useState<{ layer: string; q: string } | null>(null)
  const [result, setResult] = useState<any>(null); const [eps, setEps] = useState(false)
  const [tab, setTab] = useState<'layers' | 'style' | 'filter' | 'qa'>(() => (new URLSearchParams(location.search).get('panel') as any) || 'layers')
  const [theme, setTheme] = useState<ThemeKey | ''>(''); const [method, setMethod] = useState<'count' | 'interval'>('count')
  const [flt, setFlt] = useState<Filter>(EMPTY_FILTER); const [dir, setDir] = useState<'down' | 'up'>('down'); const [note, setNote] = useState('')
  const [sheet, setSheet] = useState<{ img: string; groundW: number } | null>(null)
  const [unit, setUnitS] = useState<FlowUnit>(() => (localStorage.getItem('wms-gis-flow-unit') as FlowUnit) || 'm3h')
  const setUnit = (u: FlowUnit) => { setUnitS(u); localStorage.setItem('wms-gis-flow-unit', u) }
  // M4-01/M4-25: one network at a time – the approved hydraulic model or the actual (as-built) GIS. Neither overwrites the other.
  const [net, setNet] = useState<'approved' | 'actual'>(() => new URLSearchParams(location.search).get('net') === 'actual' ? 'actual' : 'approved')
  const served = useMemo(() => { const m = new Map<string, number>(); if (g) for (const f of g.consumers.features as any[]) { const k = f.properties.pipe; if (k) m.set(k, (m.get(k) || 0) + 1) } return m }, [g])
  const box = useRef<HTMLDivElement>(null); const map = useRef<MLMap | null>(null); const [mapObj, setMapObj] = useState<MLMap | null>(null)
  const streets = useStreets(mapObj, !!mapObj, town, g?.pipes)
  const { data: live } = useLive('OHT7')
  useEffect(() => { setG(null); setModel(null); setResult(null); LOADERS[town]().then(m => setG(m.default || m)); (MODELS[town]?.() || Promise.resolve(null)).then(m => setModel(m ? (m.default || m) : null)) }, [town])

  // graph for traces: node → [pipe, other node]
  const graph = useMemo(() => g ? buildGraph(g) : null, [g])
  const pres = model ? (peak ? model.peak : model.base) : null
  const themeDef = THEMES.find(t => t.key === theme)
  const bands = useMemo(() => themeDef && g ? bandsFor(themeDef, g[themeDef.on].features, pres, method) : [], [themeDef, g, pres, method])
  const matched = useMemo(() => g && filterActive(flt) ? applyFilter(g, flt, pres) : null, [g, flt, pres])
  const checks = useMemo<Check[]>(() => g ? auditGis(g) : [], [g])

  useEffect(() => {
    if (!g || !box.current) return
    const dark = document.documentElement.classList.contains('dark')
    const view = readView()
    const m = new maplibregl.Map({ container: box.current, attributionControl: { compact: true, customAttribution: 'Network: UMPESL WMS GIS delivery · Model: EPANET 2.2 (epanet-js) · Streets © OpenStreetMap contributors (ODbL)' },
      style: { version: 8, sources: {}, // v1.3: no online tiles (open source, offline)
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#18181b' : '#f4f4f5' } }] }, maxPitch: 70,
      ...(view ? { center: view.c, zoom: view.z } : { bounds: g.bbox, fitBoundsOptions: { padding: 30 } }) })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right'); m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    m.on('load', () => {
      const src = (id: string, data: any) => m.addSource(id, { type: 'geojson', data, promoteId: 'id' })
      const EMPTY = { type: 'FeatureCollection', features: [] }
      src('boundary', g.boundary || EMPTY); src('scada', g.scada || EMPTY); src('pumps', g.pumps || EMPTY); src('dma3d', g.dma_polygons || EMPTY)
      src('tank3d', { type: 'FeatureCollection', features: (g.tanks.features as any[]).map(f => { const [x, y] = f.geometry.coordinates; const r = 0.00012 * Math.max(1, (f.properties.dia || 15) / 15); return { type: 'Feature', properties: { ...f.properties, h: (f.properties.max_level || 5) * 6 + 12 }, geometry: { type: 'Polygon', coordinates: [[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]] } } }) })
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'gis-tip', offset: 10 })
      src('dmas', g.dmas); src('pipes', g.pipes); src('nodes', g.nodes); src('valves', g.valves); src('consumers', g.consumers); src('tanks', g.tanks)
      // M4-36: treatment plants as their own layer. The delivered GIS has no WTP geometry, so the point is placed at the
      // network inlet (first tank) with "position indicative" in its details; the link opens the M2 plant view.
      const t0 = g.tanks.features[0]?.geometry.coordinates || g.center
      src('plants', { type: 'FeatureCollection', features: g.wtp?.features?.length ? g.wtp.features.map((f: any) => ({ ...f, properties: { ...f.properties, id: f.properties.id, name: f.properties.name.replace(/_/g, ' '), capacity: '—', real: true } })) : g.ulb_id === 'ulb_jhs' ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [t0[0] - 0.004, t0[1] + 0.006] }, properties: { id: 'WTP-JHS', name: 'Jhansi WTP 225 MLD', capacity: '225 MLD', indicative: true } }] : [] })
      src('hl', { type: 'FeatureCollection', features: [] }); src('heat', { type: 'FeatureCollection', features: [] })
      src('conn', connLines(g)); src('arrows', { type: 'FeatureCollection', features: [] })
      { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d')!; x.fillStyle = '#0f172a'; x.beginPath(); x.moveTo(8, 1); x.lineTo(14, 14); x.lineTo(8, 10); x.lineTo(2, 14); x.closePath(); x.fill()
        m.addImage('flow-arrow', x.getImageData(0, 0, 16, 16)) }
      m.addLayer({ id: 'boundary', type: 'line', source: 'boundary', paint: { 'line-color': '#475569', 'line-width': 1.5, 'line-dasharray': [6, 3] } })
      // 3D (v1.3 §7): DMAs extruded by mean modelled pressure (m × 4), tanks by height. Hidden until "Show 3D".
      m.addLayer({ id: 'dma3d', type: 'fill-extrusion', source: 'dma3d', layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'p_mean'], 20], 10, '#f97316', 21, '#eab308', 30, '#22c55e'], 'fill-extrusion-height': ['*', ['coalesce', ['get', 'p_mean'], 20], 4], 'fill-extrusion-opacity': 0.35 } })
      m.addLayer({ id: 'tank3d', type: 'fill-extrusion', source: 'tank3d', layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': '#0284c7', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.9 } })
      m.addLayer({ id: 'dmas-fill', type: 'fill', source: 'dmas', filter: ['==', ['slice', ['get', 'label'], 0, 4], 'DMA-'], paint: { 'fill-color': '#6366f1', 'fill-opacity': 0.05 } })
      m.addLayer({ id: 'dmas-line', type: 'line', source: 'dmas', paint: { 'line-color': '#6366f1', 'line-width': ['case', ['==', ['slice', ['get', 'label'], 0, 4], 'Sub-'], 1, 2], 'line-dasharray': [3, 2] } })
      m.addLayer({ id: 'dmas-label', type: 'symbol', source: 'dmas', filter: ['==', ['slice', ['get', 'label'], 0, 4], 'DMA-'], layout: { 'text-field': ['get', 'label'], 'text-size': 12 }, paint: { 'text-color': '#4338ca', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['interpolate', ['linear'], ['get', 'w'], 0, 0, 1, 1], 'heatmap-radius': 28, 'heatmap-opacity': 0.75,
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.3, '#fde68a', 0.6, '#f97316', 1, '#b91c1c'] } })
      m.addLayer({ id: 'pipes', type: 'line', source: 'pipes', paint: { 'line-color': DIA_COL as any, 'line-width': ['interpolate', ['linear'], ['get', 'dia'], 100, 1.5, 350, 4] } })
      m.addLayer({ id: 'arrows', type: 'symbol', source: 'arrows', minzoom: 14, layout: { visibility: 'none', 'icon-image': 'flow-arrow', 'icon-size': 0.7, 'icon-rotate': ['get', 'brg'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true } })
      m.addLayer({ id: 'conn', type: 'line', source: 'conn', minzoom: 14, layout: { visibility: 'none' }, paint: { 'line-color': ['case', ['get', 'guessed'], '#f59e0b', '#94a3b8'], 'line-width': 1, 'line-dasharray': ['case', ['get', 'guessed'], ['literal', [2, 2]], ['literal', [1, 0]]] } })
      m.addLayer({ id: 'hl-line', type: 'line', source: 'hl', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['coalesce', ['get', 'c'], '#f59e0b'], 'line-width': 6, 'line-opacity': 0.85 } })
      m.addLayer({ id: 'consumers', type: 'circle', source: 'consumers', minzoom: 15, paint: { 'circle-radius': 2.5, 'circle-color': '#64748b' } })
      m.addLayer({ id: 'nodes', type: 'circle', source: 'nodes', paint: { 'circle-radius': 3, 'circle-color': pres ? '#000' : '#0f172a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } })
      m.addLayer({ id: 'valves', type: 'circle', source: 'valves', paint: { 'circle-radius': 5, 'circle-color': ['match', ['get', 'kind'], 'Isolation', '#0d9488', 'Scour', '#a16207', '#7c3aed'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } })
      m.addLayer({ id: 'pumps', type: 'circle', source: 'pumps', paint: { 'circle-radius': 6, 'circle-color': '#be185d', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } })
      m.addLayer({ id: 'scada', type: 'circle', source: 'scada', paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#0f766e', 'circle-stroke-width': 2.5 } })
      m.addLayer({ id: 'scada-label', type: 'symbol', source: 'scada', minzoom: 15, layout: { 'text-field': ['get', 'id'], 'text-offset': [0, 1.2], 'text-size': 10 }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'tanks', type: 'circle', source: 'tanks', paint: { 'circle-radius': 9, 'circle-color': '#0284c7', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      m.addLayer({ id: 'tanks-label', type: 'symbol', source: 'tanks', layout: { 'text-field': ['get', 'id'], 'text-offset': [0, 1.4], 'text-size': 11 }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'plants', type: 'circle', source: 'plants', paint: { 'circle-radius': 11, 'circle-color': '#15803d', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      m.addLayer({ id: 'plants-label', type: 'symbol', source: 'plants', layout: { 'text-field': ['get', 'name'], 'text-offset': [0, 1.5], 'text-size': 11 }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'hl-pt', type: 'circle', source: 'hl', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 8, 'circle-color': ['coalesce', ['get', 'c'], '#f59e0b'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      for (const l of ['pipes', 'nodes', 'valves', 'consumers', 'tanks', 'plants', 'pumps', 'scada']) {
        m.on('click', l, (e: any) => { const f = e.features?.[0]; if (f) setSel({ layer: l, props: f.properties }) })
        m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer' }); m.on('mouseleave', l, () => { m.getCanvas().style.cursor = ''; tip.remove() })
        m.on('mousemove', l, (e: any) => { const f = e.features?.[0]; if (f) tip.setLngLat(e.lngLat).setHTML(tipHtml(l, f.properties)).addTo(m) })
      }
      // DMA click (only where no network feature is under the pointer) opens the DMA card.
      m.on('click', 'dmas-fill', (e: any) => { if (m.queryRenderedFeatures(e.point, { layers: ['pipes', 'nodes', 'valves', 'consumers', 'tanks', 'plants', 'pumps', 'scada'].filter(id => m.getLayoutProperty(id, 'visibility') !== 'none') }).length) return
        const f = e.features?.[0]; if (f) setSel({ layer: 'dmas', props: f.properties }) })
      if (screen.id === 'WEB-M4-04') setSel({ layer: 'pipes', props: g.pipes.features[37].properties })
      if (screen.id === 'WEB-M4-09') setSel({ layer: 'tanks', props: g.tanks.features[0]?.properties })
      if (screen.id === 'WEB-M4-10') setSel({ layer: 'pipes', props: g.pipes.features.find((f: any) => f.properties.id === 'P-118')?.properties || g.pipes.features[0].properties })
      ;(m as any)._ready = true; (m as any).fire('wms-ready'); setMapObj(m)
    })
    map.current = m
    return () => { setMapObj(null); m.remove(); map.current = null }
  }, [g])

  const whenReady = (fn: (m: MLMap) => void) => { const m = map.current; if (!m) return; if ((m as any)._ready) fn(m); else m.once('wms-ready' as any, () => fn(m)) }
  useEffect(() => whenReady(m => { for (const [k, v] of Object.entries(lay)) for (const id of k === 'dmas' ? ['dmas-fill', 'dmas-line', 'dmas-label'] : k === 'tanks' ? ['tanks', 'tanks-label'] : k === 'plants' ? ['plants', 'plants-label'] : k === 'scada' ? ['scada', 'scada-label'] : [k]) m.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none') }), [lay, g])
  // v1.3 §7 3D: pitch the camera and extrude DMAs (mean modelled pressure) and tanks; labelled as modelled.
  useEffect(() => whenReady(m => {
    if (three && g?.dma_polygons && pres) { const by: Record<string, number[]> = {}; for (const f of g.nodes.features) { const d = f.properties.dma, v = pres.pressure[f.properties.id]; if (d && typeof v === 'number') (by[d] ||= []).push(v) }
      (m.getSource('dma3d') as GeoJSONSource).setData({ ...g.dma_polygons, features: g.dma_polygons.features.map((f: any) => { const a = by[f.properties.label] || []; return { ...f, properties: { ...f.properties, p_mean: a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null } } }) }) }
    for (const id of ['dma3d', 'tank3d']) m.setLayoutProperty(id, 'visibility', three ? 'visible' : 'none')
    m.easeTo({ pitch: three ? 55 : 0, bearing: three ? -20 : 0, duration: 600 })
  }), [three, g, pres])
  const keepView = useRef(!!readView()) // v1.4: a ?c= view from the Model map wins over the first whole-network / DMA fit
  useEffect(() => whenReady(m => { if (!g) return; const f = (g.dmas.features as any[]).find(x => x.properties.label === area)
    if (!f) { if (keepView.current) keepView.current = false; else m.fitBounds(g.bbox, { padding: 30 }); m.setPaintProperty('dmas-fill', 'fill-opacity', 0.05); return }
    keepView.current = false
    const pts: number[][] = JSON.stringify(f.geometry.coordinates).match(/-?\d+\.\d+,-?\d+\.\d+/g)!.map(p => p.split(',').map(Number))
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); m.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: 40 })
    const hl = m.getSource('hl') as GeoJSONSource; hl.setData({ type: 'FeatureCollection', features: [{ ...f, geometry: { type: 'LineString', coordinates: f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0] }, properties: { c: '#6366f1' } }] } as any) }), [area, g])
  // colour pipes / nodes by modelled values in sim + heat modes
  useEffect(() => whenReady(m => {
    const nodesSrc = m.getSource('nodes') as GeoJSONSource; const heat = m.getSource('heat') as GeoJSONSource
    if ((mode === 'sim' || mode === 'heat') && pres) {
      nodesSrc.setData({ ...g.nodes, features: g.nodes.features.map((f: any) => ({ ...f, properties: { ...f.properties, p: pres.pressure[f.properties.id] ?? null } })) })
      m.setPaintProperty('nodes', 'circle-color', ['case', ['==', ['get', 'p'], null], '#94a3b8', P_COL] as any); m.setPaintProperty('nodes', 'circle-radius', 4.5); m.setLayoutProperty('nodes', 'visibility', 'visible')
      heat.setData({ type: 'FeatureCollection', features: g.nodes.features.map((f: any) => ({ ...f, properties: { w: Math.max(0, Math.min(1, (21 - (pres.pressure[f.properties.id] ?? 21)) / 21)) } })) })
      m.setLayoutProperty('heat', 'visibility', mode === 'heat' ? 'visible' : 'none')
    } else { nodesSrc.setData(g.nodes); m.setPaintProperty('nodes', 'circle-color', '#0f172a'); m.setPaintProperty('nodes', 'circle-radius', 3); m.setLayoutProperty('heat', 'visibility', 'none'); m.setLayoutProperty('nodes', 'visibility', lay.nodes ? 'visible' : 'none') }
  }), [mode, pres, g, theme])
  // Style by attribute: a match expression on id, from the same bands as the legend.
  useEffect(() => whenReady(m => { if (!g) return
    if (!themeDef) { m.setPaintProperty('pipes', 'line-color', DIA_COL as any); return }
    const pairs: any[] = []; for (const f of g[themeDef.on].features) { pairs.push(f.properties.id, colourOf(bands, themeDef, valueOf(themeDef, f.properties, pres))) }
    const expr: any = pairs.length ? ['match', ['get', 'id'], ...pairs, '#94a3b8'] : '#94a3b8'
    if (themeDef.on === 'pipes') m.setPaintProperty('pipes', 'line-color', expr)
    else { m.setPaintProperty('pipes', 'line-color', '#cbd5e1'); m.setPaintProperty('nodes', 'circle-color', expr); m.setPaintProperty('nodes', 'circle-radius', 4); m.setLayoutProperty('nodes', 'visibility', 'visible') }
  }), [themeDef, bands, g, pres, mode])
  // Map filter (M4-08): hide what does not match; the panel says "n of N".
  useEffect(() => whenReady(m => { const f = (ids?: Set<string>) => ids ? ['in', ['get', 'id'], ['literal', [...ids]]] as any : null
    m.setFilter('pipes', f(matched?.pipes)); m.setFilter('nodes', f(matched?.nodes)); m.setFilter('arrows', f(matched?.pipes)) }), [matched])
  // Flow arrows from the model run shown (sim / heat modes only).
  useEffect(() => whenReady(m => { const on = (mode === 'sim' || mode === 'heat') && !!pres
    ;(m.getSource('arrows') as GeoJSONSource).setData(on ? flowArrows(g, pres) : { type: 'FeatureCollection', features: [] }); m.setLayoutProperty('arrows', 'visibility', on ? 'visible' : 'none') }), [mode, pres, g])

  const highlight = (pipes: string[], pts: any[] = [], c = '#f59e0b') => (hlRef.current = { pipes: new Set(pipes), pts: pts.map((f: any) => f.geometry?.coordinates).filter(Boolean), c }, whenReady(m => (m.getSource('hl') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [...g.pipes.features.filter((f: any) => pipes.includes(f.properties.id)).map((f: any) => ({ ...f, properties: { c } })), ...pts] })))
  const runTrace = () => {
    if (!graph) return; if (!sel) return toast.info('Select a feature on the map first')
    const st = traceStart(g, graph, sel.layer, sel.props); if (!st.node || !graph.has(st.node)) { setNote(''); return toast.error('This feature is not connected to the network', { description: 'Pick a pipe, node, tank, valve, pump or service point.' }) }
    setNote(st.note || ''); const r = traceNet(g, graph, st.node, dir, pres)
    const cons = g.consumers.features.filter((c: any) => r.pipes.has(c.properties.pipe) || r.nodes.has(c.properties.node)).length
    highlight([...r.pipes], [], dir === 'down' ? '#f59e0b' : '#7c3aed')
    setResult({ kind: 'trace', dir, directional: r.directional, pipes: r.pipes.size, nodes: r.nodes.size, consumers: cons, from: st.node, len: Math.round(g.pipes.features.filter((f: any) => r.pipes.has(f.properties.id)).reduce((a: number, f: any) => a + f.properties.len, 0)) })
  }
  const runSource = () => {
    if (!graph) return; if (!sel) return toast.info('Select a feature on the map first')
    const st = traceStart(g, graph, sel.layer, sel.props); if (!st.node) return toast.error('This feature is not connected to the network')
    const r = pathToSource(g, graph, st.node); if (!r) return toast.error('No tank or source can be reached from here')
    setNote(st.note || ''); highlight(r.pipes, [], '#0891b2'); setResult({ kind: 'source', from: st.node, to: r.to, pipes: r.pipes.length, len: r.len })
  }
  const showIssues = (c: Check, i?: Issue) => {
    const list = i ? [i] : c.issues; const pipeIds = list.filter(x => g.pipes.features.some((f: any) => f.properties.id === x.id)).map(x => x.id)
    highlight(pipeIds, list.filter(x => x.coord && !pipeIds.includes(x.id)).map(x => ({ type: 'Feature', geometry: { type: 'Point', coordinates: x.coord }, properties: { c: '#d97706' } })), '#d97706')
    const pts = list.map(x => x.coord).filter(Boolean) as [number, number][]
    if (pts.length && map.current) { if (pts.length === 1) map.current.flyTo({ center: pts[0], zoom: 17 }); else { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); map.current.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: 40, maxZoom: 17 }) } }
  }
  const hlRef = useRef<{ pipes: Set<string>; pts: [number, number][]; c: string } | undefined>(undefined)
  const openPrint = () => whenReady(m => {
    const bb = m.getBounds(); const diaBands = bandsFor(THEMES[0], g.pipes.features, pres)
    const vis = (layer: string, p: any) => { const k = layer === 'wtp' ? 'plants' : layer; if ((lay as any)[k] === false) return false
      if (matched && layer === 'pipes') return matched.pipes.has(p.id); if (matched && layer === 'nodes') return matched.nodes.has(p.id); return true }
    const pipeCol = (p: any) => themeDef?.on === 'pipes' ? colourOf(bands, themeDef, valueOf(themeDef, p, pres)) : themeDef ? '#cbd5e1' : colourOf(diaBands, THEMES[0], p.dia)
    const nodeCol = themeDef?.on === 'nodes' ? (p: any) => colourOf(bands, themeDef, valueOf(themeDef, p, pres)) : (mode === 'sim' || mode === 'heat') && pres ? (p: any) => colourOf(bandsFor(THEMES[10], g.nodes.features, pres), THEMES[10], pres.pressure[p.id]) : undefined
    const [bw, bs, be, bn] = g.bbox as number[]; const all = bb.getWest() <= bw && bb.getSouth() <= bs && bb.getEast() >= be && bb.getNorth() >= bn
    const px = (be - bw) * 0.04, py = (bn - bs) * 0.04 // whole network in view: print the network, not the (maybe narrow) window
    const r = svgMap(g, all ? [bw - px, bs - py, be + px, bn + py] : [bb.getWest(), bb.getSouth(), bb.getEast(), bb.getNorth()], { pipe: pipeCol, node: nodeCol, visible: vis, hl: hlRef.current })
    setSheet({ img: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(r.svg), groundW: r.groundW }) })
  const runIsolate = () => {
    // M4-32: start from a picked valve (its pipe) or a picked pipe.
    const start = sel?.layer === 'valves' && sel.props.pipe ? g.pipes.features.find((f: any) => f.properties.id === sel.props.pipe)?.properties : sel?.layer === 'pipes' ? sel.props : null
    if (!graph || !start) return toast.info('Select a valve or a pipe first')
    const valveOn = new Map<string, any>(); g.valves.features.filter((v: any) => v.properties.kind === 'Isolation').forEach((v: any) => valveOn.set(v.properties.pipe, v))
    const pipes = new Set<string>([start.id]); const closes: any[] = []; const q: string[] = [start.from, start.to].filter(Boolean); const seen = new Set(q)
    if (valveOn.has(start.id)) closes.push(valveOn.get(start.id))
    while (q.length) { const n = q.shift()!; for (const [pid, o] of graph.get(n) || []) { if (pipes.has(pid)) continue
        if (valveOn.has(pid)) { if (!closes.includes(valveOn.get(pid))) closes.push(valveOn.get(pid)); continue }
        pipes.add(pid); if (!seen.has(o)) { seen.add(o); q.push(o) } } }
    const consList = g.consumers.features.filter((c: any) => pipes.has(c.properties.pipe)).map((c: any) => c.properties); const cons = consList.length
    highlight([...pipes], closes.map(v => ({ ...v, properties: { c: '#dc2626' } })), '#dc2626')
    setResult({ kind: 'isolate', from: (sel!.layer === 'valves' ? 'valve ' + sel!.props.id : 'pipe ' + start.id), list: consList, pipes: pipes.size, consumers: cons, valves: closes.map(v => v.properties.id + (v.properties.operable ? '' : ' (not operable)')), len: Math.round(g.pipes.features.filter((f: any) => pipes.has(f.properties.id)).reduce((a: number, f: any) => a + f.properties.len, 0)) })
  }
  useEffect(() => { if (g && sel && graph && !result) { if (mode === 'trace' && screen.id === 'WEB-M4-09') runTrace(); if (mode === 'isolate' && screen.id === 'WEB-M4-10') runIsolate() } }, [sel, graph, model])
  useEffect(() => { if (map.current && (map.current as any)._ready) { map.current.setPaintProperty('bg', 'background-color', ui.theme === 'dark' ? '#18181b' : '#f4f4f5') } }, [ui.theme])

  const p = sel?.props; const mp = (id: string) => pres?.pressure[id]
  return (<Page id={screen.id} title="GIS map" sub={`${info?.name || town} · delivered network ${info?.inp || ''} · ${info?.pipes} pipes · ${info?.nodes} nodes · ${info?.consumers} service points`}
    actions={<><Button size="small" variant="secondary" onClick={() => toast.success('Export started', { description: 'GeoJSON + .inp of the current filter; written to Exports (WEB-M4-17).' })}>Export</Button><Button size="small" variant="secondary" onClick={openPrint} data-testid="gis-print-open">Print map</Button><Button size="small" variant="secondary" data-testid="show-in-model" onClick={() => nav('/hydraulic-model?' + viewParam(map.current, town))}>Show in hydraulic model</Button>{town === 'jhansi' && <Link className="btn btn-secondary" to="/twin/network?run=R-JHS-0412">Open in Digital Twin</Link>}</>}>
    <div className="gis-modes" role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
      {([['map', 'Map'], ['trace', 'Source-to-end trace'], ['isolate', 'Valve isolation'], ['sim', 'Simulation results'], ['heat', 'Pressure heatmap']] as [Mode, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={'fpill ' + (mode === k ? 'on' : '')} onClick={() => { setMode(k); setResult(null); highlight([]) }}>{l}</button>)}
    </div>
    {!g ? <Loading /> : <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr 300px', gap: 12, height: 'calc(100vh - 230px)', minHeight: 460 }}>
      <aside className="card" style={{ padding: 12, overflow: 'auto' }} aria-label="Layers">
        <div className="gis-tabs" role="tablist" aria-label="Map panel">{([['layers', 'Layers'], ['style', 'Style'], ['filter', 'Filter'], ['qa', 'Checks']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} data-testid={`gis-tab-${k}`} onClick={() => setTab(k)}>{l}{k === 'filter' && filterActive(flt) ? ' •' : k === 'qa' && checks.some(c => c.issues.length) ? ` (${checks.filter(c => c.issues.length).length})` : ''}</button>)}</div>
        {tab === 'style' && <ThemePanel theme={theme} setTheme={setTheme} method={method} setMethod={setMethod} bands={bands} hasModel={!!pres} />}
        {tab === 'filter' && <FilterPanel g={g} f={flt} setF={setFlt} matched={matched?.pipes.size ?? g.pipes.features.length} total={g.pipes.features.length} hasModel={!!pres} />}
        {tab === 'qa' && <QaPanel checks={checks} onShow={showIssues} />}
        {tab === 'layers' && <>
        <b style={{ fontWeight: 500 }}>Layers</b>
        {Object.entries({ boundary: ['Zone boundary', 'boundary'], dmas: ['DMA / Sub-DMA boundaries', 'sub_dmas'], pipes: ['Pipes (by diameter)', 'pipes'], valves: ['Valves', 'valves'], pumps: ['Pumps', 'pumps'], tanks: ['Tanks / OHT', 'tanks'], plants: ['Treatment plants (WTP)', 'wtp'], scada: ['SCADA elements', 'scada'], nodes: ['Junctions', 'nodes'], consumers: ['Service points (zoom in)', 'consumers'], conn: ['Service connections (zoom in)', 'consumers'] } as Record<string, [string, string]>).filter(([k, [, src]]) => k === 'plants' || k === 'dmas' || (g[src]?.features?.length ?? 0) > 0).map(([k, [l, src]]) => <div key={k} className="lt-row"><label style={{ display: 'flex', gap: 6, margin: '5px 0', fontSize: 12.5, flex: 1 }}><input type="checkbox" checked={(lay as any)[k]} onChange={e => setLay({ ...lay, [k]: e.target.checked })} />{l}<span className="subtle"> {g[src]?.features?.length ?? ''}</span></label>{g[src]?.features?.length > 0 && <button className="lnk" style={{ fontSize: 11 }} aria-label={`Open attribute table: ${l}`} onClick={() => setTbl({ layer: src, q: '' })}>Table</button>}</div>)}
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>Zoom to area</b>
        <select className="inp" aria-label="Zoom to DMA or Sub-DMA" data-testid="gis-area" value={area} onChange={e => setArea(e.target.value)} style={{ width: '100%', margin: '6px 0' }}>
          <option value="">Whole network</option>{(g.dmas.features as any[]).filter(f => /^(DMA-|Sub-)/.test(f.properties.label)).map(f => <option key={f.properties.label} value={f.properties.label}>{f.properties.label.replace('Sub-DMA', 'Sub-DMA ')}</option>)}</select>
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>Network shown</b>
        <div className="seg" role="group" aria-label="Network shown" style={{ margin: '6px 0' }} data-testid="gis-net-toggle"><button className={net === 'approved' ? 'on' : ''} aria-pressed={net === 'approved'} onClick={() => setNet('approved')}>Approved model</button><button className={net === 'actual' ? 'on' : ''} aria-pressed={net === 'actual'} onClick={() => setNet('actual')}>Actual (as-built)</button></div>
        <div className="subtle" style={{ fontSize: 11 }}>{net === 'approved' ? `Hydraulic model ${MODEL_VER} as approved; modelled values shown.` : `As-built GIS ${GIS_VER}: drawn lengths; modelled values hidden.`}</div>
        <label className="fld" style={{ marginTop: 8 }}><span>Flow unit</span><select className="inp sm" data-testid="gis-flow-unit" value={unit} onChange={e => setUnit(e.target.value as FlowUnit)}>{FLOW_UNITS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>View</b>
        <div className="seg" role="group" aria-label="2D or 3D" style={{ margin: '6px 0' }}><button className={!three ? 'on' : ''} aria-pressed={!three} onClick={() => setThree(false)}>2D</button><button className={three ? 'on' : ''} aria-pressed={three} data-testid="show-3d" onClick={() => setThree(true)}>Show 3D</button></div>
        {three && <div className="subtle" style={{ fontSize: 11 }}>DMA height = mean modelled pressure (base demand); tank height = maximum level. Drag with the right mouse button to tilt.</div>}
        <div className="subtle" style={{ fontSize: 11, marginTop: 6 }}>Basemap: offline OpenStreetMap streets bundled with the mock (© OpenStreetMap contributors, ODbL). Choose another with the picker on the map.</div>
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>Legend</b>
        {themeDef && <Legend theme={themeDef} bands={bands} />}
        <div style={{ fontSize: 12, lineHeight: '22px' }}><Sw c="#60a5fa" /> Pipe DN 100 · <Sw c="#1e3a8a" /> DN 300+<br /><Sw c="#0d9488" r /> Isolation valve<br /><Sw c="#7c3aed" r /> Control valve (FCV)<br /><Sw c="#a16207" r /> Scour valve<br /><Sw c="#0284c7" r /> Tank / OHT<br /><Sw c="#15803d" r /> Treatment plant
          {(mode === 'sim' || mode === 'heat') && <><br /><b style={{ fontWeight: 500 }}>Modelled pressure</b><br /><Sw c="#dc2626" r /> &lt; 12 m · <Sw c="#eab308" r /> 12–21 m<br /><Sw c="#22c55e" r /> 21–30 m · <Sw c="#0e7490" r /> &gt; 30 m</>}</div>
        </>}
      </aside>
      <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-base)' }}>
        <div ref={box} style={{ position: 'absolute', inset: 0 }} data-c="MapLibre GL" aria-label={`Map of ${info?.name}`} role="region" />
        <div style={{ position: 'absolute', left: 8, bottom: 56, zIndex: 3 }}><BasemapPicker streets={streets} compact /></div>
        {mode !== 'sim' && mode !== 'heat' && <div className="gis-src" role="note" data-testid="gis-source-banner" title={`Showing the ${net === 'approved' ? 'approved hydraulic model' : 'actual (as-built) network'}. The approved model and the as-built GIS are kept as separate versions.`}>{net === 'actual' ? 'As-built shown · ' : ''}Source: GIS {GIS_VER} · Model Approved {MODEL_VER} · Neither overwrites the other</div>}
        {tbl && <AttrTable g={g} layer={tbl.layer} q={tbl.q} setQ={q => setTbl({ ...tbl, q })} onClose={() => setTbl(null)} onPick={f => {
          const lyr = tbl.layer.startsWith('valves') ? 'valves' : tbl.layer === 'wtp' ? 'plants' : tbl.layer; setSel({ layer: lyr, props: f.properties })
          const c = f.geometry.type === 'Point' ? f.geometry.coordinates : f.geometry.type === 'LineString' ? f.geometry.coordinates[Math.floor(f.geometry.coordinates.length / 2)] : null
          if (c && map.current) map.current.flyTo({ center: c, zoom: Math.max(map.current.getZoom(), 16.5) }) }} />}
        {filterActive(flt) && matched && <div className="ban info" role="status" style={{ position: 'absolute', left: 8, bottom: 28, margin: 0, zIndex: 2 }}>Filtered: {matched.pipes.size} of {g.pipes.features.length} pipes shown</div>}
      {(mode === 'sim' || mode === 'heat') && <div className="ban warn" role="note" style={{ position: 'absolute', left: 8, top: 8, right: 60, margin: 0 }}>{model ? <>Modelled, {peak ? 'peak × 2.5' : 'base demand'}, steady state – EPANET 2.2 solved when this build was made. Not a measurement.</> : <>No model results for {info?.name}: {info?.model_note}</>}</div>}
      </div>
      <aside className="card" style={{ padding: 12, overflow: 'auto' }} aria-label="Details">
        {mode === 'trace' && <TraceTool dir={dir} setDir={d => { setDir(d); setResult(null) }} onRun={runTrace} onSource={runSource} r={result} note={note} />}
        {mode === 'isolate' && <Tool title="Valve isolation trace" hint="Select a valve or a pipe; the trace finds the isolation valves that bound the section and the connections that lose supply." onRun={runIsolate} r={result} />}
        {mode === 'sim' && info?.variants?.length > 0 && <div style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--border-base)' }} data-feature="eps-run">
          <b style={{ fontWeight: 500 }}>Extended-period simulation</b><div className="subtle" style={{ fontSize: 12, margin: '4px 0 6px' }}>6–48 h in 6 h steps with EPANET 2.2, run in your browser (SRS-M4-024).</div>
          <Button size="small" variant="secondary" onClick={() => setEps(true)} data-testid="eps-open">{EPS_ROLES.includes(user?.role || '') ? 'Run simulation' : 'Open simulation'}</Button></div>}
        {eps && <EpsDrawer open={eps} onClose={() => setEps(false)} town={info?.name} variants={info?.variants || []} />}
        {(mode === 'sim' || mode === 'heat') && model && <div style={{ marginBottom: 10 }}><b style={{ fontWeight: 500 }}>Scenario</b><div style={{ display: 'flex', gap: 6, marginTop: 6 }}>{['Base demand', 'Peak × 2.5'].map((l, i) => <button key={l} className={'fpill ' + (peak === !!i ? 'on' : '')} aria-pressed={peak === !!i} onClick={() => setPeak(!!i)}>{l}</button>)}</div>
          <div className="subtle" style={{ fontSize: 12, marginTop: 6 }}>{Object.values(pres!.pressure as Record<string, number>).filter(v => v < 21).length} of {Object.keys(pres!.pressure).length} nodes below 21 m terminal pressure.</div>
          <h3 className="h">Simulated vs live · OHT level</h3><dl className="kv"><dt>Modelled</dt><dd>{(g.tanks.features[0]?.properties.init_level ?? 1).toFixed(2)} m (initial level in the model)</dd><dt>Live</dt><dd>{live['LIT 701'] ? <LiveValue id="LIT 701" r={live['LIT 701']} /> : '—'}</dd></dl>
          <div className="subtle" style={{ fontSize: 11, marginTop: 4 }}>A disagreement is as likely to be the model as the instrument (base demand only).</div></div>}
        {sel?.layer === 'dmas' ? <DmaCard g={g} label={p.label} pres={pres} /> : !p ? <div className="subtle" style={{ fontSize: 12 }}>Click a pipe, valve, tank, point or DMA on the map.</div> : <div data-screen-id="WEB-M4-04">
          <b style={{ fontWeight: 500 }}>{sel!.layer === 'pipes' ? 'Pipe' : sel!.layer === 'valves' ? `${p.kind} valve` : sel!.layer === 'tanks' ? 'Tank' : sel!.layer === 'plants' ? 'Treatment plant' : sel!.layer === 'consumers' ? 'Service point' : 'Junction'} {p.id}</b>
          <dl className="kv" style={{ marginTop: 8 }}>
            {sel!.layer === 'pipes' && <><dt>Diameter</dt><dd>DN {p.dia}</dd><dt>Material class</dt><dd>{normMat(p.mat)}</dd><dt>Cover depth</dt><dd>{COVER_DEPTH_M.toFixed(1)} m <i>(assumed, V13-Q9)</i></dd><dt>Material</dt><dd>{p.mat ?? <i>not surveyed</i>}</dd>{net === 'approved' ? <><dt>Length (model)</dt><dd>{p.len} m</dd><dt>Length (drawn)</dt><dd>{p.len_geo} m</dd></> : <><dt>Length (as-built)</dt><dd>{p.len_geo} m</dd><dt>Length (model)</dt><dd>{p.len} m</dd></>}<dt>Consumers served</dt><dd data-testid="pipe-served">{served.get(p.id) || 0} service points</dd><dt>Road</dt><dd>{p.road ?? <i>not surveyed</i>}</dd><dt>DMA</dt><dd>{p.dma ?? '—'} {p.sub ? '/ ' + p.sub : ''}</dd><dt>From → to</dt><dd>{p.from} → {p.to}</dd>
              {pres && net === 'approved' && <><dt>Modelled flow</dt><dd data-testid="pipe-flow">{fmtFlow(pres.flow[p.id], unit)}</dd><dt>Modelled velocity</dt><dd>{pres.velocity[p.id]} m/s</dd></>}</>}
            {sel!.layer === 'nodes' && <><dt>Elevation</dt><dd>{p.elev} m</dd><dt>Base demand</dt><dd>{p.demand} L/s</dd><dt>DMA</dt><dd>{p.dma ?? '—'}</dd>{pres && net === 'approved' && <><dt>Modelled pressure</dt><dd>{mp(p.id)} m</dd></>}</>}
            {sel!.layer === 'valves' && <><dt>Kind</dt><dd>{p.kind}</dd>{p.pipe && <><dt>On pipe</dt><dd>{p.pipe}</dd></>}{p.operable !== undefined && <><dt>Operable</dt><dd>{p.operable ? 'Yes' : 'No'}</dd></>}{p.setting && <><dt>Setting</dt><dd>{Number(p.setting).toFixed(1)}</dd></>}</>}
            {sel!.layer === 'tanks' && <><dt>Elevation</dt><dd>{p.elev} m</dd><dt>Max level</dt><dd>{p.max_level} m</dd><dt>Diameter</dt><dd>{p.dia} m</dd><dt>Live level</dt><dd>{live['LIT 701'] ? <LiveValue id="LIT 701" r={live['LIT 701']} /> : '—'}</dd></>}
            {sel!.layer === 'plants' && <><dt>Name</dt><dd>{p.name}</dd><dt>Capacity</dt><dd>{p.capacity}</dd><dt>Position</dt><dd>Indicative (no WTP geometry in the delivered GIS)</dd><dt>Plant view</dt><dd><Link to={m2Route('plant', 'WTP')} data-testid="gis-wtp-link">Open SCADA plant view</Link></dd></>}
            {sel!.layer === 'pumps' && <><dt>From / to</dt><dd>{p.from} → {p.to}</dd><dt>Model</dt><dd>{p.params}</dd><dt>In the GIS</dt><dd>{p.gis ? 'Yes' : 'No – model only'}</dd>{pres?.flow[p.id] !== undefined && net === 'approved' && <><dt>Modelled flow</dt><dd>{fmtFlow(pres.flow[p.id], unit)}</dd></>}<dt>Control</dt><dd>None – monitoring only (SEC-01)</dd></>}
            {sel!.layer === 'scada' && <><dt>Kind</dt><dd>{p.kind}{p.signal ? ` · ${p.signal}` : ''}</dd><dt>GIS element</dt><dd>{p.ELMTYPE}</dd><dt>Model element</dt><dd>{p.element || '—'}{p.attached ? '' : ' (not attached)'}</dd><dt>DMA</dt><dd>{p.dma || '—'}{p.sub ? ` / ${p.sub}` : ''}</dd>{p.element && net === 'approved' && mp(p.element) !== undefined && <><dt>Modelled pressure</dt><dd>{mp(p.element)} m</dd></>}</>}
            {sel!.layer === 'consumers' && <><dt>DMA</dt><dd>{p.dma} / {p.sub}</dd><dt>Linked to</dt><dd>{p.pipe || p.node} · {p.dist} m{p.guessed ? ' (guessed link)' : ''}</dd><dt>Base flow</dt><dd>{fmtFlow(p.base, unit)}</dd></>}
          </dl>
          {sel!.layer === 'consumers' && <div className="subtle" style={{ fontSize: 11 }}>Service points come from the delivered GIS. Consumer names are not on the map (masking).</div>}
        </div>}
      </aside>
    </div>}
    {sheet && <PrintSheet img={sheet.img} groundW={sheet.groundW} title={`${info?.name || town} water network${area ? ' · ' + area : ''}`} onClose={() => setSheet(null)}
      sub={`${info?.inp || ''} · ${new Date().toLocaleDateString('en-IN')} · UMPESL WMS`} legend={themeDef ? <Legend theme={themeDef} bands={bands} /> : (mode === 'sim' || mode === 'heat') && pres ? <Legend theme={THEMES[10]} bands={bandsFor(THEMES[10], g.nodes.features, pres)} /> : <div>Pipes coloured by diameter (light DN 100 → dark DN 300+). Teal: isolation valve · purple: control valve · blue: tank · green: treatment plant.</div>}
      notes={[...(filterActive(flt) && matched ? [`Filtered: ${matched.pipes.size} of ${g.pipes.features.length} pipes`] : []), ...((mode === 'sim' || mode === 'heat') && pres ? ['Modelled values (EPANET 2.2), not measurements'] : []), 'Coordinates WGS 84 (from EPSG:32644). No basemap: offline.']} />}
  </Page>)
}
function tipHtml(layer: string, p: any) {
  const e = (v: any) => String(v ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[ch])
  const rest = layer === 'pipes' ? `DN ${e(p.dia)} · ${e(normMat(p.mat))} · ${e(p.len)} m` : layer === 'nodes' ? `elev ${e(p.elev)} m` : layer === 'valves' ? `${e(p.kind)} valve` : layer === 'tanks' ? `tank · max ${e(p.max_level)} m` : layer === 'consumers' ? `service point · ${e(p.dma)}` : layer === 'plants' ? 'treatment plant' : layer === 'pumps' ? 'pump' : e(p.kind)
  return `<b>${e(p.id || p.name)}</b> · ${rest}`
}
function Sw({ c, r }: { c: string; r?: boolean }) { return <span aria-hidden style={{ display: 'inline-block', width: r ? 10 : 16, height: r ? 10 : 4, borderRadius: r ? 5 : 2, background: c, verticalAlign: 'middle', marginRight: 4 }} /> }
function Tool({ title, hint, onRun, r }: { title: string; hint: string; onRun: () => void; r: any }) {
  return <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid var(--border-base)' }}><b style={{ fontWeight: 500 }}>{title}</b><div className="subtle" style={{ fontSize: 12, margin: '4px 0 8px' }}>{hint}</div><Button size="small" onClick={onRun}>Run trace</Button>
    {r && <dl className="kv" style={{ marginTop: 8 }} aria-live="polite">{r.kind === 'trace' ? <><dt>From</dt><dd>{r.from}</dd><dt>Downstream pipes</dt><dd>{r.pipes} · {r.len.toLocaleString('en-IN')} m</dd><dt>Nodes</dt><dd>{r.nodes}</dd><dt>Service points</dt><dd>{r.consumers}</dd></>
      : <><dt>Valves to close</dt><dd>{r.valves.length ? r.valves.join(', ') : 'None found – no isolation valve bounds this pipe'}</dd><dt>Pipes isolated</dt><dd>{r.pipes} · {r.len.toLocaleString('en-IN')} m</dd><dt>Service points without water</dt><dd>{r.consumers}</dd></>}</dl>}
    {r && <div style={{ marginTop: 6 }}><Status v={r.kind === 'trace' ? 'acknowledged' : 'critical'} label={r.kind === 'trace' ? 'Trace shown in amber' : 'Isolated section shown in red'} /></div>}
    {r?.kind === 'isolate' && <IsoList r={r} />}</div>
}
/** M4-32: affected connections listed and exportable. Topology only: no command, no hydraulic what-if (SEC-01). */
function IsoList({ r }: { r: any }) {
  const list: any[] = r.list || []
  const csv = () => { const rows = [['service_point', 'dma', 'sub_dma', 'pipe'], ...list.map(c => [c.id, c.dma ?? '', c.sub ?? '', c.pipe ?? ''])]; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.map(x => x.join(',')).join('\n')], { type: 'text/csv' })); a.download = `isolation_${String(r.from).replace(/\W+/g, '_')}.csv`; a.click(); toast.success('Export started', { description: `${list.length} affected connections` }) }
  return <div style={{ marginTop: 8 }} data-testid="iso-result">
    <span className="bdg b-grey" data-testid="iso-badge">Topology trace only · No valve command</span>
    <div className="subtle" style={{ fontSize: 11, margin: '6px 0' }}>From {r.from}. Not a hydraulic what-if; emergency valve-closure simulation is Phase 2.</div>
    {list.length > 0 && <><div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}><b style={{ fontWeight: 500, flex: 1 }}>Affected connections ({list.length})</b><button className="lnk" onClick={csv} data-testid="iso-export">Export CSV</button></div>
      <ul style={{ maxHeight: 140, overflow: 'auto', fontSize: 12, margin: '4px 0', paddingLeft: 16 }}>{list.slice(0, 100).map(c => <li key={c.id}>{c.id} · {c.dma}{c.sub ? ' / ' + c.sub : ''}</li>)}</ul>
      {list.length > 100 && <div className="subtle" style={{ fontSize: 11 }}>First 100 shown; the export has all {list.length}.</div>}</>}
  </div>
}

/** v1.3 §7 attribute table: any delivered layer, searchable, labels from the field dictionary; click a row to zoom. */
const LAYER_FIELDS: Record<string, string> = { valves_fcv: 'valves', valves_tcv: 'valves', valves_prv: 'valves', valves_scv: 'valves', valves_iso: 'valves', sub_dmas: 'sub_dmas', wtp: 'tanks', pumps: 'pumps' }
function AttrTable({ g, layer, q, setQ, onClose, onPick }: { g: any; layer: string; q: string; setQ: (q: string) => void; onClose: () => void; onPick: (f: any) => void }) {
  const feats: any[] = g[layer]?.features || []
  const dict = (GIS_FIELDS as any)[LAYER_FIELDS[layer] || layer] as { field: string; label: string; unit?: string }[] | undefined
  const keys = (dict?.map(d => d.field).filter(k => feats.some(f => f.properties[k] !== undefined)) || []).concat(Object.keys(feats[0]?.properties || {}).filter(k => !dict?.some(d => d.field === k) && !/raw|_src$/.test(k))).slice(0, 9)
  const label = (k: string) => { const d = dict?.find(x => x.field === k); return d ? d.label + (d.unit ? ` (${d.unit})` : '') : k }
  const t = q.trim().toLowerCase(); const rows = (t ? feats.filter(f => JSON.stringify(f.properties).toLowerCase().includes(t)) : feats)
  return (<div className="attr-tbl" role="region" aria-label={`Attribute table: ${layer}`}>
    <div className="attr-h"><b>{layer.replace(/_/g, ' ')}</b><span className="subtle">{rows.length.toLocaleString('en-IN')} of {feats.length.toLocaleString('en-IN')}</span>
      <input className="inp" placeholder="Filter rows" aria-label="Filter rows" value={q} onChange={e => setQ(e.target.value)} style={{ width: 180 }} /><button className="lnk" onClick={onClose}>Close</button></div>
    <div className="attr-b"><table className="t"><thead><tr>{keys.map(k => <th key={k}>{label(k)}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 200).map((f, i) => <tr key={f.properties.id ?? f.properties.label ?? i} onClick={() => onPick(f)} style={{ cursor: 'pointer' }}>{keys.map(k => <td key={k}>{f.properties[k] === null || f.properties[k] === undefined ? '—' : String(f.properties[k])}</td>)}</tr>)}</tbody></table>
      {rows.length > 200 && <div className="subtle" style={{ padding: 6, fontSize: 11 }}>First 200 rows shown – filter to narrow down.</div>}</div>
  </div>)
}
