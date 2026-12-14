// v1.4 §4, §5.3 · Model map: the EPANET model of the chosen ULB and version drawn on the offline street map, with every element
// type in the layer tree, EPANET-style symbols, colour by attribute or result with editable breaks, flow arrows, find, click /
// box / polygon / query select, measure, flow trace, dead ends and disconnected parts, print, a time bar that drives the map,
// tables and inspector, and 3D. One MapLibre engine (as GisMap). Results are always labelled Model with version and run ID.
// Read-only: no edit, what-if or control action (M4-12, M4-13 and SEC-01).
import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerSrc from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw'
if (!(globalThis as any).__wmsMlWorker) { (globalThis as any).__wmsMlWorker = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })); maplibregl.setWorkerUrl((globalThis as any).__wmsMlWorker) }
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Loading } from '../shr/kit'
import { BasemapPicker, useStreets } from '../ghm/BasemapPicker'
import { findStreets } from '../ghm/streets'
import { PrintSheet } from '../ghm/GisPanels'
import { loadInp, loadGis, versionsOf, approvedOf, stepLabel } from './data'
import { midOf, buildFeatures, buildGraph, NODE_THEMES, LINK_THEMES, VALVE_KINDS, VALVE_NAMES, defaultBreaks, rampOf, attrValue, resultValue, traceFlow, deadAndDisconnected, runQuery, inPoly, type NodeTheme, type LinkTheme, type Query } from './modelGeo'
import { addModelSymbols, SymbolSvg, VALVE_COLOUR } from './symbols'
import { viewParam, readView } from './view'
import { Inspector } from './Inspector'
import { ModelTables } from './Tables'
import { useRuns, runLabel, type LoadedRun } from './runs'
import { SENSORS, loadTwin, liveAt } from '../dtw/twin'
import { now } from '@mock/db'
import { resolveLocally } from './simRun'
import type { RunResult } from './engine'

type Tool = 'select' | 'box' | 'poly' | 'measure' | 'trace-down' | 'trace-up'
type LayerKey = 'junction' | 'reservoir' | 'tank' | 'pipe' | 'pump' | 'PRV' | 'PSV' | 'PBV' | 'FCV' | 'TCV' | 'GPV' | 'labels' | 'dmas' | 'scada' | 'live'
const LAYER_DEF: { key: LayerKey; label: string; group: 'Nodes' | 'Links' | 'Map' }[] = [
  { key: 'junction', label: 'Junctions', group: 'Nodes' }, { key: 'reservoir', label: 'Reservoirs', group: 'Nodes' }, { key: 'tank', label: 'Tanks', group: 'Nodes' },
  { key: 'pipe', label: 'Pipes', group: 'Links' }, { key: 'pump', label: 'Pumps', group: 'Links' }, ...VALVE_KINDS.map(k => ({ key: k as LayerKey, label: VALVE_NAMES[k], group: 'Links' as const })),
  { key: 'labels', label: 'Map labels [LABELS]', group: 'Map' }, { key: 'dmas', label: 'DMA / Sub-DMA boundaries (GIS)', group: 'Map' }, { key: 'scada', label: 'SCADA elements (GIS)', group: 'Map' }, { key: 'live', label: 'Live SCADA values vs Model', group: 'Map' }]
const NODE_LAYERS = ['m-junction', 'm-nodesym']; const LINK_LAYERS = ['m-links', 'm-linksym']
const linkKindColour: any = ['match', ['get', 'kind'], 'pump', '#be185d', ...VALVE_KINDS.flatMap(k => [k, VALVE_COLOUR[k]]), 'cv', '#334155', '#2563eb']
const stepExpr = (breaks: number[], ramp: string[]) => ['step', ['feature-state', 'v'], ramp[0], breaks[0], ramp[1], breaks[1], ramp[2], breaks[2], ramp[3], breaks[3], ramp[4]]
const hasV: any = ['==', ['typeof', ['feature-state', 'v']], 'number']

export function ModelMap({ town }: { town: string }) {
  const nav = useNavigate(); const [sp, setSp] = useSearchParams()
  const versions = versionsOf(town); const [key, setKey] = useState(() => sp.get('v') && versions.some(v => v.key === sp.get('v')) ? sp.get('v')! : approvedOf(town).key)
  useEffect(() => { if (!versions.some(v => v.key === key)) setKey(approvedOf(town).key) }, [town])
  const [m, setM] = useState<any>(null); const [gis, setGis] = useState<any>(null)
  const [nonce, setNonce] = useState(0); const runs = useRuns(town, key, nonce); const [runId, setRunId] = useState<string>(sp.get('run') || 'base')
  const t0 = useRef(performance.now()); const [perf, setPerf] = useState<{ open?: number; step?: number }>({}); const stepT = useRef(0)
  const run: LoadedRun | null = runs.find(r => r.id === runId) || runs[0] || null; const res: RunResult | null = run?.res || null
  const [k, setK] = useState(0); const [playing, setPlaying] = useState(false); const [speed, setSpeed] = useState(1)
  const [lay, setLay] = useState<Record<LayerKey, boolean>>({ junction: true, reservoir: true, tank: true, pipe: true, pump: true, PRV: true, PSV: true, PBV: true, FCV: true, TCV: true, GPV: true, labels: true, dmas: false, scada: false, live: town === 'jhansi' })
  const [lbl, setLbl] = useState<Record<string, boolean>>({ junction: false, tank: true, reservoir: true, pipe: false, pump: true, valve: true })
  const [opacity, setOpacity] = useState<Record<string, number>>({ nodes: 1, links: 1 })
  const [nodeTheme, setNodeTheme] = useState<NodeTheme>('pressure'); const [linkTheme, setLinkTheme] = useState<LinkTheme>('flow')
  const [nodeBreaks, setNodeBreaks] = useState<number[]>([7, 12, 21, 30]); const [linkBreaks, setLinkBreaks] = useState<number[]>([1, 2, 3, 4])
  const [sizeBy, setSizeBy] = useState(false); const [arrows, setArrows] = useState(true); const [numbers, setNumbers] = useState(false); const [three, setThree] = useState(sp.get('view') === '3d')
  const [tool, setTool] = useState<Tool>('select'); const [selIds, setSelIds] = useState<string[]>([]); const [el, setEl] = useState<string | null>(sp.get('el'))
  const [panel, setPanel] = useState<'layers' | 'style' | 'find' | 'tools'>('layers'); const [tables, setTables] = useState(sp.get('tables') === '1')
  const [measure, setMeasure] = useState<number[][]>([]); const [poly, setPoly] = useState<number[][]>([]); const [note, setNote] = useState('')
  const [sheet, setSheet] = useState<{ img: string; groundW: number } | null>(null)
  const box = useRef<HTMLDivElement>(null); const map = useRef<MLMap | null>(null); const [ready, setReady] = useState(false)
  const toolRef = useRef(tool); toolRef.current = tool
  useEffect(() => { setM(null); setReady(false); loadInp(key).then(setM) }, [key])
  useEffect(() => { setGis(null); loadGis(town).then(setGis) }, [town])
  const feats = useMemo(() => m ? buildFeatures(m) : null, [m]); const graph = useMemo(() => m ? buildGraph(m) : null, [m])
  const streets = useStreets(ready ? map.current : null, ready, town, gis?.pipes, 'm-dma-fill')
  const u = m?.units; const nIdx = useMemo(() => new Map((res?.node_ids || []).map((id, i) => [id, i])), [res]); const lIdx = useMemo(() => new Map((res?.link_ids || []).map((id, i) => [id, i])), [res])
  useEffect(() => { setK(0); setPlaying(false) }, [res])
  const [solving, setSolving] = useState('')
  useEffect(() => { if (!run || run.kind !== 'run' || run.res || !run.run || solving === run.id) return; setSolving(run.id)
    resolveLocally(run.run).then(() => setNonce(n => n + 1), e => setNote(`${run.id}: ${e?.message || e}`)).finally(() => setSolving('')) }, [run?.id, run?.res])
  const [twin, setTwin] = useState<any>(null); useEffect(() => { if (town === 'jhansi') loadTwin().then(d => setTwin(d.twin)) }, [town])
  const live = useMemo(() => { const s = new Map<string, string>(); if (town === 'jhansi') for (const x of SENSORS) { const id = x.node || x.link || x.tank; if (id) s.set(id, x.base) } return s }, [town])
  const scadaOf = useMemo(() => { const s = new Map<string, any>(); for (const f of gis?.scada?.features || []) if (f.properties.element) s.set(f.properties.element, f.properties); return s }, [gis])

  // ── map ────────────────────────────────────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!m || !feats || !box.current) return
    const dark = document.documentElement.classList.contains('dark'); const view = readView()
    const mp = new maplibregl.Map({ container: box.current, attributionControl: { compact: true, customAttribution: `Model: ${m.inp} · EPANET 2.2 (epanet-js) · Streets © OpenStreetMap contributors (ODbL)` },
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#18181b' : '#f4f4f5' } }] }, maxPitch: 70,
      canvasContextAttributes: { preserveDrawingBuffer: true } as any,
      ...(view ? { center: view.c, zoom: view.z } : { bounds: feats.core, fitBoundsOptions: { padding: 30 } }) })
    mp.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right'); mp.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right')
    mp.on('load', () => {
      addModelSymbols(mp, dark)
      const src = (id: string, data: any) => mp.addSource(id, { type: 'geojson', data, promoteId: 'id' } as any)
      const EMPTY = { type: 'FeatureCollection', features: [] }
      src('m-dmas', gis?.dma_polygons || gis?.dmas || EMPTY); src('m-links', feats.links); src('m-nodes', feats.nodes); src('m-sym', feats.symbols); src('m-labels', feats.labels)
      src('m-arrows', EMPTY); src('m-values', EMPTY); src('m-scada', gis?.scada || EMPTY); src('m-measure', EMPTY); src('m-live', EMPTY); src('m-poly', EMPTY); src('m-tank3d', EMPTY); src('m-node3d', EMPTY)
      mp.addLayer({ id: 'm-dma-fill', type: 'fill', source: 'm-dmas', paint: { 'fill-color': '#6366f1', 'fill-opacity': 0.05 }, layout: { visibility: 'none' } })
      mp.addLayer({ id: 'm-dma-line', type: 'line', source: 'm-dmas', paint: { 'line-color': '#6366f1', 'line-width': 1.4, 'line-dasharray': [3, 2] }, layout: { visibility: 'none' } })
      mp.addLayer({ id: 'm-links-sel', type: 'line', source: 'm-links', paint: { 'line-color': '#f59e0b', 'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 9, 0], 'line-opacity': 0.85 } })
      mp.addLayer({ id: 'm-links', type: 'line', source: 'm-links', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': linkKindColour, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 17, ['interpolate', ['linear'], ['coalesce', ['get', 'dia'], 100], 50, 1.6, 600, 6]] } })
      mp.addLayer({ id: 'm-links-closed', type: 'line', source: 'm-links', paint: { 'line-color': dark ? '#18181b' : '#ffffff', 'line-width': 2, 'line-dasharray': [1.5, 1.5], 'line-opacity': ['case', ['boolean', ['feature-state', 'closed'], false], 1, ['==', ['get', 'closed'], 1], 1, 0] } })
      mp.addLayer({ id: 'm-arrows', type: 'symbol', source: 'm-arrows', minzoom: 14, layout: { 'symbol-placement': 'line', 'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 14, 90, 18, 160], 'icon-image': 'flow-arrow', 'icon-size': 0.9, 'icon-allow-overlap': true, 'icon-rotation-alignment': 'map' } })
      mp.addLayer({ id: 'm-junction', type: 'circle', source: 'm-nodes', filter: ['==', ['get', 'kind'], 'junction'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 4.5], 'circle-color': '#334155', 'circle-stroke-color': ['case', ['boolean', ['feature-state', 'sel'], false], '#f59e0b', dark ? '#111827' : '#ffffff'], 'circle-stroke-width': ['case', ['boolean', ['feature-state', 'sel'], false], 3, 0.8] } })
      mp.addLayer({ id: 'm-nodesym', type: 'symbol', source: 'm-nodes', filter: ['!=', ['get', 'kind'], 'junction'], layout: { 'icon-image': ['match', ['get', 'kind'], 'tank', 'sym-tank', 'sym-reservoir'], 'icon-allow-overlap': true, 'icon-size': 1.15 } })
      mp.addLayer({ id: 'm-linksym', type: 'symbol', source: 'm-sym', layout: { 'icon-image': ['get', 'icon'], 'icon-rotate': ['-', ['get', 'brg'], 90], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.6, 17, 1] } })
      mp.addLayer({ id: 'm-scada', type: 'circle', source: 'm-scada', layout: { visibility: 'none' }, paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#0f766e', 'circle-stroke-width': 2.5 } })
      mp.addLayer({ id: 'm-node-label', type: 'symbol', source: 'm-nodes', minzoom: 16, layout: { 'text-field': ['get', 'id'], 'text-size': 10, 'text-offset': [0, 1.1], 'text-anchor': 'top' }, paint: { 'text-color': dark ? '#e5e7eb' : '#1f2937', 'text-halo-color': dark ? '#111827' : '#fff', 'text-halo-width': 1.4 } })
      mp.addLayer({ id: 'm-link-label', type: 'symbol', source: 'm-sym', minzoom: 15, layout: { 'text-field': ['get', 'id'], 'text-size': 10, 'text-offset': [0, 1.2], 'text-anchor': 'top' }, paint: { 'text-color': dark ? '#e5e7eb' : '#1f2937', 'text-halo-color': dark ? '#111827' : '#fff', 'text-halo-width': 1.4 } })
      mp.addLayer({ id: 'm-pipe-label', type: 'symbol', source: 'm-links', minzoom: 17, filter: ['in', ['get', 'kind'], ['literal', ['pipe', 'cv']]], layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'id'], 'text-size': 10 }, paint: { 'text-color': '#1e3a8a', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } })
      mp.addLayer({ id: 'm-maplabel', type: 'symbol', source: 'm-labels', layout: { 'text-field': ['get', 'text'], 'text-size': 12 }, paint: { 'text-color': '#7c2d12', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      mp.addLayer({ id: 'm-values', type: 'symbol', source: 'm-values', minzoom: 15, layout: { 'text-field': ['get', 't'], 'text-size': 10, 'text-offset': [0, -1], 'text-allow-overlap': false }, paint: { 'text-color': '#111827', 'text-halo-color': '#fef3c7', 'text-halo-width': 2 } })
      mp.addLayer({ id: 'm-live-pt', type: 'circle', source: 'm-live', paint: { 'circle-radius': 7, 'circle-color': '#16a34a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      mp.addLayer({ id: 'm-live-label', type: 'symbol', source: 'm-live', layout: { 'text-field': ['get', 't'], 'text-size': 11, 'text-justify': 'center', 'text-max-width': 14, 'text-variable-anchor': ['bottom', 'top', 'left', 'right'], 'text-radial-offset': 1.2, 'text-allow-overlap': false } as any, paint: { 'text-color': '#14532d', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } })
      mp.addLayer({ id: 'm-measure-line', type: 'line', source: 'm-measure', paint: { 'line-color': '#dc2626', 'line-width': 2, 'line-dasharray': [2, 1] } })
      mp.addLayer({ id: 'm-measure-pt', type: 'circle', source: 'm-measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#dc2626' } })
      mp.addLayer({ id: 'm-poly', type: 'line', source: 'm-poly', paint: { 'line-color': '#f59e0b', 'line-width': 2, 'line-dasharray': [2, 1] } })
      mp.addLayer({ id: 'm-tank3d', type: 'fill-extrusion', source: 'm-tank3d', layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 0.85 } })
      mp.addLayer({ id: 'm-node3d', type: 'fill-extrusion', source: 'm-node3d', layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.9 } })
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'gis-tip', offset: 10 })
      for (const l of ['m-links', 'm-junction', 'm-nodesym', 'm-linksym']) {
        mp.on('click', l, (e: any) => { if (toolRef.current !== 'select' && !toolRef.current.startsWith('trace')) return; const f = e.features?.[0]; if (!f) return; e.preventDefault?.(); pickRef.current(f.properties.id, l) })
        mp.on('mouseenter', l, () => { mp.getCanvas().style.cursor = 'pointer' }); mp.on('mouseleave', l, () => { mp.getCanvas().style.cursor = ''; tip.remove() })
        mp.on('mousemove', l, (e: any) => { const f = e.features?.[0]; if (f) tip.setLngLat(e.lngLat).setHTML(tipRef.current(f.properties.id)).addTo(mp) })
      }
      mp.on('click', (e: any) => clickRef.current(e)); mp.on('dblclick', (e: any) => dblRef.current(e))
      setReady(true)
    })
    ;(box.current as any).__map = mp // read by tests/scripts/checks-v14.cjs (feature-state per time step)
    map.current = mp
    return () => { setReady(false); mp.remove(); map.current = null }
  }, [m, feats])

  // live refs for map handlers
  const pickRef = useRef<(id: string, layer: string) => void>(() => {}); const tipRef = useRef<(id: string) => string>(() => ''); const clickRef = useRef<(e: any) => void>(() => {}); const dblRef = useRef<(e: any) => void>(() => {})
  const esc = (s: any) => String(s ?? '–').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
  tipRef.current = (id: string) => {
    const n = feats?.nodeIndex.get(id), l = feats?.linkIndex.get(id); const lbl = res ? stepLabel(res, k) : ''
    if (n) { const i = nIdx.get(id); return `<b>${esc(id)}</b> · ${n.kind}<br/>Elevation ${esc(n.elev ?? n.head)} ${u?.len}${i != null && res ? `<br/>Pressure <b>${res.pressure[k][i]}</b> ${u?.pressure} · Model ${lbl}` : ''}${live.has(id) ? '<br/><span class="live-chip">Live</span> ' + esc(live.get(id)) : ''}` }
    if (l) { const i = lIdx.get(id); return `<b>${esc(id)}</b> · ${l.kind === 'cv' ? 'pipe with check valve' : l.kind}<br/>${l.diam != null ? `DN ${esc(l.diam)} ${u?.diam}` : ''}${l.len != null ? ` · ${esc(l.len)} ${u?.len}` : ''}${i != null && res ? `<br/>Flow <b>${res.flow[k][i]}</b> ${u?.flow} · ${res.velocity[k][i]} ${u?.velocity} · Model ${lbl}` : ''}` }
    return esc(id)
  }
  const select = (ids: string[], focus?: string) => { setSelIds(ids); if (focus !== undefined) setEl(focus) }
  pickRef.current = (id: string) => {
    if (tool === 'trace-down' || tool === 'trace-up') { runTrace(id); return }
    setEl(id); setSelIds([id]); const n = new URLSearchParams(sp); n.set('el', id); setSp(n, { replace: true })
  }
  clickRef.current = (e: any) => {
    const p = [e.lngLat.lng, e.lngLat.lat]
    if (tool === 'measure') setMeasure(x => [...x, p])
    else if (tool === 'poly') setPoly(x => [...x, p])
  }
  dblRef.current = (e: any) => { if (tool === 'poly' && poly.length >= 3) { e.preventDefault(); finishPoly() } }

  // ── layer visibility, labels, opacity ──────────────────────────────────────────────────────────────────────────────
  useEffect(() => { const mp = map.current; if (!ready || !mp) return
    const nodeKinds = (['junction', 'reservoir', 'tank'] as const).filter(x => lay[x]); const linkKinds = ['pipe', 'cv', 'pump', ...VALVE_KINDS].filter(x => lay[(x === 'cv' ? 'pipe' : x) as LayerKey])
    const inK = (arr: string[]) => ['in', ['get', 'kind'], ['literal', arr]] as any
    mp.setFilter('m-junction', nodeKinds.includes('junction') ? ['==', ['get', 'kind'], 'junction'] : ['==', 1, 0])
    mp.setFilter('m-nodesym', inK(nodeKinds.filter(x => x !== 'junction'))); mp.setFilter('m-links', inK(linkKinds)); mp.setFilter('m-links-sel', inK(linkKinds)); mp.setFilter('m-links-closed', inK(linkKinds)); mp.setFilter('m-arrows', inK(linkKinds)); mp.setFilter('m-linksym', inK(linkKinds.filter(x => x !== 'pipe')))
    const vis = (id: string, on: boolean) => mp.getLayer(id) && mp.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
    vis('m-maplabel', lay.labels); vis('m-dma-fill', lay.dmas); vis('m-dma-line', lay.dmas); vis('m-scada', lay.scada); vis('m-live-pt', lay.live); vis('m-live-label', lay.live)
    const nl = ['junction', 'reservoir', 'tank'].filter(x => lbl[x] && lay[x as LayerKey]); mp.setFilter('m-node-label', inK(nl)); vis('m-node-label', nl.length > 0)
    const ll = [...(lbl.pump ? ['pump'] : []), ...(lbl.valve ? VALVE_KINDS : []), ...(lbl.pipe ? ['cv'] : [])].filter(x => linkKinds.includes(x)); mp.setFilter('m-link-label', inK(ll)); vis('m-link-label', ll.length > 0); vis('m-pipe-label', lbl.pipe && lay.pipe)
    mp.setPaintProperty('m-links', 'line-opacity', opacity.links); mp.setPaintProperty('m-junction', 'circle-opacity', opacity.nodes); mp.setPaintProperty('m-nodesym', 'icon-opacity', opacity.nodes)
  }, [ready, lay, lbl, opacity])

  // ── colour by attribute / result: feature-state per element, no re-upload per time step ────────────────────────────────
  const nodeValues = useMemo(() => { if (!feats) return new Map<string, number | null>(); const def = NODE_THEMES.find(t => t.key === nodeTheme)!; const out = new Map<string, number | null>()
    for (const [id, n] of feats.nodeIndex) out.set(id, nodeTheme === 'none' ? null : def.result ? (nIdx.has(id) && (n.kind === 'junction' || nodeTheme === 'head') ? resultValue(nodeTheme, res, k, nIdx.get(id)!, true) : null) : attrValue(nodeTheme, n)); return out }, [feats, nodeTheme, res, k, nIdx])
  const linkValues = useMemo(() => { if (!feats) return new Map<string, number | null>(); const def = LINK_THEMES.find(t => t.key === linkTheme)!; const out = new Map<string, number | null>()
    for (const [id, l] of feats.linkIndex) out.set(id, linkTheme === 'none' ? null : def.result ? (lIdx.has(id) ? resultValue(linkTheme, res, k, lIdx.get(id)!, false) : null) : attrValue(linkTheme, l)); return out }, [feats, linkTheme, res, k, lIdx])
  // default breaks when the theme changes
  useEffect(() => { if (!feats) return; const vals = res && NODE_THEMES.find(t => t.key === nodeTheme)?.result ? res.times.flatMap((_, kk) => res.node_ids.map((id, i) => feats.nodeIndex.get(id)?.kind === 'junction' ? resultValue(nodeTheme, res, kk, i, true) : null)).filter((v): v is number => v != null) : [...nodeValues.values()].filter((v): v is number => v != null); setNodeBreaks(defaultBreaks(nodeTheme, vals)) }, [nodeTheme, feats, res])
  useEffect(() => { if (!feats) return; const vals = res && LINK_THEMES.find(t => t.key === linkTheme)?.result ? res.times.flatMap((_, kk) => res.link_ids.map((_, i) => resultValue(linkTheme, res, kk, i, false))).filter((v): v is number => v != null) : [...linkValues.values()].filter((v): v is number => v != null); setLinkBreaks(defaultBreaks(linkTheme, vals)) }, [linkTheme, feats, res])
  useEffect(() => { const mp = map.current; if (!ready || !mp) return
    for (const [id, v] of nodeValues) mp.setFeatureState({ source: 'm-nodes', id }, { v })
    for (const [id, v] of linkValues) mp.setFeatureState({ source: 'm-links', id }, { v, closed: linkTheme === 'status' || res ? (res && lIdx.has(id) ? res.status[k][lIdx.get(id)!] <= 0 : false) : false })
  }, [ready, nodeValues, linkValues])
  useEffect(() => { const mp = map.current; if (!ready || !mp) return
    const nr = rampOf(nodeTheme), lr = rampOf(linkTheme)
    mp.setPaintProperty('m-junction', 'circle-color', nodeTheme === 'none' ? '#334155' : ['case', hasV, stepExpr(nodeBreaks, nr), '#9ca3af'] as any)
    mp.setPaintProperty('m-links', 'line-color', linkTheme === 'none' ? linkKindColour : ['case', hasV, stepExpr(linkBreaks, lr), '#9ca3af'] as any)
    const baseW: any = ['interpolate', ['linear'], ['zoom'], 12, 1, 17, ['interpolate', ['linear'], ['coalesce', ['get', 'dia'], 100], 50, 1.6, 600, 6]]
    const sized: any = ['interpolate', ['linear'], ['zoom'], 12, ['case', hasV, ['step', ['feature-state', 'v'], 0.8, linkBreaks[0], 1.4, linkBreaks[1], 2, linkBreaks[2], 2.8, linkBreaks[3], 3.6], 0.8], 17, ['case', hasV, ['step', ['feature-state', 'v'], 2, linkBreaks[0], 3.5, linkBreaks[1], 5, linkBreaks[2], 7, linkBreaks[3], 9], 2]]
    mp.setPaintProperty('m-links', 'line-width', sizeBy && linkTheme !== 'none' ? sized : baseW)
    mp.setPaintProperty('m-junction', 'circle-radius', sizeBy && nodeTheme !== 'none' ? ['interpolate', ['linear'], ['zoom'], 12, 2, 17, ['case', hasV, ['step', ['feature-state', 'v'], 3, nodeBreaks[0], 4, nodeBreaks[1], 5, nodeBreaks[2], 6, nodeBreaks[3], 7], 3]] as any : ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 4.5] as any)
  }, [ready, nodeTheme, linkTheme, nodeBreaks, linkBreaks, sizeBy])
  // flow arrows (geometry reversed where flow is negative at the step) and value labels (accessibility: numbers, not only colour)
  useEffect(() => { const mp = map.current; if (!ready || !mp || !feats) return
    const a = mp.getSource('m-arrows') as GeoJSONSource
    a.setData({ type: 'FeatureCollection', features: arrows && res ? feats.links.features.filter((f: any) => { const i = lIdx.get(f.properties.id); return i != null && Math.abs(res.flow[k][i]) > 1e-3 }).map((f: any) => { const i = lIdx.get(f.properties.id)!; return { type: 'Feature', properties: { id: f.properties.id, kind: f.properties.kind }, geometry: { type: 'LineString', coordinates: res.flow[k][i] < 0 ? [...f.geometry.coordinates].reverse() : f.geometry.coordinates } } }) : [] } as any)
    const vs = mp.getSource('m-values') as GeoJSONSource; const fmt = (v: number | null | undefined) => v == null ? '' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)
    vs.setData({ type: 'FeatureCollection', features: numbers ? [...feats.nodes.features.filter((f: any) => nodeValues.get(f.properties.id) != null).map((f: any) => ({ type: 'Feature', properties: { t: fmt(nodeValues.get(f.properties.id)) }, geometry: f.geometry })),
      ...feats.links.features.filter((f: any) => linkValues.get(f.properties.id) != null).map((f: any) => { const c = f.geometry.coordinates; return { type: 'Feature', properties: { t: fmt(linkValues.get(f.properties.id)) }, geometry: { type: 'Point', coordinates: c[Math.floor(c.length / 2)] } } })] : [] } as any)
  }, [ready, arrows, res, k, numbers, nodeValues, linkValues, feats])
  // Live SCADA vs Model at the step (Jhansi sensors mapped in the twin). Live at the step's clock time when the run has a
  // start date inside the demo data window, otherwise the latest reading; labelled Live with its data time (IST).
  const liveFeatures = useMemo(() => { if (!twin || !m || town !== 'jhansi') return []
    const start = run?.startIst ? (() => { const [d, t] = run.startIst!.split(' '); const [dd, mo, yy] = d.split('-').map(Number); const [hh, mi] = t.split(':').map(Number); return Date.UTC(yy, mo - 1, dd, hh, mi) - 330 * 60e3 })() : null
    const at = start != null && res ? start + res.times[k] * 1000 : Math.min(now(), Date.parse('2026-12-10T06:00:00+05:30'))
    return SENSORS.map(s => { const id = s.node || s.link || s.tank!; const p = m.ll[id] || (m.geom[id] ? midOf(m.geom[id]).at : null); if (!p) return null
      const l = liveAt(twin, s, at); const lv = l.v == null ? null : s.kind === 'flow' ? +(l.v / 3.6).toFixed(1) : +l.v.toFixed(2)
      const mv = !res ? null : s.node && nIdx.has(id) ? res.pressure[k][nIdx.get(id)!] : s.link && lIdx.has(id) ? Math.abs(res.flow[k][lIdx.get(id)!]) : s.tank && res.tank_ids.includes(id) ? res.tank_level[k][res.tank_ids.indexOf(id)] : null
      const unit = s.kind === 'flow' ? u.flow : u.len
      return { type: 'Feature', properties: { id, t: `${s.base}\nLive ${lv ?? '–'} ${unit} · ${new Date(at + 330 * 60e3).toISOString().slice(11, 16)} IST\nModel ${mv != null ? (+mv).toFixed(s.kind === 'flow' ? 1 : 2) : '–'} ${unit}` }, geometry: { type: 'Point', coordinates: p } } }).filter(Boolean) }, [twin, m, res, k, run?.startIst])
  useEffect(() => { const mp = map.current; if (!ready || !mp) return; (mp.getSource('m-live') as GeoJSONSource)?.setData({ type: 'FeatureCollection', features: liveFeatures } as any) }, [ready, liveFeatures])
  // performance: time to first full map, and time from a time-step change to the map update (targets < 2 s, < 100 ms)
  useEffect(() => { if (ready && !perf.open) setPerf(p => ({ ...p, open: Math.round(performance.now() - t0.current) })) }, [ready])
  useEffect(() => { if (!stepT.current) return; const mp = map.current; const start = stepT.current; stepT.current = 0; mp?.once('render', () => requestAnimationFrame(() => setPerf(p => ({ ...p, step: Math.round(performance.now() - start) })))); mp?.triggerRepaint() }, [nodeValues, linkValues])
  const setStep = (x: number) => { stepT.current = performance.now(); setK(x) }
  // selection highlight
  const prevSel = useRef<string[]>([])
  useEffect(() => { const mp = map.current; if (!ready || !mp || !feats) return
    for (const id of prevSel.current) mp.setFeatureState({ source: feats.nodeIndex.has(id) ? 'm-nodes' : 'm-links', id }, { sel: false })
    for (const id of selIds) mp.setFeatureState({ source: feats.nodeIndex.has(id) ? 'm-nodes' : 'm-links', id }, { sel: true })
    prevSel.current = selIds }, [ready, selIds, feats])
  // measure / polygon drawing
  useEffect(() => { const mp = map.current; if (!ready || !mp) return
    (mp.getSource('m-measure') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [...(measure.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: measure } }] : []), ...measure.map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }))] } as any)
    ;(mp.getSource('m-poly') as GeoJSONSource).setData({ type: 'FeatureCollection', features: poly.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...poly, poly[0]] } }] : [] } as any)
  }, [ready, measure, poly])
  useEffect(() => { const mp = map.current; if (!mp) return; if (tool === 'poly' || tool === 'measure') mp.doubleClickZoom.disable(); else mp.doubleClickZoom.enable(); if (tool !== 'measure') setMeasure([]); if (tool !== 'poly') setPoly([]) }, [tool])
  // play
  useEffect(() => { if (!playing || !res) return; const t = setInterval(() => setK(x => (x + 1) % res.times.length), 900 / speed); return () => clearInterval(t) }, [playing, res, speed])
  // 3D view: tanks extruded to their level at the step, junction columns by pressure (V13-Q9 cover depth not in the data)
  useEffect(() => { const mp = map.current; if (!ready || !mp || !feats || !m) return
    const vis = (id: string, on: boolean) => mp.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
    vis('m-tank3d', three); vis('m-node3d', three); mp.easeTo({ pitch: three ? 58 : 0, bearing: three ? -18 : 0, duration: 600 })
    if (!three) return
    const circle = (c: number[], rM: number) => { const kx = 111320 * Math.cos(c[1] * Math.PI / 180), ky = 110540; return [Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [c[0] + rM * Math.cos(a) / kx, c[1] + rM * Math.sin(a) / ky] })] }
    const ti = new Map((res?.tank_ids || []).map((id, i) => [id, i]))
    ;(mp.getSource('m-tank3d') as GeoJSONSource).setData({ type: 'FeatureCollection', features: m.tanks.filter((t: any) => m.ll[t.id]).flatMap((t: any) => { const lvl = res && ti.has(t.id) ? res.tank_level[k][ti.get(t.id)!] : t.init; const sc = 4
      return [{ type: 'Feature', properties: { c: '#94a3b8', h: (t.elev - m.tanks.reduce((a: number, x: any) => Math.min(a, x.elev), t.elev) + t.max) * sc * 0 + t.max * sc + 30, b: 30 }, geometry: { type: 'Polygon', coordinates: circle(m.ll[t.id], Math.max(6, t.diam / 2)) } },
        { type: 'Feature', properties: { c: '#0284c7', h: 30 + lvl * sc, b: 30 }, geometry: { type: 'Polygon', coordinates: circle(m.ll[t.id], Math.max(5, t.diam / 2 - 1)) } }] }) } as any)
    const nr = rampOf('pressure'); const col = (p: number) => p < nodeBreaks[0] ? nr[0] : p < nodeBreaks[1] ? nr[1] : p < nodeBreaks[2] ? nr[2] : p < nodeBreaks[3] ? nr[3] : nr[4]
    ;(mp.getSource('m-node3d') as GeoJSONSource).setData({ type: 'FeatureCollection', features: res ? feats.nodes.features.filter((f: any) => f.properties.kind === 'junction' && nIdx.has(f.properties.id)).map((f: any) => { const p = res.pressure[k][nIdx.get(f.properties.id)!]; return { type: 'Feature', properties: { c: col(p), h: Math.max(0.5, p) * 3 }, geometry: { type: 'Polygon', coordinates: circle(f.geometry.coordinates, 2.2) } } }) : [] } as any)
  }, [ready, three, res, k, feats, m])

  // ── tools ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  const zoomTo = (ids: string[]) => { const mp = map.current; if (!mp || !m || !ids.length) return; const pts: number[][] = []
    for (const id of ids) { if (m.ll[id]) pts.push(m.ll[id]); else if (m.geom[id]) pts.push(...m.geom[id]) }
    if (!pts.length) return; const b = [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))] as [number, number, number, number]
    if (b[0] === b[2] && b[1] === b[3]) mp.flyTo({ center: [b[0], b[1]], zoom: Math.max(mp.getZoom(), 17) }); else mp.fitBounds(b, { padding: 80, maxZoom: 18 }) }
  const runTrace = (id: string) => { if (!graph || !res || !feats) return toast.error('No results to trace with', { description: 'The trace follows the modelled flow directions at the selected time step.' })
    const start = feats.nodeIndex.has(id) ? id : feats.linkIndex.get(id)?.[tool === 'trace-up' ? 'n1' : 'n2'] || id
    const t = traceFlow(graph, res, k, start, tool === 'trace-up' ? 'up' : 'down'); const ids = [...t.nodes, ...t.links]; select(ids, start)
    setNote(`${tool === 'trace-up' ? 'Upstream' : 'Downstream'} of ${start} at ${stepLabel(res, k)} (Model, ${runLabel(run)}): ${t.links.size} links, ${t.nodes.size} nodes. Follows modelled flow directions; links with no flow are not followed.`) }
  const showDead = () => { if (!m || !graph) return; const d = deadAndDisconnected(m, graph, res, k); select([...d.dead, ...d.disconnected]); zoomTo(d.disconnected.length ? d.disconnected : d.dead)
    setNote(`${d.dead.length} dead ends (junctions with one connection) and ${d.disconnected.length} nodes with no path to a tank or reservoir over links open at ${res ? stepLabel(res, k) : 'the file status'}.`) }
  const finishPoly = () => { if (!m || poly.length < 3) return; const ids = [...Object.entries(m.ll).filter(([, p]) => inPoly(p as number[], poly)).map(([id]) => id), ...Object.entries(m.geom).filter(([, c]: any) => inPoly(c[Math.floor(c.length / 2)], poly)).map(([id]) => id)]
    select(ids); setNote(`${ids.length} elements inside the polygon.`); setTool('select'); setTables(true) }
  // box select: drag a rectangle on the map
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const boxDown = (e: React.MouseEvent) => { if (tool !== 'box') return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setDrag({ x0: e.clientX - r.left, y0: e.clientY - r.top, x1: e.clientX - r.left, y1: e.clientY - r.top }) }
  const boxMove = (e: React.MouseEvent) => { if (!drag) return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setDrag({ ...drag, x1: e.clientX - r.left, y1: e.clientY - r.top }) }
  const boxUp = () => { const mp = map.current; if (!drag || !mp) return; const fs = mp.queryRenderedFeatures([[Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1)], [Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)]], { layers: [...NODE_LAYERS, ...LINK_LAYERS] })
    const ids = [...new Set(fs.map(f => String(f.properties?.id)))]; select(ids); setNote(`${ids.length} elements in the box.`); setDrag(null); setTool('select'); if (ids.length) setTables(true) }
  useEffect(() => { const mp = map.current; if (!mp) return; if (tool === 'box') { mp.dragPan.disable(); mp.boxZoom.disable() } else { mp.dragPan.enable(); mp.boxZoom.enable() } }, [tool, ready])
  const measured = useMemo(() => { let d = 0; for (let i = 1; i < measure.length; i++) { const a = measure[i - 1], b = measure[i]; const kx = 111320 * Math.cos(a[1] * Math.PI / 180); d += Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * 110540) } return d }, [measure])

  // find: element id, [TAGS] tag, or a street name nearby
  const [q, setQ] = useState('')
  const hits = useMemo(() => { if (!feats || q.trim().length < 1) return []; const ql = q.trim().toLowerCase(); const out: { label: string; go: () => void }[] = []
    for (const id of [...feats.nodeIndex.keys(), ...feats.linkIndex.keys()]) if (id.toLowerCase().includes(ql)) { out.push({ label: `${id} · ${feats.kindOf(id)}`, go: () => { select([id], id); zoomTo([id]) } }); if (out.length > 12) break }
    for (const t of m?.tags || []) if (t.tag.toLowerCase().includes(ql)) out.push({ label: `Tag “${t.tag}” · ${t.id}`, go: () => { select([t.id], t.id); zoomTo([t.id]) } })
    for (const s of findStreets(streets, q.trim())) out.push({ label: `Street · ${s.name}`, go: () => { map.current?.flyTo({ center: s.at as any, zoom: 17.5 }) } })
    return out.slice(0, 16) }, [q, feats, streets, m])

  // print / export: map image + legend, scale bar, north arrow, model version, run and time (PNG, or the print sheet → PDF)
  const snapshot = () => { const mp = map.current; if (!mp) return null; const cv = mp.getCanvas(); const b = mp.getBounds(); const kx = 111320 * Math.cos(mp.getCenter().lat * Math.PI / 180); return { img: cv.toDataURL('image/png'), groundW: (b.getEast() - b.getWest()) * kx, w: cv.width, h: cv.height } }
  const exportPng = () => { const s = snapshot(); if (!s || !m) return; const img = new Image(); img.onload = () => { const pad = 70; const c = document.createElement('canvas'); c.width = s.w; c.height = s.h + pad; const g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0); g.fillStyle = '#111'; g.font = `${Math.round(s.w / 70)}px sans-serif`
      g.fillText(`${m.town_name} · ${m.inp} · ${runLabel(run)} · ${res ? stepLabel(res, k) + ' IST' : ''} · Model (EPANET 2.2), not a measurement`, 16, s.h + pad * 0.42)
      g.font = `${Math.round(s.w / 90)}px sans-serif`; g.fillText(`Nodes: ${NODE_THEMES.find(t => t.key === nodeTheme)?.label} ${nodeBreaks.join(' / ')} · Links: ${LINK_THEMES.find(t => t.key === linkTheme)?.label} ${linkBreaks.join(' / ')} · width ≈ ${Math.round(s.groundW)} m · N ↑ · © OpenStreetMap contributors`, 16, s.h + pad * 0.8)
      const a = document.createElement('a'); a.download = `model_map_${m.key}_${res ? stepLabel(res, k).replace(/\D/g, '') : 'static'}.png`; a.href = c.toDataURL('image/png'); a.click() }; img.src = s.img }
  const openPrint = () => { const s = snapshot(); if (s) setSheet({ img: s.img, groundW: s.groundW }) }

  if (!m || !feats) return <Loading />
  const ver = versions.find(v => v.key === key)!; const nDef = NODE_THEMES.find(t => t.key === nodeTheme)!, lDef = LINK_THEMES.find(t => t.key === linkTheme)!
  const counts = m.counts as Record<string, number>
  const cnt = (k2: LayerKey) => k2 === 'junction' ? counts.junctions : k2 === 'reservoir' ? counts.reservoirs : k2 === 'tank' ? counts.tanks : k2 === 'pipe' ? counts.pipes : k2 === 'pump' ? counts.pumps : k2 === 'labels' ? counts.labels : k2 === 'dmas' ? (gis?.dma_polygons?.features?.length ?? 0) : k2 === 'scada' ? (gis?.scada?.features?.length ?? 0) : k2 === 'live' ? (town === 'jhansi' ? SENSORS.length : 0) : counts[k2] ?? 0
  const LegendRows = ({ breaks, ramp, unit, set }: { breaks: number[]; ramp: string[]; unit: string; set: (b: number[]) => void }) => <div className="mm-legend">
    {ramp.map((c, i) => <div key={i} className="mm-leg-row"><i style={{ background: c }} />{i === 0 ? <span>&lt; </span> : <span>{breaks[i - 1]} –</span>}
      {i < 4 ? <input className="inp" type="number" aria-label={`Class break ${i + 1}`} value={breaks[i]} step="any" onChange={e => { const v = +e.target.value; if (!Number.isFinite(v)) return; const b = [...breaks]; b[i] = v; if (b.every((x, j) => j === 0 || x > b[j - 1])) set(b) }} /> : <span> and above</span>} <small>{unit}</small></div>)}
  </div>
  return (<div className="mm" data-testid="model-map" data-open-ms={perf.open} data-step-ms={perf.step}>
    <div className="mm-bar">
      <label className="fld-inline">Version<select className="inp" value={key} onChange={e => { setKey(e.target.value); setRunId('base') }} data-testid="mm-version">{versions.map(v => <option key={v.key} value={v.key}>{v.label} · {v.inp}{v.approved ? ' (approved)' : ' (not approved)'}</option>)}</select></label>
      <label className="fld-inline">Results<select className="inp" value={run?.id || ''} onChange={e => setRunId(e.target.value)} data-testid="mm-run">{runs.map(r => <option key={r.id} value={r.id}>{runLabel(r)}</option>)}</select></label>
      {perf.open != null && <span className="txt s" title="Targets: open < 2 s, time-step change < 100 ms" data-testid="mm-perf">open {perf.open} ms{perf.step != null ? ` · step ${perf.step} ms` : ''}</span>}
      <span className="model-chip" data-testid="model-chip">Model · {ver.label} ({ver.inp}) · {runLabel(run)}</span>
      <span className="sp" />
      <Button size="small" variant="secondary" onClick={() => setTables(!tables)} data-testid="mm-tables">{tables ? 'Hide tables' : 'Tables'}</Button>
      <Button size="small" variant="secondary" onClick={() => setThree(!three)} data-testid="mm-3d" aria-pressed={three}>{three ? '2D' : '3D view'}</Button>
      <Button size="small" variant="secondary" onClick={exportPng} data-testid="mm-png">PNG</Button>
      <Button size="small" variant="secondary" onClick={openPrint} data-testid="mm-print">Print / PDF</Button>
      <Button size="small" variant="secondary" onClick={() => nav('/gis?' + viewParam(map.current, town))} data-testid="mm-show-gis">Show on GIS map</Button>
      <Button size="small" variant="secondary" disabled title="Network editing is not in Phase 1 (M4-12)" data-testid="mm-edit">Edit network · Not in Phase 1</Button>
    </div>
    <div className={'mm-grid' + (el ? ' with-insp' : '')}>
      <aside className="card mm-side" aria-label="Map panel">
        <div className="gis-tabs" role="tablist">{(['layers', 'style', 'find', 'tools'] as const).map(t => <button key={t} role="tab" aria-selected={panel === t} onClick={() => setPanel(t)} data-testid={'mm-panel-' + t}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
        {panel === 'layers' && <div data-testid="mm-layers">{(['Nodes', 'Links', 'Map'] as const).map(gp => <div key={gp}><b className="mm-h">{gp}</b>
          {LAYER_DEF.filter(d => d.group === gp).map(d => { const n = cnt(d.key); const lk = d.group === 'Nodes' ? d.key : d.key === 'pipe' ? 'pipe' : d.key === 'pump' ? 'pump' : 'valve'
            return <div key={d.key} className={'mm-lay' + (n ? '' : ' empty')} data-layer={d.key}><label><input type="checkbox" checked={lay[d.key]} onChange={e => setLay({ ...lay, [d.key]: e.target.checked })} disabled={!n} />
              <SymbolSvg kind={d.key === 'labels' ? 'label' : d.key === 'dmas' || d.key === 'scada' ? 'junction' : d.key} /><span>{d.label}</span><small data-testid={'mm-count-' + d.key}>{n}</small></label>
              {d.group !== 'Map' && n > 0 && <button className={'mm-lbl' + (lbl[lk] ? ' on' : '')} aria-pressed={!!lbl[lk]} title="Labels on / off" onClick={() => setLbl({ ...lbl, [lk]: !lbl[lk] })}>ID</button>}</div> })}
          {gp !== 'Map' && <label className="mm-op">Opacity<input type="range" min={0.2} max={1} step={0.1} value={gp === 'Nodes' ? opacity.nodes : opacity.links} onChange={e => setOpacity({ ...opacity, [gp === 'Nodes' ? 'nodes' : 'links']: +e.target.value })} aria-label={gp + ' opacity'} /></label>}</div>)}
          <div className="txt s" style={{ marginTop: 6 }}>Check-valve pipes: {counts.cv_pipes} · closed links are dashed · symbols as EPANET (pumps and valves mid-link, along the pipe).</div></div>}
        {panel === 'style' && <div data-testid="mm-style">
          <b className="mm-h">Nodes</b><select className="inp" value={nodeTheme} onChange={e => setNodeTheme(e.target.value as NodeTheme)} aria-label="Colour nodes by" data-testid="mm-node-theme">{NODE_THEMES.map(t => <option key={t.key} value={t.key} disabled={t.result && !res}>{t.label}{t.result ? ' (Model result)' : ''}</option>)}</select>
          {nodeTheme !== 'none' && <LegendRows breaks={nodeBreaks} ramp={rampOf(nodeTheme)} unit={nDef.unit(u)} set={setNodeBreaks} />}
          <b className="mm-h">Links</b><select className="inp" value={linkTheme} onChange={e => setLinkTheme(e.target.value as LinkTheme)} aria-label="Colour links by" data-testid="mm-link-theme">{LINK_THEMES.map(t => <option key={t.key} value={t.key} disabled={t.result && !res}>{t.label}{t.result ? ' (Model result)' : ''}</option>)}</select>
          {linkTheme !== 'none' && <LegendRows breaks={linkBreaks} ramp={rampOf(linkTheme)} unit={lDef.unit(u)} set={setLinkBreaks} />}
          <label className="mm-chk"><input type="checkbox" checked={sizeBy} onChange={e => setSizeBy(e.target.checked)} /> Size by value too</label>
          <label className="mm-chk"><input type="checkbox" checked={arrows} onChange={e => setArrows(e.target.checked)} data-testid="mm-arrows" /> Flow arrows (Model, zoom in)</label>
          <label className="mm-chk"><input type="checkbox" checked={numbers} onChange={e => setNumbers(e.target.checked)} /> Show values as numbers</label>
          <div className="txt s">Colour ramps are colour-blind safe (ColorBrewer RdYlBu, viridis). Edit a break to change the classes. Flow and headloss are coloured by size; arrows show direction.</div></div>}
        {panel === 'find' && <div data-testid="mm-find">
          <input className="inp" placeholder="Node or link ID, tag, or street" value={q} onChange={e => setQ(e.target.value)} aria-label="Find" data-testid="mm-find-q" style={{ width: '100%' }} />
          <ul className="mm-hits">{hits.map(h => <li key={h.label}><button onClick={h.go}>{h.label}</button></li>)}{q && !hits.length && <li className="txt s">Nothing found.</li>}</ul>
          <QueryBox onRun={qq => { if (!m || !feats) return; const ids = runQuery(m, feats, res, k, qq); select(ids); zoomTo(ids); setNote(`${ids.length} ${qq.on} where ${qq.attr} ${qq.op} ${qq.value}${['pressure', 'head', 'demand', 'flow', 'velocity', 'headloss', 'status'].includes(qq.attr) ? ` (${qq.when === 'step' ? 'at ' + (res ? stepLabel(res, k) : '') : qq.when === 'any' ? 'at any time' : 'at all times'}, Model)` : ''}.`); if (ids.length) setTables(true) }} hasRes={!!res} /></div>}
        {panel === 'tools' && <div data-testid="mm-tools" className="mm-tools">
          {([['select', 'Select (click)'], ['box', 'Box select'], ['poly', 'Polygon select'], ['measure', 'Measure'], ['trace-down', 'Trace downstream'], ['trace-up', 'Trace upstream']] as [Tool, string][]).map(([t, l]) => <button key={t} className={'fpill ' + (tool === t ? 'on' : '')} aria-pressed={tool === t} onClick={() => setTool(t)} data-testid={'mm-tool-' + t}>{l}</button>)}
          <button className="fpill" onClick={showDead} data-testid="mm-dead">Dead ends and disconnected</button>
          <button className="fpill" onClick={() => { map.current?.fitBounds(m.bbox, { padding: 30 }) }} data-testid="mm-extent">Zoom to extent</button>
          <button className="fpill" onClick={() => { select([]); setEl(null); setNote('') }}>Clear selection</button>
          <div className="txt s">{tool === 'box' ? 'Drag a rectangle on the map.' : tool === 'poly' ? `Click the corners; double-click or “Finish” to close (${poly.length} points).` : tool === 'measure' ? `Click points on the map. Length ${Math.round(measured).toLocaleString('en-IN')} m.` : tool.startsWith('trace') ? 'Click a node or link: the trace follows the modelled flow at the time step shown.' : 'Click an element to inspect it.'}</div>
          {tool === 'poly' && poly.length >= 3 && <Button size="small" onClick={finishPoly}>Finish polygon</Button>}
          {tool === 'measure' && measure.length > 0 && <Button size="small" variant="secondary" onClick={() => setMeasure([])}>Clear measurement</Button>}
          <div className="txt s" style={{ marginTop: 6 }}>Not in Phase 1: what-if (closing valves, pump trips, bursts – M4-13), fire flow, pump optimisation, water quality, 3D simulation.</div>
          <div className="mm-off">{['What-if scenario (M4-13)', 'Fire-flow analysis', 'Pump optimisation', 'Water quality run'].map(x => <button key={x} className="fpill" disabled title="Not in Phase 1">{x}</button>)}</div></div>}
      </aside>
      <div className="mm-mapwrap" onMouseDown={boxDown} onMouseMove={boxMove} onMouseUp={boxUp}>
        <div ref={box} className="mm-map" role="region" aria-label={`Hydraulic model map of ${m.town_name}`} data-c="MapLibre GL" />
        {drag && <div className="mm-drag" style={{ left: Math.min(drag.x0, drag.x1), top: Math.min(drag.y0, drag.y1), width: Math.abs(drag.x1 - drag.x0), height: Math.abs(drag.y1 - drag.y0) }} />}
        <div style={{ position: 'absolute', left: 8, top: 8, zIndex: 3 }}><BasemapPicker streets={streets} compact /></div>
        {note && <div className="ban info mm-note" role="status">{note} <button className="lnk" onClick={() => setNote('')} aria-label="Close note">×</button></div>}
        {res && <TimeBar res={res} k={k} setK={setStep} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} label={runLabel(run)} />}
        {!res && (solving ? <div className="ban info mm-note" role="status">Solving {solving} from its stored set-up in your browser (EPANET 2.2)…</div> : run?.error && <div className="ban err mm-note">{run.error}</div>)}
      </div>
      {el && <Inspector id={el} m={m} feats={feats} res={res} k={k} run={run} gis={gis} town={town} live={live} scada={scadaOf} onClose={() => { setEl(null); const n = new URLSearchParams(sp); n.delete('el'); setSp(n, { replace: true }) }} onShowGis={() => nav('/gis?' + viewParam(map.current, town))} onZoom={() => zoomTo([el])} />}
    </div>
    {tables && <ModelTables m={m} feats={feats} res={res} k={k} sel={selIds} onPick={(id: string) => { select([id], id); zoomTo([id]) }} town={town} run={run} />}
    {sheet && <PrintSheet img={sheet.img} groundW={sheet.groundW} title={`${m.town_name} – hydraulic model`} sub={`${ver.label} · ${m.inp} · ${runLabel(run)}${res ? ' · ' + stepLabel(res, k) + ' IST' : ''}`}
      legend={<div style={{ fontSize: 11 }}><b>Nodes: {nDef.label}</b> {nodeBreaks.join(' / ')} {nDef.unit(u)}<br /><b>Links: {lDef.label}</b> {linkBreaks.join(' / ')} {lDef.unit(u)}</div>}
      notes={['Model values (EPANET 2.2), not measurements.', `Coordinates: ${m.crs.method.split(';')[0]}.`, 'Streets © OpenStreetMap contributors (ODbL).']} onClose={() => setSheet(null)} />}
  </div>)
}

function QueryBox({ onRun, hasRes }: { onRun: (q: Query) => void; hasRes: boolean }) {
  const [q, setQ] = useState<Query>({ on: 'links', attr: 'velocity', op: '>', value: 2, when: 'step' })
  const attrs = q.on === 'nodes' ? [['pressure', 'Pressure (Model)'], ['head', 'Head (Model)'], ['demand', 'Demand (Model)'], ['elev', 'Elevation'], ['base_demand', 'Base demand']] : [['velocity', 'Velocity (Model)'], ['flow', 'Flow (Model, size)'], ['headloss', 'Unit headloss (Model)'], ['status', 'Status (0 closed, 1 open)'], ['diameter', 'Diameter'], ['length', 'Length'], ['roughness', 'Roughness']]
  const isRes = ['pressure', 'head', 'demand', 'velocity', 'flow', 'headloss', 'status'].includes(q.attr)
  return <form className="mm-query" onSubmit={e => { e.preventDefault(); onRun(q) }} data-testid="mm-query"><b className="mm-h">Select by query</b>
    <select className="inp" value={q.on} onChange={e => { const on = e.target.value as Query['on']; setQ({ ...q, on, attr: on === 'nodes' ? 'pressure' : 'velocity', value: on === 'nodes' ? 7 : 2, op: on === 'nodes' ? '<' : '>' }) }} aria-label="Element"><option value="links">Links</option><option value="nodes">Nodes</option></select>
    <select className="inp" value={q.attr} onChange={e => setQ({ ...q, attr: e.target.value })} aria-label="Attribute">{attrs.map(([v, l]) => <option key={v} value={v} disabled={!hasRes && /Model/.test(l)}>{l}</option>)}</select>
    <div style={{ display: 'flex', gap: 4 }}><select className="inp" value={q.op} onChange={e => setQ({ ...q, op: e.target.value as Query['op'] })} aria-label="Operator" style={{ width: 56 }}><option>&gt;</option><option>&lt;</option><option>=</option></select>
      <input className="inp" type="number" step="any" value={q.value} onChange={e => setQ({ ...q, value: +e.target.value })} aria-label="Value" style={{ flex: 1 }} /></div>
    {isRes && <select className="inp" value={q.when} onChange={e => setQ({ ...q, when: e.target.value as Query['when'] })} aria-label="When"><option value="step">at the time step shown</option><option value="any">at any time</option><option value="all">at all times</option></select>}
    <Button size="small" type="submit" data-testid="mm-query-run">Select</Button></form>
}

export function TimeBar({ res, k, setK, playing, setPlaying, speed, setSpeed, label }: { res: RunResult; k: number; setK: (k: number) => void; playing: boolean; setPlaying: (p: boolean) => void; speed: number; setSpeed: (s: number) => void; label: string }) {
  const n = res.times.length
  return <div className="mm-time" role="group" aria-label="Time bar" data-testid="mm-time" onMouseDown={e => e.stopPropagation()}>
    <button className="btn btn-secondary" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'} data-testid="mm-play">{playing ? '❚❚' : '▶'}</button>
    <button className="btn btn-secondary" onClick={() => setK(Math.max(0, k - 1))} aria-label="Previous step" disabled={k === 0}>‹</button>
    <input type="range" min={0} max={n - 1} value={k} onChange={e => setK(+e.target.value)} aria-label="Time step" aria-valuetext={stepLabel(res, k) + ' IST'} data-testid="mm-step" onKeyDown={e => { if (e.key === ' ') { e.preventDefault(); setPlaying(!playing) } }} />
    <button className="btn btn-secondary" onClick={() => setK(Math.min(n - 1, k + 1))} aria-label="Next step" disabled={k === n - 1}>›</button>
    <b className="mm-clock" data-testid="mm-clock">{stepLabel(res, k)} IST</b>
    <select className="inp" value={speed} onChange={e => setSpeed(+e.target.value)} aria-label="Play speed" style={{ width: 64 }}>{[0.5, 1, 2, 4].map(s => <option key={s} value={s}>{s}×</option>)}</select>
    <span className="txt s mm-tlabel">Model · {label} · step {k + 1} of {n}</span>
  </div>
}
