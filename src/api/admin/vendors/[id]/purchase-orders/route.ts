import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"

/**
 * GET /admin/vendors/:id/purchase-orders
 * Get purchase order history for a vendor
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params

  try {
    const result = await pomService.getVendorWithPOHistory(id)
    res.json(result)
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Vendor not found", 404)
  }
}
