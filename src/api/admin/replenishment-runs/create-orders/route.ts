import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../../lib/actor"
import { sendZodError } from "../../../../lib/api-errors"
import { MANUAL_RUN_HISTORY_DAYS } from "../../../../modules/pom/replenishment-po-builder"
import { createPurchaseOrderWorkflow } from "../../../../workflows/pom"
import { POM_MODULE } from "../../../../modules/pom"

/**
 * Raise the orders a buyer approved (F5.1 FR-28).
 *
 * Takes only what was ticked. The engine proposed; a person chose; this does
 * the paperwork for that choice and nothing else.
 *
 * **Each basket is created independently and reported on independently.** One
 * vendor's order failing must not take the others down with it — and the buyer
 * needs to know WHICH failed, rather than being handed a shorter list than
 * they approved with no explanation for the difference.
 */

const LineSchema = z.object({
  inventory_item_id: z.string(),
  item_label: z.string(),
  quantity: z.coerce.number().positive(),
  /*
   * Coerced, because the preview sends this as a STRING.
   *
   * Prices are `Money` throughout the engine — an exact decimal string, so
   * that multiplying a rate by a quantity never goes through a float (see
   * `money.ts`). The proposal carries that string straight to the dialog and
   * the dialog posts it back untouched, so a plain `z.number()` rejected every
   * order with "Request Validation Failed" and no indication which field was
   * at fault.
   *
   * Coercing here is the right boundary: this route is where the value stops
   * being money-as-text and becomes a number the PO API wants.
   */
  unit_price: z.coerce.number().nonnegative(),
  justification: z.string(),
})

const ApprovedOrderSchema = z.object({
  proposal_id: z.string(),
  run_id: z.string(),
  vendor_id: z.string().min(1),
  vendor_name: z.string(),
  summary: z.string(),
  order_by: z.coerce.date().nullable().optional(),
  lines: z.array(LineSchema).min(1, "An order needs at least one line"),
})

const CreateSchema = z.object({
  approved: z.array(ApprovedOrderSchema).min(1, "Approve at least one order"),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const actor = getActorId(req)
  const pom = req.scope.resolve(POM_MODULE)
  const results: unknown[] = []

  for (const order of parsed.data.approved) {
    try {
      const { result } = await createPurchaseOrderWorkflow(req.scope).run({
        input: {
          purchase_order: {
            vendor_id: order.vendor_id,
            expected_delivery_date: order.order_by ?? new Date(),
            created_by: actor,
            notes: `Raised by the replenishment engine on ${MANUAL_RUN_HISTORY_DAYS} days of history, and approved by a buyer. ${order.summary}`,
            metadata: {
              replenishment_run_id: order.run_id,
              history_days: MANUAL_RUN_HISTORY_DAYS,
            },
          },
          line_items: order.lines.map((line) => ({
            description: line.item_label,
            quantity_ordered: line.quantity,
            unit_price: line.unit_price,
            // The reasoning travels ON the line so it outlives the dialog.
            notes: line.justification,
            metadata: {
              inventory_item_id: line.inventory_item_id,
              replenishment_run_id: order.run_id,
            },
          })),
          metadata: {
            user_id: actor,
            ip: req.ip ?? "unknown",
            user_agent: String(req.headers["user-agent"] ?? "unknown"),
            correlation_id: order.run_id,
          },
        },
      })

      /*
       * Record the order on the suggestions it came from.
       *
       * Without this the suggestion stays exactly as it was, so a buyer who
       * has just raised the order is told again, next run, to raise it — with
       * nothing on screen acknowledging what they did. The engine is right not
       * to net a DRAFT order off the position (a draft is not a commitment to
       * a vendor), but "correctly still suggested" and "looks ignored" are
       * different problems, and only the second one is a defect.
       *
       * Stamping the id here lets the screen say "ordered" and link to the PO,
       * while the arithmetic behind the suggestion stays untouched.
       */
      const orderedItemIds = order.lines.map((line) => line.inventory_item_id)
      const openSuggestions = await pom.listReorderSuggestions({
        run_id: order.run_id,
        inventory_item_id: orderedItemIds,
      })
      for (const suggestion of openSuggestions) {
        await pom.updateReorderSuggestions({
          id: String(suggestion.id),
          purchase_order_id: String(result.purchase_order.id),
        })
      }

      results.push({
        proposal_id: order.proposal_id,
        status: "created",
        purchase_order: result.purchase_order,
        vendor_name: order.vendor_name,
      })
    } catch (caught) {
      results.push({
        proposal_id: order.proposal_id,
        status: "failed",
        vendor_name: order.vendor_name,
        error:
          caught instanceof Error ? caught.message : "Could not raise the order",
      })
    }
  }

  res.json({ results })
}
