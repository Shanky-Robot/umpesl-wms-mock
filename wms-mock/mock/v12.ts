// Demo state added by BA prompt v1.2 (Digital Twin, forecasting, electrical graphs, faults, viewport).
// Kept in the mock DB (db.records.v12) so "Reset demo data" restores it with everything else.
import { useEffect, useState } from 'react'
import { getDB, persist, persistQuiet, onDB } from './db'

export type RunId = 'R-JHS-0412' | 'R-JHS-0398'
export type Viewport = 'desktop' | 'laptop' | 'tablet' | 'phone'
export interface V12 {
  run: RunId                                  // model run shown by the twin (run chip, Model values)
  drift: boolean                              // "Inject model drift" at the DMA-03 pressure sensor
  refresh: boolean                            // "Scheduled twin refresh (Proposed)", off by default
  tolerance_m: number                         // model-health tolerance (Proposed; SRS gives none)
  readiness: Record<string, number>           // days of clean daily flow per ULB (F-50 gate is 90)
  forecast_on: Record<string, boolean>        // TP-12 forecast flag per ULB (SA switches on when ready)
  calc_expected: boolean                      // "Show calculated expected values (Proposed)" for non-pump equipment
  efficiency: Record<string, boolean>         // M5-10 efficiency flag per ULB (only where a curve is saved)
  faults: { pf: boolean; unbalance: boolean; lowflow: boolean; plc_stop: boolean }
  viewport: Viewport
  curves: Record<string, { q: number; h: number }[]> // edited curve points (Asset › Pump curve), audited
  basemap: 'osm' | 'mains' | 'none' | 'online'  // v1.4 §3: street map under every network map (shared by all maps)
  street_lang: 'en' | 'hi'                     // street and place names in English or Hindi (where OSM has name:hi)
  osm_online: boolean                          // v1.4 §3.2 Demo control: online OSM tiles (Proposed – uses the internet), off
}
export const READY_DAYS = 90
const seed = (): V12 => ({
  run: 'R-JHS-0412', drift: false, refresh: false, tolerance_m: 3,
  readiness: { ulb_jhs: 412, ulb_lkp: 214, ulb_etw: 166, ulb_brl: 40, ulb_fkb: 75 },
  forecast_on: { ulb_jhs: true, ulb_lkp: true, ulb_etw: true, ulb_brl: false, ulb_fkb: false },
  calc_expected: false,
  efficiency: { ulb_fkb: true, ulb_etw: true, ulb_brl: true, ulb_lkp: true, ulb_jhs: false },
  faults: { pf: false, unbalance: false, lowflow: false, plc_stop: false },
  viewport: 'desktop', curves: {},
  basemap: 'osm', street_lang: 'en', osm_online: false,
})
export function v12(): V12 {
  const db = getDB(); const cur = db.records.v12 as unknown as V12 | undefined
  if (!cur) { db.records.v12 = seed() as any; persistQuiet() }
  return { ...seed(), ...(db.records.v12 as any) }
}
export function setV12(p: Partial<V12>) { const db = getDB(); db.records.v12 = { ...v12(), ...p } as any; persist() }
export function useV12(): V12 {
  const [s, setS] = useState(v12)
  useEffect(() => onDB(() => setS(v12())), [])
  return s
}
export const forecastReady = (ulb: string) => (v12().readiness[ulb] ?? 0) >= READY_DAYS
