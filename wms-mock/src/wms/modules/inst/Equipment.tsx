// Electrical equipment: three graphs per item (Live, Simulated, Datasheet) plus Overlay with deviation % (BA prompt v1.1
// §8.3, EN-09 EXP, M2-13 MVP). Pumps add the datasheet Q–H, efficiency and power curves with the live operating point.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { now } from '@mock/db'
import { Page, useApi, Loading, ErrorBanner, Status } from '../shr/kit'
import { useSession } from '../../auth/session'
import { TsChart, XyChart, fmtV, istFmt, type TSeries } from './TsChart'
import { NotAvail, useNarrow, download, toXls } from './Graphs'
import { Fx } from './Fx'
import type { Screen } from '../../spec/registry'

const SPANS: [string, number][] = [['24 h', 86400e3], ['7 d', 7 * 86400e3], ['30 d', 30 * 86400e3]]
export function EquipmentPanel({ id, compact = false }: { id: string; compact?: boolean }) {
  const [m, setM] = useState<string>(''); const [span, setSpan] = useState(86400e3); const [view, setView] = useState<'three' | 'overlay'>('three'); const [d, setD] = useState<any>(null); const [err, setErr] = useState<any>(null)
  const phone = useNarrow(600); const [tab, setTab] = useState<'live' | 'sim' | 'ds'>('live'); const [win, setWin] = useState<[number, number] | null>(null)
  useEffect(() => { setD(null); setErr(null); setWin(null); const t = now(); api(`/admin/wms/equipment/${id}?from=${Math.round(t - span)}&to=${Math.round(t)}${m ? '&m=' + m : ''}`).then(setD).catch(setErr) }, [id, m, span])
  if (err) return <ErrorBanner e={err} />
  if (!d) return <div className="ig-skel" aria-busy="true">{[0, 1, 2].map(k => <span key={k} className="skl" style={{ height: 160 }} />)}</div>
  const e = d.equip; const me = d.measure; const u = me.unit; const dec = u === '' ? 2 : u === 'W' || u === 'LPM' ? 0 : 1
  const [from, to] = win || [d.from, d.to]
  const S = (name: string, pts: any[] | null, slot: number, dashed = false): TSeries | null => pts ? { name, pts, slot, unit: u, dec, dashed } : null
  const live = S('Live', d.live, 1); const sim = S(d.sim && me.sim === 'proposed' ? 'Calculated (Proposed)' : 'Simulated', d.sim, 2, true); const ds = S('Datasheet', d.ds, 7, true)
  const refs = (me.ds_refs || []).map((r: any) => ({ ...r, tone: /EN-0|limit|Max|Min|overload/i.test(r.label) ? 'limit' : 'target' }))
  const lastLive = d.live ? [...d.live].reverse().find((p: any) => p.v !== null) : null
  const ft = (src: string | null) => <><span>{d.agg_label}</span> · <span>Data date {lastLive ? istFmt(lastLive.t) + ' IST' : '—'}</span>{src && <> · <span className="ig-src">Source: {src}</span></>}</>
  const common = { from, to, onZoom: (a: number, b: number) => setWin([a, b]), height: compact ? 160 : 190 }
  const gL = live ? <TsChart testid="eq-live" title={<>Live · {me.label}{u ? ` (${u})` : ''}</>} series={[live]} refs={refs.filter((r: any) => r.tone === 'limit')} {...common} footer={ft(d.sources.live)} /> : <NotAvail testid="eq-live-na" title="Live" text={d.live_reason} />
  const gS = sim ? <TsChart testid="eq-sim" title={<>{me.sim === 'proposed' ? <>Simulated · <span className="proposed-badge">Proposed</span> Calculated, not simulated</> : 'Simulated · hydraulic model'}{u ? ` (${u})` : ''}</>} series={[sim]} {...common} footer={ft(d.sources.sim)} /> : <NotAvail testid="eq-sim-na" title="Simulated" text={d.sim_reason} />
  const gD = ds ? <TsChart testid="eq-ds" title={<>Datasheet · {me.ds}{u ? ` (${u})` : ''}</>} series={[ds]} refs={refs} {...common} footer={ft(d.sources.ds)} /> : refs.length && e.status !== 'Datasheet awaited' ? <TsChart testid="eq-ds" title={<>Datasheet · {me.ds}</>} series={live ? [{ ...live, name: 'Live (for reference)', slot: 1 }] : []} refs={refs} {...common} footer={ft(d.sources.ds || e.src)} /> : <NotAvail testid="eq-ds-na" title="Datasheet" text={d.ds_reason} />
  const over = <TsChart testid="eq-overlay" title={<>Overlay · {me.label}{u ? ` (${u})` : ''}</>} series={[live, sim, ds].filter(Boolean) as TSeries[]} refs={refs} {...common}
    footer={<>{ft(null)} · Deviation live vs datasheet: <b data-testid="eq-dev-ds">{d.deviation.live_vs_ds === null ? 'Not available' : fmtV(d.deviation.live_vs_ds, 1) + ' %'}</b> · live vs simulated: <b data-testid="eq-dev-sim">{d.deviation.live_vs_sim === null ? 'Not available' : fmtV(d.deviation.live_vs_sim, 1) + ' %'}</b></>} />
  const exp = (fmt: 'csv' | 'xls') => { const rows = (d.live || d.sim || d.ds || []).map((p: any, k: number) => [istFmt(p.t), d.live?.[k]?.v ?? '', d.sim?.[k]?.v ?? '', d.ds?.[k]?.v ?? '', p.q]); const h = ['Time (IST)', `Live ${u}`, `Simulated ${u}`, `Datasheet ${u}`, 'Quality']
    fmt === 'csv' ? download(`${e.id}_${me.key}.csv`, 'text/csv', [h, ...rows].map((r: any[]) => r.join(',')).join('\n')) : download(`${e.id}_${me.key}.xls`, 'application/vnd.ms-excel', toXls(h, rows))
    api('/admin/wms/instruments/export', { body: { ids: [e.id + ':' + me.key], from, to, format: fmt, rows: rows.length } }) }
  const p = d.pump; const ph = d.phases
  return <div className="eqp" data-testid="equip-panel" data-equip={e.id}>
    {d.alerts.length > 0 && <div className="ban warn" role="status" data-testid="eq-alerts">{d.alerts.map((a: any, k: number) => <div key={k}><b>{a.code}</b> {a.active ? '⚠ Alert raised' : '○ Watching'} · {a.text}{a.code === 'EN-04' || a.code === 'EN-05' ? <span className="exptag">EXP</span> : null}</div>)}</div>}
    <div className="ig-ctl">
      <div role="group" aria-label="Measure" className="ig-pills">{e.measures.map((x: any) => <button key={x.key} className={'fpill ' + (me.key === x.key ? 'on' : '')} aria-pressed={me.key === x.key} onClick={() => setM(x.key)} data-testid={'eq-m-' + x.key}>{x.label}</button>)}</div>
      <div role="group" aria-label="Period" className="ig-pills">{SPANS.map(([l, s]) => <button key={l} className={'fpill ' + (span === s ? 'on' : '')} aria-pressed={span === s} onClick={() => setSpan(s)}>{l}</button>)}</div>
      <div role="group" aria-label="View" className="ig-pills">{([['three', 'Three graphs'], ['overlay', 'Overlay']] as const).map(([k, l]) => <button key={k} className={'fpill ' + (view === k ? 'on' : '')} aria-pressed={view === k} onClick={() => setView(k)} data-testid={'eq-view-' + k}>{l}</button>)}</div>
      {win && <button className="btn btn-secondary" onClick={() => setWin(null)}>Reset zoom</button>}<span style={{ flex: 1 }} />
      <button className="btn btn-secondary" onClick={() => exp('csv')}>CSV</button><button className="btn btn-secondary" onClick={() => exp('xls')}>Excel</button>
    </div>
    {view === 'overlay' ? over : phone ? <><div role="tablist" className="ig-tabs">{(['live', 'sim', 'ds'] as const).map(k => <button key={k} role="tab" aria-selected={tab === k} className={'fpill ' + (tab === k ? 'on' : '')} onClick={() => setTab(k)}>{k === 'live' ? 'Live' : k === 'sim' ? 'Simulated' : 'Datasheet'}</button>)}</div>{tab === 'live' ? gL : tab === 'sim' ? gS : gD}</>
      : <div className={'ig-three' + (compact ? ' compact' : '')}>{gL}{gS}{gD}</div>}
    {me.sim === 'proposed' && !d.calc && <div className="subtle" style={{ fontSize: 12 }}>EN-09 models pumps only. A calculated expected curve for this item is <span className="proposed-badge">Proposed</span> (needs a change request to EN-09); switch it on in Demo controls › “Calculated expected values (Proposed)”.</div>}
    {ph && <div className="card eq-f36" data-testid="eq-f36"><div className="ch">Latest electrical reading · {istFmt(Date.parse(ph.at))} IST {ph.pfEst && <span className="bdg b-orange">PF estimate</span>}</div><div className="cb">
      <dl className="kv"><dt>Phase voltages V1–V3</dt><dd>{ph.V.join(' / ')} V (mean {fmtV(ph.vm, 1)} V)</dd><dt>Phase currents I1–I3</dt><dd>{ph.I.join(' / ')} A (mean {fmtV(ph.im, 1)} A)</dd><dt>Power factor</dt><dd>{ph.pf}{ph.pfEst ? ' (estimate: the tag sheet sends no PF; F-36 default 0.85)' : ''}</dd>
        <dt>Input power <Fx id="F-36" note={`√3 × ${fmtV(ph.vm, 1)} × ${fmtV(ph.im, 1)} × ${ph.pf} ÷ 1000`} /></dt><dd data-testid="eq-kw"><b>{fmtV(ph.kw, 3)} kW</b></dd>
        <dt>Voltage / current unbalance <Fx id="F-41" /></dt><dd>{fmtV(ph.u_v, 2)} % / {fmtV(ph.u_i, 2)} % (EN-05 bands 2 % and 10 %)</dd>
        {p?.now && <><dt>Operating point <Fx id="F-35" /></dt><dd>{p.now.q.toLocaleString('en-IN')} LPM at {p.now.h} m · {p.now.pct} % of rated flow {p.now.pct < 75 || p.now.pct > 120 ? '⚠ outside 75–120 %' : '(inside 75–120 %)'}</dd>
          <dt>Wire-to-water efficiency <Fx id="F-38" /></dt><dd>{fmtV(9.81 * p.now.q / 60 / 1000 * p.now.h / ph.kw * 100, 1)} % (rated η_p × η_m = {fmtV(p.pump_eff * p.motor_eff / 100, 1)} %)</dd></>}
      </dl></div></div>}
    {p && <div className="g3 eq-curves">
      <XyChart testid="eq-qh" title={<>Q–H: datasheet, model and live <Fx id="F-34" /></>} xLabel="Flow (LPM)" yUnit="Head (m)" xMax={p.max_lpm}
        lines={[{ name: `Datasheet curve (F-34: shut-off ${p.shutoff_m} m, duty ${p.duty_lpm} LPM at ${p.head_m} m, drawn to max ${Math.round(p.max_lpm)} LPM)`, slot: 7, pts: p.curve.map((c: any) => [c.q, c.h]) }, { name: 'Model pump curve (M4-26)', slot: 2, dashed: true, pts: p.curve.map((c: any) => [c.q, c.hm]) }]}
        points={[{ name: 'Live operating points in the period', slot: 1, pts: p.points.map((x: any) => [x.q, x.h]) }]} now={p.now ? { x: p.now.q, y: p.now.h, label: `Live ${p.now.q} LPM · ${p.now.h} m` } : undefined} window={{ a: p.duty_lpm * 0.75, b: p.duty_lpm * 1.2, label: 'Operating window 75–120 % of rated flow' }} />
      <XyChart testid="eq-eta" title={<>Pump efficiency η(Q), BEP = duty point <Fx id="F-35" /></>} xLabel="Flow (LPM)" yUnit="%" xMax={p.max_lpm} lines={[{ name: `Datasheet η (BEP ${p.pump_eff} % at ${p.duty_lpm} LPM)`, slot: 7, pts: p.curve.map((c: any) => [c.q, c.eta]) }]} now={p.now ? { x: p.now.q, y: Math.max(0, p.pump_eff * (2 * p.now.q / p.duty_lpm - (p.now.q / p.duty_lpm) ** 2)), label: 'Live flow' } : undefined} window={{ a: p.duty_lpm * 0.75, b: p.duty_lpm * 1.2, label: '75–120 %' }} />
      <XyChart testid="eq-pw" title="Shaft power from the datasheet curve (P_h ÷ η)" xLabel="Flow (LPM)" yUnit="kW" xMax={p.max_lpm} lines={[{ name: 'Datasheet power', slot: 7, pts: p.curve.map((c: any) => [c.q, c.kw]) }]} />
    </div>}
    {p && <div className="subtle" style={{ fontSize: 12 }}>Curve: F-34 with a = H₀ = {p.a} m and b = {p.b} m/(L/s)² from the shut-off and duty points (the summary gives no head at maximum discharge, so a 3-point least-squares fit is not possible; the curve is drawn to the maximum discharge). Efficiency flag (M5-10) for this ULB: <b>{p.eff_flag ? 'on' : 'off'}</b>. Motor: {d.motor}.</div>}
    <div className="subtle" style={{ fontSize: 12 }}>Rated: {e.rated.map((r: string[]) => `${r[0]} ${r[1]}`).join(' · ')}. Datasheet file: {e.src}{e.note ? ` · ${e.note}` : ''}</div>
  </div>
}

/** WEB-EN-05 Equipment performance comparison (EN-09 EXP; M2-13 baselines MVP). */
export function EquipmentPerformance({ screen }: { screen: Screen }) {
  const [ulb, setUlb] = useState<string>(''); const r = useApi<any>(`/admin/wms/equipment${ulb ? '?ulb=' + ulb : ''}`, [ulb]); const [sel, setSel] = useState<string>('ETW-P1')
  useEffect(() => { if (r.data && !r.data.data.some((x: any) => x.id === sel) && r.data.data[0]) setSel(r.data.data[0].id) }, [r.data])
  const ulbs = r.data ? Array.from(new Set(r.data.data.map((x: any) => x.ulb))) as string[] : []
  return <Page id={screen.id} title={<>Equipment performance: live, simulated and datasheet <span className="exptag">EXP</span></>} sub="EN-09 (Phase 1 Expansion) · electrical monitoring with baselines M2-13 (MVP) · one item at a time, three graphs side by side">
    {!r.data ? (r.error ? <ErrorBanner e={r.error} /> : <Loading />) : <div className="eq-layout">
      <nav className="card eq-list" aria-label="Equipment">
        <label className="fld" style={{ padding: 8 }}>Local body<select className="inp" value={ulb} onChange={e => setUlb(e.target.value)}><option value="">All in my scope</option>{['ulb_etw', 'ulb_fkb', 'ulb_brl', 'ulb_lkp', 'ulb_jhs'].map(x => <option key={x} value={x}>{x.slice(4).toUpperCase()}</option>)}</select></label>
        {r.data.data.length === 0 && <div className="subtle" style={{ padding: 8 }}>No electrical equipment in your scope.</div>}
        {r.data.data.map((x: any) => <button key={x.id} className={'eq-it' + (sel === x.id ? ' on' : '')} aria-current={sel === x.id} onClick={() => setSel(x.id)} data-testid={'eq-' + x.id}>
          <b>{x.name}</b><small>{x.ulb.slice(4).toUpperCase()} · {x.kind_label}</small><span>{x.status === 'Datasheet awaited' ? <Status v="pending" label="Datasheet awaited" /> : <Status v="ok" label={x.status} />}{x.alerts ? <Status v="critical" label={`⚠ ${x.alerts} alert${x.alerts > 1 ? 's' : ''}`} /> : null}</span></button>)}
        <Link to="/settings/energy/datasheets" className="lnk" style={{ padding: 8, display: 'block' }}>Equipment datasheets ›</Link>
      </nav>
      <div style={{ minWidth: 0 }}>{sel && <EquipmentPanel key={sel} id={sel} />}</div>
    </div>}
  </Page>
}

