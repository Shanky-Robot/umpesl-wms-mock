/**
 * Unit tests — the write-time rules for ladders and units.
 *
 * `packaging.unit.spec.ts` covers whether a ladder is valid. These cover the
 * rules that only exist at the moment of a write: validating the ladder that a
 * change would *produce*, and refusing edits whose consequences reach records
 * the editor cannot see.
 */

import {
  assertCodeMutable,
  assertFactorMutable,
  assertLadderWithChange,
  assertSingleDefaultSalesUnit,
  assertUnitDeletable,
  type PersistedRung,
  type RungInput,
} from "../packaging-service"

const codes = { pu_bottle: "Bottle", pu_case: "Case", pu_carton: "Carton" }

const persisted = (
  id: string,
  packaging_unit_id: string,
  tier: number,
  conversion_factor: number,
  extra: Partial<PersistedRung> = {}
): PersistedRung => ({
  id,
  inventory_item_id: "prod_1",
  packaging_unit_id,
  tier,
  conversion_factor,
  ...extra,
})

const ladder = [
  persisted("r1", "pu_bottle", 1, 1),
  persisted("r2", "pu_case", 2, 24),
]

const input = (overrides: Partial<RungInput> = {}): RungInput => ({
  inventory_item_id: "prod_1",
  packaging_unit_id: "pu_carton",
  tier: 3,
  conversion_factor: 96,
  ...overrides,
})

describe("assertLadderWithChange", () => {
  it("accepts a rung that extends the ladder correctly", () => {
    expect(() =>
      assertLadderWithChange(ladder, { type: "upsert", row: input() }, codes)
    ).not.toThrow()
  })

  it("validates the RESULTING ladder, not the incoming rung", () => {
    // The rung is unremarkable on its own — a carton of 12. It is only wrong
    // relative to the case of 24 already on the ladder, which is precisely why
    // per-row validation cannot catch it.
    expect(() =>
      assertLadderWithChange(
        ladder,
        { type: "upsert", row: input({ conversion_factor: 12 }) },
        codes
      )
    ).toThrow(/carton.*can't be smaller than a case/i)
  })

  it("refuses a rung that would leave a tier gap", () => {
    expect(() =>
      assertLadderWithChange(
        [persisted("r1", "pu_bottle", 1, 1)],
        { type: "upsert", row: input({ tier: 3 }) },
        codes
      )
    ).toThrow(/sequence/i)
  })

  it("updates in place rather than duplicating when the unit already exists", () => {
    // Re-sending a rung with a corrected factor must read as an edit. Treating
    // it as an addition would trip I4 and make the stepper impossible to use.
    expect(() =>
      assertLadderWithChange(
        ladder,
        {
          type: "upsert",
          row: input({ packaging_unit_id: "pu_case", tier: 2, conversion_factor: 30 }),
        },
        codes
      )
    ).not.toThrow()
  })

  it("refuses removing a middle rung", () => {
    expect(() =>
      assertLadderWithChange(
        [...ladder, persisted("r3", "pu_carton", 3, 96)],
        { type: "remove", id: "r2" },
        codes
      )
    ).toThrow(/sequence/i)
  })

  it("allows removing the top rung", () => {
    expect(() =>
      assertLadderWithChange(
        [...ladder, persisted("r3", "pu_carton", 3, 96)],
        { type: "remove", id: "r3" },
        codes
      )
    ).not.toThrow()
  })

  it("allows clearing the ladder entirely", () => {
    // A product with no packaging is a legitimate state. Validating the empty
    // set would report a missing tier 1 and make the last rung unremovable.
    expect(() =>
      assertLadderWithChange(
        [persisted("r1", "pu_bottle", 1, 1)],
        { type: "remove", id: "r1" },
        codes
      )
    ).not.toThrow()
  })

  it("carries every invariant id so the UI can mark each field", () => {
    try {
      assertLadderWithChange(
        [persisted("r1", "pu_case", 1, 24)],
        { type: "upsert", row: input({ tier: 3 }) },
        codes
      )
      throw new Error("expected a throw")
    } catch (error) {
      const code = (error as { code?: string }).code ?? ""
      expect(code).toContain("I1")
      expect(code).toContain("I2")
    }
  })
})

describe("assertFactorMutable", () => {
  const current = persisted("r2", "pu_case", 2, 24)

  it("allows a change when nothing references the rung", () => {
    expect(() =>
      assertFactorMutable(current, input({ conversion_factor: 20 }), 0)
    ).not.toThrow()
  })

  it("refuses a change once records depend on it", () => {
    // Shrinking a case from 24 to 20 while the pack rate stays put is a 20%
    // per-unit price rise that nobody typed and nothing would report.
    expect(() =>
      assertFactorMutable(current, input({ conversion_factor: 20 }), 1284)
    ).toThrow(/1284 existing lines/)
  })

  it("allows an unrelated edit on a referenced rung", () => {
    expect(() =>
      assertFactorMutable(current, input({ conversion_factor: 24 }), 1284)
    ).not.toThrow()
  })

  it("reads naturally for a single reference", () => {
    expect(() =>
      assertFactorMutable(current, input({ conversion_factor: 20 }), 1)
    ).toThrow(/1 existing line\b/)
  })
})

describe("assertSingleDefaultSalesUnit", () => {
  const withDefault = [
    persisted("r1", "pu_bottle", 1, 1, { is_default_sales_unit: true }),
    persisted("r2", "pu_case", 2, 24),
  ]

  it("refuses a second default", () => {
    expect(() =>
      assertSingleDefaultSalesUnit(
        withDefault,
        input({ packaging_unit_id: "pu_case", is_default_sales_unit: true })
      )
    ).toThrow(/already the default/i)
  })

  it("allows re-saving the existing default", () => {
    expect(() =>
      assertSingleDefaultSalesUnit(
        withDefault,
        input({ packaging_unit_id: "pu_bottle", is_default_sales_unit: true })
      )
    ).not.toThrow()
  })

  it("ignores rungs that do not claim the default", () => {
    expect(() =>
      assertSingleDefaultSalesUnit(withDefault, input())
    ).not.toThrow()
  })
})

describe("unit master guards", () => {
  it("refuses deleting a unit in use, and points at deactivation", () => {
    expect(() => assertUnitDeletable("CASE", 388)).toThrow(
      /388 products.*Deactivate/s
    )
  })

  it("allows deleting an unused unit", () => {
    expect(() => assertUnitDeletable("PALLET", 0)).not.toThrow()
  })

  it("refuses a code change once ladders reference the unit", () => {
    expect(() =>
      assertCodeMutable({ code: "CASE" }, { code: "CTN" }, 388)
    ).toThrow(/code can't be changed/i)
  })

  it("allows a code change while nothing references it", () => {
    expect(() =>
      assertCodeMutable({ code: "CASE" }, { code: "CTN" }, 0)
    ).not.toThrow()
  })

  it("ignores a no-op code change", () => {
    expect(() =>
      assertCodeMutable({ code: "CASE" }, { code: "CASE" }, 388)
    ).not.toThrow()
  })
})
