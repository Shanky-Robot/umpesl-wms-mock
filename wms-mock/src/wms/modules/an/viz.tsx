// Shared analytics visuals (BA prompt "Reports and Analytics v1.7" §4–5, D-162). Built once, used on every Analytics
// page and in report previews: KpiTile, ChartPanel (⋯ menu: view as table, CSV, PNG, copy link; ⓘ formula; data date;
// honesty markers), ECharts option builders (line/area with compare and target, sorted bar, stacked and 100 % bar,
// waterfall, scatter with trend, hour × day and calendar heatmaps, box plot), Bullet, InsightStrip, RankList,
// AnalyticTable and the global FilterBar kept in the URL (TP-52). ECharts is the chart library the mock already has
// (D-162, no new library); the SVG renderer keeps charts sharp in PNG and PDF. Colours only from tokens (D-114).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from '@medusajs/ui'
import * as echarts from 'echarts/core'
import { LineChart as ELine, BarChart as EBar, ScatterChart as EScatter, HeatmapChart, BoxplotChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, MarkLineComponent, MarkAreaComponent, MarkPointComponent, LegendComponent, VisualMapComponent, CalendarComponent, DataZoomComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { FORMULAS, formulaHref, prettyFormula } from '../../../requirements/registry'
import { useSession } from '../../auth/session'
import { download } from '../../spec/interactions'
import { api } from '../../lib/api'
import { safeStorage } from '@mock/storage'
import { Icon } from '../../ui/Icon'
echarts.use([ELine, EBar, EScatter, HeatmapChart, BoxplotChart, GridComponent, TooltipComponent, MarkLineComponent, MarkAreaComponent, MarkPointComponent, LegendComponent, VisualMapComponent, CalendarComponent, DataZoomComponent, SVGRenderer])

// ── number formats (§4.5) ─────────────────────────────────────────────────────────────────────────────────────────────
export const inr = (v: number, dec = 0) => v.toLocaleString('en-IN', { maximumFractionDigits: dec, minimumFractionDigits: dec })
export const pct = (v: number | null | undefined) => v == null ? '—' : `${v.toFixed(1)} %`
export const rupee = (v: number | null | undefined) => v == null ? '—' : v >= 1e7 ? `₹ ${(v / 1e7).toFixed(2)} crore` : v >= 1e5 ? `₹ ${(v / 1e5).toFixed(2)} lakh` : `₹ ${inr(v)}`
export const dmy = (d: string) => d.length === 10 && d[4] === '-' ? d.split('-').reverse().join('-') : d
/** Volume unit chosen per user (m³ or kL; 1 m³ = 1 kL, so only the label changes). */
export const useVolUnit = () => { const { user } = useSession(); return (user && safeStorage.get('wms-an-vol:' + user.id)) || 'm³' }

// ── tokens (re-read when the theme changes) ───────────────────────────────────────────────────────────────────────────
const VARS = ['--ch-1', '--ch-2', '--ch-3', '--ch-4', '--ch-5', '--fg-base', '--fg-subtle', '--fg-muted', '--border-base', '--bg-base', '--bg-subtle', '--tag-green-icon', '--tag-orange-icon', '--tag-red-icon', '--seq-0', '--seq-1', '--seq-2', '--seq-3', '--seq-4', '--div-lo', '--div-mid', '--div-hi'] as const
export type Tok = Record<(typeof VARS)[number], string>
function readTok(): Tok { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(VARS.map(v => [v, cs.getPropertyValue(v).trim() || 'gray'])) as Tok }
export function useTok(): Tok {
  const [t, setT] = useState<Tok>(readTok)
  useEffect(() => { const mo = new MutationObserver(() => setT(readTok())); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); return () => mo.disconnect() }, [])
  return t
}
export const series = (t: Tok, i: number) => t[(['--ch-1', '--ch-2', '--ch-3', '--ch-4', '--ch-5'] as const)[i % 5]]
/** Fixed colour per entity across pages (§4.2): ULBs, loss categories, alarm priorities. */
const FIXED: Record<string, number> = { Jhansi: 0, Lakhimpur: 1, Bareilly: 2, Farrukhabad: 3, Etawah: 4, Burst: 4, Leak: 0, Theft: 3, 'Meter error': 2, Unknown: 1, P1: 4, P2: 2, P3: 0 }
export const entityColor = (t: Tok, name: string, i = 0) => series(t, FIXED[name] ?? i)

// ── ECharts host ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function EChart({ option, height = 240, label, onClick }: { option: any; height?: number; label: string; onClick?: (p: any) => void }) {
  const box = useRef<HTMLDivElement>(null); const inst = useRef<echarts.ECharts | null>(null)
  useEffect(() => { const el = box.current!; const c = echarts.init(el, undefined, { renderer: 'svg' }); inst.current = c
    const ro = new ResizeObserver(() => c.resize()); ro.observe(el); return () => { ro.disconnect(); c.dispose(); inst.current = null } }, [])
  useEffect(() => { inst.current?.setOption({ animation: false, ...option }, true) }, [option])
  useEffect(() => { const c = inst.current; if (!c || !onClick) return; c.on('click', onClick); return () => { c.off('click', onClick) } }, [onClick])
  return <div ref={box} className="an-ec" style={{ height }} role="img" aria-label={label} />
}
const axisBase = (t: Tok) => ({ axisLine: { lineStyle: { color: t['--border-base'] } }, axisTick: { show: false }, axisLabel: { color: t['--fg-subtle'], fontSize: 11 }, splitLine: { lineStyle: { color: t['--border-base'], opacity: 0.6 } } })
const tip = (t: Tok) => ({ backgroundColor: t['--bg-base'], borderColor: t['--border-base'], textStyle: { color: t['--fg-base'], fontSize: 12 }, confine: true })
const grid = { left: 48, right: 16, top: 28, bottom: 28, containLabel: false }
export type Ref = { y: number; label: string; tone?: 'target' | 'limit' | 'ref' }
const refLines = (t: Tok, refs: Ref[] = []) => refs.map(r => ({ yAxis: r.y, name: r.label, lineStyle: { color: r.tone === 'limit' ? t['--tag-red-icon'] : r.tone === 'ref' ? t['--fg-muted'] : t['--fg-base'], type: r.tone === 'ref' ? 'dotted' : 'dashed', width: 1.5 }, label: { formatter: r.label, color: t['--fg-subtle'], position: 'insideEndTop', fontSize: 11 } }))

/** Line or area over time: gaps stay gaps (connectNulls false), comparison dashed, target and limit lines, bands, event markers, indicative days hatched. */
export function lineOpt(t: Tok, o: { x: string[]; series: { name: string; data: (number | null)[]; dashed?: boolean; area?: boolean; color?: string; step?: boolean }[]; unit: string; refs?: Ref[]; band?: { lo: number; hi: number; label: string }; marks?: { x: string; label: string }[]; shade?: string[]; zoom?: boolean; dec?: number; yMin?: number }) {
  const many = o.series.length > 1
  return { grid: { ...grid, top: many ? 34 : 24, bottom: o.zoom ? 52 : 28 }, tooltip: { trigger: 'axis', ...tip(t), valueFormatter: (v: any) => v == null ? 'no data (gap)' : `${inr(+v, o.dec ?? 1)} ${o.unit}` },
    legend: many ? { top: 0, right: 0, textStyle: { color: t['--fg-subtle'], fontSize: 11 }, itemWidth: 14, itemHeight: 3 } : undefined,
    xAxis: { type: 'category', data: o.x, boundaryGap: false, ...axisBase(t), splitLine: { show: false } }, yAxis: { type: 'value', name: o.unit, nameTextStyle: { color: t['--fg-subtle'], fontSize: 11, align: 'left' }, min: o.yMin, scale: o.yMin == null, ...axisBase(t) },
    dataZoom: o.zoom ? [{ type: 'slider', height: 16, bottom: 6, borderColor: t['--border-base'], textStyle: { color: t['--fg-subtle'] } }, { type: 'inside' }] : undefined,
    series: o.series.map((s, i) => ({ type: 'line', name: s.name, data: s.data, connectNulls: false, showSymbol: o.x.length < 40, symbolSize: 6, step: s.step ? 'middle' : undefined, lineStyle: { width: 2, type: s.dashed ? 'dashed' : 'solid', color: s.color || series(t, i) }, itemStyle: { color: s.color || series(t, i) },
      areaStyle: s.area ? { opacity: 0.14, color: s.color || series(t, i) } : undefined,
      markLine: i === 0 && (o.refs?.length || o.marks?.length) ? { symbol: 'none', silent: true, data: [...refLines(t, o.refs), ...(o.marks || []).map(m => ({ xAxis: m.x, name: m.label, lineStyle: { color: t['--ch-3'], type: 'solid', width: 1.5 }, label: { formatter: m.label, color: t['--fg-subtle'], fontSize: 11, position: 'insideEndTop' } }))] } : undefined,
      markArea: i === 0 && (o.band || o.shade?.length) ? { silent: true, itemStyle: { color: t['--bg-subtle'], opacity: 0.9 }, data: [...(o.band ? [[{ yAxis: o.band.lo, name: o.band.label, label: { color: t['--fg-subtle'], fontSize: 11 } }, { yAxis: o.band.hi }]] : []), ...(o.shade || []).map(d => [{ xAxis: d, itemStyle: { color: t['--fg-muted'], opacity: 0.18 } }, { xAxis: d }])] } : undefined })) }
}
/** Sorted horizontal bar (comparison), optional target line; bad values flagged with a text marker, not colour alone. */
export function barOpt(t: Tok, o: { rows: { label: string; value: number | null; color?: string; flag?: boolean }[]; unit: string; target?: number; sort?: 'desc' | 'asc' | 'none'; dec?: number }) {
  const rows = [...o.rows]; if (o.sort !== 'none') rows.sort((a, b) => (o.sort === 'asc' ? 1 : -1) * ((b.value ?? -1e9) - (a.value ?? -1e9)))
  rows.reverse()
  return { grid: { left: 110, right: 56, top: 10, bottom: 24 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tip(t), valueFormatter: (v: any) => v == null ? 'not measurable' : `${inr(+v, o.dec ?? 1)} ${o.unit}` },
    xAxis: { type: 'value', ...axisBase(t), name: o.unit, nameLocation: 'end', nameTextStyle: { color: t['--fg-subtle'], fontSize: 11 } }, yAxis: { type: 'category', data: rows.map(r => r.label), ...axisBase(t), splitLine: { show: false } },
    series: [{ type: 'bar', barMaxWidth: 16, data: rows.map(r => ({ value: r.value, itemStyle: { color: r.color || series(t, 0), borderRadius: [0, 4, 4, 0] } })), label: { show: true, position: 'right', color: t['--fg-base'], fontSize: 11, formatter: (p: any) => p.value == null ? '—' : inr(+p.value, o.dec ?? 1) + (rows[p.dataIndex].flag ? ' ▲' : '') },
      markLine: o.target != null ? { symbol: 'none', silent: true, data: [{ xAxis: o.target, lineStyle: { color: t['--fg-base'], type: 'dashed' }, label: { formatter: `Target ${o.target}`, color: t['--fg-subtle'], fontSize: 11 } }] } : undefined }] }
}
/** Stacked bar (or 100 % bar): what something is made of; categories fixed colours. */
export function stackOpt(t: Tok, o: { x: string[]; parts: { name: string; data: (number | null)[]; color?: string }[]; unit: string; percent?: boolean; horizontal?: boolean; line?: { name: string; data: (number | null)[] } }) {
  const parts = o.percent ? o.parts.map(p => ({ ...p, data: p.data.map((v, i) => { const tot = o.parts.reduce((s, q) => s + (q.data[i] || 0), 0); return v == null || !tot ? null : Math.round(v / tot * 1000) / 10 }) })) : o.parts
  const cat = { type: 'category', data: o.x, ...axisBase(t), splitLine: { show: false } }, val = { type: 'value', name: o.percent ? '%' : o.unit, max: o.percent ? 100 : undefined, nameTextStyle: { color: t['--fg-subtle'], fontSize: 11 }, ...axisBase(t) }
  return { grid: { ...grid, left: o.horizontal ? 100 : 52, top: 34 }, legend: parts.length + (o.line ? 1 : 0) > 1 ? { top: 0, right: 0, textStyle: { color: t['--fg-subtle'], fontSize: 11 }, itemWidth: 12, itemHeight: 10 } : undefined, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tip(t), valueFormatter: (v: any) => v == null ? '—' : `${inr(+v, 1)} ${o.percent ? '%' : o.unit}` },
    xAxis: o.horizontal ? val : cat, yAxis: o.horizontal ? cat : val,
    series: [...parts.map((p, i) => ({ type: 'bar', stack: 's', name: p.name, barMaxWidth: 28, data: p.data, itemStyle: { color: p.color || series(t, i), borderColor: t['--bg-base'], borderWidth: 1 } })),
      ...(o.line ? [{ type: 'line', name: o.line.name, data: o.line.data, lineStyle: { width: 2, color: t['--fg-base'] }, itemStyle: { color: t['--fg-base'] }, symbolSize: 6 }] : [])] }
}
/** Waterfall: start total, steps down, end total (IWA balance SIV → NRW). */
export function waterfallOpt(t: Tok, o: { steps: { label: string; value: number; kind: 'total' | 'down' | 'end' }[]; unit: string }) {
  let run = 0; const base: (number | null)[] = [], val: { value: number; itemStyle: any }[] = []
  for (const s of o.steps) { if (s.kind === 'total') { base.push(0); val.push({ value: s.value, itemStyle: { color: series(t, 0) } }); run = s.value } else if (s.kind === 'down') { run -= s.value; base.push(run); val.push({ value: s.value, itemStyle: { color: series(t, 1) } }) } else { base.push(0); val.push({ value: s.value, itemStyle: { color: series(t, 4) } }) } }
  return { grid: { ...grid, left: 64 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tip(t), formatter: (ps: any) => { const p = ps.find((x: any) => x.seriesIndex === 1); return `${p.name}: ${inr(p.value)} ${o.unit}` } },
    xAxis: { type: 'category', data: o.steps.map(s => s.label), ...axisBase(t), splitLine: { show: false }, axisLabel: { color: t['--fg-subtle'], fontSize: 11, interval: 0, width: 80, overflow: 'break' } }, yAxis: { type: 'value', name: o.unit, nameTextStyle: { color: t['--fg-subtle'], fontSize: 11 }, ...axisBase(t) },
    series: [{ type: 'bar', stack: 'w', data: base, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, tooltip: { show: false } }, { type: 'bar', stack: 'w', data: val, barMaxWidth: 48, label: { show: true, position: 'top', color: t['--fg-base'], fontSize: 11, formatter: (p: any) => inr(p.value) } }] }
}
/** Scatter with a least-squares trend line (relation, not causation). */
export function scatterOpt(t: Tok, o: { points: { x: number; y: number; label: string; flag?: boolean }[]; xUnit: string; yUnit: string; xName: string; yName: string }) {
  const n = o.points.length; const mx = o.points.reduce((s, p) => s + p.x, 0) / (n || 1), my = o.points.reduce((s, p) => s + p.y, 0) / (n || 1)
  const b = o.points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / (o.points.reduce((s, p) => s + (p.x - mx) ** 2, 0) || 1); const a = my - b * mx
  const xs = o.points.map(p => p.x); const x0 = Math.min(...xs), x1 = Math.max(...xs)
  return { grid: { ...grid, left: 56, bottom: 40 }, tooltip: { trigger: 'item', ...tip(t), formatter: (p: any) => p.seriesIndex ? 'Trend line' : `${p.data[2]}<br/>${o.xName}: ${inr(p.data[0], 1)} ${o.xUnit}<br/>${o.yName}: ${inr(p.data[1], 3)} ${o.yUnit}` },
    xAxis: { type: 'value', name: `${o.xName} (${o.xUnit})`, nameLocation: 'middle', nameGap: 26, scale: true, nameTextStyle: { color: t['--fg-subtle'], fontSize: 11 }, ...axisBase(t) },
    yAxis: { type: 'value', name: `${o.yName} (${o.yUnit})`, scale: true, nameTextStyle: { color: t['--fg-subtle'], fontSize: 11, align: 'left' }, ...axisBase(t) },
    series: [{ type: 'scatter', symbolSize: 10, data: o.points.map(p => [p.x, p.y, p.label]), itemStyle: { color: (p: any) => o.points[p.dataIndex].flag ? series(t, 4) : series(t, 0), borderColor: t['--bg-base'], borderWidth: 2 },
      label: { show: true, formatter: (p: any) => o.points[p.dataIndex].flag ? p.data[2] : '', position: 'right', color: t['--fg-base'], fontSize: 11 } },
      { type: 'line', data: n > 1 ? [[x0, a + b * x0], [x1, a + b * x1]] : [], showSymbol: false, lineStyle: { color: t['--fg-muted'], type: 'dashed', width: 1.5 }, silent: true }] }
}
/** Heatmap: rows × columns (hour × day, DMA × day) with a sequential palette, gaps blank. */
export function heatOpt(t: Tok, o: { x: string[]; y: string[]; cells: [number, number, number | null][]; unit: string; min?: number; max?: number; diverge?: number; lowBad?: boolean }) {
  const vals = o.cells.map(c => c[2]).filter((v): v is number => v != null)
  return { grid: { left: 64, right: 72, top: 8, bottom: 30 }, tooltip: { ...tip(t), formatter: (p: any) => `${o.y[p.data[1]]} · ${o.x[p.data[0]]}<br/>${p.data[2] == null ? 'no data (gap)' : inr(p.data[2], 1) + ' ' + o.unit}` },
    xAxis: { type: 'category', data: o.x, ...axisBase(t), splitArea: { show: false }, splitLine: { show: false } }, yAxis: { type: 'category', data: o.y, ...axisBase(t), splitLine: { show: false } },
    visualMap: { min: o.min ?? Math.min(...vals), max: o.max ?? Math.max(...vals), calculable: false, orient: 'vertical', right: 4, top: 'middle', itemHeight: 120, textStyle: { color: t['--fg-subtle'], fontSize: 11 }, text: [o.unit, ''],
      inRange: { color: o.diverge != null ? (o.lowBad ? [t['--div-hi'], t['--div-mid'], t['--div-lo']] : [t['--div-lo'], t['--div-mid'], t['--div-hi']]) : [t['--seq-0'], t['--seq-1'], t['--seq-2'], t['--seq-3'], t['--seq-4']] } },
    series: [{ type: 'heatmap', data: o.cells.map(c => [c[0], c[1], c[2] ?? '-']), itemStyle: { borderColor: t['--bg-base'], borderWidth: 1 }, emphasis: { itemStyle: { borderColor: t['--fg-base'] } } }] }
}
/** Calendar heatmap (day × month) for one daily measure. */
export function calendarOpt(t: Tok, o: { days: { d: string; v: number | null }[]; unit: string; min?: number; max?: number; reverse?: boolean }) {
  const vals = o.days.map(x => x.v).filter((v): v is number => v != null); const from = o.days[0]?.d, to = o.days[o.days.length - 1]?.d
  const ramp = [t['--seq-0'], t['--seq-1'], t['--seq-2'], t['--seq-3'], t['--seq-4']]
  return { tooltip: { ...tip(t), formatter: (p: any) => `${dmy(p.data[0])}: ${p.data[1] == null || p.data[1] === '-' ? 'no data (gap)' : inr(+p.data[1], 1) + ' ' + o.unit}` },
    visualMap: { min: o.min ?? Math.min(...vals), max: o.max ?? Math.max(...vals), orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 10, itemHeight: 140, textStyle: { color: t['--fg-subtle'], fontSize: 11 }, text: [o.unit, ''], inRange: { color: o.reverse ? [...ramp].reverse() : ramp } },
    calendar: { range: [from, to], top: 24, left: 36, right: 12, bottom: 44, cellSize: ['auto', 13], splitLine: { lineStyle: { color: t['--border-base'] } }, itemStyle: { color: t['--bg-base'], borderColor: t['--border-base'] },
      dayLabel: { color: t['--fg-subtle'], fontSize: 10, firstDay: 1, nameMap: ['S', 'M', 'T', 'W', 'T', 'F', 'S'] }, monthLabel: { color: t['--fg-subtle'], fontSize: 11 }, yearLabel: { show: false } },
    series: [{ type: 'heatmap', coordinateSystem: 'calendar', data: o.days.map(x => [x.d, x.v ?? '-']) }] }
}
/** Box plot of a spread (pressure per DMA), with a limit line. */
export function boxOpt(t: Tok, o: { rows: { label: string; min: number | null; q1: number | null; med: number | null; q3: number | null; max: number | null }[]; unit: string; limit?: Ref }) {
  return { grid: { ...grid, left: 52 }, tooltip: { trigger: 'item', ...tip(t), formatter: (p: any) => { const v = p.data.slice(-5); return `${p.name}<br/>min ${v[0]} · Q1 ${v[1]} · median ${v[2]} · Q3 ${v[3]} · max ${v[4]} ${o.unit}` } },
    xAxis: { type: 'category', data: o.rows.map(r => r.label), ...axisBase(t), splitLine: { show: false } }, yAxis: { type: 'value', name: o.unit, scale: true, nameTextStyle: { color: t['--fg-subtle'], fontSize: 11 }, ...axisBase(t) },
    series: [{ type: 'boxplot', data: o.rows.map(r => [r.min, r.q1, r.med, r.q3, r.max]), itemStyle: { color: t['--seq-1'], borderColor: series(t, 0), borderWidth: 1.5 }, markLine: o.limit ? { symbol: 'none', silent: true, data: refLines(t, [o.limit]) } : undefined }] }
}

// ── formula tip, honesty markers, ⋯ menu ──────────────────────────────────────────────────────────────────────────────
export function FormulaTip({ ids }: { ids: string[] }) {
  const [open, setOpen] = useState(false); const fs = ids.map(id => FORMULAS.find(f => f.id === id)).filter(Boolean) as typeof FORMULAS
  if (!fs.length) return null
  return <span className="an-ftip no-pdf" onMouseLeave={() => setOpen(false)}>
    <button type="button" className="an-ib" aria-expanded={open} aria-label={`Formula ${ids.join(', ')}`} onClick={() => setOpen(!open)} onFocus={() => setOpen(true)}>ⓘ</button>
    {open && <span className="an-fpop" role="dialog" aria-label={`Formula ${ids.join(', ')}`}>{fs.map(f => <span key={f.id} className="an-fone"><b>{f.id} {f.title}</b>
      <code>{f.formula.map(prettyFormula).join('   ')}</code><span><i>Settings:</i> {f.settings}</span><span><i>Worked example (PRD 16.4):</i> {(f as any).example}</span><Link to={formulaHref(f.id)}>Calculation reference ›</Link></span>)}</span>}
  </span>
}
export type Marks = { indicative?: boolean; estimates?: boolean; forecast?: boolean; notMeasurable?: string; note?: string }
export function Markers({ m }: { m?: Marks }) {
  if (!m) return null
  return <>{m.indicative && <span className="an-mk an-mk-ind" title="Completeness below 90 % (M5-02, F-04)">Indicative</span>}{m.estimates && <span className="an-mk an-mk-est" title="Uses F-05 estimates for missing reads">Includes estimates</span>}
    {m.forecast && <span className="an-mk an-mk-fc">Forecast</span>}{m.notMeasurable && <span className="an-mk an-mk-nm">Not measurable: {m.notMeasurable}</span>}</>
}
function svgToPng(svg: SVGSVGElement, name: string) {
  const r = svg.getBoundingClientRect(); const s = new XMLSerializer().serializeToString(svg); const img = new Image(); const cv = document.createElement('canvas'); cv.width = r.width * 2; cv.height = r.height * 2
  img.onload = () => { const g = cv.getContext('2d')!; g.fillStyle = getComputedStyle(document.body).backgroundColor || 'white'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); cv.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 800) }) }
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.includes('xmlns=') ? s : s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))
}
const csvOf = (head: string[], rows: (string | number | null | undefined)[][]) => [head, ...rows].map(r => r.map(v => { const x = v == null ? '' : String(v); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x }).join(',')).join('\n')
export const auditExport = (what: string, file: string) => api('/admin/wms/audit/event', { method: 'POST', body: { action: 'export.analytics', entity: what, detail: `${file} · masked as for your role`, record: what } }).catch(() => {})

export type Table = { head: string[]; rows: (string | number | null)[][] }
/** Every figure (§4.4): title as a question, ⓘ formula, data date, markers, ⋯ menu (table, CSV, PNG, copy link). */
export function ChartPanel({ id, title, sub, formula, dataTo, marks, table, children, full, phase, empty, actions, className }: { id: string; title: string; sub?: React.ReactNode; formula?: string[]; dataTo?: string; marks?: Marks; table?: Table; children: React.ReactNode; full?: boolean; phase?: 'EXP' | 'Phase 2'; empty?: string | null; actions?: React.ReactNode; className?: string }) {
  const { perms } = useSession(); const [asTable, setAsTable] = useState(false); const [menu, setMenu] = useState(false); const ref = useRef<HTMLElement>(null)
  const name = id.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  const items: [string, () => void, boolean][] = [
    [asTable ? 'View as chart' : 'View as table', () => setAsTable(!asTable), !!table],
    ['Download CSV', () => { if (!table) return; download(`${name}.csv`, csvOf(table.head, table.rows)); auditExport(id, `${name}.csv`) }, !!table && perms?.can_export !== false],
    ['Download PNG', () => { const s = ref.current?.querySelector('.an-ec svg, svg.an-map') as SVGSVGElement | null; if (s) { svgToPng(s, `${name}.png`); auditExport(id, `${name}.png`) } else toast.info('This figure has no picture to save.') }, perms?.can_export !== false],
    ['Copy link', () => { const u = location.href.split('#')[0] + '#' + id; navigator.clipboard?.writeText(u).catch(() => {}); toast.success('Link copied', { description: 'Keeps the filters; the receiver sees only their own scope (TP-52).' }) }, true]]
  return <section ref={ref} id={id} className={'card an-panel' + (full ? ' an-full' : '') + (className ? ' ' + className : '')} data-pdf data-pdf-title={title} data-pdf-full={full ? '' : undefined} data-testid={'panel-' + id} aria-labelledby={id + '-t'}>
    <div className="an-ph"><div className="an-pt"><b id={id + '-t'}>{title}{phase && <span className="exptag" style={{ marginLeft: 6 }}>{phase}</span>}</b>{formula && <FormulaTip ids={formula} />}{sub && <small>{sub}</small>}</div>
      <div className="an-pa no-pdf">{actions}<span className="an-menu"><button type="button" className="an-ib" aria-haspopup="menu" aria-expanded={menu} aria-label={`More for ${title}`} onClick={() => setMenu(!menu)} onBlur={() => setTimeout(() => setMenu(false), 150)}>⋯</button>
        {menu && <span className="an-mpop" role="menu">{items.filter(i => i[2]).map(([l, f]) => <button key={l} type="button" role="menuitem" onMouseDown={e => e.preventDefault()} onClick={() => { setMenu(false); f() }}>{l}</button>)}</span>}</span></div></div>
    {empty ? <div className="an-empty" role="note">{empty}</div> : asTable && table ? <div className="an-tw"><table className="t"><thead><tr>{table.head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c == null ? '—' : c}</td>)}</tr>)}</tbody></table></div> : children}
    {(dataTo || marks) && <div className="an-pf"><span>{dataTo ? `Data to ${dataTo}` : ''}</span><Markers m={marks} /></div>}
  </section>
}

// ── KPI tile (§5) ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function Spark({ data, color }: { data: (number | null)[]; color?: string }) {
  const v = data.filter((x): x is number => x != null); if (v.length < 2) return null; const lo = Math.min(...v), hi = Math.max(...v); const W = 90, H = 22
  let d = ''; data.forEach((x, i) => { if (x == null) return; const px = (i / (data.length - 1)) * W, py = H - 2 - ((x - lo) / (hi - lo || 1)) * (H - 4); d += (d && data[i - 1] != null ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1) })
  return <svg className="an-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden><path d={d} fill="none" style={{ stroke: color || 'var(--ch-1)' }} strokeWidth={1.5} /></svg>
}
export function KpiTile({ label, value, unit, dataTo, cur, prev, better = 'down', target, spark, marks, formula, to, hidden, loading, sub, testid }: { label: string; value: React.ReactNode; unit?: string; dataTo?: string; cur?: number | null; prev?: number | null; better?: 'down' | 'up'; target?: { v: number; label?: string }; spark?: (number | null)[]; marks?: Marks; formula?: string[]; to?: string; hidden?: string; loading?: boolean; sub?: React.ReactNode; testid?: string }) {
  if (loading) return <div className="an-kt skl" aria-busy="true" />
  if (hidden) return <div className="an-kt an-kt-na" data-testid={testid}><span className="an-kl">{label}</span><b>Not available for your role</b><small>{hidden}</small></div>
  const delta = cur != null && prev != null && prev !== 0 ? (cur - prev) / Math.abs(prev) * 100 : null; const good = delta == null ? null : better === 'down' ? delta <= 0 : delta >= 0
  const st = target && cur != null ? ((better === 'down' ? cur <= target.v : cur >= target.v) ? 'good' : 'bad') : null
  const body = <>
    <span className="an-kl">{label}{formula && <FormulaTip ids={formula} />}</span>
    <span className={'an-kv' + (typeof value === 'string' && /[a-z]{3}/i.test(value) ? ' is-text' : '')}>{value}{unit && <small>{unit}</small>}</span>
    <span className="an-kd">{delta != null && <span className={'an-dl ' + (good ? 'is-good' : 'is-bad')}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)} %<span className="an-vs"> vs prev.</span></span>}
      {st && <span className={'an-st is-' + st}>{st === 'good' ? '✓ within' : '! off'} {target!.label || `target ${target!.v}`}</span>}{spark && <Spark data={spark} />}</span>
    {sub && <span className="an-ks">{sub}</span>}<span className="an-ks">{dataTo && `Data to ${dataTo}`} <Markers m={marks} /></span></>
  return to ? <Link to={to} className="an-kt" data-testid={testid}>{body}</Link> : <div className="an-kt" data-testid={testid}>{body}</div>
}
/** Tiles in one row up to 7; 8 or more split into two even rows (fewer columns on narrow screens). */
export const KpiRow = ({ children }: { children: React.ReactNode }) => { const n = React.Children.toArray(children).length; const c = n > 7 ? Math.ceil(n / 2) : Math.max(n, 1)
  return <div className="an-kts kpis" role="list" style={{ ['--c' as any]: c }}>{children}</div> }

// ── bullet, rank list, insight strip ──────────────────────────────────────────────────────────────────────────────────
/** Bullet chart: value against a target with three bands (bad, near, good); a text marker carries the status. */
export function Bullet({ label, value, target, max, unit, better = 'up', sub }: { label: string; value: number | null; target: number; max: number; unit: string; better?: 'up' | 'down'; sub?: string }) {
  const p = (v: number) => Math.max(0, Math.min(100, v / max * 100)); const ok = value != null && (better === 'up' ? value >= target : value <= target)
  return <div className="an-bul" role="img" aria-label={`${label}: ${value ?? 'no data'} ${unit}, target ${target} ${unit}`}>
    <span className="an-bl">{label}{sub && <small> {sub}</small>}</span>
    <span className="an-bt"><i className="an-bb b1" style={{ width: p(target * 0.85) + '%' }} /><i className="an-bb b2" style={{ left: p(target * 0.85) + '%', width: p(target) - p(target * 0.85) + '%' }} /><i className="an-bb b3" style={{ left: p(target) + '%', right: 0 }} />
      {value != null && <i className="an-bv" style={{ width: p(value) + '%' }} />}<i className="an-btg" style={{ left: p(target) + '%' }} /></span>
    <span className={'an-bvl ' + (value == null ? '' : ok ? 'is-good' : 'is-bad')}>{value == null ? '—' : `${value.toFixed(1)} ${unit}`} {value != null && (ok ? '✓' : '▼')}</span>
  </div>
}
export function InsightStrip({ items }: { items: { text: string; to: string }[] }) {
  if (!items.length) return null
  return <div className="an-ins" role="list" aria-label="Insights" data-testid="insights" data-pdf data-pdf-title="Insights (rule-based, not AI)" data-pdf-full=""><span className="an-ins-h">Insights <small>Rule-based, not AI (the AI summary M8-11 is Phase 2)</small></span>
    {items.map((x, i) => <a key={i} role="listitem" href={x.to} onClick={e => { e.preventDefault(); document.querySelector(x.to)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{x.text}</a>)}</div>
}

// ── analytic table (§5): rank, totals, data bars, sparkline, status, pinned first column, column chooser, export ─────
export type Col<T> = { key: string; label: string; num?: boolean; dec?: number; get: (r: T) => number | string | null | undefined; render?: (r: T) => React.ReactNode; bar?: boolean; status?: (r: T) => 'good' | 'warning' | 'critical' | null; total?: 'sum' | 'avg' }
export function AnalyticTable<T>({ id, rows, cols, rank, spark, exportName, onRow, note }: { id: string; rows: T[]; cols: Col<T>[]; rank?: boolean; spark?: { label: string; get: (r: T) => (number | null)[] }; exportName: string; onRow?: (r: T) => void; note?: string }) {
  const { perms } = useSession(); const [hide, setHide] = useState<string[]>([]); const [pick, setPick] = useState(false); const [sort, setSort] = useState<{ k: string; dir: 1 | -1 } | null>(null)
  const vis = cols.filter(c => !hide.includes(c.key)); const max = useMemo(() => Object.fromEntries(cols.filter(c => c.bar).map(c => [c.key, Math.max(...rows.map(r => +(c.get(r) ?? 0)))])), [rows, cols])
  const sorted = useMemo(() => { if (!sort) return rows; const c = cols.find(x => x.key === sort.k)!; return [...rows].sort((a, b) => { const x = c.get(a), y = c.get(b); return (x == null ? 1 : y == null ? -1 : x > y ? 1 : x < y ? -1 : 0) * sort.dir }) }, [rows, sort, cols])
  const fmt = (c: Col<T>, v: any) => v == null ? '—' : c.num && typeof v === 'number' ? inr(v, c.dec ?? 0) : String(v)
  const tot = (c: Col<T>) => { const v = rows.map(r => c.get(r)).filter((x): x is number => typeof x === 'number'); if (!c.total || !v.length) return ''; const s = v.reduce((a, b) => a + b, 0); return fmt(c, c.total === 'sum' ? s : s / v.length) }
  const exp = () => { download(`${exportName}.csv`, csvOf(cols.map(c => c.label), sorted.map(r => cols.map(c => c.get(r) as any)))); auditExport(id, `${exportName}.csv`) }
  return <div className="an-at" data-testid={'table-' + id}>
    <div className="an-at-bar no-pdf"><span className="an-menu"><button type="button" className="lnk" aria-expanded={pick} onClick={() => setPick(!pick)}>Columns</button>{pick && <span className="an-mpop an-cols">{cols.slice(1).map(c => <label key={c.key}><input type="checkbox" checked={!hide.includes(c.key)} onChange={() => setHide(h => h.includes(c.key) ? h.filter(x => x !== c.key) : [...h, c.key])} /> {c.label}</label>)}</span>}</span>
      {perms?.can_export !== false && <button type="button" className="lnk" onClick={exp}><Icon name="download" size={14} />CSV</button>}{note && <small>{note}</small>}</div>
    <div className="an-tw"><table className="t an-t"><thead><tr>{rank && <th>#</th>}{vis.map(c => <th key={c.key} className={c.num ? 'num' : ''} aria-sort={sort?.k === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}><button type="button" className="an-sort" onClick={() => setSort(s => s?.k === c.key ? { k: c.key, dir: (s.dir * -1) as 1 | -1 } : { k: c.key, dir: -1 })}>{c.label}</button></th>)}{spark && <th>{spark.label}</th>}</tr></thead>
      <tbody>{sorted.map((r, i) => <tr key={i} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'clk' : ''}>{rank && <td className="num">{i + 1}</td>}
        {vis.map(c => { const v = c.get(r); const st = c.status?.(r); return <td key={c.key} className={(c.num ? 'num ' : '') + (st ? 'an-c-' + st : '')}>{c.bar && typeof v === 'number' && <i className="an-db" style={{ width: `${Math.max(0, v) / (max[c.key] || 1) * 100}%` }} aria-hidden />}<span>{c.render ? c.render(r) : fmt(c, v)}{st === 'critical' ? ' ▲' : st === 'warning' ? ' !' : ''}</span></td> })}
        {spark && <td><Spark data={spark.get(r)} /></td>}</tr>)}</tbody>
      {cols.some(c => c.total) && <tfoot><tr>{rank && <td />}{vis.map((c, i) => <td key={c.key} className={c.num ? 'num' : ''}>{i === 0 ? 'Total / average' : tot(c)}</td>)}{spark && <td />}</tr></tfoot>}</table></div></div>
}

// ── global filter bar (§3), kept in the URL so a share link restores it (TP-52) ─────────────────────────────────────
export const PERIODS: [string, string][] = [['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'This quarter'], ['fy', 'Financial year (Apr–Mar)'], ['13m', 'Last 13 months'], ['custom', 'Custom']]
export function useFilters(defPeriod = '30d') {
  const [sp, setSp] = useSearchParams(); const get = (k: string, d: string) => sp.get(k) || d
  const f = { period: get('period', defPeriod), from: sp.get('from'), to: sp.get('to'), compare: get('compare', 'prev'), gran: get('gran', ''), dma: sp.get('dma'), ulb: sp.get('ulb') }
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v == null || v === '') n.delete(k); else n.set(k, v); setSp(n, { replace: true }) }
  const q = new URLSearchParams(); q.set('period', f.period); if (f.from) q.set('from', f.from); if (f.to) q.set('to', f.to); if (f.dma) q.set('dma', f.dma); if (f.ulb) q.set('ulb', f.ulb)
  return { f, set, q: q.toString() }
}
export function FilterBar({ fl, ulbs, dmas, showDma, gran, note }: { fl: ReturnType<typeof useFilters>; ulbs?: { id: string; name: string }[]; dmas?: { id: string; code: string }[]; showDma?: boolean; gran?: string[]; note?: string }) {
  const { f, set } = fl; const { user } = useSession(); const [vol, setVol] = useState(() => (user && safeStorage.get('wms-an-vol:' + user.id)) || 'm³')
  const auto = f.period === 'yesterday' ? 'hour' : ['13m', 'fy', 'quarter'].includes(f.period) ? 'month' : 'day'
  return <div className="an-fb no-pdf" role="group" aria-label="Analytics filters" data-testid="an-filters">
    {ulbs && ulbs.length > 1 && <label>ULB <select className="inp" value={f.ulb || ''} onChange={e => set('ulb', e.target.value || null)}><option value="">From the scope bar</option>{ulbs.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
    {showDma && dmas && <label>Area <select className="inp" value={f.dma || ''} onChange={e => set('dma', e.target.value || null)} data-testid="an-dma"><option value="">Default</option>{dmas.map(d => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>}
    <label>Period <select className="inp" value={f.period} onChange={e => set('period', e.target.value)} data-testid="an-period">{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    {f.period === 'custom' && <><label>From <input className="inp" type="date" value={f.from || ''} onChange={e => set('from', e.target.value)} /></label><label>To <input className="inp" type="date" value={f.to || ''} onChange={e => set('to', e.target.value)} /></label></>}
    <label>Compare with <select className="inp" value={f.compare} onChange={e => set('compare', e.target.value)} data-testid="an-compare"><option value="prev">Previous period</option><option value="ly">Same period last year</option><option value="target">Target</option></select></label>
    {gran && <label>Granularity <select className="inp" value={f.gran || auto} onChange={e => set('gran', e.target.value)}>{gran.map(g => <option key={g} value={g}>{g === auto ? `${g} (auto)` : g}</option>)}</select></label>}
    <label>Volume <select className="inp" value={vol} onChange={e => { setVol(e.target.value); if (user) safeStorage.set('wms-an-vol:' + user.id, e.target.value) }}><option>m³</option><option>kL</option></select></label>
    <button type="button" className="lnk" onClick={() => { navigator.clipboard?.writeText(location.href).catch(() => {}); toast.success('Share link copied', { description: 'Keeps these filters. The receiver sees only their own scope (TP-52).' }) }} data-testid="an-share"><Icon name="share" size={14} />Share link</button>
    {note && <small className="an-fb-n">{note}</small>}
  </div>
}
