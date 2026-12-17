// Small SVG charts (no chart library needed for these): one y-axis, 2px lines, recessive grid, hover crosshair +
// tooltip, legend for ≥ 2 series, reference lines labelled in text, and a "Table" toggle so values are never chart-only.
// Series colours (theme Option 1, D-114) are validated for light and dark with the dataviz validator: --ch-1 blue, --ch-2 teal, --ch-3 orange, --ch-4 purple, --ch-5 crimson.
import React, { useEffect, useMemo, useRef, useState } from 'react'

/** Feedback 15-12-2026 (D-114): with more than one series each one gets its own colour in fixed order (theme Option 1,
 *  --ch-1…--ch-5, validated light and dark); a set colour wins. Colour follows the series' position, never its rank. */
const cOf = (all: Series[], s: Series) => (all.length > 1 ? (all.indexOf(s) % 5) + 1 : 1) as 1 | 2 | 3 | 4 | 5
export interface Series { name: string; values: (number | null)[]; color?: 1 | 2 | 3 | 4 | 5; dashed?: boolean }
export interface RefLine { y: number; label: string; tone?: 'target' | 'limit' | 'ref' }
/** Width of the chart box in CSS px, so text stays at its real size (no viewBox scaling). */
function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null); const [w, setW] = useState(600)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(e => setW(Math.max(240, Math.floor(e[0].contentRect.width)))); ro.observe(el); setW(Math.max(240, el.clientWidth)); return () => ro.disconnect() }, [])
  return [ref, w]
}
const fmt = (v: number, dec = 0) => v.toLocaleString('en-IN', { maximumFractionDigits: dec, minimumFractionDigits: dec })
function niceTicks(min: number, max: number, n = 4) {
  if (min === max) { max = min + 1 } const span = max - min; const step0 = span / n; const mag = Math.pow(10, Math.floor(Math.log10(step0))); const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0
  const lo = Math.floor(min / step) * step; const hi = Math.ceil(max / step) * step; const out: number[] = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(6)); return out
}

export function LineChart({ title, labels, series, refs = [], unit = '', height = 200, dec = 0, zero = false, xTicks = 6, area = false }: { title: string; labels: string[]; series: Series[]; refs?: RefLine[]; unit?: string; height?: number; dec?: number; zero?: boolean; xTicks?: number; area?: boolean }) {
  const [hover, setHover] = useState<number | null>(null); const [table, setTable] = useState(false); const ref = useRef<SVGSVGElement>(null); const [box, W] = useWidth()
  const pad = { l: 44, r: 12, t: 10, b: 24 }; const H = height
  const all = [...series.flatMap(s => s.values.filter((v): v is number => v !== null)), ...refs.map(r => r.y)]
  const ticks = niceTicks(zero ? Math.min(0, ...all) : Math.min(...all), Math.max(...all)); const y0 = ticks[0], y1 = ticks[ticks.length - 1]; const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1; const tickDec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9))
  const x = (i: number) => pad.l + (labels.length <= 1 ? 0 : i / (labels.length - 1)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b)
  const paths = useMemo(() => series.map(s => { let d = ''; s.values.forEach((v, i) => { if (v === null) return; d += (d && s.values[i - 1] !== null ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1) }); return d }), [series, labels.length, y0, y1, W])
  const every = Math.max(1, Math.ceil(labels.length / xTicks))
  const move = (e: React.MouseEvent) => { const r = ref.current!.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width * W; const i = Math.round((px - pad.l) / (W - pad.l - pad.r) * (labels.length - 1)); setHover(Math.max(0, Math.min(labels.length - 1, i))) }
  return (<figure className="wch" aria-label={title}>
    <figcaption className="ch-h"><span>{title}</span>
      {series.length > 1 && <span className="ch-lg">{series.map(s => <span key={s.name}><i className={'chsw c' + (s.color || cOf(series, s)) + (s.dashed ? ' d' : '')} />{s.name}</span>)}</span>}
      <button className="lnk" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Chart' : 'Table'}</button></figcaption>
    {table ? <div style={{ maxHeight: height, overflow: 'auto' }}><table className="t"><thead><tr><th>Time</th>{series.map(s => <th key={s.name}>{s.name}{unit ? ` (${unit})` : ''}</th>)}</tr></thead><tbody>{labels.map((l, i) => <tr key={i}><td>{l}</td>{series.map(s => <td key={s.name}>{s.values[i] === null ? '—' : fmt(s.values[i]!, dec)}</td>)}</tr>)}</tbody></table></div> :
    <div ref={box} style={{ position: 'relative' }}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${title}. ${series.map(s => `${s.name}: latest ${s.values.filter(v => v !== null).slice(-1)[0] ?? '—'} ${unit}`).join('; ')}`} onMouseMove={move} onMouseLeave={() => setHover(null)} style={{ display: 'block', overflow: 'visible' }}>
        {ticks.map(t => <g key={t}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="ch-grid" /><text x={pad.l - 6} y={y(t) + 3} textAnchor="end" className="ch-ax">{fmt(t, tickDec)}</text></g>)}
        {labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="ch-ax">{l}</text>)}
        {refs.map(r => <g key={r.label}><line x1={pad.l} x2={W - pad.r} y1={y(r.y)} y2={y(r.y)} className={'ch-ref ' + (r.tone || 'target')} /><text x={W - pad.r} y={y(r.y) - 4} textAnchor="end" className="ch-rl">{r.label}</text></g>)}
        {area && series[0] && <path d={paths[0] + `L${x(series[0].values.length - 1)} ${y(y0)}L${x(0)} ${y(y0)}Z`} className="ch-area" />}
        {series.map((s, k) => <path key={s.name} d={paths[k]} className={'ch-line c' + (s.color || cOf(series, s)) + (s.dashed ? ' d' : '')} />)}
        {hover !== null && <g><line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} className="ch-x" />{series.map(s => s.values[hover] !== null && <circle key={s.name} cx={x(hover)} cy={y(s.values[hover]!)} r={4} className={'ch-dot c' + (s.color || cOf(series, s))} />)}</g>}
      </svg>
      {hover !== null && <div className="ch-tip" style={{ left: `${Math.min(80, x(hover) / W * 100)}%` }}><b>{labels[hover]}</b>{series.map(s => <div key={s.name}><i className={'chsw c' + (s.color || cOf(series, s))} />{s.name}: {s.values[hover] === null ? '—' : fmt(s.values[hover]!, dec)} {unit}</div>)}</div>}
    </div>}
  </figure>)
}

/** Horizontal bars with a target line; value labelled at the bar end in text ink; colour does not carry meaning on its own. */
export function BarList({ title, rows, target, unit = '%', max, onClick }: { title: string; rows: { key: string; label: string; value: number | null; note?: string; over?: boolean }[]; target?: number; unit?: string; max?: number; onClick?: (k: string) => void }) {
  const m = max ?? Math.max(...rows.map(r => r.value || 0), target || 0) * 1.1
  return (<figure className="wch" aria-label={title}><figcaption className="ch-h"><span>{title}</span>{target !== undefined && <span className="ch-lg"><span><i className="chsw tgt" />Target {target} {unit}</span></span>}</figcaption>
    <div className="bl">{rows.map(r => <button key={r.key} className="bl-r" onClick={() => onClick?.(r.key)} disabled={!onClick} title={`${r.label}: ${r.value ?? '—'} ${unit}`}>
      <span className="bl-l">{r.label}</span>
      <span className="bl-t">{r.value !== null && <span className={'bl-b' + (r.over ? ' over' : '')} style={{ width: `${(r.value / m) * 100}%` }} />}{target !== undefined && <span className="bl-tg" style={{ left: `${(target / m) * 100}%` }} aria-hidden />}</span>
      <span className="bl-v">{r.value === null ? (r.note || '—') : `${r.value.toLocaleString('en-IN')} ${unit}`}{r.over ? ' ▲' : ''}</span></button>)}</div>
  </figure>)
}
