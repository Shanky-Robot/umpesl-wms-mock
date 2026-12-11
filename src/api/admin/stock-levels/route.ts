import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * Stock on hand per location (F4.1 §4, FR-8).
 *
 * A thin read over Medusa's `inventory_level` — POM does not keep its own
 * balances. `incoming_quantity` is included because "already on order" is what
 * stops the reorder engine suggesting the same purchase twice (EC-11), and it
 * is equally the answer to "why is this not being reordered?" for a human.
 */

const ListQuerySchema = z.object({
  location_id: z.string().optional(),
  inventory_item_id: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(100),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/stock-levels
 * @description Current stock by item and location.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { location_id, inventory_item_id, limit, offset } = parsed.data

  const inventoryService = req.scope.resolve(Modules.INVENTORY)
  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (location_id) filters.location_id = location_id
  if (inventory_item_id) filters.inventory_item_id = inventory_item_id

  const [levels, count] = await inventoryService.listAndCountInventoryLevels(
    filters,
    {
      take: limit,
      skip: offset,
    }
  )

  // Attach the distribution role so a caller can tell a warehouse balance from
  // a store one without a second round trip.
  const profiles = await pom.getLocationProfiles(
    [...new Set(levels.map((l: { location_id: string }) => l.location_id))]
  )

  res.json({
    stock_levels: levels.map(
      (l: {
        location_id: string
        stocked_quantity?: number
        reserved_quantity?: number
        incoming_quantity?: number
      }) => ({
        ...l,
        available_quantity:
          Number(l.stocked_quantity ?? 0) - Number(l.reserved_quantity ?? 0),
        location_type:
          (profiles.get(l.location_id) as { location_type?: string } | undefined)
            ?.location_type ?? null,
      })
    ),
    count,
    limit,
    offset,
  })
}
