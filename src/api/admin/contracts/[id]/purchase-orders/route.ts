import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { POM_MODULE } from "../../../../../modules/pom"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"

const ListQuerySchema = z.object({
  status: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(20),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/contracts/:id/purchase-orders
 * @description Get all purchase orders linked to a contract
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:contract:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    const query = ListQuerySchema.parse(req.query)

    // Verify contract exists
    await pomService.retrieveContract(id)

    const filters: Record<string, unknown> = {
      contract_id: id,
    }

    if (query.status) {
      filters.status = query.status
    }

    const [purchaseOrders, count] = await Promise.all([
      pomService.listPurchaseOrders(
        filters,
        {
          skip: query.offset,
          take: query.limit,
          order: { created_at: "DESC" },
        }
      ),
      pomService.listAndCountPurchaseOrders(filters).then(([, total]) => total),
    ])

    res.json({
      purchase_orders: purchaseOrders,
      count,
      limit: query.limit,
      offset: query.offset,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Contract ${id} not found`, 404)
  }
}
