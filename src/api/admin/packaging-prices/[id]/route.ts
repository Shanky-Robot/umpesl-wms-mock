import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import { POM_MODULE } from "../../../../modules/pom"

/**
 * Drop a stored tier rate so the tier derives from tier 1 again (F6.1 §6.4).
 *
 * **Deleting the row is the whole mechanism.** A derived rate is never stored —
 * it is computed on read — so removing the override restores derivation, and
 * a later change to tier 1 starts propagating again. Flipping `is_derived` back
 * to true while leaving the row in place would instead freeze this tier at
 * today's figure, which is the opposite of what "use derived rate" means.
 *
 * Tier 1 is not protected here: it has nothing to derive from, so its price row
 * is the only thing holding the ladder up. The UI does not offer the control on
 * tier 1, and the resolution engine reports `no_base_price` if it is removed —
 * visibly, rather than by silently pricing at zero.
 */

/**
 * @route DELETE /admin/packaging-prices/:id
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const [price] = await pom.listProductPackagingPrices({ id })
  if (!price) {
    return sendError(
      res,
      ApiErrorCode.RESOURCE_NOT_FOUND,
      "Packaging price not found",
      404
    )
  }

  await pom.deleteProductPackagingPrices(id)
  res.status(200).json({ id, object: "product_packaging_price", deleted: true })
}
