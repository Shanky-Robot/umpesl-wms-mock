import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "zod";
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors";
import { POM_MODULE } from "../../../../modules/pom";

const UpdatePurchaseOrderSchema = z.object({
  expected_delivery_date: z.string().datetime().optional(),
  payment_terms: z.string().optional(),
  shipping_address: z.record(z.unknown()).optional(),
  billing_address: z.record(z.unknown()).optional(),
  notes: z.string().optional(),
  contract_id: z.string().optional().nullable(),
  metadata: z.record(z.unknown()).optional(),
});

/**
 * @route GET /admin/purchase-orders/:id
 * @description Get purchase order details with line items, deliveries, and approvals
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params;
  const pomService = req.scope.resolve(POM_MODULE);

  try {
    const purchaseOrder = await pomService.getPOWithDetails(id);
    res.json({ purchase_order: purchaseOrder });
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404);
  }
}

/**
 * @route PUT /admin/purchase-orders/:id
 * @description Update a purchase order (draft only)
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:update
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params;
  const pomService = req.scope.resolve(POM_MODULE);

  try {
    const body = UpdatePurchaseOrderSchema.parse(req.body);

    // Check if PO is in draft status
    const existingPO = await pomService.retrievePurchaseOrder(id);

    if (existingPO.status !== "draft") {
      sendError(res, ApiErrorCode.INVALID_STATE, `Cannot update PO with status ${existingPO.status}. Only draft POs can be updated.`, 400);
      return;
    }

    const updateData: Record<string, unknown> = {};

    if (body.expected_delivery_date) {
      updateData.expected_delivery_date = new Date(body.expected_delivery_date);
    }
    if (body.payment_terms !== undefined) {
      updateData.payment_terms = body.payment_terms;
    }
    if (body.shipping_address !== undefined) {
      updateData.shipping_address = body.shipping_address;
    }
    if (body.billing_address !== undefined) {
      updateData.billing_address = body.billing_address;
    }
    if (body.notes !== undefined) {
      updateData.notes = body.notes;
    }
    if (body.contract_id !== undefined) {
      updateData.contract_id = body.contract_id;
    }
    if (body.metadata !== undefined) {
      updateData.metadata = body.metadata;
    }

    const updated = await pomService.updatePurchaseOrders({
      selector: { id },
      data: updateData,
    });

    res.json({ purchase_order: updated[0] });
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error);
      return;
    }
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404);
  }
}

/**
 * @route DELETE /admin/purchase-orders/:id
 * @description Delete a purchase order (draft only)
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:delete
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params;
  const pomService = req.scope.resolve(POM_MODULE);

  try {
    // Check if PO is in draft status
    const existingPO = await pomService.retrievePurchaseOrder(id);

    if (existingPO.status !== "draft") {
      sendError(res, ApiErrorCode.INVALID_STATE, `Cannot delete PO with status ${existingPO.status}. Only draft POs can be deleted.`, 400);
      return;
    }

    // Delete line items first
    const lineItems = await pomService.listPurchaseOrderLineItems({
      purchase_order_id: id,
    });
    if (lineItems.length > 0) {
      await pomService.deletePurchaseOrderLineItems(
        lineItems.map((item: { id: string }) => item.id),
      );
    }

    // Delete PO
    await pomService.deletePurchaseOrders([id]);

    res.status(200).json({ id, deleted: true });
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404);
  }
}
