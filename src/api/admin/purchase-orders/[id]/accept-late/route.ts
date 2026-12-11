import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../../../lib/actor"
import {
  sendError,
  sendZodError,
  ApiErrorCode,
} from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"

/**
 * Accept that an order will arrive after the stock runs out.
 *
 * **Why this needs an endpoint of its own.** The obvious home for the
 * acknowledgement is the suggestion that raised the warning, but a
 * replenishment run CREATES suggestion rows rather than updating them — so
 * anything recorded there is gone the next time the engine runs, which for a
 * cron-driven engine may be minutes. The lateness belongs to the order anyway:
 * it is the order that is late, and it stays late across every run.
 *
 * `PUT /admin/purchase-orders/:id` cannot be used because it refuses anything
 * but a draft, and a late order is by definition approved or in progress.
 *
 * **This changes nothing about the goods.** No date moves, no stock arrives
 * sooner. It records that a person looked at the shortfall and chose to live
 * with it, so the row stops asking for a decision that has already been made.
 * Without it a known and accepted delay flags forever, and a warning that
 * cannot be cleared is one people learn to ignore — which costs more than the
 * stockout it was meant to prevent.
 */

const AcceptLateSchema = z.object({
  /** Why it is acceptable. Recorded so the next person sees the reasoning. */
  reason: z.string().max(500).optional(),
})

/** Statuses where accepting a late arrival is meaningful. */
const OPEN_STATUSES = ["submitted", "approved", "in_progress", "partially_delivered"]

/**
 * @route POST /admin/purchase-orders/:id/accept-late
 * @description Acknowledge a late delivery without changing the order.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = AcceptLateSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)
  const actor = getActorId(req)

  const order = await pom.retrievePurchaseOrder(id)
  if (!order) {
    return sendError(
      res,
      ApiErrorCode.RESOURCE_NOT_FOUND,
      "Purchase order not found",
      404
    )
  }

  if (!OPEN_STATUSES.includes(String(order.status))) {
    // A delivered or cancelled order cannot be late in any way that matters,
    // and accepting one would leave a marker nothing ever reads.
    return sendError(
      res,
      ApiErrorCode.INVALID_STATE,
      `Only an open order can be accepted as late. This one is ${order.status}.`,
      400
    )
  }

  const existing = (order.metadata ?? {}) as Record<string, unknown>

  const updated = await pom.updatePurchaseOrders({
    id: String(order.id),
    metadata: {
      ...existing,
      /*
       * Namespaced under `late_accepted` rather than flat keys, so the record
       * carries who and when alongside the flag. "Someone accepted this" is a
       * weaker fact than "Priya accepted this on the 25th because the vendor
       * confirmed the 28th".
       */
      late_accepted: {
        at: new Date().toISOString(),
        by: actor,
        reason: parsed.data.reason ?? null,
      },
    },
  })

  res.json({ purchase_order: updated })
}
