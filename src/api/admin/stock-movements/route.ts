import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import {
  applyLocationScope,
  resolveLocationScope,
} from "../shared/location-scope"

/**
 * The demand ledger, read-only (F4.1 §3.6, FR-19…FR-23).
 *
 * There is deliberately no POST, PUT, PATCH or DELETE here. Movements are
 * written by the workflows that move stock and by `/admin/stock-adjustments`;
 * corrections are compensating rows. The absence of a mutating route is half of
 * SC-4 — the database trigger is the other half, because a route can always be
 * added back by someone who does not know why it was left out.
 */

const ListQuerySchema = z.object({
  inventory_item_id: z.string().optional(),
  location_id: z.string().optional(),
  movement_type: z.string().optional(),
  reference_type: z.string().optional(),
  reference_id: z.string().optional(),
  /** Inclusive lower bound on the BUSINESS date, not the entry time. */
  occurred_from: z.coerce.date().optional(),
  occurred_to: z.coerce.date().optional(),
  /**
   * Newest first when browsing, oldest first for a running balance.
   *
   * The default stays ASC because a balance has to read down the page, but a
   * screen showing the most recent activity needs the other end — and with
   * more rows than the limit, ASC silently returns the OLDEST page. The ledger
   * screen looked frozen for exactly that reason: 2076 movements, a cap of
   * 1000, and today's receipts outside the window entirely.
   */
  order: z.enum(["asc", "desc"]).optional().default("asc"),
  limit: z.coerce.number().positive().max(1000).optional().default(100),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/stock-movements
 * @description Movement history, oldest first so a running balance reads
 * naturally down the list.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const {
    inventory_item_id,
    location_id,
    movement_type,
    reference_type,
    reference_id,
    occurred_from,
    occurred_to,
    order,
    limit,
    offset,
  } = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (inventory_item_id) filters.inventory_item_id = inventory_item_id
  if (location_id) filters.location_id = location_id
  if (movement_type) filters.movement_type = movement_type
  if (reference_type) filters.reference_type = reference_type
  if (reference_id) filters.reference_id = reference_id

  if (occurred_from || occurred_to) {
    const range: Record<string, Date> = {}
    if (occurred_from) range.$gte = occurred_from
    if (occurred_to) range.$lte = occurred_to
    filters.occurred_at = range
  }

  // F4.1 SC-1 — only movements at the caller's locations
  // (shared/location-scope.ts).
  const scope = await resolveLocationScope(req, "stock_movement")
  const [stockMovements, count] = await pom.listAndCountStockMovements(
    applyLocationScope(filters, scope, ["location_id"]),
    {
      take: limit,
      skip: offset,
      order: { occurred_at: order === "desc" ? "DESC" : "ASC" },
    }
  )

  res.json({
    stock_movements: stockMovements,
    count,
    limit,
    offset,
  })
}
