/**
 * Unit tests — Demand aggregation (F5.1 Phase 1)
 * Spec ref: §3.3 (store-only series), §Demand interface.
 * PRD ref:  FR-1…FR-7, PA-1, PA-2, PA-3, PA-4, EC-1.
 *
 * The three behaviours worth the most scrutiny:
 *
 * 1. **Stockout exclusion (PA-3).** The FRD calls this "the single most damaging
 *    feedback loop in the system": a stockout produces zero sales, which teaches
 *    the engine demand fell, which suppresses the next order, which extends the
 *    stockout. It must be closed in Phase 1, not deferred.
 * 2. **Summing stores, not averaging them (PA-2).** An item fast in three stores
 *    and dead in seven is a fast item at the warehouse.
 * 3. **Source honesty (PA-1).** A degraded signal must be visibly degraded, and
 *    a mixed set takes the worst rank present.
 */

import {
  aggregateDemand,
  bucketMovementsByDay,
  markStockouts,
  type DemandRow,
} from "../demand-aggregation"
import { DemandSource } from "../models/item-daily-demand"

const FROM = new Date("2026-07-01T00:00:00.000Z")
const TO = new Date("2026-07-30T00:00:00.000Z")

function day(offset: number): Date {
  return new Date(FROM.getTime() + offset * 86_400_000)
}

function row(over: Partial<DemandRow> = {}): DemandRow {
  return {
    inventory_item_id: "iitem_1",
    location_id: "sloc_store_a",
    date: day(0),
    units: 10,
    source: DemandSource.POS_SALE,
    was_stockout: false,
    excluded: false,
    ...over,
  }
}

/** A full window of steady demand at one store. */
function steadyWindow(units = 10, store = "sloc_store_a"): DemandRow[] {
  return Array.from({ length: 30 }, (_, i) =>
    row({ date: day(i), units, location_id: store })
  )
}

describe("aggregateDemand — the basics", () => {
  it("averages daily units across the window", () => {
    const signal = aggregateDemand(steadyWindow(10), FROM, TO)

    expect(signal.mean_daily_units).toBe(10)
    expect(signal.sample_days).toBe(30)
    expect(signal.is_reliable).toBe(true)
  })

  it("reports dispersion, not just a mean", () => {
    // A buffer cannot be sized defensibly from a mean alone.
    const rows = [
      ...Array.from({ length: 15 }, (_, i) => row({ date: day(i), units: 0 })),
      ...Array.from({ length: 15 }, (_, i) =>
        row({ date: day(i + 15), units: 20 })
      ),
    ]

    const signal = aggregateDemand(rows, FROM, TO)

    expect(signal.mean_daily_units).toBe(10)
    expect(signal.std_dev_daily_units).toBe(10)
  })

  it("returns an empty signal for an empty window", () => {
    const signal = aggregateDemand([], FROM, TO)

    expect(signal.mean_daily_units).toBe(0)
    expect(signal.sample_days).toBe(0)
    expect(signal.is_reliable).toBe(false)
    expect(signal.source).toBe("none")
  })

  it("ignores rows outside the window", () => {
    const rows = [
      row({ date: new Date("2026-06-01T00:00:00.000Z"), units: 1000 }),
      ...steadyWindow(10),
    ]

    expect(aggregateDemand(rows, FROM, TO).mean_daily_units).toBe(10)
  })
})

describe("aggregateDemand — stockout exclusion (PA-3, EC-1)", () => {
  it("excludes stockout days from the average", () => {
    // 27 days at 10, 3 days stocked out. The stockout zeros must not drag the
    // rate down — that is what suppresses the order that ends the stockout.
    const rows = [
      ...Array.from({ length: 27 }, (_, i) => row({ date: day(i), units: 10 })),
      ...Array.from({ length: 3 }, (_, i) =>
        row({ date: day(27 + i), units: 0, was_stockout: true })
      ),
    ]

    const signal = aggregateDemand(rows, FROM, TO)

    expect(signal.mean_daily_units).toBe(10)
    expect(signal.sample_days).toBe(27)
    expect(signal.excluded_days).toBe(3)
  })

  it("would report a lower rate if stockouts counted — the loop this closes", () => {
    const withStockouts = [
      ...Array.from({ length: 27 }, (_, i) => row({ date: day(i), units: 10 })),
      ...Array.from({ length: 3 }, (_, i) =>
        row({ date: day(27 + i), units: 0, was_stockout: true })
      ),
    ]
    const ifCounted = withStockouts.map((r) => ({ ...r, was_stockout: false }))

    // 270/30 = 9 rather than the true 10. A 10% under-estimate compounding
    // every cycle is how an item never recovers from one outage.
    expect(aggregateDemand(ifCounted, FROM, TO).mean_daily_units).toBe(9)
    expect(aggregateDemand(withStockouts, FROM, TO).mean_daily_units).toBe(10)
  })

  it("honours an explicit exclusion flag as well as a stockout", () => {
    const rows = [
      ...Array.from({ length: 29 }, (_, i) => row({ date: day(i), units: 10 })),
      row({ date: day(29), units: 500, excluded: true }),
    ]

    // A past promotion inflates history and must not set the baseline (EC-12).
    expect(aggregateDemand(rows, FROM, TO).mean_daily_units).toBe(10)
  })

  it("reports no demand rather than zero when every day was a stockout", () => {
    const rows = Array.from({ length: 30 }, (_, i) =>
      row({ date: day(i), units: 0, was_stockout: true })
    )

    const signal = aggregateDemand(rows, FROM, TO)

    // Zero would be the most damaging possible answer: it says "stop ordering"
    // about an item that has been unavailable for a month.
    expect(signal.sample_days).toBe(0)
    expect(signal.is_reliable).toBe(false)
    expect(signal.excluded_days).toBe(30)
  })

  it("keeps a day where one store stocked out and another sold", () => {
    const rows = [
      row({ date: day(0), units: 10, location_id: "sloc_a" }),
      row({
        date: day(0),
        units: 0,
        location_id: "sloc_b",
        was_stockout: true,
      }),
    ]

    const signal = aggregateDemand(rows, FROM, TO)

    // Discarding the whole day would throw away a real sale to protect against
    // a missing one.
    expect(signal.sample_days).toBe(1)
    expect(signal.mean_daily_units).toBe(10)
  })
})

describe("aggregateDemand — warehouse aggregation (PA-2)", () => {
  it("SUMS stores per day rather than averaging them", () => {
    const rows = [
      ...steadyWindow(10, "sloc_a"),
      ...steadyWindow(6, "sloc_b"),
      ...steadyWindow(4, "sloc_c"),
    ]

    // 20/day at the warehouse, not the 6.67 an average of stores would give.
    expect(aggregateDemand(rows, FROM, TO).mean_daily_units).toBe(20)
  })

  it("treats an item fast in one store and dead in nine as a fast item", () => {
    const rows = [
      ...steadyWindow(50, "sloc_fast"),
      ...Array.from({ length: 9 }, (_, s) =>
        steadyWindow(0, `sloc_dead_${s}`)
      ).flat(),
    ]

    // Averaging stores would report 5/day and under-order by a factor of ten.
    expect(aggregateDemand(rows, FROM, TO).mean_daily_units).toBe(50)
  })
})

describe("aggregateDemand — source honesty (PA-1, FR-3)", () => {
  it("reports the source when it is uniform", () => {
    expect(aggregateDemand(steadyWindow(10), FROM, TO).source).toBe(
      DemandSource.POS_SALE
    )
  })

  it("takes the WORST rank when sources are mixed", () => {
    const rows = [
      ...Array.from({ length: 20 }, (_, i) =>
        row({ date: day(i), source: DemandSource.POS_SALE })
      ),
      ...Array.from({ length: 10 }, (_, i) =>
        row({
          date: day(20 + i),
          location_id: "sloc_b",
          source: DemandSource.INDENT_REQUESTED,
        })
      ),
    ]

    // A total is only as trustworthy as its weakest contributor. Reporting
    // `pos_sale` for a figure that is partly guesswork would be the misleading
    // answer, and rank 3 is knowingly poor.
    expect(aggregateDemand(rows, FROM, TO).source).toBe(
      DemandSource.INDENT_REQUESTED
    )
  })
})

describe("aggregateDemand — reliability threshold (PA-4)", () => {
  it("marks a thin sample unreliable rather than trusting it", () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      row({ date: day(i), units: 10 })
    )

    const signal = aggregateDemand(rows, FROM, TO)

    expect(signal.sample_days).toBe(5)
    expect(signal.is_reliable).toBe(false)
    // The rate is still computed — the caller decides whether to fall back.
    expect(signal.mean_daily_units).toBe(10)
  })

  it("trusts a sample at the threshold", () => {
    const rows = Array.from({ length: 14 }, (_, i) =>
      row({ date: day(i), units: 10 })
    )

    expect(aggregateDemand(rows, FROM, TO).is_reliable).toBe(true)
  })
})

describe("markStockouts — telling an outage from genuine zero demand", () => {
  it("marks a day with no sales and no stock", () => {
    const [result] = markStockouts([
      { date: day(0), units: 0, closing_balance: 0 },
    ])

    expect(result.was_stockout).toBe(true)
  })

  it("does NOT mark a day with no sales but stock on the shelf", () => {
    const [result] = markStockouts([
      { date: day(0), units: 0, closing_balance: 40 },
    ])

    // Genuine zero demand. The two look identical from the till alone, and
    // conflating them is what makes the feedback loop so hard to see.
    expect(result.was_stockout).toBe(false)
  })

  it("does not mark a day that sold, whatever the closing balance", () => {
    const [result] = markStockouts([
      { date: day(0), units: 12, closing_balance: 0 },
    ])

    // Sold out during the day, but demand WAS observed.
    expect(result.was_stockout).toBe(false)
  })
})

describe("bucketMovementsByDay — ledger to daily rows (§3.3)", () => {
  const movement = (over: Record<string, unknown> = {}) => ({
    inventory_item_id: "iitem_1",
    location_id: "sloc_store_a",
    quantity: -10,
    movement_type: "adjustment",
    occurred_at: day(0),
    ...over,
  })

  it("combines several movements on one day into one row", () => {
    const rows = bucketMovementsByDay([
      movement({ quantity: -4 }),
      movement({ quantity: -6 }),
    ])

    // Three sales in a day is one day of demand, not three. Treating each
    // movement as an observation would overstate the variance badly.
    expect(rows).toHaveLength(1)
    expect(rows[0].units).toBe(10)
  })

  it("counts wastage as consumption (EC-13)", () => {
    const rows = bucketMovementsByDay([
      movement({ movement_type: "wastage", quantity: -5 }),
    ])

    expect(rows[0].units).toBe(5)
    expect(rows[0].source).toBe(DemandSource.WASTAGE)
  })

  it("ignores receipts — a delivery is not a sale", () => {
    const rows = bucketMovementsByDay([
      movement({ movement_type: "grn_receipt", quantity: 100 }),
      movement({ movement_type: "po_receipt", quantity: 100 }),
    ])

    expect(rows).toHaveLength(0)
  })

  it("ignores warehouse issues — the store side already counts them", () => {
    const rows = bucketMovementsByDay([
      movement({ movement_type: "indent_issue", quantity: -60 }),
    ])

    // One dispatch writes two ledger rows. Counting both doubles the demand.
    expect(rows).toHaveLength(0)
  })

  it("keeps days and locations separate", () => {
    const rows = bucketMovementsByDay([
      movement({ occurred_at: day(0) }),
      movement({ occurred_at: day(1) }),
      movement({ location_id: "sloc_store_b" }),
    ])

    expect(rows).toHaveLength(3)
  })
})
