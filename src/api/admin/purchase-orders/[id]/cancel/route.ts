import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { cancelPOWorkflow } from "../../../../../workflows/pom"
import { authContextOf } from "../../../../../lib/request-context"

const CancelSchema = z.object({
  reason: z.string().min(1, "Cancellation reason is required"),
})

/**
 * @route POST /admin/purchase-orders/:id/cancel
 * @description Cancel a purchase order
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:cancel
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  try {
    const body = CancelSchema.parse(req.body)

    const cancelledBy = authContextOf(req)?.actor_id || "system"

    const { result } = await cancelPOWorkflow(req.scope).run({
      input: {
        purchase_order_id: id,
        reason: body.reason,
        cancelled_by: cancelledBy,
      },
    })

    res.json({
      purchase_order: result.purchase_order,
      message: "Purchase order cancelled",
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    const errorMessage = error instanceof Error ? error.message : "Failed to cancel PO"
    sendError(res, ApiErrorCode.INVALID_STATE, errorMessage, 400)
  }
}
