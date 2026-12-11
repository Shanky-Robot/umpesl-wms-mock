/**
 * Unit tests — Reorder suggestion engine (F4.1)
 * Spec ref: §4.1 (suggestion contract, post-review), §3.9 (ReorderRule),
 *           §5 (ReorderEngine is I/O-free), §14.
 * PRD ref:  FR-25…FR-30, EC-4, EC-5, EC-6, EC-10, EC-11.
 *
 * TDD: `ReorderEngine` does not exist yet; every case must fail until it does.
 *
 * REGENERATED after the pre-implementation review. The previous version asserted
 * semantics the spec never defined — chiefly that `safety_stock` consumed cover,
 * and it ignored `reorder_point` entirely. Those tests would have passed against
 * an implementation matching the tests rather than the intent. The spec now
 * states both (§4.1 C-1/C-3) and this file follows it.
 *
 * The engine is a PURE function over injected data (spec §5) — no container, no
 * database. That is deliberate: it is the component forecasting will later
 * replace a term inside, so it has to be cheap to re-verify.
 */

import { evaluateReorder } from "../reorder-engine"
import type { ReorderInput, ReorderSuggestion, ReorderVendor } from "../types"

// ─── Fixtures ─────────────────────────────────────────────────────────────────

/**
 * Baseline that does NOT suggest: 100 available against 5/day is 20 days of
 * cover, well beyond the 7-day lead time. Each test moves one variable so a
 * failure names its own cause.
 */
/**
 * Sourcing terms as their own helper, so cases that vary one vendor term spread
 * a NON-NULL value: `ReorderInput["vendor"]` is nullable, and spreading it makes
 * every field optional, which no longer satisfies the contract.
 */
function baseVendor(): ReorderVendor {
  return {
    vendor_id: "vend_1",
    lead_time_days: 7,
    min_order_quantity: 1,
    order_multiple: 1,
    item_lead_time_days: null,
  }
}

function baseInput(overrides: Partial<ReorderInput> = {}): ReorderInput {
  return {
    inventory_item_id: "invitem_fast",
    location_id: "sloc_warehouse",
    stocked_quantity: 100,
    reserved_quantity: 0,
    incoming_quantity: 0,
    consumption_rate_per_day: 5,
    history_days: 60,
    rule: {
      min_quantity: 20,
      max_quantity: 200,
      safety_stock: 0,
      reorder_point: null,
      review_period_days: 1,
      consumption_window_days: 30,
    },
    vendor: baseVendor(),
    ...overrides,
  }
}

function withRule(over: Partial<ReorderInput["rule"]>): ReorderInput {
  return { ...baseInput(), rule: { ...baseInput().rule, ...over } }
}

describe("ReorderEngine — cover calculation (FR-25, §4.1)", () => {
  it("does not suggest while cover exceeds the lead time", () => {
    const r = evaluateReorder(baseInput())

    expect(r.status).toBe("ok")
    expect(r.should_order).toBe(false)
    expect(r.days_of_cover).toBe(20)
  })

  it("suggests once cover falls to the lead time", () => {
    // 35 available ÷ 5/day = 7 days, exactly the lead time.
    const r = evaluateReorder(baseInput({ stocked_quantity: 35 }))

    expect(r.should_order).toBe(true)
    expect(r.days_of_cover).toBe(7)
  })

  it("excludes reserved stock from availability (FR-8)", () => {
    const r = evaluateReorder(
      baseInput({ stocked_quantity: 60, reserved_quantity: 40 })
    )

    expect(r.available).toBe(20)
    expect(r.days_of_cover).toBe(4)
    expect(r.should_order).toBe(true)
  })

  it("counts stock already on order, so an acted-on suggestion does not repeat (EC-11)", () => {
    const r = evaluateReorder(
      baseInput({ stocked_quantity: 20, incoming_quantity: 100 })
    )

    expect(r.on_order).toBe(100)
    expect(r.should_order).toBe(false)
  })
})

describe("ReorderEngine — safety_stock is a QUANTITY (§4.1 C-1)", () => {
  it("withholds safety stock from effective cover", () => {
    // 50 available, 30 held back ⇒ 20 usable ⇒ 4 days cover ⇒ suggest.
    const r = evaluateReorder({
      ...withRule({ safety_stock: 30 }),
      stocked_quantity: 50,
    })

    expect(r.effective_stock).toBe(20)
    expect(r.days_of_cover).toBe(4)
    expect(r.should_order).toBe(true)
  })

  it("does not suggest for the same stock when no buffer is held", () => {
    const r = evaluateReorder(baseInput({ stocked_quantity: 50 }))

    expect(r.effective_stock).toBe(50)
    expect(r.days_of_cover).toBe(10)
    expect(r.should_order).toBe(false)
  })

  it("is deducted after on-order is added, not before", () => {
    // available 20 + on_order 100 − safety 30 = 90 ⇒ 18 days ⇒ no suggestion.
    const r = evaluateReorder({
      ...withRule({ safety_stock: 30 }),
      stocked_quantity: 20,
      incoming_quantity: 100,
    })

    expect(r.effective_stock).toBe(90)
    expect(r.should_order).toBe(false)
  })

  it("never reports negative cover when the buffer exceeds stock", () => {
    const r = evaluateReorder({
      ...withRule({ safety_stock: 500 }),
      stocked_quantity: 50,
    })

    expect(r.should_order).toBe(true)
    expect(r.days_of_cover).toBeGreaterThanOrEqual(0)
  })
})

describe("ReorderEngine — reorder_point overrides cover (§4.1 C-3)", () => {
  it("suggests on the threshold even when cover looks healthy", () => {
    // 40 on hand at 1/day is 40 days cover — the cover rule would NOT suggest.
    // An explicit reorder point of 50 must win.
    const r = evaluateReorder({
      ...withRule({ reorder_point: 50 }),
      stocked_quantity: 40,
      consumption_rate_per_day: 1,
    })

    expect(r.should_order).toBe(true)
    expect(r.decision_basis).toBe("reorder_point")
  })

  it("does NOT suggest above the threshold even when cover looks thin", () => {
    // 60 on hand at 20/day is 3 days cover against a 7-day lead time — the
    // cover rule would suggest. The explicit threshold of 50 must still win.
    const r = evaluateReorder({
      ...withRule({ reorder_point: 50 }),
      stocked_quantity: 60,
      consumption_rate_per_day: 20,
    })

    expect(r.should_order).toBe(false)
    expect(r.decision_basis).toBe("reorder_point")
  })

  it("counts on-order stock against the threshold", () => {
    const r = evaluateReorder({
      ...withRule({ reorder_point: 50 }),
      stocked_quantity: 20,
      incoming_quantity: 40, // 60 total, above the point
      consumption_rate_per_day: 20,
    })

    expect(r.should_order).toBe(false)
  })

  it("falls back to the cover calculation when no threshold is set", () => {
    const r = evaluateReorder(baseInput({ stocked_quantity: 35 }))

    expect(r.decision_basis).toBe("days_of_cover")
    expect(r.should_order).toBe(true)
  })

  it("still evaluates the threshold when history is thin — it needs no rate", () => {
    // This is the practical value of an explicit point: it works on day one,
    // before any consumption history exists.
    const r = evaluateReorder({
      ...withRule({ reorder_point: 50 }),
      stocked_quantity: 10,
      consumption_rate_per_day: 0,
      history_days: 0,
    })

    expect(r.should_order).toBe(true)
    expect(r.decision_basis).toBe("reorder_point")
  })
})

describe("ReorderEngine — lead time resolution (FR-6, EC-6)", () => {
  it("prefers the item-specific lead time over the vendor default", () => {
    const r = evaluateReorder(
      baseInput({
        stocked_quantity: 60, // 12 days cover
        vendor: { ...baseVendor(), item_lead_time_days: 14 },
      })
    )

    expect(r.lead_time_days).toBe(14)
    expect(r.lead_time_source).toBe("vendor_item")
    expect(r.should_order).toBe(true)
  })

  it("falls back to the vendor lead time and reports the fallback", () => {
    const r = evaluateReorder(baseInput())

    expect(r.lead_time_days).toBe(7)
    expect(r.lead_time_source).toBe("vendor_default")
  })
})

describe("ReorderEngine — suggested quantity (FR-27, EC-10)", () => {
  it("orders up to the maximum, net of stock on hand and on order", () => {
    const r = evaluateReorder(
      baseInput({ stocked_quantity: 20, incoming_quantity: 30 })
    )

    expect(r.suggested_quantity).toBe(150) // 200 − 20 − 30
  })

  it("rounds up to the vendor's order multiple", () => {
    const r = evaluateReorder(
      baseInput({
        stocked_quantity: 20,
        incoming_quantity: 30,
        vendor: { ...baseVendor(), order_multiple: 24 },
      })
    )

    expect(r.suggested_quantity).toBe(168) // 7 packs, never 6.25
    expect(r.suggested_quantity! % 24).toBe(0)
  })

  it("raises a sub-minimum shortfall to the vendor minimum, and says so (EC-10)", () => {
    const r = evaluateReorder({
      ...withRule({ reorder_point: 200, max_quantity: 200 }),
      stocked_quantity: 190,
      vendor: { ...baseVendor(), min_order_quantity: 50 },
    })

    expect(r.should_order).toBe(true)
    expect(r.suggested_quantity).toBe(50)
    expect(r.quantity_raised_to_minimum).toBe(true)
  })

  it("satisfies both the minimum and the multiple when they disagree", () => {
    // MOQ 50 in packs of 24 ⇒ 72, the first multiple at or above the minimum.
    const r = evaluateReorder({
      ...withRule({ reorder_point: 200, max_quantity: 200 }),
      stocked_quantity: 190,
      vendor: {
        ...baseVendor(),
        min_order_quantity: 50,
        order_multiple: 24,
      },
    })

    expect(r.suggested_quantity).toBe(72)
    expect(r.suggested_quantity! % 24).toBe(0)
    expect(r.suggested_quantity!).toBeGreaterThanOrEqual(50)
  })

  it("never suggests a non-positive quantity when it says to order", () => {
    const r = evaluateReorder(baseInput({ stocked_quantity: 5 }))

    expect(r.should_order).toBe(true)
    expect(r.suggested_quantity!).toBeGreaterThan(0)
  })
})

describe("ReorderEngine — status enum (§4.1)", () => {
  it("returns insufficient_history when the window holds no data (EC-5)", () => {
    const r = evaluateReorder(
      baseInput({ consumption_rate_per_day: 0, history_days: 0 })
    )

    expect(r.status).toBe("insufficient_history")
    expect(r.should_order).toBe(false)
    // Not zero demand — this is a data-completeness problem to chase, and
    // conflating the two would silently suppress the item for ever.
    expect(r.days_of_cover).toBeNull()
  })

  it("returns no_demand for a full window of genuinely zero consumption", () => {
    const r = evaluateReorder(
      baseInput({ consumption_rate_per_day: 0, history_days: 60 })
    )

    expect(r.status).toBe("no_demand")
    expect(r.should_order).toBe(false)
  })

  it("returns no_vendor when nothing can be sourced (EC-4)", () => {
    const r = evaluateReorder(baseInput({ vendor: null }))

    expect(r.status).toBe("no_vendor")
    expect(r.should_order).toBe(false)
    expect(r.suggested_quantity).toBeNull()
  })

  it("returns ok for a normally evaluated rule", () => {
    expect(evaluateReorder(baseInput()).status).toBe("ok")
  })

  it("only ever returns a documented status", () => {
    const allowed = ["ok", "insufficient_history", "no_demand", "no_vendor"]
    const cases = [
      baseInput(),
      baseInput({ vendor: null }),
      baseInput({ consumption_rate_per_day: 0, history_days: 0 }),
      baseInput({ consumption_rate_per_day: 0, history_days: 60 }),
      { ...withRule({ reorder_point: 50 }), stocked_quantity: 10 },
    ]

    for (const c of cases) {
      expect(allowed).toContain(evaluateReorder(c).status)
    }
  })
})

describe("ReorderEngine — explainability (FR-28)", () => {
  it("returns every term behind the decision", () => {
    const r: ReorderSuggestion = evaluateReorder({
      ...withRule({ safety_stock: 10 }),
      stocked_quantity: 30,
    })

    // A user will not act on a number they cannot interrogate, so each term of
    // the calculation is part of the contract, not debug output.
    expect(r).toMatchObject({
      available: 30,
      on_order: 0,
      safety_stock: 10,
      effective_stock: 20,
      consumption_rate_per_day: 5,
      lead_time_days: 7,
      days_of_cover: 4,
      should_order: true,
      decision_basis: "days_of_cover",
    })
    expect(r.vendor_id).toBe("vend_1")
  })

  it("is a pure function — identical input yields identical output", () => {
    const input = baseInput({ stocked_quantity: 42 })

    expect(evaluateReorder(input)).toEqual(evaluateReorder(input))
  })

  it("does not mutate its input", () => {
    const input = baseInput({ stocked_quantity: 42 })
    const snapshot = JSON.parse(JSON.stringify(input))

    evaluateReorder(input)

    expect(input).toEqual(snapshot)
  })
})
