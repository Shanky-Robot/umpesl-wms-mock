// IWA standard water balance (BA prompt v1.3 §4, M5-01 / M5-05). Pure functions: the same code feeds the page, the
// compact card on the DMA balance screen and the M8 Leakage and NRW audit report.
//   F-01  SIV = system input volume (DMA inlet meters, valid days only)
//   BAC   billed authorised consumption (consumer meters, billed)
//   UAC   unbilled authorised consumption (flushing, fire, ULB buildings – logged volumes)
//   NRW   = SIV − BAC   (= UAC + apparent losses + real losses)
//   F-08  apparent losses = u_MU × metered consumption + u_UC × SIV   (u_MU 2 %, u_UC 0.25 %, CA-14 defaults)
//         real losses = SIV − BAC − UAC − apparent losses
//   F-13  cross-check: real losses from the balance vs real losses from night flow (MNF); differ by > 25 % → flag
//   ILI   = CARL / UARL, only where IWA says it is valid (≥ 3,000 connections, ≥ 25 m average pressure, data complete)
// Worked example (prompt §4): SIV 1,046.0, BAC 781.20, UAC 4.00 → AL 18.24, RL 242.56.

export const U_MU = 0.02
export const U_UC = 0.0025
export const CROSS_CHECK = 0.25
export const REPORTING_MIN = 90
export const ILI_MIN_CONNECTIONS = 3000
export const ILI_MIN_PRESSURE = 25

export type IwaFlag = 'estimate' | 'indicative' | 'awaiting' | 'not_measurable' | 'cross_check'
export const FLAG_TEXT: Record<IwaFlag, string> = {
  estimate: 'Estimate', indicative: 'Indicative (< 90 % of meters reporting)', awaiting: 'Awaiting meter data', not_measurable: 'Not measurable', cross_check: 'F-13 cross-check: differs > 25 % from night-flow estimate',
}

export interface IwaInput {
  siv: number | null; bac: number | null; uac: number; metered: number | null; reporting_pct: number
  /** Real losses from night flow (MNF method) for the same period, for F-13. */
  rl_mnf?: number | null
  /** Why the balance cannot be computed (e.g. connections not assigned to the DMA). */
  awaiting?: string; not_measurable?: string
  ili?: { connections: number; mains_km: number; pressure_m: number; days: number } | null
}
export interface IwaBox {
  key: string; label: string; col: 1 | 2 | 3 | 4 | 5; value: number | null; pct: number | null; flags: IwaFlag[]
  formula: string; group: 'input' | 'authorised' | 'losses' | 'revenue' | 'nrw'
  /** Not split in Phase 1: shown hatched, value included in the parent. */
  notSplit?: string
}
export interface IwaResult { boxes: IwaBox[]; nrw: number | null; nrw_pct: number | null; al: number | null; rl: number | null; ili: { value: number | null; note: string }; flags: IwaFlag[] }

const r2 = (v: number) => Math.round(v * 100) / 100

export function iwaBalance(i: IwaInput): IwaResult {
  const blocked = i.awaiting ? 'awaiting' as const : i.not_measurable ? 'not_measurable' as const : i.siv === null || i.bac === null ? 'awaiting' as const : null
  const siv = blocked ? null : i.siv!, bac = blocked ? null : i.bac!
  const uac = blocked ? null : i.uac
  const metered = blocked ? null : (i.metered ?? i.bac!)
  const uc = siv === null ? null : r2(U_UC * siv)
  const mi = metered === null ? null : r2(U_MU * metered)
  const al = uc === null || mi === null ? null : r2(uc + mi)
  const auth = bac === null || uac === null ? null : r2(bac + uac)
  const wl = siv === null || auth === null ? null : r2(siv - auth)
  const rl = wl === null || al === null ? null : r2(wl - al)
  const nrw = siv === null || bac === null ? null : r2(siv - bac)
  const pct = (v: number | null) => v === null || !siv ? null : r2(v / siv * 100)
  const ind: IwaFlag[] = !blocked && i.reporting_pct < REPORTING_MIN ? ['indicative'] : []
  const base: IwaFlag[] = blocked ? [blocked] : []
  const cross = rl !== null && i.rl_mnf != null && rl > 0 && Math.abs(i.rl_mnf - rl) / rl > CROSS_CHECK
  const B = (key: string, label: string, col: IwaBox['col'], group: IwaBox['group'], value: number | null, formula: string, flags: IwaFlag[] = [], notSplit?: string): IwaBox =>
    ({ key, label, col, group, value: notSplit ? null : value, pct: notSplit ? null : pct(value), flags: notSplit ? [] : blocked ? base : [...base, ...flags], formula, notSplit })
  const boxes: IwaBox[] = [
    B('siv', 'System input volume', 1, 'input', siv, 'F-01: sum of DMA inlet meter volumes over valid days'),
    B('auth', 'Authorised consumption', 2, 'authorised', auth, 'BAC + UAC', ind),
    B('wl', 'Water losses', 2, 'losses', wl, 'SIV − authorised consumption', ind),
    B('bac', 'Billed authorised consumption', 3, 'authorised', bac, 'Billed consumer meter volumes', ind),
    B('uac', 'Unbilled authorised consumption', 3, 'authorised', uac, 'Logged unbilled uses (flushing, fire, ULB buildings)'),
    B('al', 'Apparent losses', 3, 'losses', al, `F-08: ${U_MU * 100} % × metered consumption + ${U_UC * 100} % × SIV`, ['estimate', ...ind]),
    B('rl', 'Real losses', 3, 'losses', rl, 'SIV − BAC − UAC − apparent losses', [...ind, ...(cross ? ['cross_check' as IwaFlag] : [])]),
    B('bmc', 'Billed metered consumption', 4, 'authorised', bac, 'All pilot connections are metered', ind),
    B('buc', 'Billed unmetered consumption', 4, 'authorised', null, '', [], 'Billed authorised consumption'),
    B('umc', 'Unbilled metered consumption', 4, 'authorised', null, '', [], 'Unbilled authorised consumption'),
    B('uuc', 'Unbilled unmetered consumption', 4, 'authorised', null, '', [], 'Unbilled authorised consumption'),
    B('uc', 'Unauthorised consumption', 4, 'losses', uc, `u_UC ${U_UC * 100} % × SIV (F-08)`, ['estimate']),
    B('mi', 'Customer metering inaccuracies', 4, 'losses', mi, `u_MU ${U_MU * 100} % × metered consumption (F-08)`, ['estimate', ...ind]),
    B('lm', 'Leakage on mains', 4, 'losses', null, '', [], 'Real losses'),
    B('ls', 'Leakage on service connections', 4, 'losses', null, '', [], 'Real losses'),
    B('lo', 'Leakage and overflows at storage', 4, 'losses', null, '', [], 'Real losses'),
    B('rw', 'Revenue water', 5, 'revenue', bac, 'Billed authorised consumption', ind),
    B('nrw', 'Non-revenue water', 5, 'nrw', nrw, 'SIV − BAC (= UAC + apparent + real losses)', ind),
  ]
  // ILI only where valid (IWA: small systems and low pressures give misleading ILI).
  let ili: IwaResult['ili'] = { value: null, note: 'Not measurable: network length, connections and pressure not all known' }
  if (i.ili && rl !== null) {
    const { connections: nc, mains_km: lm, pressure_m: p, days } = i.ili
    if (nc < ILI_MIN_CONNECTIONS) ili = { value: null, note: `Not valid: ${nc.toLocaleString('en-IN')} connections (IWA needs ≥ ${ILI_MIN_CONNECTIONS.toLocaleString('en-IN')})` }
    else if (p < ILI_MIN_PRESSURE) ili = { value: null, note: `Not valid: average pressure ${p} m (IWA needs ≥ ${ILI_MIN_PRESSURE} m)` }
    else { const uarl = (18 * lm + 0.8 * nc) * p / 1000 * days; ili = { value: r2(rl / uarl), note: `CARL ${rl} m³ ÷ UARL ${r2(uarl)} m³` } }
  }
  const flags = [...new Set(boxes.flatMap(b => b.flags))]
  return { boxes, nrw, nrw_pct: pct(nrw), al, rl, ili, flags }
}
