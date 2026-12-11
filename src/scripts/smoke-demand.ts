/**
 * Live check — the demand interface against seeded history (F5.1 Phase 1).
 *
 * Run with: npx medusa exec ./src/scripts/smoke-demand.ts
 *
 * The seeded demo carries 60 days of store-level sales and wastage across three
 * stores, which is precisely the shape this reads. Two things only a live run
 * can show: that the store→warehouse relationship resolves from real profiles,
 * and that summing stores produces the rate a human would compute by hand from
 * the same ledger.
 *
 * Read-only. Writes nothing, so it is safe to run against demo data.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { DemandService } from "../modules/pom/demand-service"
import { demandKey } from "../modules/pom/demand-interface"
import { POM_MODULE } from "../modules/pom"
import { LocationType } from "../modules/pom/models/location-profile"
import { MovementType } from "../modules/pom/models/stock-movement"
import {
  aggregateDemand,
  bucketMovementsByDay,
  type DemandRow,
} from "../modules/pom/demand-aggregation"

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

export default async function smokeDemand(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container
  const pom = registry.resolve(POM_MODULE)
  const inventory = registry.resolve(Modules.INVENTORY)

  const [warehouse] = await pom.listLocationProfiles({
    location_type: LocationType.WAREHOUSE,
  })
  if (!warehouse) {
    console.log("\nNo warehouse — run `pnpm seed:distribution` first.\n")
    return
  }
  const warehouseId = warehouse.stock_location_id as string

  const stores = await pom.listLocationProfiles({
    location_type: LocationType.STORE,
    parent_location_id: warehouseId,
  })

  console.log("\n── Store→warehouse resolution ───────────────────────────────")
  check("warehouse serves its seeded stores", stores.length, 3)

  const to = new Date()
  const from = new Date(to.getTime() - 30 * 86_400_000)

  const items = await inventory.listInventoryItems({
    sku: ["MILK-1L", "RICE-25KG", "ALMANAC-2024", "NEW-TEA-500G"],
  })
  const bySku = new Map(items.map((i) => [String(i.sku), i.id]))

  const service = new DemandService({ pom })

  console.log("\n── Rebuilding store series from the ledger ──────────────────")

  // Rebuild in memory rather than persisting: this smoke must not mutate the
  // demo. The aggregation reads the same rows either way.
  const storeRows: DemandRow[] = []
  for (const store of stores) {
    const movements = await pom.listStockMovements({
      location_id: store.stock_location_id,
      occurred_at: { $gte: from, $lte: to },
    })
    storeRows.push(
      ...bucketMovementsByDay(
        movements
          .filter((m: { movement_type: string; quantity: number }) =>
            m.movement_type === MovementType.ADJUSTMENT
              ? Number(m.quantity) < 0
              : m.movement_type === MovementType.WASTAGE
          )
          .map((m: Record<string, unknown>) => ({
            inventory_item_id: m.inventory_item_id as string,
            location_id: m.location_id as string,
            quantity: Number(m.quantity),
            movement_type: m.movement_type as string,
            occurred_at: m.occurred_at as Date,
          }))
      )
    )
  }
  console.log(`  ${storeRows.length} store-item-days across ${stores.length} stores`)

  console.log("\n── Demand per item (30-day window) ──────────────────────────")

  for (const [sku, itemId] of bySku) {
    const rows = storeRows.filter((r) => r.inventory_item_id === itemId)
    const signal = aggregateDemand(rows, from, to)

    console.log(
      `  ${sku.padEnd(14)}` +
        `${signal.mean_daily_units.toFixed(1).padStart(7)}/day  ` +
        `σ ${signal.std_dev_daily_units.toFixed(1).padStart(6)}  ` +
        `sample ${String(signal.sample_days).padStart(3)}d  ` +
        `${signal.source.padEnd(16)}` +
        `${signal.is_reliable ? "reliable" : "UNRELIABLE"}`
    )
  }

  console.log("\n── The aggregation matches a hand count ─────────────────────")

  const milkId = bySku.get("MILK-1L") as string
  const milkRows = storeRows.filter((r) => r.inventory_item_id === milkId)
  const milkSignal = aggregateDemand(milkRows, from, to)

  // Summing every usable day and dividing by the number of usable days is the
  // definition; computing it independently here guards against the aggregation
  // quietly dividing by the window instead (F4.1 correction I-5).
  const byDay = new Map<string, number>()
  for (const row of milkRows) {
    const key = new Date(row.date).toISOString().slice(0, 10)
    byDay.set(key, (byDay.get(key) ?? 0) + row.units)
  }
  const handMean =
    [...byDay.values()].reduce((a, b) => a + b, 0) / byDay.size

  check(
    "mean matches an independent count",
    Math.round(milkSignal.mean_daily_units * 100) / 100,
    Math.round(handMean * 100) / 100
  )
  check("sample equals the days with data", milkSignal.sample_days, byDay.size)

  console.log("\n── Summing stores, not averaging them (PA-2) ────────────────")

  const perStore = stores.map((store) => {
    const rows = milkRows.filter(
      (r) => r.location_id === store.stock_location_id
    )
    return aggregateDemand(rows, from, to).mean_daily_units
  })
  const sumOfStores = perStore.reduce((a, b) => a + b, 0)

  console.log(
    `  per store: ${perStore.map((r) => r.toFixed(1)).join(" + ")} = ${sumOfStores.toFixed(1)}`
  )
  check(
    "warehouse rate is the SUM of its stores",
    Math.round(milkSignal.mean_daily_units),
    Math.round(sumOfStores)
  )

  console.log("\n── An item nobody buys (§3.3) ───────────────────────────────")

  const almanacId = bySku.get("ALMANAC-2024") as string
  const almanac = aggregateDemand(
    storeRows.filter((r) => r.inventory_item_id === almanacId),
    from,
    to
  )
  check("discontinued item has no sample", almanac.sample_days, 0)
  check("and is not reported as reliable", almanac.is_reliable, false)

  console.log("\n── The batch form resolves through real profiles ────────────")

  const batch = await service.getDemandBatch([
    {
      inventory_item_id: milkId,
      location_id: warehouseId,
      from_date: from,
      to_date: to,
    },
  ])
  const batched = batch.get(demandKey(milkId, warehouseId))
  check("batch returned a signal", Boolean(batched), true)

  // The service reads persisted `item_daily_demand`. It should now agree with
  // the direct aggregation above; a mismatch means the projection is stale or
  // the query window is losing a boundary day.
  check(
    "service matches the direct aggregation",
    batched?.sample_days,
    milkSignal.sample_days
  )
  check(
    "and the same rate",
    Math.round((batched?.mean_daily_units ?? 0) * 10) / 10,
    Math.round(milkSignal.mean_daily_units * 10) / 10
  )

  console.log("\n✓ Demand aggregates correctly from real seeded history.\n")
}
