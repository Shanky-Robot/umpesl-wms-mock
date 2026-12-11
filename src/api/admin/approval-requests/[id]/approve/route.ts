import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

/**
 * POST /admin/approval-requests/:id/approve
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const authUser = authContextOf(req)
  const actorId = authUser?.actor_id || "system"

  try {
    const request = await uamService.approveRequest(id, {
      approver_id: actorId,
      updated_by: actorId,
    })
    res.json({ approval_request: request })
  } catch (error) {
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Approval request not found", 404)
      return
    }
    if (error instanceof Error && error.message.startsWith("Cannot approve")) {
      sendError(res, ApiErrorCode.INVALID_STATE, error.message, 409)
      return
    }
    throw error
  }
}
