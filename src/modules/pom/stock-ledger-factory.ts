/**
 * Construction and resolution of {@link StockLedgerService}.
 *
 * **Why this is not just a loader.** The ledger is registered at boot by
 * `src/loaders/stock-ledger.ts`, but every stock movement in the system depends
 * on that registration having happened — and a loader that fails, is skipped, or
 * runs before its modules are ready leaves `stock_ledger` unresolvable. The
 * symptom is a 500 on dispatch with an Awilix message, far from the cause.
 *
 * So resolution falls back to building one. The ledger is a thin adapter over
 * two modules that are certainly registered by request time, so constructing it
 * on demand costs nothing and cannot be wrong.
 */

import { Modules } from "@medusajs/framework/utils"

import { POM_MODULE } from "."
import {
  createInventoryPort,
  type MedusaInventoryModule,
} from "./inventory-port"
import { StockLedgerService } from "./stock-ledger"

/** Container key, also exported from the workflow module for callers there. */
export const STOCK_LEDGER = "stock_ledger"

/** Container key for the inventory port. */
export const STOCK_INVENTORY = "stock_inventory"

interface Resolver {
  resolve<T = unknown>(key: string): T
}

interface MovementStore {
  createStockMovements(data: unknown): Promise<unknown>
  retrieveStockMovement(id: string): Promise<Record<string, unknown>>
}


/** Build a ledger from whatever container is to hand. */
export function buildStockLedger(container: Resolver): StockLedgerService {
  const pom = container.resolve<MovementStore>(POM_MODULE)
  const inventory = createInventoryPort(
    container.resolve<MedusaInventoryModule>(Modules.INVENTORY)
  )

  return new StockLedgerService({
    repo: {
      // `createStockMovements` takes one object or an array; the ledger writes a
      // row at a time, so the array wrapper is unwrapped here.
      create: async (data) => {
        const created = await pom.createStockMovements(data)
        return (Array.isArray(created) ? created[0] : created) as Record<
          string,
          unknown
        >
      },
      retrieve: async (id) => await pom.retrieveStockMovement(id),
    },
    inventory,
  })
}

/**
 * The registered ledger, or a freshly built one.
 *
 * Callers should use this rather than `container.resolve(STOCK_LEDGER)` so a
 * missing registration degrades to a working ledger instead of a 500.
 */
export function resolveStockLedger(container: Resolver): StockLedgerService {
  try {
    const registered = container.resolve<StockLedgerService | undefined>(
      STOCK_LEDGER
    )
    if (registered) {
      return registered
    }
  } catch {
    // Not registered — fall through and build one.
  }

  return buildStockLedger(container)
}
