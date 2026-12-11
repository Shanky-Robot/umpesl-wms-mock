import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"
import { authContextOf } from "../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

/**
 * GET /admin/me/pending-approvals
 * Returns all pending approval requests assigned to the current user.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const authUser = authContextOf(req)
  const actorId = authUser?.actor_id

  if (!actorId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Unauthorized", 401)
    return
  }

  const { requests, count } = await uamService.getPendingForApprover(actorId)
  res.json({ approval_requests: requests, count })
}
