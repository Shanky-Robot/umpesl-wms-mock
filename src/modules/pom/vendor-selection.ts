/**
 * Which vendor supplies an item, and why (F5.1 PA-17).
 *
 * Pure, and shared by the engine and the Sourcing screen deliberately. A list of
 * vendors does not tell anyone which one wins — and if the screen explained the
 * choice with different logic from the engine that makes it, the explanation
 * would eventually be a lie.
 *
 * **Exclusions are returned, never filtered away silently.** A buyer who cannot
 * see that a vendor was considered and dropped will assume the mapping is
 * missing and create a duplicate. That is the single most common way a sourcing
 * table rots.
 */

import { compareMoney, type Money } from "./money"

/** A candidate mapping, joined to the vendor it points at. */
export interface SourcingCandidate {
  vendor_item_id: string
  vendor_id: string
  vendor_name: string
  /** `active` | `hold` | `blacklisted` | `pending_approval` … */
  vendor_status: string
  is_active: boolean
  is_preferred: boolean
  priority_rank: number | null
  /** Confidential — absent for principals without `view_financials` (SC-2). */
  /**
   * Exact decimal string, never a number.
   *
   * This is the boundary precision was being lost at: converting a
   * `bigNumber` column to a JS float here meant every downstream figure was
   * already wrong before any arithmetic happened, and `toMoney` later cannot
   * recover digits that were dropped at the door.
   */
  unit_price: Money | null
  /** Item-level override; falls back to the vendor default when null (FR-6). */
  lead_time_days: number | null
  vendor_lead_time_days: number
  /** σ_L in days. Null until enough observations accumulate (PA-10). */
  lead_time_stddev_days: number | null
  lead_time_observation_count: number
  contract_id: string | null
  contract_expires_at: Date | string | null
  /** 0–100. Null until vendor performance is computed (Phase 4). */
  reliability_score: number | null

  /**
   * Order constraints, which belong to the MAPPING rather than the vendor —
   * one supplier rarely has one case size across their catalogue.
   *
   * They take no part in choosing a vendor: rounding and minimums shape the
   * quantity after the choice is made. They travel on the candidate so the
   * planner does not have to look the winning mapping up a second time, which
   * is where the chosen vendor and the applied constraints could drift apart.
   */
  min_order_quantity: number | null
  order_multiple: number | null
  case_pack_size: number | null
}

export type ExclusionReason =
  | "vendor_on_hold"
  | "vendor_blacklisted"
  | "mapping_inactive"
  | "contract_expired"
  | "no_price"

export interface ExcludedCandidate {
  candidate: SourcingCandidate
  reason: ExclusionReason
  /** Human-readable, shown verbatim in the UI. */
  detail: string
}

/** The PA-17 ladder, in order. */
export type DecidingStep =
  | "is_preferred"
  | "reliability"
  | "unit_price"
  | "lead_time"
  | "vendor_id"

export interface SelectionResult {
  chosen: SourcingCandidate | null
  /** Which rung of the ladder decided it. Null when nothing was eligible. */
  deciding_step: DecidingStep | null
  /** Eligible candidates in the order the ladder ranked them. */
  ranked: SourcingCandidate[]
  excluded: ExcludedCandidate[]
  /** Steps that were reached before a winner emerged, for the "Why?" panel. */
  steps_evaluated: DecidingStep[]
}

const LADDER: DecidingStep[] = [
  "is_preferred",
  "reliability",
  "unit_price",
  "lead_time",
  "vendor_id",
]

/** The lead time this mapping actually implies (FR-13). */
export function effectiveLeadTime(candidate: SourcingCandidate): number {
  return candidate.lead_time_days ?? candidate.vendor_lead_time_days
}

/** Whether σ_L is trustworthy yet (PA-10, default minimum 5 observations). */
export function isLeadTimeProven(
  candidate: SourcingCandidate,
  minimumObservations = 5
): boolean {
  return (
    candidate.lead_time_stddev_days != null &&
    candidate.lead_time_observation_count >= minimumObservations
  )
}

/**
 * Why a candidate cannot be used, or null if it can.
 *
 * A missing price disqualifies: an engine cannot assess a minimum order value
 * or a budget ceiling without one, and guessing would be worse than declining.
 * Note this is about the price being ABSENT from the record — not about the
 * caller being unable to see it.
 */
function exclusionFor(
  candidate: SourcingCandidate,
  now: Date
): ExcludedCandidate | null {
  if (!candidate.is_active) {
    return {
      candidate,
      reason: "mapping_inactive",
      detail: "This sourcing mapping is marked inactive",
    }
  }
  if (candidate.vendor_status === "blacklisted") {
    return {
      candidate,
      reason: "vendor_blacklisted",
      detail: `${candidate.vendor_name} is blacklisted`,
    }
  }
  if (candidate.vendor_status === "hold") {
    return {
      candidate,
      reason: "vendor_on_hold",
      detail: `${candidate.vendor_name} is on hold with procurement`,
    }
  }
  if (
    candidate.contract_expires_at &&
    new Date(candidate.contract_expires_at).getTime() < now.getTime()
  ) {
    return {
      candidate,
      reason: "contract_expired",
      detail: `Contract ${candidate.contract_id ?? ""} expired ${new Date(
        candidate.contract_expires_at
      )
        .toISOString()
        .slice(0, 10)}`.trim(),
    }
  }
  if (candidate.unit_price == null) {
    return {
      candidate,
      reason: "no_price",
      detail: "No unit price on the mapping",
    }
  }
  return null
}

/**
 * Compare two eligible candidates at one rung of the ladder.
 *
 * @returns negative if `a` wins, positive if `b` wins, 0 if tied at this rung.
 */
function compareAt(
  step: DecidingStep,
  a: SourcingCandidate,
  b: SourcingCandidate
): number {
  switch (step) {
    case "is_preferred":
      return Number(b.is_preferred) - Number(a.is_preferred)
    case "reliability":
      // Null reliability loses to a scored vendor but ties with another null,
      // so an unscored pair falls through to price rather than ordering by
      // accident.
      return (b.reliability_score ?? -1) - (a.reliability_score ?? -1)
    case "unit_price": {
      // A missing price loses to any real one. It cannot simply be treated as
      // Infinity any more — these are decimal strings, and a mapping with no
      // price is excluded upstream anyway, so this only orders the pathological
      // case where two both lack one.
      if (a.unit_price == null && b.unit_price == null) return 0
      if (a.unit_price == null) return 1
      if (b.unit_price == null) return -1
      // Exact comparison: two prices six decimals apart are genuinely
      // different, and float subtraction can call them equal.
      return compareMoney(a.unit_price, b.unit_price)
    }
    case "lead_time":
      return effectiveLeadTime(a) - effectiveLeadTime(b)
    case "vendor_id":
      // The final tie-break exists so selection is DETERMINISTIC. Two runs on
      // identical data must choose the same vendor, or a suggestion cannot be
      // reproduced and NFR-2 fails.
      return a.vendor_id.localeCompare(b.vendor_id)
  }
}

/**
 * Choose a vendor and report which rung decided it.
 *
 * @param candidates Every mapping for the item, eligible or not.
 * @param now Injected so the function stays pure and contract expiry is testable.
 */
export function selectVendor(
  candidates: SourcingCandidate[],
  now: Date
): SelectionResult {
  const excluded: ExcludedCandidate[] = []
  const eligible: SourcingCandidate[] = []

  for (const candidate of candidates) {
    const exclusion = exclusionFor(candidate, now)
    if (exclusion) {
      excluded.push(exclusion)
    } else {
      eligible.push(candidate)
    }
  }

  if (eligible.length === 0) {
    return {
      chosen: null,
      deciding_step: null,
      ranked: [],
      excluded,
      steps_evaluated: [],
    }
  }

  const ranked = [...eligible].sort((a, b) => {
    for (const step of LADDER) {
      const verdict = compareAt(step, a, b)
      if (verdict !== 0) {
        return verdict
      }
    }
    return 0
  })

  // Which rung actually separated the winner from the runner-up. With a single
  // candidate nothing was compared, so the honest answer is the first rung —
  // it was preferred by default, not by contest.
  const winner = ranked[0]
  const runnerUp = ranked[1]

  let decidingStep: DecidingStep = LADDER[0]
  const stepsEvaluated: DecidingStep[] = []

  if (runnerUp) {
    for (const step of LADDER) {
      stepsEvaluated.push(step)
      if (compareAt(step, winner, runnerUp) !== 0) {
        decidingStep = step
        break
      }
    }
  } else {
    stepsEvaluated.push(LADDER[0])
  }

  return {
    chosen: winner,
    deciding_step: decidingStep,
    ranked,
    excluded,
    steps_evaluated: stepsEvaluated,
  }
}

/** One line of plain English for the "Selection today" strip. */
export function explainSelection(result: SelectionResult): string {
  if (!result.chosen) {
    return result.excluded.length
      ? "No eligible vendor — every mapping is excluded"
      : "No vendor mapped for this item"
  }

  if (result.ranked.length === 1) {
    return `${result.chosen.vendor_name} is the only eligible vendor`
  }

  switch (result.deciding_step) {
    case "is_preferred":
      return `Preferred flag set → chosen before reliability, price and lead time were compared`
    case "reliability":
      return `Highest reliability score → chosen before price and lead time were compared`
    case "unit_price":
      return `Lowest unit price → preferred flag and reliability were level`
    case "lead_time":
      return `Shortest lead time → preferred flag, reliability and price were level`
    case "vendor_id":
      return `Every term was level; chosen by vendor id so the result is reproducible`
    default:
      return `${result.chosen.vendor_name} selected`
  }
}
