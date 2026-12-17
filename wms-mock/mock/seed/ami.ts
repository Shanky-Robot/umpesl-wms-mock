// AMI + billing data, derived deterministically from the consumer master (Data Dictionary: meter, meter_reading,
// tariff, tariff_slab, billing_cycle, bill, payment). Mutable state (decisions, payments, cycle step, tariff drafts) lives in DB.records.ami.
import { consumers, type Consumer } from './consumers'
import { getDB, persist, SEED_CLOCK } from '../db'

const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) } x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; return (x >>> 0) / 4294967296 }
export type MeterStatus = 'in_store' | 'installed' | 'commissioned' | 'active' | 'not_reporting' | 'faulty' | 'replaced' | 'retired' // TP-36 lifecycle
export interface Meter { id: string; dev_eui: string; serial: string; vendor: 'Ripple' | 'Xylem' | 'Baylan'; model: string; dn: 15 | 20 | 25; connection: string | null; consumer_id: string | null; dma_id: string | null; sub_dma_id: string | null
  installed: string | null; status: MeterStatus; last_read: string | null; register_m3: number; battery_v: number; gateway: string; avg_day_m3: number }
const D = (iso: string) => iso
let meterCache: Meter[] | null = null
const FIXED: Record<string, Partial<Meter>> = {
  'JHS/03/004512': { dev_eui: '70B3D5E75E01A3F2', serial: 'RPL-15-220913', vendor: 'Ripple', model: 'R15-L', dn: 15, status: 'active', installed: '2026-09-12', gateway: 'GW-JHS-04' },
  'JHS/03/004513': { dev_eui: '70B3D5E75E01A410', serial: 'RPL-15-221004', vendor: 'Ripple', model: 'R15-L', dn: 15, status: 'not_reporting', installed: '2026-09-12', last_read: '2026-12-05T12:30:00.000Z', gateway: 'GW-JHS-04', battery_v: 3.52 },
  'JHS/02/007781': { dev_eui: '70B3D5E75E01B077', serial: 'RPL-20-230118', vendor: 'Ripple', status: 'faulty', installed: '2026-10-03', last_read: '2026-11-29T00:30:00.000Z', dn: 20, model: 'R20-L' },
}
export function meters(): Meter[] {
  if (meterCache) return meterCache
  const out: Meter[] = []; const lastRead = new Date(SEED_CLOCK - 12.5 * 3600e3).toISOString() // 08-12 06:00 IST
  consumers().forEach((c, i) => {
    if (c.status === 'pending_meter') return
    const r = h(c.consumer_no); const vendor = i % 17 === 0 ? 'Xylem' : i % 29 === 0 ? 'Baylan' : 'Ripple'; const dn = c.category === 'Domestic' ? 15 : c.category === 'Commercial' ? 20 : 25
    const status: MeterStatus = c.status === 'disconnected' ? 'replaced' : r < 0.03 ? 'not_reporting' : r < 0.034 ? 'faulty' : 'active'
    const avg = +(c.category === 'Domestic' ? 0.09 * c.household_size + 0.05 : c.category === 'Commercial' ? 0.9 : 2.4).toFixed(2)
    const days = Math.max(1, Math.round((SEED_CLOCK - Date.parse(c.connection_date)) / 86400e3))
    const m: Meter = { id: 'mtr_' + c.id.slice(4), dev_eui: '70B3D5E75E' + (0x10000 + i * 37).toString(16).toUpperCase().padStart(6, '0'), serial: c.meter_serial, vendor, model: vendor === 'Ripple' ? `R${dn}-L` : vendor === 'Xylem' ? 'Sensus iPERL' : 'Baylan KK-23',
      dn: dn as Meter['dn'], connection: c.consumer_no, consumer_id: c.id, dma_id: c.dma_id, sub_dma_id: c.sub_dma_id, installed: c.connection_date, status,
      last_read: status === 'active' ? lastRead : new Date(SEED_CLOCK - (2 + Math.floor(r * 300) % 9) * 86400e3).toISOString(), register_m3: +(avg * days * (0.85 + r * 0.3)).toFixed(3),
      battery_v: +(3.6 - r * 0.5).toFixed(2), gateway: 'GW-JHS-' + String(1 + (i % 12)).padStart(2, '0'), avg_day_m3: avg }
    Object.assign(m, FIXED[c.consumer_no] || {}); out.push(m)
  })
  for (let i = 0; i < 185; i++) out.push({ id: 'mtr_store_' + i, dev_eui: '70B3D5E75E01C' + (0x1A9 + i).toString(16).toUpperCase().padStart(3, '0'), serial: 'RPL-15-' + (230550 + i), vendor: 'Ripple', model: 'R15-L', dn: 15, connection: null, consumer_id: null, dma_id: null, sub_dma_id: null, installed: null, status: 'in_store', last_read: null, register_m3: 0, battery_v: 3.6, gateway: '—', avg_day_m3: 0 })
  // TP-36: a few store meters further along the lifecycle (fitted, commissioned) and two retired ones.
  out.filter(m => m.status === 'in_store').slice(-7).forEach((m, k) => { const st: MeterStatus = k < 3 ? 'installed' : k < 5 ? 'commissioned' : 'retired'
    m.status = st; if (st !== 'retired') { m.dma_id = 'dma_jhs_03'; m.installed = new Date(SEED_CLOCK - (2 + k) * 86400e3).toISOString().slice(0, 10); m.gateway = 'GW-JHS-04' } if (st === 'commissioned') { m.last_read = new Date(SEED_CLOCK - 86400e3).toISOString(); m.register_m3 = 0.012 } if (st === 'retired') m.battery_v = 2.98 })
  meterCache = out; return out
}
export const meterByEui = (eui: string) => meters().find(m => m.dev_eui === eui || m.id === eui)
/** Daily use for the last n days (null = gap: shown as "missing", never zero — M3-11). */
export function dailyUse(m: Meter, n = 14): { date: string; m3: number | null; estimated?: boolean }[] {
  const out = []; const lastOk = m.last_read ? Date.parse(m.last_read) : 0
  for (let d = n - 1; d >= 0; d--) { const t = SEED_CLOCK - d * 86400e3; const v = +(m.avg_day_m3 * (0.7 + h(m.id + d) * 0.6)).toFixed(3)
    out.push({ date: new Date(t).toISOString().slice(0, 10), m3: t > lastOk + 86400e3 ? null : v }) }
  return out
}
// ---------------------------------------------------------------- exceptions (WEB-M3-08)
export interface ReadingException { id: string; dev_eui: string; connection: string; reading_time: string; rule: 'Register decrease' | 'Spike' | 'Long zero' | 'Manual reading'; received: string; previous: string; age: string; dma_id: string }
export function exceptions(): ReadingException[] {
  const base: ReadingException[] = [
    { id: 'EXC-1', dev_eui: '70B3D5E75E01A3F2', connection: 'JHS/03/004512', reading_time: '07-12 05:00', rule: 'Register decrease', received: '27.904', previous: '28.112', age: '1 d', dma_id: 'dma_jhs_03' },
    { id: 'EXC-2', dev_eui: '70B3D5E75E01A6C0', connection: 'JHS/03/004633', reading_time: '06-12 21:00', rule: 'Spike', received: '+4.20 m³/h', previous: 'avg 0.03', age: '2 d', dma_id: 'dma_jhs_03' },
    { id: 'EXC-3', dev_eui: '70B3D5E75E01B310', connection: 'JHS/01/005120', reading_time: '01–07 Dec', rule: 'Long zero', received: '0 for 7 d', previous: '0.41/day', age: '1 d', dma_id: 'dma_jhs_01' },
    { id: 'EXC-4', dev_eui: '70B3D5E75E01A422', connection: 'JHS/03/004640', reading_time: '08-12 06:00', rule: 'Manual reading', received: '31.250 (photo)', previous: '30.110', age: '2 h', dma_id: 'dma_jhs_03' },
  ]
  const ms = meters().filter(m => m.connection && h(m.id + 'x') < 0.013).slice(0, 60)
  const rules = ['Register decrease', 'Spike', 'Long zero'] as const
  return [...base, ...ms.map((m, i) => ({ id: 'EXC-' + (5 + i), dev_eui: m.dev_eui, connection: m.connection!, reading_time: `0${1 + (i % 8)}-12 0${i % 10}:00`, rule: rules[i % 3], received: (m.register_m3 * 0.99).toFixed(3), previous: m.register_m3.toFixed(3), age: `${1 + (i % 6)} d`, dma_id: m.dma_id! }))]
}
// ---------------------------------------------------------------- tariffs + bills
export interface Slab { from: number; to: number | null; rate: number; note?: string }
export interface Tariff { id: string; name: string; category: Consumer['category']; ulb_id: string; version: number; state: 'published' | 'draft' | 'pending'; effective_from: string; fixed: number; slabs: Slab[] }
const T0: Tariff[] = [
  { id: 'TRF-JHS-DOM', name: 'Jhansi domestic', category: 'Domestic', ulb_id: 'ulb_jhs', version: 1, state: 'published', effective_from: '2026-04-01', fixed: 60, slabs: [{ from: 0, to: 8, rate: 0, note: 'Lifeline' }, { from: 8, to: 20, rate: 6.5 }, { from: 20, to: 30, rate: 12 }, { from: 30, to: null, rate: 22, note: 'Top slab open-ended' }] },
  { id: 'TRF-JHS-DOM-v2', name: 'Jhansi domestic', category: 'Domestic', ulb_id: 'ulb_jhs', version: 2, state: 'draft', effective_from: '2027-01-01', fixed: 60, slabs: [{ from: 0, to: 8, rate: 0, note: 'Lifeline' }, { from: 8, to: 20, rate: 6.5 }, { from: 20, to: 30, rate: 12 }, { from: 30, to: null, rate: 22, note: 'Top slab open-ended' }] },
  { id: 'TRF-JHS-COM', name: 'Jhansi commercial', category: 'Commercial', ulb_id: 'ulb_jhs', version: 1, state: 'published', effective_from: '2026-04-01', fixed: 150, slabs: [{ from: 0, to: 50, rate: 18 }, { from: 50, to: null, rate: 26 }] },
  { id: 'TRF-JHS-IND', name: 'Jhansi industrial', category: 'Industrial', ulb_id: 'ulb_jhs', version: 1, state: 'published', effective_from: '2026-04-01', fixed: 400, slabs: [{ from: 0, to: null, rate: 32 }] },
]
export interface AmiState { tariffs: Tariff[]; decisions: Record<string, { decision: string; note: string; by: string; at: string }>; payments: { id: string; bill: string; amount: number; date: string; mode: string; ref: string; by: string }[]
  cycle_step: number; manual: Record<string, { value: number; at: string; status: 'pending' | 'approved' }> }
export function ami(): AmiState { const db = getDB(); if (!db.records.ami) { db.records.ami = { tariffs: structuredClone(T0), decisions: {}, payments: [], cycle_step: 3, manual: {} } as any; persist() } return db.records.ami as any }
export const slabsValid = (s: Slab[]) => s.length > 0 && s[0].from === 0 && s.every((x, i) => (i === s.length - 1 ? x.to === null : x.to !== null && x.to > x.from && s[i + 1].from === x.to)) && s.every(x => x.rate >= 0)
export function compute(t: Tariff, kl: number) {
  const lines: { label: string; amount: number }[] = [{ label: 'Fixed charge', amount: t.fixed }]
  for (const s of t.slabs) { if (kl <= s.from) break; const top = s.to === null ? kl : Math.min(kl, s.to); const q = top - s.from; lines.push({ label: `${s.from}–${s.to === null ? +kl.toFixed(1) : +top.toFixed(1)} kL @ ${s.rate.toFixed(2)}`, amount: +(q * s.rate).toFixed(2) }) }
  return { lines, total: +lines.reduce((a, l) => a + l.amount, 0).toFixed(2) }
}
export interface Bill { id: string; cycle: string; connection: string; consumer_id: string; name: string; dma_id: string; kl: number; estimated: boolean; amount: number; paid: number; balance: number; state: 'paid' | 'part-paid' | 'unpaid' | 'held'; due: string; lines: { label: string; amount: number }[]; period: string }
export const CYCLES = [{ id: '2611', label: 'Nov 2026', period: '01-11-2026 – 30-11-2026', due: '2026-12-20', issued: true }, { id: '2612', label: 'Dec 2026', period: '01-12-2026 – 31-12-2026', due: '2027-01-20', issued: false }]
export const isIssued = (cycle: string) => cycle === '2611' || (cycle === '2612' && ami().cycle_step >= 5)
export function bills(cycle: string): Bill[] {
  const st = ami(); const cy = CYCLES.find(c => c.id === cycle); if (!cy) return []
  const pub = (cat: string) => st.tariffs.find(t => t.category === cat && t.state === 'published')
  const ms = new Map(meters().filter(m => m.consumer_id).map(m => [m.consumer_id!, m]))
  return consumers().filter(c => c.status !== 'pending_meter').map(c => {
    const m = ms.get(c.id)!; const est = m.status !== 'active'; const kl = +(m.avg_day_m3 * 30 * (0.8 + h(c.id + cycle) * 0.4)).toFixed(1)
    const t = pub(c.category); if (!t) return { id: `BL-JHS-${cycle}-${c.consumer_no.slice(-6)}`, cycle, connection: c.consumer_no, consumer_id: c.id, name: c.name, dma_id: c.dma_id, kl, estimated: est, amount: 0, paid: 0, balance: 0, state: 'held', due: cy.due, lines: [], period: cy.period } as Bill
    const { lines, total } = compute(t, kl); const r = h(c.id + 'pay' + cycle)
    const seeded = cy.issued ? (r < 0.6 ? total : r < 0.75 ? Math.round(total * 0.45) : 0) : 0
    const id = `BL-JHS-${cycle}-${c.consumer_no.slice(-6)}`
    const paid = +(seeded + st.payments.filter(p => p.bill === id).reduce((a, p) => a + p.amount, 0)).toFixed(2)
    const balance = +(total - paid).toFixed(2)
    return { id, cycle, connection: c.consumer_no, consumer_id: c.id, name: c.name, dma_id: c.dma_id, kl, estimated: est, amount: total, paid, balance, state: balance <= 0 ? 'paid' : paid > 0 ? 'part-paid' : 'unpaid', due: cy.due, lines, period: cy.period } as Bill
  })
}
