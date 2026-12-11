import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"

/**
 * POST /admin/vendors/:id/deactivate
 * Deactivate a vendor
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params

  try {
    const vendor = await pomService.deactivateVendor(id)
    res.json({ vendor })
  } catch (error) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, (error as Error).message, 400)
  }
}
