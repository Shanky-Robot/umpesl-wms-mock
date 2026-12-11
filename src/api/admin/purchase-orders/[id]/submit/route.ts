import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"
import { submitPOForApprovalWorkflow } from "../../../../../workflows/pom"
import { authContextOf } from "../../../../../lib/request-context"

/**
 * @route POST /admin/purchase-orders/:id/submit
 * @description Submit a purchase order for approval
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:submit
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  try {
    const submitterId = authContextOf(req)?.actor_id || "system"

    const { result } = await submitPOForApprovalWorkflow(req.scope).run({
      input: {
        purchase_order_id: id,
        submitter_id: submitterId,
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
      message: "Purchase order submitted for approval",
    })
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Failed to submit PO"
    sendError(res, ApiErrorCode.INVALID_STATE, errorMessage, 400)
  }
}
