import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../../modules/pom"

const UpdateLineItemSchema = z.object({
  part_id: z.string().optional(),
  description: z.string().optional(),
  quantity_ordered: z.number().positive("Quantity must be positive").optional(),
  unit_of_measure: z.string().optional(),
  unit_price: z.number().nonnegative("Price must be non-negative").optional(),
  expected_delivery_date: z.string().datetime().optional().nullable(),
  notes: z.string().optional().nullable(),
  metadata: z.record(z.unknown()).optional(),
})

/**
 * @route PUT /admin/purchase-orders/:id/line-items/:itemId
 * @description Update a line item (draft PO only)
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:update
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id, itemId } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    const body = UpdateLineItemSchema.parse(req.body)

    // Check if PO exists and is in draft status
    const po = await pomService.retrievePurchaseOrder(id)

    if (po.status !== "draft") {
      sendError(res, ApiErrorCode.INVALID_STATE, `Cannot update line items in PO with status ${po.status}. Only draft POs can be modified.`, 400)
      return
    }

    // Check if line item belongs to this PO
    const lineItem = await pomService.retrievePurchaseOrderLineItem(itemId)

    if (lineItem.purchase_order_id !== id) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "Line item does not belong to this purchase order", 400)
      return
    }

    const updateData: Record<string, unknown> = {}

    if (body.part_id !== undefined) updateData.part_id = body.part_id
    if (body.description !== undefined) updateData.description = body.description
    if (body.quantity_ordered !== undefined) {
      updateData.quantity_ordered = body.quantity_ordered
    }
    if (body.unit_of_measure !== undefined) {
      updateData.unit_of_measure = body.unit_of_measure
    }
    if (body.unit_price !== undefined) updateData.unit_price = body.unit_price
    if (body.expected_delivery_date !== undefined) {
      updateData.expected_delivery_date = body.expected_delivery_date
        ? new Date(body.expected_delivery_date)
        : null
    }
    if (body.notes !== undefined) updateData.notes = body.notes
    if (body.metadata !== undefined) updateData.metadata = body.metadata

    // Recalculate total price if quantity or price changed
    const newQuantity = body.quantity_ordered ?? Number(lineItem.quantity_ordered)
    const newPrice = body.unit_price ?? Number(lineItem.unit_price)
    updateData.total_price = newQuantity * newPrice

    const updated = await pomService.updatePurchaseOrderLineItems({
      selector: { id: itemId },
      data: updateData,
    })

    // Recalculate PO totals
    await pomService.recalculateTotals(id)

    res.json({ line_item: updated[0] })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Line item or purchase order not found", 404)
  }
}

/**
 * @route DELETE /admin/purchase-orders/:id/line-items/:itemId
 * @description Delete a line item (draft PO only)
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:update
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id, itemId } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    // Check if PO exists and is in draft status
    const po = await pomService.retrievePurchaseOrder(id)

    if (po.status !== "draft") {
      sendError(res, ApiErrorCode.INVALID_STATE, `Cannot delete line items from PO with status ${po.status}. Only draft POs can be modified.`, 400)
      return
    }

    // Check if line item belongs to this PO
    const lineItem = await pomService.retrievePurchaseOrderLineItem(itemId)

    if (lineItem.purchase_order_id !== id) {
      sendError(res, ApiErrorCode.VALIDATION_ERROR, "Line item does not belong to this purchase order", 400)
      return
    }

    await pomService.deletePurchaseOrderLineItems([itemId])

    // Recalculate PO totals
    await pomService.recalculateTotals(id)

    res.json({ id: itemId, deleted: true })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Line item or purchase order not found", 404)
  }
}
