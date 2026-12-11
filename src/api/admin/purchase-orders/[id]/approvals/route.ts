import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"

/**
 * @route GET /admin/purchase-orders/:id/approvals
 * @description Get approval history for a purchase order
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    // Verify PO exists
    await pomService.retrievePurchaseOrder(id)

    const approvals = await pomService.listPurchaseOrderApprovals(
      { purchase_order_id: id },
      { order: { created_at: "DESC" } }
    )

    res.json({ approvals })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404)
  }
}
