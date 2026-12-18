// PRD v2.4.1 16.4 formulas used by Analytics (BA prompt "Reports and Analytics v1.7", §11.1). Pure functions, no data.
// Unit tests: tests/scripts/formulas-v17.cjs checks each one against the PRD worked example.
// A function returns null where the PRD says the figure is "not computed" (never 0).

const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d

/** F-01 IWA balance: NRW = SIV − BAC; NRW % = NRW / SIV × 100. SIV = 0 → not computed ("no supply"). */
export function f01(siv: number | null, bac: number | null) {
  if (siv == null || bac == null) return null
  if (siv <= 0) return { nrw: null, pct: null, note: 'NRW % not computed – no supply' }
  const nrw = siv - bac; return { nrw: r(nrw), pct: r(nrw / siv * 100), note: '' }
}
/** F-04 completeness: C = reported / active × 100; valid when C ≥ C_min (90 %). */
export function f04(reported: number, active: number, cMin = 90) {
  if (!active) return null; const c = r(reported / active * 100); return { c, valid: c >= cMin, toEstimate: active - reported }
}
/** F-06 NRW per connection (L/conn/day) and per km of mains (m³/km/day). */
export function f06(nrw: number, conns: number, km: number | null) {
  return { perConn: conns > 0 ? r(nrw * 1000 / conns) : null, perKm: km && km > 0 ? r(nrw / km) : null }
}
/** F-07 LPCD: Pop = connections × persons (5); supply and consumption per person. */
export function f07(siv: number, bac: number, conns: number, persons = 5, pop?: number) {
  const P = pop || conns * persons; if (!P) return null; return { pop: P, supply: r(siv * 1000 / P), consumption: r(bac * 1000 / P) }
}
/** F-10 loss cost: NRW (kL) × rate (₹/kL). No rate → null ("rate not set"), never ₹0; negative NRW → null. */
export function f10(nrwKl: number, rate: number | null | undefined) { return rate == null || nrwKl < 0 ? null : r(nrwKl * rate) }
/** F-11 MNF: lowest rolling 60-min mean in the night window; per connection in L/conn/h. */
export function f11(rolling60: number[], conns: number) {
  if (!rolling60.length) return null; const mnf = Math.min(...rolling60); return { mnf, perConn: conns ? r(mnf * 1000 / conns) : null }
}
/** F-12 net night flow: MNF − (N_c × q_ln / 1000 + Q_exc). Below 0 → 0 with a flag. */
export function f12(mnf: number, conns: number, qln = 5, qexc = 0) {
  const v = mnf - (conns * qln / 1000 + qexc); return { nnf: r(Math.max(0, v), 3), flag: v < 0 ? 'night use exceeds MNF' : '' }
}
/** F-13 night-flow leakage per day (NNF × hour-day factor, 20 h by default). */
export const f13 = (nnf: number, hdf = 20) => r(nnf * hdf, 1)
/** F-39 specific energy SEC = E / V; rule when SEC > SEC_30 × (1 + s/100). */
export function f39(kwh: number, m3: number, sec30?: number, s = 20) {
  if (!m3) return null; const sec = r(kwh / m3, 4); return { sec, above: sec30 ? r((sec / sec30 - 1) * 100, 1) : null, rule: !!sec30 && sec > sec30 * (1 + s / 100) }
}
/** F-40 energy cost per kL = SEC × tariff; per day = E × tariff. No tariff → null. */
export function f40(sec: number, tariff: number | null | undefined, kwh?: number) {
  if (tariff == null) return null; return { perKl: r(sec * tariff, 3), perDay: kwh != null ? r(kwh * tariff) : null }
}
/** F-43 water-quality compliance per parameter and overall. */
export function f43(rows: { ok: number; valid: number }[]) {
  const ok = rows.reduce((a, b) => a + b.ok, 0), valid = rows.reduce((a, b) => a + b.valid, 0)
  return { per: rows.map(x => x.valid ? r(x.ok / x.valid * 100) : null), overall: valid ? r(ok / valid * 100) : null }
}
/** F-44 complaint SLA % and mean time to resolve. */
export function f44(closed: number, inSla: number, totalHours: number) { return closed ? { sla: r(inSla / closed * 100), mttr: r(totalHours / closed) } : null }
/** F-48 supply continuity: hours with pressure ≥ P_on, as h/day and %. */
export function f48(minutesOn: number) { const h = r(minutesOn / 60, 1); return { hours: h, cont: r(h / 24 * 100) } }
/** F-49 pressure compliance: share of supply time at or above P_term (21 m). H_sup = 0 → not computed. */
export function f49(minutesAbove: number, supplyMinutes: number) { return supplyMinutes ? r(minutesAbove / supplyMinutes * 100) : null }
/** F-50 forecast: same-weekday mean × level ratio; MAPE over actual/forecast pairs. */
export function f50Forecast(sameWeekday: number[], last7: number, profile7: number) {
  const mean = sameWeekday.reduce((a, b) => a + b, 0) / sameWeekday.length; const ratio = last7 / profile7; return { mean, ratio: r(ratio, 4), forecast: Math.round(mean * ratio) }
}
export function f50Mape(pairs: [number, number][]) { if (!pairs.length) return null; return r(pairs.reduce((a, [A, F]) => a + Math.abs(A - F) / A, 0) / pairs.length * 100) }
