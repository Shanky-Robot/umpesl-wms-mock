/**
 * Live smoke test for the F4.1 distribution flow.
 *
 * Runs the REAL workflows against the REAL database and the REAL Medusa
 * Inventory module — the things unit tests with doubles cannot check: the
 * loader registrations, the generated service methods, the inventory call
 * shape, and the append-only trigger.
 *
 * Run with: npx medusa exec ./src/scripts/smoke-distribution.ts
 *
 * It creates a stock location, an inventory item and a level, then indents,
 * dispatches and receives against them. The `stock_movement` rows it writes
 * CANNOT be deleted afterwards (that is the point of the table), so everything
 * is tagged `SMOKE` and scoped to throwaway locations.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import stockLedgerLoader from "../loaders/stock-ledger"
import { POM_MODULE } from "../modules/pom"
import { IndentStatus } from "../modules/pom/models/indent"
import { LocationType } from "../modules/pom/models/location-profile"
import {
  evaluateReorder,
  summariseConsumption,
} from "../modules/pom/reorder-engine"
import type { ConsumingMovement } from "../modules/pom/types"
import type { StockLedgerService } from "../modules/pom/stock-ledger"
import {
  dispatchIndentWorkflow,
  receiveGrnWorkflow,
  STOCK_LEDGER,
} from "../workflows/pom/distribution"

const ACTOR = "smoke-test"

function check(label: string, actual: unknown, expected: unknown): void {
  const pass = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(
    `${pass ? "  ✓" : "  ✗"} ${label}: ${JSON.stringify(actual)}${
      pass ? "" : ` (expected ${JSON.stringify(expected)})`
    }`
  )
  if (!pass) {
    throw new Error(`Smoke check failed: ${label}`)
  }
}

export default async function smokeDistribution(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  // `medusa exec` does not run src/loaders, so the registration the server
  // performs at boot is done explicitly here — which also exercises the loader.
  await stockLedgerLoader(registry)

  const pom = registry.resolve(POM_MODULE)
  const stockLocation = registry.resolve(Modules.STOCK_LOCATION)
  const inventory = registry.resolve(Modules.INVENTORY)
  const ledger = registry.resolve(STOCK_LEDGER) as StockLedgerService

  const stamp = Date.now()

  console.log("\n── Setup ────────────────────────────────────────────────────")

  const warehouse = await stockLocation.createStockLocations({
    name: `SMOKE Warehouse ${stamp}`,
  })
  const store = await stockLocation.createStockLocations({
    name: `SMOKE Store ${stamp}`,
  })
  console.log(`  warehouse ${warehouse.id} / store ${store.id}`)

  const item = await inventory.createInventoryItems({
    sku: `SMOKE-${stamp}`,
    title: "Smoke test item",
  })

  await inventory.createInventoryLevels([
    {
      inventory_item_id: item.id,
      location_id: warehouse.id,
      stocked_quantity: 500,
    },
    { inventory_item_id: item.id, location_id: store.id, stocked_quantity: 0 },
  ])
  console.log(`  item ${item.id}, warehouse seeded with 500`)

  const balanceAt = async (locationId: string): Promise<number> => {
    const [level] = await inventory.listInventoryLevels({
      inventory_item_id: item.id,
      location_id: locationId,
    })
    return Number(level?.stocked_quantity ?? 0)
  }

  console.log("\n── Indent → approve ─────────────────────────────────────────")

  const indent = await pom.createIndentWithLines({
    store_location_id: store.id,
    warehouse_location_id: warehouse.id,
    requested_by: ACTOR,
    lines: [{ inventory_item_id: item.id, quantity_requested: 100 }],
  })
  check("indent status", indent.status, IndentStatus.DRAFT)

  await pom.updateIndentStatus(indent.id, IndentStatus.SUBMITTED)
  await pom.approveIndentLines(
    indent.id,
    [{ inventory_item_id: item.id, quantity_approved: 60 }],
    ACTOR
  )

  const approved = await pom.retrieveIndent(indent.id)
  check("approved status", approved.status, IndentStatus.APPROVED)

  const [approvedLine] = await pom.listIndentLines({ indent_id: indent.id })
  check("requested kept", Number(approvedLine.quantity_requested), 100)
  check("approved recorded", Number(approvedLine.quantity_approved), 60)

  console.log("\n── Dispatch ─────────────────────────────────────────────────")

  const { result: grn } = await dispatchIndentWorkflow(registry).run({
    input: {
      indent_id: indent.id,
      from_location_id: warehouse.id,
      to_location_id: store.id,
      lines: [{ inventory_item_id: item.id, quantity_dispatched: 60 }],
      dispatched_by: ACTOR,
    },
  })

  check("warehouse balance", await balanceAt(warehouse.id), 440)
  check("grn status", grn.status, "dispatched")

  const issues = await pom.listStockMovements({
    inventory_item_id: item.id,
    movement_type: "indent_issue",
  })
  check("issue movements", issues.length, 1)
  check("issue is negative", Number(issues[0].quantity), -60)

  // The whole approved quantity went out, so the indent is done — this is the
  // one place `resolveIndentStatus` runs against real indent lines.
  const dispatched = await pom.retrieveIndent(indent.id)
  check("indent status after dispatch", dispatched.status, IndentStatus.FULFILLED)

  console.log("\n── Receive with a variance ──────────────────────────────────")

  await receiveGrnWorkflow(registry).run({
    input: {
      grn_id: grn.id,
      to_location_id: store.id,
      lines: [
        {
          inventory_item_id: item.id,
          quantity_received: 55,
          variance_reason: "5 damaged in transit",
        },
      ],
      received_by: ACTOR,
    },
  })

  check("store balance", await balanceAt(store.id), 55)

  const [grnLine] = await pom.listGrnLines({ grn_id: grn.id })
  check("dispatched on line", Number(grnLine.quantity_dispatched), 60)
  check("received on line", Number(grnLine.quantity_received), 55)
  check("variance reason", grnLine.variance_reason, "5 damaged in transit")

  console.log("\n── Ledger agrees with balances (NFR-1) ──────────────────────")

  const sumAt = async (locationId: string): Promise<number> => {
    const rows = await pom.listStockMovements({
      inventory_item_id: item.id,
      location_id: locationId,
    })
    return rows.reduce(
      (total: number, row: { quantity: number }) => total + Number(row.quantity),
      0
    )
  }

  check("store ledger == balance", await sumAt(store.id), await balanceAt(store.id))
  check(
    "warehouse ledger delta",
    await sumAt(warehouse.id),
    (await balanceAt(warehouse.id)) - 500
  )

  console.log("\n── Wastage and reason enforcement ───────────────────────────")

  await ledger.record({
    inventory_item_id: item.id,
    location_id: store.id,
    quantity: 10,
    movement_type: "wastage",
    occurred_at: new Date(),
    created_by: ACTOR,
    reason: "expired",
  })
  check("store balance after wastage", await balanceAt(store.id), 45)

  let refusedWithoutReason = false
  try {
    await ledger.record({
      inventory_item_id: item.id,
      location_id: store.id,
      quantity: -1,
      movement_type: "adjustment",
      occurred_at: new Date(),
      created_by: ACTOR,
    })
  } catch {
    refusedWithoutReason = true
  }
  check("adjustment without reason refused", refusedWithoutReason, true)

  console.log("\n── Reorder suggestions (FR-25…FR-30) ────────────────────────")

  // The warehouse profile is what makes this location eligible: suggestions are
  // warehouse-only, because a store short of stock raises an indent instead.
  await pom.createLocationProfiles({
    stock_location_id: warehouse.id,
    location_type: LocationType.WAREHOUSE,
    code: `SMOKE-WH-${stamp}`,
  })

  const vendor = await pom.createVendors({
    vendor_code: `SMOKEV${stamp}`,
    name: `SMOKE Vendor ${stamp}`,
    legal_name: `SMOKE Vendor ${stamp} Pvt Ltd`,
    primary_contact_name: "Smoke Contact",
    primary_contact_email: "smoke@example.test",
    primary_contact_phone: "0000000000",
    address_line_1: "1 Test Road",
    city: "Testville",
    state: "TS",
    postal_code: "000000",
    lead_time_days: 7,
  })
  const vendorRecord = Array.isArray(vendor) ? vendor[0] : vendor

  await pom.upsertVendorItem({
    vendor_id: vendorRecord.id,
    inventory_item_id: item.id,
    unit_price: 1000,
    lead_time_days: 3, // item-level override — must beat the vendor's 7
    min_order_quantity: 1,
    order_multiple: 24,
    is_preferred: true,
    is_active: true,
  })

  await pom.createReorderRules({
    inventory_item_id: item.id,
    location_id: warehouse.id,
    min_quantity: 100,
    max_quantity: 1000,
    safety_stock: 50,
  })

  const movements = (await pom.listStockMovements({
    inventory_item_id: item.id,
    location_id: warehouse.id,
  })) as unknown as ConsumingMovement[]

  const consumption = summariseConsumption(movements, 30, new Date())
  const terms = await pom.getReorderVendorTermsBatch(
    [item.id],
    new Map([[item.id, null]])
  )

  const suggestion = evaluateReorder({
    inventory_item_id: item.id,
    location_id: warehouse.id,
    stocked_quantity: await balanceAt(warehouse.id),
    reserved_quantity: 0,
    incoming_quantity: 0,
    ...consumption,
    rule: {
      min_quantity: 100,
      max_quantity: 1000,
      safety_stock: 50,
      reorder_point: null,
      review_period_days: 1,
      consumption_window_days: 30,
    },
    vendor: terms.get(item.id) ?? null,
  })

  check("suggestion status", suggestion.status, "ok")
  check("lead time from the item mapping", suggestion.lead_time_days, 3)
  check("lead time source", suggestion.lead_time_source, "vendor_item")
  check("respects the order multiple", suggestion.suggested_quantity! % 24, 0)
  // 60 issued today is the only consumption, so the rate reads as 60/day.
  check("consumption rate", suggestion.consumption_rate_per_day, 60)
  // 440 on hand less 50 safety, at 60/day, is 6.5 days against a 3-day lead
  // time — comfortably covered, so NOT ordering is the correct answer.
  check("days of cover", suggestion.days_of_cover, 6.5)
  check("holds off while covered", suggestion.should_order, false)

  // Drop below the lead time and the same rule must fire.
  const shortSuggestion = evaluateReorder({
    inventory_item_id: item.id,
    location_id: warehouse.id,
    stocked_quantity: 100,
    reserved_quantity: 0,
    incoming_quantity: 0,
    ...consumption,
    rule: {
      min_quantity: 100,
      max_quantity: 1000,
      safety_stock: 50,
      reorder_point: null,
      review_period_days: 1,
      consumption_window_days: 30,
    },
    vendor: terms.get(item.id) ?? null,
  })

  check("orders once cover is thin", shortSuggestion.should_order, true)
  check("tops up to the max, in packs", shortSuggestion.suggested_quantity, 912)

  // An item with a rule but no ledger history must say so rather than imply
  // zero demand — the difference between "chase the data" and "stop stocking".
  const coldItem = await inventory.createInventoryItems({
    sku: `SMOKE-COLD-${stamp}`,
    title: "Smoke cold item",
  })
  const coldSummary = summariseConsumption([], 30, new Date())
  const coldSuggestion = evaluateReorder({
    inventory_item_id: coldItem.id,
    location_id: warehouse.id,
    stocked_quantity: 0,
    reserved_quantity: 0,
    incoming_quantity: 0,
    ...coldSummary,
    rule: {
      min_quantity: 10,
      max_quantity: 100,
      safety_stock: 0,
      reorder_point: null,
      review_period_days: 1,
      consumption_window_days: 30,
    },
    vendor: terms.get(item.id) ?? null,
  })

  check("cold item status", coldSuggestion.status, "insufficient_history")
  check("cold item withheld", coldSuggestion.should_order, false)

  console.log("\n── Append-only enforcement (SC-4) ───────────────────────────")

  const knex = registry.resolve("__pg_connection__")
  const movementId = issues[0].id as string

  let updateRefused = false
  try {
    await knex.raw(
      `update stock_movement set quantity = 999 where id = '${movementId}'`
    )
  } catch (error) {
    updateRefused = /append-only|permission denied/i.test(String(error))
  }
  check("UPDATE refused at the database", updateRefused, true)

  let deleteRefused = false
  try {
    await knex.raw(`delete from stock_movement where id = '${movementId}'`)
  } catch (error) {
    deleteRefused = /append-only|permission denied/i.test(String(error))
  }
  check("DELETE refused at the database", deleteRefused, true)

  console.log("\n✓ All distribution smoke checks passed.\n")
}
