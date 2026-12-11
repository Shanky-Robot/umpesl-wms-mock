/**
 * Choosing a vendor price band (design note: dev-docs/design/tiered-vendor-pricing.md).
 *
 * A vendor may price by quantity — 10 bottles at ₹38, 1,000 at ₹36 — and a
 * larger band may carry a longer lead time because the volume is not held
 * locally.
 *
 * **The awkward part is the cycle.** Quantity decides the band, the band decides
 * the lead time, the lead time decides the protection period, and that decides
 * the quantity. Rather than iterate to a fixed point — which produces a number
 * whose only explanation is "it converged" — each band is planned independently
 * and the results are compared. Every candidate can then be shown with its own
 * figures, which is the same reason the constraint pipeline records each step.
 *
 * **This is the first place the engine may buy more than demand requires.**
 * Every quantity until now has been demand-driven. Upgrading to a cheaper band
 * is a working-capital decision, so it is bounded rather than left to arithmetic:
 * the extra stock must be consumed inside a horizon a person can sanity-check.
 */

import { compareMoney, multiplyMoney, toMoney, type Money } from "./money"

/**
 * Most days of cover an upgrade may buy.
 *
 * A cruder rule than a holding-cost model, and deliberately so. A proper one
 * needs a cost-of-capital rate, a storage cost and a wastage probability —
 * three figures nobody has agreed, each of which would be invented. "We bought
 * sixty days' worth because it was cheaper" is a sentence a buyer can accept or
 * reject; "the optimiser said so" is not.
 */
export const MAX_UPGRADE_COVER_DAYS = 60

export interface PriceTier {
  /** Inclusive lower bound of the band. */
  min_quantity: number
  unit_price: Money
  /** Null inherits the mapping's lead time, then the vendor's. */
  lead_time_days: number | null
}

export interface TierCandidate {
  tier: PriceTier
  /** The quantity planning produced USING this tier's lead time. */
  quantity: number
  lead_time_days: number
}

export type TierRejection =
  | "below_band"
  | "exceeds_cover_horizon"
  | "breaches_shelf_life"
  | "breaches_capacity"
  | "not_cheaper"

export interface TierAssessment {
  candidate: TierCandidate
  total_cost: Money
  /** Days of demand this quantity covers — the sanity check on an upgrade. */
  cover_days: number
  rejected: TierRejection | null
}

export interface TierChoice {
  chosen: TierCandidate | null
  /** Every band considered, in band order, with its verdict. */
  assessed: TierAssessment[]
}

export interface TierSelectionInput {
  candidates: TierCandidate[]
  mean_daily_demand: number
  /** Most that can be sold before expiry. Null for shelf-stable items. */
  shelf_life_cap: number | null
  capacity_cap: number | null
  max_upgrade_cover_days?: number
}

/**
 * Pick the band to buy at.
 *
 * The baseline is the lowest band whose own quantity qualifies for it — what
 * the engine would have ordered with no tiers at all. Anything above that is an
 * upgrade and must earn its place.
 */
export function selectPriceTier(input: TierSelectionInput): TierChoice {
  const horizon = input.max_upgrade_cover_days ?? MAX_UPGRADE_COVER_DAYS

  // Band order, so the assessment reads the way the price list does.
  const ordered = [...input.candidates].sort(
    (a, b) => a.tier.min_quantity - b.tier.min_quantity
  )

  const assessed: TierAssessment[] = ordered.map((candidate) => {
    const totalCost = multiplyMoney(candidate.tier.unit_price, candidate.quantity)
    const coverDays =
      input.mean_daily_demand > 0
        ? candidate.quantity / input.mean_daily_demand
        : Number.POSITIVE_INFINITY

    // Self-consistency first. Planning at this band's lead time may produce a
    // quantity that does not reach the band — rounding up to qualify IS the
    // buy-more decision, and it must not happen invisibly here.
    if (candidate.quantity < candidate.tier.min_quantity) {
      return { candidate, total_cost: totalCost, cover_days: coverDays, rejected: "below_band" }
    }

    return { candidate, total_cost: totalCost, cover_days: coverDays, rejected: null }
  })

  const viable = assessed.filter((entry) => entry.rejected === null)
  if (viable.length === 0) {
    return { chosen: null, assessed }
  }

  // The baseline: the smallest self-consistent band. This is what would have
  // been ordered without tiers, so it is what an upgrade is measured against.
  const baseline = viable[0]

  let best = baseline

  for (const entry of viable.slice(1)) {
    // Bound the upgrade before pricing it. An item that would sit for a year is
    // not made acceptable by being cheap.
    if (entry.cover_days > horizon) {
      entry.rejected = "exceeds_cover_horizon"
      continue
    }
    if (
      input.shelf_life_cap != null &&
      entry.candidate.quantity > input.shelf_life_cap
    ) {
      entry.rejected = "breaches_shelf_life"
      continue
    }
    if (input.capacity_cap != null && entry.candidate.quantity > input.capacity_cap) {
      entry.rejected = "breaches_capacity"
      continue
    }

    // Cheaper per unit than the band we would otherwise buy at — compared per
    // unit, not per basket, because the basket is larger by construction and
    // would always look worse.
    if (compareMoney(entry.candidate.tier.unit_price, best.candidate.tier.unit_price) < 0) {
      best = entry
    } else {
      entry.rejected = "not_cheaper"
    }
  }

  return { chosen: best.candidate, assessed }
}

/** One line for the "Why this quantity?" panel. */
export function explainTierChoice(choice: TierChoice): string {
  if (!choice.chosen) {
    return "No price band matched the quantity needed."
  }

  const chosenEntry = choice.assessed.find(
    (entry) => entry.candidate === choice.chosen
  )
  const upgrades = choice.assessed.filter((entry) => entry.rejected !== null)

  const base = `Buying ${choice.chosen.quantity} at ${toMoney(
    choice.chosen.tier.unit_price
  )} each${
    chosenEntry ? ` — about ${Math.round(chosenEntry.cover_days)} days of cover` : ""
  }.`

  if (upgrades.length === 0) {
    return base
  }

  const rejectionText: Record<TierRejection, string> = {
    below_band: "the quantity needed does not reach it",
    exceeds_cover_horizon: "it would buy more cover than we allow",
    breaches_shelf_life: "the goods would expire first",
    breaches_capacity: "there is nowhere to put it",
    not_cheaper: "it is not actually cheaper",
  }

  return `${base} Larger bands were rejected: ${upgrades
    .map(
      (entry) =>
        `${entry.candidate.tier.min_quantity}+ (${rejectionText[entry.rejected as TierRejection]})`
    )
    .join("; ")}.`
}
