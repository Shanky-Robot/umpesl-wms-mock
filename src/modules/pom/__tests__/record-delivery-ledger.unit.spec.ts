/**
 * Unit tests — Vendor receipt posts to the ledger (F5.1 Phase 0)
 * Spec ref: §0.1 (the defect), §3.1 (rejected stock), §3.8 (lead-time capture),
 *           §6.1 (workflow order and compensation).
 * PRD ref:  FR-42…FR-45, NFR-1.
 *
 * **Why this file exists.** `record-delivery` updated the purchase order and
 * never touched warehouse stock. F4.1's spec planned the ledger posting and it
 * was not built, so on-hand did not reflect anything the warehouse bought — and
 * nothing failed, because only the demo seed ever wrote a `po_receipt`.
 *
 * The replenishment engine reads that position. A silent gap there produces a
 * confidently wrong order quantity, which is worse than no engine at all.
 *
 * The doubles here deliberately model the LEDGER as the thing that moves stock,
 * because the F4.1 correction I-1 was a case of two writers each adjusting the
 * balance and a dispatch of 60 moving 120.
 */

import { createMedusaContainer, Modules } from "@medusajs/framework/utils"

import { asValue } from "../../../lib/di"
import { POM_MODULE } from "../../pom"
import { STOCK_LEDGER } from "../stock-ledger-factory"
import { recordDeliveryWorkflow } from "../../../workflows/pom/record-delivery"

interface World {
  warehouseQty: number
  movements: { quantity: number; movement_type: string; unit_cost?: number }[]
  deliveries: Record<string, unknown>[]
  observations: Record<string, unknown>[]
  lineRemaining: number
}

const PO_ID = "po_1"
const LINE_ID = "poli_1"
const ITEM_ID = "iitem_1"
const WAREHOUSE = "sloc_wh"

function makeWorld(): World {
  return {
    warehouseQty: 100,
    movements: [],
    deliveries: [],
    observations: [],
    lineRemaining: 40,
  }
}

/**
 * @param poOverrides Fields to change on the purchase order — used to model a
 * legacy PO with no destination location.
 * @param lineOverrides Fields to change on the line item.
 */
function makeContainer(
  world: World,
  poOverrides: Record<string, unknown> = {},
  lineOverrides: Record<string, unknown> = {}
) {
  const container = createMedusaContainer()

  const purchaseOrder = {
    id: PO_ID,
    po_number: "PO-2026-0001",
    vendor_id: "vend_1",
    status: "approved",
    location_id: WAREHOUSE,
    origin: "manual",
    order_date: new Date("2026-08-01T00:00:00.000Z"),
    ...poOverrides,
  }

  const lineItem = {
    id: LINE_ID,
    purchase_order_id: PO_ID,
    inventory_item_id: ITEM_ID,
    description: "Rice 25kg",
    quantity_ordered: 100,
    quantity_delivered: 60,
    status: "partially_delivered",
    ...lineOverrides,
  }

  container.register(
    STOCK_LEDGER,
    asValue({
      // Mirrors production: the ledger is the single writer that pairs a
      // movement with its balance change.
      record: jest.fn(
        async (m: {
          quantity: number
          movement_type: string
          unit_cost?: number
        }) => {
          world.warehouseQty += m.quantity
          world.movements.push({
            quantity: m.quantity,
            movement_type: m.movement_type,
            unit_cost: m.unit_cost,
          })
          return { id: `mov_${world.movements.length}` }
        }
      ),
      reverse: jest.fn(async (id: string) => {
        const original = world.movements[Number(id.split("_")[1]) - 1]
        world.warehouseQty -= original.quantity
        world.movements.push({
          quantity: -original.quantity,
          movement_type: original.movement_type,
        })
      }),
    })
  )

  // The workflow engine calls the grouped-event methods on finish, not just
  // `emit` — a bare `{ emit }` double crashes the orchestrator after the last
  // step, which looks like a workflow failure rather than a missing stub.
  container.register(
    Modules.EVENT_BUS,
    asValue({
      emit: jest.fn(async () => undefined),
      releaseGroupedEvents: jest.fn(async () => undefined),
      clearGroupedEvents: jest.fn(async () => undefined),
    })
  )

  container.register(
    POM_MODULE,
    asValue({
      retrievePurchaseOrder: jest.fn(async () => purchaseOrder),
      retrievePurchaseOrderLineItem: jest.fn(async () => lineItem),
      listPurchaseOrderLineItems: jest.fn(async () => [
        { ...lineItem, quantity_delivered: 100 - world.lineRemaining },
      ]),
      // Returns an array of the UPDATED line, carrying the running received
      // total — which is what tells the observation step whether this receipt
      // completed the order.
      updatePurchaseOrderLineItems: jest.fn(async () => [
        {
          ...lineItem,
          quantity_ordered: 100,
          quantity_received: 100 - world.lineRemaining,
        },
      ]),
      // Returns an ARRAY — the status step takes `[0]`, and a bare object here
      // makes the emit step read `.id` of undefined three steps later.
      updatePurchaseOrders: jest.fn(async () => [purchaseOrder]),

      createPurchaseOrderDeliveries: jest.fn(
        async (data: Record<string, unknown>) => {
          const row = { id: `pod_${world.deliveries.length + 1}`, ...data }
          world.deliveries.push(row)
          return row
        }
      ),
      updatePurchaseOrderDeliveries: jest.fn(
        async (data: { id: string; [k: string]: unknown }) => {
          const row = world.deliveries.find((d) => d.id === data.id)
          if (row) Object.assign(row, data)
          return row
        }
      ),
      deletePurchaseOrderDeliveries: jest.fn(async (ids: string[]) => {
        world.deliveries = world.deliveries.filter(
          (d) => !ids.includes(d.id as string)
        )
      }),

      listVendorLeadTimeObservations: jest.fn(async () => [
        ...world.observations,
      ]),
      createVendorLeadTimeObservations: jest.fn(
        async (data: Record<string, unknown>) => {
          const row = { id: `obs_${world.observations.length + 1}`, ...data }
          world.observations.push(row)
          return row
        }
      ),
      updateVendorLeadTimeObservations: jest.fn(
        async (data: { id: string; [k: string]: unknown }) => {
          const row = world.observations.find((o) => o.id === data.id)
          if (row) Object.assign(row, data)
          return row
        }
      ),
      deleteVendorLeadTimeObservations: jest.fn(async (ids: string[]) => {
        world.observations = world.observations.filter(
          (o) => !ids.includes(o.id as string)
        )
      }),
    })
  )

  return container
}

const DELIVERY = {
  purchase_order_id: PO_ID,
  line_item_id: LINE_ID,
  delivery_date: new Date("2026-08-08T00:00:00.000Z"),
  quantity_delivered: 40,
  received_by: "user_1",
}

describe("record-delivery — posts to the stock ledger (§0.1, FR-43)", () => {
  it("writes a po_receipt movement and raises the warehouse balance", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    expect(world.movements).toHaveLength(1)
    expect(world.movements[0]).toMatchObject({
      quantity: 40,
      movement_type: "po_receipt",
    })
    expect(world.warehouseQty).toBe(140)
  })

  it("marks the delivery as posted", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    expect(world.deliveries[0]).toMatchObject({ ledger_posted: true })
  })

  it("posts only what is sellable, excluding rejected stock (§3.1)", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({
      input: {
        ...DELIVERY,
        quantity_delivered: 40,
        quantity_rejected: 15,
        rejection_reason: "damaged in transit",
      },
    })

    // Rejected goods are physically present and not sellable. Counting them is
    // how an engine concludes it has cover it does not have.
    expect(world.movements[0]).toMatchObject({ quantity: 25 })
    expect(world.warehouseQty).toBe(125)
  })

  it("carries unit cost onto the movement when supplied", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({
      input: { ...DELIVERY, unit_cost: 250 },
    })

    expect(world.movements[0]).toMatchObject({ unit_cost: 250 })
  })

  it("moves stock exactly once — the ledger is the only writer (I-1)", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    // F4.1's double-deduction bug: a workflow step adjusted inventory AND the
    // ledger adjusted it again, so 60 units moved 120.
    const ledgerTotal = world.movements.reduce((n, m) => n + m.quantity, 0)
    expect(world.warehouseQty - 100).toBe(ledgerTotal)
  })
})

describe("record-delivery — legacy orders degrade, never fail (§0.1)", () => {
  it("records the receipt unposted when the PO has no destination", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(
      makeContainer(world, { location_id: null })
    ).run({ input: DELIVERY })

    // The goods DID arrive. Refusing to record that would be worse than
    // recording it as unposted; the flag makes the gap queryable.
    expect(world.deliveries).toHaveLength(1)
    expect(world.deliveries[0]).toMatchObject({ ledger_posted: false })
    expect(world.movements).toHaveLength(0)
  })

  it("records the receipt unposted when the line has no inventory item", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(
      makeContainer(world, {}, { inventory_item_id: null, part_id: null })
    ).run({ input: DELIVERY })

    expect(world.deliveries[0]).toMatchObject({ ledger_posted: false })
    expect(world.movements).toHaveLength(0)
  })

  it("falls back to part_id where it carries the inventory item", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(
      makeContainer(world, {}, { inventory_item_id: null, part_id: ITEM_ID })
    ).run({ input: DELIVERY })

    expect(world.movements).toHaveLength(1)
  })

  it("posts nothing when the entire delivery is rejected", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({
      input: {
        ...DELIVERY,
        quantity_delivered: 20,
        quantity_rejected: 20,
        rejection_reason: "all spoiled",
      },
    })

    expect(world.movements).toHaveLength(0)
    expect(world.warehouseQty).toBe(100)
  })
})

describe("record-delivery — lead-time observation (§3.8, FR-44)", () => {
  it("captures the measured wait from order date to receipt", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    expect(world.observations).toHaveLength(1)
    expect(world.observations[0]).toMatchObject({
      vendor_id: "vend_1",
      inventory_item_id: ITEM_ID,
      purchase_order_id: PO_ID,
      lead_time_days: 7, // 1 Aug → 8 Aug
    })
  })

  it("records a manual order's observation too (FR-45)", async () => {
    const world = makeWorld()

    // A manually bought item still teaches the engine. Excluding manual orders
    // would bias the measured spread toward whatever the engine itself ordered.
    await recordDeliveryWorkflow(
      makeContainer(world, { origin: "manual" })
    ).run({ input: DELIVERY })

    expect(world.observations[0]).toMatchObject({ po_origin: "manual" })
  })

  it("marks completion when the receipt satisfies the line", async () => {
    const world = makeWorld()
    world.lineRemaining = 0

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    expect(world.observations[0]).toMatchObject({ was_complete: true })
    expect(world.observations[0].full_receipt_at).not.toBeNull()
  })

  it("leaves completion open on a partial first receipt", async () => {
    const world = makeWorld()
    world.lineRemaining = 40

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    // A partial first delivery is a different fact from a complete one, and
    // averaging them would flatter a vendor who habitually ships half on time.
    expect(world.observations[0]).toMatchObject({
      was_complete: false,
      full_receipt_at: null,
    })
  })

  it("does not add a second observation for a later instalment", async () => {
    const world = makeWorld()
    world.observations.push({
      id: "obs_1",
      purchase_order_id: PO_ID,
      inventory_item_id: ITEM_ID,
      was_complete: false,
      full_receipt_at: null,
    })
    world.lineRemaining = 0

    await recordDeliveryWorkflow(makeContainer(world)).run({ input: DELIVERY })

    // First receipt is what the buyer waited for; later instalments update
    // completion rather than diluting the measurement with a second row.
    expect(world.observations).toHaveLength(1)
    expect(world.observations[0]).toMatchObject({ was_complete: true })
  })

  it("captures nothing when the order has no date to measure from", async () => {
    const world = makeWorld()

    await recordDeliveryWorkflow(
      makeContainer(world, { order_date: null })
    ).run({ input: DELIVERY })

    // A zero would silently drag the vendor's mean down, which is worse than
    // an absent observation.
    expect(world.observations).toHaveLength(0)
  })
})
