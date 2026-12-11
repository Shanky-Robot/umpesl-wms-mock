/**
 * Live check — vendor receipt reaches the stock ledger (F5.1 Phase 0).
 *
 * Run with: npx medusa exec ./src/scripts/smoke-po-receipt.ts
 *
 * **Why this exists despite 15 passing unit tests.** Both of F4.1's worst bugs
 * passed a green unit suite: the ledger double-deducted stock, and every mock
 * agreed with an `adjustInventory` signature Medusa does not have. A double is a
 * statement of what you BELIEVE the collaborator does. This runs the real
 * workflow against the real database and the real Inventory module.
 *
 * Cleans up after itself, including the ledger rows — which needs the
 * append-only trigger dropped and restored, the same deliberate act the demo
 * purge performs.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import stockLedgerLoader from "../loaders/stock-ledger"
import { POM_MODULE } from "../modules/pom"
import { LocationType } from "../modules/pom/models/location-profile"
import { recordDeliveryWorkflow } from "../workflows/pom/record-delivery"

const ACTOR = "smoke-po-receipt"

function check(label: string, actual: unknown, expected: unknown): void {
  const pass = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(
    `  ${pass ? "✓" : "✗"} ${label}: ${JSON.stringify(actual)}${
      pass ? "" : ` (expected ${JSON.stringify(expected)})`
    }`
  )
  if (!pass) {
    throw new Error(`Check failed: ${label}`)
  }
}

export default async function smokePoReceipt(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  // `medusa exec` does not run src/loaders; the server does.
  await stockLedgerLoader(registry)

  const pom = registry.resolve(POM_MODULE)
  const stockLocation = registry.resolve(Modules.STOCK_LOCATION)
  const inventory = registry.resolve(Modules.INVENTORY)
  const knex = registry.resolve("__pg_connection__")

  const stamp = Date.now()

  console.log("\n── Setup ────────────────────────────────────────────────────")

  const warehouse = await stockLocation.createStockLocations({
    name: `PORECEIPT Warehouse ${stamp}`,
  })
  await pom.createLocationProfiles({
    stock_location_id: warehouse.id,
    location_type: LocationType.WAREHOUSE,
    code: `PORCPT-${stamp}`,
  })

  const item = await inventory.createInventoryItems({
    sku: `PORCPT-${stamp}`,
    title: "PO receipt smoke item",
  })
  await inventory.createInventoryLevels([
    {
      inventory_item_id: item.id,
      location_id: warehouse.id,
      stocked_quantity: 100,
    },
  ])

  const vendor = await pom.createVendors({
    vendor_code: `PORCPTV${stamp}`,
    name: `PO Receipt Vendor ${stamp}`,
    legal_name: "Test Vendor Pvt Ltd",
    primary_contact_name: "Contact",
    primary_contact_email: "t@example.test",
    primary_contact_phone: "0000000000",
    address_line_1: "1 Road",
    city: "City",
    state: "ST",
    postal_code: "000000",
    lead_time_days: 7,
  })
  const vendorRecord = Array.isArray(vendor) ? vendor[0] : vendor

  const balance = async (): Promise<number> => {
    const [level] = await inventory.listInventoryLevels({
      inventory_item_id: item.id,
      location_id: warehouse.id,
    })
    return Number(level?.stocked_quantity ?? 0)
  }

  /** A PO in a receivable state, with a line for the smoke item. */
  const makePo = async (locationId: string | null, itemId: string | null) => {
    const po = await pom.createPurchaseOrders({
      po_number: `PO-SMOKE-${stamp}-${Math.random().toString(36).slice(2, 7)}`,
      vendor_id: vendorRecord.id,
      status: "approved",
      location_id: locationId,
      origin: "manual",
      order_date: new Date(Date.now() - 7 * 86_400_000),
      expected_delivery_date: new Date(),
      created_by: ACTOR,
    })
    const poRecord = Array.isArray(po) ? po[0] : po

    const line = await pom.createPurchaseOrderLineItems({
      purchase_order_id: poRecord.id,
      inventory_item_id: itemId,
      description: "Smoke line",
      quantity_ordered: 100,
      unit_price: 500,
      total_price: 50000,
    })
    const lineRecord = Array.isArray(line) ? line[0] : line

    return { po: poRecord, line: lineRecord }
  }

  console.log(`  warehouse ${warehouse.id}, opening balance ${await balance()}`)

  console.log("\n── Receipt posts to the ledger (§0.1) ───────────────────────")

  const good = await makePo(warehouse.id, item.id)
  await recordDeliveryWorkflow(registry).run({
    input: {
      purchase_order_id: good.po.id,
      line_item_id: good.line.id,
      delivery_date: new Date(),
      quantity_delivered: 40,
      received_by: ACTOR,
    },
  })

  check("warehouse balance rose by the delivery", await balance(), 140)

  const receipts = await pom.listStockMovements({
    inventory_item_id: item.id,
    location_id: warehouse.id,
    movement_type: "po_receipt",
  })
  check("one po_receipt movement", receipts.length, 1)
  check("movement is positive", Number(receipts[0].quantity), 40)

  const [delivery] = await pom.listPurchaseOrderDeliveries({
    purchase_order_id: good.po.id,
  })
  check("delivery marked posted", Boolean(delivery.ledger_posted), true)

  console.log("\n── Ledger agrees with the balance (NFR-1) ───────────────────")

  const all = await pom.listStockMovements({
    inventory_item_id: item.id,
    location_id: warehouse.id,
  })
  const ledgerTotal = all.reduce(
    (n: number, m: { quantity: number }) => n + Number(m.quantity),
    0
  )
  // Opening stock was set directly, so the ledger accounts for the DELTA.
  check("ledger total equals the change in balance", ledgerTotal, 40)

  console.log("\n── Lead-time observation (§3.8) ─────────────────────────────")

  const observations = await pom.listVendorLeadTimeObservations({
    purchase_order_id: good.po.id,
  })
  check("one observation captured", observations.length, 1)
  check("measured seven days", Number(observations[0].lead_time_days), 7)
  check(
    "partial receipt is not marked complete",
    Boolean(observations[0].was_complete),
    false
  )
  check("manual origin recorded", observations[0].po_origin, "manual")

  console.log("\n── Rejected stock never posts (§3.1) ────────────────────────")

  const before = await balance()
  const rejecting = await makePo(warehouse.id, item.id)
  await recordDeliveryWorkflow(registry).run({
    input: {
      purchase_order_id: rejecting.po.id,
      line_item_id: rejecting.line.id,
      delivery_date: new Date(),
      quantity_delivered: 30,
      quantity_rejected: 10,
      rejection_reason: "damaged",
      received_by: ACTOR,
    },
  })

  // 30 arrived, 10 unusable: only 20 is stock the warehouse can dispatch.
  check("only the sellable quantity posted", (await balance()) - before, 20)

  console.log("\n── A legacy order degrades, it does not fail ────────────────")

  const legacyBalance = await balance()
  const legacy = await makePo(null, null)
  await recordDeliveryWorkflow(registry).run({
    input: {
      purchase_order_id: legacy.po.id,
      line_item_id: legacy.line.id,
      delivery_date: new Date(),
      quantity_delivered: 25,
      received_by: ACTOR,
    },
  })

  const [legacyDelivery] = await pom.listPurchaseOrderDeliveries({
    purchase_order_id: legacy.po.id,
  })
  check("delivery still recorded", Boolean(legacyDelivery), true)
  check("but flagged unposted", Boolean(legacyDelivery.ledger_posted), false)
  check("and stock unchanged", await balance(), legacyBalance)

  console.log("\n── Cleanup ──────────────────────────────────────────────────")

  const smokePos = [good.po.id, rejecting.po.id, legacy.po.id]
  await pom.deleteVendorLeadTimeObservations(
    (await pom.listVendorLeadTimeObservations({ purchase_order_id: smokePos }))
      .map((o: { id: string }) => o.id)
  )
  await pom.deletePurchaseOrderDeliveries(
    (await pom.listPurchaseOrderDeliveries({ purchase_order_id: smokePos })).map(
      (d: { id: string }) => d.id
    )
  )
  await pom.deletePurchaseOrderLineItems(
    (await pom.listPurchaseOrderLineItems({ purchase_order_id: smokePos })).map(
      (l: { id: string }) => l.id
    )
  )
  await pom.deletePurchaseOrders(smokePos)

  // The ledger is append-only; removing smoke rows is a deliberate act.
  await knex.transaction(async (trx: typeof knex) => {
    await trx.raw(
      `alter table "stock_movement" disable trigger "stock_movement_append_only"`
    )
    try {
      await trx.raw(`delete from stock_movement where location_id = ?`, [
        warehouse.id,
      ])
    } finally {
      await trx.raw(
        `alter table "stock_movement" enable trigger "stock_movement_append_only"`
      )
    }
  })

  await pom.deleteLocationProfiles(
    (await pom.listLocationProfiles({ stock_location_id: warehouse.id })).map(
      (p: { id: string }) => p.id
    )
  )
  await stockLocation.deleteStockLocations([warehouse.id])
  await pom.deleteVendors([vendorRecord.id])

  console.log("  ✓ smoke data removed")

  console.log("\n✓ Vendor receipts reach the ledger, and lead time is measured.\n")
}
