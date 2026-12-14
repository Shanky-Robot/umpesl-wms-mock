// Read-only P&ID canvas (SCADA viewer › Site P&IDs and the DWG import preview): realistic images at their positions,
// pipes in medium colours, a value field beside every bound instrument, the source drawing as a switchable underlay.
// Pan by dragging, zoom with the buttons or Ctrl + wheel; the zoom is kept when a card closes. No control (SEC-01).
import { useEffect, useMemo, useRef, useState } from 'react'
import { M2DATA } from '../../../spec/registry'
import { MEDIA, type Medium } from './dwg'

const IMG: Record<string, string> = M2DATA.IMG
export interface CanvasNode { id: string; t: string; x: number; y: number; l: string; tag?: string; z?: number }
export interface CanvasEdge { id: string; source: string; target: string; m?: string }
export interface LiveRow { id: string; value: number; unit: string; dec: number; age_s: number; state: string; di?: string; label?: string; lo?: number; hi?: number }
const PASSIVE = new Set(['NRV', 'ARV', 'TCV', 'PIPE', 'OHT', 'CWR', 'TW', 'CFP', 'RSF', 'CLF'])
const fmtAge = (a: number) => a < 60 ? `${Math.round(a)} s` : a < 3600 ? `${Math.round(a / 60)} min` : `${Math.round(a / 3600)} h`

export function valueText(r: LiveRow | undefined) {
  if (!r) return { v: '–', u: '', cls: 'nd', age: 'No data' }
  if (r.di) return { v: r.value >= 0.5 ? r.di : r.di === 'OPEN' ? 'CLOSED' : 'STOP', u: '', cls: r.state === 'stale' ? 'stale' : r.state === 'alarm' ? 'alm' : '', age: fmtAge(r.age_s) }
  return { v: r.value.toLocaleString('en-IN', { minimumFractionDigits: r.dec, maximumFractionDigits: r.dec }), u: r.unit, cls: r.state === 'stale' ? 'stale' : r.state === 'alarm' ? 'alm' : '', age: r.state === 'stale' ? 'Stale · ' + fmtAge(r.age_s) : r.state === 'alarm' ? 'P1 alarm' : fmtAge(r.age_s) }
}

export function PidCanvas({ w, h, nodes, edges = [], paths = [], underlay, live, showUnder = true, showValues = true, onPick, picked, height = 640, label }: {
  w: number; h: number; nodes: CanvasNode[]; edges?: CanvasEdge[]; paths?: { d: string; m: string }[]; underlay?: string; live?: Record<string, LiveRow>
  showUnder?: boolean; showValues?: boolean; onPick?: (n: CanvasNode) => void; picked?: string | null; height?: number; label: string
}) {
  const wrap = useRef<HTMLDivElement>(null); const [z, setZ] = useState(0); const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null)
  // first fit: the whole sheet in the frame; later the user's zoom is kept (also across live refreshes)
  useEffect(() => { if (!z && wrap.current) setZ(Math.min(1.2, Math.max(0.35, (wrap.current.clientWidth - 16) / w))) }, [w, z])
  const under = useMemo(() => underlay ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(underlay) : '', [underlay])
  const byId = useMemo(() => Object.fromEntries(nodes.map(n => [n.id, n])), [nodes])
  const zoom = (f: number) => setZ(v => Math.min(3, Math.max(0.25, +(v * f).toFixed(2))))
  const onWheel = (e: React.WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15) } }
  const down = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest('button')) return; const el = wrap.current!; drag.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop } }
  const move = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; const el = wrap.current!; el.scrollLeft = d.l - (e.clientX - d.x); el.scrollTop = d.t - (e.clientY - d.y) }
  const s = z || 1
  return (<div className="pidc">
    <div className="pidc-bar" role="toolbar" aria-label="Zoom">
      <button type="button" className="btn btn-secondary" aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button>
      <span className="subtle" aria-live="polite">{Math.round(s * 100)} %</span>
      <button type="button" className="btn btn-secondary" aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
      <button type="button" className="btn btn-secondary" onClick={() => setZ(Math.min(1.2, Math.max(0.35, ((wrap.current?.clientWidth || w) - 16) / w)))}>Fit</button>
    </div>
    <div ref={wrap} className="pidc-wrap" style={{ height }} onWheel={onWheel} onPointerDown={down} onPointerMove={move} onPointerUp={() => drag.current = null} onPointerLeave={() => drag.current = null}>
      <div className="pidc-cv" role="img" aria-label={label} style={{ width: w * s, height: h * s }}>
        <div style={{ width: w, height: h, transform: `scale(${s})`, transformOrigin: '0 0', position: 'relative' }}>
          {under && showUnder && <img className="pidc-under" src={under} alt="" width={w} height={h} draggable={false} />}
          <svg width={w} height={h} className="pidc-pipes" aria-hidden="true">
            {paths.map((p, i) => { const c = MEDIA[(p.m as Medium)]?.c || MEDIA.clear.c; return <g key={i}><path d={p.d} fill="none" stroke={c[0]} strokeWidth={6} strokeLinejoin="round" opacity={0.9} /><path d={p.d} fill="none" stroke={c[1]} strokeWidth={3.4} strokeLinejoin="round" /></g> })}
            {edges.map(e => { const a = byId[e.source], b = byId[e.target]; if (!a || !b) return null; const za = a.z || 64, zb = b.z || 64
              const x1 = a.x + za / 2, y1 = a.y + za / 2, x2 = b.x + zb / 2, y2 = b.y + zb / 2, mx = (x1 + x2) / 2; const d = `M${x1} ${y1}H${mx}V${y2}H${x2}`
              const c = MEDIA[(e.m as Medium) || 'clear']?.c || MEDIA.clear.c
              return <g key={e.id}><path d={d} fill="none" stroke={c[0]} strokeWidth={7} strokeLinejoin="round" /><path d={d} fill="none" stroke={c[1]} strokeWidth={4} strokeLinejoin="round" /></g> })}
          </svg>
          {nodes.map(n => { const z0 = n.z || 64; const r = n.tag ? live?.[n.tag] : undefined; const vt = valueText(r); const sig = !!n.tag && !PASSIVE.has(n.t)
            return <div key={n.id} className="pidc-n" style={{ left: n.x, top: n.y }}>
              <button type="button" className={'pidc-sym' + (picked === n.id ? ' on' : '')} style={{ width: z0, height: z0 }} title={`${n.l}${n.tag ? '' : ' · not bound to a tag'}`} aria-label={`${n.l}${sig && showValues ? ` ${vt.v} ${vt.u}, ${vt.age}` : ''}`} onClick={() => onPick?.(n)}>
                <img src={IMG[n.t] || IMG.PIPE} alt="" width={z0} height={z0} draggable={false} /></button>
              {sig && showValues ? <div className={'pidc-v ' + vt.cls} style={{ left: z0 + 3, top: 1, fontSize: z0 < 40 ? 9 : 11 }}><b>{n.l}</b><span>{vt.v}<small>{vt.u}</small></span></div>
                : <div className="pidc-l" style={{ left: z0 + 2, top: z0 / 2 - 6, fontSize: z0 < 40 ? 9 : 11 }}>{n.l}</div>}
            </div> })}
        </div>
      </div>
    </div>
  </div>)
}
