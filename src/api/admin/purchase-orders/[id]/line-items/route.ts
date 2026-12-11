import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"

const CreateLineItemSchema = z.object({
  part_id: z.string().optional(),
  description: z.string().min(1, "Description is required"),
  quantity_ordered: z.number().positive("Quantity must be positive"),
  unit_of_measure: z.string().optional().default("EA"),
  unit_price: z.number().nonnegative("Price must be non-negative"),
  expected_delivery_date: z.string().datetime().optional(),
  notes: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * @route GET /admin/purchase-orders/:id/line-items
 * @description Get all line items for a purchase order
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

    const lineItems = await pomService.listPurchaseOrderLineItems(
      { purchase_order_id: id },
      { order: { created_at: "ASC" } }
    )

    res.json({ line_items: lineItems })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404)
  }
}

/**
 * @route POST /admin/purchase-orders/:id/line-items
 * @description Add a line item to a purchase order (draft only)
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:update
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    const body = CreateLineItemSchema.parse(req.body)

    // Check if PO exists and is in draft status
    const po = await pomService.retrievePurchaseOrder(id)

    if (po.status !== "draft") {
      sendError(res, ApiErrorCode.INVALID_STATE, `Cannot add line items to PO with status ${po.status}. Only draft POs can be modified.`, 400)
      return
    }

    const totalPrice = body.quantity_ordered * body.unit_price

    const lineItem = await pomService.createPurchaseOrderLineItems({
      purchase_order_id: id,
      part_id: body.part_id,
      description: body.description,
      quantity_ordered: body.quantity_ordered,
      quantity_received: 0,
      unit_of_measure: body.unit_of_measure,
      unit_price: body.unit_price,
      total_price: totalPrice,
      expected_delivery_date: body.expected_delivery_date
        ? new Date(body.expected_delivery_date)
        : null,
      notes: body.notes,
      metadata: body.metadata,
      status: "pending",
    })

    // Recalculate PO totals
    await pomService.recalculateTotals(id)

    res.status(201).json({ line_item: lineItem })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404)
  }
}
