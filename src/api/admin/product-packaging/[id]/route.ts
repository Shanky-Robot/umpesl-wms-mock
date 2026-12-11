import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import {
  sendError,
  ApiErrorCode,
} from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"

/**
 * A single ladder rung (F6.1).
 *
 * DELETE goes through the service so the resulting ladder is re-validated —
 * removing a middle rung leaves a gap and is refused by I2. The alternative,
 * deleting freely and repairing later, produces ladders that price wrongly in
 * the meantime.
 */

/**
 * @route DELETE /admin/product-packaging/:id
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const [rung] = await pom.listProductPackagings({ id })
  if (!rung) {
    return sendError(
      res,
      ApiErrorCode.RESOURCE_NOT_FOUND,
      "Packaging rung not found",
      404
    )
  }

  await pom.removePackagingRung(id)
  res.status(200).json({ id, object: "product_packaging", deleted: true })
}
