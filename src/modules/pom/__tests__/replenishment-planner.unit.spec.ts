/**
 * Unit tests — the replenishment planner (F5.1 §6.2, Phase 2).
 *
 * This is where the pieces meet, so the tests are about WIRING rather than
 * arithmetic: that the chosen vendor's lead time is the one that sized the
 * protection period, that a halt reports its reason instead of vanishing, and
 * that a short budget sacrifices the item with the most cover rather than the
 * one that happens to be expensive.
 */

import {
  allocateBudget,
  planReplenishment,
  UNPROVEN_LEAD_TIME_STDDEV_DAYS,
  type PlanInput,
  type SuggestionPlan,
} from "../replenishment-planner"
import type { SourcingCandidate } from "../vendor-selection"

const TODAY = new Date("2026-09-01T00:00:00.000Z")

function candidate(over: Partial<SourcingCandidate> = {}): SourcingCandidate {
  return {
    vendor_item_id: "vi_1",
    vendor_id: "vend_a",
    vendor_name: "Vendor A",
    vendor_status: "active",
    is_active: true,
    is_preferred: true,
    priority_rank: null,
    unit_price: "10",
    lead_time_days: null,
    vendor_lead_time_days: 7,
    lead_time_stddev_days: 1,
    lead_time_observation_count: 12,
    contract_id: null,
    contract_expires_at: null,
    reliability_score: null,
    min_order_quantity: null,
    order_multiple: null,
    case_pack_size: null,
    ...over,
  }
}

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    inventory_item_id: "iitem_1",
    location_id: "sloc_wh",
    today: TODAY,
    demand: {
      mean_daily_units: 20,
      std_dev_daily_units: 5,
      sample_days: 30,
      source: "store_sales",
      is_reliable: true,
    },
    position: { on_hand: 100, reserved: 0, on_order: 0, committed: 0 },
    rule: {
      service_level_percent: 95,
      min_sample_days: 14,
      target_cycle_cover_days: 14,
      manual_rop: null,
      max_quantity: null,
      transit_days: 1,
    },
    profile: {
      shelf_life_cap: null,
      capacity_cap: null,
      case_pack_size: null,
      order_multiple: null,
    },
    candidates: [candidate()],
    vendor_order_calendar: ["mon", "thu"],
    vendor_fill_rate_bps: null,
    vendor_min_order_value: null,
    scheduled_receipts: [],
    demand_overrides: [],
    budget_cap_units: null,
    ...over,
  }
}

describe("planReplenishment — the happy path", () => {
  it("recommends an order and reports every term behind it", () => {
    const plan = planReplenishment(input())

    expect(plan.status).toBe("ok")
    expect(plan.should_order).toBe(true)
    expect(plan.final_quantity).toBeGreaterThan(0)
    expect(plan.vendor_id).toBe("vend_a")
    expect(plan.protection_period_days).toBeGreaterThan(0)
    expect(plan.projected_depletion_date).not.toBeNull()
    expect(plan.recommended_order_date).not.toBeNull()
  })

  it("sizes the protection period from the CHOSEN vendor's lead time", () => {
    // The wiring that matters: picking vendor B then buffering for vendor A's
    // lead time would produce a confident, wrong number.
    const plan = planReplenishment(
      input({
        candidates: [
          candidate({ vendor_id: "vend_slow", vendor_lead_time_days: 30 }),
        ],
      })
    )
    // P = L(30) + R + T(1); R is 0–6 days depending on the calendar.
    expect(plan.lead_time_days).toBe(30)
    expect(plan.protection_period_days).toBeGreaterThanOrEqual(31)
  })

  it("prefers the item-level lead time over the vendor default", () => {
    const plan = planReplenishment(
      input({ candidates: [candidate({ lead_time_days: 3 })] })
    )
    expect(plan.lead_time_days).toBe(3)
  })

  it("takes R from the vendor calendar, not from a run frequency", () => {
    // Today is Tuesday the 1st; the next Mon/Thu slot is Thursday the 3rd.
    const plan = planReplenishment(input())
    expect(plan.review_period_days).toBe(2)
  })

  it("records the deciding rung and the vendors it rejected", () => {
    const plan = planReplenishment(
      input({
        candidates: [
          candidate({ vendor_id: "vend_a", is_preferred: true }),
          candidate({
            vendor_item_id: "vi_2",
            vendor_id: "vend_hold",
            vendor_status: "hold",
            is_preferred: false,
          }),
        ],
      })
    )

    expect(plan.vendor_deciding_step).toBe("is_preferred")
    expect(plan.decision_basis.vendors_excluded).toEqual([
      expect.objectContaining({ vendor_id: "vend_hold" }),
    ])
  })
})

describe("planReplenishment — the halts, each reported", () => {
  it("halts with no_vendor when nothing can be sourced", () => {
    // Silently skipping is how an item stays out of stock for a month with
    // nobody ever seeing a reason.
    const plan = planReplenishment(input({ candidates: [] }))
    expect(plan.status).toBe("no_vendor")
    expect(plan.should_order).toBe(false)
    expect(plan.exception_codes).toContain("no_vendor")
  })

  it("halts with no_demand when there is nothing to replenish toward", () => {
    const plan = planReplenishment(
      input({
        demand: {
          mean_daily_units: 0,
          std_dev_daily_units: 0,
          sample_days: 30,
          source: "store_sales",
          is_reliable: true,
        },
      })
    )
    expect(plan.status).toBe("no_demand")
  })

  it("halts on a sample shorter than the rule's minimum", () => {
    // PA-4: the engine falls back rather than trusting sparse data.
    const plan = planReplenishment(
      input({
        demand: {
          mean_daily_units: 20,
          std_dev_daily_units: 5,
          sample_days: 3,
          source: "store_sales",
          is_reliable: true,
        },
      })
    )
    expect(plan.status).toBe("insufficient_history")
  })

  it("halts on an unreliable signal even when the sample looks long enough", () => {
    const plan = planReplenishment(
      input({
        demand: {
          mean_daily_units: 20,
          std_dev_daily_units: 5,
          sample_days: 60,
          source: "store_sales",
          is_reliable: false,
        },
      })
    )
    expect(plan.status).toBe("insufficient_history")
  })

  it("reports not_required WITH the terms, not as a blank", () => {
    // A buyer asking "why wasn't this ordered?" needs the position and the
    // trigger it was measured against, not an absence.
    const plan = planReplenishment(
      input({
        position: { on_hand: 5_000, reserved: 0, on_order: 0, committed: 0 },
      })
    )
    expect(plan.status).toBe("not_required")
    expect(plan.should_order).toBe(false)
    expect(plan.reorder_point).toBeGreaterThan(0)
    expect(plan.vendor_id).toBe("vend_a")
  })

  it("does not run the constraints when nothing is needed", () => {
    // MOQ against a zero quantity would manufacture an order.
    const plan = planReplenishment(
      input({
        position: { on_hand: 5_000, reserved: 0, on_order: 0, committed: 0 },
        candidates: [candidate({ min_order_quantity: 500 })],
      })
    )
    expect(plan.final_quantity).toBeNull()
    expect(plan.constraint_trail).toEqual([])
  })
})

describe("planReplenishment — degraded inputs stay visible", () => {
  it("buffers pessimistically for an unproven lead time and says so", () => {
    // A vendor with no history is not a vendor with perfect reliability.
    const unproven = planReplenishment(
      input({
        candidates: [
          candidate({
            lead_time_stddev_days: null,
            lead_time_observation_count: 1,
          }),
        ],
      })
    )
    const proven = planReplenishment(input())

    expect(unproven.exception_codes).toContain("lead_time_unproven")
    expect(unproven.safety_stock).toBeGreaterThan(proven.safety_stock)
    expect(UNPROVEN_LEAD_TIME_STDDEV_DAYS).toBeGreaterThan(0)
  })

  it("labels an assumed order calendar rather than hiding it", () => {
    const plan = planReplenishment(input({ vendor_order_calendar: null }))
    expect(plan.exception_codes).toContain("order_calendar_assumed")
    expect(plan.review_period_days).toBe(0)
  })

  it("flags a constraint conflict as an exception needing a person", () => {
    const plan = planReplenishment(
      input({
        profile: {
          shelf_life_cap: 30,
          capacity_cap: null,
          case_pack_size: null,
          order_multiple: null,
        },
        candidates: [candidate({ min_order_quantity: 500 })],
      })
    )

    expect(plan.status).toBe("exception")
    expect(plan.requires_human_decision).toBe(true)
    expect(plan.decision_basis.capped_quantity).toBe(30)
    expect(plan.decision_basis.raised_quantity).toBe(500)
  })
})

describe("planReplenishment — manual overrides", () => {
  it("lets a manual reorder point decide the TRIGGER", () => {
    const plan = planReplenishment(
      input({
        position: { on_hand: 400, reserved: 0, on_order: 0, committed: 0 },
        rule: { ...input().rule, manual_rop: 1_000 },
      })
    )
    expect(plan.reorder_point).toBe(1_000)
    expect(plan.should_order).toBe(true)
    expect(plan.decision_basis.manual_rop_used).toBe(true)
  })

  it("still takes the QUANTITY from the formula", () => {
    // A manual trigger with no computed target would have nothing to order up
    // to, leaving the MOQ to decide every quantity.
    const plan = planReplenishment(
      input({ rule: { ...input().rule, manual_rop: 1_000 } })
    )
    expect(plan.order_up_to).toBeGreaterThan(0)
    expect(plan.final_quantity).toBeGreaterThan(0)
  })
})

describe("allocateBudget", () => {
  const plan = (over: Partial<SuggestionPlan>): SuggestionPlan =>
    ({
      inventory_item_id: "iitem_x",
      should_order: true,
      final_quantity: 10,
      unit_price: "10",
      days_of_cover: 5,
      exception_codes: [],
      ...over,
    }) as SuggestionPlan

  it("leaves everything alone when the budget covers it", () => {
    const result = allocateBudget(
      [plan({ inventory_item_id: "a" }), plan({ inventory_item_id: "b" })],
      1_000
    )
    expect(result.trimmed).toEqual([])
    expect(result.plans.every((p) => p.should_order)).toBe(true)
  })

  it("does nothing when no budget is set", () => {
    const result = allocateBudget([plan({ inventory_item_id: "a" })], null)
    expect(result.trimmed).toEqual([])
  })

  it("sacrifices the line with the MOST cover first", () => {
    // Days of cover, not value: the item that can most afford to wait goes
    // first. Sorting by price would sacrifice whatever happens to be expensive,
    // which is unrelated to what runs out soonest.
    const result = allocateBudget(
      [
        plan({ inventory_item_id: "urgent", days_of_cover: 2 }),
        plan({ inventory_item_id: "comfortable", days_of_cover: 40 }),
      ],
      100
    )

    expect(result.trimmed.map((t) => t.inventory_item_id)).toEqual([
      "comfortable",
    ])
    expect(
      result.plans.find((p) => p.inventory_item_id === "urgent")?.should_order
    ).toBe(true)
  })

  it("sacrifices an item with no projected depletion before any that has one", () => {
    const result = allocateBudget(
      [
        plan({ inventory_item_id: "depletes", days_of_cover: 90 }),
        plan({ inventory_item_id: "never", days_of_cover: null }),
      ],
      100
    )
    expect(result.trimmed.map((t) => t.inventory_item_id)).toEqual(["never"])
  })

  it("drops a line whole rather than part-filling it", () => {
    // A partial order that misses the vendor's MOQ gets rejected, so half an
    // order is often worth nothing at all.
    const result = allocateBudget(
      [
        plan({ inventory_item_id: "a", days_of_cover: 2 }),
        plan({ inventory_item_id: "b", days_of_cover: 40 }),
      ],
      150
    )
    const trimmedPlan = result.plans.find((p) => p.inventory_item_id === "b")!
    expect(trimmedPlan.final_quantity).toBe(0)
    expect(trimmedPlan.exception_codes).toContain("budget_trimmed")
  })

  it("ignores lines that were never going to be ordered", () => {
    const result = allocateBudget(
      [
        plan({ inventory_item_id: "a", days_of_cover: 2 }),
        plan({
          inventory_item_id: "skip",
          should_order: false,
          final_quantity: null,
        }),
      ],
      1_000
    )
    expect(result.total_value).toBe("100")
    expect(result.trimmed).toEqual([])
  })
})
