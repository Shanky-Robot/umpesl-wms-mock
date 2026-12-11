/**
 * The one place that knows how Medusa's Inventory module wants to be called.
 *
 * Medusa takes `(inventoryItemId, locationId, adjustment)` in camelCase; every
 * model, route and ledger row in this module is snake_case. Translating at each
 * call site would mean N chances to get it wrong — and a wrong shape here does
 * not throw loudly, it silently fails to move stock, which is the worst
 * possible failure for NFR-1.
 */

import { MedusaError } from "@medusajs/framework/utils"

export interface InventoryAdjustment {
  inventory_item_id: string
  location_id: string
  /** Signed: positive adds to the balance, negative removes. */
  adjustment: number
}

export interface InventoryPort {
  adjustInventory(input: InventoryAdjustment): Promise<void>
}

/**
 * The subset of Medusa's Inventory module this module actually uses.
 *
 * Exported so the loader and factory share ONE definition. Two copies drifted
 * apart the moment this gained level creation.
 */
export interface MedusaInventoryModule {
  adjustInventory(
    inventoryItemId: string,
    locationId: string,
    adjustment: number
  ): Promise<unknown>
  listInventoryLevels(filters: {
    inventory_item_id: string[]
    location_id: string[]
  }): Promise<unknown[]>
  createInventoryLevels(
    data: {
      inventory_item_id: string
      location_id: string
      stocked_quantity: number
    }[]
  ): Promise<unknown>
}

/**
 * Wrap the Medusa Inventory module in the domain-shaped port.
 *
 * A zero adjustment is rejected rather than passed through: it would write a
 * ledger row asserting that nothing happened, which is noise the forecasting
 * feature would have to learn to ignore.
 */
export function createInventoryPort(
  inventory: MedusaInventoryModule
): InventoryPort {
  return {
    async adjustInventory({ inventory_item_id, location_id, adjustment }) {
      if (adjustment === 0) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "A stock adjustment of zero has no effect and must not be recorded"
        )
      }

      // Medusa refuses to adjust a level that does not exist, and a new item
      // has none anywhere. What to do about that depends on the direction:
      //
      //  - RECEIVING into a location with no level is normal. Goods arriving is
      //    precisely what makes an item stocked there, so create the level and
      //    proceed.
      //  - ISSUING from a location with no level is a real error. You cannot
      //    ship what was never there, and silently creating a level would let
      //    the balance go negative and hide a configuration mistake.
      const existing = await inventory.listInventoryLevels({
        inventory_item_id: [inventory_item_id],
        location_id: [location_id],
      })

      if (existing.length === 0) {
        if (adjustment < 0) {
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            `No stock is held for this item at this location, so ${Math.abs(
              adjustment
            )} cannot be issued from it. Receive stock here first.`
          )
        }

        await inventory.createInventoryLevels([
          { inventory_item_id, location_id, stocked_quantity: 0 },
        ])
      }

      await inventory.adjustInventory(
        inventory_item_id,
        location_id,
        adjustment
      )
    },
  }
}
