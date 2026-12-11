/**
 * Give every registered item a starting balance at every active warehouse.
 *
 * Run with: npx medusa exec ./src/scripts/seed-opening-stock.ts
 *
 * **Why this exists.** A newly registered item is stocked nowhere, so the first
 * thing anyone tries to do with it — dispatch it to a store — fails, correctly,
 * with "no stock is held here". The legitimate way to end that state is a
 * vendor receipt, which needs a purchase order first. That is the right rule for
 * production and a wall for a demo or a test.
 *
 * **It posts through the ledger, never to the balance directly.** Writing
 * `inventory_level.stocked_quantity` would leave a balance with no movement
 * behind it, and NFR-1 is that the ledger and the balance always agree. Every
 * row here is an `adjustment` carrying a reason, so a year from now the number
 * still explains itself.
 *
 * Idempotent: an item that already holds stock at a location is left alone, so
 * re-running this never inflates a balance.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import stockLedgerLoader from "../loaders/stock-ledger"
import { POM_MODULE } from "../modules/pom"
import { LocationType } from "../modules/pom/models/location-profile"
import { MovementType } from "../modules/pom/models/stock-movement"
import { buildStockLedger } from "../modules/pom/stock-ledger-factory"

/** Enough to dispatch from repeatedly without topping up mid-demo. */
const OPENING_QUANTITY = 500

const ACTOR = "seed-opening-stock"
const REASON = "Opening stock — seeded for local testing"

interface LocationProfileRow {
  stock_location_id: string
  code: string
  location_type: string
  is_active: boolean
}

export default async function seedOpeningStock(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  // `medusa exec` does not run src/loaders, so the boot-time registration is
  // performed explicitly before anything resolves the ledger.
  await stockLedgerLoader(registry)

  const pom = registry.resolve(POM_MODULE)
  const inventory = registry.resolve(Modules.INVENTORY)
  const ledger = buildStockLedger(registry)

  const profiles = (await pom.listLocationProfiles({
    location_type: LocationType.WAREHOUSE,
    is_active: true,
  })) as LocationProfileRow[]

  if (profiles.length === 0) {
    console.log("No active warehouses. Register one first.")
    return
  }

  // Every inventory item, not just those with an item_profile — a profile is
  // optional configuration, and an item without one is still orderable.
  const items = (await inventory.listInventoryItems(
    {},
    { take: 1000 }
  )) as { id: string; sku: string | null; title: string | null }[]

  console.log(
    `${items.length} item(s) × ${profiles.length} warehouse(s)\n`
  )

  let seeded = 0
  let skipped = 0

  for (const warehouse of profiles) {
    console.log(`── ${warehouse.code} (${warehouse.stock_location_id})`)

    for (const item of items) {
      const label = item.sku ?? item.title ?? item.id

      const levels = (await inventory.listInventoryLevels({
        inventory_item_id: [item.id],
        location_id: [warehouse.stock_location_id],
      })) as { stocked_quantity?: number }[]

      const onHand = Number(levels[0]?.stocked_quantity ?? 0)
      if (levels.length > 0 && onHand > 0) {
        console.log(`   · ${label} — already holds ${onHand}, left alone`)
        skipped++
        continue
      }

      // The port creates the level when one is missing, because a positive
      // adjustment is stock arriving. That is the same path a first receipt
      // takes, so this exercises it rather than working around it.
      await ledger.record({
        inventory_item_id: item.id,
        location_id: warehouse.stock_location_id,
        quantity: OPENING_QUANTITY,
        movement_type: MovementType.ADJUSTMENT,
        occurred_at: new Date(),
        created_by: ACTOR,
        reason: REASON,
      })

      console.log(`   ✓ ${label} — ${OPENING_QUANTITY}`)
      seeded++
    }
  }

  console.log(
    `\n${seeded} opening balance(s) posted, ${skipped} left alone.\n` +
      `Each one wrote an 'adjustment' row to stock_movement, so the ledger ` +
      `and the balances agree.`
  )
}
