/**
 * Unit tests — vendor price bands.
 *
 * The reference case is YK's: 10 bottles at ₹38, 1,000 at ₹36. What matters is
 * not that the cheaper band wins, but that it only wins when the extra stock is
 * actually consumable — this is the first place the engine may buy MORE than
 * demand requires, and an unbounded version of that is how a warehouse ends up
 * full of cheap stock nobody asked for.
 */

import {
  MAX_UPGRADE_COVER_DAYS,
  explainTierChoice,
  selectPriceTier,
  type TierCandidate,
} from "../price-tiers"

const candidate = (
  minQuantity: number,
  price: string,
  quantity: number,
  leadTime = 7
): TierCandidate => ({
  tier: { min_quantity: minQuantity, unit_price: price, lead_time_days: leadTime },
  quantity,
  lead_time_days: leadTime,
})

const base = {
  mean_daily_demand: 20,
  shelf_life_cap: null,
  capacity_cap: null,
}

describe("selectPriceTier — the reference case", () => {
  it("upgrades to the cheaper band when the volume is consumable", () => {
    // 1,000 at 20/day is 50 days of cover — inside the horizon.
    const choice = selectPriceTier({
      ...base,
      candidates: [candidate(10, "38", 400), candidate(1000, "36", 1000)],
    })

    expect(choice.chosen?.tier.min_quantity).toBe(1000)
    expect(choice.chosen?.quantity).toBe(1000)
  })

  it("stays on the dearer band when the volume would sit too long", () => {
    // Same prices, a tenth of the demand: 1,000 is 500 days of cover. Cheap is
    // not the same as worth buying.
    const choice = selectPriceTier({
      ...base,
      mean_daily_demand: 2,
      candidates: [candidate(10, "38", 400), candidate(1000, "36", 1000)],
    })

    expect(choice.chosen?.tier.min_quantity).toBe(10)
    expect(
      choice.assessed.find((a) => a.candidate.tier.min_quantity === 1000)?.rejected
    ).toBe("exceeds_cover_horizon")
  })
})

describe("selectPriceTier — self-consistency", () => {
  it("discards a band the planned quantity does not reach", () => {
    // Planning at the big band's lead time still only needed 300, which does
    // not qualify for a 1,000 band. Rounding up to qualify is the buy-more
    // decision, and it must not happen invisibly.
    const choice = selectPriceTier({
      ...base,
      candidates: [candidate(10, "38", 300), candidate(1000, "36", 300)],
    })

    expect(choice.chosen?.tier.min_quantity).toBe(10)
    expect(
      choice.assessed.find((a) => a.candidate.tier.min_quantity === 1000)?.rejected
    ).toBe("below_band")
  })

  it("chooses nothing when no band is self-consistent", () => {
    const choice = selectPriceTier({
      ...base,
      candidates: [candidate(500, "38", 100)],
    })

    expect(choice.chosen).toBeNull()
  })
})

describe("selectPriceTier — the caps still bind", () => {
  it("refuses an upgrade that would outlive the shelf life", () => {
    const choice = selectPriceTier({
      ...base,
      shelf_life_cap: 600,
      candidates: [candidate(10, "38", 400), candidate(1000, "36", 1000)],
    })

    expect(choice.chosen?.tier.min_quantity).toBe(10)
    expect(
      choice.assessed.find((a) => a.candidate.tier.min_quantity === 1000)?.rejected
    ).toBe("breaches_shelf_life")
  })

  it("refuses an upgrade with nowhere to put it", () => {
    const choice = selectPriceTier({
      ...base,
      capacity_cap: 500,
      candidates: [candidate(10, "38", 400), candidate(1000, "36", 1000)],
    })

    expect(
      choice.assessed.find((a) => a.candidate.tier.min_quantity === 1000)?.rejected
    ).toBe("breaches_capacity")
  })
})

describe("selectPriceTier — pricing", () => {
  it("rejects a larger band that is not actually cheaper", () => {
    const choice = selectPriceTier({
      ...base,
      candidates: [candidate(10, "36", 400), candidate(1000, "38", 1000)],
    })

    expect(choice.chosen?.tier.min_quantity).toBe(10)
    expect(
      choice.assessed.find((a) => a.candidate.tier.min_quantity === 1000)?.rejected
    ).toBe("not_cheaper")
  })

  it("compares prices exactly, to six decimals", () => {
    const choice = selectPriceTier({
      ...base,
      candidates: [
        candidate(10, "9.999998", 400),
        candidate(500, "9.999997", 600),
      ],
    })
    expect(choice.chosen?.tier.min_quantity).toBe(500)
  })

  it("behaves as today when there is a single band", () => {
    // D5: an item with no tiers configured must take the existing path.
    const choice = selectPriceTier({
      ...base,
      candidates: [candidate(1, "38", 400)],
    })

    expect(choice.chosen?.quantity).toBe(400)
    expect(choice.assessed).toHaveLength(1)
  })

  it("reports the horizon it applied", () => {
    expect(MAX_UPGRADE_COVER_DAYS).toBe(60)
  })
})

describe("explainTierChoice", () => {
  it("says what was bought and roughly how long it lasts", () => {
    const choice = selectPriceTier({
      ...base,
      candidates: [candidate(10, "38", 400)],
    })
    const text = explainTierChoice(choice)

    expect(text).toContain("400")
    expect(text).toContain("38")
    expect(text).toContain("20 days of cover")
  })

  it("names the bands it turned down and why, without jargon", () => {
    const choice = selectPriceTier({
      ...base,
      mean_daily_demand: 2,
      candidates: [candidate(10, "38", 400), candidate(1000, "36", 1000)],
    })
    const text = explainTierChoice(choice)

    expect(text).toContain("1000+")
    expect(text).toMatch(/more cover than we allow/i)
    expect(text).not.toContain("exceeds_cover_horizon")
  })
})
