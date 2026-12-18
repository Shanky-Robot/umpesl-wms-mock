// ADD-13 top block (BA prompt "Reports and Analytics v1.7" §6.1, D-163): filter bar, rule-based insight strip, project
// KPI tiles with sparklines, ULB ranking, DMA map, 13-month NRW trend with last year and 15/10 % reference lines,
// supply against billed, and the ULB scorecard. The module sections of D-158 stay below it. NRW stays hidden for the
// Viewer (AR-05): the API strips every NRW field, and the tiles say "Not available for your role".
import { useState } from 'react'
import { ChartPanel, EChart, KpiTile, KpiRow, InsightStrip, AnalyticTable, FilterBar, useFilters, useTok, lineOpt, barOpt, stackOpt, entityColor, inr, pct, useVolUnit } from './viz'
import { MapPanel } from './MapPanel'
import { useAn, areaMap, gisOf } from './Pages'

const METRICS: [string, string, string][] = [['pct', 'NRW %', '%'], ['comp', 'Meter completeness', '%'], ['hours', 'Supply hours', 'h/day']]

export function OverviewTop() {
  const fl = useFilters('30d'); const r = useAn('overview', fl); const t = useTok(); const vol = useVolUnit(); const [metric, setMetric] = useState('pct')
  const d = r.data; if (!d) return null
  const T = d.tiles; const dt = d.data_to; const hid = d.nrw_hidden ? 'NRW and loss figures are hidden for the Viewer (AR-05).' : undefined
  const ms = METRICS.filter(m => !(d.nrw_hidden && m[0] === 'pct')); const m = ms.find(x => x[0] === metric) || ms[0]
  const rows: any[] = d.rows || []; const areas: any[] = d.areas || []
  return <div className="an-wrap" data-testid="an-overview-top" style={{ marginBottom: 16 }}>
    <FilterBar fl={fl} ulbs={d.ulbs} note={`Project figures for ${d.period.label}; the sections below show the ULB in the scope bar.`} />
    {d.insights?.length > 0 && <InsightStrip items={d.insights} />}
    <KpiRow>
      <KpiTile label="System input volume" value={inr(T.siv)} unit={`${vol}/day`} cur={T.siv} prev={T.siv_prev} better="up" spark={T.spark_siv} formula={['F-02']} dataTo={dt} />
      <KpiTile label="Billed metered consumption" value={inr(T.bac)} unit={`${vol}/day`} cur={T.bac} prev={T.bac_prev} better="up" spark={T.spark_bac} formula={['F-03']} dataTo={dt} marks={{ estimates: T.estimates }} />
      <KpiTile label="NRW" value={T.pct != null ? pct(T.pct) : '—'} cur={T.pct} prev={T.pct_prev} target={{ v: 20, label: 'target 20 %' }} spark={T.spark_pct} formula={['F-01']} dataTo={dt} hidden={hid} to="/analytics/water-balance" marks={{ indicative: T.indicative }} testid="ov-nrw" />
      <KpiTile label="Meter completeness" value={pct(T.comp)} cur={T.comp} prev={T.comp_prev} better="up" target={{ v: 90, label: '≥ 90 %' }} spark={T.spark_comp} formula={['F-04']} dataTo={dt} to="/analytics/data-quality" />
      <KpiTile label="Supply hours" value={inr(T.hours, 1)} unit="h/day" cur={T.hours} prev={T.hours_prev} better="up" formula={['F-48']} dataTo={dt} to="/analytics/supply" />
      <KpiTile label="Open P1 / P2 alarms" value={`${T.p1} / ${T.p2}`} sub="now" to="/alarms" />
      <KpiTile label="Complaints within SLA" value={pct(T.sla)} cur={T.sla} better="up" target={{ v: 80, label: '≥ 80 %' }} formula={['F-44']} dataTo={dt} to="/analytics/service" />
      {d.any_exp && <KpiTile label="Specific energy" value={inr(T.sec, 3)} unit="kWh/m³" cur={T.sec} prev={T.sec30} formula={['F-39']} dataTo={dt} sub="EXP · against the 30-day baseline" to="/analytics/energy" />}
    </KpiRow>
    <ChartPanel id="an-rank" title={hid ? 'Supply hours by ULB' : 'NRW % by ULB'} sub={hid ? 'Hours per day, period average' : 'Sorted; dashed line is the 20 % target; ▲ above target'} formula={hid ? ['F-48'] : ['F-01']} dataTo={dt}
      table={{ head: ['ULB', hid ? 'Supply h/day' : 'NRW %'], rows: rows.map(x => [x.name, hid ? x.hours : x.pct]) }}>
      <EChart height={50 + rows.length * 34} label={hid ? 'Supply hours by ULB' : 'NRW by ULB, sorted'} option={barOpt(t, { unit: hid ? 'h' : '%', dec: 1, target: hid ? undefined : 20,
        rows: rows.map(x => ({ label: x.name, value: hid ? x.hours : x.pct, color: entityColor(t, x.name), flag: !hid && x.pct > 20 })) })} />
    </ChartPanel>
    <ChartPanel id="an-ovmap" title={`${m[1]} by DMA, ${d.ulb_name}`} sub="Dashed outline: indicative or not measurable" dataTo={dt}
      actions={<select className="inp" aria-label="Map metric" value={m[0]} onChange={e => setMetric(e.target.value)} data-testid="ov-metric">{ms.map(x => <option key={x[0]} value={x[0]}>{x[1]}</option>)}</select>}>
      <MapPanel gisKey={gisOf(d.ulb_id)} label={`${m[1]} by DMA map`} unit={m[2]} legend={m[1]} palette={m[0] === 'pct' ? 'div' : 'seq'} center={m[0] === 'pct' ? 20 : undefined} height={300} dataTo={dt}
        values={areaMap(areas, (x: any) => x[m[0]] ?? null)} />
    </ChartPanel>
    {d.nrw_trend && <ChartPanel id="an-nrwtrend" title="NRW %, last 13 months" sub="Project; same months last year dashed; 20 % target, 15 % and 10 % reference lines" formula={['F-01']} dataTo={dt}
      table={{ head: ['Month', 'NRW %', 'Last year %'], rows: d.nrw_trend.labels.map((l: string, i: number) => [l, d.nrw_trend.values[i], d.nrw_trend.ly[i]]) }}>
      <EChart height={240} label="NRW over 13 months with last year" option={lineOpt(t, { x: d.nrw_trend.labels, unit: '%', dec: 1, series: [{ name: 'NRW %', data: d.nrw_trend.values }, { name: 'Last year', dashed: true, data: d.nrw_trend.ly }],
        refs: [{ y: d.nrw_trend.target, label: `Target ${d.nrw_trend.target} %`, tone: 'target' }, ...d.nrw_trend.refs.map((y: number) => ({ y, label: `${y} %`, tone: 'ref' as const }))] })} />
    </ChartPanel>}
    {d.siv_bac && <ChartPanel id="an-sivbac" title="Water supplied against water billed" sub={`Project, ${vol} per month; the gap is non-revenue water${hid ? ' (not shown for your role)' : ''}`} formula={['F-02', 'F-03']} dataTo={dt}
      table={{ head: ['Month', 'Supplied', 'Billed'], rows: d.siv_bac.labels.map((l: string, i: number) => [l, d.siv_bac.siv[i], d.siv_bac.bac[i]]) }}>
      <EChart height={240} label="Supplied and billed per month" option={stackOpt(t, { x: d.siv_bac.labels, unit: vol, parts: [{ name: 'Billed', data: d.siv_bac.bac }, ...(hid ? [] : [{ name: 'Gap (NRW)', data: d.siv_bac.siv.map((v: number, i: number) => v == null || d.siv_bac.bac[i] == null ? null : v - d.siv_bac.bac[i]) }])] })} />
    </ChartPanel>}
    <ChartPanel id="an-score" full title="ULB scorecard" sub="One row per ULB for the period; status by the PRD targets; click a column to sort" dataTo={dt}>
      <AnalyticTable id="score" exportName="ulb-scorecard" rows={rows} rank spark={hid ? { label: 'Supply h, 13 months', get: (x: any) => x.hours_m } : { label: 'NRW %, 13 months', get: (x: any) => x.nrw_m }}
        cols={[{ key: 'name', label: 'ULB', get: (x: any) => x.name },
          ...(hid ? [] : [{ key: 'pct', label: 'NRW %', num: true, dec: 1, get: (x: any) => x.pct, status: (x: any) => x.pct == null ? null : x.pct > 30 ? 'critical' as const : x.pct > 20 ? 'warning' as const : 'good' as const }]),
          { key: 'comp', label: 'Complete %', num: true, dec: 1, get: (x: any) => x.comp, status: (x: any) => x.comp < 90 ? 'warning' as const : null },
          { key: 'hours', label: 'Supply h/day', num: true, dec: 1, get: (x: any) => x.hours },
          { key: 'lpcd', label: 'LPCD', num: true, dec: 0, get: (x: any) => x.lpcd },
          { key: 'pc', label: 'Pressure OK %', num: true, dec: 1, get: (x: any) => x.pc },
          { key: 'wq', label: 'WQ within limits %', num: true, dec: 1, get: (x: any) => x.wq },
          { key: 'cost', label: '₹/kL energy', num: true, dec: 2, get: (x: any) => x.exp ? x.cost_kl : null, render: (x: any) => x.exp && x.cost_kl != null ? `₹ ${x.cost_kl.toFixed(2)}` : 'EXP off' },
          { key: 'sla', label: 'SLA %', num: true, dec: 1, get: (x: any) => x.sla, status: (x: any) => x.sla < 80 ? 'warning' as const : null },
          { key: 'p1', label: 'P1 open', num: true, get: (x: any) => x.p1 }]} />
    </ChartPanel>
  </div>
}
