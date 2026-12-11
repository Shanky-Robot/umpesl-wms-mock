/**
 * Unit tests — the replenishment run (F5.1 §6.2, Phase 2).
 *
 * The decision itself is tested in the planner's suite. What is tested here is
 * everything the run adds on top: that a warehouse is required, that a run
 * always leaves a row saying what happened, that on-order counts what is
 * OUTSTANDING rather than what was ordered, and that a failure marks the row
 * failed instead of leaving it running forever.
 */

import { executeReplenishmentRun } from "../replenishment-run-service"

const NOW = new Date("2026-09-01T00:00:00.000Z")
const WAREHOUSE = "sloc_wh"

interface Captured {
  created: Record<string, unknown>[]
  updates: Record<string, unknown>[]
  suggestions: Record<string, unknown>[]
}

function makeDeps(
  overrides: Partial<Record<string, unknown[]>> = {},
  captured: Captured = { created: [], updates: [], suggestions: [] }
) {
  const rows = {
    locationProfiles: [
      { stock_location_id: WAREHOUSE, location_type: "warehouse" },
    ],
    reorderRules: [
      {
        inventory_item_id: "iitem_1",
        location_id: WAREHOUSE,
        consumption_window_days: 30,
        min_sample_days: 14,
        max_quantity: null,
        manual_rop: null,
        target_cycle_cover_days: 14,
      },
    ],
    inventoryLevels: [
      { inventory_item_id: "iitem_1", stocked_quantity: 100, reserved_quantity: 0 },
    ],
    itemProfiles: [],
    vendorItems: [
      {
        id: "vi_1",
        vendor_id: "vend_a",
        inventory_item_id: "iitem_1",
        unit_price: 10,
        is_preferred: true,
        is_active: true,
      },
    ],
    vendors: [
      {
        id: "vend_a",
        name: "Vendor A",
        status: "active",
        lead_time_days: 7,
        lead_time_stddev_days: 1,
        lead_time_observation_count: 12,
        order_calendar: ["mon", "thu"],
      },
    ],
    purchaseOrders: [],
    purchaseOrderLines: [],
    indents: [],
    indentLines: [],
    demandOverrides: [],
    ...overrides,
  } as Record<string, unknown[]>

  const pom = {
    listLocationProfiles: jest.fn(async () => rows.locationProfiles),
    listReorderRules: jest.fn(async () => rows.reorderRules),
    listItemProfiles: jest.fn(async () => rows.itemProfiles),
    listVendorItems: jest.fn(async () => rows.vendorItems),
    listVendors: jest.fn(async () => rows.vendors),
    listPurchaseOrders: jest.fn(async () => rows.purchaseOrders),
    listPurchaseOrderLineItems: jest.fn(async () => rows.purchaseOrderLines),
    listIndents: jest.fn(async () => rows.indents),
    listIndentLines: jest.fn(async () => rows.indentLines),
    listDemandOverrides: jest.fn(async () => rows.demandOverrides),
    createReplenishmentRuns: jest.fn(async (data: Record<string, unknown>) => {
      captured.created.push(data)
      return { id: "run_1", ...data }
    }),
    updateReplenishmentRuns: jest.fn(async (data: Record<string, unknown>) => {
      captured.updates.push(data)
      return {}
    }),
    createReorderSuggestions: jest.fn(
      async (data: Record<string, unknown>[]) => {
        captured.suggestions.push(...data)
        return data
      }
    ),
  }

  const inventory = {
    listInventoryLevels: jest.fn(async () => rows.inventoryLevels),
  }

  const demand = {
    getDemand: jest.fn(async (_query: { from_date: Date; to_date: Date }) => ({
      mean_daily_units: 20,
      std_dev_daily_units: 5,
      sample_days: 30,
      source: "store_sales",
      is_reliable: true,
    })),
  }

  return {
    deps: { pom, inventory, demand } as unknown as RunDeps,
    captured,
    pom,
    demand,
  }
}

/** The dependencies `executeReplenishmentRun` takes. */
type RunDeps = Parameters<typeof executeReplenishmentRun>[0]

const run = (deps: unknown, over: Record<string, unknown> = {}) =>
  executeReplenishmentRun(
    deps as RunDeps,
    { location_id: WAREHOUSE, triggered_by: "test", now: NOW, ...over }
  )

describe("executeReplenishmentRun — warehouses only", () => {
  it("refuses a store, because a store is restocked by indent", async () => {
    const { deps, captured } = makeDeps({
      locationProfiles: [
        { stock_location_id: WAREHOUSE, location_type: "store" },
      ],
    })

    const result = await run(deps)

    expect(result.status).toBe("failed")
    // The row still records the refusal — a run that leaves nothing behind
    // cannot be told apart from a scheduler that never fired.
    expect(captured.updates[0].data).toMatchObject({
      status: "failed",
      error_message: expect.stringMatching(/warehouse/i),
    })
  })

  it("refuses a location with no profile at all", async () => {
    const { deps } = makeDeps({ locationProfiles: [] })
    expect((await run(deps)).status).toBe("failed")
  })
})

describe("executeReplenishmentRun — the happy path", () => {
  it("writes a run, then its suggestions, then completes it", async () => {
    const { deps, captured } = makeDeps()

    const result = await run(deps)

    expect(result.status).toBe("completed")
    expect(captured.created[0]).toMatchObject({
      location_id: WAREHOUSE,
      status: "running",
      triggered_by: "test",
    })
    expect(captured.suggestions).toHaveLength(1)
    expect(captured.updates.at(-1)?.data).toMatchObject({
      status: "completed",
    })
  })

  it("stamps the engine version on the run", async () => {
    // Without it, a suggestion from before a formula correction cannot be told
    // apart from one after.
    const { deps, captured } = makeDeps()
    await run(deps)
    expect(captured.created[0].engine_version).toEqual(expect.any(String))
  })

  it("counts the outcomes by status", async () => {
    const { deps } = makeDeps()
    const result = await run(deps)
    expect(Object.values(result.counts_by_status).reduce((a, b) => a + b, 0)).toBe(
      1
    )
  })

  it("persists the position components, not just the total", async () => {
    // "Why is the position 40 when there are 300 on the shelf?" is answered by
    // the committed column, and a row carrying only the total cannot answer it.
    const { deps, captured } = makeDeps()
    await run(deps)

    expect(captured.suggestions[0]).toMatchObject({
      on_hand: 100,
      reserved: 0,
      on_order: 0,
      committed: 0,
      inventory_position: 100,
    })
  })

  it("stores the demand rate in thousandths", async () => {
    // An integer column truncates 0.4/day to zero, which would produce no
    // safety stock at all for the slow-moving long tail.
    const { deps, captured } = makeDeps()
    await run(deps)
    expect(captured.suggestions[0].mean_daily_demand_milli).toBe(20_000)
  })

  it("completes without writing suggestions when there are no rules", async () => {
    const { deps, captured } = makeDeps({ reorderRules: [] })
    const result = await run(deps)

    expect(result.status).toBe("completed")
    expect(captured.suggestions).toHaveLength(0)
  })
})

describe("executeReplenishmentRun — position inputs", () => {
  it("counts only the OUTSTANDING part of a purchase order line", async () => {
    // A line 80% received has 20% still coming. Counting the full order would
    // hold the position artificially high and stop the item ever reordering.
    const { deps, captured } = makeDeps({
      purchaseOrders: [{ id: "po_1", status: "submitted" }],
      purchaseOrderLines: [
        {
          purchase_order_id: "po_1",
          inventory_item_id: "iitem_1",
          quantity_ordered: 100,
          quantity_received: 80,
        },
      ],
    })

    await run(deps)
    expect(captured.suggestions[0].on_order).toBe(20)
  })

  it("ignores a fully received line", async () => {
    const { deps, captured } = makeDeps({
      purchaseOrders: [{ id: "po_1", status: "submitted" }],
      purchaseOrderLines: [
        {
          purchase_order_id: "po_1",
          inventory_item_id: "iitem_1",
          quantity_ordered: 100,
          quantity_received: 100,
        },
      ],
    })

    await run(deps)
    expect(captured.suggestions[0].on_order).toBe(0)
  })

  it("subtracts stock committed to approved indents", async () => {
    const { deps, captured } = makeDeps({
      indents: [{ id: "ind_1", status: "approved" }],
      indentLines: [
        {
          indent_id: "ind_1",
          inventory_item_id: "iitem_1",
          quantity_approved: 60,
          quantity_dispatched: 10,
        },
      ],
    })

    await run(deps)
    expect(captured.suggestions[0].committed).toBe(50)
    expect(captured.suggestions[0].inventory_position).toBe(50)
  })
})

describe("executeReplenishmentRun — failure", () => {
  it("marks the run failed rather than leaving it running forever", async () => {
    const { deps, captured, pom } = makeDeps()
    pom.listReorderRules.mockRejectedValueOnce(new Error("database is down"))

    const result = await run(deps)

    expect(result.status).toBe("failed")
    expect(captured.updates.at(-1)?.data).toMatchObject({
      status: "failed",
      error_message: "database is down",
    })
  })

  it("still returns the run id after a failure", async () => {
    // The caller needs it to show the user what went wrong.
    const { deps, pom } = makeDeps()
    pom.listVendors.mockRejectedValueOnce(new Error("boom"))
    expect((await run(deps)).run_id).toBe("run_1")
  })
})

describe("executeReplenishmentRun — demand window", () => {
  it("asks for the window the RULE specifies, not a fixed one", async () => {
    const { deps, demand } = makeDeps({
      reorderRules: [
        {
          inventory_item_id: "iitem_1",
          location_id: WAREHOUSE,
          consumption_window_days: 60,
          min_sample_days: 14,
          max_quantity: null,
          manual_rop: null,
          target_cycle_cover_days: 14,
        },
      ],
    })

    await run(deps)

    const query = demand.getDemand.mock.calls[0]?.[0] as {
      from_date: Date
      to_date: Date
    }
    const days = Math.round(
      (query.to_date.getTime() - query.from_date.getTime()) / 86_400_000
    )
    expect(days).toBe(60)
  })
})
