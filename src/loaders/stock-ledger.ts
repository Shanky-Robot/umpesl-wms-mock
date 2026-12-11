/**
 * Stock ledger — Medusa v2 startup loader.
 *
 * Pre-registers `stock_inventory` and `stock_ledger` so the common path is a
 * plain container lookup.
 *
 * **This registration is an optimisation, not a dependency.** Callers go through
 * `resolveStockLedger`, which builds a ledger when the key is absent — so a
 * loader that is skipped, or runs before its modules are ready, degrades to a
 * slightly slower request rather than a 500 on every stock movement. The failure
 * this guards against is silent: the loader logs a warning and returns, and the
 * next dispatch fails with an Awilix error naming a key nobody recognises.
 */

import { MedusaContainer } from "@medusajs/framework/types"

import { asValue } from "../lib/di"
import { createInventoryPort } from "../modules/pom/inventory-port"
import {
  buildStockLedger,
  STOCK_INVENTORY,
  STOCK_LEDGER,
} from "../modules/pom/stock-ledger-factory"
import { Modules } from "@medusajs/framework/utils"

export default async function stockLedgerLoader(
  container: MedusaContainer
): Promise<void> {
  const registry =
    (container as unknown as { container?: MedusaContainer }).container ??
    container

  try {
    const ledger = buildStockLedger(registry)
    const inventory = createInventoryPort(registry.resolve(Modules.INVENTORY))

    registry.register(STOCK_INVENTORY, asValue(inventory))
    registry.register(STOCK_LEDGER, asValue(ledger))
  } catch (error) {
    console.warn(
      "[StockLedger] Could not pre-register the ledger at boot; it will be " +
        "built per request instead. Cause:",
      error instanceof Error ? error.message : error
    )
  }
}
