// PRD 16.3.1 and W-33 wireframe layout (D-119): KPI row, NRW map, ranking (worst NRW first), NRW trend vs target, top alarms.
// Used by the ULB dashboard (M8-02, per DMA) and the Executive dashboard (M8-01, EXP, per ULB). Viewer: NRW is replaced by
// "Not available for your role" (AR-05). Colours: NRW bands use one blue ramp, light to dark (sequential); status chips keep
// the status colours; series follow the Option 1 order.
import React, { useEffect, useMemo, useState } from 'react'
import { LineChart } from '../shr/charts'
import { fmtNum } from '../../lib/format'
import type { Ctx } from './DashEditor'

const tone = (on: boolean, cls: string) => on ? ' ' + cls : ''
export type Tile = { key: string; label: string; value: React.ReactNode; unit?: string; sub?: React.ReactNode; chips?: React.ReactNode; to?: string; cls?: string; hidden?: boolean; title?: string; exp?: boolean }
/** One row of headline tiles, as in the wireframe; each tile opens the page behind it. */
export function KpiTiles({ tiles, ctx }: { tiles: Tile[]; ctx: Ctx }) {
  return <div className="kt-row" role="list">{tiles.map(t => t.hidden
    ? <div key={t.key} className="kt kt-na" role="listitem" data-testid={'tile-' + t.key}><span className="kt-l">{t.label}</span><b className="kt-na-t">Not available for your role (AR-05)</b><span className="kt-s">NRW is hidden for the Viewer role (AR-05).</span></div>
    : <button key={t.key} type="button" className="kt" role="listitem" data-testid={'tile-' + t.key} title={t.title} onClick={() => t.to && ctx.nav(t.to)} disabled={!t.to}>
      <span className="kt-l">{t.label}{t.exp && <span className="exptag" style={{ marginLeft: 6 }}>EXP</span>}</span>
      <span className={'kt-v' + (t.cls ? ' ' + t.cls : '')}>{t.value}{t.unit && <small>{t.unit}</small>}</span>
      {t.chips && <span className="kt-c">{t.chips}</span>}
      {t.sub && <span className="kt-s">{t.sub}</span>}
    </button>)}</div>
}

/** NRW band against the target: three steps of one blue, as in the wireframe legend. */
export const band = (v: number | null, target: number) => v == null ? 0 : v <= target + 2 ? 1 : v <= target + 6 ? 2 : 3
export const bandLegend = (target: number) => [`≤ ${target + 2} %`, `${target + 2}–${target + 6} %`, `> ${target + 6} %`]
function Legend({ target }: { target: number }) {
  const l = bandLegend(target)
  return <div className="nm-leg" aria-hidden><span><i className="nb-1" />{l[0]}</span><span><i className="nb-2" />{l[1]}</span><span><i className="nb-3" />{l[2]}</span><span><i className="nb-0" />no figure</span></div>
}

const GIS: Record<string, () => Promise<any>> = { jhansi: () => import('../ghm/data/jhansi.json'), bareilly: () => import('../ghm/data/bareilly.json'), lakhimpur: () => import('../ghm/data/lakhimpur.json'), farrukhabad: () => import('../ghm/data/farrukhabad.json'), etawah: () => import('../ghm/data/etawah.json') }
type Ring = [number, number][]
const rings = (g: any): Ring[] => g?.type === 'Polygon' ? [g.coordinates[0]] : g?.type === 'MultiPolygon' ? g.coordinates.map((p: any) => p[0]) : []

/** NRW map for one ULB: the DMA boundaries from the GIS delivery, each filled by its NRW band. */
export function DmaNrwMap({ ctx }: { ctx: Ctx }) {
  const d = ctx.data; const [gis, setGis] = useState<any>(null); const [hover, setHover] = useState<string | null>(null)
  useEffect(() => { let on = true; const f = d.gis_key && GIS[d.gis_key]; if (f) f().then((m: any) => on && setGis(m.default || m)).catch(() => on && setGis(false)); else setGis(false); return () => { on = false } }, [d.gis_key])
  const target = d.nrw?.target ?? 20; const rows: any[] = d.dma_rank || []
  const shapes = useMemo(() => {
    if (!gis) return null
    const feats = (gis.dma_polygons?.features || []).map((f: any) => ({ code: f.properties.code || f.properties.label, rs: rings(f.geometry) })).filter((f: any) => f.rs.length)
    const all = feats.flatMap((f: any) => f.rs.flat()) as [number, number][]; const bnd = (gis.boundary?.features || []).flatMap((f: any) => rings(f.geometry))
    if (!all.length) return null
    const pts = [...all, ...bnd.flat()]; const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180)
    const W = 400, sx = W / ((x1 - x0) * k || 1), H = Math.max(180, Math.min(320, (y1 - y0) * sx)), s = Math.min(sx, H / (y1 - y0 || 1))
    const P = (p: [number, number]) => [((p[0] - x0) * k * s).toFixed(1), (H - (p[1] - y0) * s).toFixed(1)].join(',')
    const path = (rs: Ring[]) => rs.map(r => 'M' + r.map(P).join('L') + 'Z').join('')
    return { W, H, boundary: path(bnd), dmas: feats.map((f: any) => { const r = f.rs.reduce((a: Ring, b: Ring) => b.length > a.length ? b : a); const cx = r.reduce((a: number, p: [number, number]) => a + p[0], 0) / r.length, cy = r.reduce((a: number, p: [number, number]) => a + p[1], 0) / r.length; const [lx, ly] = P([cx, cy]).split(',').map(Number); return { code: f.code, d: path(f.rs), lx, ly } }) }
  }, [gis])
  if (gis === null) return <div className="skl" style={{ height: 200 }} aria-busy="true" />
  const byCode = (code: string) => rows.find(r => r.code === code)
  return <div className="nm">
    {shapes ? <svg viewBox={`0 0 ${shapes.W} ${shapes.H}`} width="100%" role="img" aria-label={`NRW by ${ctx.L('dma')} map. ${rows.map(r => `${r.code} ${r.nrw_pct ?? 'no figure'}`).join(', ')}`}>
      {shapes.boundary && <path d={shapes.boundary} className="nm-b" />}
      {shapes.dmas.map((m: any) => { const r = byCode(m.code); const b = band(r?.nrw_pct ?? null, target)
        return <path key={m.code} d={m.d} className={'nm-d nb-' + b + (r && !r.complete ? ' nm-ind' : '') + tone(hover === m.code, 'is-hover')} onMouseEnter={() => setHover(m.code)} onMouseLeave={() => setHover(null)} onClick={() => r && ctx.nav(`/water-balance/web-m5-02?dma=${r.dma_id}`)} style={{ cursor: r ? 'pointer' : 'default' }}><title>{`${m.code}${r?.name && r.name !== m.code ? ' ' + r.name : ''}: ${r?.nrw_pct != null ? r.nrw_pct + ' % NRW' : 'no NRW figure'}${r && !r.complete ? ' (indicative: meter data incomplete)' : ''}`}</title></path> })}
      {shapes.dmas.map((m: any) => { const r = byCode(m.code); return <g key={'l' + m.code} className="nm-lbl" pointerEvents="none"><text x={m.lx} y={m.ly - 2} textAnchor="middle">{m.code}</text><text x={m.lx} y={m.ly + 11} textAnchor="middle" className="nm-v">{r?.nrw_pct != null ? r.nrw_pct + ' %' : '–'}</text></g> })}
    </svg> : <Bubbles items={rows.map(r => ({ key: r.dma_id, label: r.code, v: r.nrw_pct, dashed: !r.complete, to: `/water-balance/web-m5-02?dma=${r.dma_id}` }))} target={target} ctx={ctx} />}
    <Legend target={target} /><div className="txt s">Hatched outline: meter data incomplete, figure indicative. Select a {ctx.L('dma')} for its water balance.</div>
  </div>
}

// Approximate positions of the pilot ULBs in Uttar Pradesh (schematic, not to scale).
const POS: Record<string, [number, number]> = { ulb_jhs: [78.57, 25.45], ulb_brl: [79.43, 28.37], ulb_fkb: [79.58, 27.39], ulb_etw: [79.02, 26.78], ulb_lkp: [80.78, 27.95] }
function Bubbles({ items, target, ctx }: { items: { key: string; label: string; v: number | null; dashed?: boolean; to?: string; pos?: [number, number] }[]; target: number; ctx: Ctx }) {
  const W = 400, H = 300; const placed = items.map((it, i) => { const p = it.pos; return p ? { ...it, x: 40 + (p[0] - 78.2) / (81.2 - 78.2) * (W - 80), y: H - 30 - (p[1] - 25.1) / (28.7 - 25.1) * (H - 60) } : { ...it, x: 50 + (i % 4) * 100, y: 50 + Math.floor(i / 4) * 80 } })
  return <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={'Schematic NRW map. ' + items.map(i => `${i.label} ${i.v ?? 'no figure'}`).join(', ')}>
    <rect x="4" y="4" width={W - 8} height={H - 8} rx="10" className="nm-b" />
    {placed.map(p => <g key={p.key} onClick={() => p.to && ctx.nav(p.to)} style={{ cursor: p.to ? 'pointer' : 'default' }}>
      <circle cx={p.x} cy={p.y} r="19" className={'nm-d nb-' + band(p.v, target) + (p.dashed ? ' nm-ind' : '')}><title>{`${p.label}: ${p.v != null ? p.v + ' % NRW' : 'no figure (meters not live)'}`}</title></circle>
      <text x={p.x} y={p.y + 4} textAnchor="middle" className="nm-in">{p.v != null ? p.v + '%' : '–'}</text>
      <text x={p.x + 24} y={p.y + 4} textAnchor="start" className="nm-lbl-t">{p.label}</text></g>)}
  </svg>
}
export function UlbNrwMap({ ctx }: { ctx: Ctx }) {
  const rows: any[] = ctx.data.rows || []
  return <div className="nm"><Bubbles items={rows.map(r => ({ key: r.ulb_id, label: r.name, v: r.nrw, dashed: !r.meters_live, pos: POS[r.ulb_id], to: '/dashboard' }))} target={20} ctx={ctx} /><Legend target={20} /><div className="txt s">Schematic map. Dashed circle: meters not yet live.</div></div>
}

/** Ranking table, worst NRW first (wireframe 16.3.1). */
export function RankTable({ rows, ctx, level }: { rows: any[]; ctx: Ctx; level: 'dma' | 'ulb' }) {
  const vw = ctx.role === 'VW'
  return <div className="tbl-scroll"><table className="t sm rank-t"><thead><tr><th>{ctx.L(level)}</th><th className="tnum">Input ML/d</th>{!vw && <th className="tnum">NRW %</th>}<th>Meters complete</th><th className="tnum" title="Unacknowledged P1 alarms">P1</th><th className="tnum">Complaints</th></tr></thead>
    <tbody>{rows.map(r => { const nrw = level === 'dma' ? r.nrw_pct : r.nrw; const comp = r.complete_pct
      const to = level === 'dma' ? `/water-balance/web-m5-02?dma=${r.dma_id}` : '/dashboard'
      return <tr key={r.dma_id || r.ulb_id} className={'cl' + (r.selected ? ' is-sel' : '')} tabIndex={0} onClick={() => ctx.nav(to)} onKeyDown={e => e.key === 'Enter' && ctx.nav(to)}>
        <td>{level === 'dma' ? <><b style={{ fontWeight: 500 }}>{r.code}</b>{r.name && r.name !== r.code ? ' ' + r.name : ''}</> : r.name}</td>
        <td className="tnum">{(level === 'dma' ? r.siv_mld : r.mld) == null ? 'Not measurable' : fmtNum(level === 'dma' ? r.siv_mld : r.mld, 1)}</td>
        {!vw && <td className="tnum">{nrw == null ? '–' : <span className={'nb-txt nb-t' + band(nrw, ctx.data.nrw?.target ?? 20)}>{fmtNum(nrw, 1)}</span>}</td>}
        <td>{level === 'ulb' && !r.meters_live ? <span className="st-chip st-info">Meters not live</span> : comp == null ? '–' : (level === 'dma' ? !r.complete : r.indicative) ? <span className="st-chip st-warn" title="Below the completeness threshold: NRW is indicative">{comp} % indicative</span> : <span className="tnum">{comp} %</span>}</td>
        <td className="tnum">{r.p1 ? <b className="band-bad">{r.p1}</b> : 0}</td><td className="tnum">{r.cmp ?? r.complaints}</td></tr> })}</tbody></table></div>
}

export function NrwTrend({ ctx }: { ctx: Ctx }) {
  const t = ctx.data.nrw_trend; if (!t) return <div className="txt s">Not available for your role (AR-05).</div>
  return <LineChart title={`Daily NRW %, target ${t.target} %`} labels={t.labels} series={[{ name: 'NRW %', values: t.values }]} refs={[{ y: t.target, label: `Target ${t.target} %`, tone: 'target' }]} unit="%" dec={1} height={150} xTicks={5} />
}

export function TopAlarms({ ctx }: { ctx: Ctx }) {
  const a: any[] = ctx.data.top_alarms || []; if (!a.length) return <div className="txt s">No open alarms.</div>
  const age = (m: number) => m < 60 ? `${m} min` : m < 2880 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m / 1440)} d`
  return <table className="t sm"><thead><tr><th>Pri</th><th>Site and alarm</th><th className="tnum">Age</th></tr></thead><tbody>{a.map(x => <tr key={x.id} className="cl" tabIndex={0} onClick={() => ctx.nav(`/alarms/web-m6-02?id=${x.id}`)} onKeyDown={e => e.key === 'Enter' && ctx.nav(`/alarms/web-m6-02?id=${x.id}`)}>
    <td><span className={'st-chip ' + (x.priority === 'P1' ? 'st-bad' : x.priority === 'P2' ? 'st-warn' : 'st-info')}>{x.priority}</span></td><td>{x.site} · {x.rule}{x.acked && <span className="txt s"> (acknowledged)</span>}</td><td className="tnum" style={{ whiteSpace: 'nowrap' }}>{age(x.age_min)}</td></tr>)}</tbody></table>
}
