/**
 * Unit tests — the constraint pipeline (F5.1 §4.5, FR-19 to FR-21, Phase 2).
 *
 * Two things are pinned here that a passing implementation could still get
 * wrong. The ORDER, because applying MOQ before the caps produces a different
 * number and an equally plausible-looking audit trail. And the refusal in step
 * 7: where rounding or MOQ breaches a cap the pipeline must emit an exception
 * rather than pick a side (PA-13, EC-3), because both silent resolutions fail
 * without announcing it.
 */

import {
  MAX_FILL_RATE_UPLIFT,
  applyConstraints,
  explainConstraints,
  type ConstraintInput,
} from "../replenishment-constraints"

const base: ConstraintInput = {
  raw_quantity: 100,
  fill_rate_bps: null,
  shelf_life_cap: null,
  capacity_cap: null,
  order_multiple: null,
  case_pack_size: null,
  min_order_quantity: null,
  unit_price: null,
  min_order_value: null,
  budget_cap_units: null,
}

describe("applyConstraints — nothing to do", () => {
  it("returns the raw quantity when no constraint is configured", () => {
    const result = applyConstraints(base)
    expect(result.final_quantity).toBe(100)
    expect(result.exceptions).toEqual([])
    expect(result.requires_human_decision).toBe(false)
  })

  it("records every step even when none changed anything", () => {
    // A step that silently did nothing is indistinguishable from a step that
    // never ran, and the audit trail is the deliverable here.
    const result = applyConstraints(base)
    expect(result.steps.map((step) => step.step)).toEqual([
      "fill_rate",
      "shelf_life_cap",
      "capacity_cap",
      "rounding",
      "moq",
      "budget",
      "revalidation",
    ])
  })

  it("short-circuits at zero rather than manufacturing an order", () => {
    // "Buy nothing" and "buy the minimum" are different answers. Running MOQ
    // against zero would order for an item that does not need one.
    const result = applyConstraints({
      ...base,
      raw_quantity: 0,
      min_order_quantity: 50,
    })
    expect(result.final_quantity).toBe(0)
    expect(result.steps).toHaveLength(0)
  })
})

describe("step 1 — fill-rate adjustment", () => {
  it("raises the quantity for a vendor who short-ships", () => {
    const result = applyConstraints({ ...base, fill_rate_bps: 8_000 })
    // 10000/8000 = 1.25×, exactly at the ceiling.
    expect(result.final_quantity).toBe(125)
  })

  it("caps the uplift, however badly the vendor performs", () => {
    // Otherwise a vendor delivering half gets every order doubled — teaching
    // the engine to reward an unreliable supplier with more business.
    const result = applyConstraints({ ...base, fill_rate_bps: 2_000 })
    expect(result.final_quantity).toBe(100 * MAX_FILL_RATE_UPLIFT)
  })

  it("treats an unknown fill rate as complete, not pessimistic", () => {
    // Assuming a new vendor short-ships would inflate every first order.
    const result = applyConstraints({ ...base, fill_rate_bps: null })
    expect(result.final_quantity).toBe(100)
  })

  it("does not reduce the order for a vendor who over-delivers", () => {
    const result = applyConstraints({ ...base, fill_rate_bps: 12_000 })
    expect(result.final_quantity).toBe(100)
  })
})

describe("steps 2 and 3 — the caps", () => {
  it("caps at what can be sold before expiry", () => {
    const result = applyConstraints({ ...base, shelf_life_cap: 60 })
    expect(result.final_quantity).toBe(60)
    expect(
      result.steps.find((step) => step.step === "shelf_life_cap")?.why
    ).toMatch(/before expiry/i)
  })

  it("caps at storage capacity", () => {
    const result = applyConstraints({ ...base, capacity_cap: 70 })
    expect(result.final_quantity).toBe(70)
  })

  it("applies the tighter of the two", () => {
    const result = applyConstraints({
      ...base,
      shelf_life_cap: 80,
      capacity_cap: 50,
    })
    expect(result.final_quantity).toBe(50)
  })
})

describe("step 4 — rounding", () => {
  it("rounds UP to the order multiple, never down", () => {
    // Rounding down would leave the position short of the target it just
    // computed, defeating the calculation entirely.
    const result = applyConstraints({ ...base, raw_quantity: 101, order_multiple: 12 })
    expect(result.final_quantity).toBe(108)
  })

  it("rounds to the multiple first, then the case pack", () => {
    const result = applyConstraints({
      ...base,
      raw_quantity: 100,
      order_multiple: 6,
      case_pack_size: 24,
    })
    // 100 → 102 (multiple of 6) → 120 (multiple of 24)
    expect(result.final_quantity).toBe(120)
  })

  it("leaves an exact quantity alone", () => {
    const result = applyConstraints({ ...base, raw_quantity: 120, case_pack_size: 24 })
    expect(result.final_quantity).toBe(120)
    expect(result.steps.find((s) => s.step === "rounding")?.why).toMatch(
      /already a whole number/i
    )
  })
})

describe("step 5 — MOQ and minimum order value", () => {
  it("raises a small order to the vendor's minimum", () => {
    const result = applyConstraints({
      ...base,
      raw_quantity: 10,
      min_order_quantity: 50,
    })
    expect(result.final_quantity).toBe(50)
  })

  it("leaves an order already above the minimum alone", () => {
    const result = applyConstraints({ ...base, min_order_quantity: 50 })
    expect(result.final_quantity).toBe(100)
  })

  it("FLAGS a shortfall in order value rather than buying more to clear it", () => {
    // Assessed per basket (PA-18): the line may be fine alongside the rest of
    // the vendor's order, and raising it would over-buy one item to satisfy a
    // threshold the whole order was going to clear anyway.
    const result = applyConstraints({
      ...base,
      raw_quantity: 10,
      unit_price: "5",
      min_order_value: "500",
    })
    expect(result.exceptions).toContain("below_min_order_value")
    expect(result.final_quantity).toBe(10)
  })
})

describe("step 6 — budget ceiling", () => {
  it("trims to the remaining allowance and says so", () => {
    const result = applyConstraints({ ...base, budget_cap_units: 40 })
    expect(result.final_quantity).toBe(40)
    expect(result.exceptions).toContain("budget_trimmed")
  })

  it("leaves a line within its allowance untouched", () => {
    const result = applyConstraints({ ...base, budget_cap_units: 500 })
    expect(result.final_quantity).toBe(100)
    expect(result.exceptions).not.toContain("budget_trimmed")
  })
})

describe("step 7 — re-validation refuses to pick a side (PA-13, EC-3)", () => {
  it("emits an exception when MOQ pushes past the shelf-life cap", () => {
    // The perishable case from EC-3. Capping under-orders below a minimum the
    // vendor will reject; allowing it buys stock that will spoil.
    const result = applyConstraints({
      ...base,
      raw_quantity: 30,
      shelf_life_cap: 40,
      min_order_quantity: 100,
    })

    expect(result.requires_human_decision).toBe(true)
    expect(result.exceptions).toContain("moq_exceeds_shelf_life")
  })

  it("records BOTH the capped and the raised quantity", () => {
    // FR-21: a person cannot choose between two options if only one survives.
    const result = applyConstraints({
      ...base,
      raw_quantity: 30,
      shelf_life_cap: 40,
      min_order_quantity: 100,
    })

    expect(result.capped_quantity).toBe(30)
    expect(result.raised_quantity).toBe(100)
  })

  it("emits an exception when rounding pushes past the capacity cap", () => {
    const result = applyConstraints({
      ...base,
      raw_quantity: 95,
      capacity_cap: 100,
      case_pack_size: 60,
    })
    // 95 → 120 by case pack, above the capacity of 100.
    expect(result.requires_human_decision).toBe(true)
    expect(result.exceptions).toContain("moq_exceeds_capacity")
  })

  it("passes cleanly when rounding stays inside the caps", () => {
    const result = applyConstraints({
      ...base,
      raw_quantity: 95,
      capacity_cap: 200,
      case_pack_size: 60,
    })
    expect(result.requires_human_decision).toBe(false)
    expect(result.final_quantity).toBe(120)
    expect(result.capped_quantity).toBeNull()
  })
})

describe("the documented order matters", () => {
  it("caps before rounding, so the breach is visible instead of absorbed", () => {
    // Rounding first would produce 120, then the cap would silently trim it to
    // 100 and report success — hiding that the vendor will not accept 100.
    const result = applyConstraints({
      ...base,
      raw_quantity: 150,
      capacity_cap: 100,
      case_pack_size: 60,
    })

    const capStep = result.steps.find((step) => step.step === "capacity_cap")!
    const roundStep = result.steps.find((step) => step.step === "rounding")!

    expect(capStep.after).toBe(100)
    expect(roundStep.before).toBe(100)
    expect(roundStep.after).toBe(120)
    expect(result.requires_human_decision).toBe(true)
  })

  it("applies the fill-rate uplift before any cap, not after", () => {
    const result = applyConstraints({
      ...base,
      fill_rate_bps: 8_000,
      capacity_cap: 110,
    })
    // 100 → 125 by uplift → 110 by capacity. Reversing it would give 110.
    const uplift = result.steps.find((step) => step.step === "fill_rate")!
    expect(uplift.after).toBe(125)
    expect(result.final_quantity).toBe(110)
  })
})

describe("explainConstraints", () => {
  it("names only the steps that changed something", () => {
    const result = applyConstraints({ ...base, raw_quantity: 101, order_multiple: 12 })
    const explanation = explainConstraints(result)
    expect(explanation).toMatch(/101 → 108/)
    expect(explanation).not.toMatch(/fill rate/i)
  })

  it("says so plainly when nothing changed", () => {
    expect(explainConstraints(applyConstraints(base))).toMatch(
      /no constraint changed/i
    )
  })
})
