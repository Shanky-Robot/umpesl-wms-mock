/**
 * Live smoke test for the replenishment run (F5.1 Phase 2).
 *
 * Run with: npx medusa exec ./src/scripts/smoke-replenishment-run.ts
 *
 * Unit tests use doubles for the pom service, and a double agrees with
 * whatever shape it was written against — this project has twice shipped a
 * wrong call signature that every mock endorsed. This exercises the REAL
 * generated service methods, the REAL filters and the REAL columns.
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "../modules/pom"
import { DemandService } from "../modules/pom/demand-service"
import { LocationType } from "../modules/pom/models/location-profile"
import { executeReplenishmentRun } from "../modules/pom/replenishment-run-service"
import type POMService from "../modules/pom/service"
import type { IInventoryService } from "@medusajs/framework/types"

export default async function smokeReplenishmentRun(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  const pom = registry.resolve<POMService>(POM_MODULE)
  const inventory = registry.resolve<IInventoryService>(Modules.INVENTORY)

  const warehouses = await pom.listLocationProfiles({
    location_type: LocationType.WAREHOUSE,
    is_active: true,
  })

  if (warehouses.length === 0) {
    console.log("No active warehouse. Register one first.")
    return
  }

  const warehouse = warehouses[0]
  console.log(`Running against ${warehouse.code} (${warehouse.stock_location_id})\n`)

  const result = await executeReplenishmentRun(
    {
      pom: pom,
      inventory: inventory,
      demand: new DemandService({ pom }),
    },
    {
      location_id: warehouse.stock_location_id as string,
      mode: "dry_run",
      triggered_by: "smoke-test",
    }
  )

  console.log(`run_id : ${result.run_id}`)
  console.log(`status : ${result.status}`)
  console.log(`counts : ${JSON.stringify(result.counts_by_status)}\n`)

  if (result.status === "failed") {
    throw new Error("Replenishment run failed — see the run row for the reason")
  }

  for (const plan of result.suggestions.slice(0, 12)) {
    const quantity =
      plan.final_quantity == null ? "—" : String(Math.round(plan.final_quantity))
    console.log(
      `  ${plan.status.padEnd(21)} qty=${quantity.padStart(6)}  ` +
        `pos=${Math.round(plan.inventory_position).toString().padStart(5)}  ` +
        `rop=${Math.round(plan.reorder_point).toString().padStart(5)}  ` +
        `${plan.exception_codes.join(",") || "-"}`
    )
  }

  // The point of persisting: read them back the way a screen would.
  // No `take` — the assertion below compares counts, and a page size would
  // make it compare the page size instead. (It did, on the first run.)
  const persisted = await pom.listReorderSuggestions({ run_id: result.run_id })
  console.log(`\n${persisted.length} suggestion row(s) read back from the database`)

  if (persisted.length !== result.suggestions.length) {
    throw new Error(
      `Persisted ${persisted.length} but planned ${result.suggestions.length}`
    )
  }

  console.log("\n✓ Live run completed and persisted.")
}
