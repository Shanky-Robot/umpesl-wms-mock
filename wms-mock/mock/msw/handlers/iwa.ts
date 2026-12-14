// IWA water balance API (BA prompt v1.3 §4; mock path, Proposed in SRS v1.3 like /admin/wms/balances).
// GET /admin/wms/iwa?ulb=&dma=&period=week|YYYY-MM-DD. Viewer (VW) gets 403: viewers never see NRW or loss data.
import { http, HttpResponse } from 'msw'
import { getDB } from '../../db'
import { sendError, currentUser } from '../util'
import { ulbFor, seesNode } from './ops'
import { dmaWeeks, mnf, DAYS, PERIOD, NOT_ASSIGNED_DMA } from '../../seed/ops'
import { iwaBalance, type IwaInput } from '../../iwa'

const dd = (d: string) => `${d.slice(8)}-${d.slice(5, 7)}-${d.slice(0, 4)}`
/** Default DMA per ULB: Jhansi DMA-02 carries the worked example of the prompt (07-12-2026). */
const DEFAULT_DMA: Record<string, string> = { ulb_jhs: 'dma_jhs_02' }

export function iwaInputFor(dmaId: string, period: string): IwaInput & { inlet: string | null; consumers: number; excluded_days: string[]; note?: string } | null {
  const w = dmaWeeks()[dmaId]; if (!w) return null
  const node = getDB().org.find(n => n.id === dmaId); const consumers = node?.connections || 0
  const m = mnf(dmaId); const ili = { connections: consumers, mains_km: 0, pressure_m: 22, days: period === 'week' ? 7 : 1 }
  const awaiting = NOT_ASSIGNED_DMA.has(dmaId) ? (w.note || 'Awaiting meter data') : w.siv === null ? 'Awaiting meter data: no DMA inlet flow meter yet' : undefined
  if (period === 'week') return { siv: w.siv, bac: w.billed, uac: w.unbilled, metered: w.billed, reporting_pct: w.reporting_pct, rl_mnf: m ? m.real_losses_day * 7 : null, awaiting, ili, inlet: w.inlet, consumers, excluded_days: w.excluded_days, note: awaiting }
  const d = w.days.find(x => x.day === period); if (!d) return null
  const bad = d.flag === 'siv_unavailable' ? 'Awaiting meter data: SIV unavailable on this day (inlet meter gap)' : d.flag === 'check_failed' ? 'Not measurable: balance check failed on this day (negative NRW)' : undefined
  // Demo control "Inject a late meter push" (v1.3 §8): 61 Jhansi DMA-02 meters report late for 07-12 → recomputed v2, below 90 % → Indicative.
  const late = !!getDB().flags.force?.late_push && dmaId === 'dma_jhs_02' && period === '2026-12-07'
  if (late) return { siv: d.siv, bac: +(d.billed - 46.8).toFixed(2), uac: d.unbilled, metered: +(d.billed - 46.8).toFixed(2), reporting_pct: 84, rl_mnf: m ? m.real_losses_day : null, ili, inlet: w.inlet, consumers, excluded_days: [], note: 'Late meter push at 09-12-2026 06:10 IST: 61 meters sent reads for this day late; balance recomputed as v2. 84 % of meters reported, so it is Indicative until the rest arrive.' }
  return { siv: d.siv, bac: d.billed, uac: d.unbilled, metered: d.billed, reporting_pct: d.reporting_pct, rl_mnf: m ? m.real_losses_day : null, awaiting: awaiting || (d.flag === 'siv_unavailable' ? bad : undefined), not_measurable: d.flag === 'check_failed' ? bad : undefined, ili, inlet: w.inlet, consumers, excluded_days: [], note: awaiting || bad }
}

export const iwaHandlers = [
  http.get('*/admin/wms/iwa', ({ request }) => {
    const u = currentUser(request); if (!u) return sendError('UNAUTHENTICATED', 'Sign in to continue.')
    if (u.role === 'VW' || u.role === 'SUP' || u.role === 'CO') return sendError('FORBIDDEN', 'Your role has no access to NRW and loss data.')
    const q = new URL(request.url).searchParams; const ulb = ulbFor(u, q)
    const all = Object.values(dmaWeeks()).filter(w => w.ulb_id === ulb && seesNode(u, w.dma_id, ulb))
    if (!all.length) return sendError('NOT_FOUND', 'No DMA with a water balance in your scope.')
    const dma = q.get('dma') && all.some(w => w.dma_id === q.get('dma')) ? q.get('dma')! : (all.find(w => w.dma_id === DEFAULT_DMA[ulb]) || all[0]).dma_id
    const period = q.get('period') && (q.get('period') === 'week' || DAYS.includes(q.get('period')!)) ? q.get('period')! : DAYS[DAYS.length - 1]
    const inp = iwaInputFor(dma, period)!; const w = dmaWeeks()[dma]
    const history = DAYS.map(day => { const i = iwaInputFor(dma, day)!; const r = iwaBalance(i); const v = (k: string) => r.boxes.find(b => b.key === k)!.value
      return { day, siv: v('siv'), bac: v('bac'), uac: v('uac'), al: r.al, rl: r.rl, flags: r.flags } })
    const dmas = all.map(x => { const r = iwaBalance(iwaInputFor(x.dma_id, 'week')!); return { id: x.dma_id, code: x.code, nrw_pct: r.nrw_pct, flags: r.flags } })
    return HttpResponse.json({ dma_id: dma, code: w.code, ulb_name: getDB().org.find(n => n.id === ulb)?.name, period: { key: period, label: period === 'week' ? `Week ${PERIOD.label}` : dd(period) },
      periods: [...DAYS.slice().reverse().map(d => ({ key: d, label: dd(d) })), { key: 'week', label: `Week ${PERIOD.label}` }], dmas,
      result: iwaBalance(inp), inputs: { inlet: inp.inlet, reporting_pct: inp.reporting_pct, consumers: inp.consumers, excluded_days: inp.excluded_days, rl_mnf: inp.rl_mnf ?? null, note: inp.note }, history })
  }),
]
