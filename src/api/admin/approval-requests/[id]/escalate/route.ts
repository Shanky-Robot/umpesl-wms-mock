import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"

const EscalateSchema = z.object({
  escalated_to_id: z.string().min(1, "Target user ID (escalated_to_id) is required"),
})

/**
 * POST /admin/approval-requests/:id/escalate
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const authUser = authContextOf(req)
  const actorId = authUser?.actor_id || "system"

  try {
    const body = EscalateSchema.parse(req.body)

    const request = await uamService.escalateRequest(id, {
      escalated_to_id: body.escalated_to_id,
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
    if (error instanceof Error && error.message.startsWith("Cannot escalate")) {
      sendError(res, ApiErrorCode.INVALID_STATE, error.message, 409)
      return
    }
    throw error
  }
}
