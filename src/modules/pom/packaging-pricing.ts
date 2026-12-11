/**
 * Pricing an order line against a packaging ladder (F6.1 §Price Resolution).
 *
 * Takes "3 cases of product A" and returns a priced line: the pack rate, what
 * that is per bottle, the floor below which the line loses money, and whether
 * the price actually entered sits above or below it.
 *
 * **One rate per tier, not a rate per quantity band.** Ordering 100 cases costs
 * the same per case as ordering one. The volume incentive lives in the ladder
 * instead: a customer wanting a better rate buys a carton. This was a deliberate
 * decision and it is the one place this model departs from the system it was
 * modelled on — see the brief, §4.6.
 *
 * **Derive by default, override explicitly.** A tier with no price of its own is
 * priced at `tier 1 rate x factor`. That means the catalogue can never have a
 * hole, and a case priced at a genuine discount is a visible act of data entry
 * rather than something indistinguishable from arithmetic.
 *
 * Pure: no I/O, no framework imports, no persistence. Everything it needs is in
 * its input, which is what lets it be tested before the tables exist.
 */

import {
  applyPercent,
  compareMoney,
  divideMoney,
  multiplyMoney,
  subtractMoney,
  toMoney,
  type Money,
} from "./money"
import { findRung, type PackagingRung } from "./packaging"

/**
 * Which end of the price structure the floor is anchored to.
 *
 * The reference system was ambiguous about this — its documentation described a
 * margin over cost while its demo showed a discount off MRP. They are opposite
 * anchors: one protects a floor, the other a ceiling. Rather than inherit the
 * ambiguity, all three are supported and the row says which it is, so the
 * commercial decision is recorded per price instead of assumed globally.
 */
export type PriceBasis = "cost_plus_margin" | "mrp_less_discount" | "absolute"

/** A rate attached to one rung of the ladder. */
export interface TierPrice {
  packaging_unit_id: string
  /** Per pack of that unit. */
  rate: Money
  basis: PriceBasis
  /**
   * For `cost_plus_margin`. Accepts a string because the column is a
   * `bigNumber` and round-trips as one — coercing it through `Number` here
   * would throw away the exactness the column exists to preserve.
   */
  margin_pct?: number | string
  /** For `mrp_less_discount`. Exact, for the reason above. */
  discount_pct?: number | string
}

export interface ResolveInput {
  rungs: PackagingRung[]
  prices: TierPrice[]
  /** The unit the customer is buying in. */
  packaging_unit_id: string
  /** How many packs of that unit. */
  quantity: number
  /** Landed cost of one base unit. */
  cost_per_base_unit: Money
  /** Maximum retail price of one base unit; the ceiling the floor may not cross. */
  mrp_per_base_unit: Money
  /** What the operator actually typed, if they overrode the suggestion. */
  entered_rate?: Money
}

/**
 * Why a line could not be priced.
 *
 * **Every one of these fails closed.** A price that is confidently wrong is
 * worse than a visible gap, so nothing here falls back to a guess.
 */
export type ResolutionFailure =
  /** The product is not sold in the requested unit. */
  | "unmapped_unit"
  /** No tier 1 price, so nothing can be derived. */
  | "no_base_price"
  /** The ladder is structurally invalid; validate it first. */
  | "invalid_ladder"

/** Where the line sits against its floor — drives the indicator at order entry. */
export type ProfitabilityBand = "loss" | "below_floor" | "at_floor" | "profit"

export interface ResolvedLine {
  tier: number
  conversion_factor: number
  /** Total base units this line moves. */
  base_quantity: number

  /** The suggested pack rate, before any override. */
  rate: Money
  /** True when nobody set this tier's rate and it came from tier 1. */
  is_derived: boolean
  /** `rate` per base unit — for display and comparison across tiers. */
  base_unit_rate: Money

  /** The floor, per pack. */
  msp: Money
  /** The floor, per base unit. */
  msp_per_base_unit: Money
  /** True when the floor was pulled down to MRP. */
  msp_clamped_to_mrp: boolean

  /** What the line is actually charged at — entered rate if given, else `rate`. */
  effective_rate: Money
  line_total: Money

  band: ProfitabilityBand
  /** Signed distance from the floor, per base unit. Negative is below. */
  margin_per_base_unit: Money
}

/** Rate x quantity, with the pack rate derived when the tier has no price. */
function rateForRung(
  rung: PackagingRung,
  prices: TierPrice[],
  basePrice: TierPrice
): { rate: Money; is_derived: boolean; basis: TierPrice } {
  const own = prices.find(
    (price) => price.packaging_unit_id === rung.packaging_unit_id
  )
  if (own) {
    return { rate: toMoney(own.rate), is_derived: false, basis: own }
  }
  return {
    rate: multiplyMoney(basePrice.rate, rung.conversion_factor),
    is_derived: true,
    // A derived rate inherits how tier 1 was anchored; it is the same commercial
    // decision expressed in a bigger container.
    basis: basePrice,
  }
}

/**
 * The floor, per base unit, for a given basis.
 *
 * `absolute` has no independent floor — the rate *is* the price, so the floor is
 * itself and the line reads "at floor" unless somebody types something lower.
 */
function floorPerBaseUnit(
  basis: TierPrice,
  input: ResolveInput,
  baseUnitRate: Money
): Money {
  switch (basis.basis) {
    case "cost_plus_margin":
      return applyPercent(input.cost_per_base_unit, basis.margin_pct ?? 0)
    case "mrp_less_discount":
      return applyPercent(input.mrp_per_base_unit, -(basis.discount_pct ?? 0))
    case "absolute":
      return baseUnitRate
  }
}

function bandFor(
  effectivePerBaseUnit: Money,
  mspPerBaseUnit: Money,
  cost: Money
): ProfitabilityBand {
  if (compareMoney(effectivePerBaseUnit, cost) < 0) {
    return "loss"
  }
  const againstFloor = compareMoney(effectivePerBaseUnit, mspPerBaseUnit)
  if (againstFloor < 0) {
    return "below_floor"
  }
  return againstFloor === 0 ? "at_floor" : "profit"
}

/**
 * Price one order line.
 *
 * Returns a failure rather than throwing: an unpriceable line is an ordinary
 * outcome the UI has to render, not an exception.
 */
export function resolvePrice(
  input: ResolveInput
): { ok: true; line: ResolvedLine } | { ok: false; failure: ResolutionFailure } {
  const rung = findRung(input.rungs, input.packaging_unit_id)
  if (!rung) {
    return { ok: false, failure: "unmapped_unit" }
  }

  const baseRungEntry = input.rungs.find((candidate) => candidate.tier === 1)
  if (!baseRungEntry || baseRungEntry.conversion_factor !== 1) {
    return { ok: false, failure: "invalid_ladder" }
  }

  const basePrice = input.prices.find(
    (price) => price.packaging_unit_id === baseRungEntry.packaging_unit_id
  )
  if (!basePrice) {
    return { ok: false, failure: "no_base_price" }
  }

  const { rate, is_derived, basis } = rateForRung(rung, input.prices, basePrice)
  const baseUnitRate = divideMoney(rate, rung.conversion_factor)

  // The floor is computed per base unit and then scaled up, so a carton and a
  // bottle of the same goods are held to the same standard.
  let mspPerBaseUnit = floorPerBaseUnit(basis, input, baseUnitRate)

  // The MRP clamp is an invariant, not a warning: a margin-derived price must
  // never exceed the retail ceiling. The reference system files this as a future
  // enhancement, which is how a catalogue ends up quoting above its own MRP.
  const msp_clamped_to_mrp =
    compareMoney(mspPerBaseUnit, input.mrp_per_base_unit) > 0
  if (msp_clamped_to_mrp) {
    mspPerBaseUnit = toMoney(input.mrp_per_base_unit)
  }

  const effective_rate =
    input.entered_rate === undefined ? rate : toMoney(input.entered_rate)
  const effectivePerBaseUnit = divideMoney(
    effective_rate,
    rung.conversion_factor
  )

  return {
    ok: true,
    line: {
      tier: rung.tier,
      conversion_factor: rung.conversion_factor,
      base_quantity: rung.conversion_factor * input.quantity,

      rate,
      is_derived,
      base_unit_rate: baseUnitRate,

      msp: multiplyMoney(mspPerBaseUnit, rung.conversion_factor),
      msp_per_base_unit: mspPerBaseUnit,
      msp_clamped_to_mrp,

      effective_rate,
      line_total: multiplyMoney(effective_rate, input.quantity),

      band: bandFor(
        effectivePerBaseUnit,
        mspPerBaseUnit,
        input.cost_per_base_unit
      ),
      // Signed: negative means the line is below its floor. Reported per base
      // unit because "₹8 above floor" means something different on a carton
      // than on a bottle, and the base unit is the only stable comparison.
      margin_per_base_unit: subtractMoney(effectivePerBaseUnit, mspPerBaseUnit),
    },
  }
}
