import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const RejectSchema = z.object({
  rejection_reason: z.string().min(1, "Rejection reason is required"),
})

/**
 * POST /admin/approval-requests/:id/reject
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const authUser = authContextOf(req)
  const actorId = authUser?.actor_id || "system"

  try {
    const body = RejectSchema.parse(req.body)

    const request = await uamService.rejectRequest(id, {
      rejection_reason: body.rejection_reason,
      updated_by: actorId,
    })
    res.json({ approval_request: request })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    if (error instanceof Error && error.message.includes("not found")) {
      sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Approval request not found", 404)
      return
    }
    if (error instanceof Error && error.message.startsWith("Cannot reject")) {
      sendError(res, ApiErrorCode.INVALID_STATE, error.message, 409)
      return
    }
    throw error
  }
}
