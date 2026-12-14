// Instrument graphs for one tag (BA prompt v1.1 §8.1, §8.2): Live, Simulated/model and Datasheet side by side, plus an
// Overlay switch. Used in the tag drawer, the site and plant pages, the asset card and the Trends workspace.
import { useEffect, useMemo, useState } from 'react'
import { Button, toast } from '@medusajs/ui'
import { api } from '../../lib/api'
import { now } from '@mock/db'
import { safeStorage } from '@mock/storage'
import { TsChart, istFmt, fmtV, type TSeries, type TRef, type TPt } from './TsChart'
import { Fx } from './Fx'

export const PRESETS: [string, number][] = [['1 h', 3600e3], ['6 h', 6 * 3600e3], ['24 h', 86400e3], ['7 d', 7 * 86400e3], ['30 d', 30 * 86400e3], ['90 d', 90 * 86400e3], ['1 y', 365 * 86400e3]]
/** True when the console (the .v12 container, which the viewport switcher can frame) is at most `px` wide. */
export function useNarrow(px = 600) { const get = () => ((document.querySelector('.v12') as HTMLElement)?.clientWidth || innerWidth) <= px; const [m, setM] = useState(get)
  useEffect(() => { const el = document.querySelector('.v12'); const f = () => setM(get()); f(); if (!el) { addEventListener('resize', f); return () => removeEventListener('resize', f) } const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect() }, [px]); return m }
const UKEY = 'wms-unit-pref'
export function useUnits(): [Record<string, string>, (k: string, v: string) => void] { const [u, setU] = useState<Record<string, string>>(() => { try { return JSON.parse(safeStorage.get(UKEY) || '{}') } catch { return {} } })
  return [u, (k, v) => { const n = { ...u, [k]: v }; setU(n); safeStorage.set(UKEY, JSON.stringify(n)) }] }
/** Convert from the tag's own unit to the chosen display unit. */
export function conv(v: number | null | undefined, base: string, to: string, lo = 0, hi = 10): number | null {
  if (v === null || v === undefined) return null
  if (base === to) return v
  if (base === 'm³/h' && to === 'L/s') return v / 3.6
  if (base === 'bar' && to === 'm head') return v * 10.197
  if (base === 'm' && to === 'bar') return v / 10.197
  if (base === 'm' && to === '%') return (v - lo) / (hi - lo) * 100
  return v
}
const unitsFor = (inst: any, types: any) => inst.type === 'PIT' && inst.unit === 'm' ? ['m', 'bar'] : types.units as string[]
const STATES: Record<string, string[]> = { VLV: ['Closed', 'Open', 'Trip'], PUMP: ['Stopped', 'Running'] }
export function download(name: string, mime: string, body: string) { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: mime })); a.download = name; document.body.appendChild(a); a.click(); a.remove() } catch { /* sandboxed viewer: downloads are blocked */ } }
export function toXls(head: string[], rows: (string | number)[][]) { const c = (v: any) => `<Cell><Data ss:Type="${typeof v === 'number' ? 'Number' : 'String'}">${String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</Data></Cell>`
  return `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Trend"><Table><Row>${head.map(c).join('')}</Row>${rows.map(r => `<Row>${r.map(c).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>` }

export function NotAvail({ title, text, testid }: { title: string; text: string; testid?: string }) { return <div className="tsc-na" role="note" data-testid={testid}><b>{title}</b><span>{text}</span></div> }

/** Extra reference lines and bands per instrument type (8.2 "Extra" column, PRD 15.2 defaults). */
function extras(inst: any, unit: string): { refs: TRef[]; band?: { lo: number; hi: number; label: string }; shade?: { h0: number; h1: number; label: string } } {
  const c = (v: number) => conv(v, inst.unit === 'm' && inst.type === 'PIT' ? 'm' : inst.unit, unit, inst.lo, inst.hi)!
  switch (inst.type) {
    case 'PIT': { const t = unit === 'bar' ? 2.06 : 21; return { refs: inst.outlet === 'dma' || inst.site === 'DMA3' ? [{ y: t, label: `Terminal pressure target 21 m (${unit === 'bar' ? '2.06 bar' : '21 m'})`, tone: 'target' }] : [] } }
    case 'FIT': return { refs: [], shade: { h0: 2, h1: 4, label: 'Night-flow window 02:00–04:00 IST (MNF)' } }
    case 'RLT': return { refs: [{ y: c(inst.lo + (inst.hi - inst.lo) * 0.2), label: 'L band 20 %', tone: 'limit' }, { y: c(inst.lo + (inst.hi - inst.lo) * 0.9), label: 'H band 90 %', tone: 'limit' }] }
    case 'NTU': return { refs: [{ y: 1, label: 'IS 10500 · P2 above 1 NTU', tone: 'limit' }, { y: 5, label: 'P1 above 5 NTU', tone: 'limit' }] }
    case 'RCA': return { refs: [], band: { lo: 0.2, hi: 1.0, label: 'Allowed band 0.2–1.0 mg/L' } }
    case 'PHA': return { refs: [], band: { lo: 6.5, hi: 8.5, label: 'Allowed band 6.5–8.5' } }
  }
  return { refs: [] }
}

export function InstrumentGraphs({ id, compact = false, initialSpan = 86400e3 }: { id: string; compact?: boolean; initialSpan?: number }) {
  const [span, setSpan] = useState(initialSpan); const [win, setWin] = useState<[number, number] | null>(null); const [custom, setCustom] = useState<[string, string] | null>(null)
  const [view, setView] = useState<'three' | 'overlay'>('three'); const [cmp, setCmp] = useState(false); const [d, setD] = useState<any>(null); const [err, setErr] = useState<any>(null); const [ms, setMs] = useState(0)
  const [units, setUnit] = useUnits(); const phone = useNarrow(600); const [tab, setTab] = useState<'live' | 'sim' | 'ds'>('live')
  const range = useMemo((): [number, number] => { if (custom) { const a = Date.parse(custom[0] + 'T00:00:00+05:30'), b = Date.parse(custom[1] + 'T23:59:00+05:30'); if (a < b) return [a, Math.min(b, now())] } const t = now(); return [t - span, t] }, [span, custom])
  useEffect(() => { setD(null); setErr(null); setWin(null); const t0 = performance.now()
    api(`/admin/wms/instruments/series?id=${encodeURIComponent(id)}&from=${Math.round(range[0])}&to=${Math.round(range[1])}${cmp ? '&compare=1' : ''}`).then(r => { setD(r); setMs(Math.round(performance.now() - t0)) }).catch(setErr) }, [id, range[0], range[1], cmp])
  if (err) return <div className="ban err" role="alert">{err.code === 'NOT_FOUND' ? 'Not available for your role or scope.' : err.message}</div>
  const head = <div className="ig-ctl">
    <div role="group" aria-label="Time range" className="ig-pills">{PRESETS.map(([l, s]) => <button key={l} className={'fpill ' + (!custom && span === s ? 'on' : '')} aria-pressed={!custom && span === s} onClick={() => { setCustom(null); setSpan(s) }}>{l}</button>)}
      <button className={'fpill ' + (custom ? 'on' : '')} onClick={() => setCustom(custom ? null : ['2026-12-01', '2026-12-09'])}>Custom</button></div>
    {custom && <span className="ig-cus"><input type="date" className="inp" value={custom[0]} onChange={e => setCustom([e.target.value, custom[1]])} aria-label="From" /><input type="date" className="inp" value={custom[1]} onChange={e => setCustom([custom[0], e.target.value])} aria-label="To" /></span>}
  </div>
  if (!d) return <div>{head}<div className="ig-skel" aria-busy="true" data-testid="ig-loading">{[0, 1, 2].map(k => <span key={k} className="skl" style={{ height: 160 }} />)}</div></div>
  const inst = d.inst; const t = d.type; const ulist = unitsFor(inst, t); const unit = ulist.includes(units[inst.type]) ? units[inst.type] : ulist[0]; const base = inst.unit
  const states = STATES[inst.type]; const step = !!states; const dec = inst.type === 'RCA' || inst.type === 'PHA' ? 2 : 1
  const cv = (pts: TPt[]) => pts.map(p => ({ ...p, v: conv(p.v, base, unit, inst.lo, inst.hi), min: p.min === undefined ? undefined : conv(p.min, base, unit, inst.lo, inst.hi)!, max: p.max === undefined ? undefined : conv(p.max, base, unit, inst.lo, inst.hi)! }))
  const [from, to] = win || [d.from, d.to]; const ex = extras(inst, unit)
  const live: TSeries = { name: `${inst.tag} live`, pts: cv(d.live), slot: 1, unit, dec, step, states }
  const sim: TSeries | null = d.sim ? { name: `${inst.tag} model`, pts: cv(d.sim), slot: 2, unit, dec, step, states, dashed: true } : null
  const cmpS: TSeries | null = d.compare ? { name: 'Same period last week', pts: cv(d.compare), slot: 4, unit, dec, step, states, dashed: true } : null
  const baseline = d.baseline && !step ? d.baseline.map((p: any) => ({ t: p.t, lo: conv(p.lo, base, unit, inst.lo, inst.hi), hi: conv(p.hi, base, unit, inst.lo, inst.hi) })) : undefined
  const rng = { lo: conv(inst.lo, base, unit, inst.lo, inst.hi)!, hi: conv(inst.hi, base, unit, inst.lo, inst.hi)! }
  const stale = inst.state === 'stale' || inst.state === 'nodata'
  const dataDate = (() => { const l = [...d.live].reverse().find((p: TPt) => p.v !== null); return l ? istFmt(l.t) + ' IST' : 'No data received yet' })()
  const footer = (src: React.ReactNode) => <><span>{d.agg_label}</span> · <span>Data date {dataDate}</span> · <span className="ig-src">Source: {src}</span></>
  const common = { from, to, gaps: d.gaps, late: d.late, onZoom: (a: number, b: number) => setWin([a, b]), height: compact ? 160 : 190 }
  const liveChart = <TsChart testid="ig-live" title={<>Live · {t.measure} ({unit})</>} series={[live, ...(cmpS ? [cmpS] : [])]} markers={d.alarms} manual={inst.type === 'RLT' ? d.manual.map((m: any) => ({ t: m.t, v: conv(m.v, base, unit, inst.lo, inst.hi)! })) : []} baseline={baseline} stale={stale} refs={ex.refs} band={ex.band} shade={ex.shade} {...common}
    footer={footer(<>tag {inst.tag}{inst.scada ? ` (${inst.scada})` : ''} · {inst.signal}</>)} />
  const simChart = sim ? <TsChart testid="ig-sim" title={<>Simulated · model ({unit})</>} series={[sim]} refs={ex.refs} {...common} gaps={[]} late={[]} footer={footer(<>model {d.sim_source.model} · element {inst.model} · run {d.sim_source.run}</>)} />
    : <NotAvail testid="ig-sim-na" title="Simulated · model" text={d.sim_reason} />
  const dsChart = step ? <NotAvail testid="ig-ds-na" title="Datasheet" text="Not applicable – a valve or pump state has no datasheet range." />
    : <TsChart testid="ig-ds" title={<>Datasheet · range {fmtV(rng.lo, 1)}–{fmtV(rng.hi, 1)} {unit}</>} series={[live]} band={{ lo: rng.lo, hi: rng.hi, label: `Datasheet range ${inst.range_text}` }} refs={t.acc ? [] : []}
      baseline={t.acc ? d.live.filter((p: TPt) => p.v !== null).map((p: TPt) => ({ t: p.t, lo: conv(p.v! * (1 - t.acc / 100), base, unit, inst.lo, inst.hi), hi: conv(p.v! * (1 + t.acc / 100), base, unit, inst.lo, inst.hi) })) : undefined} {...common}
      footer={footer(<>{inst.doc} · range “{inst.range_text}” · accuracy {t.acc_text}</>)} />
  const overlay = <TsChart testid="ig-overlay" title={<>Overlay · live, model and datasheet range ({unit})</>} series={[live, ...(sim ? [sim] : []), ...(cmpS ? [cmpS] : [])]} band={step ? undefined : { lo: rng.lo, hi: rng.hi, label: 'Datasheet range' }} refs={ex.refs} markers={d.alarms} {...common}
    footer={<>{footer(<>tag {inst.tag}; model {d.sim_source?.model || '—'}; datasheet {inst.doc}</>)}{sim && !step && <> · Deviation live vs model: <b data-testid="ig-dev">{(() => { let s = 0, n = 0; d.live.forEach((p: TPt, k: number) => { const m = d.sim[k]?.v; if (p.v !== null && m) { s += (p.v - m) / m * 100; n++ } }); return n ? fmtV(s / n, 1) + ' %' : '—' })()}</b></>}</>} />
  const exp = (fmt: 'csv' | 'xls') => { const rows = d.live.filter((p: TPt) => p.t >= from && p.t <= to).map((p: TPt, k: number) => [istFmt(p.t), p.v === null ? '' : +conv(p.v, base, unit, inst.lo, inst.hi)!.toFixed(3), p.min === undefined ? '' : +conv(p.min, base, unit)!.toFixed(3), p.max === undefined ? '' : +conv(p.max, base, unit)!.toFixed(3), p.q || '', d.sim?.[k]?.v == null ? '' : +conv(d.sim[k].v, base, unit, inst.lo, inst.hi)!.toFixed(3)])
    const h = ['Time (IST)', `${inst.tag} (${unit})`, 'Min', 'Max', 'Quality', 'Model']
    if (fmt === 'csv') download(`${inst.tag.replace(/\W+/g, '_')}_trend.csv`, 'text/csv', [h, ...rows].map(r => r.join(',')).join('\n') + '\n# Exported exactly what is plotted. Mock data. No personal data in tag values.')
    else download(`${inst.tag.replace(/\W+/g, '_')}_trend.xls`, 'application/vnd.ms-excel', toXls(h, rows))
    api('/admin/wms/instruments/export', { body: { ids: [inst.id], from, to, format: fmt, rows: rows.length } }).then(() => toast.success(`${fmt === 'csv' ? 'CSV' : 'Excel'} export: ${rows.length} rows`, { description: 'Exactly what is plotted · audit entry written · no personal data in tag values.' })) }
  const derived = (() => { const v = d.live.map((p: TPt) => p.v).filter((x: any) => x !== null) as number[]
    if (inst.type === 'PUMP') { let starts = 0; for (let k = 1; k < d.live.length; k++) if (d.live[k].v === 1 && d.live[k - 1].v === 0) starts++; const hrs = v.filter(x => x === 1).length * ((d.to - d.from) / d.live.length) / 3600e3; return <>Starts in range: <b>{starts}</b> · run hours in range: <b>{fmtV(hrs, 1)} h</b> · today: <b>{fmtV(Math.min(hrs, 10), 1)} h</b> (PMP_TODAY_RUN_HR_380)</> }
    if (inst.type === 'VLV') { let o = 0, c = 0; for (let k = 1; k < d.live.length; k++) { if (d.live[k].v === 1 && d.live[k - 1].v !== 1) o++; if (d.live[k].v === 0 && d.live[k - 1].v === 1) c++ } return <>Opened <b>{o}</b> times · closed <b>{c}</b> times{inst.valve === 'FCV' ? ' · FCV: no position feedback in the I/O list' : ''}</> }
    if (inst.type === 'HLT') return <>Rest level about <b>12.1 m</b> · while pumping <b>8.6 m</b> · drawdown <b>3.5 m</b>{inst.flag ? <span className="ig-flag"> ⚠ {inst.flag}</span> : null}</>
    if (inst.type === 'RLT') { const last = v[v.length - 1]; return <>Volume from tank geometry: <b>{last ? fmtV(last / (inst.hi - inst.lo) * 450, 0) : '—'} m³</b> of 450 m³ · days-to-empty at the current draw: <b>{last ? fmtV(last / 2.4 / 24 * 24, 1) : '—'} h</b> · manual dip readings drawn apart (TP-06)</> }
    if (inst.type === 'CDS') return <>Dose per m³ <span className="proposed-badge">Proposed</span>: <b>{fmtV(1.4 / 58.8 * 1000, 1)} mL/m³</b> at duty flow</>
    if (inst.type === 'FIT' && inst.outlet === 'pump') return <>Daily volume (totaliser): <b>{fmtV(v.reduce((a, b) => a + b, 0) * ((d.to - d.from) / d.live.length) / 3600e3 / Math.max(1, (d.to - d.from) / 86400e3), 0)} m³/day</b> · reversed totaliser readings are flagged (F-02)</>
    return null })()
  const graphs = phone ? <><div role="tablist" className="ig-tabs">{(['live', 'sim', 'ds'] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{k === 'live' ? 'Live' : k === 'sim' ? 'Simulated' : 'Datasheet'}</button>)}</div>{tab === 'live' ? liveChart : tab === 'sim' ? simChart : dsChart}</>
    : <div className={'ig-three' + (compact ? ' compact' : '')}>{liveChart}{simChart}{dsChart}</div>
  return <div className="ig" data-testid="inst-graphs" data-inst={inst.id}>
    {head}
    <div className="ig-ctl">
      <div role="group" aria-label="View" className="ig-pills">{([['three', 'Three graphs'], ['overlay', 'Overlay']] as const).map(([k, l]) => <button key={k} className={'fpill ' + (view === k ? 'on' : '')} aria-pressed={view === k} onClick={() => setView(k)} data-testid={'ig-view-' + k}>{l}</button>)}</div>
      {ulist.length > 1 && <label className="ig-unit">Unit <select className="inp" value={unit} onChange={e => setUnit(inst.type, e.target.value)} data-testid="ig-unit">{ulist.map(x => <option key={x}>{x}</option>)}</select></label>}
      <label className="ig-chk"><input type="checkbox" checked={cmp} onChange={e => setCmp(e.target.checked)} /> This week vs last week</label>
      {win && <Button size="small" variant="secondary" onClick={() => setWin(null)}>Reset zoom</Button>}
      {win && <><Button size="small" variant="transparent" aria-label="Pan left" onClick={() => { const w = win[1] - win[0]; setWin([Math.max(d.from, win[0] - w / 4), Math.max(d.from + w, win[1] - w / 4)]) }}>◀</Button><Button size="small" variant="transparent" aria-label="Pan right" onClick={() => { const w = win[1] - win[0]; setWin([Math.min(d.to - w, win[0] + w / 4), Math.min(d.to, win[1] + w / 4)]) }}>▶</Button></>}
      <span style={{ flex: 1 }} />
      <Button size="small" variant="secondary" onClick={() => exp('csv')} data-testid="ig-csv">CSV</Button><Button size="small" variant="secondary" onClick={() => exp('xls')} data-testid="ig-xls">Excel</Button>
    </div>
    {inst.state === 'nodata' && d.live.every((p: TPt) => p.v === null) ? <NotAvail title="Live" text="No data received yet (M2-15)." /> : view === 'three' ? graphs : overlay}
    <div className="ig-meta">{derived && <div>{derived}</div>}<div className="subtle">Loaded in {ms} ms · {d.live.length.toLocaleString('en-IN')} points · drag on a graph to zoom · gaps are shaded, never drawn as zero · {t.extra} · Received values are never edited (SEC-19).</div></div>
  </div>
}
export { Fx }
