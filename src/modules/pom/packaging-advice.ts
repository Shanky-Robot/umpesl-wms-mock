/**
 * Pack-size advice at order entry (F6.1).
 *
 * A customer asks for 30 bottles. The ladder sells bottles at ₹30 and cases of
 * 24 at ₹28 a bottle. Three things are true at once and the operator should see
 * all of them:
 *
 * - **as asked** — 1 case + 6 loose bottles, the loose ones at the bottle rate
 * - **round down** — 1 case, 6 fewer bottles, cheaper
 * - **round up** — 2 cases, 18 more bottles, dearer in total but cheaper per bottle
 *
 * **Nothing here changes the order.** These are offers. The line stays exactly
 * as typed unless somebody chooses otherwise, because the quantity a customer
 * asked for is information, not a rounding error.
 *
 * **Advice is withheld when there is nothing to gain.** If loose units cost the
 * same per bottle as packed ones — which is what happens under derive-by-default
 * until somebody sets a real pack discount — then rounding saves nothing and
 * saying so every time is noise that trains people to dismiss the panel.
 *
 * Pure: no I/O. Prices come from `resolvePrice`, so derivation and the MRP clamp
 * behave identically here and at order entry.
 */

import {
  addMoney,
  compareMoney,
  divideMoney,
  subtractMoney,
  toMoney,
  type Money,
} from "./money"
import { resolvePrice, type TierPrice } from "./packaging-pricing"
import type { PackagingRung } from "./packaging"

/** One line of a make-up: "1 case", "6 bottles". */
export interface PackComponent {
  packaging_unit_id: string
  unit_code: string
  tier: number
  /** How many packs of this unit. */
  packs: number
  conversion_factor: number
  /** Rate per pack. */
  rate: Money
  subtotal: Money
}

export interface PackagingOption {
  kind: "as_asked" | "round_down" | "round_up"
  components: PackComponent[]
  base_quantity: number
  total: Money
  /** What the customer effectively pays per base unit. */
  per_base_unit: Money
  /** Signed difference against `as_asked`. */
  delta_total: Money
  /** Signed difference in goods against `as_asked`. */
  delta_base_quantity: number
}

export interface PackagingAdvice {
  requested_base_quantity: number
  as_asked: PackagingOption
  round_down: PackagingOption | null
  round_up: PackagingOption | null
  /** What the UI should lead with. Null when there is nothing worth saying. */
  recommendation: "round_down" | "round_up" | null
  /** One sentence, ready to show. Empty when there is no recommendation. */
  message: string
  /**
   * What one base unit costs bought loose, and what it costs inside the pack
   * being recommended.
   *
   * The saving is the whole reason to round, and stating only a total hides it:
   * "add ₹376" reads as a cost when it is the price of a better rate. These two
   * figures are what make it a discount rather than an expense.
   */
  loose_per_base_unit: Money
  packed_per_base_unit: Money | null
  base_unit_code: string
}

export interface AdviceInput {
  rungs: PackagingRung[]
  prices: TierPrice[]
  /** In base units — what the customer actually wants. */
  base_quantity: number
  cost_per_base_unit: Money
  mrp_per_base_unit: Money
  /**
   * Prefixed to every figure in `message`. Defaulted rather than required
   * because the sentence is assembled here — a caller cannot insert a symbol
   * into prose after the fact, which is what the first version assumed and got
   * wrong: the panel read "saves 180.00" with no indication of currency.
   */
  currency_symbol?: string
}

/** Largest pack first — the order a greedy make-up consumes them in. */
const descending = (rungs: PackagingRung[]): PackagingRung[] =>
  [...rungs].sort((a, b) => b.conversion_factor - a.conversion_factor)

/**
 * Break a base-unit quantity into whole packs, biggest first.
 *
 * Greedy is correct here rather than merely convenient: ladder factors are
 * nested (a carton holds whole cases, a case whole bottles), so taking as many
 * large packs as possible can never strand a remainder a smaller pack could
 * have covered more cheaply.
 */
function makeUp(
  rungs: PackagingRung[],
  baseQuantity: number
): Array<{ rung: PackagingRung; packs: number }> {
  const out: Array<{ rung: PackagingRung; packs: number }> = []
  let remaining = baseQuantity

  for (const rung of descending(rungs)) {
    const packs = Math.floor(remaining / rung.conversion_factor)
    if (packs > 0) {
      out.push({ rung, packs })
      remaining -= packs * rung.conversion_factor
    }
  }
  return out
}

/** Price a make-up, reusing the same resolution the order line will use. */
function priceOption(
  input: AdviceInput,
  kind: PackagingOption["kind"],
  parts: Array<{ rung: PackagingRung; packs: number }>
): PackagingOption | null {
  const components: PackComponent[] = []
  let total: Money = "0"
  let baseQuantity = 0

  for (const { rung, packs } of parts) {
    const resolved = resolvePrice({
      rungs: input.rungs,
      prices: input.prices,
      packaging_unit_id: rung.packaging_unit_id,
      quantity: packs,
      cost_per_base_unit: input.cost_per_base_unit,
      mrp_per_base_unit: input.mrp_per_base_unit,
    })
    if (!resolved.ok) {
      // A component that cannot be priced makes the whole option meaningless.
      // Returning null drops the offer rather than showing a partial total.
      return null
    }

    components.push({
      packaging_unit_id: rung.packaging_unit_id,
      unit_code: rung.unit_code,
      tier: rung.tier,
      packs,
      conversion_factor: rung.conversion_factor,
      rate: resolved.line.rate,
      subtotal: resolved.line.line_total,
    })
    total = addMoney(total, resolved.line.line_total)
    baseQuantity += rung.conversion_factor * packs
  }

  return {
    kind,
    components,
    base_quantity: baseQuantity,
    total,
    per_base_unit: baseQuantity > 0 ? divideMoney(total, baseQuantity) : "0",
    delta_total: "0",
    delta_base_quantity: 0,
  }
}

const withDelta = (
  option: PackagingOption,
  against: PackagingOption
): PackagingOption => ({
  ...option,
  delta_total: subtractMoney(option.total, against.total),
  delta_base_quantity: option.base_quantity - against.base_quantity,
})

/**
 * Offer whole-pack alternatives to a quantity that does not divide evenly.
 *
 * The recommendation follows how far into the next pack the remainder sits.
 * Past halfway, completing the pack is the better offer — the customer is
 * already most of the way there and the marginal units come at the pack rate.
 * Below halfway, dropping the remainder is the cheaper suggestion.
 *
 * Both remain offers. Rounding down means the customer receives less than they
 * asked for, which is never a decision to make on their behalf.
 */
export function advisePackaging(input: AdviceInput): PackagingAdvice | null {
  const symbol = input.currency_symbol ?? "₹"
  const asAskedParts = makeUp(input.rungs, input.base_quantity)
  const asAsked = priceOption(input, "as_asked", asAskedParts)
  if (!asAsked) {
    return null
  }

  const base = { requested_base_quantity: input.base_quantity, as_asked: asAsked }

  // The smallest rung is what a remainder is left in; the one above it is the
  // pack a remainder could be rounded into.
  const ascending = descending(input.rungs).reverse()
  const smallest = ascending[0]
  const nextUp = ascending[1]
  if (!smallest || !nextUp) {
    return {
      ...base,
      round_down: null,
      round_up: null,
      recommendation: null,
      message: "",
      loose_per_base_unit: "0",
      packed_per_base_unit: null,
      base_unit_code: smallest?.unit_code ?? "",
    }
  }

  const remainder = input.base_quantity % nextUp.conversion_factor
  if (remainder === 0) {
    // Already whole packs — nothing to offer.
    return {
      ...base,
      round_down: null,
      round_up: null,
      recommendation: null,
      message: "",
      loose_per_base_unit: "0",
      packed_per_base_unit: null,
      base_unit_code: smallest.unit_code,
    }
  }

  const downQuantity = input.base_quantity - remainder
  const upQuantity = downQuantity + nextUp.conversion_factor

  const roundDown =
    downQuantity > 0
      ? priceOption(input, "round_down", makeUp(input.rungs, downQuantity))
      : null
  const roundUp = priceOption(input, "round_up", makeUp(input.rungs, upQuantity))

  // Is there anything to gain? Compare what a loose unit costs against what the
  // same unit costs inside a pack. Equal means rounding is economically neutral
  // and the advice is noise.
  const loose = resolvePrice({
    rungs: input.rungs,
    prices: input.prices,
    packaging_unit_id: smallest.packaging_unit_id,
    quantity: 1,
    cost_per_base_unit: input.cost_per_base_unit,
    mrp_per_base_unit: input.mrp_per_base_unit,
  })
  const packed = resolvePrice({
    rungs: input.rungs,
    prices: input.prices,
    packaging_unit_id: nextUp.packaging_unit_id,
    quantity: 1,
    cost_per_base_unit: input.cost_per_base_unit,
    mrp_per_base_unit: input.mrp_per_base_unit,
  })
  const worthSaying =
    loose.ok &&
    packed.ok &&
    compareMoney(loose.line.base_unit_rate, packed.line.base_unit_rate) > 0

  const down = roundDown ? withDelta(roundDown, asAsked) : null
  const up = roundUp ? withDelta(roundUp, asAsked) : null

  if (!worthSaying || (!down && !up)) {
    return {
      ...base,
      round_down: down,
      round_up: up,
      recommendation: null,
      message: "",
      loose_per_base_unit: loose.ok ? loose.line.base_unit_rate : "0",
      packed_per_base_unit: packed.ok ? packed.line.base_unit_rate : null,
      base_unit_code: smallest.unit_code,
    }
  }

  const pastHalfway = remainder * 2 >= nextUp.conversion_factor
  const recommendation: "round_down" | "round_up" =
    pastHalfway && up ? "round_up" : down ? "round_down" : "round_up"

  return {
    ...base,
    round_down: down,
    round_up: up,
    recommendation,
    message: adviceMessage(recommendation, {
      remainder,
      smallest,
      nextUp,
      asAsked,
      down,
      up,
      symbol,
      loosePerUnit: loose.ok ? loose.line.base_unit_rate : null,
    }),
    loose_per_base_unit: loose.ok ? loose.line.base_unit_rate : "0",
    packed_per_base_unit: packed.ok ? packed.line.base_unit_rate : null,
    base_unit_code: smallest.unit_code,
  }
}

/**
 * The sentence the operator reads.
 *
 * Written in units and money, never percentages — "6 bottles at ₹30" is
 * checkable against the line in front of them; "18% above the pack rate" is not.
 */
function adviceMessage(
  recommendation: "round_down" | "round_up",
  parts: {
    remainder: number
    smallest: PackagingRung
    nextUp: PackagingRung
    asAsked: PackagingOption
    down: PackagingOption | null
    up: PackagingOption | null
    symbol: string
    loosePerUnit: Money | null
  }
): string {
  const { remainder, smallest, nextUp, down, up, symbol, loosePerUnit } = parts
  const looseUnit = smallest.unit_code.toLowerCase()
  const packUnit = nextUp.unit_code.toLowerCase()
  const loose = `${remainder} loose ${looseUnit}${remainder === 1 ? "" : "s"}`
  const at = (value: Money) => `${money(value, symbol)} per ${looseUnit}`
  // Named so the sentence can say what is being compared. Without it "at ₹28.00
  // per bottle" is a number with nothing to be better than.
  const versus = loosePerUnit ? ` instead of ${at(loosePerUnit)}` : ""

  if (recommendation === "round_up" && up) {
    const packs = up.base_quantity / nextUp.conversion_factor
    return (
      `${loose} at the ${looseUnit} rate. ` +
      `Adding ${up.delta_base_quantity} more makes it ${packs} ` +
      `${packUnit}${packs === 1 ? "" : "s"} ` +
      `for ${money(up.delta_total, symbol)} more — ${at(up.per_base_unit)}` +
      `${versus}.`
    )
  }

  if (down) {
    return (
      `${loose} at the ${looseUnit} rate. ` +
      `Dropping ${remainder} saves ${money(negate(down.delta_total), symbol)} — ` +
      `${at(down.per_base_unit)}${versus}.`
    )
  }
  return ""
}

/** Two decimals, with the symbol, because this goes straight into a sentence. */
const money = (value: Money, symbol = "₹"): string => {
  const exact = toMoney(value)
  const negative = exact.startsWith("-")
  const [whole, fraction = ""] = (negative ? exact.slice(1) : exact).split(".")
  return `${negative ? "-" : ""}${symbol}${whole}.${(fraction + "00").slice(0, 2)}`
}

const negate = (value: Money): Money => subtractMoney("0", value)

/**
 * A tier's rate expressed three ways: per pack, per pack of the tier below, and
 * per base unit.
 *
 * **Computed rather than stored.** A stored per-previous-unit figure is a second
 * copy of a fact the factor and rate already carry, and the two drift the moment
 * either changes — which is the failure this whole feature exists to avoid. The
 * arithmetic is two divisions on numbers already in memory; there is nothing to
 * save by persisting it.
 */
export interface TierRateBreakdown {
  packaging_unit_id: string
  unit_code: string
  tier: number
  conversion_factor: number
  /** Rate for one pack of this unit. */
  per_pack: Money
  /** The same rate expressed per pack of the tier below, or null at tier 1. */
  per_previous_unit: Money | null
  previous_unit_code: string | null
  /** The same rate expressed per base unit. */
  per_base_unit: Money
}

export function tierBreakdown(
  rungs: PackagingRung[],
  prices: TierPrice[],
  context: { cost_per_base_unit: Money; mrp_per_base_unit: Money }
): TierRateBreakdown[] {
  const ordered = [...rungs].sort(
    (a, b) => a.conversion_factor - b.conversion_factor
  )

  return ordered.flatMap((rung, index) => {
    const resolved = resolvePrice({
      rungs,
      prices,
      packaging_unit_id: rung.packaging_unit_id,
      quantity: 1,
      ...context,
    })
    if (!resolved.ok) {
      return []
    }

    const previous = index > 0 ? ordered[index - 1] : null
    // How many of the tier below fit in this one — the "4 cases to a carton"
    // figure, derived rather than stored so it cannot disagree with the factors.
    const perPrevious = previous
      ? divideMoney(
          resolved.line.rate,
          rung.conversion_factor / previous.conversion_factor
        )
      : null

    return [
      {
        packaging_unit_id: rung.packaging_unit_id,
        unit_code: rung.unit_code,
        tier: rung.tier,
        conversion_factor: rung.conversion_factor,
        per_pack: resolved.line.rate,
        per_previous_unit: perPrevious,
        previous_unit_code: previous?.unit_code ?? null,
        per_base_unit: resolved.line.base_unit_rate,
      },
    ]
  })
}
