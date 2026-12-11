/**
 * Unit tests — draft orders and their justifications (F5.1 FR-28, Phase 2).
 *
 * The justification is tested as carefully as the arithmetic because it is what
 * the approver actually reads. A sentence that quietly disagrees with the
 * number beside it is worse than no sentence: it manufactures confidence.
 */

import {
  buildDraftOrders,
  explainOrder,
  explainSuggestion,
  reasonChips,
} from "../replenishment-po-builder"
import type { SuggestionPlan } from "../replenishment-planner"

const plan = (over: Partial<SuggestionPlan> = {}): SuggestionPlan =>
  ({
    inventory_item_id: "iitem_1",
    location_id: "sloc_wh",
    status: "ok",
    should_order: true,
    on_hand: 284,
    reserved: 0,
    on_order: 0,
    committed: 0,
    inventory_position: 284,
    mean_daily_demand: 20,
    demand_stddev: 5,
    demand_source: "store_sales",
    sample_days: 90,
    lead_time_days: 7,
    review_period_days: 0,
    transit_days: 0,
    protection_period_days: 7,
    safety_stock: 70,
    reorder_point: 535,
    cycle_cover_days: 14,
    order_up_to: 1412,
    raw_quantity: 1128,
    final_quantity: 1128,
    projected_depletion_date: new Date("2026-09-12T00:00:00.000Z"),
    latest_safe_order_date: new Date("2026-09-05T00:00:00.000Z"),
    recommended_order_date: new Date("2026-09-05T00:00:00.000Z"),
    is_overdue: false,
    days_overdue: 0,
    days_of_cover: 11,
    vendor_id: "vend_a",
    vendor_deciding_step: "is_preferred",
    unit_price: "10",
    constraint_trail: [],
    exception_codes: [],
    requires_human_decision: false,
    decision_basis: {},
    ...over,
  }) as SuggestionPlan

const labels = new Map([["iitem_1", "RICE-25KG"]])

describe("explainSuggestion — an order that is being raised", () => {
  it("states the position, the trigger and the rate in plain words", () => {
    const text = explainSuggestion(plan(), "RICE-25KG")

    expect(text).toContain("RICE-25KG")
    expect(text).toContain("284")
    expect(text).toContain("535")
    expect(text).toContain("20.0 a day")
    expect(text).toContain("7 days to deliver")
  })

  it("names the window the average came from", () => {
    // "It sells 20 a day" is unfalsifiable without saying over what period.
    expect(explainSuggestion(plan(), "RICE-25KG", 90)).toContain("last 90 days")
    expect(explainSuggestion(plan(), "RICE-25KG", 30)).toContain("last 30 days")
  })

  it("says when stock runs low", () => {
    expect(explainSuggestion(plan(), "RICE-25KG")).toContain("12 Sep 2026")
  })

  it("mentions only the constraints that CHANGED the number", () => {
    const text = explainSuggestion(
      plan({
        constraint_trail: [
          { step: "fill_rate", before: 1128, after: 1128, why: "Vendor delivers in full; no uplift" },
          { step: "rounding", before: 1128, after: 1140, why: "Rounded up to the order multiple" },
        ],
      }),
      "RICE-25KG"
    )

    expect(text).toContain("1128 → 1140")
    // Listing steps that did nothing turns the explanation into noise.
    expect(text).not.toContain("no uplift")
  })

  it("flags an overdue line with the date it should have gone", () => {
    const text = explainSuggestion(
      plan({ is_overdue: true, days_overdue: 3 }),
      "RICE-25KG"
    )
    expect(text).toContain("3 days late")
  })

  it("admits when the buffer is cautious rather than measured", () => {
    const text = explainSuggestion(
      plan({ exception_codes: ["lead_time_unproven"] }),
      "RICE-25KG"
    )
    expect(text).toMatch(/not been measured/i)
  })
})

describe("explainSuggestion — the halts explain themselves too", () => {
  it("explains no_vendor without jargon", () => {
    const text = explainSuggestion(
      plan({ status: "no_vendor", should_order: false }),
      "SPICE-MIX"
    )
    expect(text).toMatch(/no supplier is mapped/i)
    expect(text).not.toContain("no_vendor")
  })

  it("explains insufficient history with the actual sample", () => {
    const text = explainSuggestion(
      plan({ status: "insufficient_history", sample_days: 3 }),
      "BROOM"
    )
    expect(text).toContain("3 days")
  })

  it("explains not_required with both numbers", () => {
    const text = explainSuggestion(
      plan({ status: "not_required", should_order: false }),
      "OIL-5L"
    )
    expect(text).toContain("284")
    expect(text).toContain("535")
  })
})

describe("buildDraftOrders", () => {
  it("groups lines into one order per vendor", () => {
    // Minimum order value is assessed per basket, so one PO per item would
    // fail that threshold on nearly everything.
    const { orders } = buildDraftOrders(
      [
        plan(),
        plan({ inventory_item_id: "iitem_2", vendor_id: "vend_a" }),
        plan({ inventory_item_id: "iitem_3", vendor_id: "vend_b" }),
      ],
      labels
    )

    expect(orders).toHaveLength(2)
    expect(orders.find((o) => o.vendor_id === "vend_a")?.lines).toHaveLength(2)
  })

  it("totals the basket value as an exact decimal, not a float", () => {
    const { orders } = buildDraftOrders([plan()], labels)
    expect(orders[0].total_value).toBe("11280")
  })

  it("keeps six-decimal prices exact through to the basket total", () => {
    // The case raised in review: a price carried to six places, multiplied by a
    // realistic quantity. Floats drift far enough across a basket to disagree
    // with the vendor's invoice.
    const { orders } = buildDraftOrders(
      [plan({ unit_price: "9.999998", final_quantity: 1000 })],
      labels
    )

    expect(orders[0].lines[0].line_value).toBe("9999.998")
    expect(orders[0].total_value).toBe("9999.998")
  })

  it("takes the EARLIEST order-by date across the basket", () => {
    // Otherwise the most urgent item arrives late while the order looks fine.
    const { orders } = buildDraftOrders(
      [
        plan({ recommended_order_date: new Date("2026-09-10T00:00:00.000Z") }),
        plan({
          inventory_item_id: "iitem_2",
          recommended_order_date: new Date("2026-09-02T00:00:00.000Z"),
        }),
      ],
      labels
    )

    expect(orders[0].order_by?.toISOString()).toBe("2026-09-02T00:00:00.000Z")
  })

  it("SKIPS a line needing a human decision instead of ordering the cap", () => {
    // Step 7 refused to resolve the conflict; raising an order anyway would
    // resolve it by accident.
    const { orders, skipped } = buildDraftOrders(
      [plan({ requires_human_decision: true })],
      labels
    )

    expect(orders).toHaveLength(0)
    expect(skipped[0].reason).toMatch(/a person has to choose/i)
  })

  it("ignores lines that need nothing", () => {
    const { orders } = buildDraftOrders(
      [plan({ should_order: false, final_quantity: 0 })],
      labels
    )
    expect(orders).toHaveLength(0)
  })

  it("carries a justification onto every line", () => {
    const { orders } = buildDraftOrders([plan()], labels)
    expect(orders[0].lines[0].justification).toContain("RICE-25KG")
  })

  it("falls back to the item id when no label is known", () => {
    const { orders } = buildDraftOrders([plan()], new Map())
    expect(orders[0].lines[0].item_label).toBe("iitem_1")
  })
})

describe("reasonChips — triage at a glance", () => {
  it("gives an unremarkable line no chips at all", () => {
    // Silence is information in a long list: it means nothing needs a second
    // look.
    expect(reasonChips(plan())).toEqual([])
  })

  it("puts overdue first, because it is the only one already a problem", () => {
    const chips = reasonChips(
      plan({
        is_overdue: true,
        days_overdue: 3,
        constraint_trail: [
          { step: "rounding", before: 100, after: 120, why: "Rounded up" },
        ],
      })
    )
    expect(chips[0]).toBe("overdue 3d")
    expect(chips).toContain("rounded up")
  })

  it("names a quantity raised to the vendor minimum", () => {
    const chips = reasonChips(
      plan({
        constraint_trail: [
          { step: "moq", before: 10, after: 50, why: "Below the minimum" },
        ],
      })
    )
    expect(chips).toContain("raised to MOQ")
  })

  it("ignores constraint steps that changed nothing", () => {
    const chips = reasonChips(
      plan({
        constraint_trail: [
          { step: "moq", before: 50, after: 50, why: "Meets the minimum" },
          { step: "rounding", before: 50, after: 50, why: "Already whole" },
        ],
      })
    )
    expect(chips).toEqual([])
  })

  it("surfaces the flags that qualify how much to trust the number", () => {
    const chips = reasonChips(
      plan({ exception_codes: ["lead_time_unproven", "below_min_order_value"] })
    )
    expect(chips).toContain("lead time unproven")
    expect(chips).toContain("under min order")
  })

  it("keeps every chip short enough for a table cell", () => {
    const chips = reasonChips(
      plan({
        is_overdue: true,
        days_overdue: 12,
        exception_codes: ["lead_time_unproven"],
        constraint_trail: [
          { step: "moq", before: 10, after: 50, why: "Below the minimum" },
        ],
      })
    )
    // The whole point of these is scannability — a chip that wraps is a
    // sentence wearing a badge.
    for (const chip of chips) {
      expect(chip.length).toBeLessThanOrEqual(20)
    }
  })
})

describe("explainOrder", () => {
  it("summarises the basket in one sentence", () => {
    const { orders } = buildDraftOrders([plan()], labels)
    const text = explainOrder(orders[0])

    expect(text).toContain("1 item")
    expect(text).toContain("1128 units")
    expect(text).toContain("5 Sep 2026")
  })

  it("surfaces overdue lines in the summary", () => {
    const { orders } = buildDraftOrders(
      [plan({ is_overdue: true, days_overdue: 4 })],
      labels
    )
    expect(explainOrder(orders[0])).toMatch(/4 days overdue/)
  })
})
