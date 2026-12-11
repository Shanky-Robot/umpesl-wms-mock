/**
 * The constraint pipeline (F5.1 §4.5, FR-19 to FR-21) — pure, and ordered.
 *
 * **The order is fixed and the record is the deliverable.** A quantity that
 * arrives with no account of how it grew from 310 to 480 cannot be argued with,
 * so it gets rubber-stamped or overridden wholesale. Every step here reports
 * what it changed and why, even when it changed nothing — a step that silently
 * did nothing is indistinguishable from a step that never ran.
 *
 * **Steps 4 and 5 can breach the caps that steps 2 and 3 set.** Rounding up to
 * a pallet, or meeting a minimum order, can push a quantity past what will fit
 * or past what can be sold before it expires. Step 7 re-validates and, on
 * conflict, **emits an exception rather than picking a side** (PA-13): both the
 * capped and the raised quantity are recorded and a human decides. Choosing
 * silently would either order stock that spoils or under-order forever, and
 * neither failure announces itself.
 */

import { isGreater, multiplyMoney, type Money } from "./money"

export type ConstraintStepName =
  | "fill_rate"
  | "shelf_life_cap"
  | "capacity_cap"
  | "rounding"
  | "moq"
  | "budget"
  | "revalidation"

export interface ConstraintStep {
  step: ConstraintStepName
  before: number
  after: number
  /** Plain-language account, shown verbatim to whoever approves the line. */
  why: string
}

/**
 * Ceiling on the fill-rate uplift (EC-16).
 *
 * A vendor who delivers half of what is ordered would otherwise have every
 * order doubled, which teaches the engine to trust a supplier by ordering more
 * from them. The cap keeps the compensation a nudge rather than a spiral.
 */
export const MAX_FILL_RATE_UPLIFT = 1.25

export interface ConstraintInput {
  raw_quantity: number
  /**
   * Measured fill rate in basis points; 10000 is complete delivery. Null when
   * there is no history, which is treated as complete rather than pessimistic —
   * assuming a new vendor short-ships would inflate every first order.
   */
  fill_rate_bps: number | null
  /** Most that can be consumed before expiry. Null for shelf-stable items. */
  shelf_life_cap: number | null
  /** Warehouse capacity for this item's storage class. */
  capacity_cap: number | null
  order_multiple: number | null
  case_pack_size: number | null
  min_order_quantity: number | null
  /** Exact decimal string — see money.ts. */
  unit_price: Money | null
  /** Vendor minimum order VALUE, assessed per basket rather than per line. */
  min_order_value: Money | null
  /** Units this line may still buy under the run's budget. Null when unbounded. */
  budget_cap_units: number | null
}

export interface ConstraintResult {
  final_quantity: number
  steps: ConstraintStep[]
  exceptions: string[]
  /** No safe automatic order exists; a human must choose (PA-13). */
  requires_human_decision: boolean
  /** What the caps permitted, when they conflict with what rounding demanded. */
  capped_quantity: number | null
  /** What rounding and MOQ demanded, when it breaches a cap. */
  raised_quantity: number | null
}

/** Round up to the next whole multiple; `null` or non-positive means no rounding. */
function roundUpTo(quantity: number, multiple: number | null): number {
  if (!multiple || multiple <= 0) {
    return quantity
  }
  return Math.ceil(quantity / multiple) * multiple
}

/**
 * Apply every constraint in the documented order, recording each one.
 *
 * A raw quantity of zero short-circuits: there is nothing to order, and running
 * MOQ against it would manufacture an order for an item that does not need one.
 * That is the difference between "buy nothing" and "buy the minimum".
 */
export function applyConstraints(input: ConstraintInput): ConstraintResult {
  const steps: ConstraintStep[] = []
  const exceptions: string[] = []

  if (input.raw_quantity <= 0) {
    return {
      final_quantity: 0,
      steps: [],
      exceptions: [],
      requires_human_decision: false,
      capped_quantity: null,
      raised_quantity: null,
    }
  }

  let quantity = input.raw_quantity

  const record = (
    step: ConstraintStepName,
    before: number,
    after: number,
    why: string
  ): void => {
    steps.push({ step, before, after, why })
  }

  // ── 1. Fill-rate adjustment ────────────────────────────────────────────
  {
    const before = quantity
    if (input.fill_rate_bps != null && input.fill_rate_bps < 10_000 && input.fill_rate_bps > 0) {
      const uplift = Math.min(10_000 / input.fill_rate_bps, MAX_FILL_RATE_UPLIFT)
      quantity = quantity * uplift
      record(
        "fill_rate",
        before,
        quantity,
        `Vendor delivers ${(input.fill_rate_bps / 100).toFixed(1)}% of what is ordered; raised by ${uplift.toFixed(2)}× (capped at ${MAX_FILL_RATE_UPLIFT}×)`
      )
    } else {
      record("fill_rate", before, quantity, "Vendor delivers in full; no uplift")
    }
  }

  // ── 2. Shelf-life cap ──────────────────────────────────────────────────
  {
    const before = quantity
    if (input.shelf_life_cap != null && quantity > input.shelf_life_cap) {
      quantity = input.shelf_life_cap
      record(
        "shelf_life_cap",
        before,
        quantity,
        `More than can be sold before expiry; capped at ${input.shelf_life_cap}`
      )
    } else {
      record(
        "shelf_life_cap",
        before,
        quantity,
        input.shelf_life_cap == null
          ? "Not perishable; no shelf-life cap"
          : "Within what can be sold before expiry"
      )
    }
  }

  // ── 3. Warehouse capacity cap ──────────────────────────────────────────
  {
    const before = quantity
    if (input.capacity_cap != null && quantity > input.capacity_cap) {
      quantity = input.capacity_cap
      record(
        "capacity_cap",
        before,
        quantity,
        `Exceeds storage capacity; capped at ${input.capacity_cap}`
      )
    } else {
      record(
        "capacity_cap",
        before,
        quantity,
        input.capacity_cap == null ? "No capacity limit set" : "Fits available capacity"
      )
    }
  }

  /** What the caps allowed, before rounding and MOQ get a chance to breach them. */
  const cappedQuantity = quantity

  // ── 4. Case and pallet rounding ────────────────────────────────────────
  {
    const before = quantity
    const afterMultiple = roundUpTo(quantity, input.order_multiple)
    const afterCase = roundUpTo(afterMultiple, input.case_pack_size)
    quantity = afterCase

    record(
      "rounding",
      before,
      quantity,
      quantity === before
        ? "Already a whole number of cases"
        : `Rounded up to the order multiple${input.case_pack_size ? " and case pack" : ""}`
    )
  }

  // ── 5. MOQ and minimum order value ─────────────────────────────────────
  {
    const before = quantity
    if (input.min_order_quantity != null && quantity < input.min_order_quantity) {
      quantity = input.min_order_quantity
      record(
        "moq",
        before,
        quantity,
        `Below the vendor's minimum order of ${input.min_order_quantity}`
      )
    } else {
      record("moq", before, quantity, "Meets the vendor's minimum order quantity")
    }

    // Assessed per BASKET, not per line (PA-18) — a line that looks too small
    // alone may be fine alongside the rest of the vendor's order. Flagged here
    // so the run can decide; raising the line would over-buy one item to satisfy
    // a threshold the whole order was going to clear anyway.
    if (
      input.min_order_value != null &&
      input.unit_price != null &&
      // Exact: a line sitting a fraction under the threshold must not be
      // waved through by a float rounding it up to meet it.
      isGreater(input.min_order_value, multiplyMoney(input.unit_price, quantity))
    ) {
      exceptions.push("below_min_order_value")
    }
  }

  // ── 6. Budget ceiling ──────────────────────────────────────────────────
  {
    const before = quantity
    if (input.budget_cap_units != null && quantity > input.budget_cap_units) {
      quantity = Math.max(0, input.budget_cap_units)
      exceptions.push("budget_trimmed")
      record(
        "budget",
        before,
        quantity,
        `Trimmed to the remaining budget allowance of ${input.budget_cap_units}`
      )
    } else {
      record("budget", before, quantity, "Within the run's budget allowance")
    }
  }

  // ── 7. Re-validation ───────────────────────────────────────────────────
  // Steps 4 and 5 may have pushed the quantity back past the caps from 2 and 3.
  {
    const before = quantity
    const breachesShelfLife =
      input.shelf_life_cap != null && quantity > input.shelf_life_cap
    const breachesCapacity =
      input.capacity_cap != null && quantity > input.capacity_cap

    if (breachesShelfLife || breachesCapacity) {
      // Deliberately NOT resolved. Capping would under-order below the vendor's
      // minimum, which they will reject; allowing it orders stock that spoils or
      // will not fit. Both quantities are recorded and a human decides (PA-13).
      exceptions.push(
        breachesShelfLife ? "moq_exceeds_shelf_life" : "moq_exceeds_capacity"
      )
      record(
        "revalidation",
        before,
        quantity,
        `Rounding and MOQ raised this to ${quantity}, above the ${
          breachesShelfLife ? "shelf-life" : "capacity"
        } cap of ${breachesShelfLife ? input.shelf_life_cap : input.capacity_cap}. No automatic order — a person must choose.`
      )

      return {
        final_quantity: quantity,
        steps,
        exceptions,
        requires_human_decision: true,
        capped_quantity: cappedQuantity,
        raised_quantity: quantity,
      }
    }

    record("revalidation", before, quantity, "Still within every cap")
  }

  return {
    final_quantity: quantity,
    steps,
    exceptions,
    requires_human_decision: false,
    capped_quantity: null,
    raised_quantity: null,
  }
}

/** One-line account of the pipeline, for a suggestion row's "Why?" panel. */
export function explainConstraints(result: ConstraintResult): string {
  const changed = result.steps.filter((step) => step.after !== step.before)
  if (changed.length === 0) {
    return "No constraint changed the calculated quantity."
  }
  return changed
    .map((step) => `${step.before} → ${step.after}: ${step.why}`)
    .join("; ")
}
