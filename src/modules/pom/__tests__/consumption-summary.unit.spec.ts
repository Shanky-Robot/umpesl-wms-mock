/**
 * Unit tests — Consumption averaging (F4.1)
 * Spec ref: §4.1 ("mean daily |quantity| of CONSUMING movements over
 *           rule.consumption_window_days"), EC-5, EC-13.
 *
 * ADDED during implementation. `evaluateReorder` is handed a rate and a history
 * length; this is the function that DERIVES them from the ledger, and it is
 * what actually decides whether an item reports `insufficient_history`. Testing
 * the engine while stubbing this would leave the more error-prone half — date
 * windows and which movement types count — unverified.
 */

import { summariseConsumption } from "../reorder-engine"
import { MovementType, type ConsumingMovement } from "../types"

const NOW = new Date("2026-08-07T00:00:00.000Z")

/** `daysAgo` days before NOW, so tests read as "a week ago" not as epochs. */
function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 86_400_000)
}

function movement(
  over: Partial<ConsumingMovement> = {}
): ConsumingMovement {
  return {
    movement_type: MovementType.INDENT_ISSUE,
    quantity: -10,
    occurred_at: daysAgo(1),
    ...over,
  }
}

describe("summariseConsumption — which movements count (§4.1, EC-13)", () => {
  it.each([
    [MovementType.INDENT_ISSUE, -10],
    [MovementType.WASTAGE, -10],
  ])("counts %s as consumption", (movement_type, quantity) => {
    const r = summariseConsumption(
      [movement({ movement_type, quantity, occurred_at: daysAgo(10) })],
      30,
      NOW
    )

    expect(r.consumption_rate_per_day).toBe(1)
  })

  it("counts wastage, unlike forecasting will", () => {
    // Replenishment must replace binned stock — the shelf still needs filling.
    // Demand forecasting must NOT, or it learns to predict spoilage as sales.
    const r = summariseConsumption(
      [
        movement({ movement_type: MovementType.WASTAGE, quantity: -30, occurred_at: daysAgo(10) }),
      ],
      30,
      NOW
    )

    expect(r.consumption_rate_per_day).toBe(3)
  })

  it.each([
    [MovementType.GRN_RECEIPT, 50],
    [MovementType.PO_RECEIPT, 50],
    [MovementType.TRANSFER_IN, 50],
  ])("does not count %s toward the RATE — a receipt is not demand", (movement_type, quantity) => {
    const r = summariseConsumption(
      [movement({ movement_type, quantity, occurred_at: daysAgo(10) })],
      30,
      NOW
    )

    expect(r.consumption_rate_per_day).toBe(0)
    // ...but it DOES establish that the item was being watched here. See the
    // `no_demand` case below for why that distinction has to exist.
    expect(r.history_days).toBe(10)
  })

  it("ignores transfers out in the RATE — the stock arrived somewhere else", () => {
    // Counting a transfer as demand would order replacements at BOTH ends.
    const r = summariseConsumption(
      [
        movement({
          movement_type: MovementType.TRANSFER_OUT,
          quantity: -40,
          occurred_at: daysAgo(10),
        }),
      ],
      30,
      NOW
    )

    expect(r.consumption_rate_per_day).toBe(0)
  })

  it("counts a NEGATIVE adjustment but not a positive one", () => {
    const negative = summariseConsumption(
      [
        movement({
          movement_type: MovementType.ADJUSTMENT,
          quantity: -20,
          occurred_at: daysAgo(10),
        }),
      ],
      30,
      NOW
    )
    const positive = summariseConsumption(
      [
        movement({
          movement_type: MovementType.ADJUSTMENT,
          quantity: 20,
          occurred_at: daysAgo(10),
        }),
      ],
      30,
      NOW
    )

    expect(negative.consumption_rate_per_day).toBe(2)
    expect(positive.consumption_rate_per_day).toBe(0)
  })
})

describe("summariseConsumption — the window (§4.1)", () => {
  it("excludes movements older than the window", () => {
    const r = summariseConsumption(
      [
        movement({ quantity: -100, occurred_at: daysAgo(45) }),
        movement({ quantity: -10, occurred_at: daysAgo(10) }),
      ],
      30,
      NOW
    )

    // Only the recent 10 units count, over 10 days of observed history.
    expect(r.consumption_rate_per_day).toBe(1)
    expect(r.history_days).toBe(10)
  })

  it("divides by the history that EXISTS, not the width of the window", () => {
    // 30 units over the 3 days we have data for is 10/day. Dividing by the
    // 30-day window would report 1/day and under-order by a factor of ten.
    const r = summariseConsumption(
      [
        movement({ quantity: -10, occurred_at: daysAgo(3) }),
        movement({ quantity: -10, occurred_at: daysAgo(2) }),
        movement({ quantity: -10, occurred_at: daysAgo(1) }),
      ],
      30,
      NOW
    )

    expect(r.history_days).toBe(3)
    expect(r.consumption_rate_per_day).toBe(10)
  })

  it("never reports more history than the window allows", () => {
    const r = summariseConsumption(
      [movement({ quantity: -10, occurred_at: daysAgo(29) })],
      30,
      NOW
    )

    expect(r.history_days).toBeLessThanOrEqual(30)
  })

  it("treats same-day data as one day of history, not zero", () => {
    // Dividing by zero days would produce Infinity; reporting zero days would
    // wrongly claim there is no history at all.
    const r = summariseConsumption(
      [movement({ quantity: -10, occurred_at: NOW })],
      30,
      NOW
    )

    expect(r.history_days).toBe(1)
    expect(r.consumption_rate_per_day).toBe(10)
  })

  it("ignores movements dated in the future", () => {
    const r = summariseConsumption(
      [
        movement({
          quantity: -10,
          occurred_at: new Date(NOW.getTime() + 86_400_000),
        }),
      ],
      30,
      NOW
    )

    expect(r.history_days).toBe(0)
  })
})

describe("summariseConsumption — no history is not no demand (EC-5)", () => {
  it("reports zero history for an empty ledger", () => {
    const r = summariseConsumption([], 30, NOW)

    expect(r).toEqual({ consumption_rate_per_day: 0, history_days: 0 })
  })

  it("reports HISTORY WITH NO DEMAND when the window holds only receipts", () => {
    // The distinction the engine relies on: history_days 0 means "chase the
    // data", a rate of 0 WITH history means "stop stocking this". An item
    // received five days ago and not sold since is the second case — and if
    // this returned 0 days, `no_demand` would be unreachable, because zero
    // consumption would always also mean zero history.
    const r = summariseConsumption(
      [
        movement({
          movement_type: MovementType.GRN_RECEIPT,
          quantity: 100,
          occurred_at: daysAgo(5),
        }),
      ],
      30,
      NOW
    )

    expect(r).toEqual({ consumption_rate_per_day: 0, history_days: 5 })
  })

  it("reports no history when the last movement predates the window", () => {
    // Nothing was observed inside the averaging window, so no rate can be
    // computed from it — a real data-completeness gap, not evidence of zero
    // demand.
    const r = summariseConsumption(
      [movement({ quantity: -10, occurred_at: daysAgo(45) })],
      30,
      NOW
    )

    expect(r.history_days).toBe(0)
  })

  it("accepts string dates, as they arrive from the database", () => {
    const r = summariseConsumption(
      [movement({ quantity: -10, occurred_at: daysAgo(10).toISOString() })],
      30,
      NOW
    )

    expect(r.consumption_rate_per_day).toBe(1)
  })
})
