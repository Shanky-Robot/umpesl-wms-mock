// Time-series chart for instrument and equipment graphs (BA prompt v1.1 §8.1). SVG, no library.
// One or two y-axes (never more), up to 8 series with a fixed colour per tag (categorical slots --s1..--s8, validated
// palette), gaps shaded and never drawn as zero, min–max envelope when aggregated, range and baseline bands, limit
// and target lines, alarm markers, manual readings drawn apart, cursor read-out, drag-to-zoom, pan, table view.
import React, { useEffect, useMemo, useRef, useState } from 'react'

export interface TPt { t: number; v: number | null; min?: number; max?: number; q?: string }
export interface TSeries { name: string; pts: TPt[]; slot: number; axis?: 'l' | 'r'; step?: boolean; dashed?: boolean; unit: string; dec?: number; states?: string[] }
export interface TRef { y: number; label: string; tone?: 'target' | 'limit'; axis?: 'l' | 'r' }
const IST = 5.5 * 3600e3
const p2 = (n: number) => String(n).padStart(2, '0')
export const istFmt = (t: number, withDate = true) => { const d = new Date(t + IST); return (withDate ? `${p2(d.getUTCDate())}-${p2(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ` : '') + `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }
const axFmt = (t: number, span: number) => { const d = new Date(t + IST); return span <= 2 * 86400e3 ? `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : `${p2(d.getUTCDate())}-${p2(d.getUTCMonth() + 1)}` }
export const fmtV = (v: number | null | undefined, dec = 1) => v === null || v === undefined ? '—' : v.toLocaleString('en-IN', { maximumFractionDigits: dec, minimumFractionDigits: dec })
function ticks(min: number, max: number, n = 4) { if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1 } if (min === max) { max = min + 1 } const span = max - min; const s0 = span / n; const mag = Math.pow(10, Math.floor(Math.log10(s0))); const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= s0) || s0
  const lo = Math.floor(min / step) * step; const out: number[] = []; for (let v = lo; v <= max + step * 0.999; v += step) out.push(+v.toFixed(6)); return out }
function useW(): [React.RefObject<HTMLDivElement>, number] { const ref = useRef<HTMLDivElement>(null); const [w, setW] = useState(480)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(e => setW(Math.max(220, Math.floor(e[0].contentRect.width)))); ro.observe(el); setW(Math.max(220, el.clientWidth)); return () => ro.disconnect() }, []); return [ref, w] }

export function TsChart({ title, series, from, to, refs = [], band, baseline, gaps = [], late = [], markers = [], manual = [], height = 190, shade, stale, onZoom, footer, testid }: {
  title: React.ReactNode; series: TSeries[]; from: number; to: number; refs?: TRef[]; band?: { lo: number; hi: number; label: string; axis?: 'l' | 'r' }; baseline?: { t: number; lo: number | null; hi: number | null }[]
  gaps?: [number, number][]; late?: [number, number][]; markers?: { t: number; label: string }[]; manual?: { t: number; v: number }[]; height?: number; shade?: { h0: number; h1: number; label: string }; stale?: boolean; onZoom?: (a: number, b: number) => void; footer?: React.ReactNode; testid?: string
}) {
  const [box, W] = useW(); const svg = useRef<SVGSVGElement>(null); const [hov, setHov] = useState<number | null>(null); const [drag, setDrag] = useState<[number, number] | null>(null); const [table, setTable] = useState(false)
  const hasR = series.some(s => s.axis === 'r'); const pad = { l: 46, r: hasR ? 46 : 12, t: 10, b: 24 }; const H = height
  const x = (t: number) => pad.l + (t - from) / (to - from || 1) * (W - pad.l - pad.r)
  const tOf = (px: number) => from + (px - pad.l) / (W - pad.l - pad.r) * (to - from)
  const dom = (ax: 'l' | 'r') => { const vals: number[] = []; series.filter(s => (s.axis || 'l') === ax).forEach(s => s.pts.forEach(p => { if (p.v !== null) vals.push(p.v); if (p.min !== undefined) vals.push(p.min!); if (p.max !== undefined) vals.push(p.max!) }))
    refs.filter(r => (r.axis || 'l') === ax).forEach(r => vals.push(r.y)); if (band && (band.axis || 'l') === ax) vals.push(band.lo, band.hi); if (ax === 'l') manual.forEach(m => vals.push(m.v))
    const tk = ticks(Math.min(...vals), Math.max(...vals)); return { tk, lo: tk[0], hi: tk[tk.length - 1] } }
  const L = useMemo(() => dom('l'), [series, refs, band, manual]); const R = useMemo(() => hasR ? dom('r') : null, [series, refs])
  const y = (v: number, ax: 'l' | 'r' = 'l') => { const d = ax === 'r' && R ? R : L; return pad.t + (1 - (v - d.lo) / (d.hi - d.lo || 1)) * (H - pad.t - pad.b) }
  const path = (s: TSeries, key: 'v' | 'min' | 'max' = 'v') => { let d = ''; let prev: TPt | null = null; for (const p of s.pts) { const v = p[key]; if (v === null || v === undefined || p.t < from || p.t > to) { prev = null; continue } const X = x(p.t).toFixed(1), Y = y(v, s.axis).toFixed(1)
    if (!prev) d += `M${X} ${Y}`; else d += s.step ? `H${X}V${Y}` : `L${X} ${Y}`; prev = p } return d }
  const env = (s: TSeries) => { const pts = s.pts.filter(p => p.min !== undefined && p.v !== null && p.t >= from && p.t <= to); if (pts.length < 2 || s.step) return ''; return 'M' + pts.map(p => `${x(p.t).toFixed(1)} ${y(p.max!, s.axis).toFixed(1)}`).join('L') + 'L' + pts.slice().reverse().map(p => `${x(p.t).toFixed(1)} ${y(p.min!, s.axis).toFixed(1)}`).join('L') + 'Z' }
  const base = baseline ? (() => { const b = baseline.filter(p => p.lo !== null && p.t >= from && p.t <= to); return b.length > 1 ? 'M' + b.map(p => `${x(p.t).toFixed(1)} ${y(p.hi!).toFixed(1)}`).join('L') + 'L' + b.slice().reverse().map(p => `${x(p.t).toFixed(1)} ${y(p.lo!).toFixed(1)}`).join('L') + 'Z' : '' })() : ''
  const span = to - from; const nxt = Math.max(2, Math.min(7, Math.floor(W / 90))); const xt = Array.from({ length: nxt }, (_, k) => from + span * k / (nxt - 1))
  const near = (s: TSeries, t: number) => { let best: TPt | null = null, bd = Infinity; for (const p of s.pts) { const d = Math.abs(p.t - t); if (d < bd) { bd = d; best = p } } return best }
  const evX = (e: React.MouseEvent) => { const r = svg.current!.getBoundingClientRect(); return (e.clientX - r.left) / r.width * W }
  const shadeRects = shade ? (() => { const out: [number, number][] = []; const day = 86400e3; for (let d = Math.floor((from + IST) / day) * day - IST; d < to; d += day) out.push([Math.max(from, d + shade.h0 * 3600e3), Math.min(to, d + shade.h1 * 3600e3)]); return out.filter(r => r[1] > r[0]) })() : []
  const stats = (s: TSeries) => { const v = s.pts.filter(p => p.t >= from && p.t <= to).map(p => p.v).filter((z): z is number => z !== null); return v.length ? { min: Math.min(...v), max: Math.max(...v), avg: v.reduce((a, b) => a + b) / v.length, last: v[v.length - 1] } : null }
  return (<figure className="wch tsc" aria-label={typeof title === 'string' ? title : undefined} data-testid={testid}>
    <figcaption className="ch-h"><span>{title}</span><button className="lnk" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Chart' : 'Table'}</button></figcaption>
    {table ? <div className="tsc-tbl"><table className="t"><thead><tr><th>Time (IST)</th>{series.map(s => <th key={s.name}>{s.name} ({s.unit})</th>)}<th>Quality</th></tr></thead>
      <tbody>{series[0]?.pts.filter(p => p.t >= from && p.t <= to).slice(-500).map((p, k) => <tr key={k}><td>{istFmt(p.t)}</td>{series.map(s => { const q = near(s, p.t); return <td key={s.name}>{s.states ? (q?.v === null ? '—' : s.states[q!.v!] ?? q!.v) : fmtV(q?.v, s.dec)}</td> })}<td>{p.q}</td></tr>)}</tbody></table></div> :
    <div ref={box} style={{ position: 'relative' }}>
      <svg ref={svg} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${typeof title === 'string' ? title : 'Chart'}: ${series.map(s => `${s.name} latest ${fmtV(stats(s)?.last, s.dec)} ${s.unit}`).join('; ')}`} style={{ display: 'block', touchAction: 'pan-y' }}
        onMouseMove={e => { const px = evX(e); setHov(tOf(px)); if (drag) setDrag([drag[0], px]) }} onMouseLeave={() => { setHov(null); setDrag(null) }}
        onMouseDown={e => onZoom && setDrag([evX(e), evX(e)])} onMouseUp={() => { if (drag && onZoom && Math.abs(drag[1] - drag[0]) > 8) { const a = tOf(Math.min(...drag)), b = tOf(Math.max(...drag)); onZoom(Math.max(from, a), Math.min(to, b)) } setDrag(null) }}>
        {shadeRects.map(([a, b], k) => <rect key={'s' + k} x={x(a)} y={pad.t} width={x(b) - x(a)} height={H - pad.t - pad.b} className="tsc-mnf"><title>{shade!.label}</title></rect>)}
        {band && <rect x={pad.l} width={W - pad.l - pad.r} y={y(band.hi, band.axis)} height={Math.max(0, y(band.lo, band.axis) - y(band.hi, band.axis))} className="tsc-band"><title>{band.label}</title></rect>}
        {L.tk.map(t => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="ch-grid" /><text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="ch-ax">{fmtV(t, Math.abs(L.tk[1] - L.tk[0]) < 1 ? 2 : 0)}</text></g>)}
        {R && R.tk.map(t => <text key={'r' + t} x={W - pad.r + 6} y={y(t, 'r') + 3} className="ch-ax">{fmtV(t, Math.abs(R.tk[1] - R.tk[0]) < 1 ? 2 : 0)}</text>)}
        {xt.map((t: number, k: number) => <text key={k} x={x(t)} y={H - 6} textAnchor={k === 0 ? 'start' : k === xt.length - 1 ? 'end' : 'middle'} className="ch-ax">{axFmt(t, span)}</text>)}
        {base && <path d={base} className="tsc-base"><title>30-day rolling baseline band (M2-13)</title></path>}
        {gaps.map(([a, b], k) => b > from && a < to && <g key={'g' + k}><rect x={x(Math.max(a, from))} y={pad.t} width={Math.max(2, x(Math.min(b, to)) - x(Math.max(a, from)))} height={H - pad.t - pad.b} className="tsc-gap" /><text x={x(Math.max(a, from)) + 3} y={pad.t + 12} className="ch-rl">No data</text></g>)}
        {late.map(([a, b], k) => b > from && a < to && <g key={'l' + k}><rect x={x(Math.max(a, from))} y={H - pad.b - 6} width={Math.max(2, x(Math.min(b, to)) - x(Math.max(a, from)))} height={6} className="tsc-late" /><text x={x(Math.max(a, from))} y={H - pad.b - 9} className="ch-rl">late</text></g>)}
        {refs.map((r, k) => <g key={r.label}><line x1={pad.l} x2={W - pad.r} y1={y(r.y, r.axis)} y2={y(r.y, r.axis)} className={'ch-ref ' + (r.tone || 'target')} /><text x={k % 2 ? pad.l + 4 : W - pad.r - 2} y={y(r.y, r.axis) + (k % 2 ? 11 : -3)} textAnchor={k % 2 ? 'start' : 'end'} className="ch-rl">{r.label}</text></g>)}
        {series.map(s => { const e = env(s); return e ? <path key={'e' + s.name} d={e} className={'tsc-env s' + s.slot} /> : null })}
        {series.map(s => <path key={s.name} d={path(s)} className={'tsc-line s' + s.slot + (s.dashed ? ' d' : '')} />)}
        {manual.filter(m => m.t >= from && m.t <= to).map((m, k) => <rect key={'m' + k} x={x(m.t) - 4} y={y(m.v) - 4} width={8} height={8} className="tsc-man"><title>Manual reading {fmtV(m.v, 2)} at {istFmt(m.t)} (kept apart, TP-06)</title></rect>)}
        {markers.filter(m => m.t >= from && m.t <= to).map((m, k) => <g key={'a' + k}><line x1={x(m.t)} x2={x(m.t)} y1={pad.t} y2={H - pad.b} className="tsc-alm" /><path d={`M${x(m.t)} ${pad.t} l5 8 h-10 z`} className="tsc-almk"><title>{m.label} · {istFmt(m.t)}</title></path></g>)}
        {stale && series[0] && (() => { const last = [...series[0].pts].reverse().find(p => p.v !== null); return last ? <circle cx={x(last.t)} cy={y(last.v!, series[0].axis)} r={5} className="tsc-stale"><title>Stale: no value for 3 or more intervals</title></circle> : null })()}
        {drag && <rect x={Math.min(...drag)} y={pad.t} width={Math.abs(drag[1] - drag[0])} height={H - pad.t - pad.b} className="tsc-sel" />}
        {hov !== null && !drag && <g><line x1={x(hov)} x2={x(hov)} y1={pad.t} y2={H - pad.b} className="ch-x" />{series.map(s => { const p = near(s, hov); return p && p.v !== null ? <circle key={s.name} cx={x(p.t)} cy={y(p.v, s.axis)} r={4} className={'tsc-dot s' + s.slot} /> : null })}</g>}
      </svg>
      {hov !== null && !drag && <div className="ch-tip" style={{ left: `${Math.min(62, x(hov) / W * 100)}%` }}><b>{istFmt(near(series[0], hov)?.t || hov)} IST</b>{series.map(s => { const p = near(s, hov); return <div key={s.name}><i className={'tsw s' + s.slot} />{s.name}: {p?.v === null || !p ? 'no data' : s.states ? (s.states[p.v] ?? p.v) : `${fmtV(p.v, s.dec)} ${s.unit}`}{p?.min !== undefined && p.v !== null ? ` (min ${fmtV(p.min, s.dec)}, max ${fmtV(p.max, s.dec)})` : ''}{p ? ` · ${p.q || 'good'}` : ''}</div> })}</div>}
    </div>}
    <div className="tsc-lg">{series.map(s => { const st = stats(s); return <span key={s.name}><i className={'tsw s' + s.slot + (s.dashed ? ' d' : '')} />{s.name}{s.axis === 'r' ? ' (right axis)' : ''}{st && !s.states ? <small> · min {fmtV(st.min, s.dec)} · max {fmtV(st.max, s.dec)} · avg {fmtV(st.avg, s.dec)} · last {fmtV(st.last, s.dec)} {s.unit}</small> : null}</span> })}
      {manual.length > 0 && <span><i className="tsw man" />Manual reading</span>}{base && <span><i className="tsw base" />30-day baseline band</span>}{gaps.length > 0 && <span><i className="tsw gap" />No data</span>}</div>
    {footer && <div className="tsc-ft">{footer}</div>}
  </figure>)
}

/** x–y chart for pump curves (Q–H, efficiency, power): lines, scatter points, an x window shaded. One y-axis. */
export function XyChart({ title, xLabel, yUnit, lines, points = [], now, window: win, height = 220, testid, xMax }: {
  title: React.ReactNode; xLabel: string; yUnit: string; lines: { name: string; slot: number; pts: [number, number | null][]; dashed?: boolean }[]; points?: { name: string; slot: number; pts: [number, number][] }[]
  now?: { x: number; y: number; label: string }; window?: { a: number; b: number; label: string }; height?: number; testid?: string; xMax?: number }) {
  const [box, W] = useW(); const pad = { l: 46, r: 12, t: 10, b: 34 }; const H = height
  const xs = [...lines.flatMap(l => l.pts.map(p => p[0])), ...points.flatMap(p => p.pts.map(q => q[0])), ...(now ? [now.x] : [])]; const ys = [...lines.flatMap(l => l.pts.map(p => p[1]).filter((v): v is number => v !== null)), ...points.flatMap(p => p.pts.map(q => q[1])), ...(now ? [now.y] : [])]
  const XT = ticks(0, xMax ?? Math.max(...xs), 5); const YT = ticks(0, Math.max(...ys), 4)
  const x = (v: number) => pad.l + v / XT[XT.length - 1] * (W - pad.l - pad.r); const y = (v: number) => pad.t + (1 - v / YT[YT.length - 1]) * (H - pad.t - pad.b)
  return <figure className="wch tsc" data-testid={testid}><figcaption className="ch-h"><span>{title}</span></figcaption><div ref={box}>
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={typeof title === 'string' ? title : 'Curve'} style={{ display: 'block' }}>
      {win && <g><rect x={x(win.a)} y={pad.t} width={x(win.b) - x(win.a)} height={H - pad.t - pad.b} className="tsc-band" /><text x={x(win.a) + 4} y={pad.t + 12} className="ch-rl">{win.label}</text></g>}
      {YT.map(t => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="ch-grid" /><text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="ch-ax">{fmtV(t, 0)}</text></g>)}
      {XT.map(t => <text key={t} x={x(t)} y={H - 18} textAnchor="middle" className="ch-ax">{fmtV(t, 0)}</text>)}
      <text x={(W + pad.l) / 2} y={H - 3} textAnchor="middle" className="ch-ax">{xLabel}</text><text x={4} y={pad.t + 2} className="ch-ax" transform={`rotate(-90 10 ${pad.t + 40})`}>{yUnit}</text>
      {lines.map(l => { let d = ''; let pen = false; l.pts.forEach(([a, b]) => { if (b === null) { pen = false; return } d += (pen ? 'L' : 'M') + x(a).toFixed(1) + ' ' + y(b).toFixed(1); pen = true }); return <path key={l.name} d={d} className={'tsc-line s' + l.slot + (l.dashed ? ' d' : '')} /> })}
      {points.map(p => p.pts.map(([a, b], k) => <circle key={p.name + k} cx={x(a)} cy={y(b)} r={3} className={'tsc-pt s' + p.slot} />))}
      {now && <g><circle cx={x(now.x)} cy={y(now.y)} r={7} className="tsc-now" /><text x={x(now.x) + 10} y={y(now.y) - 8} className="ch-rl tsc-nowl">{now.label}</text></g>}
    </svg></div>
    <div className="tsc-lg">{lines.map(l => <span key={l.name}><i className={'tsw s' + l.slot + (l.dashed ? ' d' : '')} />{l.name}</span>)}{points.map(p => <span key={p.name}><i className={'tsw dot s' + p.slot} />{p.name}</span>)}{now && <span><i className="tsw now" />{now.label}</span>}{win && <span><i className="tsw band" />{win.label}</span>}</div>
  </figure>
}
