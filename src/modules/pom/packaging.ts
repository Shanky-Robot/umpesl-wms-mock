/**
 * A product's packaging ladder (F6.1 §Database Schema).
 *
 * A product is sold in an ordered set of containers — bottle, case, carton —
 * and the ladder records how many of the smallest each larger one holds. Tier 1
 * is always the base unit: the thing stock is counted in and every factor is
 * measured against.
 *
 * **Why the tier rank lives per product rather than on the unit master.** A case
 * is Tier 2 for a product also sold loose, and Tier 1 for a product never sold
 * loose. A global rank would leave the second product with an empty Tier 1 and
 * nothing to value its stock in.
 *
 * **Why factors are not chained.** A carton is 96 bottles, not "4 cases". Chained
 * factors accumulate rounding error, and — worse — a later change to case size
 * would silently rewrite what a carton means.
 *
 * This module is pure: no I/O, no framework imports. It is the half of the
 * feature that can be tested before any table exists.
 */

/** One rung of the ladder — a unit this product is sold in. */
export interface PackagingRung {
  packaging_unit_id: string
  /** For messages; the id is what identifies the rung. */
  unit_code: string
  /** 1..N. Tier 1 is the base unit. */
  tier: number
  /** How many base units this rung holds. Always relative to tier 1. */
  conversion_factor: number
}

/**
 * The four structural rules a ladder must satisfy.
 *
 * I1, I2 and I4 are structural — the admin UI prevents them by assigning tier
 * numbers and filtering the unit dropdown, so they should only ever fail on a
 * direct API call. **I3 is the one that catches a plausible human error**: a
 * carton entered as 12 when the case is 24. Nothing about that looks wrong on
 * screen, and it prices every carton wrong until somebody notices the money.
 */
export type LadderInvariant = "I1" | "I2" | "I3" | "I4"

export interface LadderViolation {
  invariant: LadderInvariant
  /** Written for a person, naming the units and numbers involved. */
  message: string
  /** The rung at fault, where one can be singled out. */
  packaging_unit_id: string | null
}

/**
 * Check a ladder, returning every violation rather than the first.
 *
 * Returning all of them lets the UI mark several fields at once; stopping at the
 * first turns fixing a pasted-in ladder into a guessing game.
 */
export function validateLadder(rungs: PackagingRung[]): LadderViolation[] {
  const violations: LadderViolation[] = []

  // I4 first: with a duplicated unit the other checks describe a ladder that
  // cannot exist, and their messages would be confusing.
  const seen = new Map<string, PackagingRung>()
  for (const rung of rungs) {
    const previous = seen.get(rung.packaging_unit_id)
    if (previous) {
      violations.push({
        invariant: "I4",
        message: `${rung.unit_code} is already on this ladder at tier ${previous.tier}.`,
        packaging_unit_id: rung.packaging_unit_id,
      })
      continue
    }
    seen.set(rung.packaging_unit_id, rung)
  }

  const base = rungs.filter((rung) => rung.tier === 1)
  if (base.length === 0) {
    violations.push({
      invariant: "I1",
      message:
        "This ladder has no tier 1. Tier 1 is the base unit — the unit stock is counted in.",
      packaging_unit_id: null,
    })
  }
  if (base.length > 1) {
    violations.push({
      invariant: "I1",
      message: `Only one unit can be tier 1. Found ${base
        .map((rung) => rung.unit_code)
        .join(" and ")}.`,
      packaging_unit_id: null,
    })
  }
  for (const rung of base) {
    if (rung.conversion_factor !== 1) {
      violations.push({
        invariant: "I1",
        message: `Tier 1 must be × 1. ${rung.unit_code} is × ${rung.conversion_factor}.`,
        packaging_unit_id: rung.packaging_unit_id,
      })
    }
  }

  // I2 — contiguous from 1. A gap breaks the "add the next tier" flow and means
  // a rung has no tier directly below it to be larger than.
  const tiers = [...new Set(rungs.map((rung) => rung.tier))].sort((a, b) => a - b)
  for (let expected = 1; expected <= tiers.length; expected++) {
    if (tiers[expected - 1] !== expected) {
      violations.push({
        invariant: "I2",
        message: `Tiers must run in sequence — tier ${expected} is missing.`,
        packaging_unit_id: null,
      })
      break
    }
  }

  // I3 — every rung must be bigger than everything below it. Comparing against
  // the largest of the tier below (rather than the smallest) is what makes a
  // tier holding two units — Box × 12 and Case × 24 — behave sensibly.
  for (const tier of tiers) {
    if (tier === 1) {
      continue
    }
    const below = rungs.filter((rung) => rung.tier === tier - 1)
    if (below.length === 0) {
      continue // already reported as I2
    }
    const largestBelow = below.reduce((biggest, rung) =>
      rung.conversion_factor > biggest.conversion_factor ? rung : biggest
    )

    for (const rung of rungs.filter((candidate) => candidate.tier === tier)) {
      if (rung.conversion_factor <= largestBelow.conversion_factor) {
        violations.push({
          invariant: "I3",
          message:
            `A ${rung.unit_code.toLowerCase()} (× ${rung.conversion_factor}) can't be ` +
            `smaller than a ${largestBelow.unit_code.toLowerCase()} ` +
            `(× ${largestBelow.conversion_factor}).`,
          packaging_unit_id: rung.packaging_unit_id,
        })
      }
    }
  }

  return violations
}

/** The base unit, or null on a ladder that has not been validated. */
export function baseRung(rungs: PackagingRung[]): PackagingRung | null {
  return rungs.find((rung) => rung.tier === 1 && rung.conversion_factor === 1) ?? null
}

/** The rung for a unit, or null when the product is not sold in it. */
export function findRung(
  rungs: PackagingRung[],
  packagingUnitId: string
): PackagingRung | null {
  return rungs.find((rung) => rung.packaging_unit_id === packagingUnitId) ?? null
}

/** Units available at a tier — what the slab editor's dropdown offers. */
export function rungsAtTier(rungs: PackagingRung[], tier: number): PackagingRung[] {
  return rungs
    .filter((rung) => rung.tier === tier)
    .sort((a, b) => a.conversion_factor - b.conversion_factor)
}

/** How many base units `packs` of this rung come to. */
export function toBaseQuantity(rung: PackagingRung, packs: number): number {
  return rung.conversion_factor * packs
}

/** One term of a quantity read aloud — "10 cases", "6 bottles". */
export interface QuantityPart {
  packs: number
  unit_code: string
  conversion_factor: number
}

export interface QuantityBreakdown {
  base_quantity: number
  /** Null when the item has no ladder — the caller then shows a bare number. */
  base_unit_code: string | null
  /** Largest pack first, remainder last. Empty when there is no ladder. */
  parts: QuantityPart[]
  /** True when the quantity is whole packs of the largest unit used. */
  exact: boolean
}

/**
 * Express a base-unit quantity in the packs a person actually handles.
 *
 * 240 bottles is *ten cases* to anyone in a warehouse, and the number they can
 * act on is the second one. This is the mechanism behind rule R2 — every
 * quantity carries its unit — and R3 — the system does the arithmetic it is
 * already holding the data for.
 *
 * **Degrades rather than fails.** An item with no ladder returns a null unit and
 * no parts, so the component falls back to the bare number it shows today. That
 * is what lets this be adopted everywhere before every item is configured.
 */
export function describeQuantity(
  baseQuantity: number,
  rungs: PackagingRung[]
): QuantityBreakdown {
  const base = rungs.find((rung) => rung.conversion_factor === 1)
  if (!base) {
    return {
      base_quantity: baseQuantity,
      base_unit_code: null,
      parts: [],
      exact: false,
    }
  }

  // Largest first, so the greedy pass takes the biggest pack it can. Nested
  // factors make that optimal, not merely convenient.
  const descending = [...rungs].sort(
    (a, b) => b.conversion_factor - a.conversion_factor
  )

  const parts: QuantityPart[] = []
  let remaining = Math.max(0, Math.trunc(baseQuantity))

  for (const rung of descending) {
    const packs = Math.floor(remaining / rung.conversion_factor)
    if (packs > 0) {
      parts.push({
        packs,
        unit_code: rung.unit_code,
        conversion_factor: rung.conversion_factor,
      })
      remaining -= packs * rung.conversion_factor
    }
  }

  return {
    base_quantity: baseQuantity,
    base_unit_code: base.unit_code,
    parts,
    // Exact when the whole quantity fits into packs above the base unit — i.e.
    // nothing was left over to express in singles.
    exact: parts.length > 0 && parts.every((part) => part.conversion_factor > 1),
  }
}
