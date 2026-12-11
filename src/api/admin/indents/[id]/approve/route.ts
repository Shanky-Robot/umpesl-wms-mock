import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../../../lib/actor"
import { sendZodError } from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"

/**
 * Warehouse approval of an indent (FR-13).
 *
 * A reduced quantity needs no justification — approving less than was asked for
 * is a decision the warehouse is entitled to make, and demanding a reason for
 * every routine trim would train people to type "ok". A RECEIPT variance is
 * different, and does require one (FR-16).
 */
const ApproveSchema = z.object({
  lines: z
    .array(
      z.object({
        inventory_item_id: z.string().min(1),
        quantity_approved: z
          .number()
          .nonnegative("Approved quantity cannot be negative"),
      })
    )
    .min(1, "Nothing to approve"),
})

/**
 * @route POST /admin/indents/:id/approve
 * @description Record approved quantities and move the indent to `approved`.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ApproveSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  await pom.approveIndentLines(id, parsed.data.lines, getActorId(req))

  const indent = await pom.retrieveIndent(id)
  const lines = await pom.listIndentLines({ indent_id: id })

  res.json({ indent: { ...indent, lines } })
}
