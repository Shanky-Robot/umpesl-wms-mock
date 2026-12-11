import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { approvePOWorkflow } from "../../../../../workflows/pom"
import { authContextOf } from "../../../../../lib/request-context"

const RejectSchema = z.object({
  comments: z.string().min(1, "Rejection reason is required"),
})

/**
 * @route POST /admin/purchase-orders/:id/reject
 * @description Reject a purchase order
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:reject
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  try {
    const body = RejectSchema.parse(req.body)

    const approverId = authContextOf(req)?.actor_id || "system"

    const { result } = await approvePOWorkflow(req.scope).run({
      input: {
        purchase_order_id: id,
        approver_id: approverId,
        decision: "rejected",
        comments: body.comments,
        metadata: {
          user_id: authContextOf(req)?.actor_id ?? "unknown",
          ip: req.ip ?? "unknown",
          user_agent: req.headers["user-agent"] ?? "unknown",
          correlation_id: req.requestId ?? "unknown",
        },
      },
    })

    res.json({
      purchase_order: result.purchase_order,
      decision: result.decision,
      message: "Purchase order rejected",
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    const errorMessage = error instanceof Error ? error.message : "Failed to reject PO"
    sendError(res, ApiErrorCode.INVALID_STATE, errorMessage, 400)
  }
}
