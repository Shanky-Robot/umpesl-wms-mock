// Small line/bar chart for dashboard cards (SVG, 2 px lines, recessive axis).
import { fmtNum } from '../../lib/format'
export function Sparkline({ values, kind = 'line', label }: { values: number[]; kind?: 'line' | 'bar'; label: string }) {
  const v = values.length ? values : [0]; const max = Math.max(...v, 1e-9); const min = Math.min(0, ...v); const W = 200, H = 60
  const x = (i: number) => (v.length === 1 ? W / 2 : (i / (v.length - 1)) * (W - 8) + 4); const y = (n: number) => H - 6 - ((n - min) / (max - min || 1)) * (H - 14)
  return <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${label}: latest ${fmtNum(v[v.length - 1], 1)}, max ${fmtNum(max, 1)}`}>
    <line x1="0" x2={W} y1={H - 6} y2={H - 6} stroke="var(--border-base)" />
    {kind === 'bar' ? v.map((n, i) => { const bw = (W - 8) / v.length - 2; return <rect key={i} x={4 + i * ((W - 8) / v.length)} y={y(n)} width={Math.max(2, bw)} height={Math.max(1, H - 6 - y(n))} rx="2" fill="var(--fg-interactive)"><title>{fmtNum(n, 1)}</title></rect> })
      : <polyline fill="none" stroke="var(--fg-interactive)" strokeWidth="2" points={v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ')} />}
  </svg>
}
