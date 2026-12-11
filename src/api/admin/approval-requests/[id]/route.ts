import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

/**
 * GET /admin/approval-requests/:id
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const request = await uamService.retrieveApprovalRequest(id)
    res.json({ approval_request: request })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Approval request not found", 404)
      return
    }
    throw error
  }
}
