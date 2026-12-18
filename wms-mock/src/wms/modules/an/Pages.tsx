// Analytics topic pages (BA prompt "Reports and Analytics v1.7" §6.3–6.14, D-163): one page per Analytics menu row,
// built from the shared visuals in viz.tsx and MapPanel.tsx and the /admin/wms/analytics/* API. Layout per §6: tiles →
// main visual → supporting visuals → table. Each page links to the module page behind it (D-49 keeps those in place).
import React, { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Page, useApi, useUlbQ, Loading, ErrorBanner } from '../shr/kit'
import type { Screen } from '../../spec/registry'
import { useSession } from '../../auth/session'
import { PdfButton } from '../../ui/PdfButton'
import { ChartPanel, EChart, KpiTile, KpiRow, Bullet, AnalyticTable, FilterBar, useFilters, useTok, lineOpt, barOpt, stackOpt, waterfallOpt, scatterOpt, heatOpt, calendarOpt, boxOpt, entityColor, series, inr, pct, rupee, dmy, useVolUnit, type Tok } from './viz'
import { MapPanel, type AreaVal } from './MapPanel'

const DD = (d: string) => dmy(d).slice(0, 5)
/** Fetch one analytics topic for the ULB from the filter bar (or the scope bar) and the URL filters. */
export function useAn(topic: string, fl: ReturnType<typeof useFilters>, extra = '') {
  const uq = useUlbQ(); const ulbQ = fl.f.ulb ? `ulb=${fl.f.ulb}` : uq
  return useApi<any>(`/admin/wms/analytics/${topic}?${[ulbQ, fl.q, extra].filter(Boolean).join('&')}`, [ulbQ, fl.q, extra])
}
function Shell({ screen, title, r, children, sub, fl, showDma, dmas, gran, filterNote }: { screen: Screen; title: string; r: ReturnType<typeof useAn>; children: (d: any) => React.ReactNode; sub?: (d: any) => string; fl: ReturnType<typeof useFilters>; showDma?: boolean; dmas?: (d: any) => { id: string; code: string }[]; gran?: string[]; filterNote?: string }) {
  const d = r.data
  const head = d ? `${d.ulb_name || ''} · ${d.period.label} · data to ${d.data_to}` : undefined
  return <Page id={screen.id} title={title} icon="analytics" sub={d ? (sub ? sub(d) : head) : undefined} actions={d && !d.gated && !d.empty ? <PdfButton label="Export PDF" variant="primary" title={`${title} – ${d.ulb_name || ''}`} scope={d.ulb_name} period={d.period.label} /> : undefined}>
    {!d ? (r.error ? (r.error.status === 403 ? <div className="ban info" role="note" data-testid="an-denied">{r.error.message}</div> : <ErrorBanner e={r.error} onRetry={r.reload} />) : <Loading />)
      : <div className="an-wrap" data-testid="an-page"><FilterBar fl={fl} ulbs={d.ulbs} showDma={showDma} dmas={dmas?.(d)} gran={gran} note={filterNote} />
        {d.empty ? <div className="ban info an-full">{d.empty}</div> : d.gated ? <div className="ban info an-full" data-testid="an-gated">{d.gated} No figure is shown until it is switched on (CA-07, M5-10).</div> : children(d)}</div>}
  </Page>
}
const Tabs = ({ tabs, cur, set }: { tabs: [string, string, boolean?][]; cur: string; set: (k: string) => void }) => <div className="an-tabs subnav" role="tablist">{tabs.map(([k, l, exp]) => <button key={k} role="tab" aria-selected={cur === k} className={'fpill' + (cur === k ? ' on' : '')} onClick={() => set(k)} data-testid={'tab-' + k}>{l}{exp && <span className="exptag" style={{ marginLeft: 4 }}>EXP</span>}</button>)}</div>
export const areaMap = (rows: any[], get: (r: any) => number | null, badges?: (r: any) => string[]) => Object.fromEntries(rows.map(r => [r.code, { v: get(r), nm: r.metered === false, indicative: r.indicative, badges: badges?.(r) } as AreaVal]))
export const gisOf = (ulb: string | null) => ({ ulb_jhs: 'jhansi', ulb_brl: 'bareilly', ulb_etw: 'etawah', ulb_fkb: 'farrukhabad', ulb_lkp: 'lakhimpur' } as Record<string, string>)[ulb || ''] || null

// ── 6.3–6.6 Water balance and NRW (W-24, W-25, W-26) ─────────────────────────────────────────────────────────────────
export function AnWaterBalance({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const tab = (new URLSearchParams(location.search)).get('tab') || 'balance'; const topic = tab === 'balance' ? 'balance' : tab
  const r = useAn(topic, fl); const t = useTok(); const nav = useNavigate(); const vol = useVolUnit()
  return <Shell screen={screen} title="Water balance and NRW" r={r} fl={fl} showDma={tab !== 'leak' && tab !== 'loss'} dmas={d => [...(tab === 'balance' ? [{ id: 'ulb', code: 'Whole ULB' }] : []), ...((d.areas || []).map((a: any) => ({ id: a.id, code: a.code })))]}
    filterNote="Meter-based figures use the last complete day. Days below 90 % meter completeness are indicative (F-04).">{d => <>
    <Tabs tabs={[['balance', 'DMA water balance'], ['mnf', 'Night flow (MNF)'], ['leak', 'Leak likelihood', true], ['loss', 'Loss events']]} cur={tab} set={k => fl.set('tab', k)} />
    {tab === 'balance' && <Balance d={d} t={t} vol={vol} onPick={(id: string) => fl.set('dma', id)} />}
    {tab === 'mnf' && <Mnf d={d} t={t} />}
    {tab === 'leak' && <Leak d={d} t={t} nav={nav} />}
    {tab === 'loss' && <Loss d={d} t={t} vol={vol} />}</>}</Shell>
}
function Balance({ d, t, vol, onPick }: any) {
  const w = d.iwa; const sel = d.selected; const dt = d.data_to; const daily: any[] = d.daily
  const cur = d.areas.find((a: any) => a.id === sel.id); const days = w?.days || 1
  return <>
    <KpiRow>
      <KpiTile label="System input volume" value={w ? inr(Math.round(w.siv / days)) : '—'} unit={`${vol}/day`} formula={['F-02']} dataTo={dt} spark={daily.map(x => x.siv)} testid="kt-siv" />
      <KpiTile label="Billed metered consumption" value={w ? inr(Math.round(w.bac / days)) : '—'} unit={`${vol}/day`} formula={['F-03', 'F-05']} dataTo={dt} marks={{ estimates: w?.est > 0 }} />
      <KpiTile label="NRW" value={w ? pct(w.pct) : '—'} cur={w?.pct} prev={cur?.prev7} target={{ v: d.target, label: `target ${d.target} %` }} formula={['F-01']} dataTo={dt} spark={daily.map(x => x.pct)} marks={{ indicative: (w?.comp ?? 100) < 90, notMeasurable: d.measurable ? undefined : 'no inlet meter' }} testid="kt-nrw" />
      <KpiTile label="Meter completeness" value={w ? pct(w.comp) : '—'} better="up" target={{ v: 90, label: '≥ 90 % valid' }} formula={['F-04']} dataTo={dt} sub={w ? `${w.valid} of ${w.days} days valid` : undefined} />
      <KpiTile label="Loss cost" value={d.loss_cost ? rupee(d.loss_cost.per_day) : 'Rate not set'} unit={d.loss_cost ? '/day' : undefined} formula={['F-10']} dataTo={dt} sub={d.loss_cost ? `₹ ${d.loss_cost.rate}/kL · period ${rupee(d.loss_cost.period)}` : 'Enter the ₹/kL rate in Settings › Water balance (M5-06); never shown as ₹ 0.'} />
      <KpiTile label="NRW per connection" value={d.norm?.perConn != null ? inr(d.norm.perConn, 1) : '—'} unit="L/conn/day" formula={['F-06']} dataTo={dt} sub={d.norm?.perKm != null ? `${inr(d.norm.perKm, 1)} m³/km of mains/day` : 'Mains length not set'} />
      <KpiTile label="ILI / UARL" value="Not computed" formula={['F-09']} sub={d.ili_note} />
    </KpiRow>
    {!d.measurable && <div className="ban info an-full" data-testid="not-measurable">{sel.code} is not measurable: it has no inlet meter (M5-03). Its NRW is never shown as 0; choose another DMA or the whole ULB.</div>}
    {w && <ChartPanel id="an-iwa" full title={`IWA water balance, ${sel.code}, ${d.period.label}`} formula={['F-01', 'F-08']} dataTo={dt} marks={{ estimates: w.est > 0, indicative: w.comp < 90 }}
      table={{ head: ['Component', `${vol}`], rows: [['System input volume', w.siv], ['Billed metered consumption', w.bac], ['Billed unmetered', w.billed_unmetered], ['Unbilled authorised', w.uac], ['Apparent losses', w.apparent], ['Real losses', w.real], ['NRW', w.nrw]] }}>
      <table className="t an-iwa" data-testid="iwa-table"><tbody>
        <tr><td rowSpan={4}><b>System input volume</b><br />{inr(w.siv)} {vol}</td><td rowSpan={2}>Authorised consumption<br />{inr(w.bac + w.uac)}</td><td>Billed authorised<br />{inr(w.bac + w.billed_unmetered)}</td><td>Billed metered {inr(w.bac)} · unmetered {inr(w.billed_unmetered)}</td><td>Revenue water {inr(w.bac)}</td></tr>
        <tr><td>Unbilled authorised<br />{inr(w.uac)}</td><td>Flushing, fire-fighting (entered)</td><td rowSpan={3}><b>Non-revenue water</b><br />{inr(w.nrw)} ({pct(w.pct)})</td></tr>
        <tr><td rowSpan={2}>Water losses<br />{inr(w.apparent + w.real)}</td><td>Apparent losses<br />{inr(w.apparent)}</td><td>Meter error, theft (3 % of billed, CA-14)</td></tr>
        <tr><td>Real losses<br />{inr(w.real)}</td><td>Leaks, bursts, overflows</td></tr></tbody></table>
      <small className="an-note">{w.method}</small></ChartPanel>}
    {w && <ChartPanel id="an-waterfall" title="From system input to NRW" sub={`${sel.code} · ${vol} in the period`} formula={['F-01']} dataTo={dt}>
      <EChart height={260} label={`Waterfall: SIV ${w.siv}, billed ${w.bac}, unbilled ${w.uac}, apparent ${w.apparent}, real ${w.real}, NRW ${w.nrw}`} option={waterfallOpt(t, { unit: vol, steps: [{ label: 'System input', value: w.siv, kind: 'total' }, { label: 'Billed metered', value: w.bac, kind: 'down' }, { label: 'Unbilled authorised', value: w.uac, kind: 'down' }, { label: 'Apparent losses', value: w.apparent, kind: 'down' }, { label: 'Real losses', value: w.real, kind: 'down' }, { label: 'NRW', value: w.nrw, kind: 'end' }] })} /></ChartPanel>}
    <ChartPanel id="an-nrw" full title={`Daily NRW %, ${sel.code}, ${d.period.label}`} sub="Shaded days: meter completeness below 90 % (indicative). Recalculated days after late data are marked." formula={['F-01', 'F-04']} dataTo={dt} marks={{ indicative: daily.some(x => x.indicative), estimates: daily.some(x => x.estimates) }}
      empty={d.measurable ? null : 'Not measurable: no inlet meter. No line is drawn (never 0).'} table={{ head: ['Day', 'NRW %', 'Completeness %', 'Indicative', 'Recalculated'], rows: daily.map(x => [dmy(x.d), x.pct, x.comp, x.indicative ? 'yes' : '', x.recalc ? 'yes' : '']) }}>
      <EChart height={240} label={`Daily NRW % for ${sel.code}: from ${daily[0]?.pct ?? '—'} % to ${daily[daily.length - 1]?.pct ?? '—'} %`} option={lineOpt(t, { x: daily.map(x => DD(x.d)), unit: '%', series: [{ name: 'NRW %', data: daily.map(x => x.pct) }], refs: [{ y: d.target, label: `Target ${d.target} %`, tone: 'target' }, { y: 15, label: '15 %', tone: 'ref' }],
        shade: daily.filter(x => x.indicative).map(x => DD(x.d)), marks: daily.filter(x => x.recalc).slice(0, 3).map(x => ({ x: DD(x.d), label: 'Recalculated' })), zoom: daily.length > 40 })} /></ChartPanel>
    <ChartPanel id="an-losses" title="Apparent and real losses by month" sub={`${sel.code} · last 13 months, ${vol}; the last bar is month to date`} formula={['F-08']} dataTo={dt} table={{ head: ['Month', 'Apparent', 'Real'], rows: d.monthly.map((m: any) => [m.label, m.apparent, m.real]) }} empty={d.measurable ? null : 'Not measurable: no inlet meter.'}>
      <EChart height={240} label="Stacked bar of apparent and real losses by month" option={stackOpt(t, { x: d.monthly.map((m: any) => m.label), unit: vol, parts: [{ name: 'Real losses', data: d.monthly.map((m: any) => m.real), color: series(t, 0) }, { name: 'Apparent losses', data: d.monthly.map((m: any) => m.apparent), color: series(t, 2) }] })} /></ChartPanel>
    <ChartPanel id="an-map" title="NRW % by DMA" sub="Blue below the 20 % target, crimson above; dashed outline: indicative or not measurable. Select a DMA." formula={['F-01']} dataTo={dt}>
      <MapPanel gisKey={gisOf(d.ulb_id)} label="NRW by DMA map" unit="%" legend="NRW % against the 20 % target" palette="div" center={d.target} selected={sel.code} onSelect={code => { const a = d.areas.find((x: any) => x.code === code); a && onPick(a.id) }} dataTo={dt}
        values={areaMap(d.areas, r => r.pct, r => r.metered ? [`SIV ${inr(r.siv || 0)}`, `${pct(r.comp)} complete`] : [])} /></ChartPanel>
    <ChartPanel id="an-dmas" full title="DMA balance table" sub="Click a row to open it above. Not measurable rows have no inlet meter." formula={['F-01', 'F-04', 'F-11']} dataTo={dt}>
      <AnalyticTable id="dmas" exportName="dma-balance" rows={d.areas} rank onRow={(r: any) => onPick(r.id)} spark={{ label: 'NRW % 30 d', get: (r: any) => r.spark_pct || [] }}
        cols={[{ key: 'code', label: 'DMA', get: (r: any) => r.code }, { key: 'siv', label: `SIV ${vol}/day`, num: true, bar: true, get: (r: any) => r.siv, total: 'sum' }, { key: 'pct', label: 'NRW %', num: true, dec: 1, get: (r: any) => r.pct, render: (r: any) => r.metered ? pct(r.pct) : 'Not measurable', status: (r: any) => r.pct == null ? null : r.pct > 30 ? 'critical' : r.pct > d.target ? 'warning' : 'good' },
          { key: 'comp', label: 'Complete %', num: true, dec: 1, get: (r: any) => r.comp, render: (r: any) => <>{pct(r.comp)}{r.indicative && <span className="an-mk an-mk-ind">Indicative</span>}</> }, { key: 'mnf', label: 'MNF m³/h', num: true, dec: 1, get: (r: any) => r.mnf }, { key: 'hours', label: 'Supply h/day', num: true, dec: 1, get: (r: any) => r.hours, total: 'avg' }]} /></ChartPanel>
    {d.subs.length > 0 && <ChartPanel id="an-subs" full title="Sub-DMA balance" sub="Only sub-DMAs with an inlet meter are measured (M5-03)." formula={['F-01']} dataTo={dt}>
      <AnalyticTable id="subs" exportName="sub-dma-balance" rows={d.subs} cols={[{ key: 'code', label: 'Sub-DMA', get: (r: any) => r.code }, { key: 'dma', label: 'DMA', get: (r: any) => r.dma }, { key: 'siv', label: `SIV ${vol}/day`, num: true, get: (r: any) => r.siv, render: (r: any) => r.metered ? inr(r.siv) : '—' },
        { key: 'pct', label: 'NRW %', num: true, dec: 1, get: (r: any) => r.pct, render: (r: any) => r.metered ? pct(r.pct) : <span className="an-mk an-mk-nm">Not measurable</span> }, { key: 'comp', label: 'Complete %', num: true, dec: 1, get: (r: any) => r.comp }]} /></ChartPanel>}
  </>
}
function Mnf({ d, t }: any) {
  const dt = d.data_to; const x = d.daily.map((r: any) => DD(r.d)); const marks = d.events.flatMap((e: any) => [{ x: DD(e.repair), label: `Repair ${e.id}` }]).filter((m: any) => x.includes(m.x))
  const nights = d.nights as { t: number; q: number | null }[]; const hours = ['22', '23', '00', '01', '02', '03', '04', '05']; const dayKeys: string[] = []
  const cells: [number, number, number | null][] = []; nights.forEach(n => { const ist = new Date(n.t + 19800e3); const h = String(ist.getUTCHours()).padStart(2, '0'); const night = new Date(n.t + 19800e3 - (ist.getUTCHours() >= 22 ? 0 : 86400e3)).toISOString().slice(5, 10).split('-').reverse().join('-'); if (!dayKeys.includes(night)) dayKeys.push(night); const hi = hours.indexOf(h); if (hi >= 0) cells.push([dayKeys.indexOf(night), hi, n.q]) })
  return <>
    <KpiRow>
      <KpiTile label="MNF (last night)" value={inr(d.daily.at(-1)?.mnf ?? 0, 1)} unit="m³/h" formula={['F-11']} dataTo={dt} cur={d.daily.at(-1)?.mnf} prev={d.daily.at(-8)?.mnf} spark={d.daily.slice(-30).map((r: any) => r.mnf)} sub={`Window ${d.window}`} />
      <KpiTile label="Net night flow" value={inr(d.daily.at(-1)?.nnf ?? 0, 1)} unit="m³/h" formula={['F-12']} dataTo={dt} sub={`Legitimate night use ${d.qln} L/conn/h × ${inr(d.area.conns)} connections`} />
      <KpiTile label="Night-flow leakage" value={inr(d.daily.at(-1)?.leak ?? 0)} unit="m³/day" formula={['F-13']} dataTo={dt} sub={`NNF × ${d.hdf} h hour-day factor`} />
      <KpiTile label="MNF per connection" value={inr((d.daily.at(-1)?.mnf ?? 0) * 1000 / d.area.conns, 1)} unit="L/conn/h" formula={['F-11']} dataTo={dt} />
    </KpiRow>
    <ChartPanel id="an-mnf" full title={`Minimum night flow per day, ${d.area.code}, last 90 days`} sub="Vertical lines: repairs of loss events, so the drop after a repair is visible." formula={['F-11', 'F-12']} dataTo={dt} table={{ head: ['Day', 'MNF m³/h', 'NNF m³/h', 'Leakage m³/day'], rows: d.daily.map((r: any) => [dmy(r.d), r.mnf, r.nnf, r.leak]) }}>
      <EChart height={260} label={`MNF for ${d.area.code} over 90 days`} option={lineOpt(t, { x, unit: 'm³/h', series: [{ name: 'MNF', data: d.daily.map((r: any) => r.mnf) }, { name: 'Net night flow', data: d.daily.map((r: any) => r.nnf), dashed: true }], marks, zoom: true })} /></ChartPanel>
    <ChartPanel id="an-leakd" title="Night-flow leakage per day" sub={`${d.area.code} · m³/day (F-13)`} formula={['F-13']} dataTo={dt} table={{ head: ['Day', 'Leakage m³/day'], rows: d.daily.map((r: any) => [dmy(r.d), r.leak]) }}>
      <EChart height={220} label="Daily leakage estimate" option={lineOpt(t, { x, unit: 'm³/day', series: [{ name: 'Leakage', data: d.daily.map((r: any) => r.leak), area: true }], marks, dec: 0 })} /></ChartPanel>
    <ChartPanel id="an-cal" title="MNF by day, last 12 months" sub={`${d.area.code} · darker = higher night flow`} formula={['F-11']} dataTo={dt}>
      <EChart height={220} label="Calendar heatmap of MNF" option={calendarOpt(t, { days: d.calendar, unit: 'm³/h' })} /></ChartPanel>
    <ChartPanel id="an-nights" full title="Inlet flow at night, last 30 nights" sub={`${d.area.code} · hour × night, m³/h; blank = gap`} formula={['F-11']} dataTo={dt}>
      <EChart height={240} label="Hour by night heatmap of inlet flow" option={heatOpt(t, { x: dayKeys, y: hours.map(h => h + ':00'), cells, unit: 'm³/h' })} /></ChartPanel>
    <ChartPanel id="an-mnfrank" full title="DMAs ranked by MNF per connection (last 7 nights)" formula={['F-11', 'F-12', 'F-13']} dataTo={dt}>
      <AnalyticTable id="mnfrank" exportName="mnf-ranking" rows={d.rank} rank cols={[{ key: 'code', label: 'DMA', get: (r: any) => r.code }, { key: 'per_conn', label: 'MNF L/conn/h', num: true, dec: 1, bar: true, get: (r: any) => r.per_conn }, { key: 'mnf', label: 'MNF m³/h', num: true, dec: 1, get: (r: any) => r.mnf }, { key: 'nnf', label: 'NNF m³/h', num: true, dec: 1, get: (r: any) => r.nnf }, { key: 'leak', label: 'Leakage m³/day', num: true, dec: 0, get: (r: any) => r.leak, total: 'sum' }]} /></ChartPanel>
  </>
}
function Leak({ d, t, nav }: any) {
  const [sel, setSel] = useState<string>(d.rows[0]?.code); const s = d.rows.find((r: any) => r.code === sel); const dt = d.data_to
  return <>
    <ChartPanel id="an-leakmap" className="an-s8" title="Leak likelihood by DMA" sub="Darker = more likely. Select a DMA to see what drives its score." formula={['F-17']} dataTo={dt} phase="EXP">
      <MapPanel gisKey={gisOf(d.ulb_id)} label="Leak-likelihood map" unit="" legend="Leak-likelihood score (0–100)" values={Object.fromEntries(d.rows.map((r: any) => [r.code, { v: r.score }]))} selected={sel} onSelect={setSel} dataTo={dt} /></ChartPanel>
    <ChartPanel id="an-leakwhy" className="an-s4" title={`What drives ${sel}`} formula={['F-17']} dataTo={dt} sub={d.method}>
      {s && <div className="an-side">{s.inputs.map((i: any) => <Bullet key={i.k} label={i.k} sub={`weight ${i.w}`} value={i.s} target={50} max={100} unit="pts" better="down" />)}<div>Score <b>{s.score}</b> · {s.change >= 0 ? '▲' : '▼'} {Math.abs(s.change)} vs last week · {s.open_wo} open work orders</div><Link to="/work-orders">Work orders ›</Link></div>}</ChartPanel>
    <ChartPanel id="an-leaktab" full title="DMAs ranked by leak likelihood" formula={['F-17']} dataTo={dt}>
      <AnalyticTable id="leak" exportName="leak-likelihood" rows={d.rows} rank onRow={(r: any) => setSel(r.code)} cols={[{ key: 'code', label: 'DMA', get: (r: any) => r.code }, { key: 'score', label: 'Score', num: true, bar: true, get: (r: any) => r.score, status: (r: any) => r.score > 60 ? 'critical' : r.score > 40 ? 'warning' : null }, { key: 'change', label: 'Change vs last week', num: true, get: (r: any) => r.change, render: (r: any) => `${r.change >= 0 ? '▲' : '▼'} ${Math.abs(r.change)}` }, { key: 'wo', label: 'Open work orders', num: true, get: (r: any) => r.open_wo }]} /></ChartPanel>
    <div className="an-full"><Link to="/water-balance/web-m5-13">Open the leak-likelihood heatmap on the GIS map ›</Link></div>
  </>
}
function Loss({ d, t, vol }: any) {
  const dt = d.data_to; const ev: any[] = d.events; const cats: string[] = d.cats
  const opt = useMemo(() => ({ grid: { left: 92, right: 16, top: 16, bottom: 30 }, tooltip: { trigger: 'item', formatter: (p: any) => `${p.data[3]}<br/>${p.data[0]} · ${cats[p.data[1]]}<br/>${inr(p.data[2])} ${vol} lost` },
    xAxis: { type: 'time', axisLabel: { color: t['--fg-subtle'], fontSize: 11 }, splitLine: { show: false } }, yAxis: { type: 'category', data: cats, axisLabel: { color: t['--fg-subtle'], fontSize: 11 } },
    series: [{ type: 'scatter', data: ev.map(e => [e.d, cats.indexOf(e.category), e.volume, e.id]), symbolSize: (v: any) => 6 + Math.sqrt(v[2]) / 3, itemStyle: { color: (p: any) => entityColor(t, cats[p.data[1]]), opacity: 0.8, borderColor: t['--bg-base'] } }] }), [ev, t])
  const months = d.monthly.map((m: any) => m.k)
  return <>
    <KpiRow><KpiTile label="Loss events" value={ev.length} dataTo={dt} sub={d.period.label} /><KpiTile label="Volume lost" value={inr(d.volume)} unit={vol} formula={['F-16']} dataTo={dt} marks={{ estimates: true }} />
      <KpiTile label="Mean time to detect" value={d.mttd ?? '—'} unit="h" formula={['F-45']} dataTo={dt} /><KpiTile label="Mean time to repair" value={d.mttr ?? '—'} unit="h" formula={['F-45']} target={{ v: 24, label: 'P1 repair 24 h' }} cur={d.mttr} dataTo={dt} /></KpiRow>
    <ChartPanel id="an-timeline" full title="Loss events over time, by category" sub="Dot size = volume lost. Pick 'Last 13 months' to see the year." formula={['F-15', 'F-16']} dataTo={dt} empty={ev.length ? null : 'No loss events in this period.'} table={{ head: ['Event', 'Date', 'Category', 'DMA', `Volume ${vol}`], rows: ev.map(e => [e.id, dmy(e.d), e.category, e.dma, e.volume]) }}>
      <EChart height={240} label={`${ev.length} loss events by category`} option={opt} /></ChartPanel>
    <ChartPanel id="an-lossm" title="Volume lost by category per month" sub={vol} formula={['F-16']} dataTo={dt} empty={months.length ? null : 'No loss events in this period.'}>
      <EChart height={240} label="Stacked volume lost by category" option={stackOpt(t, { x: months, unit: vol, parts: cats.map(c => ({ name: c, data: d.monthly.map((m: any) => m[c] || 0), color: entityColor(t, c) })) })} /></ChartPanel>
    <ChartPanel id="an-lossmap" title="Where the events were" sub="Points placed in their DMA" dataTo={dt}>
      <MapPanel gisKey={gisOf(d.ulb_id)} label="Loss event locations" unit="" legend="Loss events" palette="none" values={{}} points={ev.map(e => ({ area: e.dma, fx: e.x, fy: e.y, v: e.volume, label: '', r: 4 + Math.sqrt(e.volume) / 6, status: e.category === 'Burst' ? 'critical' : e.category === 'Leak' ? 'warning' : 'good' }))} dataTo={dt} /></ChartPanel>
    <ChartPanel id="an-losstab" full title="Loss events" formula={['F-16', 'F-45']} dataTo={dt}>
      <AnalyticTable id="loss" exportName="loss-events" rows={ev} cols={[{ key: 'id', label: 'Event', get: (e: any) => e.id }, { key: 'd', label: 'Detected', get: (e: any) => dmy(e.d) }, { key: 'cat', label: 'Category', get: (e: any) => e.category }, { key: 'dma', label: 'DMA', get: (e: any) => e.dma },
        { key: 'vol', label: `Volume lost ${vol}`, num: true, bar: true, get: (e: any) => e.volume, total: 'sum' }, { key: 'det', label: 'Time to detect h', num: true, dec: 1, get: (e: any) => e.detect_h, total: 'avg' }, { key: 'rep', label: 'Time to repair h', num: true, dec: 1, get: (e: any) => Math.round((e.repair_h - e.detect_h) * 10) / 10, total: 'avg', status: (e: any) => e.repair_h - e.detect_h > 24 ? 'warning' : null },
        { key: 'wo', label: 'Work order', get: (e: any) => e.wo, render: (e: any) => e.wo ? <Link to="/work-orders">{e.wo}</Link> : '—' }]} /></ChartPanel>
  </>
}

// ── 6.7 Supply and service levels ────────────────────────────────────────────────────────────────────────────────────
export function AnSupply({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const r = useAn('supply', fl); const t = useTok(); const vol = useVolUnit()
  return <Shell screen={screen} title="Supply and service levels" r={r} fl={fl}>{d => { const dt = d.data_to
    const heatX = d.continuity[0]?.days.map((x: any) => DD(x.d)) || []; const cells: [number, number, number | null][] = d.continuity.flatMap((a: any, yi: number) => a.days.map((x: any, xi: number) => [xi, yi, x.v]))
    const pts = d.pressure.flatMap((a: any) => a.points.map((p: any) => ({ ...p, code: a.code })))
    return <>
      <KpiRow><KpiTile label="Supply hours (average)" value={inr(d.continuity.reduce((s: number, a: any) => s + (a.days.at(-1)?.v || 0), 0) / (d.continuity.length || 1), 1)} unit="h/day" better="up" formula={['F-48']} dataTo={dt} />
        <KpiTile label="Pressure compliance at CPP/AZP" value={pct(pts.reduce((s: number, p: any) => s + (p.pc || 0), 0) / (pts.length || 1))} better="up" target={{ v: 90, label: '≥ 21 m' }} cur={pts.reduce((s: number, p: any) => s + (p.pc || 0), 0) / (pts.length || 1)} formula={['F-49']} dataTo={dt} />
        <KpiTile label="LPCD supplied" value={inr(d.lpcd.find((x: any) => x.name === d.ulb_name)?.supply || 0, 1)} unit="L/person/day" better="up" formula={['F-07']} target={{ v: d.norm, label: `norm ${d.norm}` }} cur={d.lpcd.find((x: any) => x.name === d.ulb_name)?.supply} dataTo={dt} /></KpiRow>
      <ChartPanel id="an-sd" title={`Source supply and demand by hour, ${d.ulb_name}, ${d.day}`} sub="Demand = metered smart-meter use plus estimates for missing reads" formula={['F-02', 'F-03', 'F-05']} dataTo={dt} marks={{ estimates: true }}
        table={{ head: ['Hour', `Supply ${vol}`, 'Metered', 'Estimated'], rows: d.hours.map((h: string, i: number) => [h, d.supply[i], d.demand_metered[i], d.demand_est[i]]) }}>
        <EChart height={250} label="Supply and demand by hour" option={{ ...stackOpt(t, { x: d.hours, unit: `${vol}/h`, parts: [{ name: 'Demand: metered', data: d.demand_metered, color: series(t, 1) }, { name: 'Demand: estimated', data: d.demand_est, color: series(t, 2) }], line: { name: 'Source supply', data: d.supply } }) }} /></ChartPanel>
      <ChartPanel id="an-sdd" title="Supply and demand by DMA, last day" sub={`${vol}/day; not measurable DMAs show demand only`} formula={['F-02', 'F-03']} dataTo={dt}>
        <EChart height={250} label="Supply and demand per DMA" option={{ grid: { left: 64, right: 16, top: 34, bottom: 28 }, legend: { top: 0, right: 0, textStyle: { color: t['--fg-subtle'], fontSize: 11 } }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
          xAxis: { type: 'category', data: d.by_dma.map((x: any) => x.code), axisLabel: { color: t['--fg-subtle'] } }, yAxis: { type: 'value', name: vol, axisLabel: { color: t['--fg-subtle'] }, splitLine: { lineStyle: { color: t['--border-base'] } } },
          series: [{ type: 'bar', name: 'Supply', data: d.by_dma.map((x: any) => x.supply), itemStyle: { color: series(t, 0) }, barGap: '10%' }, { type: 'bar', name: 'Demand', data: d.by_dma.map((x: any) => x.demand), itemStyle: { color: series(t, 1) } }] }} /></ChartPanel>
      <ChartPanel id="an-cont" full title="Hours of supply per day by DMA, last 90 days" sub="Darker = more hours; blank = gap" formula={['F-48']} dataTo={dt} table={{ head: ['DMA', ...heatX], rows: d.continuity.map((a: any) => [a.code, ...a.days.map((x: any) => x.v)]) }}>
        <EChart height={60 + d.continuity.length * 26} label="Supply continuity heatmap" option={heatOpt(t, { x: heatX, y: d.continuity.map((a: any) => a.code), cells, unit: 'h/day', min: 2, max: 10 })} /></ChartPanel>
      <ChartPanel id="an-press" title="Pressure at CPP and AZP against 21 m" sub="Median pressure in supply time, last 30 days; the red tick is 21 m" formula={['F-49']} dataTo={dt}>
        <div className="an-side" data-testid="bullets">{pts.map((p: any) => <Bullet key={p.code + p.point} label={`${p.code} ${p.point}`} sub={`${pct(p.pc)} of time ≥ 21 m`} value={p.med} target={d.p_term} max={32} unit="m" />)}</div></ChartPanel>
      <ChartPanel id="an-box" title="Pressure spread per DMA (CPP)" sub="Box: middle half of supply-time readings; whiskers min–max" formula={['F-49']} dataTo={dt}>
        <EChart height={250} label="Box plot of pressure per DMA" option={boxOpt(t, { unit: 'm', rows: d.pressure.map((a: any) => ({ label: a.code, ...a.points[0] })), limit: { y: d.p_term, label: '21 m', tone: 'limit' } })} /></ChartPanel>
      <ChartPanel id="an-lpcd" full title="Litres per person per day by ULB" sub={`Supply and metered consumption against ${d.norm} lpcd (150 lpcd + 15 % UFW); ${d.ref} lpcd CPHEEO reference dotted`} formula={['F-07']} dataTo={dt} table={{ head: ['ULB', 'Supply lpcd', 'Consumption lpcd'], rows: d.lpcd.map((x: any) => [x.name, x.supply, x.consumption]) }}>
        <EChart height={60 + d.lpcd.length * 36} label="LPCD by ULB" option={{ grid: { left: 100, right: 40, top: 30, bottom: 26 }, legend: { top: 0, right: 0, textStyle: { color: t['--fg-subtle'], fontSize: 11 } }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
          yAxis: { type: 'category', data: d.lpcd.map((x: any) => x.name), axisLabel: { color: t['--fg-subtle'] } }, xAxis: { type: 'value', name: 'lpcd', axisLabel: { color: t['--fg-subtle'] }, splitLine: { lineStyle: { color: t['--border-base'] } } },
          series: [{ type: 'bar', name: 'Supply', data: d.lpcd.map((x: any) => x.supply), itemStyle: { color: series(t, 0) }, markLine: { symbol: 'none', data: [{ xAxis: d.norm, label: { formatter: `${d.norm}`, color: t['--fg-subtle'] }, lineStyle: { color: t['--fg-base'], type: 'dashed' } }, { xAxis: d.ref, label: { formatter: `${d.ref}`, color: t['--fg-subtle'] }, lineStyle: { color: t['--fg-muted'], type: 'dotted' } }] } }, { type: 'bar', name: 'Consumption', data: d.lpcd.map((x: any) => x.consumption), itemStyle: { color: series(t, 1) } }] }} /></ChartPanel>
      <div className="an-full"><Link to="/water-balance/web-m5-07">Supply-demand balance page ›</Link> · <Link to="/scada/web-m5-08">Tank days-to-empty ›</Link></div>
    </> }}</Shell>
}

// ── 6.8 Network maps (TP-37, TP-23, TP-19) ───────────────────────────────────────────────────────────────────────────
export function AnMaps({ screen }: { screen: Screen }) {
  const fl = useFilters('yesterday'); const r = useAn('maps', fl); const [layer, setLayer] = useState<'pressure' | 'consumption' | 'alarms'>('pressure'); const { perms } = useSession()
  return <Shell screen={screen} title="Network maps" r={r} fl={fl}>{d => { const dt = d.data_to
    const press = d.pressure.flatMap((a: any) => a.points.map((p: any, i: number) => ({ area: a.code, fx: 0.42, fy: 0.3 + i * 0.4, v: p.last, label: `${p.point} ${p.last ?? '—'} m`, dma: a.code, point: p.point, status: p.last == null ? 'nodata' : p.last >= 21 ? 'good' : p.last >= 17 ? 'warning' : 'critical' })))
    const heat = d.consumption.flatMap((a: any) => a.values.map((v: number, i: number) => ({ area: a.code, fx: a.xy[i][0], fy: a.xy[i][1], v })))
    const al = d.alarms.map((x: any, i: number) => ({ area: (d.pressure.find((p: any) => x.dma_id?.endsWith(p.code.slice(-2)))?.code) || d.pressure[0]?.code, fx: 0.35 + (i % 3) * 0.15, fy: 0.25 + (i % 4) * 0.17, v: 1, label: x.priority, site: x.site, prio: x.priority, title: x.title, status: x.priority === 'P1' ? 'critical' : 'warning' }))
    return <>
      <Tabs tabs={[['pressure', 'Pressure (CPP/AZP)'], ['consumption', 'Consumption heatmap'], ['alarms', 'Active P1/P2 alarms']]} cur={layer} set={k => setLayer(k as any)} />
      <ChartPanel id="an-netmap" className="an-s8" title={layer === 'pressure' ? 'Pressure at CPP and AZP against 21 m, latest reading' : layer === 'consumption' ? 'Consumption per connection, last complete day (kL)' : 'Active P1 and P2 alarms'} formula={layer === 'pressure' ? ['F-49'] : layer === 'consumption' ? ['F-03'] : undefined} dataTo={dt}
        sub={layer === 'consumption' ? `Each dot is one connection; no names or addresses are shown${perms?.personal_data ? '' : ' (personal data masked for your role)'}. Larger and warmer = more water.` : layer === 'pressure' ? '✓ at or above 21 m · ! 17–21 m · ▲ below 17 m' : 'Open the emergency view for the affected area, work orders and staff.'}>
        <MapPanel gisKey={d.gis_key} height={420} label={`${layer} map of ${d.ulb_name}`} unit="" legend={layer === 'pressure' ? 'Pressure points (status)' : layer === 'consumption' ? 'kL per connection' : 'Alarms'} palette="none" values={{}}
          points={layer === 'pressure' ? press : layer === 'alarms' ? al : undefined} heat={layer === 'consumption' ? heat : undefined} dataTo={dt} /></ChartPanel>
      <ChartPanel id="an-netlist" className="an-s4" title={layer === 'pressure' ? 'Pressure points' : layer === 'consumption' ? 'Consumption by DMA' : 'Alarms on the map'} dataTo={dt}>
        {layer === 'pressure' ? <AnalyticTable id="mp" exportName="pressure-points" rows={press} cols={[{ key: 'dma', label: 'DMA', get: (r: any) => r.dma }, { key: 'point', label: 'Point', get: (r: any) => r.point }, { key: 'v', label: 'Latest m', num: true, dec: 1, get: (r: any) => r.v, status: (r: any) => r.status === 'nodata' ? null : r.status }]} />
          : layer === 'alarms' ? (al.length ? <AnalyticTable id="ma" exportName="map-alarms" rows={al} cols={[{ key: 'prio', label: 'Priority', get: (r: any) => r.prio, status: (r: any) => r.status }, { key: 'site', label: 'Site', get: (r: any) => r.site }, { key: 'area', label: 'DMA', get: (r: any) => r.area }]} /> : <p className="an-empty">No active P1 or P2 alarms.</p>)
          : <AnalyticTable id="mc" exportName="consumption-dma" rows={d.consumption} cols={[{ key: 'code', label: 'DMA', get: (r: any) => r.code }, { key: 'n', label: 'Connections shown', num: true, get: (r: any) => r.values.length }, { key: 'avg', label: 'Avg kL', num: true, dec: 2, get: (r: any) => r.values.length ? r.values.reduce((s: number, v: number) => s + v, 0) / r.values.length : null }]} />}
      </ChartPanel>
      <ChartPanel id="an-playback" title="Time-slider playback" phase="EXP" sub="Replays tag values and alarms for a chosen range at 1×, 10× or 60× (TP-23)." empty={d.exp ? null : 'Phase 1 Expansion is off for this ULB.'}><Link to="/gis/web-m5-15">Open time-slider playback ›</Link></ChartPanel>
      <ChartPanel id="an-emerg" title="Emergency response view" sub="Active P0/P1 alarms, affected area, open work orders and staff on one map (TP-19)."><Link to="/alarms/web-m5-09">Open the emergency response view ›</Link></ChartPanel>
    </> }}</Shell>
}

// ── 6.9 Water quality (TP-34, TP-04, F-43) ───────────────────────────────────────────────────────────────────────────
export function AnQuality({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const r = useAn('quality', fl); const t = useTok()
  return <Shell screen={screen} title="Water quality" r={r} fl={fl}>{d => { const dt = d.data_to; const L = d.limits; const x = d.series[0]?.days.map((v: any) => DD(v.d)) || []
    const line = (k: 'cl' | 'ntu' | 'ph', unit: string, refs: any[], band?: any) => lineOpt(t, { x, unit, series: d.series.map((s: any, i: number) => ({ name: s.site, data: s.days.map((v: any) => v[k]), color: series(t, i) })), refs, band, dec: 2 })
    return <>
      <ChartPanel id="an-wqc" title="Readings within IS 10500 limits, by ULB" sub={`${d.period.label}; residual chlorine 0.2–1.0 mg/L, turbidity ≤ 1 NTU, pH 6.5–8.5`} formula={['F-43']} dataTo={dt} table={{ head: ['ULB', 'Overall %', 'Chlorine %', 'Turbidity %', 'pH %'], rows: d.compliance.map((c: any) => [c.name, c.overall, ...c.per]) }}>
        <EChart height={60 + d.compliance.length * 34} label="Compliance by ULB" option={barOpt(t, { unit: '%', target: 95, rows: d.compliance.map((c: any) => ({ label: c.name, value: c.overall, color: entityColor(t, c.name), flag: c.overall < 95 })) })} /></ChartPanel>
      <ChartPanel id="an-wqmap" title="Sampling points, last status" sub="✓ within limits · ! outside a limit · ▲ turbidity above 5 NTU (P1)" dataTo={dt}>
        <MapPanel gisKey={gisOf(d.ulb_id)} label="Sampling points map" unit="" legend="Sampling points" palette="none" values={{}} dataTo={dt} points={d.points.map((p: any, i: number) => ({ area: ['DMA-01', 'DMA-02', 'DMA-03'][i % 3], fx: p.x, fy: p.y, v: p.cl, label: p.site, status: p.status }))} /></ChartPanel>
      <ChartPanel id="an-cl" full title="Residual chlorine by site" sub="Shaded band: 0.2–1.0 mg/L" formula={['F-43']} dataTo={dt}><EChart height={240} label="Residual chlorine lines" option={line('cl', 'mg/L', [], { lo: L.cl[0], hi: L.cl[1], label: 'IS 10500 band' })} /></ChartPanel>
      <ChartPanel id="an-ntu" title="Turbidity by site" sub="P2 above 1 NTU, P1 above 5 NTU" formula={['F-43']} dataTo={dt}><EChart height={240} label="Turbidity lines" option={line('ntu', 'NTU', [{ y: L.ntu, label: '1 NTU (P2)', tone: 'limit' }, { y: L.ntu_p1, label: '5 NTU (P1)', tone: 'limit' }])} /></ChartPanel>
      <ChartPanel id="an-ph" title="pH by site" sub="Band 6.5–8.5" formula={['F-43']} dataTo={dt}><EChart height={240} label="pH lines" option={line('ph', 'pH', [], { lo: L.ph[0], hi: L.ph[1], label: '6.5–8.5' })} /></ChartPanel>
      <ChartPanel id="an-exc" full title="Exceedances and how long they lasted" formula={['F-43']} dataTo={dt}>
        <AnalyticTable id="exc" exportName="wq-exceedances" rows={d.exceed} cols={[{ key: 'site', label: 'Site', get: (e: any) => e.site }, { key: 'what', label: 'Exceedance', get: (e: any) => e.what, status: (e: any) => /P1/.test(e.what) ? 'critical' : 'warning' }, { key: 'from', label: 'From', get: (e: any) => dmy(e.from) }, { key: 'to', label: 'To', get: (e: any) => dmy(e.to) }, { key: 'days', label: 'Days', num: true, get: (e: any) => e.days, total: 'sum' }]} /></ChartPanel>
      <div className="an-full"><Link to="/dashboard/web-m8-06">Water-quality compliance dashboard ›</Link> · <Link to="/scada/water-quality">Live analysers ›</Link></div>
    </> }}</Shell>
}

// ── 6.10 Energy (W-35, EN-01…EN-07) ──────────────────────────────────────────────────────────────────────────────────
export function AnEnergy({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const r = useAn('energy', fl); const t = useTok()
  return <Shell screen={screen} title="Energy" r={r} fl={fl}>{d => { const dt = d.data_to; const T = d.tiles; const ps: any[] = d.pumps
    return <>
      <KpiRow><KpiTile label="Energy" value={inr(T.kwh)} unit="kWh" formula={['F-39']} dataTo={dt} sub={d.period.label} marks={{ estimates: true }} />
        <KpiTile label="Specific energy" value={T.sec ?? '—'} unit="kWh/m³" cur={T.sec} prev={T.sec30} formula={['F-39']} dataTo={dt} sub={`30-day baseline ${T.sec30}; Etawah reference ${T.etawah.join('–')}`} />
        <KpiTile label="Energy cost per kL" value={T.cost_kl != null ? `₹ ${T.cost_kl.toFixed(2)}` : 'Tariff not set'} formula={['F-40']} dataTo={dt} sub={`Tariff ₹ ${d.tariff}/kWh (CA-14)`} />
        <KpiTile label="Loss against design" value={inr(T.loss_kwh)} unit="kWh" formula={['F-42']} dataTo={dt} /></KpiRow>
      <ChartPanel id="an-kwh" title="Energy per day" sub="kWh, all pumps in view" formula={['F-39']} dataTo={dt} table={{ head: ['Day', 'kWh', 'kWh/m³'], rows: d.daily.map((x: any) => [dmy(x.d), x.kwh, x.sec]) }}>
        <EChart height={230} label="Daily kWh" option={lineOpt(t, { x: d.daily.map((x: any) => DD(x.d)), unit: 'kWh', series: [{ name: 'kWh', data: d.daily.map((x: any) => x.kwh), area: true }], dec: 0 })} /></ChartPanel>
      <ChartPanel id="an-kwhm" title="Energy per month, last 13 months" sub="kWh" formula={['F-39']} dataTo={dt}>
        <EChart height={230} label="Monthly kWh" option={stackOpt(t, { x: d.monthly.map((m: any) => m.k.slice(5) + '-' + m.k.slice(2, 4)), unit: 'kWh', parts: [{ name: 'kWh', data: d.monthly.map((m: any) => m.kwh) }] })} /></ChartPanel>
      <ChartPanel id="an-sec" full title="Specific energy per day against the 30-day baseline" sub="Grey band: baseline ± 20 % rule margin (R4). Etawah reference 0.16–0.17 kWh/m³ dotted." formula={['F-39']} dataTo={dt}>
        <EChart height={240} label="Specific energy line" option={lineOpt(t, { x: d.daily.map((x: any) => DD(x.d)), unit: 'kWh/m³', dec: 3, series: [{ name: 'Specific energy', data: d.daily.map((x: any) => x.sec) }], band: { lo: +(T.sec30 * 0.8).toFixed(3), hi: +(T.sec30 * 1.2).toFixed(3), label: 'baseline ± 20 %' }, refs: [{ y: 0.165, label: 'Etawah 0.16–0.17', tone: 'ref' }] })} /></ChartPanel>
      <ChartPanel id="an-scat" title="Flow against specific energy, per pump" sub="Crimson: above its baseline by more than 20 % (R4). Trend line dashed; a relation, not a cause." formula={['F-39']} dataTo={dt}>
        <EChart height={260} label="Scatter of pump flow against specific energy" option={scatterOpt(t, { xName: 'Flow', yName: 'Specific energy', xUnit: 'm³/h', yUnit: 'kWh/m³', points: ps.filter(p => p.flow && p.sec).map(p => ({ x: p.flow, y: p.sec, label: p.id, flag: p.rule })) })} /></ChartPanel>
      <ChartPanel id="an-costkl" title="Stations ranked by energy cost per kL" sub="₹/kL" formula={['F-40']} dataTo={dt}>
        <EChart height={60 + ps.length * 22} label="Cost per kL by pump" option={barOpt(t, { unit: '₹/kL', dec: 2, rows: ps.map(p => ({ label: p.id, value: p.cost_kl, flag: p.rule })) })} /></ChartPanel>
      <ChartPanel id="an-pumps" full title="Pumps" sub="Efficiency only where a pump curve is saved (M5-10). Pumps older than 15 years are flagged for a field test (IS 17482, EN-08)." formula={['F-39', 'F-40', 'F-42']} dataTo={dt}>
        <AnalyticTable id="pumps" exportName="pump-energy" rows={ps} onRow={undefined} cols={[{ key: 'id', label: 'Pump', get: (p: any) => p.id, render: (p: any) => <Link to={`/energy/web-en-03?pump=${p.id}`}>{p.label}</Link> }, { key: 'ulb', label: 'ULB', get: (p: any) => p.ulb },
          { key: 'hours', label: 'Run h', num: true, dec: 1, get: (p: any) => p.hours, total: 'sum' }, { key: 'kwh', label: 'kWh', num: true, bar: true, get: (p: any) => p.kwh, total: 'sum' }, { key: 'sec', label: 'kWh/m³', num: true, dec: 3, get: (p: any) => p.sec, status: (p: any) => p.rule ? 'critical' : null }, { key: 'pf', label: 'PF', num: true, dec: 2, get: (p: any) => p.pf },
          { key: 'eff', label: 'Efficiency %', num: true, get: (p: any) => p.eff }, { key: 'flags', label: 'Flags', get: (p: any) => [p.rule ? 'EN-04 above baseline' : '', p.field_test ? 'EN-05 field test (> 15 y)' : ''].filter(Boolean).join(' · ') }]} /></ChartPanel>
      <ChartPanel id="an-recs" full title="Recommendations (W-36)" sub="Advice only: the WMS never starts, stops or sets a pump (SEC-01). Each item shows the data behind it (M4-27)." formula={['F-39']} dataTo={dt} empty={d.recs.length ? null : 'No energy recommendation for this period.'}>
        <div className="an-tl" data-testid="recs">{d.recs.map((x: any) => <div key={x.id} className="card" style={{ padding: 10 }}><b>{x.rule}</b> {x.text}<br /><small>Data behind it: SEC {x.data.sec} kWh/m³ · baseline {x.data.sec30 ?? '—'} · design {x.data.design} · run {x.data.hours} h</small></div>)}</div></ChartPanel>
    </> }}</Shell>
}

// ── 6.11 Billing (W-41, M8-13, EXP) ──────────────────────────────────────────────────────────────────────────────────
export function AnBilling({ screen }: { screen: Screen }) {
  const fl = useFilters('month'); const r = useAn('billing', fl); const t = useTok()
  return <Shell screen={screen} title="Billing" r={r} fl={fl}>{d => { const dt = d.data_to; const last = d.months.at(-1); const z: any[] = d.zones; const out = z.reduce((s, x) => s + x.outstanding, 0)
    return <>
      <KpiRow><KpiTile label="Current cycle" value={last.cycle} sub={d.status} /><KpiTile label="Billed" value={rupee(last.billed)} dataTo={dt} /><KpiTile label="Collected (manual payments)" value={rupee(last.collected)} dataTo={dt} />
        <KpiTile label="Collection" value={pct(last.pct)} better="up" cur={last.pct} prev={d.months.at(-2)?.pct} dataTo={dt} /><KpiTile label="Outstanding" value={rupee(out)} dataTo={dt} /></KpiRow>
      <ChartPanel id="an-bills" title="Billed and collected by cycle" sub="₹ lakh; the label on each collected bar is the collection efficiency (F-43)" formula={['F-43']} dataTo={dt} table={{ head: ['Cycle', 'Billed ₹', 'Collected ₹', 'Collection %'], rows: d.months.map((m: any) => [m.cycle, m.billed, m.collected, m.pct]) }}>
        <EChart height={240} label="Billed and collected by cycle" option={{ grid: { left: 72, right: 16, top: 34, bottom: 28 }, legend: { top: 0, right: 0, textStyle: { color: t['--fg-subtle'], fontSize: 11 } }, tooltip: { trigger: 'axis', valueFormatter: (v: any) => rupee(+v) },
          xAxis: { type: 'category', data: d.months.map((m: any) => m.cycle), axisLabel: { color: t['--fg-subtle'] } }, yAxis: { type: 'value', name: '₹', axisLabel: { color: t['--fg-subtle'], formatter: (v: number) => (v / 1e5).toFixed(1) + ' L' }, splitLine: { lineStyle: { color: t['--border-base'] } } },
          series: [{ type: 'bar', name: 'Billed', barGap: '10%', data: d.months.map((m: any) => m.billed), itemStyle: { color: series(t, 0), borderRadius: [4, 4, 0, 0] } }, { type: 'bar', name: 'Collected', data: d.months.map((m: any) => m.collected), itemStyle: { color: series(t, 1), borderRadius: [4, 4, 0, 0] }, label: { show: true, formatter: (p: any) => `${d.months[p.dataIndex].pct} %`, color: t['--fg-base'], position: 'top', fontSize: 11 } }] }} /></ChartPanel>
      <ChartPanel id="an-aging" title="Outstanding by zone and age" sub="₹, stacked by age band" dataTo={dt}>
        <EChart height={60 + z.length * 34} label="Outstanding by zone and age band" option={stackOpt(t, { horizontal: true, x: z.map(x => x.zone), unit: '₹', parts: ['0–30 days', '31–60 days', '61–90 days', '> 90 days'].map((b, i) => ({ name: b, data: z.map(x => x.bands[i]), color: series(t, [0, 1, 2, 4][i]) })) })} /></ChartPanel>
      <ChartPanel id="an-zones" full title="Zones" dataTo={dt}><AnalyticTable id="zones" exportName="billing-zones" rows={z} cols={[{ key: 'zone', label: 'Zone', get: (x: any) => x.zone }, { key: 'c', label: 'Connections', num: true, get: (x: any) => x.connections, total: 'sum' }, { key: 'b', label: 'Billed ₹', num: true, get: (x: any) => x.billed, total: 'sum' },
        { key: 'col', label: 'Collected ₹', num: true, get: (x: any) => x.collected, total: 'sum' }, { key: 'o', label: 'Outstanding ₹', num: true, bar: true, get: (x: any) => x.outstanding, total: 'sum' }, { key: 'od', label: 'Oldest dues (days)', num: true, get: (x: any) => x.oldest_days, status: (x: any) => x.oldest_days > 180 ? 'warning' : null }]} /></ChartPanel>
      <ChartPanel id="an-recon" full title="Revenue reconciliation" phase="Phase 2" className="an-ph2" empty="Phase 2 placeholder: reconciliation with the ULB revenue system is not in Phase 1 (M8-13)."><span /></ChartPanel>
    </> }}</Shell>
}

// ── 6.12 Service operations (M7-08, F-44, F-45) ──────────────────────────────────────────────────────────────────────
export function AnService({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const r = useAn('service', fl); const t = useTok()
  return <Shell screen={screen} title="Service operations" r={r} fl={fl}>{d => { const dt = d.data_to
    return <>
      <KpiRow><KpiTile label="Complaints within SLA" value={pct(d.sla?.sla)} better="up" cur={d.sla?.sla} target={{ v: d.benchmark, label: '80 % benchmark' }} formula={['F-44']} dataTo={dt} />
        <KpiTile label="Mean time to resolve" value={d.sla?.mttr ?? '—'} unit="h" formula={['F-44']} spark={d.mttr.map((x: any) => x.v)} dataTo={dt} cur={d.mttr.at(-1)?.v} prev={d.mttr.at(-2)?.v} />
        <KpiTile label="Loss events: time to detect" value={d.loss.mttd ?? '—'} unit="h" formula={['F-45']} dataTo={dt} sub={`${d.loss.n} events, 6 months`} />
        <KpiTile label="Loss events: time to repair" value={d.loss.mttr ?? '—'} unit="h" formula={['F-45']} cur={d.loss.mttr} target={{ v: d.loss.target_repair_h, label: 'P1 24 h' }} dataTo={dt} /></KpiRow>
      <ChartPanel id="an-slat" title="Complaints within SLA, by type" sub="% of closed complaints; dashed line 80 % benchmark" formula={['F-44']} dataTo={dt} table={{ head: ['Type', 'Closed', 'Within SLA', 'SLA %'], rows: d.byType.map((x: any) => [x.type, x.closed, x.in_sla, Math.round(x.in_sla / x.closed * 1000) / 10]) }}>
        <EChart height={220} label="SLA % by complaint type" option={barOpt(t, { unit: '%', target: d.benchmark, rows: d.byType.map((x: any) => ({ label: x.type, value: Math.round(x.in_sla / x.closed * 1000) / 10, flag: x.in_sla / x.closed < 0.8 })) })} /></ChartPanel>
      <ChartPanel id="an-slau" title="Complaints within SLA, by ULB" formula={['F-44']} dataTo={dt}>
        <EChart height={60 + d.by_ulb.length * 32} label="SLA % by ULB" option={barOpt(t, { unit: '%', target: d.benchmark, rows: d.by_ulb.map((x: any) => ({ label: x.name, value: x.sla, color: entityColor(t, x.name), flag: (x.sla ?? 100) < 80 })) })} /></ChartPanel>
      <ChartPanel id="an-mttr" title="Mean time to resolve, last 13 months" sub="hours" formula={['F-44']} dataTo={dt}><EChart height={220} label="MTTR trend" option={lineOpt(t, { x: d.mttr.map((x: any) => x.m), unit: 'h', series: [{ name: 'MTTR', data: d.mttr.map((x: any) => x.v) }] })} /></ChartPanel>
      <ChartPanel id="an-backlog" title="Open complaints by age" sub="stacked by type" dataTo={dt}><EChart height={220} label="Backlog by age" option={stackOpt(t, { x: d.backlog.map((b: any) => b.band), unit: 'complaints', parts: d.types.map((k: string, i: number) => ({ name: k, data: d.backlog.map((b: any) => b[k]), color: series(t, i) })) })} /></ChartPanel>
      <ChartPanel id="an-wo" full title="Work orders opened and closed per week" sub="last 13 weeks" dataTo={dt}><EChart height={220} label="Work orders opened and closed" option={lineOpt(t, { x: d.weeks.map((w: any) => w.w), unit: 'work orders', dec: 0, series: [{ name: 'Opened', data: d.weeks.map((w: any) => w.opened) }, { name: 'Closed', data: d.weeks.map((w: any) => w.closed), dashed: true }] })} /></ChartPanel>
      <div className="an-full"><Link to="/complaints">Complaints ›</Link> · <Link to="/settings/complaint-slas">SLA per type ›</Link> · <Link to="/work-orders">Work orders ›</Link></div>
    </> }}</Shell>
}

// ── 6.13 Data quality (M8-04, F-04, F-48) ────────────────────────────────────────────────────────────────────────────
export function AnDataQuality({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const r = useAn('dq', fl); const t = useTok()
  return <Shell screen={screen} title="Data quality" r={r} fl={fl} sub={d => `${d.ulb_name} · refreshed every ${d.refresh_h} h (P-34, proposed) · data to ${d.data_to}`}>{d => { const dt = d.data_to
    const x = d.calendar[0]?.days.map((v: any) => DD(v.d)) || []; const cells: [number, number, number | null][] = d.calendar.flatMap((a: any, yi: number) => a.days.map((v: any, xi: number) => [xi, yi, v.v]))
    return <>
      <ChartPanel id="an-src" full title="Source health" sub="Uptime = share of expected values received (F-48); late and flagged shares in the period" formula={['F-48']} dataTo={dt}>
        <AnalyticTable id="src" exportName="source-health" rows={d.sources} cols={[{ key: 's', label: 'Source', get: (s: any) => s.source }, { key: 'k', label: 'Kind', get: (s: any) => s.kind }, { key: 'e', label: 'Expected every', get: (s: any) => s.expected }, { key: 'last', label: 'Last received (IST)', get: (s: any) => s.last },
          { key: 'u', label: 'Uptime %', num: true, dec: 1, bar: true, get: (s: any) => s.uptime, status: (s: any) => s.status === 'good' ? 'good' : s.status }, { key: 'l', label: 'Late %', num: true, dec: 1, get: (s: any) => s.late }, { key: 'f', label: 'Flagged %', num: true, dec: 1, get: (s: any) => s.flagged },
          { key: 'st', label: 'Status', get: (s: any) => s.status, render: (s: any) => s.status === 'good' ? '✓ Good' : s.status === 'warning' ? '! Watch' : '▲ Poor' }]} /></ChartPanel>
      <ChartPanel id="an-compcal" full title="Meter completeness per DMA per day, last 90 days" sub={`Crimson below the ${d.c_min} % rule (indicative), blue above`} formula={['F-04']} dataTo={dt}>
        <EChart height={60 + d.calendar.length * 26} label="Completeness heatmap" option={heatOpt(t, { x, y: d.calendar.map((a: any) => a.code), cells, unit: '%', min: 80, max: 100, lowBad: true, diverge: d.c_min })} /></ChartPanel>
      <ChartPanel id="an-down" title="Meters down for more than 24 hours" dataTo={dt}><AnalyticTable id="down" exportName="meters-down" rows={d.meters_down} cols={[{ key: 'm', label: 'Meter', get: (x: any) => x.meter }, { key: 'd', label: 'DMA', get: (x: any) => x.dma }, { key: 'v', label: 'Vendor', get: (x: any) => x.vendor }, { key: 'h', label: 'Down h', num: true, get: (x: any) => x.down_h, status: (x: any) => x.down_h > 72 ? 'critical' : 'warning' }]} /></ChartPanel>
      <ChartPanel id="an-nodata" title="Configured instruments with no data" dataTo={dt} empty={d.no_data.length ? null : 'Every configured instrument has sent data.'}><AnalyticTable id="nodata" exportName="no-data" rows={d.no_data} cols={[{ key: 't', label: 'Tag', get: (x: any) => x.tag }, { key: 's', label: 'Site', get: (x: any) => x.site }, { key: 'c', label: 'Configured', get: (x: any) => x.configured }]} /></ChartPanel>
      <div className="an-full"><Link to="/scada/data-quality">SCADA data quality ›</Link> · <Link to="/meters/web-m3-07">Meter health ›</Link></div>
    </> }}</Shell>
}

// ── 6.14 Forecast and anomalies (TP-12, TP-15, M6-11, F-21, F-50) ────────────────────────────────────────────────────
export function AnForecast({ screen }: { screen: Screen }) {
  const fl = useFilters('30d'); const [h, setH] = useState<'7' | '30'>('7'); const r = useAn('forecast', fl, `h=${h}`); const t = useTok(); const vol = useVolUnit()
  return <Shell screen={screen} title="Forecast and anomalies" r={r} fl={fl} showDma dmas={d => d.anomaly.areas}>{d => { const dt = d.data_to; const fc = d.forecast; const an = d.anomaly
    const fx = fc.on ? [...fc.history.map((x: any) => DD(x.d)), ...fc.forecast.map((x: any) => DD(x.d))] : []
    const fOpt = fc.on ? { ...lineOpt(t, { x: fx, unit: `${vol}/day`, dec: 0, series: [{ name: 'Actual', data: [...fc.history.map((x: any) => x.v), ...fc.forecast.map(() => null)] }, { name: 'Forecast', dashed: true, data: [...fc.history.map(() => null), ...fc.forecast.map((x: any) => x.v)] }] }) } : null
    if (fOpt) { (fOpt as any).series.push({ type: 'line', name: 'lower', data: [...fc.history.map(() => null), ...fc.forecast.map((x: any) => x.lo)], stack: 'band', lineStyle: { opacity: 0 }, symbol: 'none', tooltip: { show: false } }, { type: 'line', name: 'Error band', data: [...fc.history.map(() => null), ...fc.forecast.map((x: any) => x.hi - x.lo)], stack: 'band', lineStyle: { opacity: 0 }, symbol: 'none', itemStyle: { color: t['--seq-1'] }, areaStyle: { color: t['--seq-1'], opacity: 0.6 } }); (fOpt as any).legend = { top: 0, right: 0, data: ['Actual', 'Forecast', 'Error band'], textStyle: { color: t['--fg-subtle'], fontSize: 11 } } }
    const ax = an.series.map((p: any) => { const d0 = new Date(p.t + 19800e3); return `${String(d0.getUTCDate()).padStart(2, '0')}-${String(d0.getUTCMonth() + 1).padStart(2, '0')} ${String(d0.getUTCHours()).padStart(2, '0')}h` })
    const aOpt = lineOpt(t, { x: ax, unit: 'm³/h', zoom: true, series: [{ name: `${an.area} inlet flow`, data: an.series.map((p: any) => p.v) }] })
    ;(aOpt as any).series.push({ type: 'line', name: 'band low', data: an.series.map((p: any) => p.lo), stack: 'b', lineStyle: { opacity: 0 }, symbol: 'none', tooltip: { show: false } }, { type: 'line', name: 'Rolling band (median ± 3 MAD)', data: an.series.map((p: any) => p.hi - p.lo), stack: 'b', lineStyle: { opacity: 0 }, symbol: 'none', areaStyle: { color: t['--bg-subtle'], opacity: 0.9 } },
      { type: 'scatter', name: 'Flagged', data: an.series.map((p: any) => p.flag ? p.v : null), symbolSize: 9, itemStyle: { color: series(t, 4) } })
    return <>
      <div className="an-tabs subnav"><button className={'fpill' + (h === '7' ? ' on' : '')} onClick={() => setH('7')}>7-day forecast</button><button className={'fpill' + (h === '30' ? ' on' : '')} onClick={() => setH('30')}>30-day forecast</button></div>
      {fc.on ? <><KpiRow><KpiTile label="Forecast accuracy (MAPE)" value={`${fc.mape} %`} formula={['F-50']} target={{ v: 15, label: 'target < 15 %' }} cur={fc.mape} marks={{ forecast: true }} dataTo={dt} />
        <KpiTile label={`Forecast demand, next ${h} days`} value={inr(fc.forecast.reduce((s: number, x: any) => s + x.v, 0))} unit={vol} formula={['F-50']} marks={{ forecast: true }} sub={`${fc.clean_days} clean days of history`} /></KpiRow>
        <ChartPanel id="an-fc" full title={`Demand forecast, ${d.ulb_name}, next ${h} days`} sub="Forecast dashed with its error band; actual solid" formula={['F-50']} phase="EXP" marks={{ forecast: true }} dataTo={dt} table={{ head: ['Day', 'Forecast', 'Low', 'High'], rows: fc.forecast.map((x: any) => [dmy(x.d), x.v, x.lo, x.hi]) }}>
          <EChart height={260} label={`Demand forecast with MAPE ${fc.mape} %`} option={fOpt} /></ChartPanel></>
        : <div className="ban info an-full" data-testid="fc-gated">{fc.gated} No forecast figure is shown (TP-12, CA-07). <Link to="/settings/feature-toggles">Feature toggles ›</Link></div>}
      <ChartPanel id="an-anom" full title={`Statistical anomalies, ${an.area} inlet flow, last 14 days`} sub="Grey band: median ± 3 MAD of the same hour over the previous 7 days (F-21), so normal peaks stay inside. Crimson points are flagged for review; flags are not alarms." formula={['F-21']} dataTo={dt}>
        <EChart height={260} label={`${an.flags.length} flagged points`} option={aOpt} /></ChartPanel>
      <ChartPanel id="an-review" title="Review list (statistical)" formula={['F-21']} dataTo={dt} empty={an.flags.length ? null : 'No flagged points in the last 14 days.'}>
        <AnalyticTable id="review" exportName="anomaly-review" rows={an.flags} cols={[{ key: 't', label: 'Time (IST)', get: (x: any) => new Date(x.t + 19800e3).toISOString().slice(0, 16).replace('T', ' ').split(' ').map((s: string, i: number) => i ? s : dmy(s)).join(' ') }, { key: 'v', label: 'Flow m³/h', num: true, dec: 1, get: (x: any) => x.v }]} /></ChartPanel>
      <ChartPanel id="an-ml" title="ML anomalies" phase="EXP" sub="Model score beside the statistical band" empty={d.ml ? (d.ml.length ? null : 'No ML anomaly.') : 'Phase 1 Expansion is off for this ULB: no ML figure (M6-11).'}>
        {d.ml && <AnalyticTable id="ml" exportName="ml-anomalies" rows={d.ml} cols={[{ key: 't', label: 'Time', get: (x: any) => new Date(x.t + 19800e3).toISOString().slice(5, 16).replace('T', ' ') }, { key: 'v', label: 'Flow m³/h', num: true, dec: 1, get: (x: any) => x.v }, { key: 's', label: 'Model score', num: true, bar: true, get: (x: any) => x.score }, { key: 'm', label: 'Model', get: (x: any) => x.model }]} />}</ChartPanel>
      <div className="an-full"><Link to="/alarms/web-m5-10">Anomaly review page ›</Link> · <Link to="/water-balance/web-m5-14">Demand forecast page ›</Link></div>
    </> }}</Shell>
}
