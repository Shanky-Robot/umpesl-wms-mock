// Deterministic SCADA telemetry on the mock clock (no Math.random): the same instant always gives the same value,
// so screenshots and tests are repeatable. Tag list follows the M2 Final UI prototype (TW-3, OHT-7, DMA-03, CWR, TW-7).
import { now, getDB } from './db'
export interface TagDef { id: string; unit: string; base: number; dec: number; lo: number; hi: number; site: string; label: string; interval_s: number; kind?: 'run' | 'tot' | 'dead' | 'stale' }
const D: TagDef[] = []
const t = (id: string, unit: string, base: number, dec: number, lo: number, hi: number, site: string, label = id, kind?: TagDef['kind']) => D.push({ id, unit, base, dec, lo, hi, site, label, interval_s: 5, kind })
t('PIT 301', 'm', 18.6, 1, 12, 26, 'TW3', 'Delivery pressure'); t('FIT 302', 'm³/h', 412, 0, 380, 440, 'TW3', 'Flow'); t('FIT 302.TOT', 'm³', 1284102, 0, 0, 0, 'TW3', 'Totaliser', 'tot')
t('HLT 303', 'm', 11.4, 1, 10, 13, 'TW3', 'Water level'); t('NTU 304', 'NTU', 0.8, 1, 0.4, 1.2, 'TW3', 'Turbidity'); t('RCA 305', 'mg/L', 0.42, 2, 0.3, 0.6, 'TW3', 'Residual chlorine')
t('Pump 001.RUN', '', 1, 0, 1, 1, 'TW3', 'Pump run', 'run'); t('Pump 001.IR', 'A', 86.2, 1, 80, 92, 'TW3', 'Current R'); t('Pump 001.IY', 'A', 85.4, 1, 80, 92, 'TW3', 'Current Y'); t('Pump 001.IB', 'A', 87.9, 1, 80, 92, 'TW3', 'Current B')
t('LIT 701', 'm', 3.8, 2, 3.5, 4.2, 'OHT7', 'Level', 'stale'); t('FIT 702', 'm³/h', 188, 0, 170, 200, 'OHT7', 'Inlet flow'); t('FIT 703', 'm³/h', 231, 0, 210, 240, 'OHT7', 'Outlet flow')
t('PIT 331', 'm', 14.2, 1, 13, 15.5, 'DMA3', 'Inlet pressure'); t('FIT 332', 'm³/h', 96, 0, 88, 104, 'DMA3', 'Inlet flow'); t('RCA 333', 'mg/L', 0.4, 2, 0.3, 0.5, 'DMA3', 'Residual chlorine'); t('NTU 334', 'NTU', 0.8, 1, 0.6, 1, 'DMA3', 'Turbidity')
t('LIT 901', 'm', 4.2, 2, 4, 4.4, 'CWR', 'Level'); t('FIT 902', 'm³/h', 1120, 0, 1080, 1160, 'CWR', 'Inlet flow'); t('FIT 903', 'm³/h', 1060, 0, 1020, 1100, 'CWR', 'Outlet flow')
t('PIT 701', 'm', 0.2, 1, 0, 0.4, 'TW7', 'Delivery pressure', 'dead'); t('FIT 711', 'm³/h', 0, 0, 0, 0, 'TW7', 'Flow', 'dead')
export const TAGS = D
export const tagById = new Map(D.map(x => [x.id, x]))
const h = (s: string) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) }
  x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16 // fmix32: spread consecutive keys
  return (x >>> 0) / 4294967296 }
/** Smooth value noise in [-1, 1] for a tag at a time bucket. */
function noise(id: string, tSec: number, period: number) { const k = Math.floor(tSec / period); const f = tSec / period - k; const a = h(id + k) * 2 - 1, b = h(id + (k + 1)) * 2 - 1; const s = f * f * (3 - 2 * f); return a + (b - a) * s }
export function valueAt(tag: TagDef, ms: number): number {
  const s = ms / 1000
  if (tag.kind === 'run') return 1
  if (tag.kind === 'dead') return tag.base
  if (tag.kind === 'tot') return tag.base + (s - 1796821200) * (412 / 3600)
  const span = tag.hi - tag.lo; const diurnal = Math.sin((s / 86400) * 2 * Math.PI - 1.2) * span * 0.25
  const v = tag.base + diurnal + noise(tag.id, s, 60) * span * 0.18 + noise(tag.id + 'f', s, 6) * span * 0.04
  return Math.min(tag.hi, Math.max(tag.lo, v))
}
/** Age of the last reading in seconds (stale / dead tags stop at a fixed point in time). */
export function ageAt(tag: TagDef, ms: number) { if (tag.kind === 'stale') return 7300 + ((ms / 1000) % 60); if (tag.kind === 'dead') return 5400 + ((ms / 1000) % 60); return 1 + (ms / 1000) % tag.interval_s }
export function snapshot(site?: string) {
  const ms = now(); const off = getDB().flags.offline
  return D.filter(x => !site || x.site === site).map(x => ({ id: x.id, label: x.label, unit: x.unit, site: x.site, value: +valueAt(x, ms).toFixed(x.dec), dec: x.dec, age_s: Math.round(ageAt(x, ms)), quality: 'good',
    state: x.kind === 'dead' ? 'alarm' : ageAt(x, ms) > x.interval_s * 3 ? 'stale' : 'ok', lo: x.lo, hi: x.hi, received_at: new Date(ms - ageAt(x, ms) * 1000).toISOString(), offline_sim: off }))
}
export function trend(id: string, fromMs: number, toMs: number, points = 288) {
  const tag = tagById.get(id); if (!tag) return []
  const step = Math.max(1000, Math.floor((toMs - fromMs) / points)); const out: [number, number][] = []
  for (let m = fromMs; m <= toMs; m += step) out.push([m, +valueAt(tag, m).toFixed(tag.dec)])
  return out
}
/** Noise-free expected value (what the model expects): base plus the daily cycle. */
export function expectedAt(tag: TagDef, ms: number): number { if (tag.kind === 'run' || tag.kind === 'dead' || tag.kind === 'tot') return valueAt(tag, ms); const span = tag.hi - tag.lo; return Math.min(tag.hi, Math.max(tag.lo, tag.base + Math.sin((ms / 1000 / 86400) * 2 * Math.PI - 1.2) * span * 0.25)) }
