import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../lib/actor"
import { sendZodError } from "../../../lib/api-errors"
import { MovementType } from "../../../modules/pom/models/stock-movement"
import { resolveStockLedger } from "../../../modules/pom/stock-ledger-factory"

/**
 * Manual stock corrections and write-offs (FR-10, FR-21).
 *
 * Only `adjustment` and `wastage` are accepted here. Receipts and issues are
 * consequences of documents — a PO, an indent, a GRN — and letting someone post
 * one by hand would put stock in the ledger with no paper behind it.
 *
 * Both accepted types require a reason. A number with no explanation is
 * indistinguishable from a typo once the person who typed it has moved on, and
 * this ledger is meant to be trusted years later.
 */
const AdjustmentSchema = z.object({
  inventory_item_id: z.string().min(1),
  location_id: z.string().min(1),
  /** Signed for `adjustment`; magnitude for `wastage`, which is always a loss. */
  quantity: z.number().refine((n) => n !== 0, "Quantity cannot be zero"),
  movement_type: z.enum([MovementType.ADJUSTMENT, MovementType.WASTAGE]),
  reason: z.string().min(1, "A reason is required"),
  /** Defaults to now; set it when recording something that happened earlier. */
  occurred_at: z.coerce.date().optional(),
  unit_cost: z.number().nonnegative().optional(),
})

/**
 * @route POST /admin/stock-adjustments
 * @description Post a correction or a write-off to the ledger and the balance.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AdjustmentSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const ledger = resolveStockLedger(req.scope)

  const movement = await ledger.record({
    inventory_item_id: body.inventory_item_id,
    location_id: body.location_id,
    quantity: body.quantity,
    movement_type: body.movement_type,
    occurred_at: body.occurred_at ?? new Date(),
    created_by: getActorId(req),
    reason: body.reason,
    unit_cost: body.unit_cost,
  })

  res.status(201).json({ stock_movement: movement })
}
