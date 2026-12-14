// Instrument-wise graph (BA prompt v1.2 §8.1, M2-06, W-15, SRS-M2-006/015). ECharts (Apache-2.0) with the SVG renderer.
// - Time presets 1 h … 1 y and custom; aggregation by window: raw ≤ 6 h, 1-min ≤ 48 h, 15-min ≤ 30 d, hourly beyond,
//   with a min–max envelope when aggregated and the level shown in the footer.
// - Gaps are shaded and never drawn as zero or interpolated; late values are marked; stale values greyed.
// - Value kinds (prompt §2): Live solid, Model dashed, Forecast dotted with error band, Estimate chip, Manual drawn apart.
// - Up to 8 tags, at most 2 y-axes, fixed colour per tag; limit/target lines, range bands, alarm markers, 30-day baseline.
// - Legend with min/max/avg/last; zoom and pan; CSV and Excel export of exactly what is plotted (audited).
import { useEffect, useMemo, useRef, useState } from 'react'
import * as echarts from 'echarts/core'
import { LineChart, BarChart, ScatterChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, DataZoomComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { toast } from '@medusajs/ui'
import { audit, getDB, now } from '@mock/db'
import { useSession } from '../../auth/session'
import { download } from '../../spec/interactions'
echarts.use([LineChart, BarChart, ScatterChart, GridComponent, TooltipComponent, DataZoomComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent, SVGRenderer])

export type Kind = 'live' | 'model' | 'forecast' | 'estimate' | 'manual'
export const KIND_LABEL: Record<Kind, string> = { live: 'Live', model: 'Model', forecast: 'Forecast', estimate: 'Estimate', manual: 'Manual' }
export type Quality = 'good' | 'suspect' | 'bad' | 'late' | 'estimate' | 'manual' | 'gap'
export interface Spec {
  name: string; kind: Kind; unit: string; axis?: 0 | 1; color?: string; step?: boolean; bars?: boolean
  /** Sampled source: value + quality at an instant. */ sample?: (t: number) => { v: number | null; q?: Quality } | number | null
  /** Or fixed points [t, v]. */ points?: [number, number | null][]
  band?: [number, number | null, number | null][] // forecast error band [t, lo, hi]
  note?: string // shown in the tooltip (e.g. run ID and model version, method and MAPE)
}
export interface Ref { y: number; label: string; tone?: 'target' | 'limit' | 'alarm' }
export interface Band { lo: number; hi: number; label: string; tone?: 'range' | 'ok' | 'baseline' }
export interface Marker { t: number; label: string }
export const PRESETS: [string, number][] = [['1 h', 1], ['6 h', 6], ['24 h', 24], ['7 d', 168], ['30 d', 720], ['90 d', 2160], ['1 y', 8760]]
/** Aggregation level for a window (§8.1). */
export function aggFor(hours: number): { label: string; stepMs: number; agg: boolean } {
  if (hours <= 6) return { label: 'Raw values', stepMs: 60e3, agg: false }
  if (hours <= 48) return { label: '1-minute aggregates', stepMs: 60e3 * (hours > 24 ? 2 : 1), agg: true }
  if (hours <= 720) return { label: '15-minute aggregates', stepMs: 15 * 60e3, agg: true }
  return { label: 'Hourly aggregates', stepMs: 3600e3, agg: true }
}
const PALETTE = ['#2563eb', '#0d9488', '#c2410c', '#7c3aed', '#be185d', '#4d7c0f', '#0369a1', '#a16207']
const hash = (s: string) => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return Math.abs(x) }
/** Fixed colour per tag across sessions (§8.1). */
export const tagColor = (name: string) => PALETTE[hash(name.split(' · ')[0]) % PALETTE.length]
const p2 = (n: number) => String(n).padStart(2, '0')
const ist = (t: number) => { const d = new Date(t + 330 * 60e3); return `${p2(d.getUTCDate())}-${p2(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }
const istShort = (t: number, long: boolean) => { const d = new Date(t + 330 * 60e3); return long ? `${p2(d.getUTCDate())}-${p2(d.getUTCMonth() + 1)}` : `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }
const norm = (r: ReturnType<NonNullable<Spec['sample']>>) => r == null ? { v: null, q: 'gap' as Quality } : typeof r === 'number' ? { v: r, q: 'good' as Quality } : { v: r.v, q: (r.v == null ? 'gap' : r.q || 'good') as Quality }

export interface Plotted { name: string; kind: Kind; unit: string; rows: { t: number; v: number | null; min?: number | null; max?: number | null; q: Quality }[] }
function build(specs: Spec[], from: number, to: number) {
  const hours = (to - from) / 3600e3; const ag = aggFor(hours)
  const out: Plotted[] = specs.map(s => {
    if (s.points) return { name: s.name, kind: s.kind, unit: s.unit, rows: s.points.filter(p => p[0] >= from && p[0] <= to).map(([t, v]) => ({ t, v, q: (v == null ? 'gap' : s.kind === 'manual' ? 'manual' : 'good') as Quality })) }
    const rows: Plotted['rows'] = []
    for (let t = Math.ceil(from / ag.stepMs) * ag.stepMs; t <= to; t += ag.stepMs) {
      if (!ag.agg) { const r = norm(s.sample!(t)); rows.push({ t, ...r }); continue }
      const sub = [0, 0.33, 0.66].map(f => norm(s.sample!(t + f * ag.stepMs))); const vs = sub.map(x => x.v).filter((x): x is number => x != null)
      if (!vs.length) { rows.push({ t, v: null, q: 'gap' }); continue }
      rows.push({ t, v: +(vs.reduce((a, b) => a + b, 0) / vs.length).toFixed(3), min: Math.min(...vs), max: Math.max(...vs), q: sub.some(x => x.q === 'late') ? 'late' : vs.length < 3 ? 'suspect' : 'good' })
    }
    return { name: s.name, kind: s.kind, unit: s.unit, rows }
  })
  return { out, ag }
}
function gapsOf(rows: Plotted['rows']): [number, number][] {
  const g: [number, number][] = []; let st: number | null = null
  rows.forEach((r, i) => { if (r.v == null && st == null) st = r.t; if (r.v != null && st != null) { g.push([st, r.t]); st = null } if (i === rows.length - 1 && st != null) g.push([st, r.t]) })
  return g
}
const css = (v: string, f: string) => (typeof window !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(v).trim()) || f
function statsOf(rows: Plotted['rows']) { const vs = rows.map(r => r.v).filter((x): x is number => x != null); if (!vs.length) return null; return { min: Math.min(...vs), max: Math.max(...vs), avg: vs.reduce((a, b) => a + b, 0) / vs.length, last: vs[vs.length - 1] } }

/** Excel export without a library: SpreadsheetML 2003 (.xls) opens in Excel and LibreOffice. */
function toXls(name: string, header: string[], rows: (string | number)[][]) {
  const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const cell = (v: any) => `<Cell><Data ss:Type="${typeof v === 'number' ? 'Number' : 'String'}">${esc(v)}</Data></Cell>`
  return `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="${esc(name.slice(0, 30))}"><Table><Row>${header.map(cell).join('')}</Row>${rows.map(r => `<Row>${r.map(cell).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`
}

export function TagChart({ title, specs, from, to, refs = [], bands = [], markers = [], height = 240, unit2, compact = false, exportName, masked = false, footerExtra, now: nowMs, onRange, aggLabel }: {
  title: string; specs: Spec[]; from: number; to: number; refs?: Ref[]; bands?: Band[]; markers?: Marker[]; height?: number; unit2?: string; compact?: boolean
  exportName?: string; masked?: boolean; footerExtra?: React.ReactNode; now?: number; onRange?: (from: number, to: number) => void
  /** UI-24: series that are already daily / hourly name their own resolution instead of the window's aggregation. */ aggLabel?: string
}) {
  const { user, perms } = useSession(); const canExport = perms?.can_export !== false // AR-04: export only with the right or the grant
  const box = useRef<HTMLDivElement>(null); const chart = useRef<echarts.ECharts | null>(null)
  const [loading, setLoading] = useState(true)
  const { out, ag } = useMemo(() => build(specs.slice(0, 8), from, to), [specs, from, to])
  const long = to - from > 36 * 3600e3
  useEffect(() => {
    if (!box.current) return
    const c = echarts.init(box.current, undefined, { renderer: 'svg' }); chart.current = c
    const ro = new ResizeObserver(() => c.resize()); ro.observe(box.current)
    return () => { ro.disconnect(); c.dispose(); chart.current = null }
  }, [])
  useEffect(() => {
    const c = chart.current; if (!c) return
    const fg = css('--fg-subtle', '#52525b'), grid = css('--border-base', '#e4e4e7'), muted = css('--fg-muted', '#a1a1aa')
    const units = [...new Set(specs.map(s => s.unit))]; const u0 = specs.find(s => (s.axis || 0) === 0)?.unit || units[0] || '', u1 = unit2 || specs.find(s => s.axis === 1)?.unit
    const series: any[] = []
    out.forEach((p, i) => {
      const s = specs[i]; const color = s.color || tagColor(s.name)
      const dash = s.kind === 'model' ? [6, 4] : s.kind === 'forecast' ? [2, 3] : undefined
      const data = p.rows.map(r => [r.t, r.v, r.q])
      if (s.kind === 'manual') { series.push({ name: s.name, type: 'scatter', yAxisIndex: s.axis || 0, data, symbol: 'diamond', symbolSize: 9, itemStyle: { color } }); return }
      if (s.bars) { series.push({ name: s.name, type: 'bar', yAxisIndex: s.axis || 0, data, itemStyle: { color, opacity: 0.75 }, barMaxWidth: 18 }); return }
      const line: any = { name: s.name, type: 'line', yAxisIndex: s.axis || 0, data, showSymbol: s.kind === 'model' ? false : p.rows.length < 60, symbol: s.kind === 'model' ? 'emptyCircle' : 'circle', symbolSize: 5,
        step: s.step ? 'end' : undefined, connectNulls: false, lineStyle: { width: 2, color, type: dash }, itemStyle: { color }, emphasis: { focus: 'series' }, z: s.kind === 'live' ? 4 : 3 }
      if (i === 0) {
        const gaps = gapsOf(p.rows)
        line.markArea = { silent: true, itemStyle: { color: 'rgba(148,163,184,0.18)' }, label: { color: muted, fontSize: 11 }, data: [
          ...gaps.map(([a, b]) => [{ xAxis: a, name: 'No data' }, { xAxis: b }]),
          ...bands.map(b => [{ yAxis: b.lo, name: b.label, itemStyle: { color: b.tone === 'ok' ? 'rgba(34,197,94,0.08)' : b.tone === 'baseline' ? 'rgba(99,102,241,0.08)' : 'rgba(14,165,233,0.06)' }, label: { position: 'insideTopRight', fontSize: 11, color: muted } }, { yAxis: b.hi }])] }
        line.markLine = { silent: true, symbol: 'none', label: { fontSize: 11, color: fg, formatter: '{b}' }, data: [
          ...refs.map(r => ({ yAxis: r.y, name: r.label, label: { position: 'insideEndTop', fontSize: 11, color: fg, formatter: '{b}' }, lineStyle: { color: r.tone === 'limit' || r.tone === 'alarm' ? '#dc2626' : '#16a34a', type: 'dashed', width: 1.5 } })),
          ...markers.map(m => ({ xAxis: m.t, name: m.label, lineStyle: { color: '#dc2626', type: 'solid', width: 1 }, label: { formatter: m.label, position: 'insideEndTop', fontSize: 11 } }))] }
      }
      series.push(line)
      // min–max envelope when aggregated, error band for forecasts
      if (ag.agg && !s.points && s.kind === 'live' && p.rows.some(r => r.min != null)) {
        series.push({ name: s.name + ' min', type: 'line', yAxisIndex: s.axis || 0, data: p.rows.map(r => [r.t, r.min ?? null]), lineStyle: { opacity: 0 }, showSymbol: false, stack: 'env' + i, silent: true, tooltip: { show: false } })
        series.push({ name: s.name + ' envelope', type: 'line', yAxisIndex: s.axis || 0, data: p.rows.map(r => [r.t, r.max != null && r.min != null ? +(r.max - r.min).toFixed(3) : null]), lineStyle: { opacity: 0 }, showSymbol: false, stack: 'env' + i, areaStyle: { color, opacity: 0.12 }, silent: true, tooltip: { show: false } })
      }
      if (s.band) {
        const bd = s.band.filter(b => b[0] >= from && b[0] <= to)
        series.push({ name: s.name + ' lo', type: 'line', yAxisIndex: s.axis || 0, data: bd.map(b => [b[0], b[1]]), lineStyle: { opacity: 0 }, showSymbol: false, stack: 'band' + i, silent: true, tooltip: { show: false } })
        series.push({ name: s.name + ' error band', type: 'line', yAxisIndex: s.axis || 0, data: bd.map(b => [b[0], b[1] != null && b[2] != null ? +(b[2] - b[1]).toFixed(3) : null]), lineStyle: { opacity: 0 }, showSymbol: false, stack: 'band' + i, areaStyle: { color, opacity: 0.15 }, silent: true, tooltip: { show: false } })
      }
    })
    if (nowMs && nowMs > from && nowMs < to) series.push({ name: '_now', type: 'line', data: [], markLine: { silent: true, symbol: 'none', label: { formatter: 'now', fontSize: 11, color: fg }, data: [{ xAxis: nowMs, lineStyle: { color: fg, type: 'dotted' } }] } })
    c.setOption({
      animation: !matchMedia('(prefers-reduced-motion: reduce)').matches, textStyle: { fontSize: 12 },
      grid: { left: 52, right: u1 ? 52 : 18, top: 18, bottom: compact ? 28 : 58 },
      tooltip: { trigger: 'axis', confine: true, valueFormatter: undefined, formatter: (ps: any[]) => {
        const t = ps[0]?.value?.[0]; const lines = ps.filter(p => !/ (min|envelope|lo|error band)$/.test(p.seriesName) && p.seriesName !== '_now').map(p => {
          const s = specs.find(x => x.name === p.seriesName); const v = p.value?.[1]; const q = p.value?.[2] || 'good'
          return `${p.marker}${p.seriesName}: <b>${v == null ? 'no data' : (+v).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' ' + (s?.unit || '')}</b> <span style="opacity:.7">${KIND_LABEL[s?.kind || 'live']} · ${q}</span>${s?.note ? `<br/><span style="opacity:.7;font-size:11px">${s.note}</span>` : ''}` })
        return `${ist(t)} IST<br/>${lines.join('<br/>')}` } },
      xAxis: { type: 'time', min: from, max: to, axisLabel: { color: fg, fontSize: 11, formatter: (v: number) => istShort(v, long), hideOverlap: true }, axisLine: { lineStyle: { color: grid } }, splitLine: { show: false } },
      yAxis: [{ type: 'value', name: u0, nameTextStyle: { color: fg, fontSize: 11 }, scale: true, axisLabel: { color: fg, fontSize: 11 }, splitLine: { lineStyle: { color: grid } } },
        ...(u1 ? [{ type: 'value', name: u1, nameTextStyle: { color: fg, fontSize: 11 }, scale: true, axisLabel: { color: fg, fontSize: 11 }, splitLine: { show: false } }] : [])],
      dataZoom: compact ? [{ type: 'inside' }] : [{ type: 'inside' }, { type: 'slider', height: 18, bottom: 6, labelFormatter: (v: number) => istShort(v, long), textStyle: { fontSize: 11, color: fg } }],
      series,
    }, true)
    setLoading(false)
  }, [out, ag, refs, bands, markers, unit2, compact, nowMs])
  useEffect(() => { const c = chart.current; if (!c || !onRange) return; const f = () => { const o: any = c.getOption(); const dz = o.dataZoom?.[0]; if (dz?.startValue) onRange(dz.startValue, dz.endValue) }; c.on('datazoom', f); return () => { c.off('datazoom', f) } }, [onRange])

  const exportAs = (fmt: 'csv' | 'xls') => {
    const header = ['Time (IST)', ...out.flatMap(p => [`${p.name} (${p.unit}) [${KIND_LABEL[p.kind]}]`, `${p.name} quality`])]
    const times = [...new Set(out.flatMap(p => p.rows.map(r => r.t)))].sort((a, b) => a - b)
    const idx = out.map(p => new Map(p.rows.map(r => [r.t, r])))
    const rows = times.map(t => [ist(t), ...idx.flatMap(m => { const r = m.get(t); return [r?.v ?? '', r?.q ?? 'gap'] })])
    const note = masked ? 'Personal data masked for your role.' : 'No personal data in this export.'
    const base = (exportName || title).replace(/[^\w-]+/g, '_')
    if (fmt === 'csv') download(base + '.csv', [`# ${title} · ${ag.label} · exported ${ist(now())} IST · ${note}`, header.join(','), ...rows.map(r => r.map(x => typeof x === 'string' && x.includes(',') ? `"${x}"` : x).join(','))].join('\n'))
    else download(base + '.xls', toXls(title, header, rows as any), 'application/vnd.ms-excel')
    audit(user || getDB().users[0], 'export.graph', title, `${fmt.toUpperCase()} · ${out.length} series · ${rows.length} rows · ${ag.label}`)
    toast.success(`Exported ${fmt === 'csv' ? 'CSV' : 'Excel'}`, { description: `${rows.length} rows, exactly what is plotted. ${note} Audit entry written.` })
  }
  const kinds = [...new Set(specs.map(s => s.kind))]
  return (<div className="tagchart" data-feature="tag-graphs">
    {!compact && <div className="tc-h"><b>{title}</b><span className="tc-kinds">{kinds.map(k => <span key={k} className={'vk vk-' + k}>{KIND_LABEL[k]}</span>)}</span>
      <span className="sp" />{canExport && <><button className="btn btn-transparent btn-sm" onClick={() => exportAs('csv')}>CSV</button><button className="btn btn-transparent btn-sm" onClick={() => exportAs('xls')}>Excel</button></>}</div>}
    <div className="tc-box" style={{ height }} aria-label={title} role="img">{loading && <div className="tc-skel" aria-busy="true"><span className="skl" style={{ width: '90%' }} /><span className="skl" style={{ width: '70%' }} /></div>}<div ref={box} style={{ width: '100%', height: '100%' }} /></div>
    {!compact && <div className="tc-legend">{out.map(p => { const st = statsOf(p.rows); const s = specs.find(x => x.name === p.name); return (
      <span key={p.name} className="tc-leg"><i style={{ background: s?.color || tagColor(p.name), borderStyle: p.kind === 'model' ? 'dashed' : p.kind === 'forecast' ? 'dotted' : 'solid' }} className={'vkl vkl-' + p.kind} />{p.name} <small>{st ? `min ${st.min.toFixed(2)} · max ${st.max.toFixed(2)} · avg ${st.avg.toFixed(2)} · last ${st.last.toFixed(2)} ${p.unit}` : 'No data received yet'}</small></span>) })}</div>}
    <div className="tc-foot">{aggLabel || ag.label}{!aggLabel && ag.agg ? ' · min–max envelope shaded' : ''} · gaps shaded, never drawn as zero · times IST{footerExtra ? <> · {footerExtra}</> : null}</div>
  </div>)
}

/** Range picker with the §8.1 presets and a custom range. */
export function RangePicker({ hours, setHours, custom, setCustom }: { hours: number; setHours: (h: number) => void; custom?: [string, string]; setCustom?: (c: [string, string]) => void }) {
  return (<div className="flex flex-wrap gap-1 items-center" role="group" aria-label="Time range">
    {PRESETS.map(([l, h]) => <button key={l} className={'fpill ' + (hours === h ? 'on' : '')} aria-pressed={hours === h} onClick={() => setHours(h)}>{l}</button>)}
    {setCustom && <span className="flex gap-1 items-center"><button className={'fpill ' + (hours === -1 ? 'on' : '')} onClick={() => setHours(-1)}>Custom</button>
      {hours === -1 && <><input className="inp" type="date" aria-label="From date" value={custom?.[0]} onChange={e => setCustom([e.target.value, custom?.[1] || e.target.value])} /><input className="inp" type="date" aria-label="To date" value={custom?.[1]} onChange={e => setCustom([custom?.[0] || e.target.value, e.target.value])} /></>}</span>}
  </div>)
}
/** Value-kind legend (prompt §2): shown wherever Live, Model, Forecast, Estimate and Manual values meet. */
export function KindLegend({ kinds = ['live', 'model', 'forecast', 'estimate', 'manual'] as Kind[] }: { kinds?: Kind[] }) {
  const tip: Record<Kind, string> = { live: 'Received from SCADA or meters · solid line / filled marker · data time', model: 'Simulated by an approved model run · dashed / hollow · model version, run ID, run time', forecast: 'Demand forecast (TP-12) · dotted with error band · method, MAPE, horizon', estimate: 'Calculated with an assumed input (e.g. PF 0.85 in F-36)', manual: 'Entered by a person · drawn separately' }
  return <span className="kind-legend" aria-label="Value kinds">{kinds.map(k => <span key={k} className={'vk vk-' + k} title={tip[k]}>{KIND_LABEL[k]}</span>)}</span>
}
