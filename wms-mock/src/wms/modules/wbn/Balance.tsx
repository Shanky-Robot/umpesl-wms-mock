// WEB-M5-01 NRW overview · WEB-M5-02 DMA water balance (IWA) · WEB-M5-03 Sub-DMA balance · WEB-M5-04 Minimum night flow.
import { IwaCompactCard } from '../v13/Iwa'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, toast } from '@medusajs/ui'
import { Page, DataTable, Status, Kpi, useApi, Loading, ErrorBanner, useUlbQ } from '../shr/kit'
import { LineChart, BarList } from '../shr/charts'
import { api } from '../../lib/api'
import { fmtDate, fmtDateTime, fmtNum, fmtTime } from '../../lib/format'
import { useSession } from '../../auth/session'
import type { Screen } from '../../spec/registry'
import { PdfButton } from '../../ui/PdfButton'

const pct = (v: number | null | undefined) => v === null || v === undefined ? '—' : v.toFixed(1) + ' %'
const lakh = (n: number) => n >= 1e5 ? `₹ ${(n / 1e5).toFixed(2)} lakh` : '₹ ' + fmtNum(n)
const dd = (d: string) => d.slice(8, 10) + '-' + d.slice(5, 7)
export const DATA_STATUS = (r: { complete: boolean; reporting_pct: number; inlet?: string | null }) => r.inlet === null ? <Status v="draft" label="No inlet meter" /> : r.complete ? <Status v="ok" label="Complete" /> : <Status v="pending" label={`Indicative ${r.reporting_pct} %`} />
export function useDma(fallback = 'dma_jhs_03') { const [sp] = useSearchParams(); const { scope } = useSession(); return sp.get('dma') || scope.dma || fallback }
const flagLabel: Record<string, [string, string]> = { ok: ['ok', 'Complete'], indicative: ['pending', 'Indicative'], siv_unavailable: ['draft', 'SIV unavailable'], no_supply: ['draft', 'No supply'], check_failed: ['failed', 'Balance check failed'] }

export function NrwOverview({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const uq = useUlbQ(); const { data, error, reload } = useApi<any>(`/admin/wms/balances?${uq}`, [uq]); const [tgt, setTgt] = useState<string | null>(null)
  if (!data) return <Page id={screen.id} title="NRW overview">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const go = (dma: string) => nav(`/water-balance/web-m5-02?dma=${dma}`)
  const saveTarget = async () => { try { await api('/admin/wms/nrw-target', { method: 'PUT', body: { ulb: data.ulb_id, target: Number(tgt) } }); toast.success('NRW target saved', { description: 'Written to the audit trail. The target is tracked, not a contractual figure (SRS-M5-008).' }); setTgt(null); reload() } catch (e: any) { toast.error(e.message) } }
  const d = data.prev_pct !== null && data.nrw_pct !== null ? +(data.nrw_pct - data.prev_pct).toFixed(1) : null
  const rows = [...data.data].sort((a: any, b: any) => (b.nrw_pct ?? -1) - (a.nrw_pct ?? -1))
  return <Page id={screen.id} title={`NRW overview – ${data.ulb_name}`} sub={`Last full week ${data.period.label} · meter data up to ${fmtDateTime(data.period.data_up_to)}`}
    actions={<>{data.can_set_target && (tgt === null ? <Button size="small" variant="secondary" onClick={() => setTgt(String(data.target))}>Set target</Button> : <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><label className="fld" style={{ margin: 0 }}><span className="sr-only">NRW target %</span><input className="inp" aria-label="NRW target %" style={{ width: 70 }} value={tgt} onChange={e => setTgt(e.target.value)} /></label>%<Button size="small" onClick={saveTarget}>Save</Button><Button size="small" variant="transparent" onClick={() => setTgt(null)}>Cancel</Button></span>)}<PdfButton period={data.period.label} /></>}>
    <div className="subnav" aria-label="Related pages (old menu place of WEB-M5-14 and WEB-M5-15)"><button className="fpill" onClick={() => nav('/water-balance/web-m5-14')}>Demand forecast</button><button className="fpill" onClick={() => nav('/gis/web-m5-15')}>Time-slider playback</button></div>
    <div className="kpis">
      <Kpi label="ULB NRW (7 days)" value={pct(data.nrw_pct)} sub={<>target {data.target} % · {d === null ? '' : d <= 0 ? `▼ ${Math.abs(d)} pt vs last week` : `▲ ${d} pt vs last week`}</>} />
      <Kpi label="Real losses" value={<>{fmtNum(data.real)} <u>m³/day</u></>} sub="estimate (IWA split, CA-14 method)" />
      <Kpi label="Loss value" value={data.loss_cost_day === null ? '—' : <>{lakh(data.loss_cost_day)} <u>/day</u></>} sub={data.rate ? `at ₹ ${data.rate}/kL (CA-14)` : 'Not shown: no cost rate per kL entered (SRS-M5-006)'} />
      <Kpi label="DMAs with complete data" value={`${data.complete} / ${data.dmas}`} sub={`${data.dmas - data.complete} indicative or not measurable`} />
    </div>
    <div className="g2e" style={{ marginBottom: 16 }}>
      <div className="card" style={{ padding: 16 }}><BarList title={`NRW % by DMA vs target ${data.target} %`} target={data.target} onClick={go}
        rows={rows.slice(0, 8).map((r: any) => ({ key: r.dma_id, label: r.name && r.name !== r.code ? `${r.code} ${r.name}` : r.code, value: r.nrw_pct, over: r.nrw_pct !== null && r.nrw_pct > data.target, note: r.inlet === null ? 'not measurable' : 'SIV unavailable' }))} />
        <div className="subtle" style={{ fontSize: 12, marginTop: 6 }}>{rows.length > 8 ? `Highest 8 of ${rows.length} DMAs. ` : ''}▲ and hatching mark DMAs above target. Click a bar for the DMA balance.</div></div>
      <div className="card" style={{ padding: 16 }}><LineChart title="ULB NRW trend (weekly, %)" labels={data.trend.map((t: any) => t.week)} series={[{ name: 'NRW %', values: data.trend.map((t: any) => t.pct) }]} refs={[{ y: data.target, label: `Target ${data.target} %` }, ...(data.target !== 15 ? [{ y: 15, label: 'KPI 15 %', tone: 'ref' as const }] : []), ...(data.target !== 10 ? [{ y: 10, label: 'Economic level 10 %', tone: 'ref' as const }] : [])]} unit="%" dec={1} />
        <div className="subtle" style={{ fontSize: 12, marginTop: 4 }} data-testid="nrw-refs">Target {data.target} % (AMRUT 2.0, editable); 15 % KPI and 10 % economic level shown as references (PRD 8.12).</div></div>
    </div>
    <DataTable exportName="nrw-by-dma" search="Search DMA" onRow={(r: any) => go(r.dma_id)} rows={rows} rowKey={(r: any) => r.dma_id}
      columns={[{ key: 'code', label: 'DMA', text: (r: any) => r.name && r.name !== r.code ? `${r.code} ${r.name}` : r.code, render: (r: any) => <><b style={{ fontWeight: 500 }}>{r.code}</b>{r.name && r.name !== r.code ? ' ' + r.name : ''}</> },
        { key: 'siv', label: 'Input m³', render: (r: any) => r.siv === null ? 'Not measurable' : fmtNum(r.siv) }, { key: 'billed', label: 'Billed m³', render: (r: any) => fmtNum(r.billed) },
        { key: 'nrw_pct', label: 'NRW %', render: (r: any) => pct(r.nrw_pct) }, { key: 'vs_target', label: 'vs target', render: (r: any) => r.vs_target === null ? '—' : `${r.vs_target > 0 ? '+' : '−'}${Math.abs(r.vs_target).toFixed(1)} pt` },
        { key: 'data', label: 'Data', text: (r: any) => r.complete ? 'Complete' : 'Indicative', render: DATA_STATUS }, { key: 'trend', label: 'Trend', render: (r: any) => r.trend === 'up' ? <span aria-label="rising">▲ rising</span> : <span aria-label="falling">▼ falling</span> }]} />
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>NRW % = (system input − billed authorised) ÷ system input, volume-weighted over the week (F-01). Days with SIV unavailable or a failed balance check are left out, never counted as 0.</div>
  </Page>
}

export function DmaBalance({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const dma = useDma(); const uq = useUlbQ(); const { data, error } = useApi<any>(`/admin/wms/balances?dma=${dma}`, [dma]); const list = useApi<any>(`/admin/wms/balances?${uq}`, [uq]); const [ver, setVer] = useState(false)
  if (!data) return <Page id={screen.id} title="Water balance">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const w = data; const auth = w.billed + w.unbilled; const losses = w.nrw === null ? null : w.nrw - w.unbilled
  const sel = <select className="inp" aria-label="DMA" value={dma} onChange={e => nav(`?dma=${e.target.value}`)}>{(list.data?.data || [{ dma_id: dma, code: w.code, name: w.name }]).map((r: any) => <option key={r.dma_id} value={r.dma_id}>{r.code} {r.name}</option>)}</select>
  const box = (l: string, v: number | null, s?: string, cls = '', area?: string) => <div className={cls} style={{ gridArea: area }}><small>{l}</small><b>{v === null ? '—' : fmtNum(v) + ' m³'}</b>{s && <small>{s}</small>}</div>
  return <Page id={screen.id} title={`Water balance – ${w.code} ${w.name}`} sub={`${w.period.label} · inlet flow from ${w.inlet || '— (no inlet meter)'} · ${fmtNum(w.meter_days)} meter-days`}
    actions={<>{sel}<Button size="small" variant="secondary" onClick={() => nav(`/water-balance/web-m5-03?dma=${dma}`)}>Sub-DMAs</Button><Button size="small" variant="secondary" onClick={() => nav(`/water-balance/mnf?dma=${dma}`)}>Night flow</Button></>}>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
      {w.estimates_meter_days > 0 && <Status v="estimated" label={`Includes estimates (${fmtNum(w.estimates_meter_days)} meter-days)`} />}
      {w.complete ? <Status v="ok" label={`Complete: ${w.reporting_pct} % meters reported`} /> : <Status v="pending" label={`Indicative: ${w.reporting_pct} % meters reported (< ${w.completeness_min} %)`} />}
      {w.excluded_days.length ? <Status v="failed" label={`${w.excluded_days.length} day left out: ${w.excluded_days.map(dd).join(', ')}`} /> : w.siv !== null && <Status v="ok" label="Inlet data complete" />}
    </div>
    {w.siv === null && <div className="ban warn" style={{ marginBottom: 12 }}>Not measurable: this DMA has no inlet flow meter, so system input and NRW are not computed (shown as “—”, never 0).</div>}
    {data.nrw_hidden && <div className="ban info" style={{ marginBottom: 12 }}>NRW volumes, percentages and loss cost are hidden for your role (AR-05).</div>}
    <div className="g2">
      <div className="card" style={{ padding: 16 }}>
        {data.nrw_hidden ? <p className="muted">NRW and loss boxes are hidden for your role.</p> : <IwaCompactCard dma={dma} />}
        <div style={{ marginTop: 16 }}><LineChart title="Daily input vs billed (m³)" labels={w.days.map((x: any) => dd(x.day))} series={[{ name: 'Input (SIV)', values: w.days.map((x: any) => x.siv) }, { name: 'Billed', values: w.days.map((x: any) => x.billed), color: 2, dashed: true }]} unit="m³" zero /></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card" style={{ padding: 16 }}><h3 className="h">Days</h3>
          <table className="t"><thead><tr><th>Day</th><th>Input m³</th>{!data.nrw_hidden && <th>NRW %</th>}<th>Status</th><th>Ver.</th></tr></thead><tbody>{w.days.map((x: any) => <tr key={x.day}><td>{dd(x.day)}</td><td>{x.siv === null ? '—' : fmtNum(x.siv)}</td>{!data.nrw_hidden && <td>{x.flag === 'check_failed' ? '—' : pct(x.nrw_pct)}</td>}<td><Status v={flagLabel[x.flag][0]} label={flagLabel[x.flag][1]} /></td>
            <td>{x.version > 1 ? <button className="lnk" onClick={() => setVer(!ver)}>v{x.version}</button> : 'v1'}</td></tr>)}</tbody></table>
          {ver && w.versions.map((v: any) => <div key={v.day} className="ban info" style={{ marginTop: 8 }}><div><b style={{ fontWeight: 500 }}>{fmtDate(v.day)}</b> recomputed after late data. {v.versions.map((x: any) => `v${x.version} ${x.state}${x.computed_at ? ' · ' + fmtDateTime(x.computed_at) : ''} (${x.note})`).join(' → ')}. The old version is kept.</div></div>)}
          <div className="subtle" style={{ fontSize: 12, marginTop: 6 }}>SIV missing → “SIV unavailable”, never 0. Negative NRW → “Balance check failed”; both are left out of the week.</div></div>
        <div className="card" style={{ padding: 16 }}><h3 className="h">Assumptions (CA-14)</h3><dl className="kv"><dt>Apparent loss rate</dt><dd>{(w.apparent_rate * 100).toFixed(0)} % of billed (default) + meter under-registration</dd><dt>Unbilled authorised</dt><dd>Fire, flushing: {fmtNum(w.unbilled)} m³ logged</dd><dt>Estimation method</dt><dd>Same meter 90-day average</dd><dt>Completeness rule</dt><dd>Indicative below {w.completeness_min} % meters reporting</dd></dl>
          <button className="lnk" style={{ marginTop: 8 }} onClick={() => nav('/settings/thresholds')}>Change in settings</button></div>
      </div>
    </div>
  </Page>
}

export function SubDmaBalance({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const dma = useDma(); const { data, error } = useApi<any>(`/admin/wms/sub-dma-balances?dma=${dma}`, [dma]); const uq = useUlbQ(); const list = useApi<any>(`/admin/wms/balances?${uq}`, [uq])
  if (!data) return <Page id={screen.id} title="Sub-DMA balance">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  return <Page id={screen.id} title={`Sub-DMA balance – ${data.dma.code}`} sub={data.period.label}
    actions={<><select className="inp" aria-label="DMA" value={dma} onChange={e => nav(`?dma=${e.target.value}`)}>{(list.data?.data || []).map((r: any) => <option key={r.dma_id} value={r.dma_id}>{r.code} {r.name}</option>)}</select><Button size="small" variant="secondary" onClick={() => nav(`/water-balance/web-m5-02?dma=${dma}`)}>DMA balance</Button><Button size="small" variant="secondary" onClick={() => nav('/gis')}>Open on map</Button></>}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <DataTable exportName="sub-dma-balance" rows={data.data} columns={[{ key: 'code', label: 'Sub-DMA', render: (r: any) => <span style={{ color: r.measurable ? undefined : 'var(--fg-muted)' }}>{r.code} {r.name.replace(/^Sub-DMA \S+ ?/, '')}</span> }, { key: 'inlet', label: 'Inlet meter', render: (r: any) => r.inlet || '—' },
        { key: 'siv', label: 'Input m³', render: (r: any) => r.siv === null ? '—' : fmtNum(r.siv) }, { key: 'billed', label: 'Billed m³', render: (r: any) => fmtNum(r.billed) },
        { key: 'nrw_pct', label: 'NRW %', render: (r: any) => r.measurable && r.nrw_pct !== null ? pct(r.nrw_pct) : <span title={r.reason}>Not measurable</span> },
        { key: 'data', label: 'Data', text: (r: any) => r.reason || (r.complete ? 'Complete' : 'Indicative'), render: (r: any) => r.reason ? <span className="subtle" style={{ fontSize: 12, whiteSpace: 'normal' }}>{r.reason}</span> : r.complete ? <Status v="ok" label="Complete" /> : <Status v="pending" label="Indicative" /> }]} />
      <div className="card" style={{ padding: 16 }}><BarList title="NRW % by sub-DMA" rows={data.data.map((r: any) => ({ key: r.id, label: r.code, value: r.measurable ? r.nrw_pct : null, note: 'not measurable' }))} />
        <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>A sub-DMA without an inlet meter is shown as “not measurable” with the reason, never as 0 % NRW (SRS-M5-003).</div></div>
    </div>
  </Page>
}

export function Mnf({ screen }: { screen: Screen }) {
  const nav = useNavigate(); const dma = useDma(); const { data, error, reload } = useApi<any>(`/admin/wms/mnf?dma=${dma}`, [dma]); const uq = useUlbQ(); const list = useApi<any>(`/admin/wms/balances?${uq}`, [uq]); const [win, setWin] = useState<[number, number] | null>(null)
  if (!data) return <Page id={screen.id} title="Minimum night flow">{error ? <ErrorBanner e={error} /> : <Loading />}</Page>
  const sel = <select className="inp" aria-label="DMA" value={dma} onChange={e => nav(`?dma=${e.target.value}`)}>{(list.data?.data || []).map((r: any) => <option key={r.dma_id} value={r.dma_id}>{r.code} {r.name}</option>)}</select>
  if (data.unavailable) return <Page id={screen.id} title={`Minimum night flow – ${data.dma.code}`} actions={sel}><div className="ban warn">{data.unavailable}</div></Page>
  if (data.not_applicable) return <Page id={screen.id} title={`Minimum night flow – ${data.dma.code}`} actions={sel}><div className="ban info" data-testid="mnf-na"><Status v="draft" label="N/A – supply off" /> {data.not_applicable}</div>
    <div className="card" style={{ padding: 16, marginTop: 12 }}><LineChart title="Inflow, last 48 h (m³/h)" labels={data.hourly.map((x: any) => fmtTime(x.t))} series={[{ name: 'Inflow', values: data.hourly.map((x: any) => x.v) }]} unit="m³/h" zero area xTicks={8} /></div></Page>
  const w = win || [data.window.from, data.window.to]; const hh = (n: number) => String(n).padStart(2, '0') + ':00'
  const save = async () => { try { await api('/admin/wms/mnf-window', { method: 'PUT', body: { ulb: list.data?.ulb_id, from: w[0], to: w[1] } }); toast.success('Night window saved', { description: `${hh(w[0])}–${hh(w[1])} IST · applies from tonight; audit logged.` }); setWin(null); reload() } catch (e: any) { toast.error(e.message) } }
  return <Page id={screen.id} title={`Minimum night flow – ${data.dma.code}`} sub={`${hh(data.window.from)}–${hh(data.window.to)} window · last 30 nights`}
    actions={<>{sel}{data.can_edit_window && <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}><select className="inp" aria-label="Window from" value={w[0]} onChange={e => setWin([+e.target.value, w[1]])}>{[0, 1, 2, 3, 4].map(n => <option key={n} value={n}>{hh(n)}</option>)}</select>–<select className="inp" aria-label="Window to" value={w[1]} onChange={e => setWin([w[0], +e.target.value])}>{[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{hh(n)}</option>)}</select>{win && <Button size="small" onClick={save}>Save window</Button>}</span>}</>}>
    <div className="kpis">
      <Kpi label="MNF (last night)" value={<>{data.mnf} <u>m³/h</u></>} sub={data.at} />
      <Kpi label="Legitimate night use" value={<>{data.legit} <u>m³/h</u></>} sub={`${fmtNum(data.connections)} conn. × ${data.legit_lph} L/h`} />
      <Kpi label="Net night flow" value={<>{data.net} <u>m³/h</u></>} sub={`${data.vs_avg >= 0 ? '▲' : '▼'} ${Math.abs(data.vs_avg)} vs 30-day avg`} />
      <Kpi label="Est. real losses" value={<>{fmtNum(data.real_losses_day)} <u>m³/day</u></>} sub={`NDF ${data.ndf_h} h · estimate`} />
    </div>
    <div className="g2e">
      <div className="card" style={{ padding: 16 }}><LineChart title="Inflow, last 48 h (m³/h)" labels={data.hourly.map((x: any) => fmtTime(x.t))} series={[{ name: 'Inflow', values: data.hourly.map((x: any) => x.v) }]} refs={[{ y: data.mnf, label: `MNF ${data.mnf}` }]} unit="m³/h" zero area xTicks={8} /></div>
      <div className="card" style={{ padding: 16 }}><LineChart title="MNF trend, 30 nights (m³/h)" labels={data.nights.map((x: any) => dd(x.day))} series={[{ name: 'MNF', values: data.nights.map((x: any) => x.mnf) }]} unit="m³/h" xTicks={5} /></div>
    </div>
    <div className="subtle" style={{ fontSize: 12, marginTop: 8 }}>MNF is the lowest 60-minute mean inlet flow in the night window (F-11). Net night flow × night-day factor gives the real-loss estimate.</div>
  </Page>
}
