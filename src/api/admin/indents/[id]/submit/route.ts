import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { IndentStatus } from "../../../../../modules/pom/models/indent"
import { POM_MODULE } from "../../../../../modules/pom"

/**
 * @route POST /admin/indents/:id/submit
 * @description Send a draft indent to the warehouse (FR-12).
 *
 * A separate action from create so the two can be granted separately (SC-5) —
 * raising a request and committing it to the warehouse are different decisions.
 * An illegal transition is rejected by the service and mapped to a 400.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  await pom.updateIndentStatus(id, IndentStatus.SUBMITTED)
  const indent = await pom.retrieveIndent(id)

  res.json({ indent })
}
