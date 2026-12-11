import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

/**
 * GET /admin/delegations/:id - Get delegation details
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const delegation =
      await uamService.retrieveApprovalDelegation(id)
    res.json({ delegation })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Delegation not found", 404)
      return
    }
    throw error
  }
}

/**
 * DELETE /admin/delegations/:id - Revoke a delegation
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    await uamService.revokeDelegation(id)
    res.status(204).send()
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Delegation not found", 404)
      return
    }
    throw error
  }
}
