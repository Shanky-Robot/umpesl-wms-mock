import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"

/**
 * Record the order raised against one suggestion (F5.1 FR-28).
 *
 * **Why a suggestion survives being acted on.** A DRAFT purchase order does not
 * reduce the inventory position — a draft is not a commitment to a vendor, and
 * netting it off would suppress a suggestion for stock nobody has actually
 * bought. So the engine keeps proposing the order until it is submitted, which
 * is correct.
 *
 * What was missing is the acknowledgement: the row looked identical before and
 * after the buyer acted, as though the click had done nothing. This marks the
 * suggestion with the order it produced so the screen can say so, while the
 * arithmetic behind the suggestion stays untouched.
 *
 * Deliberately narrow. The only field a caller may set here is the link to a
 * purchase order — everything else on a suggestion is computed by a
 * replenishment run and would be overwritten by the next one, so accepting it
 * would be offering an edit that silently does not persist.
 */

const LinkOrderSchema = z.object({
  purchase_order_id: z.string().min(1, "A purchase order id is required"),
})

/**
 * @route POST /admin/reorder-suggestions/:id
 * @description Link a suggestion to the purchase order raised from it.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = LinkOrderSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const [existing] = await pom.listReorderSuggestions({ id })
  if (!existing) {
    return sendError(
      res,
      ApiErrorCode.RESOURCE_NOT_FOUND,
      "Suggestion not found",
      404
    )
  }

  const updated = await pom.updateReorderSuggestions({
    id: String(existing.id),
    purchase_order_id: parsed.data.purchase_order_id,
  })

  res.json({ reorder_suggestion: updated })
}
