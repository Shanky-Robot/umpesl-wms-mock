/**
 * Unit tests — pack-size advice at order entry.
 *
 * The worked example is the one the requirement was written from: bottles at
 * ₹30, cases of 24 at ₹672 (₹28 a bottle). An order of 30 bottles is 1 case
 * plus 6 loose, and the operator should be shown what rounding either way does.
 *
 * The case that matters most is the **silent** one: when loose units cost the
 * same as packed ones there is nothing to gain, and the advice must stay quiet.
 * Advice shown every time is advice nobody reads.
 */

import { advisePackaging, tierBreakdown } from "../packaging-advice"
import type { TierPrice } from "../packaging-pricing"
import type { PackagingRung } from "../packaging"

const BOTTLE = "pu_bottle"
const CASE = "pu_case"
const CARTON = "pu_carton"

const rungs: PackagingRung[] = [
  { packaging_unit_id: BOTTLE, unit_code: "Bottle", tier: 1, conversion_factor: 1 },
  { packaging_unit_id: CASE, unit_code: "Case", tier: 2, conversion_factor: 24 },
]

/** ₹30 a bottle loose; ₹672 a case, which is ₹28 a bottle. */
const discounted: TierPrice[] = [
  { packaging_unit_id: BOTTLE, rate: "30", basis: "absolute" },
  { packaging_unit_id: CASE, rate: "672", basis: "absolute" },
]

const context = { cost_per_base_unit: "20", mrp_per_base_unit: "40" }

const advise = (base_quantity: number, prices: TierPrice[] = discounted) =>
  advisePackaging({ rungs, prices, base_quantity, ...context })

describe("the worked example — 30 bottles", () => {
  it("makes it up as 1 case plus 6 loose bottles", () => {
    const advice = advise(30)
    expect(advice?.as_asked.components).toEqual([
      expect.objectContaining({ unit_code: "Case", packs: 1, subtotal: "672" }),
      expect.objectContaining({ unit_code: "Bottle", packs: 6, subtotal: "180" }),
    ])
    expect(advice?.as_asked.total).toBe("852")
    expect(advice?.as_asked.base_quantity).toBe(30)
  })

  it("offers rounding down to one case", () => {
    const advice = advise(30)
    expect(advice?.round_down?.base_quantity).toBe(24)
    expect(advice?.round_down?.total).toBe("672")
    // 6 fewer bottles, ₹180 less.
    expect(advice?.round_down?.delta_total).toBe("-180")
    expect(advice?.round_down?.delta_base_quantity).toBe(-6)
  })

  it("offers rounding up to two cases", () => {
    const advice = advise(30)
    expect(advice?.round_up?.base_quantity).toBe(48)
    expect(advice?.round_up?.total).toBe("1344")
    // 18 more bottles for ₹492 more — cheaper per bottle than the loose six.
    expect(advice?.round_up?.delta_total).toBe("492")
    expect(advice?.round_up?.delta_base_quantity).toBe(18)
    expect(advice?.round_up?.per_base_unit).toBe("28")
  })

  it("recommends rounding down, since 6 of 24 is not close", () => {
    const advice = advise(30)
    expect(advice?.recommendation).toBe("round_down")
    expect(advice?.message).toContain("6 loose bottles")
    expect(advice?.message).toContain("180.00")
  })
})

describe("the money in the message", () => {
  it("carries a currency symbol", () => {
    // The first version formatted figures without one, so the panel read
    // "saves 180.00" — a number with no indication of what it was measured in.
    // The symbol has to be applied here because the sentence is assembled here.
    const advice = advise(30)
    expect(advice?.message).toContain("₹180.00")
    expect(advice?.message).not.toMatch(/[^₹\d]180\.00/)
  })

  it("honours a supplied symbol rather than assuming rupees", () => {
    const advice = advisePackaging({
      rungs,
      prices: discounted,
      base_quantity: 30,
      currency_symbol: "$",
      ...context,
    })
    expect(advice?.message).toContain("$180.00")
  })

  it("names the rate being bought AND the rate being left behind", () => {
    // "at ₹28.00 per bottle" is a number with nothing to be better than. The
    // comparison is what makes it a discount rather than a price.
    const advice = advise(30)
    expect(advice?.message).toContain("₹28.00 per bottle")
    expect(advice?.message).toContain("instead of ₹30.00 per bottle")
  })

  it("exposes both unit rates so the UI can show the discount", () => {
    const advice = advise(30)
    expect(advice?.loose_per_base_unit).toBe("30")
    expect(advice?.packed_per_base_unit).toBe("28")
    expect(advice?.base_unit_code).toBe("Bottle")
  })
})

describe("which way to recommend", () => {
  it("recommends rounding up once past halfway into the next pack", () => {
    // 44 bottles is 1 case + 20 loose — four short of a second case.
    const advice = advise(44)
    expect(advice?.recommendation).toBe("round_up")
    expect(advice?.message).toContain("Adding 4 more")
    expect(advice?.message).toContain("2 cases")
  })

  it("recommends rounding down below halfway", () => {
    expect(advise(28)?.recommendation).toBe("round_down")
  })

  it("treats exactly halfway as worth completing", () => {
    expect(advise(36)?.recommendation).toBe("round_up")
  })

  it("says nothing when the quantity is already whole packs", () => {
    const advice = advise(48)
    expect(advice?.recommendation).toBeNull()
    expect(advice?.message).toBe("")
    expect(advice?.round_up).toBeNull()
  })

  it("still offers rounding up when there is no whole pack to round down to", () => {
    // 6 bottles: rounding down would leave nothing, so only up is offered.
    const advice = advise(6)
    expect(advice?.round_down).toBeNull()
    expect(advice?.round_up?.base_quantity).toBe(24)
    expect(advice?.recommendation).toBe("round_up")
  })
})

describe("staying quiet when there is nothing to gain", () => {
  it("gives no recommendation when a case costs the same per bottle", () => {
    // The derive-by-default case: nobody has set a pack discount, so a case is
    // exactly 24 x the bottle rate. Rounding saves nothing.
    const flat: TierPrice[] = [
      { packaging_unit_id: BOTTLE, rate: "30", basis: "absolute" },
    ]
    const advice = advise(30, flat)
    expect(advice?.recommendation).toBeNull()
    expect(advice?.message).toBe("")
  })

  it("still reports the make-up and the options, just without pushing one", () => {
    const flat: TierPrice[] = [
      { packaging_unit_id: BOTTLE, rate: "30", basis: "absolute" },
    ]
    const advice = advise(30, flat)
    expect(advice?.as_asked.total).toBe("900")
    expect(advice?.round_down?.total).toBe("720")
  })

  it("gives no recommendation when the product has only one tier", () => {
    const single: PackagingRung[] = [rungs[0]]
    const advice = advisePackaging({
      rungs: single,
      prices: [discounted[0]],
      base_quantity: 30,
      ...context,
    })
    expect(advice?.recommendation).toBeNull()
  })
})

describe("three tiers", () => {
  const threeTier: PackagingRung[] = [
    ...rungs,
    { packaging_unit_id: CARTON, unit_code: "Carton", tier: 3, conversion_factor: 96 },
  ]
  const threeTierPrices: TierPrice[] = [
    ...discounted,
    { packaging_unit_id: CARTON, rate: "2496", basis: "absolute" }, // ₹26/bottle
  ]

  it("makes up a quantity biggest-pack-first", () => {
    const advice = advisePackaging({
      rungs: threeTier,
      prices: threeTierPrices,
      base_quantity: 130,
      ...context,
    })
    // 130 = 1 carton (96) + 1 case (24) + 10 bottles
    expect(advice?.as_asked.components.map((c) => [c.unit_code, c.packs])).toEqual([
      ["Carton", 1],
      ["Case", 1],
      ["Bottle", 10],
    ])
    expect(advice?.as_asked.base_quantity).toBe(130)
  })

  it("rounds against the tier directly above the loose units", () => {
    // The remainder is in bottles, so the pack to complete is a case — not a
    // carton, which would be a far bigger ask than the operator expects.
    const advice = advisePackaging({
      rungs: threeTier,
      prices: threeTierPrices,
      base_quantity: 130,
      ...context,
    })
    expect(advice?.round_down?.base_quantity).toBe(120)
    expect(advice?.round_up?.base_quantity).toBe(144)
  })
})

describe("tierBreakdown", () => {
  const threeTier: PackagingRung[] = [
    ...rungs,
    { packaging_unit_id: CARTON, unit_code: "Carton", tier: 3, conversion_factor: 96 },
  ]
  const threeTierPrices: TierPrice[] = [
    ...discounted,
    { packaging_unit_id: CARTON, rate: "2496", basis: "absolute" },
  ]

  it("expresses each tier per pack, per previous unit, and per base unit", () => {
    const rows = tierBreakdown(threeTier, threeTierPrices, context)

    expect(rows[0]).toMatchObject({
      unit_code: "Bottle",
      per_pack: "30",
      per_previous_unit: null,
      per_base_unit: "30",
    })
    expect(rows[1]).toMatchObject({
      unit_code: "Case",
      per_pack: "672",
      // A case holds 24 bottles, so per previous unit is per bottle.
      per_previous_unit: "28",
      previous_unit_code: "Bottle",
      per_base_unit: "28",
    })
    expect(rows[2]).toMatchObject({
      unit_code: "Carton",
      per_pack: "2496",
      // A carton holds 4 cases — 2496 / 4.
      per_previous_unit: "624",
      previous_unit_code: "Case",
      per_base_unit: "26",
    })
  })

  it("derives unpriced tiers rather than omitting them", () => {
    const rows = tierBreakdown(threeTier, [discounted[0]], context)
    expect(rows.map((row) => row.per_pack)).toEqual(["30", "720", "2880"])
  })
})
