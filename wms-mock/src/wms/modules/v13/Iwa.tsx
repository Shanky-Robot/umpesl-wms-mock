// IWA standard water balance page (BA prompt v1.3 §4; M5-01 / M5-05). Calculation in mock/iwa.ts (F-01, F-08, F-13).
// Viewer role: no menu item and 403 on the URL (ConsoleRoute, NRW_KEYS) – the API refuses too.
import { useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { Button, Drawer, Select, toast } from '@medusajs/ui'
import { Page, useApi, Loading, ErrorBanner, useScopeQ } from '../shr/kit'
import { fmtNum } from '../../lib/format'
import { download } from '../../spec/interactions'
import { FLAG_TEXT, type IwaBox, type IwaFlag, type IwaResult } from '@mock/iwa'
import type { Screen } from '../../spec/registry'

interface IwaDay { day: string; siv: number | null; bac: number | null; uac: number | null; al: number | null; rl: number | null; flags: IwaFlag[] }
interface IwaApi {
  dma_id: string; code: string; ulb_name: string; period: { key: string; label: string }; periods: { key: string; label: string }[]
  dmas: { id: string; code: string; nrw_pct: number | null; flags: IwaFlag[] }[]; result: IwaResult
  inputs: { inlet: string | null; reporting_pct: number; consumers: number; excluded_days: string[]; rl_mnf: number | null; note?: string }; history: IwaDay[]
}
const GROUP_CLASS: Record<IwaBox['group'], string> = { input: 'iwa-in', authorised: 'iwa-auth', losses: 'iwa-loss', revenue: 'iwa-rev', nrw: 'iwa-nrw' }
const FLAG_ICON: Record<IwaFlag, string> = { estimate: '≈', indicative: '!', awaiting: '…', not_measurable: '∅', cross_check: '⚠' }
/** Grid rows of each box in the 5-column IWA layout (9 detail rows in column 4). */
const AREA: Record<string, [number, number]> = { siv: [1, 10], auth: [1, 5], wl: [5, 10], bac: [1, 3], uac: [3, 5], al: [5, 7], rl: [7, 10], bmc: [1, 2], buc: [2, 3], umc: [3, 4], uuc: [4, 5], uc: [5, 6], mi: [6, 7], lm: [7, 8], ls: [8, 9], lo: [9, 10], rw: [1, 3], nrw: [3, 10] }

export function FlagChips({ flags }: { flags: IwaFlag[] }) {
  if (!flags.length) return null
  return <span className="iwa-flags">{flags.map(f => <span key={f} className={'iwa-flag f-' + f} title={FLAG_TEXT[f]}><span aria-hidden="true">{FLAG_ICON[f]}</span> {FLAG_TEXT[f].split(' (')[0].split(':')[0]}</span>)}</span>
}
function BoxValue({ b }: { b: IwaBox }) {
  if (b.notSplit) return <span className="iwa-ns">Not split in Phase 1 – included in {b.notSplit}</span>
  return <><b className="iwa-v">{b.value === null ? '—' : `${fmtNum(b.value, 2)} m³`}</b>{b.pct !== null && <small>{fmtNum(b.pct, 1)} % of SIV</small>}<FlagChips flags={b.flags} /></>
}
function csvOf(d: IwaApi) {
  const rows = [['DMA', 'Period', 'Box', 'Volume (m³)', '% of SIV', 'Flags', 'Formula / note'], ...d.result.boxes.map(b => [d.code, d.period.label, b.label, b.value ?? '', b.pct ?? '', b.flags.map(f => FLAG_TEXT[f]).join('; '), b.notSplit ? `Not split in Phase 1 – included in ${b.notSplit}` : b.formula])]
  return rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
}
function xlsOf(d: IwaApi) { // SpreadsheetML 2003: opens in Excel without a library.
  const cell = (v: any) => `<Cell><Data ss:Type="${typeof v === 'number' ? 'Number' : 'String'}">${String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</Data></Cell>`
  const rows = d.result.boxes.map(b => `<Row>${[b.label, b.value ?? '', b.pct ?? '', b.flags.map(f => FLAG_TEXT[f]).join('; '), b.notSplit ? 'Included in ' + b.notSplit : b.formula].map(cell).join('')}</Row>`).join('')
  return `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="IWA ${d.code}"><Table><Row>${['Box', 'Volume (m³)', '% of SIV', 'Flags', 'Formula'].map(cell).join('')}</Row>${rows}</Table></Worksheet></Workbook>`
}

/** Stacked bars per day: BAC, UAC, apparent and real losses (sum = SIV). SVG with a table fallback for screen readers. */
function OverTime({ h }: { h: IwaDay[] }) {
  const S: [keyof IwaDay, string, string][] = [['bac', 'Billed authorised', 'var(--iwa-auth-b)'], ['uac', 'Unbilled authorised', 'var(--iwa-unbilled)'], ['al', 'Apparent losses', 'var(--iwa-apparent)'], ['rl', 'Real losses', 'var(--iwa-loss)']]
  const max = Math.max(1, ...h.map(d => d.siv || 0)); const W = 640, H = 220, bw = W / h.length * 0.6
  return (<figure className="iwa-time"><svg viewBox={`0 0 ${W} ${H + 30}`} role="img" aria-label="Water balance by day, stacked">
    {h.map((d, i) => { let y = H; const x = i * W / h.length + (W / h.length - bw) / 2
      return <g key={d.day}>{d.siv === null ? <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--fg-muted)">no SIV</text> : S.map(([k, , c]) => { const v = (d[k] as number) || 0; const hh = v / max * (H - 10); y -= hh; return <rect key={k} x={x} y={y} width={bw} height={hh} fill={c}><title>{`${d.day} · ${k.toUpperCase()} ${fmtNum(v, 2)} m³`}</title></rect> })}
        <text x={x + bw / 2} y={H + 16} textAnchor="middle" fontSize="11" fill="var(--fg-subtle)">{d.day.slice(8)}-{d.day.slice(5, 7)}</text></g> })}
  </svg><figcaption className="iwa-legend">{S.map(([, l, c]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</figcaption>
    <table className="sr-only"><caption>Water balance by day</caption><thead><tr><th>Day</th><th>SIV</th><th>BAC</th><th>UAC</th><th>AL</th><th>RL</th></tr></thead><tbody>{h.map(d => <tr key={d.day}><td>{d.day}</td>{(['siv', 'bac', 'uac', 'al', 'rl'] as const).map(k => <td key={k}>{fmtNum(d[k], 2)}</td>)}</tr>)}</tbody></table>
  </figure>)
}

export function IwaBoxes({ r, onPick, compact }: { r: IwaResult; onPick?: (b: IwaBox) => void; compact?: boolean }) {
  const boxes = compact ? r.boxes.filter(b => ['siv', 'bac', 'uac', 'al', 'rl', 'nrw'].includes(b.key)) : r.boxes
  if (compact) return (<div className="iwa-compact" role="list" aria-label="IWA water balance (compact)">{boxes.map(b => <div role="listitem" key={b.key} className={'iwa-box ' + GROUP_CLASS[b.group]}><span className="iwa-l">{b.label}</span><BoxValue b={b} /></div>)}</div>)
  return (<div className="iwa-grid" role="group" aria-label="IWA water balance, five columns">
    {['System input', 'Authorised / losses', 'Components', 'Detail', 'Revenue'].map((h, i) => <div key={h} className="iwa-head" style={{ gridColumn: i + 1 }} aria-hidden="true">{h}</div>)}
    {boxes.map(b => { const [r0, r1] = AREA[b.key]; return (
      <button type="button" key={b.key} className={'iwa-box ' + GROUP_CLASS[b.group] + (b.notSplit ? ' iwa-hatch' : '')} style={{ gridColumn: b.col, gridRow: `${r0 + 1} / ${r1 + 1}` }}
        onClick={() => onPick?.(b)} aria-label={`${b.label}: ${b.notSplit ? 'not split in Phase 1, included in ' + b.notSplit : b.value === null ? 'no value' : fmtNum(b.value, 2) + ' cubic metres'}${b.flags.length ? '. ' + b.flags.map(f => FLAG_TEXT[f]).join(', ') : ''}`}>
        <span className="iwa-l">{b.label}</span><BoxValue b={b} /></button>) })}
  </div>)
}

export default function Iwa({ screen }: { screen: Screen }) {
  const [q, setQ] = useSearchParams(); const sq = useScopeQ()
  const view = q.get('view') || 'boxes'
  const path = `/admin/wms/iwa?${[sq, q.get('dma') && `dma=${q.get('dma')}`, q.get('period') && `period=${q.get('period')}`].filter(Boolean).join('&')}`
  const { data, error } = useApi<IwaApi>(path, [path])
  const [pick, setPick] = useState<IwaBox | null>(null)
  const set = (k: string, v: string) => { const n = new URLSearchParams(q); n.set(k, v); setQ(n, { replace: true }) }
  const parents = useMemo(() => data ? Object.fromEntries(data.result.boxes.map(b => [b.key, b])) : {}, [data])
  if (error) return <Page id={screen.id} title={screen.title}><ErrorBanner e={error} /></Page>
  if (!data) return <Page id={screen.id} title={screen.title}><Loading /></Page>
  const r = data.result
  return (
    <Page id={screen.id} title={screen.title} sub={`${data.ulb_name} · ${data.code} · ${data.period.label} · volumes in m³. Calculation F-01 / F-08 (CA-14 defaults); ILI only where IWA says it is valid.`}
      actions={<>
        <Button size="small" variant="secondary" onClick={() => { download(`iwa-${data.code}-${data.period.key}.csv`, csvOf(data)); toast.success('CSV downloaded', { description: 'Export written to the audit trail.' }) }}>CSV</Button>
        <Button size="small" variant="secondary" onClick={() => { download(`iwa-${data.code}-${data.period.key}.xls`, xlsOf(data), 'application/vnd.ms-excel'); toast.success('Excel file downloaded') }}>Excel</Button>
        <Button size="small" variant="secondary" onClick={() => window.print()}>PDF</Button></>}>
      <div className="iwa-bar">
        <label>DMA <Select size="small" value={data.dma_id} onValueChange={v => set('dma', v)}><Select.Trigger aria-label="DMA"><Select.Value /></Select.Trigger><Select.Content>{data.dmas.map(d => <Select.Item key={d.id} value={d.id}>{d.code}{d.flags.includes('awaiting') ? ' · awaiting data' : ''}</Select.Item>)}</Select.Content></Select></label>
        <label>Period <Select size="small" value={data.period.key} onValueChange={v => set('period', v)}><Select.Trigger aria-label="Period"><Select.Value /></Select.Trigger><Select.Content>{data.periods.map(p => <Select.Item key={p.key} value={p.key}>{p.label}</Select.Item>)}</Select.Content></Select></label>
        <div className="seg" role="tablist" aria-label="View">{[['boxes', 'Boxes'], ['time', 'Over time'], ['table', 'Table']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => set('view', k)}>{l}</button>)}</div>
      </div>
      <div className="iwa-kpis">
        <div><small>NRW</small><b>{r.nrw === null ? '—' : `${fmtNum(r.nrw, 2)} m³`}</b><span>{r.nrw_pct === null ? 'not computed' : `${fmtNum(r.nrw_pct, 1)} % of SIV`}</span></div>
        <div><small>Real losses</small><b>{fmtNum(r.rl, 2)}{r.rl !== null && ' m³'}</b><span>{data.inputs.rl_mnf != null ? `night-flow estimate ${fmtNum(data.inputs.rl_mnf, 2)} m³ (F-13)` : 'no night-flow estimate'}</span></div>
        <div><small>ILI</small><b>{r.ili.value === null ? '—' : fmtNum(r.ili.value, 2)}</b><span>{r.ili.note}</span></div>
        <div><small>Data</small><b>{data.inputs.reporting_pct} %</b><span>meters reporting · inlet {data.inputs.inlet || 'none'}{data.inputs.excluded_days.length ? ` · ${data.inputs.excluded_days.length} day(s) excluded` : ''}</span></div>
      </div>
      {data.inputs.note && <div className="ban warn" role="note">{data.inputs.note}</div>}
      {view === 'boxes' && <IwaBoxes r={r} onPick={setPick} />}
      {view === 'time' && <OverTime h={data.history} />}
      {view === 'table' && <table className="tbl iwa-table"><thead><tr><th>Box</th><th className="num">Volume (m³)</th><th className="num">% of SIV</th><th>Flags</th><th>Formula / note</th></tr></thead>
        <tbody>{r.boxes.map(b => <tr key={b.key}><td>{b.label}</td><td className="num">{b.notSplit ? '—' : fmtNum(b.value, 2)}</td><td className="num">{fmtNum(b.pct, 1)}</td><td><FlagChips flags={b.flags} /></td><td>{b.notSplit ? `Not split in Phase 1 – included in ${b.notSplit}` : b.formula}</td></tr>)}</tbody></table>}
      <div className="iwa-legend" aria-label="Legend">
        <span><i className="iwa-in" />System input</span><span><i className="iwa-auth" />Authorised / revenue</span><span><i className="iwa-loss" />Losses</span><span><i className="iwa-nrw" />Non-revenue water</span><span><i className="iwa-hatch" />Not split in Phase 1</span>
        {(['estimate', 'indicative', 'awaiting', 'not_measurable', 'cross_check'] as IwaFlag[]).map(f => <span key={f} className={'iwa-flag f-' + f}><span aria-hidden="true">{FLAG_ICON[f]}</span> {FLAG_TEXT[f]}</span>)}
      </div>
      <p className="muted">See also <Link to="/water-balance">NRW overview</Link> · <Link to="/water-balance/web-m5-02">DMA water balance</Link> · <Link to="/water-balance/mnf">MNF analysis</Link></p>
      <Drawer open={!!pick} onOpenChange={o => !o && setPick(null)}>
        <Drawer.Content>{pick && <><Drawer.Header><Drawer.Title>{pick.label}</Drawer.Title></Drawer.Header>
          <Drawer.Body className="iwa-side">
            {pick.notSplit ? <p>Not split in Phase 1. The volume is included in <b>{pick.notSplit}</b> ({fmtNum(Object.values(parents).find(p => p.label === pick.notSplit)?.value, 2)} m³). The split needs meter or survey data that Phase 1 does not collect.</p> : <>
              <p className="iwa-v">{pick.value === null ? '—' : `${fmtNum(pick.value, 2)} m³`}{pick.pct !== null && <small> · {fmtNum(pick.pct, 1)} % of SIV</small>}</p>
              <dl><dt>How it is worked out</dt><dd>{pick.formula}</dd>
                <dt>Data quality</dt><dd>{pick.flags.length ? pick.flags.map(f => <div key={f}>{FLAG_TEXT[f]}</div>) : 'Measured, complete'}</dd>
                <dt>Inputs</dt><dd>Inlet meter {data.inputs.inlet || 'none'} · {data.inputs.reporting_pct} % of {fmtNum(data.inputs.consumers)} consumer meters reporting{data.inputs.excluded_days.length ? ` · excluded days ${data.inputs.excluded_days.join(', ')}` : ''}</dd>
                {pick.key === 'rl' && <><dt>F-13 cross-check</dt><dd>{data.inputs.rl_mnf == null ? 'No night-flow estimate for this period.' : `Night-flow estimate ${fmtNum(data.inputs.rl_mnf, 2)} m³ – ${r.flags.includes('cross_check') ? 'differs by more than 25 %: check meters and night use.' : 'within 25 %.'}`}</dd></>}</dl></>}
          </Drawer.Body></>}</Drawer.Content>
      </Drawer>
    </Page>)
}

/** Compact card (v1.3 §4): DMA balance screen and the M8 water audit report use the same calculation and look. */
export function IwaCompactCard({ dma, period = 'week', title = 'IWA water balance' }: { dma: string; period?: string; title?: string }) {
  const { data, error } = useApi<IwaApi>(`/admin/wms/iwa?dma=${dma}&period=${period}`, [dma, period])
  if (error) return null
  if (!data) return <Loading />
  return (<section className="iwa-card" aria-label={title}>
    <div className="iwa-card-h"><h3 className="h">{title} · {data.code} · {data.period.label}</h3><Link to={`/water-balance/iwa?dma=${dma}&period=${period}`}>Open full balance</Link></div>
    <IwaBoxes r={data.result} compact />
    {data.inputs.note && <p className="muted" style={{ marginTop: 6 }}>{data.inputs.note}</p>}
    <p className="muted" style={{ marginTop: 6 }}>F-08: apparent losses = {2} % × metered + 0.25 % × SIV (Estimate). ILI: {data.result.ili.note}.</p>
  </section>)
}
