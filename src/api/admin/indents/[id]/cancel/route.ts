import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { IndentStatus } from "../../../../../modules/pom/models/indent"
import { POM_MODULE } from "../../../../../modules/pom"

/**
 * @route POST /admin/indents/:id/cancel
 * @description Cancel an indent before it is fulfilled (FR-12).
 *
 * Available from every pre-fulfilment state but never after: once stock has
 * physically moved, the corrective action is a return, not a status change. That
 * rule lives in `assertIndentTransition`, so this route does not restate it —
 * an illegal cancellation is refused by the service and surfaces as a 400.
 *
 * `indent.cancel` was already a policy action and already grantable; only the
 * route was missing, which made the permission inert.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  await pom.updateIndentStatus(id, IndentStatus.CANCELLED)
  const indent = await pom.retrieveIndent(id)

  res.json({ indent })
}
