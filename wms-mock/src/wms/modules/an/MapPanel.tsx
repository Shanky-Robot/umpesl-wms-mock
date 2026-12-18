// MapPanel (prompt v1.7 §5): DMA choropleth from the GIS delivery (same polygons as the M4 map and the dashboard map),
// class breaks and legend, KPI badges on polygons (M5-01), point layers coloured or sized by value, a heatmap layer
// (TP-37), click → side panel. The SVG carries its own legend, scale bar, north arrow and date, so "Download PNG" and
// the page PDF keep them (TP-10, TP-51). Colours: sequential ramp for magnitude, diverging around the target for
// deviation (§4.2), status with a text marker. "Not measurable" areas are grey and dashed, never 0.
import React, { useEffect, useMemo, useState } from 'react'
import { useTok, inr } from './viz'

const GIS: Record<string, () => Promise<any>> = { jhansi: () => import('../ghm/data/jhansi.json'), bareilly: () => import('../ghm/data/bareilly.json'), lakhimpur: () => import('../ghm/data/lakhimpur.json'), farrukhabad: () => import('../ghm/data/farrukhabad.json'), etawah: () => import('../ghm/data/etawah.json') }
type Ring = [number, number][]
const rings = (g: any): Ring[] => g?.type === 'Polygon' ? [g.coordinates[0]] : g?.type === 'MultiPolygon' ? g.coordinates.map((p: any) => p[0]) : []
const inside = (p: [number, number], r: Ring) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi || 1e-12) + xi) c = !c } return c }
const norm = (c: string) => { const m = /(\d+)/.exec(c || ''); return m ? 'DMA-' + m[1].padStart(2, '0') : c }

export type AreaVal = { v: number | null; badges?: string[]; nm?: boolean; indicative?: boolean }
export type Pt = { area: string; fx: number; fy: number; v: number | null; status?: 'good' | 'warning' | 'critical' | 'nodata'; label?: string; r?: number }
export function MapPanel({ gisKey, values, unit, legend, palette = 'seq', center, points, heat, dataTo, selected, onSelect, height = 340, label }: { gisKey: string | null; values: Record<string, AreaVal>; unit: string; legend: string; palette?: 'seq' | 'div' | 'none'; center?: number; points?: Pt[]; heat?: Pt[]; dataTo?: string; selected?: string | null; onSelect?: (code: string) => void; height?: number; label: string }) {
  const t = useTok(); const [gis, setGis] = useState<any>(null); const [hover, setHover] = useState<string | null>(null)
  useEffect(() => { let on = true; const f = gisKey && GIS[gisKey]; if (f) f().then((m: any) => on && setGis(m.default || m)).catch(() => on && setGis(false)); else setGis(false); return () => { on = false } }, [gisKey])
  const geo = useMemo(() => {
    if (!gis) return null
    const feats = (gis.dma_polygons?.features || []).map((f: any) => ({ code: norm(f.properties.code || f.properties.label), rs: rings(f.geometry) })).filter((f: any) => f.rs.length)
    const bnd = (gis.boundary?.features || []).flatMap((f: any) => rings(f.geometry)); // Fit to the DMAs (the ULB boundary can be far larger and would leave the DMAs tiny); the boundary is clipped.
    const all = (feats.length ? feats.flatMap((f: any) => f.rs.flat()) : bnd.flat()) as [number, number][]
    if (!all.length) return null
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180)
    const W = 600, H = height - 20, pad = 24; const s = Math.min((W - 2 * pad) / ((x1 - x0) * k || 1), (H - 2 * pad - 20) / (y1 - y0 || 1))
    const P = (p: [number, number]): [number, number] => [pad + (p[0] - x0) * k * s, pad + 14 + (y1 - p[1]) * s]
    const path = (rs: Ring[]) => rs.map(r => 'M' + r.map(q => P(q).map(v => v.toFixed(1)).join(',')).join('L') + 'Z').join('')
    const kmPerPx = 111.32 / s // 1° latitude ≈ 111.32 km
    const areas = feats.map((f: any) => { const r = f.rs.reduce((a: Ring, b: Ring) => b.length > a.length ? b : a); const pr = r.map(P); const bx = [Math.min(...r.map((q: any) => q[0])), Math.max(...r.map((q: any) => q[0]))], by = [Math.min(...r.map((q: any) => q[1])), Math.max(...r.map((q: any) => q[1]))]
      const c = pr.reduce((a: number[], q: number[]) => [a[0] + q[0] / pr.length, a[1] + q[1] / pr.length], [0, 0])
      const place = (fx: number, fy: number): [number, number] => { for (let i = 0; i < 6; i++) { const q: [number, number] = [bx[0] + (bx[1] - bx[0]) * ((fx + i * 0.37) % 1), by[0] + (by[1] - by[0]) * ((fy + i * 0.61) % 1)]; if (inside(q, r)) return P(q) } return [c[0], c[1]] }
      return { code: f.code, d: path(f.rs), cx: c[0], cy: c[1], place, pw: (bx[1] - bx[0]) * k * s, ph: (by[1] - by[0]) * s } })
    return { W, H, boundary: path(bnd), areas, kmPerPx }
  }, [gis, height])
  const vals = Object.values(values).map(v => v.v).filter((v): v is number => v != null)
  const breaks = useMemo(() => { if (!vals.length) return []; const s = [...vals].sort((a, b) => a - b); return [0.25, 0.5, 0.75].map(q => s[Math.min(s.length - 1, Math.floor(q * s.length))]) }, [vals.join(',')])
  const ramp = [t['--seq-1'], t['--seq-2'], t['--seq-3'], t['--seq-4']]
  const fill = (a?: AreaVal) => { if (!a || a.nm || a.v == null) return t['--bg-subtle']; if (palette === 'none') return t['--seq-1']
    if (palette === 'div' && center != null) { const d = a.v - center; return Math.abs(d) < 1 ? t['--div-mid'] : d < 0 ? t['--div-lo'] : t['--div-hi'] }
    const i = breaks.filter(b => a.v! > b).length; return ramp[Math.min(3, i)] }
  const ink = (a?: AreaVal) => !a || a.nm || a.v == null ? t['--fg-subtle'] : palette === 'seq' && breaks.filter(b => a.v! > b).length >= 2 ? t['--bg-base'] : t['--fg-base']
  const legendItems: [string, string][] = palette === 'div' && center != null ? [[t['--div-lo'], `below ${center} ${unit}`], [t['--div-mid'], `about ${center}`], [t['--div-hi'], `above ${center} ${unit}`]] : palette === 'seq' && breaks.length ? ramp.map((c, i) => [c, i === 0 ? `≤ ${inr(breaks[0], 1)}` : i === 3 ? `> ${inr(breaks[2], 1)}` : `${inr(breaks[i - 1], 1)}–${inr(breaks[i], 1)}`]) : []
  if (gis === null) return <div className="skl" style={{ height }} aria-busy="true" />
  if (!geo) return <div className="an-empty" role="note">No DMA boundaries in the GIS delivery for this ULB yet; the figures are in the table below.</div>
  const pv = (points || []).concat(heat || []).map(p => p.v).filter((v): v is number => v != null); const pmax = Math.max(1, ...pv)
  const st: Record<string, string> = { good: t['--tag-green-icon'], warning: t['--tag-orange-icon'], critical: t['--tag-red-icon'], nodata: t['--fg-muted'] }
  const scaleKm = [0.5, 1, 2, 5, 10].find(km => km / geo.kmPerPx > 60) || 10; const sbw = scaleKm / geo.kmPerPx
  return <svg className="an-map" viewBox={`0 0 ${geo.W} ${geo.H + 20}`} width="100%" role="img" aria-label={label} style={{ maxHeight: height + 40 }}>
    <rect x={0} y={0} width={geo.W} height={geo.H + 20} fill={t['--bg-base']} />
    {geo.boundary && <path d={geo.boundary} fill={t['--bg-subtle']} stroke={t['--border-base']} strokeWidth={1} />}
    {geo.areas.map((a: any) => { const v = values[a.code]; const sel = selected === a.code || hover === a.code
      return <path key={a.code} d={a.d} fill={fill(v)} stroke={sel ? t['--fg-base'] : t['--bg-base']} strokeWidth={sel ? 2.5 : 1.5} strokeDasharray={v?.nm || v?.indicative ? '5 3' : undefined} style={{ cursor: onSelect ? 'pointer' : undefined }}
        onMouseEnter={() => setHover(a.code)} onMouseLeave={() => setHover(null)} onClick={() => onSelect?.(a.code)} tabIndex={onSelect ? 0 : -1} role={onSelect ? 'button' : undefined} aria-label={`${a.code}: ${v?.nm ? 'not measurable' : v?.v == null ? 'no data' : inr(v.v, 1) + ' ' + unit}`} onKeyDown={e => e.key === 'Enter' && onSelect?.(a.code)}>
        <title>{`${a.code}: ${v?.nm ? 'not measurable (no inlet meter)' : v?.v == null ? 'no data' : inr(v.v, 1) + ' ' + unit}${v?.indicative ? ' · indicative' : ''}${v?.badges?.length ? ' · ' + v.badges.join(' · ') : ''}`}</title></path> })}
    {(heat || []).map((p, i) => { const a = geo.areas.find((x: any) => x.code === p.area); if (!a || p.v == null) return null; const [x, y] = a.place(p.fx, p.fy); const f = p.v / pmax
      return <circle key={'h' + i} cx={x} cy={y} r={4 + f * 7} fill={f > 0.75 ? t['--ch-5'] : f > 0.45 ? t['--ch-3'] : t['--ch-1']} fillOpacity={0.16 + f * 0.4} stroke="none" /> })}
    {geo.areas.filter((a: any, i: number, all: any[]) => !all.some((b: any, j: number) => b.code === a.code && (b.pw * b.ph > a.pw * a.ph || (b.pw * b.ph === a.pw * a.ph && j < i)))).map((a: any) => { const v = values[a.code]; return <g key={'l' + a.code} pointerEvents="none" className="an-maplbl">
      <text x={a.cx} y={a.cy - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill={ink(v)}>{a.code}</text>
      {palette !== 'none' && a.pw > 64 && a.ph > 40 && <text x={a.cx} y={a.cy + 9} textAnchor="middle" fontSize={11} fill={ink(v)}>{v?.nm ? 'not measurable' : v?.v == null ? 'no data' : `${inr(v.v, 1)} ${unit}`}</text>}
      </g> })}
    {(points || []).map((p, i) => { const a = geo.areas.find((x: any) => x.code === p.area); if (!a) return null; const [x, y] = a.place(p.fx, p.fy); const c = p.status ? st[p.status] : t['--ch-2']
      return <g key={'p' + i}><circle cx={x} cy={y} r={p.r || 6} fill={c} stroke={t['--bg-base']} strokeWidth={2}><title>{`${p.label || ''}: ${p.v == null ? 'no data' : inr(p.v, 1)}`}</title></circle>
        {p.label && <text x={x + 9} y={y + 4} fontSize={10} fill={t['--fg-base']}>{p.label}{p.status === 'critical' ? ' ▲' : p.status === 'warning' ? ' !' : ''}</text>}</g> })}
    {/* legend, scale bar, north arrow, date */}
    <g transform={`translate(12, ${geo.H - 6})`}><text x={0} y={-4} fontSize={11} fill={t['--fg-subtle']}>{legend}</text>
      {legendItems.map(([c, l], i) => <g key={i} transform={`translate(${i * 92}, 2)`}><rect width={12} height={10} fill={c} stroke={t['--border-base']} /><text x={16} y={9} fontSize={10} fill={t['--fg-subtle']}>{l}</text></g>)}
      <g transform={`translate(${legendItems.length * 92}, 2)`}><rect width={12} height={10} fill={t['--bg-subtle']} stroke={t['--fg-muted']} strokeDasharray="3 2" /><text x={16} y={9} fontSize={10} fill={t['--fg-subtle']}>not measurable / no data</text></g></g>
    <g transform={`translate(${geo.W - sbw - 16}, ${geo.H + 8})`}><line x1={0} x2={sbw} y1={0} y2={0} stroke={t['--fg-base']} strokeWidth={2} /><line x1={0} x2={0} y1={-4} y2={2} stroke={t['--fg-base']} /><line x1={sbw} x2={sbw} y1={-4} y2={2} stroke={t['--fg-base']} /><text x={sbw / 2} y={-6} textAnchor="middle" fontSize={10} fill={t['--fg-subtle']}>{scaleKm} km</text></g>
    <g transform={`translate(${geo.W - 24}, 18)`} aria-hidden><path d="M0 -12 L6 6 L0 2 L-6 6 Z" fill={t['--fg-base']} /><text x={0} y={18} textAnchor="middle" fontSize={10} fill={t['--fg-subtle']}>N</text></g>
    {dataTo && <text x={12} y={14} fontSize={10} fill={t['--fg-subtle']}>Data to {dataTo}</text>}
  </svg>
}
