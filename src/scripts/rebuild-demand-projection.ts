/**
 * Rebuild `item_daily_demand` from the stock ledger (F5.1 Phase 1).
 *
 * Run with: npx medusa exec ./src/scripts/rebuild-demand-projection.ts
 *
 * **The table is a projection, never a source (PA-27).** This script is what
 * makes that claim true rather than aspirational: any row it holds can be
 * regenerated from the ledger, so no decision depends on the projection being
 * the only copy.
 *
 * Idempotent. It clears the window before writing it, so a re-run replaces
 * rather than doubles — and a failed pass is repeatable rather than destructive.
 *
 * Intended as a nightly job. It is a separate step from reading demand on
 * purpose: a live aggregation over sixty days of ledger rows per item is the
 * expensive path a replenishment run cannot afford (NFR-3).
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { DemandService } from "../modules/pom/demand-service"
import { POM_MODULE } from "../modules/pom"
import { LocationType } from "../modules/pom/models/location-profile"

/** How far back to rebuild. Wider than any averaging window, so a rule that
 *  looks back 30 days always has data, with room to widen it later. */
const REBUILD_DAYS = 90

export default async function rebuildDemandProjection(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  const pom = registry.resolve(POM_MODULE)
  const inventory = registry.resolve(Modules.INVENTORY)

  const to = new Date()
  const from = new Date(to.getTime() - REBUILD_DAYS * 86_400_000)

  const stores = await pom.listLocationProfiles({
    location_type: LocationType.STORE,
  })

  if (stores.length === 0) {
    console.log("\nNo stores to project. Nothing to do.\n")
    return
  }

  console.log(
    `\nRebuilding ${REBUILD_DAYS} days of demand for ${stores.length} store(s)…\n`
  )

  const service = new DemandService({ pom })

  /**
   * Current on-hand per item at a store.
   *
   * The rebuild needs this to unwind the ledger backwards and recover each
   * day's closing balance — which is the only way to tell a stockout from
   * genuine zero demand.
   */
  const balancesFor = async (storeId: string): Promise<Map<string, number>> => {
    const levels = await inventory.listInventoryLevels({
      location_id: [storeId],
    })
    return new Map(
      levels.map((level: { inventory_item_id: string; stocked_quantity: number }) => [
        level.inventory_item_id,
        Number(level.stocked_quantity ?? 0),
      ])
    )
  }

  let total = 0
  for (const store of stores) {
    const storeId = store.stock_location_id as string
    const written = await service.rebuildStoreDemand(
      storeId,
      from,
      to,
      await balancesFor(storeId)
    )
    total += written
    console.log(`  ${String(store.code).padEnd(14)} ${written} item-days`)
  }

  console.log(`\n✓ ${total} rows projected from the ledger.\n`)

  // Report what the projection now says, so a run that wrote rows nobody can
  // use is visible rather than silently green.
  const stockouts = await pom.listItemDailyDemands({ was_stockout: true })
  if (stockouts.length) {
    console.log(
      `  ${stockouts.length} day(s) marked as stockouts and excluded from ` +
        `averaging — those are days demand was censored, not days it fell.\n`
    )
  }
}
