/**
 * The demand interface (F5.1 §Demand interface, FR-1).
 *
 * **The single most important boundary in this feature.** Everything downstream
 * depends on one function, and only that function changes when F5.2's forecast
 * lands. It is specified here rather than inferred later precisely so that swap
 * is not a rewrite.
 *
 * The types live in their own file, separate from the implementation, so the
 * replacement can be written against the contract without reading the trailing
 * average that currently backs it.
 */

import type { DemandSourceValue } from "./models/item-daily-demand"

/**
 * What the engine gets. Mean and dispersion, never a bare number — the buffer
 * calculation needs both, and a mean alone cannot size a buffer defensibly.
 */
export interface DemandSignal {
  /** d̄ — mean daily units over the window. */
  mean_daily_units: number
  /** σ_d — standard deviation of DAILY units. Feeds safety stock directly. */
  std_dev_daily_units: number
  /**
   * Days of usable history behind the estimate, after exclusions.
   *
   * Distinct from the window width: a 30-day window holding three days of data
   * has a sample of three, and dividing by 30 would report a tenth of the true
   * rate (F4.1 correction I-5).
   */
  sample_days: number
  /** Which signal this came from. A degraded input must be visibly degraded. */
  source: DemandSourceValue | "none"
  /**
   * Whether the sample cleared the configured minimum.
   *
   * False means the engine must fall back rather than trust this — it never
   * treats sparse data as reliable (PA-4).
   */
  is_reliable: boolean
  /** Days dropped from the window, and why. Surfaced on the suggestion (FR-5). */
  excluded_days: number
}

export interface DemandQuery {
  inventory_item_id: string
  /** A warehouse: the provider sums its stores. */
  location_id: string
  from_date: Date
  to_date: Date
}

/**
 * The contract F5.2 will implement.
 *
 * Deliberately narrow. Anything richer than mean, dispersion and provenance —
 * seasonality, weather, promotions as features — belongs behind this boundary,
 * not in front of it. Widening the return type is how a forecasting concern
 * leaks into a purchasing engine.
 */
export interface DemandProvider {
  getDemand(query: DemandQuery): Promise<DemandSignal>
  /** Batched form. A run evaluates thousands of candidates (NFR-3). */
  getDemandBatch(queries: DemandQuery[]): Promise<Map<string, DemandSignal>>
}

/** Key for the batch map: one item at one location. */
export function demandKey(itemId: string, locationId: string): string {
  return `${itemId}:${locationId}`
}

/** Below this many usable days, the signal is not trusted (PA-4). */
export const MIN_SAMPLE_DAYS = 14

/** An empty signal. Explicitly not zero demand — see `is_reliable`. */
export const NO_DEMAND_SIGNAL: DemandSignal = {
  mean_daily_units: 0,
  std_dev_daily_units: 0,
  sample_days: 0,
  source: "none",
  is_reliable: false,
  excluded_days: 0,
}
