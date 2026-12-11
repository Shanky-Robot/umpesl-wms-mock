/**
 * Unit tests — the replenishment calculation (F5.1 §4, Phase 2).
 *
 * Spec §4 exists because revision 1 left four terms ambiguous enough to produce
 * a plausible engine computing the wrong number. These tests pin the settled
 * readings — in particular the three the spec had to overrule the FRD on:
 * `max_quantity` is a CAP and not the target, `C` is floored at seven days, and
 * `R` sizes the risk window while `C` sizes the order.
 */

import {
  MIN_CYCLE_COVER_DAYS,
  calculateReplenishment,
  cycleCoverDays,
  inventoryPosition,
  orderQuantity,
  protectionPeriod,
  reorderPoint,
  safetyStock,
  shouldReorder,
  zScore,
} from "../replenishment-calculation"

describe("zScore", () => {
  it("returns the conventional factor for a 95% service level", () => {
    expect(zScore(95)).toBeCloseTo(1.645, 3)
  })

  it("reads the level as PERCENTAGE POINTS, not a probability", () => {
    // 0.95 means "95% of nothing" to an integer column. If this ever returned
    // the 95% factor, someone has quietly changed the unit and every safety
    // stock in the system is about to move.
    expect(zScore(0.95)).toBe(0)
    expect(zScore(95)).toBeGreaterThan(1.6)
  })

  it("never goes negative below the median", () => {
    // A negative buffer would subtract from the reorder point and DELAY
    // ordering, which no service level should ever mean.
    expect(zScore(50)).toBe(0)
    expect(zScore(10)).toBe(0)
  })

  it("interpolates between tabulated levels", () => {
    const z = zScore(96)
    expect(z).toBeGreaterThan(zScore(95))
    expect(z).toBeLessThan(zScore(97))
  })

  it("clamps at the top of the table rather than diverging", () => {
    expect(zScore(99.99)).toBe(zScore(99.9))
  })
})

describe("inventoryPosition", () => {
  it("counts goods on order as available", () => {
    // On-hand alone is the number that makes an engine order twice: goods on
    // their way have not arrived, but they will.
    expect(
      inventoryPosition({ on_hand: 40, reserved: 0, on_order: 100, committed: 0 })
    ).toBe(140)
  })

  it("removes what is reserved and what is committed to indents", () => {
    expect(
      inventoryPosition({
        on_hand: 200,
        reserved: 30,
        on_order: 0,
        committed: 50,
      })
    ).toBe(120)
  })

  it("can go negative when commitments exceed stock", () => {
    // Not clamped: a negative position is real information — it is oversold —
    // and hiding it at zero would understate the quantity needed to recover.
    expect(
      inventoryPosition({ on_hand: 10, reserved: 0, on_order: 0, committed: 40 })
    ).toBe(-30)
  })
})

describe("protectionPeriod", () => {
  it("is lead time plus review period plus transit", () => {
    expect(
      protectionPeriod({
        lead_time_days: 7,
        review_period_days: 3,
        transit_days: 1,
      })
    ).toBe(11)
  })
})

describe("safetyStock", () => {
  const base = {
    protection_period_days: 10,
    mean_daily_demand: 20,
    demand_stddev: 5,
    lead_time_stddev_days: 2,
    service_level_percent: 95,
  }

  it("combines demand variability and lead-time variability", () => {
    // σ_P = sqrt(10 × 25 + 400 × 4) = sqrt(1850) ≈ 43.01
    const result = safetyStock(base)
    expect(result.sigma_p).toBeCloseTo(43.012, 2)
    expect(result.safety_stock).toBeCloseTo(1.645 * 43.012, 2)
  })

  it("still carries a buffer when only lead time varies", () => {
    // An engine that tracked demand variability alone would put this at zero
    // and be short every time the vendor was late.
    const result = safetyStock({ ...base, demand_stddev: 0 })
    expect(result.safety_stock).toBeGreaterThan(0)
  })

  it("still carries a buffer when only demand varies", () => {
    const result = safetyStock({ ...base, lead_time_stddev_days: 0 })
    expect(result.safety_stock).toBeGreaterThan(0)
  })

  it("is zero when nothing varies at all", () => {
    const result = safetyStock({
      ...base,
      demand_stddev: 0,
      lead_time_stddev_days: 0,
    })
    expect(result.safety_stock).toBe(0)
  })

  it("grows with the service level", () => {
    const modest = safetyStock({ ...base, service_level_percent: 90 })
    const strict = safetyStock({ ...base, service_level_percent: 99 })
    expect(strict.safety_stock).toBeGreaterThan(modest.safety_stock)
  })
})

describe("cycleCoverDays", () => {
  it("uses the vendor's order cycle when it is long enough", () => {
    expect(cycleCoverDays(14)).toBe(14)
  })

  it("floors a vendor with no calendar at a week", () => {
    // Without the floor, a vendor with no calendar falls back to the run
    // frequency — typically one day — and S collapses onto ROP, leaving the
    // MOQ to silently decide every quantity the system ever orders.
    expect(cycleCoverDays(null)).toBe(MIN_CYCLE_COVER_DAYS)
    expect(cycleCoverDays(1)).toBe(MIN_CYCLE_COVER_DAYS)
  })
})

describe("orderQuantity", () => {
  const base = {
    mean_daily_demand: 20,
    protection_period_days: 10,
    cycle_cover_days: 7,
    safety_stock: 70,
    inventory_position: 100,
    max_quantity: null,
    reorder_point: 270,
  }

  it("brings the position up to the computed target", () => {
    // S = 20 × 17 + 70 = 410; Q = 410 − 100 = 310
    const result = orderQuantity(base)
    expect(result.order_up_to).toBe(410)
    expect(result.raw_quantity).toBe(310)
    expect(result.exceptions).toEqual([])
  })

  it("treats max_quantity as a CAP, never as the target", () => {
    // The FRD read this field as the order-up-to level. A stored absolute level
    // cannot respond to demand or lead time, which is the reason the feature
    // exists — so the formula computes the target and this only limits it.
    const result = orderQuantity({ ...base, max_quantity: 300 })
    expect(result.order_up_to).toBe(410)
    expect(result.capped_target).toBe(300)
    expect(result.raw_quantity).toBe(200)
  })

  it("leaves the target alone when the cap is above it", () => {
    const result = orderQuantity({ ...base, max_quantity: 1000 })
    expect(result.capped_target).toBe(410)
    expect(result.raw_quantity).toBe(310)
  })

  it("flags a cap set below the reorder point", () => {
    // The item triggers on every run and can never be filled. Absorbing this
    // silently under-stocks it indefinitely while the run reports success.
    const result = orderQuantity({ ...base, max_quantity: 200 })
    expect(result.exceptions).toContain("max_below_reorder_point")
  })

  it("never returns a negative quantity", () => {
    const result = orderQuantity({ ...base, inventory_position: 900 })
    expect(result.raw_quantity).toBe(0)
  })

  it("orders more, not less, when the position is negative", () => {
    const result = orderQuantity({ ...base, inventory_position: -50 })
    expect(result.raw_quantity).toBe(460)
  })
})

describe("shouldReorder", () => {
  it("triggers below the reorder point", () => {
    expect(
      shouldReorder({ inventory_position: 269, reorder_point: 270 })
    ).toBe(true)
  })

  it("does not trigger exactly at the reorder point", () => {
    // At the point, the buffer is intact by definition. Triggering here would
    // order on every run for an item sitting steady at its target.
    expect(
      shouldReorder({ inventory_position: 270, reorder_point: 270 })
    ).toBe(false)
  })
})

describe("calculateReplenishment — the whole chain", () => {
  const base = {
    lead_time_days: 7,
    review_period_days: 3,
    transit_days: 1,
    on_hand: 100,
    reserved: 0,
    on_order: 0,
    committed: 0,
    mean_daily_demand: 20,
    demand_stddev: 5,
    lead_time_stddev_days: 2,
    service_level_percent: 95,
    max_quantity: null,
    vendor_order_cycle_days: 14,
    lead_time_observation_count: 12,
  }

  it("returns every intermediate, not just the answer", () => {
    // The intermediates ARE the explanation. A suggestion showing only a
    // quantity cannot be checked by whoever approves it.
    const result = calculateReplenishment(base)

    expect(result.protection_period_days).toBe(11)
    expect(result.inventory_position).toBe(100)
    expect(result.cycle_cover_days).toBe(14)
    expect(result.sigma_p).toBeGreaterThan(0)
    expect(result.safety_stock).toBeGreaterThan(0)
    expect(result.reorder_point).toBeGreaterThan(0)
    expect(result.order_up_to).toBeGreaterThan(result.reorder_point)
    expect(result.raw_quantity).toBeGreaterThan(0)
    expect(result.should_reorder).toBe(true)
  })

  it("holds the order-up-to level above the reorder point", () => {
    // If these ever converge, Q_raw at the moment of trigger is ~0 and the MOQ
    // decides every order. That is the degenerate case the C floor prevents.
    const result = calculateReplenishment({
      ...base,
      vendor_order_cycle_days: null,
    })
    expect(result.cycle_cover_days).toBe(MIN_CYCLE_COVER_DAYS)
    expect(result.order_up_to).toBeGreaterThan(result.reorder_point)
  })

  it("flags an unproven lead time without altering the arithmetic", () => {
    const proven = calculateReplenishment(base)
    const unproven = calculateReplenishment({
      ...base,
      lead_time_observation_count: 2,
    })

    expect(unproven.exceptions).toContain("lead_time_unproven")
    expect(proven.exceptions).not.toContain("lead_time_unproven")
    // The flag reports; the caller supplies the pessimistic σ_L. Silently
    // inflating the buffer here would make the two indistinguishable.
    expect(unproven.safety_stock).toBeCloseTo(proven.safety_stock, 6)
  })

  it("does not trigger when goods are already on order", () => {
    // EC-11: this is what stops the engine suggesting the same purchase twice.
    const result = calculateReplenishment({ ...base, on_order: 500 })
    expect(result.should_reorder).toBe(false)
    expect(result.raw_quantity).toBe(0)
  })

  it("triggers when approved indents have committed the stock away", () => {
    const result = calculateReplenishment({
      ...base,
      on_hand: 400,
      committed: 350,
    })
    expect(result.inventory_position).toBe(50)
    expect(result.should_reorder).toBe(true)
  })

  it("reports a cap below the trigger and still returns a usable quantity", () => {
    const result = calculateReplenishment({ ...base, max_quantity: 50 })
    expect(result.exceptions).toContain("max_below_reorder_point")
    expect(result.raw_quantity).toBeGreaterThanOrEqual(0)
  })
})
