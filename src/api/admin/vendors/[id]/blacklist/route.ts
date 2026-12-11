import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"

/**
 * POST /admin/vendors/:id/blacklist
 * Blacklist a vendor
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params
  const { reason } = req.body as { reason: string }

  if (!reason) {
    return sendError(res, ApiErrorCode.VALIDATION_ERROR, "Blacklist reason is required", 400)
  }

  try {
    const vendor = await pomService.blacklistVendor(id, reason)
    res.json({ vendor })
  } catch (error) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, (error as Error).message, 400)
  }
}

/**
 * DELETE /admin/vendors/:id/blacklist
 * Remove vendor from blacklist
 */
export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params

  try {
    const vendor = await pomService.removeFromBlacklist(id)
    res.json({ vendor })
  } catch (error) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, (error as Error).message, 400)
  }
}
