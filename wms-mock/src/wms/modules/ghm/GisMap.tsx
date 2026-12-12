// WEB-M4-01 GIS map · M4-04 feature panel · M4-09 source-to-end trace · M4-10 valve isolation · M4-12 simulation results
// · M4-16 pressure heatmap. MapLibre GL (BSD-3) on the delivered network decoded from Voltas-main (MIT); model values are
// EPANET 2.2 results precomputed at build time (scripts/build-gis.mjs) and always labelled "modelled".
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
import { Link } from 'react-router-dom'
import { getDB } from '@mock/db'
import { m2Route } from '../../spec/registry'
import type { Screen } from '../../spec/registry'

const TOWN: Record<string, string> = { ulb_jhs: 'jhansi', ulb_brl: 'bareilly', ulb_lkp: 'lakhimpur', ulb_fkb: 'farrukhabad', ulb_etw: 'etawah' }
const LOADERS: Record<string, () => Promise<any>> = { jhansi: () => import('./data/jhansi.json'), bareilly: () => import('./data/bareilly.json'), lakhimpur: () => import('./data/lakhimpur.json'), farrukhabad: () => import('./data/farrukhabad.json'), etawah: () => import('./data/etawah.json') }
const MODELS: Record<string, () => Promise<any>> = { jhansi: () => import('./data/jhansi.model.json') }
import INDEX from './data/index.json'
type Mode = 'map' | 'trace' | 'isolate' | 'sim' | 'heat'
const MODE_OF: Record<string, Mode> = { 'WEB-M4-09': 'trace', 'WEB-M4-10': 'isolate', 'WEB-M4-12': 'sim', 'WEB-M4-16': 'heat' }
const DIA_COL = ['interpolate', ['linear'], ['get', 'dia'], 100, '#60a5fa', 200, '#2563eb', 300, '#1e3a8a']
const P_COL = ['interpolate', ['linear'], ['get', 'p'], 0, '#dc2626', 12, '#f97316', 21, '#eab308', 30, '#22c55e', 45, '#0e7490']

export function GisMap({ screen }: { screen: Screen }) {
  const { scope } = useSession(); const ui = useUi();
  // M4-08 filter by DMA / Sub-DMA; follows the scope bar when the picked area exists in the delivered GIS.
  const scopeArea = (() => { const n = getDB().org.find(x => x.id === (scope.sub || scope.dma)); if (!n) return ''; return n.kind === 'sub_dma' ? 'Sub-DMA' + n.code.replace('SDMA-', '') : n.code })()
  const [area, setArea] = useState(scopeArea)
  useEffect(() => setArea(scopeArea), [scopeArea]); const town = TOWN[scope.ulb || 'ulb_jhs'] || 'jhansi'
  const info = (INDEX as any[]).find(x => x.key === town)
  const [g, setG] = useState<any>(null); const [model, setModel] = useState<any>(null); const [mode, setMode] = useState<Mode>(MODE_OF[screen.id] || 'map')
  const [sel, setSel] = useState<{ layer: string; props: any } | null>(null); const [peak, setPeak] = useState(false); const [online, setOnline] = useState(false)
  const [lay, setLay] = useState({ dmas: true, pipes: true, nodes: false, valves: true, consumers: screen.id === 'WEB-M4-04', tanks: true, plants: true })
  const [result, setResult] = useState<any>(null)
  const box = useRef<HTMLDivElement>(null); const map = useRef<MLMap | null>(null)
  const { data: live } = useLive('OHT7')
  useEffect(() => { setG(null); setModel(null); setResult(null); LOADERS[town]().then(m => setG(m.default || m)); (MODELS[town]?.() || Promise.resolve(null)).then(m => setModel(m ? (m.default || m) : null)) }, [town])

  // graph for traces: node → [pipe, other node]
  const graph = useMemo(() => { if (!g) return null; const adj = new Map<string, [string, string][]>(); for (const f of g.pipes.features) { const { id, from, to } = f.properties; if (!from || !to) continue; (adj.get(from) || adj.set(from, []).get(from)!).push([id, to]); (adj.get(to) || adj.set(to, []).get(to)!).push([id, from]) } return adj }, [g])
  const pres = model ? (peak ? model.peak : model.base) : null

  useEffect(() => {
    if (!g || !box.current) return
    const dark = document.documentElement.classList.contains('dark')
    const m = new maplibregl.Map({ container: box.current, attributionControl: { compact: true, customAttribution: 'Network: Voltas-main (MIT) · EPANET 2.2' },
      style: { version: 8, sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap contributors' } },
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': dark ? '#18181b' : '#f4f4f5' } }, { id: 'osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } }] },
      bounds: g.bbox, fitBoundsOptions: { padding: 30 } })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right'); m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    m.on('load', () => {
      const src = (id: string, data: any) => m.addSource(id, { type: 'geojson', data, promoteId: 'id' })
      src('dmas', g.dmas); src('pipes', g.pipes); src('nodes', g.nodes); src('valves', g.valves); src('consumers', g.consumers); src('tanks', g.tanks)
      // M4-36: treatment plants as their own layer. The delivered GIS has no WTP geometry, so the point is placed at the
      // network inlet (first tank) with "position indicative" in its details; the link opens the M2 plant view.
      const t0 = g.tanks.features[0]?.geometry.coordinates || g.center
      src('plants', { type: 'FeatureCollection', features: g.ulb_id === 'ulb_jhs' ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [t0[0] - 0.004, t0[1] + 0.006] }, properties: { id: 'WTP-JHS', name: 'Jhansi WTP 225 MLD', capacity: '225 MLD', indicative: true } }] : [] })
      src('hl', { type: 'FeatureCollection', features: [] }); src('heat', { type: 'FeatureCollection', features: [] })
      m.addLayer({ id: 'dmas-fill', type: 'fill', source: 'dmas', filter: ['==', ['slice', ['get', 'label'], 0, 4], 'DMA-'], paint: { 'fill-color': '#6366f1', 'fill-opacity': 0.05 } })
      m.addLayer({ id: 'dmas-line', type: 'line', source: 'dmas', paint: { 'line-color': '#6366f1', 'line-width': ['case', ['==', ['slice', ['get', 'label'], 0, 4], 'Sub-'], 1, 2], 'line-dasharray': [3, 2] } })
      m.addLayer({ id: 'dmas-label', type: 'symbol', source: 'dmas', filter: ['==', ['slice', ['get', 'label'], 0, 4], 'DMA-'], layout: { 'text-field': ['get', 'label'], 'text-size': 12 }, paint: { 'text-color': '#4338ca', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['interpolate', ['linear'], ['get', 'w'], 0, 0, 1, 1], 'heatmap-radius': 28, 'heatmap-opacity': 0.75,
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.3, '#fde68a', 0.6, '#f97316', 1, '#b91c1c'] } })
      m.addLayer({ id: 'pipes', type: 'line', source: 'pipes', paint: { 'line-color': DIA_COL as any, 'line-width': ['interpolate', ['linear'], ['get', 'dia'], 100, 1.5, 350, 4] } })
      m.addLayer({ id: 'hl-line', type: 'line', source: 'hl', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['coalesce', ['get', 'c'], '#f59e0b'], 'line-width': 6, 'line-opacity': 0.85 } })
      m.addLayer({ id: 'consumers', type: 'circle', source: 'consumers', minzoom: 15, paint: { 'circle-radius': 2.5, 'circle-color': '#64748b' } })
      m.addLayer({ id: 'nodes', type: 'circle', source: 'nodes', paint: { 'circle-radius': 3, 'circle-color': pres ? '#000' : '#0f172a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } })
      m.addLayer({ id: 'valves', type: 'circle', source: 'valves', paint: { 'circle-radius': 5, 'circle-color': ['match', ['get', 'kind'], 'Isolation', '#0d9488', 'Scour', '#a16207', '#7c3aed'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } })
      m.addLayer({ id: 'tanks', type: 'circle', source: 'tanks', paint: { 'circle-radius': 9, 'circle-color': '#0284c7', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      m.addLayer({ id: 'tanks-label', type: 'symbol', source: 'tanks', layout: { 'text-field': ['get', 'id'], 'text-offset': [0, 1.4], 'text-size': 11 }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'plants', type: 'circle', source: 'plants', paint: { 'circle-radius': 11, 'circle-color': '#15803d', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      m.addLayer({ id: 'plants-label', type: 'symbol', source: 'plants', layout: { 'text-field': ['get', 'name'], 'text-offset': [0, 1.5], 'text-size': 11 }, paint: { 'text-halo-color': '#fff', 'text-halo-width': 1.5 } })
      m.addLayer({ id: 'hl-pt', type: 'circle', source: 'hl', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 8, 'circle-color': ['coalesce', ['get', 'c'], '#f59e0b'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      for (const l of ['pipes', 'nodes', 'valves', 'consumers', 'tanks', 'plants']) {
        m.on('click', l, (e: any) => { const f = e.features?.[0]; if (f) setSel({ layer: l, props: f.properties }) })
        m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer' }); m.on('mouseleave', l, () => { m.getCanvas().style.cursor = '' })
      }
      if (screen.id === 'WEB-M4-04') setSel({ layer: 'pipes', props: g.pipes.features[37].properties })
      if (screen.id === 'WEB-M4-09') setSel({ layer: 'tanks', props: g.tanks.features[0]?.properties })
      if (screen.id === 'WEB-M4-10') setSel({ layer: 'pipes', props: g.pipes.features.find((f: any) => f.properties.id === 'P-118')?.properties || g.pipes.features[0].properties })
      ;(m as any)._ready = true; (m as any).fire('wms-ready')
    })
    map.current = m
    return () => { m.remove(); map.current = null }
  }, [g])

  const whenReady = (fn: (m: MLMap) => void) => { const m = map.current; if (!m) return; if ((m as any)._ready) fn(m); else m.once('wms-ready' as any, () => fn(m)) }
  useEffect(() => whenReady(m => { for (const [k, v] of Object.entries(lay)) for (const id of k === 'dmas' ? ['dmas-fill', 'dmas-line', 'dmas-label'] : k === 'tanks' ? ['tanks', 'tanks-label'] : k === 'plants' ? ['plants', 'plants-label'] : [k]) m.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none') }), [lay, g])
  useEffect(() => whenReady(m => m.setLayoutProperty('osm', 'visibility', online ? 'visible' : 'none')), [online, g])
  useEffect(() => whenReady(m => { if (!g) return; const f = (g.dmas.features as any[]).find(x => x.properties.label === area)
    if (!f) { m.fitBounds(g.bbox, { padding: 30 }); m.setPaintProperty('dmas-fill', 'fill-opacity', 0.05); return }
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
  }), [mode, pres, g])

  const highlight = (pipes: string[], pts: any[] = [], c = '#f59e0b') => whenReady(m => (m.getSource('hl') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [...g.pipes.features.filter((f: any) => pipes.includes(f.properties.id)).map((f: any) => ({ ...f, properties: { c } })), ...pts] }))
  const runTrace = () => {
    if (!graph || !sel) return; let start = sel.props.id
    if (sel.layer === 'pipes') start = sel.props.from; if (sel.layer === 'tanks') { const n = g.nodes.features.find((f: any) => f.properties.id === sel.props.id); start = n?.properties.id || start }
    if (!graph.has(start)) { const t = g.tanks.features[0]; start = t?.properties.id; if (!graph.has(start)) return toast.error('No network connection from this feature') }
    const seen = new Set([start]); const pipes = new Set<string>(); const q = [start]
    while (q.length) { const n = q.shift()!; for (const [pid, o] of graph.get(n) || []) { const fl = pres?.flow[pid]; const pf = g.pipes.features.find((f: any) => f.properties.id === pid)?.properties
        if (fl !== undefined && pf && ((fl >= 0 && pf.to !== o) || (fl < 0 && pf.from !== o))) continue // follow modelled flow direction downstream
        pipes.add(pid); if (!seen.has(o)) { seen.add(o); q.push(o) } } }
    const cons = g.consumers.features.filter((c: any) => pipes.has(c.properties.pipe) || seen.has(c.properties.node)).length
    highlight([...pipes]); setResult({ kind: 'trace', pipes: pipes.size, nodes: seen.size, consumers: cons, from: start, len: Math.round(g.pipes.features.filter((f: any) => pipes.has(f.properties.id)).reduce((a: number, f: any) => a + f.properties.len, 0)) })
  }
  const runIsolate = () => {
    if (!graph || !sel || sel.layer !== 'pipes') return toast.info('Select a pipe first')
    const valveOn = new Map<string, any>(); g.valves.features.filter((v: any) => v.properties.kind === 'Isolation').forEach((v: any) => valveOn.set(v.properties.pipe, v))
    const pipes = new Set<string>([sel.props.id]); const closes: any[] = []; const q: string[] = [sel.props.from, sel.props.to].filter(Boolean); const seen = new Set(q)
    if (valveOn.has(sel.props.id)) closes.push(valveOn.get(sel.props.id))
    while (q.length) { const n = q.shift()!; for (const [pid, o] of graph.get(n) || []) { if (pipes.has(pid)) continue
        if (valveOn.has(pid)) { if (!closes.includes(valveOn.get(pid))) closes.push(valveOn.get(pid)); continue }
        pipes.add(pid); if (!seen.has(o)) { seen.add(o); q.push(o) } } }
    const cons = g.consumers.features.filter((c: any) => pipes.has(c.properties.pipe)).length
    highlight([...pipes], closes.map(v => ({ ...v, properties: { c: '#dc2626' } })), '#dc2626')
    setResult({ kind: 'isolate', pipes: pipes.size, consumers: cons, valves: closes.map(v => v.properties.id + (v.properties.operable ? '' : ' (not operable)')), len: Math.round(g.pipes.features.filter((f: any) => pipes.has(f.properties.id)).reduce((a: number, f: any) => a + f.properties.len, 0)) })
  }
  useEffect(() => { if (g && sel && graph && !result) { if (mode === 'trace' && screen.id === 'WEB-M4-09') runTrace(); if (mode === 'isolate' && screen.id === 'WEB-M4-10') runIsolate() } }, [sel, graph, model])
  useEffect(() => { if (map.current && (map.current as any)._ready) { map.current.setPaintProperty('bg', 'background-color', ui.theme === 'dark' ? '#18181b' : '#f4f4f5') } }, [ui.theme])

  const p = sel?.props; const mp = (id: string) => pres?.pressure[id]
  return (<Page id={screen.id} title="GIS map" sub={`${info?.name || town} · delivered network ${info?.inp || ''} · ${info?.pipes} pipes · ${info?.nodes} nodes · ${info?.consumers} service points`}
    actions={<><Button size="small" variant="secondary" onClick={() => toast.success('Export started', { description: 'GeoJSON + .inp of the current filter; written to Exports (WEB-M4-17).' })}>Export</Button></>}>
    <div className="gis-modes" role="tablist" style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
      {([['map', 'Map'], ['trace', 'Source-to-end trace'], ['isolate', 'Valve isolation'], ['sim', 'Simulation results'], ['heat', 'Pressure heatmap']] as [Mode, string][]).map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={'fpill ' + (mode === k ? 'on' : '')} onClick={() => { setMode(k); setResult(null); highlight([]) }}>{l}</button>)}
    </div>
    {!g ? <Loading /> : <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr 300px', gap: 12, height: 'calc(100vh - 230px)', minHeight: 460 }}>
      <aside className="card" style={{ padding: 12, overflow: 'auto' }} aria-label="Layers">
        <b style={{ fontWeight: 500 }}>Layers</b>
        {Object.entries({ dmas: 'DMA / Sub-DMA boundaries', pipes: 'Pipes (by diameter)', valves: 'Valves', tanks: 'Tanks / OHT', plants: 'Treatment plants (WTP)', nodes: 'Junctions', consumers: 'Service points (zoom in)' }).map(([k, l]) => <label key={k} style={{ display: 'flex', gap: 6, margin: '6px 0', fontSize: 12.5 }}><input type="checkbox" checked={(lay as any)[k]} onChange={e => setLay({ ...lay, [k]: e.target.checked })} />{l}</label>)}
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>Zoom to area</b>
        <select className="inp" aria-label="Zoom to DMA or Sub-DMA" data-testid="gis-area" value={area} onChange={e => setArea(e.target.value)} style={{ width: '100%', margin: '6px 0' }}>
          <option value="">Whole network</option>{(g.dmas.features as any[]).filter(f => /^(DMA-|Sub-)/.test(f.properties.label)).map(f => <option key={f.properties.label} value={f.properties.label}>{f.properties.label.replace('Sub-DMA', 'Sub-DMA ')}</option>)}</select>
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>Basemap</b>
        <label style={{ display: 'flex', gap: 6, margin: '6px 0', fontSize: 12.5 }}><input type="radio" checked={!online} onChange={() => setOnline(false)} />Plain (offline)</label>
        <label style={{ display: 'flex', gap: 6, margin: '6px 0', fontSize: 12.5 }}><input type="radio" checked={online} onChange={() => setOnline(true)} />OpenStreetMap (online)</label>
        <hr style={{ margin: '8px 0', borderColor: 'var(--border-base)' }} />
        <b style={{ fontWeight: 500 }}>Legend</b>
        <div style={{ fontSize: 12, lineHeight: '22px' }}><Sw c="#60a5fa" /> Pipe DN 100 · <Sw c="#1e3a8a" /> DN 300+<br /><Sw c="#0d9488" r /> Isolation valve<br /><Sw c="#7c3aed" r /> Control valve (FCV)<br /><Sw c="#a16207" r /> Scour valve<br /><Sw c="#0284c7" r /> Tank / OHT<br /><Sw c="#15803d" r /> Treatment plant
          {(mode === 'sim' || mode === 'heat') && <><br /><b style={{ fontWeight: 500 }}>Modelled pressure</b><br /><Sw c="#dc2626" r /> &lt; 12 m · <Sw c="#eab308" r /> 12–21 m<br /><Sw c="#22c55e" r /> 21–30 m · <Sw c="#0e7490" r /> &gt; 30 m</>}</div>
      </aside>
      <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-base)' }}>
        <div ref={box} style={{ position: 'absolute', inset: 0 }} data-c="MapLibre GL" aria-label={`Map of ${info?.name}`} role="region" />
        {(mode === 'sim' || mode === 'heat') && <div className="ban warn" role="note" style={{ position: 'absolute', left: 8, top: 8, right: 60, margin: 0 }}>{model ? <>Modelled, {peak ? 'peak × 2.5' : 'base demand'}, steady state – EPANET 2.2 solved when this build was made. Not a measurement.</> : <>No model results for {info?.name}: {info?.model_note}</>}</div>}
      </div>
      <aside className="card" style={{ padding: 12, overflow: 'auto' }} aria-label="Details">
        {mode === 'trace' && <Tool title="Source-to-end trace" hint="Select a tank, node or pipe, then trace downstream along the modelled flow direction." onRun={runTrace} r={result} />}
        {mode === 'isolate' && <Tool title="Valve isolation trace" hint="Select a pipe; the trace finds the isolation valves to close and who loses supply." onRun={runIsolate} r={result} />}
        {(mode === 'sim' || mode === 'heat') && model && <div style={{ marginBottom: 10 }}><b style={{ fontWeight: 500 }}>Scenario</b><div style={{ display: 'flex', gap: 6, marginTop: 6 }}>{['Base demand', 'Peak × 2.5'].map((l, i) => <button key={l} className={'fpill ' + (peak === !!i ? 'on' : '')} aria-pressed={peak === !!i} onClick={() => setPeak(!!i)}>{l}</button>)}</div>
          <div className="subtle" style={{ fontSize: 12, marginTop: 6 }}>{Object.values(pres!.pressure as Record<string, number>).filter(v => v < 21).length} of {Object.keys(pres!.pressure).length} nodes below 21 m terminal pressure.</div>
          <h3 className="h">Simulated vs live · OHT level</h3><dl className="kv"><dt>Modelled</dt><dd>1.00 m (initial level in the model)</dd><dt>Live</dt><dd>{live['LIT 701'] ? <LiveValue id="LIT 701" r={live['LIT 701']} /> : '—'}</dd></dl>
          <div className="subtle" style={{ fontSize: 11, marginTop: 4 }}>A disagreement is as likely to be the model as the instrument (base demand only).</div></div>}
        {!p ? <div className="subtle" style={{ fontSize: 12 }}>Click a pipe, valve, tank or point on the map.</div> : <div data-screen-id="WEB-M4-04">
          <b style={{ fontWeight: 500 }}>{sel!.layer === 'pipes' ? 'Pipe' : sel!.layer === 'valves' ? `${p.kind} valve` : sel!.layer === 'tanks' ? 'Tank' : sel!.layer === 'plants' ? 'Treatment plant' : sel!.layer === 'consumers' ? 'Service point' : 'Junction'} {p.id}</b>
          <dl className="kv" style={{ marginTop: 8 }}>
            {sel!.layer === 'pipes' && <><dt>Diameter</dt><dd>DN {p.dia}</dd><dt>Material</dt><dd>{p.mat ?? <i>not surveyed</i>}</dd><dt>Length (model)</dt><dd>{p.len} m</dd><dt>Length (drawn)</dt><dd>{p.len_geo} m</dd><dt>Road</dt><dd>{p.road ?? <i>not surveyed</i>}</dd><dt>DMA</dt><dd>{p.dma ?? '—'} {p.sub ? '/ ' + p.sub : ''}</dd><dt>From → to</dt><dd>{p.from} → {p.to}</dd>
              {pres && <><dt>Modelled flow</dt><dd>{pres.flow[p.id]} L/s</dd><dt>Modelled velocity</dt><dd>{pres.velocity[p.id]} m/s</dd></>}</>}
            {sel!.layer === 'nodes' && <><dt>Elevation</dt><dd>{p.elev} m</dd><dt>Base demand</dt><dd>{p.demand} L/s</dd><dt>DMA</dt><dd>{p.dma ?? '—'}</dd>{pres && <><dt>Modelled pressure</dt><dd>{mp(p.id)} m</dd></>}</>}
            {sel!.layer === 'valves' && <><dt>Kind</dt><dd>{p.kind}</dd>{p.pipe && <><dt>On pipe</dt><dd>{p.pipe}</dd></>}{p.operable !== undefined && <><dt>Operable</dt><dd>{p.operable ? 'Yes' : 'No'}</dd></>}{p.setting && <><dt>Setting</dt><dd>{Number(p.setting).toFixed(1)}</dd></>}</>}
            {sel!.layer === 'tanks' && <><dt>Elevation</dt><dd>{p.elev} m</dd><dt>Max level</dt><dd>{p.max_level} m</dd><dt>Diameter</dt><dd>{p.dia} m</dd><dt>Live level</dt><dd>{live['LIT 701'] ? <LiveValue id="LIT 701" r={live['LIT 701']} /> : '—'}</dd></>}
            {sel!.layer === 'plants' && <><dt>Name</dt><dd>{p.name}</dd><dt>Capacity</dt><dd>{p.capacity}</dd><dt>Position</dt><dd>Indicative (no WTP geometry in the delivered GIS)</dd><dt>Plant view</dt><dd><Link to={m2Route('plant', 'WTP')} data-testid="gis-wtp-link">Open SCADA plant view</Link></dd></>}
            {sel!.layer === 'consumers' && <><dt>DMA</dt><dd>{p.dma} / {p.sub}</dd><dt>Linked to</dt><dd>{p.pipe || p.node} · {p.dist} m{p.guessed ? ' (guessed link)' : ''}</dd><dt>Base flow</dt><dd>{p.base} L/s</dd></>}
          </dl>
          {sel!.layer === 'consumers' && <div className="subtle" style={{ fontSize: 11 }}>Service points come from the delivered GIS. Consumer names are not on the map (masking).</div>}
        </div>}
      </aside>
    </div>}
  </Page>)
}
function Sw({ c, r }: { c: string; r?: boolean }) { return <span aria-hidden style={{ display: 'inline-block', width: r ? 10 : 16, height: r ? 10 : 4, borderRadius: r ? 5 : 2, background: c, verticalAlign: 'middle', marginRight: 4 }} /> }
function Tool({ title, hint, onRun, r }: { title: string; hint: string; onRun: () => void; r: any }) {
  return <div style={{ marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid var(--border-base)' }}><b style={{ fontWeight: 500 }}>{title}</b><div className="subtle" style={{ fontSize: 12, margin: '4px 0 8px' }}>{hint}</div><Button size="small" onClick={onRun}>Run trace</Button>
    {r && <dl className="kv" style={{ marginTop: 8 }} aria-live="polite">{r.kind === 'trace' ? <><dt>From</dt><dd>{r.from}</dd><dt>Downstream pipes</dt><dd>{r.pipes} · {r.len.toLocaleString('en-IN')} m</dd><dt>Nodes</dt><dd>{r.nodes}</dd><dt>Service points</dt><dd>{r.consumers}</dd></>
      : <><dt>Valves to close</dt><dd>{r.valves.length ? r.valves.join(', ') : 'None found – no isolation valve bounds this pipe'}</dd><dt>Pipes isolated</dt><dd>{r.pipes} · {r.len.toLocaleString('en-IN')} m</dd><dt>Service points without water</dt><dd>{r.consumers}</dd></>}</dl>}
    {r && <div style={{ marginTop: 6 }}><Status v={r.kind === 'trace' ? 'acknowledged' : 'critical'} label={r.kind === 'trace' ? 'Trace shown in amber' : 'Isolated section shown in red'} /></div>}</div>
}
