/**
 * Unit tests — pricing against a packaging ladder.
 *
 * Worked example throughout: a bottle costing ₹100 with an MRP of ₹135, priced
 * at cost + 8% (₹108), sold in cases of 24 and cartons of 96.
 *
 * Two behaviours carry most of the risk and get most of the tests. **Derivation**,
 * because a tier nobody priced still has to produce a number and has to admit
 * that it did. And **the MRP clamp**, because it is the only hard invariant in
 * the feature — everything else here is advisory.
 */

import {
  resolvePrice,
  type ResolveInput,
  type TierPrice,
} from "../packaging-pricing"
import type { PackagingRung } from "../packaging"

const BOTTLE = "pu_bottle"
const CASE = "pu_case"
const CARTON = "pu_carton"

const ladder: PackagingRung[] = [
  { packaging_unit_id: BOTTLE, unit_code: "Bottle", tier: 1, conversion_factor: 1 },
  { packaging_unit_id: CASE, unit_code: "Case", tier: 2, conversion_factor: 24 },
  { packaging_unit_id: CARTON, unit_code: "Carton", tier: 3, conversion_factor: 96 },
]

const costPlusMargin: TierPrice = {
  packaging_unit_id: BOTTLE,
  rate: "108",
  basis: "cost_plus_margin",
  margin_pct: 8,
}

const input = (overrides: Partial<ResolveInput> = {}): ResolveInput => ({
  rungs: ladder,
  prices: [costPlusMargin],
  packaging_unit_id: CASE,
  quantity: 1,
  cost_per_base_unit: "100",
  mrp_per_base_unit: "135",
  ...overrides,
})

/** Unwraps a resolution that is expected to succeed. */
const priced = (overrides: Partial<ResolveInput> = {}) => {
  const result = resolvePrice(input(overrides))
  if (!result.ok) {
    throw new Error(`expected a priced line, got ${result.failure}`)
  }
  return result.line
}

describe("derivation", () => {
  it("derives an unpriced tier from tier 1", () => {
    const line = priced()
    expect(line.rate).toBe("2592") // 108 x 24
    expect(line.is_derived).toBe(true)
  })

  it("derives every tier from tier 1, never by chaining", () => {
    // A carton is 96 bottles, not 4 cases. Chaining would compound any rounding
    // and would silently change what a carton means if case size ever changed.
    expect(priced({ packaging_unit_id: CARTON }).rate).toBe("10368") // 108 x 96
  })

  it("prefers an explicit rate and marks it as not derived", () => {
    const line = priced({
      prices: [
        costPlusMargin,
        { packaging_unit_id: CASE, rate: "2500", basis: "absolute" },
      ],
    })
    expect(line.rate).toBe("2500")
    expect(line.is_derived).toBe(false)
  })

  it("reports the per-base-unit equivalent so tiers can be compared", () => {
    const line = priced({
      prices: [
        costPlusMargin,
        { packaging_unit_id: CARTON, rate: "9984", basis: "absolute" },
      ],
      packaging_unit_id: CARTON,
    })
    expect(line.base_unit_rate).toBe("104") // 9984 / 96
  })
})

describe("the accepted trade-off — one rate per tier", () => {
  it("charges the same per case for 1 case and 100", () => {
    // Asserted so that reintroducing quantity bands is a deliberate act with a
    // failing test attached, rather than something that drifts in unnoticed.
    const one = priced({ quantity: 1 })
    const hundred = priced({ quantity: 100 })

    expect(one.rate).toBe(hundred.rate)
    expect(one.line_total).toBe("2592")
    expect(hundred.line_total).toBe("259200")
  })

  it("makes the bigger pack the cheaper way to buy", () => {
    const byCase = priced({
      prices: [
        costPlusMargin,
        { packaging_unit_id: CARTON, rate: "9984", basis: "absolute" },
      ],
    })
    const byCarton = priced({
      prices: [
        costPlusMargin,
        { packaging_unit_id: CARTON, rate: "9984", basis: "absolute" },
      ],
      packaging_unit_id: CARTON,
    })
    expect(Number(byCarton.base_unit_rate)).toBeLessThan(Number(byCase.base_unit_rate))
  })
})

describe("the floor", () => {
  it("computes cost + margin per base unit", () => {
    expect(priced().msp_per_base_unit).toBe("108") // 100 + 8%
  })

  it("scales the floor to the pack", () => {
    expect(priced().msp).toBe("2592")
  })

  it("computes MRP less discount when that is the basis", () => {
    const line = priced({
      prices: [
        {
          packaging_unit_id: BOTTLE,
          rate: "120",
          basis: "mrp_less_discount",
          discount_pct: 10,
        },
      ],
    })
    expect(line.msp_per_base_unit).toBe("121.5") // 135 - 10%
  })

  it("treats an absolute rate as its own floor", () => {
    const line = priced({
      prices: [{ packaging_unit_id: BOTTLE, rate: "110", basis: "absolute" }],
    })
    expect(line.msp_per_base_unit).toBe("110")
    expect(line.band).toBe("at_floor")
  })

  it("handles a fractional margin without float drift", () => {
    const line = priced({
      prices: [
        {
          packaging_unit_id: BOTTLE,
          rate: "108.7",
          basis: "cost_plus_margin",
          margin_pct: 8.7,
        },
      ],
    })
    expect(line.msp_per_base_unit).toBe("108.7")
  })
})

describe("the MRP clamp — the one hard invariant", () => {
  it("clamps a floor that would exceed MRP", () => {
    const line = priced({
      prices: [
        {
          packaging_unit_id: BOTTLE,
          rate: "150",
          basis: "cost_plus_margin",
          margin_pct: 50, // 100 + 50% = 150, above the 135 ceiling
        },
      ],
    })
    expect(line.msp_per_base_unit).toBe("135")
    expect(line.msp_clamped_to_mrp).toBe(true)
  })

  it("leaves a floor below MRP alone", () => {
    expect(priced().msp_clamped_to_mrp).toBe(false)
  })
})

describe("overrides and profitability", () => {
  it("uses the entered rate for the total, not the suggestion", () => {
    const line = priced({ entered_rate: "2400", quantity: 3 })
    expect(line.effective_rate).toBe("2400")
    expect(line.line_total).toBe("7200")
    // The suggestion is still reported, so the UI can show what was declined.
    expect(line.rate).toBe("2592")
  })

  it("flags an override below the floor without refusing it", () => {
    const line = priced({ entered_rate: "2400" })
    expect(line.band).toBe("below_floor")
    expect(line.margin_per_base_unit).toBe("-8") // 100 vs a 108 floor
  })

  it("flags an override below cost as a loss", () => {
    const line = priced({ entered_rate: "2280" }) // ₹95/bottle, cost ₹100
    expect(line.band).toBe("loss")
  })

  it("reports profit when the entered rate beats the floor", () => {
    const line = priced({ entered_rate: "2688" }) // ₹112/bottle
    expect(line.band).toBe("profit")
    expect(line.margin_per_base_unit).toBe("4")
  })

  it("reports at_floor when the suggestion is accepted unchanged", () => {
    expect(priced().band).toBe("at_floor")
  })
})

describe("what the line records", () => {
  it("carries the tier and factor so the price can be explained later", () => {
    const line = priced({ quantity: 3 })
    expect(line.tier).toBe(2)
    expect(line.conversion_factor).toBe(24)
    expect(line.base_quantity).toBe(72)
  })
})

describe("failing closed", () => {
  it("refuses a unit the product is not sold in", () => {
    const result = resolvePrice(input({ packaging_unit_id: "pu_pallet" }))
    expect(result).toEqual({ ok: false, failure: "unmapped_unit" })
  })

  it("refuses when tier 1 has no price to derive from", () => {
    const result = resolvePrice(
      input({ prices: [{ packaging_unit_id: CASE, rate: "2592", basis: "absolute" }] })
    )
    expect(result).toEqual({ ok: false, failure: "no_base_price" })
  })

  it("refuses a ladder with no valid base", () => {
    const result = resolvePrice(
      input({
        rungs: [
          { packaging_unit_id: CASE, unit_code: "Case", tier: 1, conversion_factor: 24 },
        ],
        packaging_unit_id: CASE,
      })
    )
    expect(result).toEqual({ ok: false, failure: "invalid_ladder" })
  })
})

describe("exact arithmetic", () => {
  it("does not drift on a rate that a float would mangle", () => {
    // 0.07 x 100 is 7.000000000000001 in floats; this is the failure money.ts
    // exists to prevent, re-asserted at the pricing layer.
    const line = priced({
      prices: [{ packaging_unit_id: BOTTLE, rate: "0.07", basis: "absolute" }],
      packaging_unit_id: BOTTLE,
      quantity: 100,
    })
    expect(line.line_total).toBe("7")
  })

  it("keeps a pack total exact where the per-unit rate does not divide evenly", () => {
    // ₹2,590 over 24 is ₹107.9166… — the per-unit figure rounds for display,
    // but the total must stay the number the customer is charged.
    const line = priced({
      prices: [
        costPlusMargin,
        { packaging_unit_id: CASE, rate: "2590", basis: "absolute" },
      ],
      quantity: 2,
    })
    expect(line.line_total).toBe("5180")
    expect(line.base_unit_rate).toBe("107.9167")
  })
})
