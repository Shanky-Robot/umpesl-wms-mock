/**
 * Unit tests — the packaging ladder.
 *
 * The reference case is a beverage: bottle, case of 24, carton of 96. Three of
 * the four invariants are structural and the admin UI prevents them outright, so
 * they matter mainly as an API guard. **I3 is the one worth the tests** — a
 * carton entered as 12 when the case is 24 looks perfectly ordinary on screen
 * and prices every carton wrong until somebody notices the money.
 */

import {
  baseRung,
  describeQuantity,
  findRung,
  rungsAtTier,
  toBaseQuantity,
  validateLadder,
  type PackagingRung,
} from "../packaging"

const rung = (
  unit_code: string,
  tier: number,
  conversion_factor: number
): PackagingRung => ({
  packaging_unit_id: `pu_${unit_code.toLowerCase()}`,
  unit_code,
  tier,
  conversion_factor,
})

const beverage = [
  rung("Bottle", 1, 1),
  rung("Case", 2, 24),
  rung("Carton", 3, 96),
]

const invariants = (rungs: PackagingRung[]): string[] =>
  validateLadder(rungs).map((violation) => violation.invariant)

describe("validateLadder", () => {
  it("accepts a well-formed ladder", () => {
    expect(validateLadder(beverage)).toEqual([])
  })

  it("accepts a product sold only in one unit", () => {
    // The degenerate case: a product with no packaging behaves exactly as an
    // unpackaged one. There is no second code path for it.
    expect(validateLadder([rung("Case", 1, 1)])).toEqual([])
  })

  describe("I1 — tier 1 is the base unit", () => {
    it("rejects a ladder with no tier 1", () => {
      expect(invariants([rung("Case", 2, 24)])).toContain("I1")
    })

    it("rejects two units claiming tier 1", () => {
      expect(invariants([rung("Bottle", 1, 1), rung("Can", 1, 1)])).toContain("I1")
    })

    it("rejects a tier 1 that is not x 1", () => {
      const violations = validateLadder([rung("Case", 1, 24)])
      expect(violations.map((v) => v.invariant)).toContain("I1")
      expect(violations[0].message).toContain("× 24")
    })
  })

  describe("I2 — tiers run in sequence", () => {
    it("rejects a gap", () => {
      expect(
        invariants([rung("Bottle", 1, 1), rung("Carton", 3, 96)])
      ).toContain("I2")
    })

    it("names the missing tier", () => {
      const violation = validateLadder([
        rung("Bottle", 1, 1),
        rung("Carton", 3, 96),
      ]).find((candidate) => candidate.invariant === "I2")
      expect(violation?.message).toContain("tier 2")
    })
  })

  describe("I3 — a bigger tier holds more", () => {
    it("rejects a carton smaller than a case", () => {
      const violations = validateLadder([
        rung("Bottle", 1, 1),
        rung("Case", 2, 24),
        rung("Carton", 3, 12),
      ])
      expect(violations.map((v) => v.invariant)).toEqual(["I3"])
    })

    it("rejects a carton equal to a case", () => {
      // Equal is as wrong as smaller: two units at different tiers holding the
      // same count means one of the two numbers is a typo.
      expect(
        invariants([rung("Bottle", 1, 1), rung("Case", 2, 24), rung("Carton", 3, 24)])
      ).toContain("I3")
    })

    it("names both units and both factors, so the message is actionable", () => {
      const violation = validateLadder([
        rung("Bottle", 1, 1),
        rung("Case", 2, 24),
        rung("Carton", 3, 12),
      ])[0]
      expect(violation.message).toContain("carton")
      expect(violation.message).toContain("× 12")
      expect(violation.message).toContain("case")
      expect(violation.message).toContain("× 24")
    })

    it("blames the offending rung, not the ladder", () => {
      const violation = validateLadder([
        rung("Bottle", 1, 1),
        rung("Case", 2, 24),
        rung("Carton", 3, 12),
      ])[0]
      expect(violation.packaging_unit_id).toBe("pu_carton")
    })

    it("compares against the LARGEST unit below, so a shared tier works", () => {
      // Tier 2 offers both a box of 12 and a case of 24. A carton of 48 is
      // legitimate; one of 20 is not, even though it beats the box.
      const shared = [rung("Bottle", 1, 1), rung("Box", 2, 12), rung("Case", 2, 24)]
      expect(validateLadder([...shared, rung("Carton", 3, 48)])).toEqual([])
      expect(invariants([...shared, rung("Carton", 3, 20)])).toContain("I3")
    })
  })

  describe("I4 — a unit appears once", () => {
    it("rejects the same unit twice", () => {
      expect(
        invariants([rung("Bottle", 1, 1), rung("Case", 2, 24), rung("Case", 3, 96)])
      ).toContain("I4")
    })
  })

  it("reports every violation, not just the first", () => {
    // A pasted-in ladder with several faults should light up every offending
    // field at once; fixing them one save at a time is its own kind of hostile.
    const violations = invariants([rung("Case", 2, 24), rung("Carton", 3, 12)])
    expect(violations).toContain("I1")
    expect(violations).toContain("I3")
  })
})

describe("ladder helpers", () => {
  it("finds the base rung", () => {
    expect(baseRung(beverage)?.unit_code).toBe("Bottle")
  })

  it("returns null when there is no valid base", () => {
    expect(baseRung([rung("Case", 1, 24)])).toBeNull()
  })

  it("finds a rung by unit", () => {
    expect(findRung(beverage, "pu_case")?.conversion_factor).toBe(24)
  })

  it("returns null for a unit the product is not sold in", () => {
    expect(findRung(beverage, "pu_pallet")).toBeNull()
  })

  it("lists a tier's units smallest first — the dropdown's order", () => {
    const shared = [rung("Bottle", 1, 1), rung("Case", 2, 24), rung("Box", 2, 12)]
    expect(rungsAtTier(shared, 2).map((r) => r.unit_code)).toEqual(["Box", "Case"])
  })

  it("converts packs to base units", () => {
    expect(toBaseQuantity(beverage[1], 3)).toBe(72)
  })
})

describe("describeQuantity", () => {
  const withCases = [rung("Bottle", 1, 1), rung("Case", 2, 24)]
  const threeTier = [...withCases, rung("Carton", 3, 96)]

  it("falls back to a bare number when the item has no ladder", () => {
    // The degenerate case that makes adoption possible: every screen can use
    // this before every item is configured.
    expect(describeQuantity(240, [])).toEqual({
      base_quantity: 240,
      base_unit_code: null,
      parts: [],
      exact: false,
    })
  })

  it("names the base unit when that is all there is", () => {
    const result = describeQuantity(240, [rung("Bottle", 1, 1)])
    expect(result.base_unit_code).toBe("Bottle")
    expect(result.parts).toEqual([
      { packs: 240, unit_code: "Bottle", conversion_factor: 1 },
    ])
    expect(result.exact).toBe(false)
  })

  it("expresses a whole number of packs", () => {
    const result = describeQuantity(240, withCases)
    expect(result.parts).toEqual([
      { packs: 10, unit_code: "Case", conversion_factor: 24 },
    ])
    expect(result.exact).toBe(true)
  })

  it("carries a remainder in the base unit", () => {
    const result = describeQuantity(250, withCases)
    expect(result.parts).toEqual([
      { packs: 10, unit_code: "Case", conversion_factor: 24 },
      { packs: 10, unit_code: "Bottle", conversion_factor: 1 },
    ])
    expect(result.exact).toBe(false)
  })

  it("takes the biggest pack first across three tiers", () => {
    expect(describeQuantity(130, threeTier).parts).toEqual([
      { packs: 1, unit_code: "Carton", conversion_factor: 96 },
      { packs: 1, unit_code: "Case", conversion_factor: 24 },
      { packs: 10, unit_code: "Bottle", conversion_factor: 1 },
    ])
  })

  it("handles zero without inventing a pack", () => {
    const result = describeQuantity(0, withCases)
    expect(result.parts).toEqual([])
    expect(result.exact).toBe(false)
  })

  it("clamps a negative to zero rather than producing negative packs", () => {
    expect(describeQuantity(-5, withCases).parts).toEqual([])
  })
})
